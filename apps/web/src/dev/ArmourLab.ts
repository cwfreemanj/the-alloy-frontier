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
import { BLUEPRINTS } from '@alloy/item-gen';
import { MANNEQUIN_HEIGHT, girthOf, mannequinBone, restMetres, wearPiece, type LookSpec } from '../entities/WornArmour';
import { coversOf, tuckBody } from '../entities/BodyTuck';
import { MANNEQUIN, RARITIES } from '../world/workshop/equipment.js';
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

interface Figure {
  id: CharacterId;
  body: CharacterBody;
  pieces: THREE.Object3D[];
  /** How many body vertices are tucked in under the armour. */
  tucked?: number;
  /** Every bone's local transform as loaded: the T-pose (bind pose). */
  rest: Array<{ bone: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3 }>;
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

  const state = { seed: 'forge-1', rarity: 'rare', pose: 'p_idle', spin: false, fit: 'limited' as 'rigid' | 'skinned' | 'limited', girth: true, tuck: true, bodies: 'base' as 'base' | 'dressed', pieces: 'random' as 'random' | 'iron' | 'ironglass', slots: new Set<Slot>(SLOTS) };
  const status = h('div', { class: 'small muted', 'data-testid': 'lab-status' });

  /**
   * What a slot wears. A seeded set ("random"), or the forge's own pieces exactly as the game makes them: the
   * blueprint is the seed and its look gives the shape and blend (Gear.ts wearArmour). Slots the forge has no
   * piece for (bracers, greaves) stay bare in the forge sets.
   */
  const pieceSpec = (s: Slot): LookSpec | null => {
    if (state.pieces === 'random') return { seed: `${state.seed}|${s}`, rarity: state.rarity };
    const bp = Object.values(BLUEPRINTS).find((b) => b.id.startsWith(`${state.pieces}_`) && b.look?.type === s) ?? (s === 'cape' ? BLUEPRINTS.emberleaf_cloak : undefined);
    return bp?.look ? { seed: bp.id, rarity: state.rarity, shape: bp.look.shape, blend: bp.look.blend } : null;
  };

  const dress = (): void => {
    let n = 0;
    let w: THREE.Object3D[] = [];
    for (const f of figures) {
      for (const p of f.pieces) p.removeFromParent();
      f.pieces = [];
      // The cape comes last (SLOTS), laid over the pauldrons, as the game wears it (Gear.wearArmour).
      const shoulders: THREE.Object3D[] = [];
      for (const s of SLOTS) {
        if (!state.slots.has(s)) continue;
        const spec = pieceSpec(s);
        if (!spec) continue;
        n += (f.pieces.push(...(w = wearPiece(f.body, s, spec, { fit: state.fit, girth: state.girth, under: s === 'cape' ? shoulders : undefined }))), w.length);
        if (s === 'pauldrons') shoulders.push(...w);
      }
      // Tuck the body in under what's worn (or put it back when nothing is, or tucking is off).
      f.tucked = tuckBody(f.body, state.tuck ? coversOf(f.pieces) : []);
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
  const pieces = h('select', { class: 'post-select', 'data-testid': 'lab-pieces' }, h('option', { value: 'random', selected: true }, 'Seeded set (any design)'), h('option', { value: 'iron' }, 'Forge pieces: iron'), h('option', { value: 'ironglass' }, 'Forge pieces: ironglass'));
  pieces.addEventListener('change', () => ((state.pieces = pieces.value as 'random' | 'iron' | 'ironglass'), dress()));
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
    pieces,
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
    figures: () => figures.map((f) => ({ id: f.id, pieces: f.pieces.length, tucked: f.tucked ?? 0, covers: coversOf(f.pieces).length })),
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
