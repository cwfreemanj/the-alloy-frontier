/**
 * Gear Lab (open the game with ?gearlab): any forge piece, or a dressed smith, in the game's own light, drawn the way the
 * Model Workshop generator builds it ("as generated") or with the game's finish over it (entities/finish), or both side by
 * side. It's where the finish is judged: same recipe, same camera, same light.
 *
 * `window.__gearLab` drives it for screenshots: set(), view(), frame(), stats() and ready().
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BLUEPRINTS, getBlueprint, type PieceLook } from '@alloy/item-gen';
import { gearLook, lookMaterials, GearRack, type WornGear } from '../entities/Gear';
import { gearFinish, setGearFinish } from '../entities/GearBuild';
import { buildWorkshopWeapon, type SwordVisual } from '../entities/Weapons';
import { Grip, STANDING } from '../entities/Holds';
import { createBody, CharacterBody } from '../entities/models/Characters';
import { playerAnims, PLAYER_HEIGHT } from '../entities/models/animSets';
import { newAmbient, setGearAmbient, worldAmbient } from '../entities/finish/GearMaterial';
import { playLight } from '../world/EmberholdWorld';
import { sunDirection } from '../world/workshop/fx.js';
import { h } from '../ui/dom';

type Finish = 'before' | 'after' | 'both';
type Light = 'forge' | 'golden' | 'day' | 'night';
type BodyId = 'none' | 'ybot' | 'xbot';
type SetId = 'none' | 'iron' | 'ironglass';

interface LabState {
  /** A blueprint, or any of the workshop's designs as `type:shape:blend` (item-gen's designs.ts), as found ones roll. */
  item: string;
  rarity: string;
  finish: Finish;
  light: Light;
  /** A smith wearing `set` and holding `item`, or no body: the piece alone. */
  body: BodyId;
  set: SetId;
  /** Wear only these slots of the set (comma-separated), or all of them. */
  only: string;
  /** Worn as well, or instead: blueprints or designs, comma-separated (as `item`). */
  wear: string;
  shield: boolean;
  helmet: boolean;
  pose: string;
  /** Stand still this far into the pose (seconds), so two pictures catch the same moment; below 0 it moves. */
  when: number;
  spin: boolean;
  /** Lie a long piece flat, point to the right (as the forge shows it), or stand it up. */
  flat: boolean;
}

/** What a set wears, by slot (the forge's own pieces). */
const SET_SLOTS = ['chest', 'legs', 'pauldrons', 'gloves', 'boots'] as const;

const POSES: Array<[string, string]> = [
  ['p_idle', 'Idle'],
  ['p_run', 'Run'],
  ['p_light1', 'Light attack'],
  ['p_block', 'Block'],
];

export function startGearLab(canvas: HTMLCanvasElement, ui: HTMLElement): void {
  const q = new URLSearchParams(location.search);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 100);
  const controls = new OrbitControls(camera, canvas);

  const state: LabState = {
    item: q.get('item') ?? 'iron_longsword',
    rarity: q.get('rarity') ?? 'common',
    finish: (q.get('finish') as Finish | null) ?? 'both',
    light: (q.get('light') as Light | null) ?? 'forge',
    body: (q.get('body') as BodyId | null) ?? 'none',
    set: (q.get('set') as SetId | null) ?? 'none',
    only: q.get('only') ?? '',
    wear: q.get('wear') ?? '',
    shield: q.get('shield') !== '0',
    helmet: q.get('helmet') !== '0',
    pose: q.get('pose') ?? 'p_idle',
    when: Number(q.get('when') ?? -1),
    spin: q.has('spin'),
    flat: q.get('flat') !== '0',
  };

  // ---------------------------------------------------------------- light
  const lights = new THREE.Group();
  scene.add(lights);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(7, 72), new THREE.MeshStandardMaterial({ color: '#4b463c', roughness: 0.96 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const backdrop = (inner: string, outer: string): THREE.Texture => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(256, 236, 30, 256, 256, 380);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    x.fillStyle = g;
    x.fillRect(0, 0, 512, 512);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const relight = (): void => {
    lights.clear();
    ground.visible = state.body !== 'none';
    if (state.light === 'forge') {
      // The forge's stage (ui/ForgeStage.ts): a studio room, a warm key, the fire, and a light from behind.
      renderer.toneMappingExposure = 1.15;
      setGearAmbient(null);
      scene.environment = room;
      scene.background = backdrop('#4a3a2c', '#17120f');
      scene.fog = null;
      const key = new THREE.DirectionalLight('#fff1dc', 1.9);
      key.position.set(1.4, 2.4, 2.6);
      const fire = new THREE.PointLight('#ff8a40', 0.45, 0, 0);
      fire.position.set(-2.6, -0.5, 1.4);
      const rim = new THREE.DirectionalLight('#ffcf8a', 0.7);
      rim.position.set(-1.2, 1.4, -2.6);
      lights.add(new THREE.HemisphereLight('#fff0dc', '#1a1410', 0.9), key, fire, rim);
      if (state.body !== 'none') shade(key, 3);
      return;
    }
    // The village's own light at that time of day (world/EmberholdWorld.ts), which has no reflections of its own.
    const t = playLight(state.light);
    setGearAmbient(worldAmbient(newAmbient(), new THREE.Color(t.hemi[0]), new THREE.Color(t.fog[0]), sunDirection(t), 1, true));
    renderer.toneMappingExposure = t.exposure;
    scene.environment = null;
    scene.background = backdrop(t.horizon, t.zenith);
    const sun = new THREE.DirectionalLight(t.sun.color, t.sun.intensity);
    const dir = sunDirection(t);
    // Turned so the sun comes over the camera's shoulder, as it does walking away from it.
    sun.position.set(-Math.abs(dir.x), dir.y, Math.abs(dir.z) + 0.9).multiplyScalar(6);
    shade(sun, 3);
    lights.add(new THREE.HemisphereLight(t.hemi[0], t.hemi[1], t.hemi[2]), sun);
  };
  const shade = (l: THREE.DirectionalLight, r: number): void => {
    l.castShadow = true;
    l.shadow.mapSize.set(2048, 2048);
    l.shadow.bias = -0.0003;
    l.shadow.normalBias = 0.02;
    const c = l.shadow.camera;
    c.left = c.bottom = -r;
    c.right = c.top = r;
    c.near = 0.1;
    c.far = 30;
    if (l.position.length() < 6) l.position.setLength(8);
  };

  // ---------------------------------------------------------------- what's on show
  const shown = new THREE.Group();
  scene.add(shown);
  interface Figure {
    body: CharacterBody;
    rack: GearRack;
    grip: Grip;
    held: SwordVisual;
  }
  const figures: Figure[] = [];
  let turn = 0;
  let busy = 0;
  let built = { ms: 0 };

  const lookOf = (id: string): PieceLook | undefined => {
    const [type, shape, blend = 'emberhold_smithy'] = id.split(':');
    return shape ? ({ type, shape, blend } as PieceLook) : getBlueprint(id)?.look;
  };

  const piece = async (): Promise<THREE.Object3D | null> => {
    const look = lookOf(state.item);
    if (!look) return null;
    const g = await gearLook(state.item, state.rarity, look);
    if (!g) return null;
    const holder = new THREE.Group();
    const model = g.group.clone();
    holder.add(model);
    const box = new THREE.Box3().setFromObject(holder);
    const size = box.getSize(new THREE.Vector3());
    if (state.flat && g.meta.space === 'item' && size.y > Math.max(size.x, size.z) * 1.4) {
      holder.rotation.z = -Math.PI / 2;
      holder.updateMatrixWorld(true);
      box.setFromObject(holder);
    }
    holder.position.sub(box.getCenter(new THREE.Vector3()));
    const out = new THREE.Group();
    out.add(holder);
    return out;
  };

  const smith = (id: 'ybot' | 'xbot'): Figure | null => {
    const body = createBody(id, id === 'ybot' ? PLAYER_HEIGHT.ybot : PLAYER_HEIGHT.xbot, playerAnims(id).loco);
    if (!(body instanceof CharacterBody)) return null;
    body.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
    });
    const rack = new GearRack(() => body);
    const worn = (slot: string): { bp: string; rar: string } | null => {
      if (state.set === 'none') return null;
      const bp = Object.values(BLUEPRINTS).find((b) => b.id.startsWith(`${state.set}_`) && b.look?.type === slot);
      return bp ? { bp: bp.id, rar: state.rarity } : null;
    };
    const gear: WornGear = { offhand: state.shield ? worn('shield') : null, head: state.helmet ? worn('helmet') : null, armour: SET_SLOTS.filter((s) => !state.only || state.only.split(',').includes(s)).map(worn).filter((x) => x !== null) };
    for (const id of state.wear.split(',').filter(Boolean)) {
      const look = lookOf(id);
      const piece = { bp: id, rar: state.rarity, look };
      if (look?.type === 'helmet') gear.head = piece;
      else if (look?.type === 'shield') gear.offhand = piece;
      else if (look) gear.armour!.push(piece);
    }
    rack.set(gear);
    const held = buildWorkshopWeapon(state.item, state.rarity, lookOf(state.item));
    const grip = new Grip();
    grip.put(body, held);
    grip.input = STANDING;
    return { body, rack, grip, held };
  };

  const show = async (): Promise<void> => {
    const ticket = ++busy;
    const both = state.finish === 'both';
    const made: Array<{ finish: 'before' | 'after'; object: THREE.Object3D; figure?: Figure }> = [];
    const t0 = performance.now();
    for (const finish of both ? (['before', 'after'] as const) : [state.finish as 'before' | 'after']) {
      setGearFinish(finish === 'after');
      if (state.body === 'none') {
        const p = await piece();
        if (p) made.push({ finish, object: p });
      } else {
        const f = smith(state.body);
        if (f) {
          // The rack and the hand load their looks on demand: wait for them before the other finish is asked for.
          await settled(f);
          made.push({ finish, object: f.body.root, figure: f });
        }
      }
    }
    setGearFinish(true);
    if (ticket !== busy) return;
    for (const f of figures) f.body.dispose();
    figures.length = 0;
    shown.clear();
    built = { ms: performance.now() - t0 };
    const box = new THREE.Box3();
    let gap = 0;
    for (const m of made) {
      box.setFromObject(m.object);
      const s = box.getSize(new THREE.Vector3());
      gap = Math.max(gap, state.body === 'none' ? (s.x > s.y * 1.4 ? s.y : s.x) * 1.25 + 0.02 : 1.25);
    }
    made.forEach((m, i) => {
      const at = both ? (i - 0.5) * gap : 0;
      const s = box.setFromObject(m.object).getSize(new THREE.Vector3());
      const wide = state.body === 'none' && s.x > s.y * 1.4;
      // Flat pieces one over the other (as generated on top), upright ones side by side.
      if (wide) m.object.position.y = -at;
      else m.object.position.x = at;
      m.object.userData.finish = m.finish;
      shown.add(m.object);
      if (m.figure) figures.push(m.figure);
    });
    frozen = state.when >= 0;
    if (frozen) for (const f of figures) for (let t = 0; t < state.when; t += 1 / 60) f.body.update(1 / 60, { kind: 'loop', clip: state.pose, fade: 0.2 });
    relight();
    status.textContent = `${state.item} · ${state.rarity} · ${state.finish} · built in ${Math.round(built.ms)} ms`;
    document.body.dataset.gearlab = 'ready';
  };
  /** Wait until everything asked for is on the figure: its weapon is in hand, and nothing has been added for a while. */
  const settled = async (f: Figure): Promise<void> => {
    let last = -1;
    let still = 0;
    for (let i = 0; i < 400 && still < 6; i++) {
      await new Promise((r) => setTimeout(r, 50));
      let meshes = 0;
      let held = 0;
      f.body.root.traverse((o) => (o as THREE.Mesh).isMesh && meshes++);
      f.held.group.traverse((o) => (o as THREE.Mesh).isMesh && held++);
      still = held > 0 && meshes === last ? still + 1 : 0;
      last = meshes;
    }
  };

  /** Triangles, draw calls and vertices of what's on show, by finish. */
  const stats = (): Array<{ finish: string; triangles: number; draws: number; vertices: number }> =>
    shown.children.map((c) => {
      let triangles = 0;
      let draws = 0;
      let vertices = 0;
      c.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.visible) return;
        const g = m.geometry;
        draws++;
        vertices += g.attributes.position.count;
        triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
      });
      return { finish: String(c.userData.finish), triangles: Math.round(triangles), draws, vertices };
    });

  // ---------------------------------------------------------------- the panel
  const status = h('div', { class: 'small muted', 'data-testid': 'gearlab-status' });
  const pick = (id: string, options: Array<[string, string]>, value: string, on: (v: string) => void): HTMLElement => {
    const el = h('select', { class: 'post-select', 'data-testid': `gearlab-${id}` }, ...options.map(([v, l]) => h('option', { value: v, selected: v === value }, l))) as HTMLSelectElement;
    el.addEventListener('change', () => (on(el.value), void show()));
    return el;
  };
  const pieces = Object.values(BLUEPRINTS)
    .filter((b) => b.look)
    .map((b): [string, string] => [b.id, b.name]);
  if (!q.has('bare'))
    ui.append(
      h(
        'div',
        { class: 'panel lab-panel', 'data-testid': 'gear-lab' },
        h('div', { class: 'lab-title' }, 'Gear Lab'),
        h('div', { class: 'small muted' }, 'A forge piece as the generator makes it, and with the game’s finish. Drag to orbit, scroll to zoom.'),
        pick('item', pieces, state.item, (v) => (state.item = v)),
        pick('rarity', ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'].map((r) => [r, r]), state.rarity, (v) => (state.rarity = v)),
        pick('finish', [['both', 'Both, side by side'], ['before', 'As generated'], ['after', 'With the finish']], state.finish, (v) => (state.finish = v as Finish)),
        pick('light', [['forge', 'Forge light'], ['golden', 'Village, golden hour'], ['day', 'Village, day'], ['night', 'Village, night']], state.light, (v) => (state.light = v as Light)),
        pick('body', [['none', 'The piece alone'], ['ybot', 'On Smith (broad)'], ['xbot', 'On Smith (slim)']], state.body, (v) => ((state.body = v as BodyId), aim())),
        pick('set', [['none', 'No armour'], ['iron', 'Iron set'], ['ironglass', 'Ironglass set']], state.set, (v) => (state.set = v as SetId)),
        pick('pose', POSES, state.pose, (v) => (state.pose = v)),
        h('button', { class: 'btn', onclick: () => (state.spin = !state.spin) }, 'Turn'),
        status,
      ),
    );

  const aim = (): void => {
    if (state.body === 'none') {
      controls.target.set(0, 0, 0);
      camera.position.set(0.15, 0.35, 2.4);
    } else {
      controls.target.set(0, 0.95, 0);
      camera.position.set(0.6, 1.35, 5.4);
    }
  };
  const resize = (): void => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();
  aim();
  void show();

  let last = performance.now();
  let frozen = false;
  // Driven for pictures (`bare`), it draws only when something changed, so it costs nothing while it waits.
  const onDemand = q.has('bare');
  let due = 4;
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = frozen ? 0 : Math.min(0.05, (now - last) / 1000);
    last = now;
    if (onDemand && due <= 0) return;
    due--;
    if (state.spin) turn += dt * 0.7;
    for (const c of shown.children) c.rotation.y = turn;
    for (const f of figures) f.body.update(dt, { kind: 'loop', clip: state.pose, fade: 0.2 });
    controls.update();
    renderer.render(scene, camera);
  });

  (window as unknown as Record<string, unknown>).__gearLab = {
    set: async (o: Partial<LabState>) => {
      document.body.dataset.gearlab = 'building';
      Object.assign(state, o);
      await show();
      due = 40;
      return stats();
    },
    stats,
    ready: () => document.body.dataset.gearlab === 'ready',
    finish: () => gearFinish(),
    turn: (deg: number) => ((due = Math.max(due, 4)), (turn = THREE.MathUtils.degToRad(deg))),
    freeze: (on: boolean) => (frozen = on),
    /** Camera: look at (x, y, z) from `dist` metres, `yaw` degrees around and `pitch` degrees up. */
    view: (x: number, y: number, dist: number, yaw = 0, pitch = 8, z = 0, fov = 28) => {
      due = Math.max(due, 6);
      const a = THREE.MathUtils.degToRad(yaw);
      const b = THREE.MathUtils.degToRad(pitch);
      controls.target.set(x, y, z);
      camera.position.set(x + Math.sin(a) * Math.cos(b) * dist, y + Math.sin(b) * dist, z + Math.cos(a) * Math.cos(b) * dist);
      camera.fov = fov;
      camera.updateProjectionMatrix();
      controls.update();
    },
    /** What the forge would build it from (for the tests and the curious). */
    materials: () => lookMaterials(lookOf(state.item) ?? ({} as PieceLook)),
    scene,
    renderer,
    THREE,
  };
}
