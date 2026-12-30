/**
 * Skinned character models (Mixamo-rigged GLBs) and their animation library.
 *
 * Asset pipeline (see docs/ASSETS.md): every character GLB keeps its own bind pose; every clip in
 * anims.glb is stored *relative to the rest pose of the skeleton it was authored on*
 * (rotation deltas, hips offset in hip-heights, horizontal travel removed). At load we rebuild
 * each clip for each character's own rest pose, so one library drives every model.
 *
 * Gameplay never reads animation: rules in @alloy/game-rules decide timing, and this module only
 * maps a rules phase (windup / active / recovery, 0..1) onto the clip, with the clip's strike frame
 * placed inside the active window. That keeps the visible swing in step with the hit window.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { readySkins } from './skins';
import { PERSON_LOOKS, dressPerson } from './Person';
import { drawGrain, grainStarted } from '../finish/grain';
import { dressSmith, loadSmiths, type Person } from '../person';
import { gearFinish } from '../GearBuild';

/** ybot and xbot: Mixamo's unclothed base bodies, for modular armour (docs/armour-lab.md). */
export type CharacterId =
  | 'maria'
  | 'exo'
  | 'eve'
  | 'demon'
  | 'heraklios'
  | 'maw'
  | 'ybot'
  | 'xbot'
  // The creative director's enemies and townsfolk (Dec 2026; animSets.ts says who wears which).
  | 'ubrella'
  | 'nightshade'
  | 'pumpkinhulk'
  | 'skelzombie'
  | 'survivor'
  | 'vampire'
  | 'ch05'
  | 'ch25'
  // 14 Dec 2026: the Penitent's werewolf and the Merewife's Giant (Mutant).
  | 'werewolf'
  | 'giant_mutant'
  // The Sow (14 Dec 2026): Muru's Stelae Knight, with its greatsword.
  | 'stelae';
export type PlayerCharacterId = 'maria' | 'exo' | 'ybot' | 'xbot';

/**
 * The characters a player can choose: the two base bodies, dressed as people (Person.ts), which worn armour is made
 * for (docs/armour-lab.md). Maria and Exo, who come dressed (their outfit is the model), are set aside for now
 * (14 Dec 2026, the creative director); their models still load, for anyone still on an older copy of the game.
 */
export const PLAYER_CHARACTERS: Array<{ id: PlayerCharacterId; name: string; blurb: string }> = [
  { id: 'ybot', name: 'Smith (broad)', blurb: 'Wears the armour you forge' },
  { id: 'xbot', name: 'Smith (slim)', blurb: 'Wears the armour you forge' },
];
export const DEFAULT_PLAYER_CHARACTER: PlayerCharacterId = 'ybot';
/** Any character a player may be seen as (another player on an older copy may still be Maria or Exo). */
export function isPlayerCharacter(v: unknown): v is PlayerCharacterId {
  return v === 'maria' || v === 'exo' || v === 'ybot' || v === 'xbot';
}
/** A character a player can choose now: Maria was the slim smith's place, Exo the broad one's. */
export function playableCharacter(v: unknown): PlayerCharacterId {
  if (v === 'maria') return 'xbot';
  if (v === 'exo') return 'ybot';
  return v === 'ybot' || v === 'xbot' ? v : DEFAULT_PLAYER_CHARACTER;
}


export interface ClipMeta {
  duration: number;
  /** Strike moment (s) of the clip's effector. */
  peak: number;
  effector: string;
  /** Root travel in hip-heights per second (x = character left, z = forward) before it was removed. */
  travel: [number, number];
}

interface CharacterMeta {
  file: string;
  v: string;
  name: string;
  heightCm: number;
  hipsY: number;
  handLenCm: number;
  hand?: { grip: number[]; dir: number[]; width: number[] };
  /** A base body (docs/armour-lab.md): loaded only when asked for, not at start-up. */
  base?: boolean;
  /**
   * A weapon that came with the model, as its own file (humanoid.mjs: grip at the origin, blade down −y, metres at the
   * model's own size): the Stelae Knight's greatsword. `body.prop()` gives a copy for the hand.
   */
  prop?: string;
  /** The prop file's own version (cache-busting apart from the body's). */
  propV?: string;
}

interface Manifest {
  version: number;
  characters: Record<CharacterId, CharacterMeta>;
  anims: { file: string; v: string };
  clips: Record<string, ClipMeta>;
}

type Rest = Record<string, { q: THREE.Quaternion; p: THREE.Vector3 }>;

interface Template {
  meta: CharacterMeta;
  scene: THREE.Object3D;
  rest: Rest;
  prop?: THREE.Object3D;
}

class Library {
  readonly templates = new Map<CharacterId, Template>();
  readonly source = new Map<string, THREE.AnimationClip>();
  private readonly perChar = new Map<CharacterId, Map<string, THREE.AnimationClip>>();
  constructor(readonly manifest: Manifest) {}

  clip(char: CharacterId, id: string): THREE.AnimationClip | null {
    let m = this.perChar.get(char);
    if (!m) this.perChar.set(char, (m = new Map()));
    let c = m.get(id);
    if (!c) {
      const src = this.source.get(id);
      const t = this.templates.get(char);
      if (!src || !t) return null;
      c = retargetClip(src, t.rest, SWINGS.has(id) ? SWING_REACH : Infinity);
      m.set(id, c);
    }
    return c;
  }
}

let library: Library | null = null;

export function charactersReady(): boolean {
  return library !== null;
}

export function clipMeta(id: string): ClipMeta | null {
  return library?.manifest.clips[id] ?? null;
}

function captureRest(root: THREE.Object3D): Rest {
  const rest: Rest = {};
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) rest[o.name] = { q: o.quaternion.clone(), p: o.position.clone() };
  });
  return rest;
}

/**
 * The player's swings, and the furthest one may draw the body from where the player stands (hip-heights, about a metre
 * each). The pipeline takes a clip's travel out as a steady drift, so one that stands, leaps and lands still leaps: the
 * overhead finisher (a third swing, a thrust, a slam, a fireball) drew the player 1.3 m ahead, inside whatever was close,
 * then slid them back (Neal, 12 Dec 2026). The rules move the player (an attack's lunge); the clip only leans into it.
 */
const SWINGS = new Set(['p_light1', 'p_light2', 'p_light3', 'p_heavy', 'p_guardbreaker', 'p_storm_arc']);
const SWING_REACH = 0.5;

/** How much of its travel across the ground a clip keeps, to stay within `reach` hip-heights of its place. */
function travelKept(hips: ArrayLike<number>, reach: number): number {
  let furthest = 0;
  for (let i = 0; i < hips.length; i += 3) furthest = Math.max(furthest, Math.hypot(hips[i], hips[i + 2]));
  return furthest > reach ? reach / furthest : 1;
}

/** Rebuild a rest-relative library clip for one skeleton's rest pose, keeping within `reach` hip-heights of its place. */
export function retargetClip(clip: THREE.AnimationClip, rest: Rest, reach = Infinity): THREE.AnimationClip {
  const hipsH = rest.Hips?.p.y ?? 100;
  const tracks: THREE.KeyframeTrack[] = [];
  const d = new THREE.Quaternion();
  const q = new THREE.Quaternion();
  for (const t of clip.tracks) {
    const dot = t.name.lastIndexOf('.');
    const bone = t.name.slice(0, dot);
    const prop = t.name.slice(dot + 1);
    const r = rest[bone];
    if (!r) continue;
    if (prop === 'quaternion') {
      const v = new Float32Array(t.values.length);
      for (let i = 0; i < v.length; i += 4) {
        d.fromArray(t.values, i);
        q.copy(r.q).multiply(d).toArray(v, i);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(t.name, Array.from(t.times), Array.from(v)));
    } else if (prop === 'position' && bone === 'Hips') {
      const v = new Float32Array(t.values.length);
      const kept = travelKept(t.values, reach);
      for (let i = 0; i < v.length; i += 3) {
        v[i] = r.p.x + t.values[i] * hipsH * kept;
        v[i + 1] = r.p.y + t.values[i + 1] * hipsH;
        v[i + 2] = r.p.z + t.values[i + 2] * hipsH * kept;
      }
      tracks.push(new THREE.VectorKeyframeTrack(t.name, Array.from(t.times), Array.from(v)));
    }
  }
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

/**
 * Load the manifest, every character and the animation library. Resolves false (and the game keeps
 * its procedural placeholder rigs) if anything is missing or fails to load.
 */
export async function loadCharacters(onProgress?: (fraction: number) => void, opts: { bases?: boolean; asked?: () => void } = {}): Promise<boolean> {
  if (library) return true;
  const base = `${import.meta.env.BASE_URL}models/`;
  if (opts.bases !== false) void drawGrain(); // (in the background, from the first moment: loadSmiths waits for it)
  try {
    const res = await fetch(`${base}manifest.json`, { cache: 'no-cache' });
    if (!res.ok) return false;
    const manifest = (await res.json()) as Manifest;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const files: Array<{ url: string; key: CharacterId | 'anims' }> = [
      // Base bodies are playable characters too, so they load with the rest unless a caller opts out.
      ...(Object.keys(manifest.characters) as CharacterId[]).filter((id) => opts.bases !== false || !manifest.characters[id].base).map((id) => ({ url: `${base}${manifest.characters[id].file}?v=${manifest.characters[id].v}`, key: id })),
      { url: `${base}${manifest.anims.file}?v=${manifest.anims.v}`, key: 'anims' as const },
    ];
    let done = 0;
    const lib = new Library(manifest);
    const asked = files.map((f) => ({ ...f, file: loader.loadAsync(f.url) }));
    const smiths = opts.bases === false ? null : loadSmiths(base);
    await grainStarted();
    opts.asked?.();
    await smiths;
    await Promise.all(
      asked.map(async (f) => {
        const gltf = await f.file;
        if (f.key === 'anims') {
          for (const a of gltf.animations) lib.source.set(a.name, a);
        } else {
          const scene = gltf.scene;
          const meta = manifest.characters[f.key];
          // A model unit is a centimetre. From the middle of the body, 1.6 times its height holds every move: an
          // outstretched arm, a fall, and the hounds' leap, which goes farthest (1.5: out-of-sight.test.ts checks).
          readySkins(scene, new THREE.Vector3(0, meta.heightCm / 2, 0), meta.heightCm * 1.6, meta.base);
          const prop = meta.prop ? (await loader.loadAsync(`${base}${meta.prop}?v=${meta.propV ?? meta.v}`).catch(() => null))?.scene : undefined;
          prop?.traverse((o) => ((o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).castShadow = true) : null));
          lib.templates.set(f.key, { meta, scene, rest: captureRest(scene), prop });
        }
        onProgress?.(++done / files.length);
      }),
    );
    library = lib;
    return true;
  } catch (e) {
    console.warn('Character models unavailable, using placeholder rigs.', e);
    return false;
  }
}

// ---------------------------------------------------------------------------------------------
// Animation requests (what an entity asks its body to show this frame)
// ---------------------------------------------------------------------------------------------

/** Clips used for locomotion. Missing directional clips fall back to walk/run. */
export interface LocoSet {
  idle: string;
  walk: string;
  run: string;
  back?: string;
  left?: string;
  right?: string;
}

export type AnimRequest =
  /**
   * Speed in m/s; dir is the movement direction in the character's frame (x = left, z = forward). `set`: other
   * locomotion clips than the body's own (a greatsword's stance: animSets.ts heldAnims).
   */
  | { kind: 'loco'; speed: number; dirX?: number; dirZ?: number; set?: LocoSet }
  /** Show a clip at an explicit time (seconds into the clip; clamped). */
  | { kind: 'clip'; clip: string; time: number; fade?: number }
  /** Loop a clip at its natural speed. */
  | { kind: 'loop'; clip: string; rate?: number; fade?: number };

export interface PhaseShape {
  /** Seconds of clip before the strike frame shown during the windup. */
  lead: number;
  /** Seconds of clip around the strike frame shown during the active window. */
  before: number;
  after: number;
  /** Seconds of clip after the active window shown during recovery. */
  tail: number;
}

const DEFAULT_SHAPE: PhaseShape = { lead: 0.45, before: 0.06, after: 0.1, tail: 0.5 };

/**
 * Map a rules phase onto clip time so the strike frame lands just inside the active window:
 * windup plays [peak - lead, peak - before], active plays [peak - before, peak + after],
 * recovery plays [peak + after, peak + after + tail].
 */
export function phaseClipTime(clip: string, phase: 'windup' | 'active' | 'recovery', k: number, shape: Partial<PhaseShape> = {}): number {
  const m = clipMeta(clip);
  if (!m) return 0;
  const s = { ...DEFAULT_SHAPE, ...shape };
  const kk = Math.max(0, Math.min(1, k));
  const a0 = Math.max(0, m.peak - s.before);
  const start = Math.max(0, Math.min(a0, m.peak - s.lead));
  const a1 = Math.min(m.duration, m.peak + s.after);
  const end = Math.min(m.duration, a1 + s.tail);
  if (phase === 'windup') return start + (a0 - start) * kk;
  if (phase === 'active') return a0 + (a1 - a0) * kk;
  return a1 + (end - a1) * kk;
}

// ---------------------------------------------------------------------------------------------
// Body: one animated character instance
// ---------------------------------------------------------------------------------------------

/**
 * Set `out` (to be a child of `toBone`) to the mirror image of the grip frame `grip` across the character's middle (its
 * root's X = 0 plane). A mirror image is left-handed, so its Z is turned back: X and Y (the knuckles' and the thumb's
 * sides) mirror, and the frame stays a rotation. Call it in the rest pose.
 */
export function mirrorGrip(root: THREE.Object3D, grip: THREE.Object3D, toBone: THREE.Object3D, out: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const inRoot = (o: THREE.Object3D) => root.matrixWorld.clone().invert().multiply(o.matrixWorld);
  const r = inRoot(grip);
  const x = new THREE.Vector3();
  const y = new THREE.Vector3();
  const z = new THREE.Vector3();
  r.extractBasis(x, y, z);
  const scale = x.length();
  const mirror = (v: THREE.Vector3) => v.set(-v.x, v.y, v.z).normalize().multiplyScalar(scale);
  mirror(x);
  mirror(y);
  mirror(z).negate();
  const p = new THREE.Vector3().setFromMatrixPosition(r);
  const l = new THREE.Matrix4().makeBasis(x, y, z).setPosition(-p.x, p.y, p.z);
  inRoot(toBone).invert().multiply(l).decompose(out.position, out.quaternion, out.scale);
}

interface Slot {
  action: THREE.AnimationAction;
  weight: number;
  target: number;
  fade: number;
  manual: boolean;
}

export class CharacterBody {
  /** Add this to the scene graph (feet at the origin, facing +Z, height in metres). */
  readonly root = new THREE.Group();
  /**
   * Right-hand grip frame in metres: a weapon's grip goes at the origin, blade along local -Y (out of the thumb side of
   * the fist), its leading edge along -X (the knuckles' side).
   */
  readonly rHand = new THREE.Group();
  /** Left-hand grip frame: the right one mirrored across the body, with the same axes (-Y thumb side, -X knuckles). */
  readonly lHand = new THREE.Group();
  readonly materials: THREE.MeshStandardMaterial[] = [];
  readonly coreMaterial?: THREE.MeshStandardMaterial;
  readonly heightM: number;
  /** A base body (unclothed, for worn armour; docs/armour-lab.md). */
  readonly isBase: boolean;
  /** Metres per model unit. */
  readonly unit: number;
  /** A painted base body's hair (Person.ts), hidden under a helmet. */
  private hair: THREE.Object3D[] = [];
  /** A base body's smith (person/), whose clothes and hair give way to what's worn over them. */
  readonly person: Person | null = null;
  private readonly over = { helmet: false, armour: [] as string[], covers: [] as THREE.Box3[] };
  private readonly model: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;
  private readonly slots = new Map<string, Slot>();
  private readonly bones = new Map<string, THREE.Object3D | null>();
  /** Laid over each frame's animation before anything else reads it: how a held weapon is held (Holds.ts). */
  readonly poses = new Set<(dt: number) => void>();
  /** Run after each frame's animation (worn capes hang from it: CapeCloth). */
  readonly afterUpdate = new Set<(dt: number) => void>();

  constructor(
    readonly id: CharacterId,
    heightM: number,
    readonly loco: LocoSet,
  ) {
    const t = library!.templates.get(id)!;
    this.heightM = heightM;
    this.isBase = !!t.meta.base;
    this.unit = heightM / t.meta.heightCm;
    this.model = cloneSkinned(t.scene);
    this.model.scale.setScalar(this.unit);
    this.root.add(this.model);
    this.model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const clone = (mat: THREE.Material) => {
        const c = (mat as THREE.MeshStandardMaterial).clone();
        this.materials.push(c);
        return c;
      };
      m.material = Array.isArray(m.material) ? m.material.map(clone) : clone(m.material);
      if (t.meta.base) {
        // Dressed as a person (Person.ts): the colour is painted on each vertex, so the material is plain white cloth.
        for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[]) {
          mat.color.set('#ffffff');
          mat.vertexColors = true;
          mat.roughness = 0.85;
          mat.metalness = 0;
        }
      }
    });
    if (t.meta.base && (id === 'ybot' || id === 'xbot')) {
      this.person = gearFinish() ? dressSmith(this, id) : null;
      const painted = this.person ? null : dressPerson(this.model, PERSON_LOOKS[id], t.meta.heightCm * this.unit);
      this.materials.push(...(this.person ?? painted!).materials);
      this.hair = painted?.hair ?? [];
    }
    this.mixer = new THREE.AnimationMixer(this.model);

    // Hand attachments. The grip frame was measured from Maria's own sword prop and is shared by
    // every Mixamo rig (same hand-bone axes), scaled by hand size.
    const ref = library!.manifest.characters.maria;
    const hand = t.meta.hand ?? ref.hand;
    const rBone = this.model.getObjectByName('RightHand');
    const lBone = this.model.getObjectByName('LeftHand');
    if (rBone && hand) {
      const k = t.meta.handLenCm / ref.handLenCm;
      const y = new THREE.Vector3().fromArray(hand.dir).negate();
      const x = new THREE.Vector3().fromArray(hand.width);
      x.addScaledVector(y, -x.dot(y)).normalize();
      const z = new THREE.Vector3().crossVectors(x, y).normalize();
      this.rHand.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
      this.rHand.position.fromArray(hand.grip).multiplyScalar(k);
      // The measured grip is at the little-finger edge of the hand, so a handle's middle sat there and the hand rode up
      // against the guard (creative director, 1 Dec). Slide along the handle to the middle of this hand's knuckles.
      const knuckles = ['Index1', 'Middle1', 'Ring1', 'Pinky1'].map((f) => rBone.children.find((c) => c.name.replace(/^mixamorig:?/, '') === `RightHand${f}`)).filter((c): c is THREE.Object3D => !!c);
      if (knuckles.length) {
        const centre = knuckles.reduce((s, c) => s.add(c.position), new THREE.Vector3()).divideScalar(knuckles.length);
        const along = y.clone().negate().normalize(); // toward the blade, in the hand bone's space
        this.rHand.position.addScaledVector(along, centre.sub(this.rHand.position).dot(along));
      }
      this.rHand.scale.setScalar(1 / this.unit);
      rBone.add(this.rHand);
    } else this.root.add(this.rHand);
    if (lBone) {
      this.lHand.scale.setScalar(1 / this.unit);
      // The left grip: the right one mirrored across the body in the rest (T) pose, which is symmetric. A mirror turns a
      // frame inside out, so its Z is flipped back: -Y stays the thumb side and -X the knuckles, as in the right hand.
      if (this.rHand.parent === rBone) mirrorGrip(this.root, this.rHand, lBone, this.lHand);
      lBone.add(this.lHand);
    } else this.root.add(this.lHand);
  }

  /** A bone of this character's skeleton by its plain name (Hips, LeftForeArm…), or null. */
  bone(name: string): THREE.Object3D | null {
    let b = this.bones.get(name);
    if (b === undefined) this.bones.set(name, (b = this.model.getObjectByName(name) ?? null));
    return b;
  }

  /** Native ground speed (m/s) of a locomotion clip on this character. */
  nativeSpeed(clip: string): number {
    const m = clipMeta(clip);
    const hipsM = (library!.templates.get(this.id)!.meta.hipsY ?? 100) * this.unit;
    return m ? Math.max(0.3, Math.hypot(m.travel[0], m.travel[1]) * hipsM) : 1;
  }

  private slot(clip: string): Slot | null {
    let s = this.slots.get(clip);
    if (!s) {
      const c = library!.clip(this.id, clip);
      if (!c) return null;
      const action = this.mixer.clipAction(c);
      action.setEffectiveWeight(0);
      action.play();
      s = { action, weight: 0, target: 0, fade: 0.15, manual: false };
      this.slots.set(clip, s);
    }
    return s;
  }

  private want(clip: string, weight: number, fade: number): Slot | null {
    const s = this.slot(clip);
    if (!s) return null;
    s.target = Math.max(s.target, weight);
    s.fade = fade;
    if (s.weight === 0 && weight > 0 && !s.action.isRunning()) s.action.play();
    return s;
  }

  update(dt: number, req: AnimRequest): void {
    for (const s of this.slots.values()) s.target = 0;
    if (req.kind === 'clip') {
      const s = this.want(req.clip, 1, req.fade ?? 0.08);
      if (s) {
        s.manual = true;
        s.action.timeScale = 0;
        s.action.time = Math.max(0, Math.min(s.action.getClip().duration - 1e-3, req.time));
      }
    } else if (req.kind === 'loop') {
      const s = this.want(req.clip, 1, req.fade ?? 0.18);
      if (s) {
        s.manual = false;
        s.action.timeScale = req.rate ?? 1;
      }
    } else {
      this.locomotion(req.speed, req.dirX ?? 0, req.dirZ ?? 1, req.set ?? this.loco);
    }
    // Incoming clips fade in at their own rate, outgoing ones at the incoming rate; weights are
    // then normalised so the pose never blends toward the bind (T) pose mid-transition.
    const reqFade = req.kind === 'loco' ? 0.18 : (req.fade ?? (req.kind === 'clip' ? 0.08 : 0.18));
    let total = 0;
    for (const s of this.slots.values()) {
      const rate = dt / Math.max(0.01, s.target > 0 ? s.fade : reqFade);
      s.weight = s.target > s.weight ? Math.min(s.target, s.weight + rate) : Math.max(s.target, s.weight - rate);
      total += s.weight;
    }
    for (const s of this.slots.values()) {
      s.action.setEffectiveWeight(total > 0 ? s.weight / total : 0);
      if (s.weight === 0 && s.target === 0 && s.action.isRunning()) s.action.stop();
    }
    this.mixer.update(dt);
    for (const f of this.poses) f(dt);
    for (const f of this.afterUpdate) f(dt);
  }

  private locomotion(speed: number, dx: number, dz: number, L: LocoSet): void {
    const idle = Math.max(0, Math.min(1, 1 - speed / 0.9));
    this.want(L.idle, idle, 0.2)?.action.setEffectiveTimeScale(1);
    if (idle >= 1) return;
    const move = 1 - idle;
    const len = Math.hypot(dx, dz) || 1;
    const x = dx / len;
    const z = dz / len;
    let fw = Math.max(0, z);
    let bw = L.back ? Math.max(0, -z) : 0;
    let lw = L.left ? Math.max(0, x) : 0;
    let rw = L.right ? Math.max(0, -x) : 0;
    if (!L.back) fw += Math.max(0, -z); // no back clip: walk forward
    if (!L.left) fw += Math.max(0, x);
    if (!L.right) fw += Math.max(0, -x);
    const sum = fw + bw + lw + rw || 1;
    fw /= sum;
    bw /= sum;
    lw /= sum;
    rw /= sum;
    const scaled = (clip: string, w: number) => {
      if (w <= 0.001) return;
      const s = this.want(clip, w, 0.18);
      if (s) {
        s.manual = false;
        s.action.timeScale = Math.max(0.5, Math.min(1.8, speed / this.nativeSpeed(clip)));
      }
    };
    // Walk -> run blend for the forward direction.
    const walkTop = this.nativeSpeed(L.walk) * 1.3;
    const runFrom = this.nativeSpeed(L.run) * 0.7;
    const r = Math.max(0, Math.min(1, (speed - walkTop) / Math.max(0.3, runFrom - walkTop)));
    scaled(L.walk, move * fw * (1 - r));
    scaled(L.run, move * fw * r);
    if (L.back) scaled(L.back, move * bw);
    if (L.left) scaled(L.left, move * lw);
    if (L.right) scaled(L.right, move * rw);
  }

  /**
   * A copy of the weapon this model came with (CharacterMeta.prop), sized to the body as it was modelled: its metres
   * are at the model's own height, and the body is drawn at `heightM`. Null when it has none.
   */
  prop(): THREE.Object3D | null {
    const t = library!.templates.get(this.id)!;
    if (!t.prop) return null;
    const p = t.prop.clone();
    p.scale.setScalar(this.heightM / (t.meta.heightCm / 100));
    return p;
  }

  /** Show or hide a base body's hair (hidden under a helmet, so it doesn't come through it). */
  showHair(on: boolean): void {
    for (const h of this.hair) h.visible = on;
    this.over.helmet = !on;
    this.redress();
  }

  /** What's worn on a base body: armour by type, and the space it takes up (BodyTuck's coversOf). */
  wearing(armour: string[], covers: THREE.Box3[]): void {
    this.over.armour = armour;
    this.over.covers = covers;
    this.redress();
  }

  private redress(): void {
    this.person?.under(new Set([...this.over.armour, ...(this.over.helmet ? ['helmet'] : [])]), this.over.covers);
  }

  setTint(color: THREE.Color | null, intensity = 0): void {
    for (const m of this.materials) {
      if (color) {
        m.emissive.copy(color);
        m.emissiveIntensity = intensity;
      } else if (m.userData.baseEmissive !== undefined) {
        m.emissive.set(m.userData.baseEmissive as string);
        m.emissiveIntensity = m.userData.baseIntensity as number;
      }
    }
  }

  snapshotEmissive(): void {
    for (const m of this.materials) {
      m.userData.baseEmissive = '#' + m.emissive.getHexString();
      m.userData.baseIntensity = m.emissiveIntensity;
    }
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.root.removeFromParent();
    this.person?.dispose();
    for (const m of this.materials) m.dispose();
  }
}

export function createBody(id: CharacterId, heightM: number, loco: LocoSet): CharacterBody | null {
  if (!library?.templates.has(id)) return null;
  const b = new CharacterBody(id, heightM, loco);
  b.snapshotEmissive();
  return b;
}
