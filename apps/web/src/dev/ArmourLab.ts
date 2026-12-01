/**
 * Armour Lab (open the game with ?armorlab): Maria and Exo Gray side by side, wearing a full set of the Model
 * Workshop's body armour, animated, to see how worn armour looks and moves on the game's characters before it
 * goes into play (Gear.ts phase 2: chest, legs and the rest have no look in the game yet).
 *
 * How a piece is put on (the first, simple fit, to see where it works and where it doesn't):
 * - The workshop builds each piece on its Ch36 mannequin in T-pose, and every part names the bone it rides on.
 * - Each part is moved from the mannequin's bone to the same bone of this character's own T-pose skeleton and
 *   scaled by the height difference, then parented to that bone, so it follows the animation rigidly.
 *   Torso armour is cut into bands, one per spine bone, so it bends with the spine.
 * Not done here: fitting to each character's girth (Exo's suit is bulkier than the mannequin), and skinning
 * (bending cloth and joints). Those are what this lab is for finding.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createBody, type CharacterBody, type CharacterId } from '../entities/models/Characters';
import { playerAnims, PLAYER_HEIGHT } from '../entities/models/animSets';
import { attachAtRest } from '../entities/Gear';
import { BodySkin, skinToBody } from '../entities/ArmourSkin';
import { GirthFit } from '../entities/ArmourFit';
import { coveredBones, tuckBody } from '../entities/BodyTuck';
import { buildModel, optimizeForGame } from '../world/workshop/core.js';
import { workshopBank } from '../world/WorkshopModels';
import { generateEquipment, MANNEQUIN, RARITIES } from '../world/workshop/equipment.js';
import { h } from '../ui/dom';

/** The worn armour slots, in the order they're listed. */
const SLOTS = ['helmet', 'chest', 'pauldrons', 'bracers', 'gloves', 'legs', 'greaves', 'boots', 'cape'] as const;
type Slot = (typeof SLOTS)[number];

const POSES: Array<{ id: string; label: string }> = [
  { id: 'rest', label: 'T-pose (no animation)' },
  { id: 'p_idle', label: 'Idle' },
  { id: 'p_walk', label: 'Walk' },
  { id: 'p_run', label: 'Run' },
  { id: 'p_light1', label: 'Light attack' },
  { id: 'p_heavy', label: 'Heavy attack' },
  { id: 'p_block', label: 'Block' },
  { id: 'p_dodge', label: 'Dodge' },
];

const MANNEQUIN_HEIGHT = MANNEQUIN.height as number;
const mannequinBone = (name: string): THREE.Vector3 | null => {
  const b = (MANNEQUIN.bones as Record<string, [number, number, number]>)[name];
  return b ? new THREE.Vector3(...b) : null;
};

interface Figure {
  id: CharacterId;
  body: CharacterBody;
  pieces: THREE.Object3D[];
  /** Every bone's local transform as loaded: the T-pose (bind pose). */
  rest: Array<{ bone: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3 }>;
}

/** Pieces kept rigid even in the skinned fit (they must not bend). */
const RIGID = new Set<Slot>(['helmet']);

/** A bone's rest (T-pose) position on a character, in metres (the space armour is placed in). */
function restMetres(body: CharacterBody, name: string): THREE.Vector3 | null {
  const skin = BodySkin.of(body);
  if (!skin) return null;
  const sk = skin.target.skeleton;
  const i = sk.bones.findIndex((b) => b.name.replace(/^mixamorig:?/, '') === name);
  return i < 0 ? null : new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[i].clone().invert()).divideScalar(skin.f);
}

/** Where a part placed on the mannequin's bone goes on this character: the same bone, scaled by height. */
function boneMap(body: CharacterBody, bone: string): THREE.Matrix4 | null {
  const from = mannequinBone(bone);
  const to = restMetres(body, bone);
  if (!from || !to) return null;
  const k = body.heightM / MANNEQUIN_HEIGHT;
  return new THREE.Matrix4().makeTranslation(to.x, to.y, to.z).multiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(-from.x, -from.y, -from.z));
}

/** The spine chain: what chest armour may follow (not the shoulders or arms). */
const SPINE = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck'];

/**
 * Which bones a part may take weights from, by piece type and the bone the part names (null: no limit). Each part
 * follows its own bone and the ones next to it, so a shoulder piece doesn't pull from the chest, and a chest plate
 * doesn't stretch towards the arms.
 */
function boneLimit(skin: BodySkin, type: Slot, bone: string): string[] | null {
  switch (type) {
    case 'cape':
      return null; // free: it hangs over the legs and should follow them
    case 'chest':
      // Torso parts follow the spine; a chest piece's sleeves name the arm bones and follow the arm.
      return SPINE.includes(bone) ? SPINE : skin.neighbourhood(bone, 1, 1);
    case 'pauldrons':
      return skin.neighbourhood(bone, 0, 1); // the shoulder and the upper arm
    case 'gloves':
      return skin.neighbourhood(bone, 1, Infinity); // the hand, every finger, and the wrist
    case 'boots':
      return skin.neighbourhood(bone, 1, Infinity); // the foot, the toes, and the ankle
    default:
      return skin.neighbourhood(bone, 1, 1); // a limb segment and the joints at each end
  }
}

/**
 * Skinned fit: every part is placed as in the rigid fit, then each bone's parts are merged and take the bone
 * weights of the body under them (ArmourSkin), limited to the bones that piece may follow, so it bends with the
 * body without being pulled by the wrong part of it.
 */
/** Each character's girth fit (measured once). */
const girths = new WeakMap<CharacterBody, GirthFit | null>();
function girthOf(body: CharacterBody): GirthFit | null {
  if (!girths.has(body)) {
    const skin = BodySkin.of(body);
    girths.set(body, skin ? new GirthFit(skin, MANNEQUIN, body.heightM / MANNEQUIN_HEIGHT) : null);
  }
  return girths.get(body)!;
}

function wearSkinned(fig: Figure, type: Slot, seed: string, rarity: string, limited: boolean, girth: boolean): number {
  // Hard pieces stay rigid: a hat's brim picked up shoulder weights and folded as the arms moved.
  if (RIGID.has(type)) return wear(fig, type, seed, rarity);
  const skin = BodySkin.of(fig.body);
  if (!skin) return 0;
  const recipe = generateEquipment(type, { seed, rarity });
  const built = buildModel(recipe, workshopBank());
  const groups = new Map<string, THREE.Group>();
  for (const m of [...built.children] as THREE.Mesh[]) {
    const bone = (m.userData.bone as string | undefined) ?? 'Spine2';
    const map = boneMap(fig.body, bone);
    if (!map) continue;
    m.updateMatrix();
    map.multiply(m.matrix).decompose(m.position, m.quaternion, m.scale);
    let g = groups.get(bone);
    if (!g) groups.set(bone, (g = new THREE.Group()));
    g.add(m);
  }
  let n = 0;
  // Capes hang free of the body: they aren't fitted to its girth.
  const fit = girth && type !== 'cape' ? girthOf(fig.body) : null;
  for (const [bone, g] of groups) {
    const bones = limited ? boneLimit(skin, type, bone) : null;
    for (const mesh of [...optimizeForGame(g).children] as THREE.Mesh[]) {
      if (fit) {
        // Girth: move each vertex across the limb so the piece follows this body's width and depth.
        const back = boneMap(fig.body, bone)!.invert();
        const P = mesh.geometry.getAttribute('position');
        const v = new THREE.Vector3();
        const onM = new THREE.Vector3();
        for (let i = 0; i < P.count; i++) {
          v.fromBufferAttribute(P, i);
          onM.copy(v).applyMatrix4(back);
          fit.fit(v, onM, bone);
          P.setXYZ(i, v.x, v.y, v.z);
        }
        P.needsUpdate = true;
        mesh.geometry.computeVertexNormals();
      }
      const s = skinToBody(fig.body, mesh, bones ? { bones, fallback: bone } : null);
      if (s) {
        fig.pieces.push(s);
        n++;
      }
    }
  }
  return n;
}

/** Put one workshop piece on a character: each part on its own bone (parts without one ride the chest). */
function wear(fig: Figure, type: Slot, seed: string, rarity: string): number {
  const recipe = generateEquipment(type, { seed, rarity });
  const built = buildModel(recipe, workshopBank());
  const byBone = new Map<string, THREE.Mesh[]>();
  for (const m of [...built.children] as THREE.Mesh[]) {
    const bone = (m.userData.bone as string | undefined) ?? (type === 'helmet' ? 'Head' : 'Spine2');
    let list = byBone.get(bone);
    if (!list) byBone.set(bone, (list = []));
    list.push(m);
  }
  const k = fig.body.heightM / MANNEQUIN_HEIGHT;
  let n = 0;
  for (const [bone, meshes] of byBone) {
    const from = mannequinBone(bone);
    if (!from) continue;
    const g = new THREE.Group();
    for (const m of meshes) g.add(m);
    const piece = optimizeForGame(g);
    piece.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    const added = attachAtRest(fig.body, bone, piece, (restM) => {
      const to = restM(bone);
      if (!to) return null;
      // The mannequin's bone -> this character's bone, scaled by height.
      return new THREE.Matrix4().makeTranslation(to.x, to.y, to.z).multiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(-from.x, -from.y, -from.z));
    });
    if (added) {
      fig.pieces.push(added);
      n++;
    }
  }
  return n;
}

export function startArmourLab(canvas: HTMLCanvasElement, ui: HTMLElement): void {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.shadowMap.enabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1d1b1a');
  const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 100);
  camera.position.set(0, 1.5, 5.2);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 1, 0);
  scene.add(new THREE.HemisphereLight('#fff4e0', '#3a3028', 1.2));
  const sun = new THREE.DirectionalLight('#ffe9cf', 2.2);
  sun.position.set(3, 6, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  scene.add(sun);
  const rim = new THREE.DirectionalLight('#9ec8ff', 0.8);
  rim.position.set(-4, 3, -4);
  scene.add(rim);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(6, 64), new THREE.MeshStandardMaterial({ color: '#3a3430', roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const figures: Figure[] = [];
  /** Which pair stands in the lab: the unclothed base bodies (option A), or the already-dressed Maria and Exo. */
  const BODIES: Record<'base' | 'dressed', Array<{ id: CharacterId; height: number }>> = {
    base: [
      { id: 'ybot', height: 1.8 },
      { id: 'xbot', height: 1.72 },
    ],
    dressed: [
      { id: 'maria', height: PLAYER_HEIGHT.maria },
      { id: 'exo', height: PLAYER_HEIGHT.exo },
    ],
  };
  const stand = (which: 'base' | 'dressed'): void => {
    for (const f of figures) f.body.root.removeFromParent();
    figures.length = 0;
    BODIES[which].forEach(({ id, height }, i) => {
      const body = createBody(id, height, playerAnims('maria').loco);
      if (!body) return;
      body.root.position.x = i === 0 ? -0.75 : 0.75;
      body.root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.castShadow = true;
      });
      scene.add(body.root);
      const rest: Figure['rest'] = [];
      body.root.traverse((o) => (o as THREE.Bone).isBone && rest.push({ bone: o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() }));
      figures.push({ id, body, pieces: [], rest });
    });
  };
  stand('base');

  const state = { seed: 'forge-1', rarity: 'rare', pose: 'p_idle', spin: false, fit: 'limited' as 'rigid' | 'skinned' | 'limited', girth: true, tuck: true, bodies: 'base' as 'base' | 'dressed', slots: new Set<Slot>(SLOTS) };
  const status = h('div', { class: 'small muted', 'data-testid': 'lab-status' });

  const dress = (): void => {
    let n = 0;
    for (const f of figures) {
      for (const p of f.pieces) p.removeFromParent();
      f.pieces = [];
      // Tuck the body in under what's worn (or put it back when nothing is, or tucking is off).
      tuckBody(f.body, state.tuck ? coveredBones(state.slots) : []);
      for (const s of SLOTS) if (state.slots.has(s)) n += (state.fit === 'rigid' ? wear(f, s, `${state.seed}|${s}`, state.rarity) : wearSkinned(f, s, `${state.seed}|${s}`, state.rarity, state.fit === 'limited', state.girth));
    }
    status.textContent = `${n} ${state.fit === 'rigid' ? 'bone-attached' : state.fit === 'limited' ? 'skinned (bone-limited)' : 'skinned'} pieces${state.fit !== 'rigid' && state.girth ? ', fitted to girth' : ''}${state.tuck ? ', body tucked in' : ''} on ${figures.length} characters · seed "${state.seed}" · ${state.rarity}`;
  };

  // Controls.
  const seed = h('input', { class: 'chat-input', value: state.seed, 'data-testid': 'lab-seed', style: 'width:140px' });
  const rarity = h('select', { class: 'post-select', 'data-testid': 'lab-rarity' }, ...(RARITIES as Array<{ id: string; label: string }>).map((r) => h('option', { value: r.id, selected: r.id === state.rarity }, r.label)));
  const pose = h('select', { class: 'post-select', 'data-testid': 'lab-pose' }, ...POSES.map((p) => h('option', { value: p.id, selected: p.id === state.pose }, p.label)));
  seed.addEventListener('change', () => ((state.seed = seed.value.trim() || 'forge'), dress()));
  rarity.addEventListener('change', () => ((state.rarity = rarity.value), dress()));
  pose.addEventListener('change', () => (state.pose = pose.value));
  const fit = h('select', { class: 'post-select', 'data-testid': 'lab-fit' }, h('option', { value: 'limited', selected: true }, 'Skinned, bone-limited (each piece follows its own bones)'), h('option', { value: 'skinned' }, 'Skinned, free (any nearby bone)'), h('option', { value: 'rigid' }, 'Rigid (each part on one bone)'));
  fit.addEventListener('change', () => ((state.fit = fit.value as 'rigid' | 'skinned' | 'limited'), dress()));
  const bodies = h('select', { class: 'post-select', 'data-testid': 'lab-bodies' }, h('option', { value: 'base', selected: true }, 'Base bodies: Y Bot and X Bot'), h('option', { value: 'dressed' }, 'Maria and Exo (already dressed)'));
  bodies.addEventListener('change', () => {
    state.bodies = bodies.value as 'base' | 'dressed';
    stand(state.bodies);
    dress();
  });
  const tuck = h('input', { type: 'checkbox', checked: true, 'data-testid': 'lab-tuck' });
  tuck.addEventListener('change', () => ((state.tuck = tuck.checked), dress()));
  const girth = h('input', { type: 'checkbox', checked: true, 'data-testid': 'lab-girth' });
  girth.addEventListener('change', () => ((state.girth = girth.checked), dress()));
  const boxes = SLOTS.map((s) => {
    const cb = h('input', { type: 'checkbox', checked: true, 'data-testid': `lab-slot-${s}` });
    cb.addEventListener('change', () => {
      if (cb.checked) state.slots.add(s);
      else state.slots.delete(s);
      dress();
    });
    return h('label', { class: 'lab-slot' }, cb, ` ${s}`);
  });
  let n = 1;
  const panel = h(
    'div',
    { class: 'panel lab-panel', 'data-testid': 'armour-lab' },
    h('div', { class: 'lab-title' }, 'Armour Lab'),
    h('div', { class: 'small muted' }, 'Workshop body armour on our characters. Drag to orbit, scroll to zoom.'),
    h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, seed, rarity, h('button', { class: 'btn', 'data-testid': 'lab-random', onclick: () => ((state.seed = `forge-${++n}`), (seed.value = state.seed), dress()) }, 'New set')),
    h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, pose, h('button', { class: 'btn', onclick: () => (state.spin = !state.spin) }, 'Turn')),
    bodies,
    fit,
    h('label', { class: 'lab-slot' }, girth, ' Fit to body width and depth (skinned fits)'),
    h('label', { class: 'lab-slot' }, tuck, ' Tuck the body in under armour'),
    h('div', { class: 'lab-slots' }, ...boxes),
    status,
  );
  ui.append(panel);

  const resize = (): void => {
    const w = window.innerWidth;
    const hgt = window.innerHeight;
    renderer.setSize(w, hgt, false);
    camera.aspect = w / hgt;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();
  dress();

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(0.05, clock.getDelta());
    for (const f of figures) {
      if (state.spin) f.body.root.rotation.y += dt * 0.6;
      if (state.pose === 'rest') {
        // The bind pose: the T-pose the workshop fits armour in (each bone as loaded).
        for (const r of f.rest) {
          r.bone.position.copy(r.p);
          r.bone.quaternion.copy(r.q);
          r.bone.scale.copy(r.s);
        }
      } else f.body.update(dt, { kind: 'loop', clip: state.pose, fade: 0.2 });
    }
    controls.update();
    renderer.render(scene, camera);
  });
  // For automated checks and screenshots.
  (window as unknown as Record<string, unknown>).__armourLab = {
    figures: () => figures.map((f) => ({ id: f.id, pieces: f.pieces.length })),
    summary: () => figures.map((f) => ({ id: f.id, summary: girthOf(f.body)?.summary(), hips: restMetres(f.body, 'Hips')?.toArray().map((x) => Math.round(x * 1000) / 1000), arm: restMetres(f.body, 'LeftArm')?.toArray().map((x) => Math.round(x * 1000) / 1000) })),
    /** Measured rings (half width × half depth, cm) against the mannequin's scaled to height, at a few places. */
    rings: () =>
      figures.map((f) => {
        const g = girthOf(f.body);
        const k = f.body.heightM / MANNEQUIN_HEIGHT;
        const at = (name: string, region: 'torso' | 'armL' | 'legL', s: number, table: Array<[number, number, number, number, number]>) => {
          // The same place on this body: mapped through the bone the region hangs from (the model origins differ).
          const ref = region === 'armL' ? 'LeftArm' : region === 'legL' ? 'LeftUpLeg' : 'Hips';
          const axis = region === 'armL' ? 0 : 1;
          const on = restMetres(f.body, ref)!.toArray()[axis] + (s - (mannequinBone(ref)!.toArray()[axis])) * k;
          const mine = g?.ringAt(region, on);
          const row = table.reduce((best, r) => (Math.abs(r[0] - s) < Math.abs(best[0] - s) ? r : best), table[0]);
          const cm = (x: number) => Math.round(x * 1000) / 10;
          return { at: name, body: mine ? `${cm(mine.h0)} × ${cm(mine.h1)}` : '-', mannequin: `${cm(((row[2] - row[1]) / 2) * k)} × ${cm(((row[4] - row[3]) / 2) * k)}` };
        };
        return { id: f.id, rings: [at('chest', 'torso', 1.34, MANNEQUIN.torso), at('waist', 'torso', 1.1, MANNEQUIN.torso), at('upper arm', 'armL', 0.3, MANNEQUIN.arm), at('thigh', 'legL', 0.8, MANNEQUIN.leg)] };
      }),
    set: (o: Partial<typeof state>) => {
      const swap = o.bodies && o.bodies !== state.bodies;
      Object.assign(state, o);
      if (swap) stand(state.bodies);
      dress();
    },
    /** Camera: look at (x, y) from `dist` metres, at `yaw` degrees around. */
    view: (x: number, y: number, dist: number, yaw = 0) => {
      controls.target.set(x, y, 0);
      const r = THREE.MathUtils.degToRad(yaw);
      camera.position.set(x + Math.sin(r) * dist, y + 0.2, Math.cos(r) * dist);
    },
  };
}
