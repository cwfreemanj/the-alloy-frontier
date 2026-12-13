/**
 * Capes that hang with their weight (playtest, 2 Dec). A cape used to take its bone weights from the body under it,
 * so its lower half followed the thighs and calves and looked stuck to the legs. Now it hangs from a short chain of
 * its own bones under the upper spine:
 *
 * - **Gravity:** each frame the chain swings towards straight down in the world, so leaning forward lets the cape fall
 *   away from the back, and it never bends forward into the legs.
 * - **Weight:** each joint is a damped spring, the lower ones softer, so the cloth lags and settles instead of snapping.
 * - **Movement:** moving forward trails it back (more when running); a turn sways it.
 * - **Layering:** the cape's top is lifted a little off the shoulders, and laid over what's worn under it (pauldrons),
 *   so they sit under it, not through it.
 *
 * The forge's generator (workshop/equipment.js) is the Model Workshop's, byte for byte, so this works on the game's
 * side: on the cape's vertices after they are placed on the body, in rest-pose metres.
 */
import * as THREE from 'three';
import { BodySkin } from './ArmourSkin';
import type { CharacterBody } from './models/Characters';

/** Joints in the cape's chain (the top one under the upper spine). */
const JOINTS = 4;
/** How much of a turn's sway each joint takes, top to bottom. */
const SWAY = [0.15, 0.25, 0.3, 0.3];
/** Spring stiffness (1/s²) and damping per joint, top to bottom: the lower ones lag. */
const STIFF = [70, 48, 34, 24];
const DAMP = [11, 8.5, 7, 5.5];
/** How far (rad) the cape may come in towards the body from where it rests, and how far out it may swing. */
const MIN_SWING = -0.06;
const MAX_SWING = 1.0;
/** The most (rad) the legs push the cape out. */
const LEG_PUSH_MAX = 1.5;
/** Trailing back at speed: radians per m/s, up to a most. */
const TRAIL_PER_MS = 0.07;
const TRAIL_MAX = 0.55;
/** Lift (m) at the top of the cape so it lies over pauldrons, fading out this far (m) down it. */
const SHOULDER_LIFT = 0.045;
const LIFT_FADE = 0.26;

interface Joint {
  bone: THREE.Bone;
  /** Above the hips at rest: it lies on the back and can't swing into it. */
  onBack: boolean;
  angle: number;
  vel: number;
  sway: number;
  swayVel: number;
}

/** A cape's chain on one body: stepped each frame by the body (CharacterBody.afterUpdate). */
export class CapeChain {
  private readonly joints: Joint[];
  private readonly spine: THREE.Bone;
  /** The body's left-right and front-back axes, in the spine bone's space (rest): the swing axes. */
  private readonly across: THREE.Vector3;
  private readonly fore: THREE.Vector3;
  /** The cape's rest direction down its length, in the spine bone's space. */
  private readonly down: THREE.Vector3;
  /** The lean standing straight at rest (the cape's own drape): swings are measured from it. */
  private readonly leanRest: number;
  private lastPos: THREE.Vector3 | null = null;
  private lastYaw: number | null = null;
  private readonly tmpQ = new THREE.Quaternion();
  private readonly tmpV = new THREE.Vector3();

  constructor(
    private readonly body: CharacterBody,
    private readonly mesh: THREE.SkinnedMesh,
    spine: THREE.Bone,
    joints: Array<{ bone: THREE.Bone; onBack: boolean }>,
    across: THREE.Vector3,
    fore: THREE.Vector3,
    down: THREE.Vector3,
    restGravity: THREE.Vector3,
    /** The cape's length in the spine's space, and the leg joints it stays behind (and by how much). */
    private readonly length: number,
    private readonly legs: Array<{ bone: THREE.Bone; margin: number }>,
  ) {
    this.spine = spine;
    this.joints = joints.map(({ bone, onBack }) => ({ bone, onBack, angle: 0, vel: 0, sway: 0, swayVel: 0 }));
    this.across = across;
    this.fore = fore;
    this.down = down;
    this.leanRest = this.leanOf(restGravity);
  }

  /** The angle (about the left-right axis) from the cape's rest direction to a gravity direction in spine space. */
  private leanOf(g: THREE.Vector3): number {
    const gx = g.clone().sub(this.across.clone().multiplyScalar(g.dot(this.across)));
    const dx = this.down.clone().sub(this.across.clone().multiplyScalar(this.down.dot(this.across)));
    if (gx.lengthSq() < 1e-6 || dx.lengthSq() < 1e-6) return 0;
    gx.normalize();
    dx.normalize();
    return Math.atan2(dx.clone().cross(gx).dot(this.across), dx.dot(gx));
  }

  /** Remove the chain's bones (the cape was taken off). */
  dispose(): void {
    this.joints[0]?.bone.removeFromParent();
  }

  get removed(): boolean {
    return !this.mesh.parent;
  }

  step(dt: number): void {
    if (!(dt > 0)) return;
    const h = Math.min(dt, 1 / 30);
    // Where gravity is, seen from the spine: the angle from the cape's rest direction to straight down, about the
    // body's left-right axis (positive: away from the back).
    this.spine.updateWorldMatrix(true, false);
    // (The world matrix is scaled: the model is in centimetres. Decompose it for the rotation.)
    const toLocal = this.spine.getWorldQuaternion(this.tmpQ).invert();
    const lean = this.leanOf(this.tmpV.set(0, -1, 0).applyQuaternion(toLocal)) - this.leanRest;
    // Movement: forward speed trails it back; turning sways it.
    const pos = new THREE.Vector3().setFromMatrixPosition(this.body.root.matrixWorld);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(this.body.root.getWorldQuaternion(new THREE.Quaternion()));
    const yaw = Math.atan2(fwd.x, fwd.z);
    let speed = 0;
    let turn = 0;
    if (this.lastPos) speed = pos.clone().sub(this.lastPos).dot(fwd) / dt;
    if (this.lastYaw !== null) turn = Math.atan2(Math.sin(yaw - this.lastYaw), Math.cos(yaw - this.lastYaw)) / dt;
    // A teleport or a respawn: don't fling it.
    if (!Number.isFinite(speed) || Math.abs(speed) > 30) speed = 0;
    if (!Number.isFinite(turn) || Math.abs(turn) > 20) turn = 0;
    this.lastPos = pos;
    this.lastYaw = yaw;
    const trail = Math.min(TRAIL_MAX, Math.max(0, speed) * TRAIL_PER_MS);
    const hang = lean + trail;
    const swayWant = Math.max(-0.35, Math.min(0.35, -turn * 0.06));
    const inv = this.spine.matrixWorld.clone().invert();
    let above = 0;
    for (let i = 0; i < this.joints.length; i++) {
      const j = this.joints[i];
      // Each joint's angle from the cape's rest line (cumulative, about the left-right axis). Joints on the back lie
      // on it when gravity would pull them in; the ones below the hips hang towards gravity.
      let target = j.onBack ? Math.max(MIN_SWING, Math.min(MAX_SWING, hang)) : Math.max(-MAX_SWING, Math.min(MAX_SWING, hang));
      // The least this joint may be at to clear the legs: a hard limit, so the spring's lag never puts cloth in a leg.
      let floor = -Infinity;
      if (!j.onBack) {
        // Legs and seat: keep each in front of the cloth below this joint.
        const pivot = this.tmpV.setFromMatrixPosition(j.bone.matrixWorld).applyMatrix4(inv);
        const tail = this.length * (1 - i / this.joints.length);
        for (const leg of this.legs) {
          const u = new THREE.Vector3().setFromMatrixPosition(leg.bone.matrixWorld).applyMatrix4(inv).sub(pivot);
          u.sub(this.across.clone().multiplyScalar(u.dot(this.across)));
          const r = u.length();
          if (r < 1e-3 || r > tail + leg.margin * 2) continue;
          const need = Math.min(LEG_PUSH_MAX, this.leanOf(u) + Math.asin(Math.min(1, leg.margin / r)));
          if (need > target) target = need;
          if (need > floor) floor = need;
        }
      }
      // A damped spring towards it (semi-implicit Euler): the lower joints are softer, so the cloth lags.
      j.vel += (STIFF[i] * (target - j.angle) - DAMP[i] * j.vel) * h;
      j.angle += j.vel * h;
      const lowest = j.onBack ? MIN_SWING : floor;
      if (j.angle < lowest) {
        j.angle = lowest;
        j.vel = Math.max(0, j.vel);
      }
      j.swayVel += (STIFF[i] * (swayWant * SWAY[i] - j.sway) - DAMP[i] * j.swayVel) * h;
      j.sway += j.swayVel * h;
      // Each bone turns by the difference from the joint above it.
      j.bone.quaternion.setFromAxisAngle(this.across, j.angle - above).multiply(this.tmpQ.setFromAxisAngle(this.fore, j.sway));
      j.bone.updateMatrixWorld();
      above = j.angle;
    }
  }
}

/** Every cape chain on a body (stepped after its animation each frame). */
const chains = new WeakMap<CharacterBody, Set<CapeChain>>();

/** Step a body's capes (called by CharacterBody.update after the animation). */
export function stepCapes(body: CharacterBody, dt: number): void {
  const set = chains.get(body);
  if (!set) return;
  for (const c of set) {
    if (c.removed) {
      c.dispose();
      set.delete(c);
    } else c.step(dt);
  }
}

/** Some cape geometry in rest-pose metres, with where it hangs from. */
export interface CapeSpec {
  /** Rest-pose metres (the space worn armour is placed in). */
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  names: string[];
}

/**
 * Lift the top of a cape a little away from the neck (in place, rest-pose metres), so it sits on the shoulders rather
 * than in them. `axis` is the spine (x, z); `top` the cape's highest point; `k` the body's height against the
 * mannequin's. `keep`: vertices left where they are (the collar and clasps, which are built clear of the body already).
 */
export function liftCapeShoulders(geo: THREE.BufferGeometry, axis: { x: number; z: number }, top: number, k = 1, keep?: Uint8Array): void {
  const P = geo.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    if (keep?.[i]) continue;
    v.fromBufferAttribute(P, i);
    const f = Math.max(0, Math.min(1, 1 - (top - v.y) / (LIFT_FADE * k)));
    if (f <= 0) continue;
    const rx = v.x - axis.x;
    const rz = v.z - axis.z;
    const r = Math.hypot(rx, rz) || 1;
    const d = SHOULDER_LIFT * k * f * f * (3 - 2 * f);
    P.setXYZ(i, v.x + (rx / r) * d, v.y + d * 0.35, v.z + (rz / r) * d);
  }
  P.needsUpdate = true;
}

/** Grid cell (m) for layering a cape over what's under it. */
const LAYER_CELL = 0.02;
/** How far (m) the cape stays behind what's under it, and how far (m) a push spreads, so the cloth bends smoothly. */
const LAYER_GAP = 0.012;
const LAYER_SPREAD = 0.06;

/**
 * Lay a cape over pieces worn under it (pauldrons): seen from behind, wherever cloth would be inside or in front of
 * them, push it back behind them, and spread each push over the cloth around it so it drapes rather than dents.
 * Everything is in rest-pose metres; `behind` is the depth (z) in front of which the cape is not changed (its collar
 * and clasps).
 */
export function layerOver(geos: THREE.BufferGeometry[], under: THREE.Vector3[], behind: number, keep?: Array<Uint8Array | undefined>): void {
  if (!under.length) return;
  const key = (x: number, y: number) => `${Math.floor(x / LAYER_CELL)},${Math.floor(y / LAYER_CELL)}`;
  // The furthest-back point of what's under, per cell.
  const back = new Map<string, number>();
  for (const p of under) {
    if (p.z > behind) continue;
    const k = key(p.x, p.y);
    back.set(k, Math.min(back.get(k) ?? Infinity, p.z));
  }
  // Each cape vertex's push (negative: back), per cell: the deepest needed.
  const need = new Map<string, number>();
  const v = new THREE.Vector3();
  for (const [gi, g] of geos.entries()) {
    const P = g.getAttribute('position');
    for (let i = 0; i < P.count; i++) {
      if (keep?.[gi]?.[i]) continue;
      v.fromBufferAttribute(P, i);
      if (v.z > behind) continue;
      const cx = Math.floor(v.x / LAYER_CELL);
      const cy = Math.floor(v.y / LAYER_CELL);
      let lim = Infinity;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) lim = Math.min(lim, back.get(`${cx + dx},${cy + dy}`) ?? Infinity);
      if (!Number.isFinite(lim)) continue;
      const dz = lim - LAYER_GAP - v.z;
      if (dz < 0) need.set(`${cx},${cy}`, Math.min(need.get(`${cx},${cy}`) ?? 0, dz));
    }
  }
  if (!need.size) return;
  // Spread: each vertex takes the strongest nearby push, fading with distance.
  const reach = Math.ceil(LAYER_SPREAD / LAYER_CELL);
  for (const [gi, g] of geos.entries()) {
    const P = g.getAttribute('position');
    for (let i = 0; i < P.count; i++) {
      if (keep?.[gi]?.[i]) continue;
      v.fromBufferAttribute(P, i);
      if (v.z > behind) continue;
      const cx = Math.floor(v.x / LAYER_CELL);
      const cy = Math.floor(v.y / LAYER_CELL);
      let dz = 0;
      for (let dx = -reach; dx <= reach; dx++)
        for (let dy = -reach; dy <= reach; dy++) {
          const n = need.get(`${cx + dx},${cy + dy}`);
          if (n === undefined) continue;
          const d = Math.hypot(dx, dy) * LAYER_CELL;
          const w = d <= LAYER_CELL * 1.5 ? 1 : Math.max(0, 1 - (d - LAYER_CELL * 1.5) / LAYER_SPREAD);
          dz = Math.min(dz, n * w * w * (3 - 2 * w));
        }
      if (dz < 0) P.setZ(i, v.z + dz);
    }
    P.needsUpdate = true;
    g.computeVertexNormals();
  }
}

/** Direction bins (radians) for how far a pauldron reaches from its shoulder joint: round the vertical, and up/down. */
const DRAPE_BIN = (10 * Math.PI) / 180;
const AZ = Math.round(Math.PI / DRAPE_BIN);
const EL = Math.round(Math.PI / 2 / DRAPE_BIN);
/**
 * How far the arm swings from the T-pose (rad), in steps: down to hanging, and forward and back (walking, guarding). A
 * pauldron turns with it about the joint.
 */
const DRAPE_DOWN = [0, 15, 30, 45, 60, 75].map((d) => (d * Math.PI) / 180);
const DRAPE_SWING = [-30, -15, 0, 15, 30].map((d) => (d * Math.PI) / 180);
/** How far (m) the cape stays outside a pauldron, and how far (m) a push spreads over the cloth round it. */
const DRAPE_GAP = 0.02;
const DRAPE_SPREAD = 0.05;
/** Cloth further (m) than this from a shoulder joint isn't looked at. */
const DRAPE_REACH = 0.3;

/**
 * How far the pauldrons reach from each shoulder joint, in each direction (rest-pose metres), with each pauldron turned
 * with its arm from the T-pose down to hanging and forward and back: turning about the joint, it never comes nearer than
 * that. A cape stays outside it: laid over it when it's worn (drapeOverPauldrons), and as cloth (ClothCape).
 */
export class ShoulderReach {
  private readonly joints: THREE.Vector3[];
  /** Per side, the reach (m) in each direction bin, already the largest of it and its neighbours. */
  private readonly reach: Float32Array[];

  constructor(under: THREE.Vector3[], joints: { left: THREE.Vector3; right: THREE.Vector3 }) {
    this.joints = [joints.left, joints.right];
    const raw = this.joints.map(() => new Float32Array((2 * AZ + 1) * (2 * EL + 1)));
    const p = new THREE.Vector3();
    for (const q of under) {
      const k = q.x >= 0 ? 0 : 1;
      const r = this.local(q, k, p);
      if (r < 1e-4 || r > DRAPE_REACH) continue;
      for (const a of DRAPE_DOWN) {
        // The arm turned down by a (about the forward axis through the joint), then swung by b (about the vertical).
        const x1 = p.x * Math.cos(a) + p.y * Math.sin(a);
        const y1 = -p.x * Math.sin(a) + p.y * Math.cos(a);
        for (const b of DRAPE_SWING) {
          const i = ShoulderReach.bin(x1 * Math.cos(b) - p.z * Math.sin(b), y1, x1 * Math.sin(b) + p.z * Math.cos(b), r);
          raw[k][i] = Math.max(raw[k][i], r);
        }
      }
    }
    // Each bin takes its neighbours' reach too (round the vertical, it wraps), so a direction between bins is covered.
    this.reach = raw.map((m) => {
      const out = new Float32Array(m.length);
      for (let u = -AZ; u <= AZ; u++)
        for (let w = -EL; w <= EL; w++) {
          let best = 0;
          for (let du = -1; du <= 1; du++)
            for (let dw = -1; dw <= 1; dw++) {
              const uu = ((u + du + AZ + 2 * AZ + 1) % (2 * AZ + 1)) - AZ;
              const ww = w + dw;
              if (ww >= -EL && ww <= EL) best = Math.max(best, m[(uu + AZ) * (2 * EL + 1) + ww + EL]);
            }
          out[(u + AZ) * (2 * EL + 1) + w + EL] = best;
        }
      return out;
    });
  }

  /** Whether any pauldron was given. */
  get empty(): boolean {
    return this.reach.every((m) => m.every((r) => r === 0));
  }

  joint(side: number): THREE.Vector3 {
    return this.joints[side];
  }

  /** The side whose joint a rest point belongs to (0 left, 1 right). */
  static side(p: THREE.Vector3): number {
    return p.x >= 0 ? 0 : 1;
  }

  /**
   * How far (m) a rest point has to move out along its line from its shoulder joint to be clear of the pauldron. `joint`:
   * where that joint is now, if it has moved (a shrug, a reach), in the same frame.
   */
  need(q: THREE.Vector3, side = ShoulderReach.side(q), tmp = new THREE.Vector3(), joint = this.joints[side]): number {
    const r = this.local(q, side, tmp, joint);
    if (r < 1e-4 || r > DRAPE_REACH + DRAPE_GAP) return 0;
    const R = this.reach[side][ShoulderReach.bin(tmp.x, tmp.y, tmp.z, r)];
    return R > 0 ? Math.max(0, R + DRAPE_GAP - r) : 0;
  }

  /** A rest point from its side's joint, mirrored so that out along the arm is +x on both sides; returns its distance. */
  private local(q: THREE.Vector3, side: number, out: THREE.Vector3, j = this.joints[side]): number {
    out.set((q.x - j.x) * (side === 0 ? 1 : -1), q.y - j.y, q.z - j.z);
    return out.length();
  }

  private static bin(x: number, y: number, z: number, r: number): number {
    const u = Math.max(-AZ, Math.min(AZ, Math.round(Math.atan2(z, x) / DRAPE_BIN)));
    const w = Math.max(-EL, Math.min(EL, Math.round(Math.asin(Math.max(-1, Math.min(1, y / r))) / DRAPE_BIN)));
    return (u + AZ) * (2 * EL + 1) + w + EL;
  }
}

/**
 * Drape a cape's top over the pauldrons (6 Dec: they showed through the cape's top corners; its collar is left out while
 * they're worn, dropCollar in ClothCape). Any cloth inside their reach (ShoulderReach) is pushed out
 * along its line from the joint, and the push spreads over the cloth round it so it drapes rather than dents. In
 * rest-pose metres; the cape's top rides the upper spine, and the joints barely move against it, so it holds as the
 * arms swing. The cloth below the top is kept out of their reach as it moves (ClothCape).
 */
export function drapeOverPauldrons(geos: THREE.BufferGeometry[], reach: ShoulderReach): void {
  if (reach.empty) return;
  // Each vertex's push (m, along its line from the joint): the deepest it needs.
  const verts: Array<{ g: number; i: number; k: number; need: number; p: THREE.Vector3 }> = [];
  const tmp = new THREE.Vector3();
  for (const [g, geo] of geos.entries()) {
    const P = geo.getAttribute('position');
    for (let i = 0; i < P.count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(P, i);
      const k = ShoulderReach.side(p);
      if (p.distanceTo(reach.joint(k)) > DRAPE_REACH + DRAPE_GAP + DRAPE_SPREAD) continue;
      verts.push({ g, i, k, need: reach.need(p, k, tmp), p });
    }
  }
  const pushed = verts.filter((v) => v.need > 0);
  if (!pushed.length) return;
  // Spread: each vertex takes the strongest push near it, fading with distance (a grid of DRAPE_SPREAD cells).
  const cell = (p: THREE.Vector3) => [Math.floor(p.x / DRAPE_SPREAD), Math.floor(p.y / DRAPE_SPREAD), Math.floor(p.z / DRAPE_SPREAD)];
  const grid = new Map<string, typeof pushed>();
  for (const v of pushed) {
    const key = cell(v.p).join(',');
    const list = grid.get(key);
    if (list) list.push(v);
    else grid.set(key, [v]);
  }
  for (const v of verts) {
    const [cx, cy, cz] = cell(v.p);
    let d = v.need;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++)
          for (const o of grid.get(`${cx + dx},${cy + dy},${cz + dz}`) ?? []) {
            if (o.k !== v.k) continue;
            const t = 1 - v.p.distanceTo(o.p) / DRAPE_SPREAD;
            if (t > 0) d = Math.max(d, o.need * t * t * (3 - 2 * t));
          }
    if (d <= 0) continue;
    const dir = v.p.clone().sub(reach.joint(v.k)).normalize();
    geos[v.g].getAttribute('position').setXYZ(v.i, v.p.x + dir.x * d, v.p.y + dir.y * d, v.p.z + dir.z * d);
  }
  for (const geo of geos) {
    geo.getAttribute('position').needsUpdate = true;
    geo.computeVertexNormals();
  }
}

/** A skinned piece's vertices in rest-pose metres (undoing the move into the body's geometry space). */
export function restPoints(body: CharacterBody, pieces: THREE.Object3D[]): THREE.Vector3[] {
  const skin = BodySkin.of(body);
  if (!skin) return [];
  const f = skin.f;
  const out: THREE.Vector3[] = [];
  for (const o of pieces) {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) continue;
    const back = new THREE.Matrix4().makeScale(1 / f, 1 / f, 1 / f).multiply(m.bindMatrix);
    const P = m.geometry.getAttribute('position');
    for (let i = 0; i < P.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(back));
  }
  return out;
}

/**
 * Skin cape meshes (rest-pose metres) to a chain of bones under the body's upper spine. The parts in front of the
 * spine (collar, clasps) ride the spine itself. Returns the skinned meshes, or null if the body has no spine.
 */
export function skinCape(body: CharacterBody, meshes: THREE.Mesh[]): THREE.SkinnedMesh[] | null {
  const skin = BodySkin.of(body);
  if (!skin || !meshes.length) return null;
  const t = skin.target;
  const sk = t.skeleton;
  const spineIdx = skin.boneIndex('Spine2');
  if (spineIdx < 0) return null;
  const spine = sk.bones[spineIdx];
  const f = skin.f;
  const invSpine = sk.boneInverses[spineIdx];
  const restSpine = new THREE.Vector3().setFromMatrixPosition(invSpine.clone().invert()).divideScalar(f);

  // The cape's extent (rest metres): its top, bottom, and how far behind the spine it hangs.
  const box = new THREE.Box3();
  for (const m of meshes) {
    m.geometry.computeBoundingBox();
    box.union(m.geometry.boundingBox!);
  }
  const top = box.max.y;
  const length = Math.max(0.2, top - box.min.y);
  const backZ = restSpine.z - 0.03; // behind this: the cape; in front: the collar and clasps

  // Chain points (rest metres): down the middle of the back, from the top of the cape.
  const zAt = (y: number): number => {
    // The cloth's mean depth near this height (so the joints sit in it).
    let sum = 0;
    let n = 0;
    for (const m of meshes) {
      const P = m.geometry.getAttribute('position');
      for (let i = 0; i < P.count; i += 3) {
        const py = P.getY(i);
        const pz = P.getZ(i);
        if (Math.abs(py - y) < length / (JOINTS * 2) && pz < backZ) {
          sum += pz;
          n++;
        }
      }
    }
    return n ? sum / n : backZ - 0.05;
  };
  const pts = Array.from({ length: JOINTS }, (_, i) => {
    const y = top - (length * i) / JOINTS - (i === 0 ? 0.02 : 0);
    return new THREE.Vector3(0, y, zAt(y));
  });
  const bottom = new THREE.Vector3(0, top - length, zAt(top - length * 0.95));

  // Bones: the first a child of the spine bone, each next a child of the one above, positioned in its parent's space.
  const toSpine = (p: THREE.Vector3) => p.clone().multiplyScalar(f).applyMatrix4(invSpine);
  const q = pts.map(toSpine);
  const bones: THREE.Bone[] = [];
  const inverses: THREE.Matrix4[] = [];
  for (let i = 0; i < JOINTS; i++) {
    const b = new THREE.Bone();
    b.name = `cape${i}`;
    b.position.copy(i === 0 ? q[0] : q[i].clone().sub(q[i - 1]));
    (i === 0 ? spine : bones[i - 1]).add(b);
    bones.push(b);
    // At rest the joint has no turn: its bind is the spine's, moved to the joint.
    inverses.push(new THREE.Matrix4().makeTranslation(-q[i].x, -q[i].y, -q[i].z).multiply(invSpine));
  }
  const skeleton = new THREE.Skeleton([...sk.bones, ...bones], [...sk.boneInverses, ...inverses]);
  const first = sk.bones.length;

  // The swing axes in the spine bone's space: the body's left-right (x) and front-back (z), and the cape's length.
  const axisOf = (v: THREE.Vector3) => toSpine(v.clone().add(restSpine)).sub(toSpine(restSpine)).normalize();
  const across = axisOf(new THREE.Vector3(1, 0, 0));
  const fore = axisOf(new THREE.Vector3(0, 0, 1));
  const down = toSpine(bottom).sub(q[0]).normalize();

  const out: THREE.SkinnedMesh[] = [];
  for (const mesh of meshes) {
    const g = mesh.geometry.clone();
    const P = g.getAttribute('position');
    const idx = new Uint16Array(P.count * 4);
    const wts = new Float32Array(P.count * 4);
    for (let n = 0; n < P.count; n++) {
      const y = P.getY(n);
      const z = P.getZ(n);
      // In front of the back (collar, clasps): the spine. Blended over 3 cm so nothing tears.
      const front = Math.max(0, Math.min(1, (z - (backZ - 0.03)) / 0.03));
      // Down the cape: between two joints.
      const s = Math.max(0, Math.min(JOINTS - 1, ((top - y) / length) * JOINTS - 0.5));
      const a = Math.floor(s);
      const b = Math.min(JOINTS - 1, a + 1);
      const w = s - a;
      const cape = 1 - front;
      idx.set([spineIdx, first + a, first + b, 0], n * 4);
      wts.set([front, cape * (1 - w), cape * w, 0], n * 4);
    }
    g.setAttribute('skinIndex', new THREE.Float32BufferAttribute(idx, 4)); // floats: see models/skins.ts
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wts, 4));
    // Metres -> bind space -> the body skin's geometry space (as skinToBody does).
    g.applyMatrix4(new THREE.Matrix4().copy(t.bindMatrix).invert().multiply(new THREE.Matrix4().makeScale(f, f, f)));
    const s = new THREE.SkinnedMesh(g, mesh.material);
    s.name = `${mesh.name} (cape)`;
    s.userData.worn = true;
    s.castShadow = true;
    s.receiveShadow = true;
    s.frustumCulled = false;
    t.parent?.add(s);
    s.position.copy(t.position);
    s.quaternion.copy(t.quaternion);
    s.scale.copy(t.scale);
    s.bind(skeleton, t.bindMatrix);
    out.push(s);
  }
  if (out.length) {
    let set = chains.get(body);
    if (!set) {
      chains.set(body, (set = new Set()));
      body.afterUpdate.add((dt) => stepCapes(body, dt));
    }
    // Metres to the spine's units.
    const units = (m: number) => toSpine(new THREE.Vector3(0, 0, m).add(restSpine)).distanceTo(toSpine(restSpine));
    // Knees and feet: 7 cm in front of the cloth. Hip joints: 15 cm (the seat is behind them).
    const legs = [
      ...['LeftUpLeg', 'RightUpLeg'].map((n) => ({ n, m: 0.15 })),
      ...['LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot'].map((n) => ({ n, m: 0.07 })),
    ].flatMap(({ n, m }) => {
      const b = sk.bones[skin.boneIndex(n)];
      return b ? [{ bone: b, margin: units(m) }] : [];
    });
    const hipsY = new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[Math.max(0, skin.boneIndex('Hips'))].clone().invert()).divideScalar(f).y;
    const joints = bones.map((bone, i) => ({ bone, onBack: pts[i].y > hipsY + 0.03 }));
    set.add(new CapeChain(body, out[0], spine, joints, across, fore, down, axisOf(new THREE.Vector3(0, -1, 0)), toSpine(bottom).distanceTo(q[0]), legs));
  } else bones[0].removeFromParent();
  return out;
}
