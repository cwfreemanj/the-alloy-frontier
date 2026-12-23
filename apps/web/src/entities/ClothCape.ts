/**
 * Capes as cloth, the forge's way (playtest 3 Dec: "stiff and sticky ... don't act the same as in the forge"). The
 * Model Workshop hangs a cape as a sheet of particles (workshop/cloth.js): its top row pinned to the upper spine, the
 * rest falling under gravity with damping, pushed by the air through the cloth (so moving, turning and gusts make it
 * flutter), held together by stretch, shear and bend constraints, and kept off the body by spheres around the torso
 * and capsules on the legs and arms. This is that simulation, on the game's bodies:
 *
 * - **The sheet** is the cape's own mesh as placed on this body (rest-pose metres, after the lift over the shoulders
 *   and the layering over pauldrons). Its vertices, welded, are the particles; its triangles give the stretch and shear
 *   constraints, and each pair of triangles sharing an edge a bend constraint. The cape's other layers (lining, trims,
 *   the sigil) follow the nearest particle of the main sheet, kept off it along its normal as they were.
 * - **Pinned:** the top of the cape and anything in front of the back (collar, clasps) ride the upper spine rigidly.
 * - **The body:** spheres around this body's own torso (its measured girth rings, a clearance out for the armour under
 *   the cape), each riding the spine bone at its height, and capsules on the thighs, shins and arms.
 *
 * It runs in world space after each frame's animation (CharacterBody.afterUpdate), so walking, running, turning and
 * the dodge roll all carry through. The numbers are the forge's (gravity, damping 0.988, drag 0.8 along the normal,
 * gusts, 1/120 s steps), with fewer collision passes for a world with several players.
 */
import * as THREE from 'three';
import { BodySkin } from './ArmourSkin';
import { girthOf } from './WornArmour';
import type { ShoulderReach } from './CapeCloth';
import type { CharacterBody } from './models/Characters';
import { clothBand, clothGrid } from '../world/workshop/core.js';

const GRAVITY = new THREE.Vector3(0, -9.81, 0);
const STEP = 1 / 120;
/** Constraint passes per step (the forge's 7), and on which of them the body is collided (the forge: every one). */
const ITERATIONS = 7;
const COLLIDE_ON = new Set([1, 3, 5, 6]);
/** Clearance kept off the torso (m): armour under the cape stands up to ~5 cm proud (the forge's). */
/**
 * How much of a change in the body's speed the cloth feels as inertia (Unity's "world acceleration scale"). Our
 * characters go from standing to 4.6 m/s in a frame or two, which would fling a free cape up past the shoulders and
 * over the head when they stop; the rest of the change is handed to the cloth along with the body, so starting and
 * stopping lift it a hand's breadth rather than a metre. Its trailing in the wind is unaffected.
 */
const WORLD_ACCEL = 0.4;
const BACK_CLEARANCE = 0.058;
const BACK_SPHERE = 0.085;
/**
 * Where what's worn on the back stands further out than that (a breastplate's flared hem, its belt), the cape is kept
 * this far (m) off it. Nothing further off the back than `WORN_MOST` counts: that's an arm, not the back.
 */
const WORN_GAP = 0.024;
const WORN_MOST = 0.15;
/** Limb capsules: [bone a, bone b, radius m], sized for the limb plus armour (the forge's). */
const LIMBS: Array<[string, string, number]> = [
  ['LeftUpLeg', 'LeftLeg', 0.1],
  ['RightUpLeg', 'RightLeg', 0.1],
  ['LeftLeg', 'LeftFoot', 0.082],
  ['RightLeg', 'RightFoot', 0.082],
  ['LeftArm', 'LeftForeArm', 0.075],
  ['RightArm', 'RightForeArm', 0.075],
  ['LeftForeArm', 'LeftHand', 0.06],
  ['RightForeArm', 'RightHand', 0.06],
];
/**
 * A capelet, its hem above the hips, lies over the arms, and a smith's shirt sleeves stand this much further out than the
 * arms these were sized for (m). (A long cape hangs behind them; given the same room, it was pushed aside at a run.)
 */
const SLEEVES = 0.018;
/**
 * How far (m) behind the upper spine a cape's back begins: in front of it are the collar and the clasps, which ride the
 * spine rigidly.
 */
export const BACK_OF_SPINE = 0.03;
/** The pinned band at the top of the cape (m). */
const PIN_BAND = 0.035;
/** Welding: vertices this close (m) are one particle. */
const WELD = 0.002;

interface Collider {
  a: THREE.Bone;
  b: THREE.Bone | null;
  r: number;
  /**
   * A leg: the cloth is kept behind it (along the body's forward), not just outside it. A foot kicking back moves
   * faster than the cloth can be pushed round it, and the cloth ended up in front of the shin (the 2 Dec test).
   */
  behind?: boolean;
  /** A sphere's centre in bone a's frame (bind units). */
  local: THREE.Vector3 | null;
  pa: THREE.Vector3;
  pb: THREE.Vector3;
}

/**
 * A rest point (metres) to a bone's frame, for following that bone: bone.matrixWorld × this = world. (Skinning puts a
 * bind-space point at bone.matrixWorld × boneInverse × point; bind space is metres × f.)
 */
function restToBone(skin: BodySkin, bone: number, p: THREE.Vector3): THREE.Vector3 {
  return p.clone().multiplyScalar(skin.f).applyMatrix4(skin.target.skeleton.boneInverses[bone]);
}

/** Each vertex's connected piece (an id per piece): joined by triangles, and welded where two share a point. */
export function pieceIds(geo: THREE.BufferGeometry): Int32Array {
  const P = geo.getAttribute('position');
  const root = Int32Array.from({ length: P.count }, (_, i) => i);
  const find = (i: number): number => {
    while (root[i] !== i) i = root[i] = root[root[i]];
    return i;
  };
  const join = (a: number, b: number) => (root[find(a)] = find(b));
  // Welded: a point shared by two triangles (stored twice) is one.
  const at = new Map<string, number>();
  for (let i = 0; i < P.count; i++) {
    const k = `${Math.round(P.getX(i) / WELD)},${Math.round(P.getY(i) / WELD)},${Math.round(P.getZ(i) / WELD)}`;
    const j = at.get(k);
    if (j === undefined) at.set(k, i);
    else join(i, j);
  }
  const index = geo.index;
  const corners = index ? index.count : P.count;
  for (let t = 0; t + 2 < corners; t += 3) {
    const [a, b, c] = index ? [index.getX(t), index.getX(t + 1), index.getX(t + 2)] : [t, t + 1, t + 2];
    join(a, b);
    join(b, c);
  }
  for (let i = 0; i < P.count; i++) root[i] = find(i);
  return root;
}

/**
 * The vertices of a layer (rest metres) whose connected piece reaches in front of `backZ`: the collar and the clasps.
 * `cloth(i)`: the vertex is a particle of the sheet itself (never one of these).
 */
export function frontPieces(geo: THREE.BufferGeometry, cloth: (i: number) => boolean, backZ: number): Uint8Array {
  const P = geo.getAttribute('position');
  const id = pieceIds(geo);
  const front = new Set<number>();
  for (let i = 0; i < P.count; i++) if (!cloth(i) && P.getZ(i) > backZ) front.add(id[i]);
  const out = new Uint8Array(P.count);
  for (let i = 0; i < P.count; i++) if (!cloth(i) && front.has(id[i])) out[i] = 1;
  return out;
}

/** A front piece wider than this (m) is a cape's collar, round the neck; clasps are a few centimetres. */
const COLLAR_WIDTH = 0.15;

/**
 * Leave out a cape's collar (the wide piece among `front`'s), keeping the clasps: while pauldrons are worn, they cover
 * the shoulders. Laid over them the collar hid them under a cowl; under them they poked through it (6 Dec). Drops its
 * triangles from an indexed geometry; returns how many.
 */
export function dropCollar(geo: THREE.BufferGeometry, front: Uint8Array): number {
  const index = geo.index;
  if (!index) return 0;
  const P = geo.getAttribute('position');
  const id = pieceIds(geo);
  const span = new Map<number, [number, number]>();
  for (let i = 0; i < P.count; i++) {
    if (!front[i]) continue;
    const s = span.get(id[i]) ?? [Infinity, -Infinity];
    span.set(id[i], [Math.min(s[0], P.getX(i)), Math.max(s[1], P.getX(i))]);
  }
  const collar = new Set([...span].filter(([, [lo, hi]]) => hi - lo > COLLAR_WIDTH).map(([k]) => k));
  if (!collar.size) return 0;
  const kept: number[] = [];
  for (let t = 0; t + 2 < index.count; t += 3) {
    const tri = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    if (!tri.some((v) => front[v] && collar.has(id[v]))) kept.push(...tri);
  }
  const dropped = (index.count - kept.length) / 3;
  geo.setIndex(kept);
  return dropped;
}

/**
 * A cape's cloth as the forge simulates it (18 Dec 2026, the creative director: the game's capes were sticky, held
 * unnatural folds and jutted at the shoulders, where the forge's look 1000x better): each sheet's own rest grid (core
 * clothGrid), placed on this body, its top row pinned to the upper spine, the forge's stretch, shear and bend between
 * grid points. Every cloth layer is a band of its grid at an offset along its normal (`bands`, by mesh), exactly.
 */
export interface CapeGrid {
  /** Each sheet's grid in rest-pose metres (row-major). */
  sheets: Array<{ cols: number; rows: number; rest: THREE.Vector3[]; placed?: THREE.Vector3[] }>;
  /** For each cloth layer: its sheet, band and offset. */
  bands: Map<THREE.Mesh, { sheet: number; r0: number; r1: number; c0: number; c1: number; offset: number }>;
}

export class ClothCape {
  readonly meshes: THREE.Mesh[] = [];
  private n!: number;
  private P!: Float32Array;
  private Q!: Float32Array;
  private N!: Float32Array;
  private pinned!: Uint8Array;
  /** Pinned particles in the spine's frame. */
  private pinLocal!: Float32Array;
  private restLocal!: Float32Array;
  private cons!: Float32Array; // [a, b, rest, stiffness] * k
  private tris!: Uint32Array;
  /**
   * Each output vertex: its particle, and its offset along the particle's normal (m). Or, for the collar and clasps
   * (`rigid`), its place in the spine's frame.
   */
  private readonly outs: Array<{ mesh: THREE.Mesh; particle: Uint32Array; offset: Float32Array; rigid: Uint8Array; local: Float32Array }> = [];
  private readonly colliders: Collider[] = [];
  private ready = false;
  private time = 0;
  private readonly spineM = new THREE.Matrix4();
  private readonly prevPin = new THREE.Vector3();
  /** The upper spine's velocity last frame (m/s), for the inertia it hands on; null right after hanging. */
  private bodyVel: THREE.Vector3 | null = null;
  /** World to the upper spine's rest frame (metres) and back, this step: where the pauldrons' reach is. */
  private readonly toRest = new THREE.Matrix4();
  private readonly toWorld = new THREE.Matrix4();
  /** The upper spine's bind (bone to bind space) and the body's bind units per metre. */
  private readonly spineBind: THREE.Matrix4;
  private readonly f: number;
  /** The shoulder joints' bones, and where the joints are this step in the upper spine's rest frame. */
  private readonly arms: Array<THREE.Bone | null>;
  private readonly armsNow = [new THREE.Vector3(), new THREE.Vector3()];

  constructor(
    private readonly body: CharacterBody,
    private readonly spine: THREE.Bone,
    skin: BodySkin,
    spineIdx: number,
    sources: THREE.Mesh[],
    backZ: number,
    /** The pauldrons worn under the cape, which the cloth is kept out of. */
    private readonly shoulders?: ShoulderReach,
    /** The forge's grids for the cloth (capeGrid); without them the main layer's own mesh is welded into a sheet. */
    grid?: CapeGrid,
    /** What's worn under the cape, as points (rest-pose metres): the back's clearance is measured from it. */
    worn: THREE.Vector3[] = [],
  ) {
    this.spineBind = skin.target.skeleton.boneInverses[spineIdx].clone();
    this.f = skin.f;
    this.arms = ['LeftArm', 'RightArm'].map((name) => skin.target.skeleton.bones[skin.boneIndex(name)] ?? null);
    if (grid) this.fromGrid(grid, sources, skin, spineIdx, backZ);
    else {
      // The main sheet: the layer with the most triangles. Its vertices, welded, are the candidate particles.
      const main = [...sources].sort((x, y) => (y.geometry.index?.count ?? y.geometry.getAttribute('position').count) - (x.geometry.index?.count ?? x.geometry.getAttribute('position').count))[0];
      const mp = main.geometry.getAttribute('position');
      const key = (x: number, y: number, z: number) => `${Math.round(x / WELD)},${Math.round(y / WELD)},${Math.round(z / WELD)}`;
      const ids = new Map<string, number>();
      const all: THREE.Vector3[] = [];
      const vToAll = new Uint32Array(mp.count);
      for (let i = 0; i < mp.count; i++) {
        const k = key(mp.getX(i), mp.getY(i), mp.getZ(i));
        let id = ids.get(k);
        if (id === undefined) {
          ids.set(k, (id = all.length));
          all.push(new THREE.Vector3(mp.getX(i), mp.getY(i), mp.getZ(i)));
        }
        vToAll[i] = id;
      }
      const index = main.geometry.index;
      const triCount = (index ? index.count : mp.count) / 3;
      const allTris: number[] = [];
      for (let t = 0; t < triCount; t++) {
        const a = vToAll[index ? index.getX(t * 3) : t * 3];
        const b = vToAll[index ? index.getX(t * 3 + 1) : t * 3 + 1];
        const c = vToAll[index ? index.getX(t * 3 + 2) : t * 3 + 2];
        if (a !== b && b !== c && a !== c) allTris.push(a, b, c);
      }
      // Only its largest connected piece is cloth (the sheet itself); the other pieces (a collar band, a loose seam
      // strip) follow it like the other layers. An island with nothing pinned would fall away forever.
      const root = all.map((_, i) => i);
      const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])));
      for (let t = 0; t < allTris.length; t += 3) {
        const a = find(allTris[t]);
        root[find(allTris[t + 1])] = a;
        root[find(allTris[t + 2])] = a;
      }
      // The sheet is the piece that hangs furthest (a collar or mantle can have more vertices), then the bigger.
      const size = new Map<number, number>();
      const lo = new Map<number, number>();
      const hi = new Map<number, number>();
      all.forEach((p, i) => {
        const r = find(i);
        size.set(r, (size.get(r) ?? 0) + 1);
        lo.set(r, Math.min(lo.get(r) ?? Infinity, p.y));
        hi.set(r, Math.max(hi.get(r) ?? -Infinity, p.y));
      });
      const drop = (r: number) => (hi.get(r) ?? 0) - (lo.get(r) ?? 0);
      const best = [...size.keys()].filter((r) => (size.get(r) ?? 0) >= 12).sort((x, y) => drop(y) - drop(x) || (size.get(y) ?? 0) - (size.get(x) ?? 0))[0] ?? find(0);
      const toP = new Int32Array(all.length).fill(-1);
      const rest: THREE.Vector3[] = [];
      all.forEach((p, i) => {
        if (find(i) === best) {
          toP[i] = rest.length;
          rest.push(p);
        }
      });
      const vToP = new Int32Array(mp.count);
      for (let i = 0; i < mp.count; i++) vToP[i] = toP[vToAll[i]];
      const n = (this.n = rest.length);
      this.P = new Float32Array(n * 3);
      this.Q = new Float32Array(n * 3);
      this.N = new Float32Array(n * 3);
      const tris: number[] = [];
      for (let t = 0; t < allTris.length; t += 3) {
        const a = toP[allTris[t]];
        const b = toP[allTris[t + 1]];
        const c = toP[allTris[t + 2]];
        if (a >= 0 && b >= 0 && c >= 0) tris.push(a, b, c);
      }
      this.tris = Uint32Array.from(tris);
      // Pinned: the top band, and anything in front of the back (collar, clasps).
      // The top edge all the way across (it curves down over the shoulders, so each column's own top), as the forge pins
      // the sheet's whole first row: pinned by its middle alone, the sheet swung round it and hung off to one side.
      const colTop = (x: number) => {
        let t = -Infinity;
        for (const q of rest) if (Math.abs(q.x - x) < 0.03 && q.y > t) t = q.y;
        return t;
      };
      this.pinned = new Uint8Array(n);
      rest.forEach((p, i) => (this.pinned[i] = p.y > colTop(p.x) - PIN_BAND || p.z > backZ ? 1 : 0));
      this.pinLocal = new Float32Array(n * 3);
      this.restLocal = new Float32Array(n * 3);
      rest.forEach((p, i) => restToBone(skin, spineIdx, p).toArray(this.restLocal, i * 3));
      this.pinLocal.set(this.restLocal);
      // Constraints: every edge (stretch and shear, as the triangles give them), and across each shared edge (bend).
      const edges = new Map<string, number[]>();
      const cons: number[] = [];
      const len = (a: number, b: number) => rest[a].distanceTo(rest[b]);
      const addEdge = (a: number, b: number, opp: number) => {
        const k = a < b ? `${a}|${b}` : `${b}|${a}`;
        const e = edges.get(k);
        if (!e) {
          edges.set(k, [opp]);
          cons.push(a, b, len(a, b), 1);
        } else if (e.length === 1) {
          e.push(opp);
          cons.push(e[0], opp, len(e[0], opp), 0.3);
        }
      };
      for (let t = 0; t < this.tris.length; t += 3) {
        const [a, b, c] = [this.tris[t], this.tris[t + 1], this.tris[t + 2]];
        addEdge(a, b, c);
        addEdge(b, c, a);
        addEdge(c, a, b);
      }
      this.cons = Float32Array.from(cons);

      // Output meshes: each layer's vertices follow their nearest main particle (the main sheet's are exact).
      // The collar and clasps ride the upper spine rigidly instead, as the pinned top does. Following a particle keeps
      // only a vertex's offset along that particle's normal, which is right for a lining or trim lying on the sheet, but
      // it folded a collar band (around the neck, up to 30 cm from the sheet) onto the cape's top corners, and they stood
      // up over the shoulders as flaps and spikes (Neal's screenshot, 6 Dec).
      for (const src of sources) {
        const sp = src.geometry.getAttribute('position');
        const particle = new Uint32Array(sp.count);
        const offset = new Float32Array(sp.count);
        const rigid = frontPieces(src.geometry, (i) => src === main && vToP[i] >= 0, backZ);
        const local = new Float32Array(sp.count * 3);
        const normals = this.restNormals(rest);
        const v = new THREE.Vector3();
        for (let i = 0; i < sp.count; i++) {
          v.set(sp.getX(i), sp.getY(i), sp.getZ(i));
          if (rigid[i]) {
            restToBone(skin, spineIdx, v).toArray(local, i * 3);
            continue;
          }
          let best = 0;
          if (src === main && vToP[i] >= 0) best = vToP[i];
          else {
            let d = Infinity;
            for (let j = 0; j < n; j++) {
              const dd = rest[j].distanceToSquared(v);
              if (dd < d) {
                d = dd;
                best = j;
              }
            }
          }
          particle[i] = best;
          offset[i] = v.clone().sub(rest[best]).dot(normals[best]);
        }
        const g = src.geometry.clone();
        const mesh = new THREE.Mesh(g, src.material);
        mesh.name = `${src.name} (cloth)`;
        mesh.userData.worn = true;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        this.meshes.push(mesh);
        this.outs.push({ mesh, particle, offset, rigid, local });
      }
    }

    // The body: spheres round this body's torso, each riding the spine bone at its height, and the limb capsules.
    const sk = skin.target.skeleton;
    const bone = (name: string) => {
      const i = skin.boneIndex(name);
      return i < 0 ? null : { i, b: sk.bones[i] };
    };
    const restY = (name: string) => {
      const b = bone(name);
      return b ? new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[b.i].clone().invert()).divideScalar(skin.f).y : null;
    };
    const fit = girthOf(body);
    const yHips = restY('Hips');
    const ySpine = restY('Spine');
    const ySpine1 = restY('Spine1');
    const ySpine2 = restY('Spine2');
    const yNeck = restY('Neck');
    if (fit && yHips !== null && ySpine !== null && ySpine1 !== null && ySpine2 !== null && yNeck !== null) {
      const boneAt = (y: number) => bone(y < ySpine ? 'Hips' : y < ySpine1 ? 'Spine' : y < ySpine2 ? 'Spine1' : 'Spine2');
      const lo = yHips - 0.06;
      const hi = yNeck - 0.04;
      for (let k = 0; k <= 8; k++) {
        const y = lo + ((hi - lo) * k) / 8;
        const ring = fit.ringAt('torso', y);
        const b = boneAt(y);
        if (!ring || !b) continue;
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          const hx = Math.max(0.05, ring.h0);
          const hz = Math.max(0.05, ring.h1);
          const nx = Math.sin(a) / hx;
          const nz = Math.cos(a) / hz;
          const nl = Math.hypot(nx, nz);
          const [x, z] = [ring.c0 + hx * Math.sin(a), ring.c1 + hz * Math.cos(a)];
          let clear = BACK_CLEARANCE;
          if (nz < 0)
            for (const q of worn) {
              if (Math.abs(q.y - y) > (hi - lo) / 14 || Math.abs((q.x - x) * nz - (q.z - z) * nx) > 0.05 * nl) continue;
              const out = ((q.x - x) * nx + (q.z - z) * nz) / nl + WORN_GAP;
              if (out > clear && out < WORN_MOST) clear = out;
            }
          const c = new THREE.Vector3(x + (nx / nl) * (clear - BACK_SPHERE), y, z + (nz / nl) * (clear - BACK_SPHERE));
          this.colliders.push({ a: b.b, b: null, r: BACK_SPHERE, local: restToBone(skin, b.i, c), pa: new THREE.Vector3(), pb: new THREE.Vector3() });
        }
      }
    }
    const hem = Math.min(...sources.map((m) => new THREE.Box3().setFromBufferAttribute(m.geometry.getAttribute('position') as THREE.BufferAttribute).min.y));
    const sleeves = body.person && yHips !== null && hem > yHips ? SLEEVES : 0;
    for (const [a, b, r] of LIMBS) {
      const A = bone(a);
      const B = bone(b);
      if (A && B) this.colliders.push({ a: A.b, b: B.b, r: /tArm$/.test(a) ? r + sleeves : r, local: null, pa: new THREE.Vector3(), pb: new THREE.Vector3(), behind: a.includes('Leg') });
    }
  }

  /** The sheets from the forge's grids (CapeGrid): particles, constraints, the pinned top rows, and every layer's map. */
  private fromGrid(grid: CapeGrid, sources: THREE.Mesh[], skin: BodySkin, spineIdx: number, backZ: number): void {
    const rest: THREE.Vector3[] = [];
    const base: number[] = [];
    for (const s of grid.sheets) {
      base.push(rest.length);
      rest.push(...s.rest);
    }
    const n = (this.n = rest.length);
    this.P = new Float32Array(n * 3);
    this.Q = new Float32Array(n * 3);
    this.N = new Float32Array(n * 3);
    this.pinned = new Uint8Array(n);
    const tris: number[] = [];
    const cons: number[] = [];
    grid.sheets.forEach((s, k) => {
      const at = (r: number, c: number) => base[k] + r * s.cols + c;
      const add = (a: number, b: number, stiff: number) => cons.push(a, b, rest[a].distanceTo(rest[b]), stiff);
      // The top row rides the upper spine, as the forge pins its first row.
      for (let c = 0; c < s.cols; c++) this.pinned[at(0, c)] = 1;
      for (let r = 0; r < s.rows; r++)
        for (let c = 0; c < s.cols; c++) {
          // The forge's constraints: stretch along rows and columns, shear across (a little firmer than its 0.6: a heel
          // kicked back at a run went through the hem), bend over two.
          if (c + 1 < s.cols) add(at(r, c), at(r, c + 1), 1);
          if (r + 1 < s.rows) add(at(r, c), at(r + 1, c), 1);
          if (r + 1 < s.rows && c + 1 < s.cols) add(at(r, c), at(r + 1, c + 1), 0.8);
          if (r + 1 < s.rows && c > 0) add(at(r, c), at(r + 1, c - 1), 0.8);
          if (c + 2 < s.cols) add(at(r, c), at(r, c + 2), 0.22);
          if (r + 2 < s.rows) add(at(r, c), at(r + 2, c), 0.3);
          // Wound so a face's normal is across x down, the forge's grid normal (core clothGrid), which the layers' offsets use.
          if (r + 1 < s.rows && c + 1 < s.cols) tris.push(at(r, c), at(r, c + 1), at(r + 1, c), at(r, c + 1), at(r + 1, c + 1), at(r + 1, c));
        }
    });
    this.tris = Uint32Array.from(tris);
    this.cons = Float32Array.from(cons);
    // Where it hangs and is pinned (CapeGrid's placed: over the pauldrons worn under it). Its lengths stay the clean
    // grid's, so the cloth doesn't keep that drape as creases.
    const placed = grid.sheets.flatMap((s) => (s.placed ?? s.rest).map((p) => p.clone()));
    this.restLocal = new Float32Array(n * 3);
    placed.forEach((p, i) => restToBone(skin, spineIdx, p).toArray(this.restLocal, i * 3));
    this.pinLocal = new Float32Array(this.restLocal);
    const normals = this.restNormals(rest);
    const v = new THREE.Vector3();
    for (const src of sources) {
      const sp = src.geometry.getAttribute('position');
      const particle = new Uint32Array(sp.count);
      const offset = new Float32Array(sp.count);
      const local = new Float32Array(sp.count * 3);
      const band = grid.bands.get(src);
      // Not cloth: the collar (the cowl round the neck) and the clasps ride the upper spine; what lies on the sheet
      // (the leaves on a leaf cape) follows the nearest grid point.
      const rigid = band ? new Uint8Array(sp.count) : frontPieces(src.geometry, () => false, backZ);
      for (let i = 0; i < sp.count; i++) {
        if (band) {
          const bc = band.c1 - band.c0 + 1;
          const r = band.r0 + Math.floor(i / bc);
          const c = band.c0 + (i % bc);
          particle[i] = base[band.sheet] + r * grid.sheets[band.sheet].cols + c;
          offset[i] = band.offset;
          continue;
        }
        v.set(sp.getX(i), sp.getY(i), sp.getZ(i));
        if (rigid[i]) {
          restToBone(skin, spineIdx, v).toArray(local, i * 3);
          continue;
        }
        let best = 0;
        let d = Infinity;
        for (let j = 0; j < n; j++) {
          const dd = rest[j].distanceToSquared(v);
          if (dd < d) ((d = dd), (best = j));
        }
        particle[i] = best;
        offset[i] = v.clone().sub(rest[best]).dot(normals[best]);
      }
      // As it hangs before it first moves (the drape over the pauldrons included): the particles' places, each vertex
      // at its offset along its particle's normal.
      const geo = src.geometry.clone();
      const out = geo.getAttribute('position');
      for (let i = 0; i < sp.count; i++) {
        if (rigid[i]) continue;
        const j = particle[i];
        if (band) v.copy(placed[j]).addScaledVector(normals[j], offset[i]);
        else v.set(sp.getX(i), sp.getY(i), sp.getZ(i)).add(placed[j]).sub(rest[j]);
        out.setXYZ(i, v.x, v.y, v.z);
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, src.material);
      mesh.name = `${src.name} (cloth)`;
      mesh.userData.worn = true;
      mesh.userData.grid = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.meshes.push(mesh);
      this.outs.push({ mesh, particle, offset, rigid, local });
    }
  }

  private restNormals(rest: THREE.Vector3[]): THREE.Vector3[] {
    const out = rest.map(() => new THREE.Vector3());
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const f = new THREE.Vector3();
    for (let t = 0; t < this.tris.length; t += 3) {
      const [a, b, c] = [this.tris[t], this.tris[t + 1], this.tris[t + 2]];
      e1.subVectors(rest[b], rest[a]);
      e2.subVectors(rest[c], rest[a]);
      f.crossVectors(e1, e2);
      out[a].add(f);
      out[b].add(f);
      out[c].add(f);
    }
    return out.map((v) => (v.lengthSq() ? v.normalize() : v.set(0, 0, -1)));
  }

  /** Hang it rigidly from the spine, as at rest (on wearing, and after a teleport). */
  private placeRigid(): void {
    this.spineM.copy(this.spine.matrixWorld);
    const v = new THREE.Vector3();
    for (let i = 0; i < this.n; i++) {
      v.fromArray(this.restLocal, i * 3).applyMatrix4(this.spineM);
      v.toArray(this.P, i * 3);
      v.toArray(this.Q, i * 3);
    }
    this.prevPin.fromArray(this.P, 0);
    this.bodyVel = null;
    this.ready = true;
  }

  /**
   * Back on after a moment off. When any worn gear changes, GearRack takes every piece off and puts back the ones that
   * didn't change once the armour's code has answered, and the game may draw a frame or more in between. The cloth is
   * carried with the upper spine from where it last was to where it is now, keeping its shape, so it neither whips
   * across the gap nor snaps back to hanging straight.
   */
  resume(): void {
    if (!this.ready) return;
    this.body.root.updateWorldMatrix(true, true);
    const move = this.spine.matrixWorld.clone().multiply(this.spineM.clone().invert());
    const v = new THREE.Vector3();
    for (let i = 0; i < this.n; i++) {
      v.fromArray(this.P, i * 3).applyMatrix4(move).toArray(this.P, i * 3);
      v.fromArray(this.Q, i * 3).applyMatrix4(move).toArray(this.Q, i * 3);
    }
    this.spineM.copy(this.spine.matrixWorld);
    this.prevPin.fromArray(this.pinLocal, 0).applyMatrix4(this.spineM);
    this.bodyVel = null;
  }

  private normals(): void {
    const { P, N, tris } = this;
    N.fill(0);
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t] * 3;
      const b = tris[t + 1] * 3;
      const c = tris[t + 2] * 3;
      const e1x = P[b] - P[a];
      const e1y = P[b + 1] - P[a + 1];
      const e1z = P[b + 2] - P[a + 2];
      const e2x = P[c] - P[a];
      const e2y = P[c + 1] - P[a + 1];
      const e2z = P[c + 2] - P[a + 2];
      const fx = e1y * e2z - e1z * e2y;
      const fy = e1z * e2x - e1x * e2z;
      const fz = e1x * e2y - e1y * e2x;
      for (const k of [a, b, c]) {
        N[k] += fx;
        N[k + 1] += fy;
        N[k + 2] += fz;
      }
    }
    for (let i = 0; i < N.length; i += 3) {
      const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
      N[i] /= l;
      N[i + 1] /= l;
      N[i + 2] /= l;
    }
  }

  /** One frame (after the animation). */
  step(dt: number): void {
    if (!this.meshes[0]?.parent) return;
    // As long as the frame the body moved over (the game clamps its own frames at 0.1 s): a shorter one would read a
    // slow frame's move as a fast whip.
    dt = Math.min(dt, 0.1);
    if (dt <= 0) return;
    // Fresh from the top: the player has moved this frame, and the scene only updates its matrices when it draws.
    this.body.root.updateWorldMatrix(true, true);
    if (!this.ready) this.placeRigid();
    const { P, Q, N, pinned, n } = this;
    const pinPrev = this.spineM.clone();
    this.spineM.copy(this.spine.matrixWorld);
    // A teleport re-hangs the cloth instead of whipping it across the world.
    const v = new THREE.Vector3();
    const firstPin = v.fromArray(this.pinLocal, 0).applyMatrix4(this.spineM).clone();
    if (firstPin.distanceTo(this.prevPin) > 0.6) {
      this.placeRigid();
      pinPrev.copy(this.spineM);
    }
    if (this.shoulders) {
      this.toWorld.copy(this.spineM).multiply(this.spineBind).scale(new THREE.Vector3(this.f, this.f, this.f));
      this.toRest.copy(this.toWorld).invert();
      // The pauldrons ride the shoulder joints, which move against the spine (a shrug, an arm reaching forward).
      this.arms.forEach((b, i) => (b ? b.getWorldPosition(this.armsNow[i]).applyMatrix4(this.toRest) : this.armsNow[i].copy(this.shoulders!.joint(i))));
    }
    for (const c of this.colliders) {
      if (c.local) c.pa.copy(c.local).applyMatrix4(c.a.matrixWorld);
      else c.a.getWorldPosition(c.pa);
      if (c.b) c.b.getWorldPosition(c.pb);
    }
    const steps = Math.max(1, Math.ceil(dt / STEP));
    const h = dt / steps;
    // How far the upper spine carried the cape this step: the cloth's damping is on its motion relative to that, so
    // running doesn't hold it back as if the air were treacle (the forge's figure walks; ours run at 7 m/s). The air's
    // drag is still on its motion through the air, which is what trails it back.
    const carry = new THREE.Vector3().setFromMatrixPosition(this.spineM).sub(new THREE.Vector3().setFromMatrixPosition(pinPrev)).divideScalar(steps);
    // Hand most of the body's change in speed straight to the cloth (see WORLD_ACCEL): as a change in each free
    // particle's step, which is what velocity is to Verlet.
    const vel = carry.clone().divideScalar(h);
    if (this.bodyVel) {
      const dv = vel.clone().sub(this.bodyVel).multiplyScalar((1 - WORLD_ACCEL) * h);
      for (let i = 0; i < n; i++) {
        if (pinned[i]) continue;
        Q[i * 3] -= dv.x;
        Q[i * 3 + 1] -= dv.y;
        Q[i * 3 + 2] -= dv.z;
      }
    }
    this.bodyVel = vel;
    const pa = new THREE.Vector3();
    const pb = new THREE.Vector3();
    const tmp = new THREE.Vector3();
    this.normals();
    for (let s = 1; s <= steps; s++) {
      this.time += h;
      const tt = this.time;
      // The forge's gusts: a slow wandering breeze and quicker eddies.
      const wx = Math.sin(tt * 0.6) * 0.5 + Math.sin(tt * 1.7 + 1.3) * 0.25;
      const wy = Math.sin(tt * 0.9 + 0.4) * 0.08;
      const wz = Math.sin(tt * 0.45 + 2.1) * 0.45 + Math.sin(tt * 2.3) * 0.2;
      for (let i = 0; i < n; i++) {
        if (pinned[i]) continue;
        const k = i * 3;
        const vx = P[k] - Q[k];
        const vy = P[k + 1] - Q[k + 1];
        const vz = P[k + 2] - Q[k + 2];
        // Air drag along the cloth's normal: the air's speed through the surface.
        const drag = (N[k] * (vx / h - wx) + N[k + 1] * (vy / h - wy) + N[k + 2] * (vz / h - wz)) * 0.8;
        const eddy = Math.sin(tt * 7.3 + i * 0.37) * 0.35;
        Q[k] = P[k];
        Q[k + 1] = P[k + 1];
        Q[k + 2] = P[k + 2];
        const push = (-drag + eddy) * h * h;
        P[k] += carry.x + (vx - carry.x) * 0.988 + N[k] * push;
        P[k + 1] += carry.y + (vy - carry.y) * 0.988 + GRAVITY.y * h * h + N[k + 1] * push;
        P[k + 2] += carry.z + (vz - carry.z) * 0.988 + N[k + 2] * push;
      }
      // The pinned ones ride the spine, moved smoothly across the frame's steps.
      const f = s / steps;
      for (let i = 0; i < n; i++) {
        if (!pinned[i]) continue;
        pa.fromArray(this.pinLocal, i * 3).applyMatrix4(pinPrev);
        pb.fromArray(this.pinLocal, i * 3).applyMatrix4(this.spineM);
        pa.lerp(pb, f).toArray(P, i * 3);
        pa.toArray(Q, i * 3);
      }
      const cons = this.cons;
      for (let it = 0; it < ITERATIONS; it++) {
        for (let c = 0; c < cons.length; c += 4) {
          const a = cons[c] * 3;
          const b = cons[c + 1] * 3;
          const rest = cons[c + 2];
          const stiff = cons[c + 3];
          const dx = P[b] - P[a];
          const dy = P[b + 1] - P[a + 1];
          const dz = P[b + 2] - P[a + 2];
          const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
          const diff = ((l - rest) / l) * stiff;
          const pA = pinned[cons[c]];
          const pB = pinned[cons[c + 1]];
          const fa = pA ? 0 : pB ? 1 : 0.5;
          const fb = pB ? 0 : pA ? 1 : 0.5;
          P[a] += dx * diff * fa;
          P[a + 1] += dy * diff * fa;
          P[a + 2] += dz * diff * fa;
          P[b] -= dx * diff * fb;
          P[b + 1] -= dy * diff * fb;
          P[b + 2] -= dz * diff * fb;
        }
        if (COLLIDE_ON.has(it)) this.collide();
      }
      if (s < steps) this.normals();
    }
    this.prevPin.copy(firstPin);
    this.normals();
    this.write(tmp);
  }

  private readonly fwd = new THREE.Vector3();

  private collide(): void {
    const { P, Q, pinned, n } = this;
    const seg = new THREE.Vector3();
    const fwd = this.fwd.set(0, 0, 1).transformDirection(this.body.root.matrixWorld);
    for (const col of this.colliders) {
      const ax = col.pa.x;
      const ay = col.pa.y;
      const az = col.pa.z;
      if (col.b) seg.subVectors(col.pb, col.pa);
      const sl = col.b ? seg.lengthSq() || 1e-6 : 0;
      const r2 = col.r * col.r;
      for (let i = 0; i < n; i++) {
        if (pinned[i]) continue;
        const k = i * 3;
        let cx = ax;
        let cy = ay;
        let cz = az;
        if (col.b) {
          const t = Math.max(0, Math.min(1, ((P[k] - ax) * seg.x + (P[k + 1] - ay) * seg.y + (P[k + 2] - az) * seg.z) / sl));
          cx += seg.x * t;
          cy += seg.y * t;
          cz += seg.z * t;
        }
        const dx = P[k] - cx;
        const dy = P[k + 1] - cy;
        const dz = P[k + 2] - cz;
        if (col.behind) {
          // Beside the leg's line (within its radius, across the body) and not behind it: back to behind it.
          const ahead = dx * fwd.x + dy * fwd.y + dz * fwd.z;
          const sx = dx - fwd.x * ahead;
          const sy = dy - fwd.y * ahead;
          const sz = dz - fwd.z * ahead;
          if (sx * sx + sy * sy + sz * sz >= r2 || ahead <= -col.r) continue;
          const back = -col.r - ahead;
          P[k] += fwd.x * back;
          P[k + 1] += fwd.y * back;
          P[k + 2] += fwd.z * back;
          Q[k] += (P[k] - Q[k]) * 0.15;
          Q[k + 1] += (P[k + 1] - Q[k + 1]) * 0.15;
          Q[k + 2] += (P[k + 2] - Q[k + 2]) * 0.15;
          continue;
        }
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= r2) continue;
        const d = Math.sqrt(d2) || 1e-6;
        const push = (col.r - d) / d;
        P[k] += dx * push;
        P[k + 1] += dy * push;
        P[k + 2] += dz * push;
        // Friction: a little of the velocity bled off on contact.
        Q[k] += (P[k] - Q[k]) * 0.15;
        Q[k + 1] += (P[k + 1] - Q[k + 1]) * 0.15;
        Q[k + 2] += (P[k + 2] - Q[k + 2]) * 0.15;
      }
    }
    // The pauldrons: out of their reach from the shoulder joints (where they are now), in the upper spine's rest frame
    // (ShoulderReach). The cape's top is laid over them when it's worn; the cloth below it slid back under them at the
    // cape's edges.
    const sh = this.shoulders;
    if (!sh) return;
    const v = this.tmpP;
    for (let i = 0; i < n; i++) {
      if (pinned[i]) continue;
      const k = i * 3;
      v.set(P[k], P[k + 1], P[k + 2]).applyMatrix4(this.toRest);
      const side = v.x >= 0 ? 0 : 1;
      const j = this.armsNow[side];
      const need = sh.need(v, side, this.tmpQ, j);
      if (need <= 0) continue;
      const l = v.distanceTo(j) || 1;
      v.addScaledVector(this.tmpQ.subVectors(v, j), need / l).applyMatrix4(this.toWorld);
      P[k] = v.x;
      P[k + 1] = v.y;
      P[k + 2] = v.z;
      Q[k] += (P[k] - Q[k]) * 0.15;
      Q[k + 1] += (P[k + 1] - Q[k + 1]) * 0.15;
      Q[k + 2] += (P[k + 2] - Q[k + 2]) * 0.15;
    }
  }
  private readonly tmpP = new THREE.Vector3();
  private readonly tmpQ = new THREE.Vector3();

  /** Write every layer, in its parent's space (the body's root). */
  private write(tmp: THREE.Vector3): void {
    const parent = this.meshes[0].parent;
    if (!parent) return;
    const inv = parent.matrixWorld.clone().invert();
    // The collar and clasps: from the spine's frame straight to the parent's.
    const onSpine = inv.clone().multiply(this.spineM);
    const { P, N } = this;
    for (const o of this.outs) {
      const attr = o.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < o.particle.length; i++) {
        const k = o.particle[i] * 3;
        if (o.rigid[i]) tmp.fromArray(o.local, i * 3).applyMatrix4(onSpine);
        else tmp.set(P[k] + N[k] * o.offset[i], P[k + 1] + N[k + 1] * o.offset[i], P[k + 2] + N[k + 2] * o.offset[i]).applyMatrix4(inv);
        arr[i * 3] = tmp.x;
        arr[i * 3 + 1] = tmp.y;
        arr[i * 3 + 2] = tmp.z;
      }
      attr.needsUpdate = true;
      o.mesh.geometry.computeVertexNormals();
      o.mesh.geometry.computeBoundingSphere();
    }
  }

  /** Let it fall into the current pose (tests, and after wearing). */
  settle(seconds = 1.2): void {
    for (let i = 0; i < Math.round(seconds * 30); i++) this.step(1 / 30);
  }
}

/**
 * A cape's parts as placed on the body (not yet merged), as the forge hangs them: its cloth sheets' rest grids, each
 * layer's band of its sheet, and every part's mesh in rest-pose metres. Null when it has no cloth sheet (the fan and
 * tabard designs), or a layer's mesh isn't its band of the grid.
 */
export function capeGrid(parts: THREE.Mesh[]): { grid: CapeGrid; meshes: THREE.Mesh[] } | null {
  const sheets: CapeGrid['sheets'] = [];
  const sheetOf = new Map<number, number>();
  const bands: CapeGrid['bands'] = new Map();
  const meshes: THREE.Mesh[] = [];
  for (const m of parts) {
    m.updateMatrix();
    const geo = m.geometry.clone().applyMatrix4(m.matrix);
    const mesh = new THREE.Mesh(geo, m.material);
    mesh.name = m.name;
    meshes.push(mesh);
    const p = m.userData.cloth as Record<string, number> | undefined;
    if (!p) continue;
    const group = p.group ?? 0;
    let k = sheetOf.get(group);
    if (k === undefined) {
      // The whole sheet's grid, from the first layer of it (as the forge does): no band, no offset.
      const g = clothGrid({ ...p, r0: 0, r1: -1, c0: 0, c1: -1, offset: 0 });
      const rest = Array.from({ length: g.cols * g.rows }, (_, i) => new THREE.Vector3().fromArray(g.pos, i * 3).applyMatrix4(m.matrix));
      sheetOf.set(group, (k = sheets.length));
      sheets.push({ cols: g.cols, rows: g.rows, rest });
    }
    const b = clothBand(p);
    if ((b.r1 - b.r0 + 1) * (b.c1 - b.c0 + 1) !== geo.getAttribute('position').count) return null;
    bands.set(mesh, { sheet: k, r0: b.r0, r1: b.r1, c0: b.c0, c1: b.c1, offset: p.offset ?? 0 });
  }
  return sheets.length ? { grid: { sheets, bands }, meshes } : null;
}

const sims = new WeakMap<CharacterBody, Set<ClothCape>>();

/**
 * Hang a cape's meshes (rest-pose metres, as placed on this body) as cloth. Returns the meshes to show (added to the
 * body's root), or null if it can't (no skin, no spine): the caller falls back.
 */
export function clothCape(body: CharacterBody, meshes: THREE.Mesh[], shoulders?: ShoulderReach, grid?: CapeGrid, worn?: THREE.Vector3[]): THREE.Mesh[] | null {
  const skin = BodySkin.of(body);
  if (!skin || !meshes.length) return null;
  const spineIdx = skin.boneIndex('Spine2');
  if (spineIdx < 0) return null;
  const spine = skin.target.skeleton.bones[spineIdx];
  const restSpine = new THREE.Vector3().setFromMatrixPosition(skin.target.skeleton.boneInverses[spineIdx].clone().invert()).divideScalar(skin.f);
  const cloth = new ClothCape(body, spine, skin, spineIdx, meshes, restSpine.z - BACK_OF_SPINE, shoulders, grid, worn);
  for (const m of cloth.meshes) body.root.add(m);
  let set = sims.get(body);
  if (!set) {
    sims.set(body, (set = new Set()));
    const s = set;
    body.afterUpdate.add((dt) => {
      for (const c of [...s]) {
        if (!c.meshes[0].parent) s.delete(c);
        else c.step(dt);
      }
    });
  }
  set.add(cloth);
  // A frame drawn while it's off (above) drops it from the set; put back on, it's stepped again (15 Dec: after a change
  // of gear the cape hung stiff for the rest of the session, as a board on the back).
  const sims2 = set;
  cloth.meshes[0].addEventListener('added', () => {
    sims2.add(cloth);
    cloth.resume();
  });
  for (const m of cloth.meshes) m.userData.cloth = cloth;
  return cloth.meshes;
}
