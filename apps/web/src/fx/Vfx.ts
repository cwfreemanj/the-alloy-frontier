/**
 * The Portable VFX library (Binbun's Hit, Flame and Magic Projectiles packs, CC0; 14 Dec 2026, the creative director):
 * small animated effects, each a GLB with its own clips (public/models/vfx/, made by tools/asset-pipeline/vfx.mjs).
 *
 * - Bursts: a hit, an impact or a big impact, played once where something struck (`burst`).
 * - Shots: a magic projectile's head and trail, looping on a shot in flight (`attach`); they fly along their own +X.
 * - Fire: a flame that opens, burns and closes (`flame`), for braziers, torches and the forges.
 *
 * Any effect can be recoloured: its own colours are made grey (keeping how bright each part is) and the colour asked for
 * put on, a little brighter, with its solid core kept near white so it reads hot. Presentation only, like the rest of fx/. The files are fetched
 * once the game starts (`load`); until they're in, asking for one does nothing.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export const VFX_IDS = [
  'hit_01',
  'hit_02',
  'impact_01',
  'impact_02',
  'big_impact_01',
  'big_impact_02',
  'basic_fire_01',
  'shot_basic_01',
  'shot_basic_02',
  'shot_basic_03',
  'shot_basic_04',
  'shot_javelin_01',
  'shot_javelin_02',
  'shot_javelin_03',
  'shot_javelin_04',
  'shot_wave_01',
  'shot_wave_02',
  'shot_wave_03',
  'shot_wave_04',
] as const;
/**
 * The Nova Orbit effects (14 Dec 2026, the creative director's 3D effect studio): animated GLBs in chosen palettes, made by
 * tools/asset-pipeline/orbit.mjs (public/models/vfx/orbit/). Fetched the first time each is wanted (`warm` fetches some
 * at the start); drawn glowing, as the studio shows them.
 */
export const ORBIT_IDS = [
  'phoenix',
  'fault',
  'fault_frost',
  'fault_void',
  'crown',
  'crown_fire',
  'crown_ice',
  'crown_glass',
  'crown_grove',
  'crown_mere',
  'crown_blood',
  'crown_storm',
  'comet_fire',
  'comet_sun',
  'comet_grove',
  'helix_glass',
  'helix_storm',
  'needle',
  'swarm',
  'tesla',
  'winter',
  'pool_fire',
  'pool_frost',
  'pool_grove',
] as const;
export type OrbitId = (typeof ORBIT_IDS)[number];
export type VfxId = (typeof VFX_IDS)[number] | OrbitId;
export type ShotVfx = Extract<VfxId, `shot_${string}`> | Extract<OrbitId, `comet_${string}` | `helix_${string}` | 'needle' | 'swarm' | 'tesla'>;
export type BurstVfx = Extract<VfxId, `hit_${string}` | `impact_${string}` | `big_impact_${string}`> | Extract<OrbitId, `crown${string}` | `fault${string}` | 'winter' | `pool_${string}`>;
/** How much faster than made Crown Break plays (all its variants). */
export const CROWN_SPEED = 2;
const isOrbit = (id: VfxId): id is OrbitId => (ORBIT_IDS as readonly string[]).includes(id);

/** How many of these may be playing at once (each is a few dozen animated nodes), by the effects' quality. */
export const VFX_CAP = { low: 10, medium: 24, high: 40 } as const;

interface Template {
  scene: THREE.Object3D;
  clips: Map<string, THREE.AnimationClip>;
  /** The same, with its colours made grey for a recolour (built when first asked). */
  grey: THREE.Object3D | null;
}

/** Something playing: a burst (gone when its clip ends), a looping shot, or a flame. */
interface Playing {
  obj: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  /** Seconds left (Infinity: until stopped). */
  left: number;
  /** Fading out over these seconds once stopped (a shot's head shrinking away), then gone. */
  fade: number;
  fading: number;
  scale: number;
}

export interface VfxHandle {
  readonly obj: THREE.Object3D;
  /** Let it go: a flame closes, a shot's head shrinks away, then either is removed. */
  stop(): void;
}

const NONE: VfxHandle = { obj: new THREE.Object3D(), stop: () => undefined };

export interface VfxOpts {
  /** Recolour it (its own colours otherwise). */
  colour?: THREE.ColorRepresentation;
  /** How much brighter than its colour (a recolour; 1 by default). */
  bright?: number;
  scale?: number;
  /** Turned to face this way (its +X along it); otherwise turned about the up axis at random. */
  dir?: THREE.Vector3;
  /** Playback speed (1: as made). */
  speed?: number;
}

export class Vfx {
  private templates = new Map<VfxId, Template>();
  private playing: Playing[] = [];
  private materials = new Map<string, THREE.Material>();
  private loading: Promise<void> | null = null;
  private fetching = new Set<VfxId>();
  private base = '';
  private loader: GLTFLoader | null = null;
  cap: number = VFX_CAP.medium;

  constructor(private readonly scene: THREE.Scene) {}

  /** Fetch every effect (once). Effects asked for before they're in are skipped. */
  load(base = `${import.meta.env.BASE_URL}models/vfx/`): Promise<void> {
    if (this.loading) return this.loading;
    this.base = base;
    this.loading = Promise.all(VFX_IDS.map((id) => this.fetch(id))).then(() => undefined);
    return this.loading;
  }

  /** Fetch these now (the Nova Orbit effects are otherwise fetched when first wanted). */
  warm(...ids: VfxId[]): void {
    for (const id of ids) void this.fetch(id);
  }

  private async fetch(id: VfxId): Promise<void> {
    if (this.templates.has(id) || this.fetching.has(id) || typeof document === 'undefined') return;
    this.fetching.add(id);
    if (!this.loader) {
      this.loader = new GLTFLoader();
      this.loader.setMeshoptDecoder(MeshoptDecoder);
    }
    try {
      const g = await this.loader.loadAsync(`${this.base || `${import.meta.env.BASE_URL}models/vfx/`}${isOrbit(id) ? `orbit/${id}` : id}.glb`);
      g.scene.traverse((o) => {
        o.frustumCulled = false;
        const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
        if (!m) return;
        m.depthWrite = !m.transparent;
        // The Orbit effects glow: added onto what's behind them, in their own colours (the studio draws them with bloom).
        if (isOrbit(id)) Object.assign(m, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
        // A fire burns all the time in the world: a little softer, so it doesn't blow out what's round it.
        if (id === 'phoenix') m.color.setScalar(0.7);
      });
      this.templates.set(id, { scene: g.scene, clips: new Map(g.animations.map((a) => [a.name, a])), grey: null });
    } catch {
      /* missing or offline: that effect just doesn't show */
    }
    this.fetching.delete(id);
  }

  /** In, ready to play (an Orbit effect not yet asked for is fetched now). */
  has(id: VfxId): boolean {
    if (!this.templates.has(id) && isOrbit(id)) void this.fetch(id);
    return this.templates.has(id);
  }

  get count(): number {
    return this.playing.length;
  }

  /** One burst where something struck (a hit, an impact): played once, then gone. */
  burst(id: BurstVfx, at: THREE.Vector3, o: VfxOpts = {}): void {
    const p = this.spawn(id, 'main', o, false);
    if (!p) return;
    p.obj.position.copy(at);
    this.scene.add(p.obj);
  }

  /** A projectile's head and trail, looping on `parent` (a shot in flight, its +Z forward), until stopped. */
  attach(id: ShotVfx, parent: THREE.Object3D, o: VfxOpts = {}): VfxHandle {
    const p = this.spawn(id, 'main', { ...o, dir: undefined }, true);
    if (!p) return NONE;
    // Its +X along the shot's +Z.
    p.obj.rotation.y = -Math.PI / 2;
    parent.add(p.obj);
    return { obj: p.obj, stop: () => this.release(p, 0.12) };
  }

  /** A looping effect at `at` (a Nova Orbit casting circle, a fire) until stopped, when it shrinks away. */
  loop(id: VfxId, at: THREE.Vector3, o: VfxOpts = {}): VfxHandle {
    return id === 'basic_fire_01' ? this.flame(at, o) : this.flame(at, o, id);
  }

  /** A flame at `at`: opens, burns until stopped, then closes. `id`: an Orbit loop (the Phoenix Heart) instead. */
  flame(at: THREE.Vector3, o: VfxOpts = {}, id: VfxId = 'basic_fire_01'): VfxHandle {
    if (id !== 'basic_fire_01') {
      const p = this.spawn(id, 'main', { ...o, dir: undefined }, true);
      if (!p) return NONE;
      p.obj.rotation.y = Math.random() * Math.PI * 2;
      p.obj.position.copy(at);
      this.scene.add(p.obj);
      return { obj: p.obj, stop: () => this.release(p, 0.5) };
    }
    const t = this.templates.get('basic_fire_01');
    const p = this.spawn('basic_fire_01', 'open', o, true);
    if (!p || !t) return NONE;
    p.obj.position.copy(at);
    this.scene.add(p.obj);
    const burn = t.clips.get('burn');
    const close = t.clips.get('close');
    const open = p.mixer.existingAction(t.clips.get('open')!)!;
    open.setLoop(THREE.LoopOnce, 1);
    open.clampWhenFinished = true;
    p.mixer.addEventListener('finished', (e) => {
      if (e.action === open && burn && p.left === Infinity) {
        open.stop();
        p.mixer.clipAction(burn).play();
      }
    });
    return {
      obj: p.obj,
      stop: () => {
        if (p.left !== Infinity) return;
        p.mixer.stopAllAction();
        if (close) {
          const a = p.mixer.clipAction(close);
          a.setLoop(THREE.LoopOnce, 1);
          a.clampWhenFinished = true;
          a.play();
          p.left = close.duration;
        } else p.left = 0;
      },
    };
  }

  update(dt: number): void {
    for (let i = this.playing.length - 1; i >= 0; i--) {
      const p = this.playing[i];
      p.mixer.update(dt);
      if (p.fading > 0) {
        p.fading = Math.max(0, p.fading - dt);
        p.obj.scale.setScalar(p.scale * (p.fading / p.fade));
        if (p.fading === 0) p.left = 0;
      }
      p.left -= dt;
      if (p.left <= 0) {
        p.obj.removeFromParent();
        p.mixer.stopAllAction();
        p.mixer.uncacheRoot(p.obj);
        this.playing.splice(i, 1);
      }
    }
  }

  private release(p: Playing, fade: number): void {
    if (p.left !== Infinity) return;
    p.left = fade + 0.01;
    p.fade = p.fading = fade;
  }

  private spawn(id: VfxId, clipName: string, o: VfxOpts, looping: boolean): Playing | null {
    const t = this.templates.get(id);
    if (!t) {
      if (isOrbit(id)) void this.fetch(id);
      return null;
    }
    // Over the cap: a looping one (a shot's look, a flame) still goes; a burst is skipped.
    if (!looping && this.playing.length >= this.cap) return null;
    const clip = t.clips.get(clipName) ?? t.clips.values().next().value;
    if (!clip) return null;
    const obj = o.colour !== undefined ? this.recoloured(t, id, o.colour, o.bright ?? 1) : t.scene.clone();
    const scale = o.scale ?? 1;
    obj.scale.setScalar(scale);
    if (o.dir) obj.quaternion.setFromUnitVectors(X, v.copy(o.dir).normalize());
    else obj.rotation.y = Math.random() * Math.PI * 2;
    const mixer = new THREE.AnimationMixer(obj);
    // Crown Break plays twice as fast wherever it's used (14 Dec 2026, the creative director).
    const speed = (o.speed ?? 1) * (id.startsWith('crown') ? CROWN_SPEED : 1);
    mixer.timeScale = speed;
    const action = mixer.clipAction(clip);
    if (!looping) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    action.play();
    const p: Playing = { obj, mixer, left: looping ? Infinity : clip.duration / speed, fade: 0, fading: 0, scale };
    this.playing.push(p);
    return p;
  }

  /** A copy of the effect in `colour`: its colours made grey, the colour put on its materials and added on. */
  private recoloured(t: Template, id: VfxId, colour: THREE.ColorRepresentation, bright: number): THREE.Object3D {
    t.grey ??= greyed(t.scene);
    const obj = t.grey.clone();
    const c = new THREE.Color(colour);
    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const base = m.material as THREE.MeshBasicMaterial;
      const key = `${id}|${base.uuid}|${c.getHexString()}|${bright}`;
      let mat = this.materials.get(key);
      if (!mat) {
        const nm = base.clone();
        // The solid core stays near white so the middle of it reads hot; the rest takes the colour.
        nm.color.copy(c).multiplyScalar(bright);
        if (!base.transparent) nm.color.lerp(WHITE, 0.45);
        // Its colour as asked for, not greyed by the tone curve.
        nm.toneMapped = false;
        this.materials.set(key, (mat = nm));
      }
      m.material = mat;
    });
    return obj;
  }
}

const X = new THREE.Vector3(1, 0, 0);
const WHITE = new THREE.Color(1, 1, 1);
const v = new THREE.Vector3();

/** A clone whose meshes' vertex colours are grey (their brightness kept), for recolouring. */
function greyed(src: THREE.Object3D): THREE.Object3D {
  const out = src.clone();
  const done = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  out.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    let g = done.get(m.geometry);
    if (!g) {
      g = m.geometry.clone();
      const col = g.getAttribute('color') as THREE.BufferAttribute | undefined;
      if (col) {
        const out = new THREE.Float32BufferAttribute(col.count * col.itemSize, col.itemSize);
        for (let i = 0; i < col.count; i++) {
          // Brightness, lifted a little so the colour asked for shows through all of it.
          const l = Math.min(1, 0.15 + 0.85 * (0.3 * col.getX(i) + 0.59 * col.getY(i) + 0.11 * col.getZ(i)));
          out.setXYZ(i, l, l, l);
          if (col.itemSize === 4) out.setW(i, col.getW(i));
        }
        g.setAttribute('color', out);
      }
      done.set(m.geometry, g);
    }
    m.geometry = g;
  });
  return out;
}

/** Where a fire burns: a fixed place, or on something that moves (the forge's hearth, placed when its model comes). */
export interface FireSpot {
  at?: THREE.Vector3;
  anchor?: THREE.Object3D;
  /** The flame's size (the Phoenix Heart is about 2.9 m tall at 1). */
  scale: number;
}

/** Fires anywhere in the world (the Depths' braziers, the mine's lanterns, the forge): Hearths lights them too. */
export const FIRE_SPOTS: FireSpot[] = [];

const spotAt = (s: FireSpot, out: THREE.Vector3): THREE.Vector3 => (s.anchor ? s.anchor.getWorldPosition(out) : out.copy(s.at!));

/**
 * The world's fires (braziers, pedestals, the forge's hearth, lanterns): Nova Orbit's Phoenix Heart burning at each of
 * the nearest few to the camera (14 Dec 2026, the creative director: in place of the drawn flames), coming up as one
 * comes near and dying down as it's left behind. Its base sits a little down in the bowl.
 */
export class Hearths {
  private burning = new Map<FireSpot, VfxHandle>();
  private wait = 0;
  constructor(
    private readonly vfx: Vfx,
    private readonly spots: ReadonlyArray<FireSpot>,
    private readonly most = 10,
    private readonly reach = 45,
  ) {}

  /** `eye`: the camera's position. Checked a few times a second. */
  update(dt: number, eye: THREE.Vector3): void {
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.4;
    const p = new THREE.Vector3();
    const near = [...this.spots, ...FIRE_SPOTS]
      .map((s) => ({ s, d: spotAt(s, p).distanceToSquared(eye) }))
      .filter((x) => x.d < this.reach * this.reach)
      .sort((a, b) => a.d - b.d)
      .slice(0, this.most);
    const want = new Set(near.map((x) => x.s));
    for (const [s, h] of this.burning) if (!want.has(s)) (h.stop(), this.burning.delete(s));
    for (const { s } of near) {
      if (this.burning.has(s) || !this.vfx.has('phoenix')) continue;
      // The Phoenix Heart's flames rise from 1.34 below its middle: its base a touch into the coals.
      this.burning.set(s, this.vfx.flame(spotAt(s, p).clone().setY(p.y + 1.15 * s.scale), { scale: s.scale }, 'phoenix'));
    }
    // A fire on something that moves follows it.
    for (const [s, h] of this.burning) if (s.anchor) h.obj.position.copy(spotAt(s, p)).setY(p.y + 1.15 * s.scale);
  }

  get lit(): number {
    return this.burning.size;
  }
}
