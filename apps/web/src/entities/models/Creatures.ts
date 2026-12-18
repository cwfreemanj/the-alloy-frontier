/**
 * Authored creatures (11 Dec 2026): enemies drawn with a downloaded model that has its own skeleton and its own clips,
 * in place of the block rig they stood in until then. Each plays what its model has (an idle, a walk, an attack, a
 * flight) and the rest is done by moving the whole body: a wind-up that rears back, a lunge, a stagger that rocks, a
 * fall onto its side. The files are made small by tools/asset-pipeline/creatures.mjs (512 px colour, meshopt).
 *
 * The creative director's to change: which enemy wears which model, how big, which part of a clip is which move.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { reelTime } from './reel';
import { readySkins } from './skins';

/** A part of one of a model's clips, in seconds (all of it when no range is given). */
export interface ClipPart {
  clip: string;
  from?: number;
  to?: number;
}

export interface CreatureSpec {
  /** File under models/creatures/. */
  file: string;
  /** How big it's drawn (metres): its height, or for a flier its length nose to tail. */
  size: number;
  fit: 'height' | 'length';
  idle?: ClipPart;
  move?: ClipPart;
  /** Any attack's clip; `attacks` names one per attack id (its wind-up, strike and recovery laid out as `attack`'s). */
  attack?: ClipPart;
  attacks?: Record<string, ClipPart>;
  /** Played through once, from the moment it starts; where a model has none, the whole body moves instead. */
  guard?: ClipPart;
  stagger?: ClipPart;
  death?: ClipPart;
  /** Seconds of its stagger clip (most rocked back, half) it sways between for as long as it's stunned (reel.ts). */
  reel?: [number, number];
  /** How fast it travels in its move clip (m/s): the clip plays faster or slower to keep its feet with the ground. */
  moveSpeed?: number;
  /** The bone that carries its travel through a clip: kept in place, since the game moves the enemy itself. */
  travelBone?: string;
  /** Which of that bone's position axes are its travel across the ground (default x and z; a Z-up rig's are x and y). */
  travelAxes?: [number, number];
  /** It flies this high (metres), bobbing. */
  hover?: number;
  /** Turned this far (radians) so it faces the way it moves. */
  yaw?: number;
  /** A wash over its own colours (multiplied in), with a faint glow of its own: a frost on rock, say. */
  tint?: { color: string; glow?: string; glowStrength?: number };
  /**
   * Frost forming on it (14 Dec 2026, the creative director: the Frazil's tint "too dark ... more like frost forming on
   * the stones"): its own colours a little brighter, and rime in patches, thickest on what faces up and in its hollows'
   * edges, sparkling faintly. `amount`: how much of it is frosted (0 to 1).
   */
  frost?: { amount: number; colour?: string; brighten?: number };
}

/** Models here that aren't enemies: ambient life (world/Critters.ts). */
export const AMBIENT: ReadonlySet<string> = new Set(['crab']);

/** Which enemies wear which model (the block rig's placeholders, replaced), and the ambient creatures (AMBIENT). */
export const CREATURES: Record<string, CreatureSpec> = {
  // The Ember Minotaur (the Clinker until 18 Dec 2026), a twin-bladed brute that guards and slams: Toni García Vilche's
  // Minotaur (CC BY 4.0). Its one long clip is a walk, a horizontal swipe of both blades, a turn to its T-pose, an
  // overhead slam of both blades and a ready stance; each is cut out on its own (18 Dec 2026, the creative director:
  // it flew all over the place and moved stiffly). The walk is one stride cycle (1.3 s, it loops seamlessly); each
  // attack is cut so its blow lands as the strike begins (45% in); its guard is the swipe's wind-up held, both blades
  // crossed before its chest (the ready stance turned it half away).
  clinker: {
    file: 'minotaur.glb',
    size: 2.7,
    fit: 'height',
    idle: { clip: 'Idle' },
    move: { clip: 'Walk/Attack', from: 0, to: 1.3 },
    attack: { clip: 'Walk/Attack', from: 2.95, to: 3.58 },
    attacks: {
      bash: { clip: 'Walk/Attack', from: 2.95, to: 3.58 }, // both blades swept across
      slagfall: { clip: 'Walk/Attack', from: 4.05, to: 5.4 }, // both blades raised and brought down, into a crouch
    },
    guard: { clip: 'Walk/Attack', from: 3.12, to: 3.16 }, // the blades crossed before its chest, held
    moveSpeed: 1.55,
    // Its root is Z-up: it travels along its own y (not z), and z is its height.
    travelBone: 'Position_01',
    travelAxes: [0, 1],
  },
  // The Tuyère, which keeps its distance and breathes a long blast: DJMaesen's Lizardman (CC BY 4.0), idle only.
  tuyere: { file: 'lizardman.glb', size: 2.0, fit: 'height', idle: { clip: 'idleloop' } },
  // The Newfound Wyvern (glass_wisp; the Glass Wisp until 14 Dec 2026), a hovering caster: LasquetiSpice's Animated Dragon (CC BY 4.0), always in flight, glass-tinted.
  glass_wisp: { file: 'wyrm.glb', size: 2.4, fit: 'length', idle: { clip: 'Flying' }, hover: 1.5 },
  // The Puckfist (the Deepwood), squat and quick to burst: DM-913's Cyclops Rig (CC BY 4.0), idle only; its puff and
  // its burst keep their rules, the body rears and lunges as a whole (12 Dec 2026).
  puckfist: { file: 'cyclops.glb', size: 1.8, fit: 'height', idle: { clip: 'Idle' } },
  // Not an enemy: the fiddler crabs on the riverbanks (world/Critters.ts). Bohdan Lvov's Dancing Crab – Uca
  // Mjoebergi (CC BY 4.0), dancing (14 Dec 2026).
  crab: { file: 'crab.glb', size: 0.32, fit: 'length', idle: { clip: 'Dance' } },
  // The Frazil (Rimeglass Hollow), grown to a golem's size (14 Dec 2026, the creative director): the Golem Animation
  // download (CC BY 4.0), with its own idle, walk and attacks, and frost over its rock. Its Sliver is a backhand.
  frazil: {
    file: 'golem.glb',
    size: 2.3,
    fit: 'height',
    idle: { clip: 'idle' },
    move: { clip: 'walkNormal' },
    moveSpeed: 1.3,
    attack: { clip: 'attack6' },
    attacks: { sliver: { clip: 'attack6' } },
    frost: { amount: 0.6, colour: '#eef7ff', brighten: 1.5 },
  },
  // The Quarry Sentinel, a construct guard with a glowing core: BlakkMato's Boss Emiss Test (CC BY 4.0). It came as a
  // still mesh; tools/asset-pipeline/sentinel-rig.mjs gave it a skeleton and its clips (12 Dec 2026): a breathing idle,
  // a stomping walk, the Piston Jab, the Ironglass Quake's overhead slam, a crossed-arm guard, a stagger and a fall.
  sentinel: {
    file: 'sentinel_knight.glb',
    size: 2.5,
    fit: 'height',
    idle: { clip: 'Idle' },
    move: { clip: 'Walk' },
    moveSpeed: 0.9,
    attack: { clip: 'Jab' },
    attacks: { piston: { clip: 'Jab' }, quake: { clip: 'Quake' } },
    guard: { clip: 'Guard' },
    stagger: { clip: 'Stagger' },
    reel: [0.12, 0.3],
    death: { clip: 'Death' },
  },
};

interface Template {
  spec: CreatureSpec;
  scene: THREE.Object3D;
  clips: Map<string, THREE.AnimationClip>;
  /** Scale and offset that stand it on the ground at its size, facing +z. */
  scale: number;
  offset: THREE.Vector3;
}

const templates = new Map<string, Template>();
let loading: Promise<boolean> | null = null;

/** Cut a part of a clip into its own clip, with the travel bone held where it starts. */
export function partOf(source: THREE.AnimationClip, part: ClipPart, travelBone?: string, travelAxes: [number, number] = [0, 2], anchor?: ArrayLike<number>): THREE.AnimationClip {
  const from = part.from ?? 0;
  const to = part.to ?? source.duration;
  const tracks: THREE.KeyframeTrack[] = [];
  for (const t of source.tracks) {
    const times: number[] = [];
    const values: number[] = [];
    const n = t.getValueSize();
    for (let i = 0; i < t.times.length; i++) {
      if (t.times[i] < from - 1e-4 || t.times[i] > to + 1e-4) continue;
      times.push(t.times[i] - from);
      for (let k = 0; k < n; k++) values.push(t.values[i * n + k]);
    }
    if (!times.length) continue;
    // The travel stays out: the bone keeps one place across the ground (its height still moves): where it stands at
    // rest if given (so every part of a long clip stands in the same spot: 18 Dec 2026, the Ember Minotaur jumped
    // metres between its walk, its blows and its idle), else where the part starts.
    if (travelBone && t.name === `${travelBone}.position`) {
      const at = travelAxes.map((a) => anchor?.[a] ?? values[a]);
      for (let i = 0; i < times.length; i++) travelAxes.forEach((a, j) => (values[i * 3 + a] = at[j]));
    }
    const Track = t.constructor as new (name: string, times: number[], values: number[]) => THREE.KeyframeTrack;
    tracks.push(new Track(t.name, times, values));
  }
  return new THREE.AnimationClip(`${source.name}|${from}-${to}`, to - from, tracks);
}

/** Its bounds as drawn at the start of a clip (skinned), so the size and footing are its posed ones. */
function posedBounds(scene: THREE.Object3D, clip: THREE.AnimationClip | null): THREE.Box3 {
  if (clip) {
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(clip).play();
    mixer.setTime(0);
  }
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    const p = m.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i += 3) {
      v.fromBufferAttribute(p, i);
      if (m.isSkinnedMesh) m.applyBoneTransform(i, v);
      box.expandByPoint(v.applyMatrix4(m.matrixWorld));
    }
  });
  return box;
}

/** Load every creature's model once (with the characters, at start). False if any failed: those keep the block rig. */
export function loadCreatures(): Promise<boolean> {
  if (loading) return loading;
  const base = `${import.meta.env.BASE_URL}models/creatures/`;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const byFile = new Map<string, Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] }>>();
  loading = Promise.all(
    Object.entries(CREATURES).map(async ([type, spec]) => {
      try {
        if (!byFile.has(spec.file)) byFile.set(spec.file, loader.loadAsync(`${base}${spec.file}`));
        const gltf = await byFile.get(spec.file)!;
        const source = new Map(gltf.animations.map((a) => [a.name, a]));
        const clips = new Map<string, THREE.AnimationClip>();
        const parts: Array<[string, ClipPart | undefined]> = [
          ['idle', spec.idle],
          ['move', spec.move],
          ['attack', spec.attack],
          ['guard', spec.guard],
          ['stagger', spec.stagger],
          ['death', spec.death],
          ...Object.entries(spec.attacks ?? {}).map(([id, part]): [string, ClipPart] => [`attack:${id}`, part]),
        ];
        // Where the travelling bone stands at rest: every part of a clip is held there.
        const rest = spec.travelBone ? gltf.scene.getObjectByName(spec.travelBone)?.position.toArray() : undefined;
        for (const [key, part] of parts) {
          const src = part && source.get(part.clip);
          if (part && src) clips.set(key, partOf(src, part, spec.travelBone, spec.travelAxes, rest));
        }
        const scene = cloneSkinned(gltf.scene);
        const box = posedBounds(scene, clips.get('idle') ?? clips.get('move') ?? null);
        const size = box.getSize(new THREE.Vector3());
        const scale = spec.size / Math.max(1e-6, spec.fit === 'height' ? size.y : Math.max(size.x, size.z));
        const centre = box.getCenter(new THREE.Vector3());
        const offset = new THREE.Vector3(-centre.x * scale, -box.min.y * scale, -centre.z * scale);
        // Three times as far as the corners of its standing pose: room for its wings, its blows and its fall, and for
        // the Ember Minotaur, whose clips carried it well away from where it stood.
        readySkins(scene, centre, size.length() * 1.5);
        templates.set(type, { spec, scene, clips, scale, offset });
        return true;
      } catch (e) {
        console.warn(`Creature model for ${type} unavailable, using the block rig.`, e);
        return false;
      }
    }),
  ).then((ok) => ok.every(Boolean));
  return loading;
}

/** What the enemy is doing, for its body to show. */
export interface CreatureRequest {
  state: 'idle' | 'move' | 'windup' | 'strike' | 'recover' | 'stagger' | 'guard' | 'dead';
  /** Ground speed (m/s), while moving. */
  speed: number;
  /** How far through the wind-up, strike or recovery (0..1); seconds into a guard, stagger or death. */
  k: number;
  /** Which attack, while attacking (its own clip, where the model has one). */
  attack?: string;
}

const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Bones that go slack when a creature dies: limbs, heads and necks, tails, wings, jaws, fingers. */
const LIMB = /arm|hand|finger|thumb|leg|knee|calf|foot|toe|head|neck|tail|wing|jaw|claw|shin|thigh|clavicle|shoulder/i;
/** The bones a made walk or blow turns: thighs, knees, upper arms, forearms, and the trunk. */
interface Limbs {
  thighL?: THREE.Object3D;
  thighR?: THREE.Object3D;
  kneeL?: THREE.Object3D;
  kneeR?: THREE.Object3D;
  armL?: THREE.Object3D;
  armR?: THREE.Object3D;
  foreL?: THREE.Object3D;
  foreR?: THREE.Object3D;
  spine?: THREE.Object3D;
}

/**
 * Find a skeleton's limbs by name, whatever its rig calls them: Mixamo's LeftUpLeg/LeftLeg, a Blender rig's Thigh.L and
 * Shin.L, a 3ds Max biped's L_Thigh and L_Calf, the lizardman's L_leg and L_knee... (an export's _07 number dropped).
 */
export function limbsOf(model: THREE.Object3D): Limbs | null {
  const bones: THREE.Object3D[] = [];
  model.traverse((o) => (o as THREE.Bone).isBone && !HELPER.test(o.name) && bones.push(o));
  const plainName = (o: THREE.Object3D) => o.name.replace(/^mixamorig:?/, '').replace(/_\d+$/, '');
  // (three drops a name's dots as it loads it: a Blender rig's Thigh.L comes as ThighL.)
  const side = (n: string): 'L' | 'R' | null => (/(^|[_.\s])L($|[_.\s])|^Left|\.L$|_L_|^L_|[a-z]L$/.test(n) ? 'L' : /(^|[_.\s])R($|[_.\s])|^Right|\.R$|_R_|^R_|[a-z]R$/.test(n) ? 'R' : null);
  const find = (re: RegExp, s: 'L' | 'R' | null) => bones.find((b) => re.test(plainName(b)) && (s === null || side(plainName(b)) === s));
  const thigh = /UpLeg|Thigh(?![\s_]*Base)|(^|_)leg$/i;
  const knee = /(?<!Up)Leg$|Shin|Calf|knee/i;
  const arm = /(?<!Fore)Arm$|UpperArm|Upperarm|(^|_)arm$/i;
  const fore = /ForeArm|Forearm|elbow/i;
  const L: Limbs = {
    thighL: find(thigh, 'L'),
    thighR: find(thigh, 'R'),
    kneeL: find(knee, 'L'),
    kneeR: find(knee, 'R'),
    armL: find(arm, 'L'),
    armR: find(arm, 'R'),
    foreL: find(fore, 'L'),
    foreR: find(fore, 'R'),
    spine: find(/^(Spine1?|spine|chest|Torso|Spine_?1?)$/i, null),
  };
  return L.thighL && L.thighR ? L : null;
}

/** Turn a bone by `angle` about a world axis, from where it stands now (its children follow). */
function turnInWorld(bone: THREE.Object3D, axis: THREE.Vector3, angle: number): void {
  if (!bone.parent) return;
  sq.setFromAxisAngle(axis, angle);
  bone.getWorldQuaternion(sw);
  bone.parent.getWorldQuaternion(sp);
  bone.quaternion.copy(sp.invert().multiply(sq).multiply(sw));
  bone.updateMatrixWorld(true);
}
const sv = new THREE.Vector3();
const su = new THREE.Vector3();
const sq2 = new THREE.Quaternion();

/** Rig helpers that bend nothing themselves (IK targets, pole vectors, end markers). */
const HELPER = /ik|pole|target|_end$|end_?\d*$/i;
const DOWN = new THREE.Vector3(0, -1, 0);
const sa = new THREE.Vector3();
const sb = new THREE.Vector3();
const sc = new THREE.Vector3();
const sq = new THREE.Quaternion();
const sw = new THREE.Quaternion();
const sp = new THREE.Quaternion();

/**
 * A creature's fall when it dies and its model has no death clip of its own (12 Dec 2026, the creative director: they
 * fell over stiff as a board). `k` is seconds since death; `fall` which way (forward, back, left, right).
 *
 *   0 – 0.2 s     the blow: it rears back
 *   0.15 – 0.55   its legs give: it sinks and squats a little, leaning toward where it will fall
 *   0.35 – 0.9    it topples, faster as it goes (gravity), its limbs going slack toward the ground
 *   0.9 – 1.4     it hits, bounces once and settles, sliding a hand's breadth
 *
 * A flier drops out of the air first. Returns the whole body's pitch and roll (radians), lift and slide (metres),
 * height squash (1 = none) and how slack the limbs are (0..1).
 */
export function deathMotion(k: number, fall: 0 | 1 | 2 | 3, hover: number, height: number): { pitch: number; roll: number; lift: number; slide: number; squash: number; limp: number } {
  const recoil = smoothstep(0, 0.14, k) * (1 - smoothstep(0.14, 0.4, k));
  const buckle = smoothstep(0.15, 0.55, k);
  const t = clamp01((k - 0.35) / 0.55);
  const down = t * t; // accelerating, as a body falls
  const hit = Math.max(0, k - 0.9);
  const bounce = k > 0.9 ? Math.sin(hit * 18) * Math.exp(-hit * 7) * 0.1 : 0;
  const angle = down * (Math.PI / 2) * 0.93 - bounce;
  const lean = buckle * 0.18; // toward the fall, as the legs go
  let pitch = 0;
  let roll = 0;
  if (fall === 0) pitch = angle + lean - recoil * 0.3;
  else if (fall === 1) pitch = -angle - lean - recoil * 0.35;
  else {
    const side = fall === 2 ? 1 : -1;
    roll = side * (angle + lean);
    pitch = -recoil * 0.3 + buckle * 0.12 * (1 - down);
  }
  // A flier falls out of the air (from its hover) before it topples; a walker's knees give.
  const fallen = hover > 0 ? hover * (1 - smoothstep(0, 0.5, k) ** 2) : 0;
  const sink = buckle * height * 0.08 * (1 - down);
  return {
    pitch,
    roll,
    lift: fallen + recoil * 0.05 - sink,
    slide: down * 0.15 * (fall === 1 ? -1 : 1),
    squash: 1 - buckle * 0.07 * (1 - down),
    limp: smoothstep(0.3, 1.1, k) * 0.55,
  };
}

/** One enemy's creature: its model, its clips, and the whole-body moves around them. */
export class CreatureBody {
  readonly root = new THREE.Group();
  /** The model, scaled and stood on the ground; the root's own transform is left to the enemy (respawn, sinking). */
  private readonly pivot = new THREE.Group();
  /** The model itself, under the pivot (its bones, for the made walk and its tests). */
  readonly model: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private readonly materials: THREE.MeshStandardMaterial[] = [];
  private time = Math.random() * 10;
  /** The bones a walk or a blow is made from, when its download has no clip for them (null: none found). */
  private readonly limbsBy: Limbs | null;
  /** Where it is in its stride (radians), and how much of the stride is still being let go of after it stops. */
  private stride = Math.random() * Math.PI * 2;
  private gaitLeft = 0;
  /** Which way it falls when it dies: forward, back, or to its left or right (each enemy its own). */
  private readonly fall = Math.floor(Math.random() * 4) as 0 | 1 | 2 | 3;
  /** Its limb, head, tail and wing bones, outermost first (for going slack as it dies). */
  private readonly limbs: THREE.Object3D[] = [];
  readonly coreMaterial = undefined;
  readonly spec: CreatureSpec;

  constructor(private readonly t: Template) {
    this.spec = t.spec;
    this.model = cloneSkinned(t.scene);
    this.model.scale.setScalar(t.scale);
    this.model.position.copy(t.offset);
    this.model.rotation.y = t.spec.yaw ?? 0;
    // Its own materials, so a tint on one enemy doesn't tint the rest.
    this.model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const list = (Array.isArray(m.material) ? m.material : [m.material]).map((x) => {
        const c = (x as THREE.MeshStandardMaterial).clone();
        const tint = t.spec.tint;
        if (tint) {
          c.color.multiply(new THREE.Color(tint.color));
          if (tint.glow) {
            c.emissive.set(tint.glow);
            c.emissiveIntensity = tint.glowStrength ?? 0.25;
          }
        }
        if (t.spec.frost) frostOver(c, t.spec.frost, t.scale);
        c.userData.baseEmissive = '#' + c.emissive.getHexString();
        c.userData.baseIntensity = c.emissiveIntensity;
        this.materials.push(c);
        return c;
      });
      m.material = Array.isArray(m.material) ? list : list[0];
    });
    this.pivot.add(this.model);
    this.root.add(this.pivot);
    this.mixer = new THREE.AnimationMixer(this.model);
    this.model.traverse((o) => {
      if ((o as THREE.Bone).isBone && LIMB.test(o.name) && !HELPER.test(o.name)) this.limbs.push(o);
    });
    this.limbsBy = limbsOf(this.model);
    // (In traversal order: parents before children, so each child turns from where its parent left it.)
    for (const [k, clip] of t.clips) this.actions.set(k, this.mixer.clipAction(clip));
    this.play('idle', 0);
  }

  /** How tall it stands (metres), with any hover. */
  get height(): number {
    return (this.t.spec.fit === 'height' ? this.t.spec.size : this.t.spec.size * 0.45) + (this.t.spec.hover ?? 0);
  }

  private play(key: string, fade: number): THREE.AnimationAction | null {
    const a = this.actions.get(key) ?? this.actions.get('idle') ?? null;
    if (!a || a === this.current) return a;
    a.reset().play();
    if (this.current && fade > 0) this.current.crossFadeTo(a, fade, false);
    else this.current?.stop();
    this.current = a;
    return a;
  }

  update(dt: number, r: CreatureRequest): void {
    this.time += dt;
    const p = this.pivot;
    const hover = this.t.spec.hover ?? 0;
    // Whole-body pose this frame: rear back, lean in, rock, fall.
    let pitch = 0;
    let roll = 0;
    let lift = hover > 0 ? hover + Math.sin(this.time * 2.2) * Math.min(0.12, hover * 0.25) : 0;
    let forward = 0;
    let squash = 1;
    let limp = 0;
    // A walk or a strike made from its limbs, for a model with no clip of its own for it (see gait()).
    let gaitAmount = 0;
    let swing: number | null = null;
    if (r.state === 'move') {
      const a = this.actions.get('move') ? this.play('move', 0.2) : this.play('idle', 0.2);
      if (a) a.timeScale = this.t.spec.moveSpeed ? Math.max(0.4, r.speed / this.t.spec.moveSpeed) : 1;
      // No walk of its own: its legs stride (gait() below), and it bobs and sways with them.
      if (!this.actions.get('move') && !hover) {
        const pace = this.stridePace(r.speed);
        this.stride += dt * pace;
        gaitAmount = Math.min(1, r.speed / 1.2);
        lift += Math.abs(Math.sin(this.stride)) * 0.05 * gaitAmount;
        roll = Math.sin(this.stride) * 0.035 * gaitAmount;
      }
      pitch = 0.06 * Math.min(1, r.speed / 3);
    } else if (r.state === 'windup' || r.state === 'strike' || r.state === 'recover') {
      const key = r.attack && this.actions.has(`attack:${r.attack}`) ? `attack:${r.attack}` : 'attack';
      const atk = this.actions.get(key);
      if (atk) {
        // The attack clip spread over the three phases: its first 45% winds up, the next 25% strikes, the rest settles.
        const d = atk.getClip().duration;
        const at = r.state === 'windup' ? r.k * 0.45 : r.state === 'strike' ? 0.45 + r.k * 0.25 : 0.7 + r.k * 0.3;
        this.play(key, 0.1);
        atk.timeScale = 0;
        atk.time = Math.min(d - 1e-3, at * d);
      } else {
        this.play('idle', 0.15);
        swing = r.state === 'windup' ? -easeOut(r.k) : r.state === 'strike' ? -1 + 1.9 * easeOut(Math.min(1, r.k * 1.6)) : 0.9 * (1 - r.k);
        // Rear back as it winds up, a tremble at the end; lunge on the strike; settle.
        if (r.state === 'windup') {
          pitch = -0.28 * easeOut(r.k);
          lift += 0.1 * easeOut(r.k);
          if (r.k > 0.8) roll = Math.sin(this.time * 40) * 0.025;
        } else if (r.state === 'strike') {
          pitch = -0.28 + 0.6 * easeOut(Math.min(1, r.k * 1.5));
          forward = 0.35 * easeOut(Math.min(1, r.k * 1.5));
        } else {
          pitch = 0.32 * (1 - r.k);
          forward = 0.35 * (1 - r.k);
        }
      }
    } else if (this.held(r)) {
      // A clip of its own for this (guard, stagger, death): played through by the state's own clock, then held.
    } else if (r.state === 'stagger') {
      this.play('idle', 0.1);
      pitch = -0.22 * Math.max(0, 1 - r.k * 2);
      roll = Math.sin(r.k * 24) * 0.08 * Math.max(0, 1 - r.k);
    } else if (r.state === 'guard') {
      this.play('idle', 0.15);
      pitch = 0.12;
    } else if (r.state === 'dead') {
      this.play('idle', 0.2);
      const d = deathMotion(r.k, this.fall, hover, this.height);
      pitch = d.pitch;
      roll = d.roll;
      lift = d.lift;
      forward = d.slide;
      squash = d.squash;
      limp = d.limp;
      if (this.current) this.current.timeScale = Math.max(0, 1 - r.k * 1.6);
    } else {
      const a = this.play('idle', 0.25);
      if (a) a.timeScale = 1;
    }
    p.rotation.set(pitch, 0, roll);
    p.position.set(0, lift, forward);
    p.scale.set(1, squash, 1);
    this.mixer.update(dt);
    if (gaitAmount > 0 || this.gaitLeft > 0) {
      this.gaitLeft = gaitAmount > 0 ? gaitAmount : Math.max(0, this.gaitLeft - dt * 4);
      this.gait(this.stride, gaitAmount > 0 ? gaitAmount : this.gaitLeft);
    }
    if (swing !== null) this.strike(swing);
    if (limp > 0) this.slacken(limp);
  }

  /** Strides per second, as radians of the step cycle: bigger bodies step slower. */
  private stridePace(speed: number): number {
    return Math.min(9, 3.2 + speed * 2.2) * Math.sqrt(2 / Math.max(1, this.height));
  }

  /**
   * A walk from the model's own limbs (14 Dec 2026, the creative director: Tuyère "walks around like a stiff board"):
   * its thighs swing fore and aft in turn, the knee of the leg coming forward bends, its arms swing against its legs and
   * its trunk turns a little with them. For a model whose download has no walk; laid over its idle each frame. The
   * limbs are turned in the world, about the body's own right-hand axis, so it works whatever axes its skeleton has.
   */
  private gait(phase: number, amount: number): void {
    const L = this.limbsBy;
    if (!L) return;
    this.model.updateMatrixWorld(true);
    const right = sv.set(1, 0, 0).applyQuaternion(this.root.getWorldQuaternion(sq2)).normalize();
    const up = su.set(0, 1, 0);
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const turns: Array<[THREE.Object3D | undefined, THREE.Vector3, number]> = [
      [L.thighL, right, -0.42 * s * amount],
      [L.thighR, right, 0.42 * s * amount],
      // The knee bends while its leg swings through (forward, off the ground).
      [L.kneeL, right, 0.75 * Math.max(0, -c) * amount],
      [L.kneeR, right, 0.75 * Math.max(0, c) * amount],
      [L.armL, right, 0.32 * s * amount],
      [L.armR, right, -0.32 * s * amount],
      [L.foreL, right, -0.25 * amount],
      [L.foreR, right, -0.25 * amount],
      [L.spine, up, 0.08 * s * amount],
    ];
    for (const [bone, axis, angle] of turns) if (bone && angle) turnInWorld(bone, axis, angle);
  }

  /**
   * A blow from the model's own arm, for one with no attack clip: `swing` runs from −1 (wound up, the arm raised high
   * behind the head) through 0 to +1 (struck through, low in front). The trunk twists and leans with it.
   */
  private strike(swing: number): void {
    const L = this.limbsBy;
    if (!L) return;
    this.model.updateMatrixWorld(true);
    const right = sv.set(1, 0, 0).applyQuaternion(this.root.getWorldQuaternion(sq2)).normalize();
    const up = su.set(0, 1, 0);
    // Raised: the arm turned up past the head; struck: swept down and forward.
    if (L.spine) turnInWorld(L.spine, up, -0.35 * swing);
    // (A turn of −a about the right-hand axis brings a hanging arm forward and up.)
    if (L.armR) turnInWorld(L.armR, right, swing < 0 ? 2.4 * swing : -0.8 * swing);
    if (L.foreR) turnInWorld(L.foreR, right, swing < 0 ? 0.9 * swing : 0.2 * swing);
    if (L.armL) turnInWorld(L.armL, right, -0.4 * Math.abs(swing));
  }

  /**
   * Let the limbs go slack toward the ground (dying): each limb, head, tail or wing bone turned part of the way from
   * where it points toward straight down, after the clip has posed it. Works on any skeleton, whatever its bones'
   * axes, since it turns them in the world, and never puts a limb down through the ground.
   */
  private slacken(amount: number): void {
    this.model.updateMatrixWorld(true);
    const ground = this.root.getWorldPosition(sa).y;
    for (const bone of this.limbs) {
      const child = bone.children.find((c) => (c as THREE.Bone).isBone);
      if (!child || !bone.parent) continue;
      bone.getWorldPosition(sa);
      child.getWorldPosition(sb);
      const from = sb.sub(sa);
      const len = from.length();
      if (len < 1e-5) continue;
      from.divideScalar(len);
      const to = sc.copy(from).lerp(DOWN, amount).normalize();
      // Never down through the ground it lies on: lower the bone only as far as the ground lets its far end go.
      const floor = (ground + 0.03 - sa.y) / len;
      if (to.y < floor) {
        const flat = Math.hypot(to.x, to.z);
        to.y = Math.max(-1, Math.min(1, floor)); // and a limb already through it (its parent fell) comes back up
        const h = Math.sqrt(Math.max(0, 1 - to.y * to.y));
        if (flat > 1e-4) {
          to.x *= h / flat;
          to.z *= h / flat;
        } else {
          to.x = from.x;
          to.z = from.z;
          to.normalize();
        }
      }
      sq.setFromUnitVectors(from, to); // the turn, in the world
      bone.getWorldQuaternion(sw);
      bone.parent.getWorldQuaternion(sp);
      bone.quaternion.copy(sp.invert().multiply(sq).multiply(sw));
      bone.updateMatrixWorld(true);
    }
  }

  /** Play a guard, stagger or death clip at the state's time, if the model has one. True if it did. */
  private held(r: CreatureRequest): boolean {
    if (r.state !== 'guard' && r.state !== 'stagger' && r.state !== 'dead') return false;
    const key = r.state === 'dead' ? 'death' : r.state;
    const a = this.actions.get(key);
    if (!a) return false;
    this.play(key, r.state === 'dead' ? 0.12 : 0.1);
    a.timeScale = 0;
    const t = r.state === 'stagger' && this.t.spec.reel ? reelTime(r.k, this.t.spec.reel) : Math.max(0, r.k);
    a.time = Math.min(a.getClip().duration - 1e-3, t);
    return true;
  }

  setTint(color: THREE.Color | null, intensity = 0): void {
    for (const m of this.materials) {
      if (color) {
        m.emissive.copy(color);
        m.emissiveIntensity = intensity;
      } else {
        m.emissive.set(m.userData.baseEmissive as string);
        m.emissiveIntensity = m.userData.baseIntensity as number;
      }
    }
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.root.removeFromParent();
    for (const m of this.materials) m.dispose();
  }
}

/** A creature body for an enemy type, or null (no model, or it didn't load). */
export function createCreature(type: string): CreatureBody | null {
  const t = templates.get(type);
  return t ? new CreatureBody(t) : null;
}

/**
 * Rime on a material (CreatureSpec.frost): in its own space (it moves with the creature), patches of frost from a value
 * noise, thickest on faces turned up, over its own colours made a little brighter; a faint sparkle where it's thick.
 * `scale`: the model's scale to metres, so the patches are a hand's breadth whatever its units.
 */
function frostOver(m: THREE.MeshStandardMaterial, f: NonNullable<CreatureSpec['frost']>, scale: number): void {
  const colour = new THREE.Color(f.colour ?? '#eef7ff');
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFrost = { value: f.amount };
    sh.uniforms.uFrostColour = { value: colour };
    sh.uniforms.uFrostScale = { value: scale * 5.5 };
    sh.uniforms.uFrostBright = { value: f.brighten ?? 1.15 };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFrostPos;\nvarying vec3 vFrostN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFrostPos = transformed;\nvFrostN = objectNormal;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vFrostPos;
varying vec3 vFrostN;
uniform float uFrost;
uniform vec3 uFrostColour;
uniform float uFrostScale;
uniform float uFrostBright;
float frostHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float frostNoise(vec3 p) {
  vec3 i = floor(p); vec3 q = fract(p); q = q * q * (3.0 - 2.0 * q);
  return mix(mix(mix(frostHash(i), frostHash(i + vec3(1, 0, 0)), q.x), mix(frostHash(i + vec3(0, 1, 0)), frostHash(i + vec3(1, 1, 0)), q.x), q.y),
             mix(mix(frostHash(i + vec3(0, 0, 1)), frostHash(i + vec3(1, 0, 1)), q.x), mix(frostHash(i + vec3(0, 1, 1)), frostHash(i + vec3(1, 1, 1)), q.x), q.y), q.z);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  vec3 p = vFrostPos * uFrostScale;
  float n = frostNoise(p) * 0.65 + frostNoise(p * 2.7) * 0.35;
  float up = smoothstep(-0.2, 0.8, normalize(vFrostN).y);
  float rime = smoothstep(0.52, 0.64, n * 0.8 + up * 0.35 + (uFrost - 0.5) * 0.5) * uFrost;
  float glint = step(0.9, frostHash(floor(p * 12.0))) * rime;
  // The stone a little lighter and cooler under it, so its own colours read; rime white-blue over it, a few glints.
  vec3 stone = diffuseColor.rgb * uFrostBright + vec3(0.03, 0.045, 0.06);
  diffuseColor.rgb = mix(stone, uFrostColour + glint * 0.4, rime * 0.8);
}`,
      );
  };
  m.customProgramCacheKey = () => `frost-${f.amount}`;
  m.needsUpdate = true;
}
