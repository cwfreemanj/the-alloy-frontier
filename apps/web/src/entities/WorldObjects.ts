/** NPCs and gatherable resource nodes. */
import * as THREE from 'three';
import { Rng, type MaterialId } from '@alloy/item-gen';
import type { NodeDef } from '@alloy/world';
import { NPCS, ROUNDS, TOWNSFOLK, roundAt, terrainHeight, type NpcId, type Round, type TownsfolkId } from '@alloy/world';
import { freeze, thaw } from '../core/still';
import { POSE_GUARD, Rig, locomotionPose, type RigStyle } from './Rig';
import { CharacterBody, createBody } from './models/Characters';
import { NPC_ANIMS } from './models/animSets';
import { emberleafClump } from './Emberleaf';
import { gameModel, modelGlow } from '../world/WorkshopModels';
import { depositMesh, plantMesh, rarityMark, treeMesh } from '../world/FrontierLooks';
import { oneShadow } from '../world/Bake';
import type { Prepare } from '../world/Shaders';

/**
 * How near someone comes before a townsperson stops their round and faces them (m). Those who can be talked to come
 * back to their post first.
 */
const ATTEND = 6;
/** How fast they walk back to their post, or catch up with their round (m/s). */
const CATCH_UP = 1.3;

export class Npc {
  readonly body: Rig | CharacterBody;
  readonly object = new THREE.Group();
  /** Their post, where they're talked to: the rules measure from here (NPCS), wherever their round has taken them. */
  readonly home: { x: number; z: number };
  private readonly homeYaw: number;
  /** Their round (townsfolk.ts), on the world clock. */
  private readonly round: Round | null;
  /** Someone to talk to (NPCS): they keep a post. The other townsfolk only go about the village. */
  readonly talkable: boolean;
  private t = Math.random() * 10;
  private speedNow = 0;
  private walkPhase = 0;
  private placed = false;
  /** Walking back onto their round (after attending to someone). */
  private rejoining = false;
  constructor(
    readonly id: string,
    readonly name: string,
    pos: { x: number; z: number },
    yaw: number,
    style: RigStyle,
  ) {
    const look = NPC_ANIMS[id];
    // Their own idle, and the players' walk.
    const model = look ? createBody(look.model, look.heightM, { idle: look.idle, walk: 'p_walk', run: 'p_walk' }) : null;
    this.body = model ?? new Rig(style);
    this.object.add(this.body.root);
    this.object.position.set(pos.x, terrainHeight(pos.x, pos.z), pos.z);
    this.object.rotation.y = yaw;
    this.home = { x: pos.x, z: pos.z };
    this.homeYaw = yaw;
    this.talkable = id in NPCS;
    this.round = ROUNDS[id as NpcId] ?? TOWNSFOLK[id as TownsfolkId]?.round ?? null;
  }
  get pos2() {
    return { x: this.object.position.x, z: this.object.position.z };
  }
  /** How tall they stand (m). */
  get height(): number {
    return this.body instanceof CharacterBody ? this.body.heightM : 1.9;
  }
  /** In the picture, or could be (Sight.ts). Out of it they walk their round, but aren't posed or drawn. */
  private seen = true;
  private owed = 0;
  setSeen(seen: boolean): void {
    if (seen === this.seen) return;
    this.seen = seen;
    this.body.root.visible = seen;
    if (seen) thaw(this.object);
    else freeze(this.object);
  }
  /** Name label height above the feet (m). */
  get labelHeight(): number {
    return this.body instanceof CharacterBody ? this.body.heightM + 0.35 : 2.25;
  }
  /**
   * Per frame. On their round by the world clock (`clock`, seconds; null: they stay where they are), exactly where the
   * clock has them, unless one of `people` (the player and the others online) comes near: then they come back to their
   * post and face the nearest, and afterwards walk back onto their round.
   */
  update(dt: number, clock: number | null, people: ReadonlyArray<{ x: number; z: number }> = []): void {
    this.t += dt;
    const p = this.object.position;
    let near: { x: number; z: number } | null = null;
    let nd = ATTEND;
    for (const q of people) {
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < nd) {
        nd = d;
        near = q;
      }
    }
    const at = this.round && clock !== null ? roundAt(this.round, clock) : null;
    // Where their round has them when the game starts.
    if (!this.placed && at && !near) p.set(at.x, terrainHeight(at.x, at.z), at.z);
    this.placed = true;
    let face: number;
    if (at && !near && !this.rejoining) {
      p.set(at.x, terrainHeight(at.x, at.z), at.z);
      this.speedNow = at.speed;
      face = at.yaw;
    } else {
      // Back to their post for someone near (the townsfolk stop where they are); then back onto their round, at a
      // brisk walk.
      const tx = near ? (this.talkable ? this.home.x : p.x) : (at?.x ?? p.x);
      const tz = near ? (this.talkable ? this.home.z : p.z) : (at?.z ?? p.z);
      const dx = tx - p.x;
      const dz = tz - p.z;
      const d = Math.hypot(dx, dz);
      const step = Math.min(d, CATCH_UP * dt);
      if (d > 1e-6) {
        p.x += (dx / d) * step;
        p.z += (dz / d) * step;
        p.y = terrainHeight(p.x, p.z);
      }
      this.speedNow = step / Math.max(dt, 1e-3);
      face = step > 1e-3 ? Math.atan2(dx, dz) : near ? Math.atan2(near.x - p.x, near.z - p.z) : (at?.yaw ?? this.homeYaw);
      this.rejoining = !!near || d - step > 0.05;
    }
    let turn = face - this.object.rotation.y;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    this.object.rotation.y += turn * Math.min(1, dt * 5);
    this.owed = Math.min(1, this.owed + dt);
    if (!this.seen) return;
    dt = this.owed;
    this.owed = 0;
    // Someone come to talk: standing at their post, they talk with their hands (the Universal Animation Library).
    if (this.body instanceof CharacterBody) this.body.update(dt, near && this.talkable && this.speedNow < 0.05 ? { kind: 'loop', clip: 'ual_idle_talking', fade: 0.4 } : { kind: 'loco', speed: this.speedNow < 0.05 ? 0 : this.speedNow });
    else {
      const walking = this.speedNow > 0.05;
      this.walkPhase += dt * 7 * Math.min(1.2, this.speedNow / 2.5 + 0.2);
      const pose = walking ? locomotionPose(this.walkPhase, Math.min(1, this.speedNow / 2.5), false) : locomotionPose(0, 0, false);
      const breath = Math.sin(this.t * 1.4) * 0.04;
      this.body.apply(
        walking ? pose : { ...POSE_GUARD, ...pose, rShoulder: [-0.1, 0, -0.1], rElbow: [-0.3, 0, 0], chest: [breath, 0, 0], head: near ? [0, 0, 0] : [0, Math.sin(this.t * 0.4) * 0.4, 0] },
        Math.min(1, dt * 4),
      );
    }
  }
}

export { NODE_MAX_CHARGES, NODE_RESPAWN_SECONDS, nodeTraits, nodeYield, type NodeRuntime } from '@alloy/session';
import { NODE_MAX_CHARGES, nodeTraits, type NodeRuntime } from '@alloy/session';

/**
 * The townsfolk who go about the village (townsfolk.ts), each once they have a body (NPC_ANIMS: the creative director's
 * models). None have one yet, so none are drawn.
 */
export function townsfolk(): Npc[] {
  const out: Npc[] = [];
  for (const [id, t] of Object.entries(TOWNSFOLK)) {
    if (!NPC_ANIMS[id]) continue;
    const s = t.round.stops[0];
    out.push(new Npc(id, t.name, s, s.yaw, { kind: 'organic', skin: '#c99a78', body: '#5a4a3a', armor: '#4a3a2a', legs: '#3a3026', boots: '#241c16', accent: '#e0b060', scale: 1 }));
  }
  return out;
}

/** Workshop model, size and ground offset per node material (matches the World view). */
const NODE_MODELS: Partial<Record<MaterialId, { model: string; scale: number; y: number }>> = {
  iron_ore: { model: 'iron_ore_node', scale: 1, y: -0.1 },
  ironwood: { model: 'ironwood_tree', scale: 1.15, y: 0 },
  ironglass: { model: 'ironglass_cluster', scale: 1, y: -0.1 },
  binding_flux: { model: 'iron_ore_node', scale: 1, y: -0.1 },
  emberleaf: { model: 'shrub', scale: 0.75, y: 0 },
};

/** One instance of an instanced scenery model (the grove trees are drawn with the scenery). */
export interface InstanceHandle {
  /** `local`: the model's own fit (an authored model scaled to the replaced one's size). */
  parts: Array<{ mesh: THREE.InstancedMesh; index: number; local?: THREE.Matrix4 }>;
  /** Bumped when the parts change (the scenery was swapped): poses are re-applied. */
  version?: number;
}

const TMP_M2 = new THREE.Matrix4();
const FALL_SECONDS = 1.1;
const SINK_SECONDS = 0.9;
const REGROW_SECONDS = 1.6;
const WOBBLE_SECONDS = 0.45;
const ORE_SCALE = (charges: number) => (charges <= 0 ? 0.45 : 0.55 + 0.45 * (charges / NODE_MAX_CHARGES));
let stumpGeo: THREE.CylinderGeometry | null = null;
let stumpMat: THREE.MeshStandardMaterial | null = null;

/**
 * A gatherable node and how it shows depletion:
 * - trees shake when chopped, fall over on the last chop, sink away leaving a stump, and grow
 *   back when they respawn;
 * - ore and crystal deposits shrink a step with every gather and go dark when depleted.
 * Grove trees have no meshes of their own: they move their instance in the scenery.
 */
export class ResourceNode {
  readonly object = new THREE.Group();
  readonly traits: ReturnType<typeof nodeTraits>;
  /** Per-node copies of the model's glowing materials (veins, crystals) so each node pulses alone. */
  private glowMats: THREE.MeshStandardMaterial[] = [];
  private readonly baseScale: number;
  private readonly baseY: number;
  private readonly yawQ: THREE.Quaternion;
  private readonly fallAxis: THREE.Vector3;
  readonly isTree: boolean;
  // Animation state
  private lastT = -1;
  private lastCharges = -1;
  private fall = 0; // 0..1 tipping over
  private sink = 0; // 0..1 sinking away after the fall
  private grow = 1; // 0..1 regrowing
  private wobble = 0; // seconds left of a chop shake
  private oreScale = 1;
  private stump: THREE.Mesh | null = null;
  private applied = '';

  constructor(
    readonly def: NodeDef,
    private readonly instance: InstanceHandle | null = null,
    private readonly prepare: Prepare = async () => {},
  ) {
    this.traits = nodeTraits(def);
    this.isTree = def.material === 'ironwood' || def.kind === 'tree';
    // Frontier nodes (stage 2) carry their own look: a generated deposit, a timber tree or a patch.
    const frontier = def.kind !== undefined && !instance;
    const spec = frontier ? { model: '', scale: 1, y: def.kind === 'rock' ? -0.08 : 0 } : (NODE_MODELS[def.material] ?? NODE_MODELS.iron_ore!);
    if (frontier) {
      // Built the first time the player comes near (ensureLook): generating 165 deposits and patches
      // up front would add seconds to every start.
      this.lazyLook = () => {
        this.object.add(def.kind === 'rock' ? depositMesh(def) : def.kind === 'tree' ? treeMesh(def) : plantMesh(def.look ?? def.material));
        this.mark = rarityMark(def);
        this.mark.visible = this.marked;
        this.object.add(this.mark);
        if ((def.look ?? def.material) === 'emberleaf') void this.growEmberleaf(NODE_MODELS.emberleaf!.scale);
      };
    } else if (!instance) {
      const model = gameModel(spec.model);
      for (const p of model?.parts ?? []) {
        let material = p.material;
        if (def.material === 'emberleaf') {
          // Emberleaf, until its plant has loaded (growEmberleaf): a shrub whose leaves glow a warm ember orange.
          const m = (material as THREE.MeshStandardMaterial).clone();
          m.color.lerp(new THREE.Color('#d9822b'), 0.55);
          m.emissive = new THREE.Color('#ff7a2a');
          m.userData = { ...p.material.userData, baseGlow: 0.35 };
          material = m;
          this.glowMats.push(m);
        } else if (material.userData.baseGlow !== undefined) {
          material = material.clone();
          material.userData = { ...p.material.userData };
          if (this.traits.rich && def.material === 'iron_ore') {
            // Rich deposits show cold, bright Meridian veins instead of ember-orange ones.
            material.color.set('#bfe9ff');
            material.emissive.set('#45e0ff');
            material.userData.baseGlow = 1.2;
          } else if (this.traits.rich) material.userData.baseGlow *= 1.5;
          this.glowMats.push(material);
        }
        const mesh = new THREE.Mesh(p.geometry, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.object.add(mesh);
      }
      oneShadow(this.object);
      if (def.material === 'emberleaf') void this.growEmberleaf();
    }
    this.baseScale = spec.scale * (def.scale ?? 1);
    this.baseY = terrainHeight(def.pos.x, def.pos.z) + spec.y * (def.scale ?? 1);
    const rng = new Rng(`nodevis:${def.id}`);
    const yawDeg = def.yaw ?? rng.range(0, 360);
    this.yawQ = new THREE.Quaternion().setFromAxisAngle(UP, THREE.MathUtils.degToRad(yawDeg));
    const dir = rng.range(0, Math.PI * 2);
    this.fallAxis = new THREE.Vector3(Math.cos(dir), 0, Math.sin(dir));
    this.object.position.set(def.pos.x, this.baseY, def.pos.z);
    this.object.quaternion.copy(this.yawQ);
    this.object.scale.setScalar(this.baseScale);
  }

  get pos2() {
    return this.def.pos;
  }

  /** Put the Emberleaf's own plant (Emberleaf.ts) in the old look's place once it has loaded, `scale` times its size. */
  private async growEmberleaf(scale = 1): Promise<void> {
    const clump = await emberleafClump();
    if (!clump) return;
    await this.prepare([clump]); // its shader first, so the swap holds nothing up
    this.object.remove(...this.object.children.filter((c) => c !== this.mark));
    for (const m of this.glowMats) m.dispose();
    this.glowMats = [clump.material];
    clump.scale.setScalar(scale);
    this.object.add(clump);
  }

  private lazyLook: (() => void) | null = null;
  /** A frontier node's rarity ring, shown only while it's the node you're aiming at. */
  private mark: THREE.Object3D | null = null;
  private marked = false;
  showMark(on: boolean): void {
    this.marked = on;
    if (this.mark) this.mark.visible = on;
  }
  get needsLook(): boolean {
    return this.lazyLook !== null;
  }
  /** Build a frontier node's look if it hasn't been yet (called when the player first comes near). */
  ensureLook(): void {
    const build = this.lazyLook;
    this.lazyLook = null;
    build?.();
  }

  setState(rt: NodeRuntime, t: number): void {
    const dt = this.lastT < 0 ? 0 : Math.min(0.1, Math.max(0, t - this.lastT));
    this.lastT = t;
    const depleted = rt.charges <= 0;
    const first = this.lastCharges < 0;
    const chopped = !first && rt.charges < this.lastCharges;
    const regrown = !first && this.lastCharges <= 0 && rt.charges > 0;
    this.lastCharges = rt.charges;

    if (this.isTree) {
      if (first && depleted) {
        this.fall = 1;
        this.sink = 1; // loaded already felled: no animation
      }
      if (chopped && !depleted) this.wobble = WOBBLE_SECONDS;
      if (regrown) {
        this.fall = 0;
        this.sink = 0;
        this.grow = 0;
      }
      if (depleted) {
        if (this.fall < 1) this.fall = Math.min(1, this.fall + dt / FALL_SECONDS);
        else if (this.sink < 1) this.sink = Math.min(1, this.sink + dt / SINK_SECONDS);
      } else if (this.grow < 1) this.grow = Math.min(1, this.grow + dt / REGROW_SECONDS);
      this.wobble = Math.max(0, this.wobble - dt);
      this.showStump(depleted && this.fall >= 1);
      this.applyTree();
    } else {
      // Deposits shrink a step per gather (smoothly), with a little squash on each hit.
      if (chopped) this.wobble = WOBBLE_SECONDS * 0.6;
      this.wobble = Math.max(0, this.wobble - dt);
      const target = ORE_SCALE(rt.charges);
      this.oreScale = first ? target : this.oreScale + (target - this.oreScale) * Math.min(1, dt * 6);
      const squash = this.wobble > 0 ? 1 - 0.08 * Math.sin((this.wobble / (WOBBLE_SECONDS * 0.6)) * Math.PI) : 1;
      this.object.scale.set(this.baseScale * this.oreScale, this.baseScale * this.oreScale * squash, this.baseScale * this.oreScale);
      const pulse = 1 + Math.sin(t * 2 + this.def.pos.x) * 0.2;
      for (const m of this.glowMats) m.emissiveIntensity = depleted ? 0.05 : (m.userData.baseGlow as number) * modelGlow() * pulse;
    }
  }

  private applyTree(): void {
    // Tip over around the base: ease in, like a real fall.
    const fallAngle = (Math.PI / 2) * 0.95 * this.fall * this.fall;
    const shake = this.wobble > 0 ? Math.sin(this.wobble * 40) * 0.035 * (this.wobble / WOBBLE_SECONDS) : 0;
    const scale = this.baseScale * (this.sink >= 1 ? 0 : (1 - 0.6 * this.sink) * (0.15 + 0.85 * this.grow));
    const y = this.baseY - this.sink * 0.8;
    const key = `${fallAngle.toFixed(4)}|${shake.toFixed(4)}|${scale.toFixed(4)}|${y.toFixed(3)}|${this.instance?.version ?? 0}`;
    if (key === this.applied) return; // nothing changed: don't touch the GPU buffers
    this.applied = key;
    TMP_Q.setFromAxisAngle(this.fallAxis, fallAngle + shake).multiply(this.yawQ);
    if (this.instance) {
      TMP_M.compose(TMP_P.set(this.def.pos.x, y, this.def.pos.z), TMP_Q, TMP_S.setScalar(scale));
      for (const p of this.instance.parts) {
        p.mesh.setMatrixAt(p.index, p.local ? TMP_M2.multiplyMatrices(TMP_M, p.local) : TMP_M);
        p.mesh.instanceMatrix.needsUpdate = true;
      }
    } else {
      this.object.position.y = y;
      this.object.quaternion.copy(TMP_Q);
      this.object.scale.setScalar(Math.max(1e-4, scale));
      this.object.visible = scale > 0;
    }
  }

  /** A stump marks a felled tree (its trunk still blocks movement until it grows back). */
  private showStump(on: boolean): void {
    if (on && !this.stump) {
      stumpGeo ??= new THREE.CylinderGeometry(0.32, 0.4, 0.45, 9);
      stumpMat ??= new THREE.MeshStandardMaterial({ color: '#4a3424', roughness: 0.95 });
      this.stump = new THREE.Mesh(stumpGeo, stumpMat);
      this.stump.position.set(this.def.pos.x, this.baseY + 0.2, this.def.pos.z);
      this.stump.scale.setScalar((this.def.scale ?? 1) * 1.1);
      this.stump.castShadow = true;
      this.stump.receiveShadow = true;
      (this.object.parent ?? this.object).add(this.stump);
    } else if (!on && this.stump) {
      this.stump.removeFromParent();
      this.stump = null;
    }
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const TMP_Q = new THREE.Quaternion();
const TMP_M = new THREE.Matrix4();
const TMP_P = new THREE.Vector3();
const TMP_S = new THREE.Vector3();
