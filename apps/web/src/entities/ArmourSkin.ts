/**
 * Skin-weight transfer for worn armour (docs/armour-lab.md): an armour piece placed on a character in T-pose takes
 * the bone weights of the body under it, so it bends with the body (like the skin does) instead of riding one bone
 * rigidly.
 *
 * - The body: every vertex of the character's skinned meshes, taken to the rest (bind) pose in metres, with its
 *   up to 4 bones (by name) and weights. A grid makes the nearest ones quick to find.
 * - An armour vertex blends the weights of the few nearest body vertices (closer ones count more), keeps the 4
 *   strongest bones and normalises them. Blending a few neighbours rather than copying one keeps the weights smooth,
 *   so plates don't crease where the body's weights change.
 * - The piece becomes a SkinnedMesh bound to the character's own skeleton with the body's bind matrix, so the same
 *   animation that moves the body moves it.
 */
import * as THREE from 'three';
import { weld } from './finish/Billet';
import type { CharacterBody } from './models/Characters';

/** Grid cell size (m) for the nearest-vertex search. */
const CELL = 0.03;
/** How many nearby body vertices an armour vertex blends. */
const NEIGHBOURS = 6;
/** How far (m) to look for body vertices before giving up (the piece then rides the nearest bone of the search). */
const MAX_REACH = 0.45;

export class BodySkin {
  /** The skinned mesh armour is bound to (its skeleton and bind matrix). */
  readonly target: THREE.SkinnedMesh;
  /** Bind-space units per metre. */
  readonly f: number;
  private pts: Float32Array;
  private bones: Uint16Array;
  private weights: Float32Array;
  private grid = new Map<number, number[]>();

  private constructor(target: THREE.SkinnedMesh, f: number, pts: number[], bones: number[], weights: number[]) {
    this.target = target;
    this.f = f;
    this.pts = Float32Array.from(pts);
    this.bones = Uint16Array.from(bones);
    this.weights = Float32Array.from(weights);
    for (let i = 0; i < this.pts.length / 3; i++) {
      const k = BodySkin.cell(Math.floor(this.pts[i * 3] / CELL), Math.floor(this.pts[i * 3 + 1] / CELL), Math.floor(this.pts[i * 3 + 2] / CELL));
      let c = this.grid.get(k);
      if (!c) this.grid.set(k, (c = []));
      c.push(i);
    }
  }

  get count(): number {
    return this.pts.length / 3;
  }

  /** A cell of the grid as one number (a body is a few dozen cells each way). */
  private static cell(cx: number, cy: number, cz: number): number {
    return ((cx + 512) * 1024 + cy + 512) * 1024 + cz + 512;
  }

  /** Read a character's skin (cached per body). Null if it has no skinned mesh. */
  static of(body: CharacterBody): BodySkin | null {
    const cached = skins.get(body);
    if (cached !== undefined) return cached;
    let target: THREE.SkinnedMesh | null = null;
    const meshes: THREE.SkinnedMesh[] = [];
    body.root.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      meshes.push(m);
      target ??= m;
    });
    const t = target as THREE.SkinnedMesh | null;
    if (!t) {
      skins.set(body, null);
      return null;
    }
    const names = t.skeleton.bones.map((b) => b.name.replace(/^mixamorig:?/, ''));
    const byName = new Map(names.map((n, i) => [n, i]));
    // Bind units per metre: a bone's rest transform is scaled by bind units per model unit (see Gear.attachAtRest).
    const hips = t.skeleton.boneInverses[Math.max(0, names.indexOf('Hips'))].clone().invert();
    const f = new THREE.Vector3().setFromMatrixColumn(hips, 0).length() / body.unit;
    const pts: number[] = [];
    const bones: number[] = [];
    const weights: number[] = [];
    const v = new THREE.Vector3();
    for (const m of meshes) {
      const P = m.geometry.getAttribute('position');
      const I = m.geometry.getAttribute('skinIndex');
      const W = m.geometry.getAttribute('skinWeight');
      const place = restPlacer(t, m, f);
      if (!P || !I || !W || !place) continue;
      // This mesh's bones, as indices into the target skeleton (by name).
      const map = m.skeleton.bones.map((b) => byName.get(b.name.replace(/^mixamorig:?/, '')) ?? -1);
      for (let i = 0; i < P.count; i++) {
        place(i, v);
        const bi: number[] = [];
        const bw: number[] = [];
        for (let k = 0; k < 4; k++) {
          const w = W.getComponent(i, k);
          const b = map[I.getComponent(i, k)];
          if (w > 0 && b >= 0) {
            bi.push(b);
            bw.push(w);
          }
        }
        if (!bi.length) continue;
        while (bi.length < 4) {
          bi.push(0);
          bw.push(0);
        }
        pts.push(v.x, v.y, v.z);
        bones.push(...bi);
        weights.push(...bw);
      }
    }
    const skin = pts.length ? new BodySkin(t, f, pts, bones, weights) : null;
    skins.set(body, skin);
    return skin;
  }

  /** Every body point (metres, rest pose) with the bone that has the most weight on it. */
  forEachPoint(fn: (x: number, y: number, z: number, bone: number) => void): void {
    for (let j = 0; j < this.count; j++) {
      let best = 0;
      for (let n = 1; n < 4; n++) if (this.weights[j * 4 + n] > this.weights[j * 4 + best]) best = n;
      fn(this.pts[j * 3], this.pts[j * 3 + 1], this.pts[j * 3 + 2], this.bones[j * 4 + best]);
    }
  }

  /** The target skeleton's bone index by name (without the mixamorig prefix), or -1. */
  boneIndex(name: string): number {
    return this.target.skeleton.bones.findIndex((b) => b.name.replace(/^mixamorig:?/, '') === name);
  }

  /**
   * The bones near one in the hierarchy, by name: `up` steps of parents, `down` levels of children (Infinity:
   * everything below, such as all the fingers under a hand).
   */
  neighbourhood(name: string, up: number, down: number): string[] {
    const bones = this.target.skeleton.bones;
    const start = bones[this.boneIndex(name)];
    if (!start) return [];
    const out = new Set<THREE.Bone>([start]);
    let b: THREE.Object3D | null = start;
    for (let i = 0; i < up && b?.parent && (b.parent as THREE.Bone).isBone; i++) out.add((b = b.parent) as THREE.Bone);
    const walk = (o: THREE.Object3D, depth: number): void => {
      if (depth >= down) return;
      for (const c of o.children) if ((c as THREE.Bone).isBone) (out.add(c as THREE.Bone), walk(c, depth + 1));
    };
    walk(start, 0);
    return [...out].map((x) => x.name.replace(/^mixamorig:?/, ''));
  }

  /** A mask of allowed bones (by target index) from names; null if none of them exist. */
  mask(names: string[]): Uint8Array | null {
    const m = new Uint8Array(this.target.skeleton.bones.length);
    let any = false;
    for (const n of names) {
      const i = this.boneIndex(n);
      if (i >= 0) (m[i] = 1), (any = true);
    }
    return any ? m : null;
  }

  /**
   * Bone weights for a point (metres, rest pose): up to 4 bones of the target skeleton, normalised. With `allow`,
   * only those bones count (a piece's own bone and its neighbours); if none of the nearby skin uses them, the
   * point rides `fallback` alone.
   */
  sample(x: number, y: number, z: number, allow: Uint8Array | null = null, fallback = 0): { i: [number, number, number, number]; w: [number, number, number, number] } {
    // The nearest skin that uses the allowed bones (any skin, without a limit), nearest first; of two as near, the one
    // found first. Kept as it's found: round a hand there are thousands to choose six from, for each of a glove's points.
    const near: Array<{ d: number; j: number }> = [];
    const cx = Math.floor(x / CELL);
    const cy = Math.floor(y / CELL);
    const cz = Math.floor(z / CELL);
    // Grow the search a ring of cells at a time until there are enough neighbours, and one ring more so a
    // closer vertex just across a cell edge isn't missed.
    let extra = -1;
    for (let r = 0; r * CELL <= MAX_REACH; r++) {
      for (let dx = -r; dx <= r; dx++)
        for (let dy = -r; dy <= r; dy++)
          // The ring's faces: every cell of its two end slices, and only the first and last of a row between them.
          for (let dz = -r; dz <= r; dz += Math.abs(dx) === r || Math.abs(dy) === r || r === 0 ? 1 : 2 * r) {
            const c = this.grid.get(BodySkin.cell(cx + dx, cy + dy, cz + dz));
            if (!c) continue;
            for (const j of c) {
              const ex = this.pts[j * 3] - x;
              const ey = this.pts[j * 3 + 1] - y;
              const ez = this.pts[j * 3 + 2] - z;
              const d = ex * ex + ey * ey + ez * ez;
              const full = near.length === NEIGHBOURS;
              if (full && d >= near[NEIGHBOURS - 1].d) continue;
              if (allow && !usesAllowed(j, this.bones, this.weights, allow)) continue;
              if (full) near.pop();
              let n = near.length;
              while (n > 0 && near[n - 1].d > d) n--;
              near.splice(n, 0, { d, j });
            }
          }
      if (extra < 0 && near.length === NEIGHBOURS) extra = r + 1;
      if (extra >= 0 && r >= extra) break;
    }
    const acc = new Map<number, number>();
    for (const { d, j } of near) {
      const k = 1 / (Math.sqrt(d) + 0.004) ** 2;
      for (let n = 0; n < 4; n++) {
        const w = this.weights[j * 4 + n];
        const b = this.bones[j * 4 + n];
        if (w > 0 && (!allow || allow[b])) acc.set(b, (acc.get(b) ?? 0) + w * k);
      }
    }
    const top = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = top.reduce((s, [, w]) => s + w, 0) || 1;
    const i: [number, number, number, number] = [0, 0, 0, 0];
    const w: [number, number, number, number] = [0, 0, 0, 0];
    top.forEach(([b, wt], n) => {
      i[n] = b;
      w[n] = wt / sum;
    });
    if (!top.length) {
      // Nothing near uses the allowed bones: ride the piece's own bone (or the Hips) rather than vanish.
      i[0] = fallback;
      w[0] = 1;
    }
    return { i, w };
  }
}

function usesAllowed(j: number, bones: Uint16Array, weights: Float32Array, allow: Uint8Array): boolean {
  for (let n = 0; n < 4; n++) if (weights[j * 4 + n] > 0 && allow[bones[j * 4 + n]]) return true;
  return false;
}

const skins = new WeakMap<CharacterBody, BodySkin | null>();

/**
 * Where a skinned mesh's vertices are when the character stands in its rest pose, in metres in the primary skin's
 * rest space (the space armour is placed and measured in). A character may be made of several meshes bound in
 * different poses: the base bodies' joint pieces were bound with the arms a little lower than the surface, so reading
 * them through the bind matrix alone put them up to 11 cm off at the hands. Each vertex is taken from its own bind
 * pose to the primary skin's, bone by bone, by its weights (as the renderer does), the way Gear.skullOf measures heads.
 * Returns null if the mesh has no skin weights.
 */
export function restPlacer(target: THREE.SkinnedMesh, mesh: THREE.SkinnedMesh, f: number): ((i: number, out: THREE.Vector3) => THREE.Vector3) | null {
  const I = mesh.geometry.getAttribute('skinIndex');
  const W = mesh.geometry.getAttribute('skinWeight');
  if (!I || !W) return null;
  const byName = new Map(target.skeleton.bones.map((b, i) => [b.name.replace(/^mixamorig:?/, ''), i]));
  // Per bone of this mesh: its bind space -> the bone's frame -> the same bone at the primary skin's rest, in metres.
  const toMetres = new THREE.Matrix4().makeScale(1 / f, 1 / f, 1 / f);
  const mats = mesh.skeleton.bones.map((b, i) => {
    const j = byName.get(b.name.replace(/^mixamorig:?/, ''));
    const m = new THREE.Matrix4();
    if (j === undefined) return m.copy(toMetres).multiply(mesh.bindMatrix);
    return m.copy(toMetres).multiply(target.skeleton.boneInverses[j].clone().invert()).multiply(mesh.skeleton.boneInverses[i]).multiply(mesh.bindMatrix);
  });
  const P = mesh.geometry.getAttribute('position');
  const v = new THREE.Vector3();
  const t = new THREE.Vector3();
  return (i, out) => {
    out.set(0, 0, 0);
    v.fromBufferAttribute(P, i);
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      const w = W.getComponent(i, k);
      if (w <= 0) continue;
      out.addScaledVector(t.copy(v).applyMatrix4(mats[I.getComponent(i, k)]), w);
      sum += w;
    }
    return sum > 0 ? out.divideScalar(sum) : out.copy(v).applyMatrix4(mesh.bindMatrix).divideScalar(f);
  };
}

/**
 * Turn a mesh whose geometry is in the character's rest-pose metres (model space, T-pose) into a SkinnedMesh on the
 * character's skeleton, with weights from the body under it. Adds it next to the body's skin and returns it.
 */
export function skinToBody(body: CharacterBody, mesh: THREE.Mesh, limit: { bones: string[]; fallback: string } | null = null): THREE.SkinnedMesh | null {
  const g = weighToBody(body, mesh.geometry, limit);
  return g && bindToBody(body, g, mesh.material, mesh.name);
}

/** What a point hangs from: bones by name, and how much of each. */
export type Hang = (at: THREE.Vector3) => Array<[bone: string, share: number]>;

/**
 * A copy of a geometry (the character's rest pose, metres) with bone weights, in the space of the body's own skin: the
 * weights of the body under it, or (`Hang`) what each point is said to hang from.
 */
export function weighToBody(body: CharacterBody, geometry: THREE.BufferGeometry, by: { bones: string[]; fallback: string } | Hang | null = null): THREE.BufferGeometry | null {
  const skin = BodySkin.of(body);
  if (!skin) return null;
  const hang = typeof by === 'function' ? by : null;
  const limit = typeof by === 'function' ? null : by;
  const allow = limit ? skin.mask(limit.bones) : null;
  const fallback = limit ? Math.max(0, skin.boneIndex(limit.fallback)) : 0;
  const index = new Map<string, number>();
  const boneOf = (name: string): number => {
    let i = index.get(name);
    if (i === undefined) index.set(name, (i = Math.max(0, skin.boneIndex(name))));
    return i;
  };
  const t = skin.target;
  const g = geometry.clone();
  const P = g.getAttribute('position');
  const idx = new Uint16Array(P.count * 4);
  const wts = new Float32Array(P.count * 4);
  const v = new THREE.Vector3();
  // Points in the same place (either side of a crease or a seam) are looked up once, and stay together.
  const same = weld(P.array, P.count, 1e-5);
  for (let n = 0; n < P.count; n++) {
    if (same[n] !== n) {
      idx.copyWithin(n * 4, same[n] * 4, same[n] * 4 + 4);
      wts.copyWithin(n * 4, same[n] * 4, same[n] * 4 + 4);
      continue;
    }
    v.fromBufferAttribute(P, n);
    if (hang) {
      const on = hang(v).filter(([, w]) => w > 1e-3).slice(0, 4);
      const sum = on.reduce((a, [, w]) => a + w, 0) || 1;
      on.forEach(([b, w], k) => {
        idx[n * 4 + k] = boneOf(b);
        wts[n * 4 + k] = w / sum;
      });
      continue;
    }
    const s = skin.sample(v.x, v.y, v.z, allow, fallback);
    idx.set(s.i, n * 4);
    wts.set(s.w, n * 4);
  }
  g.setAttribute('skinIndex', new THREE.Float32BufferAttribute(idx, 4)); // floats: see models/skins.ts
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wts, 4));
  // Metres -> bind space -> the body skin's geometry space (so its bind matrix applies as it does to the body).
  g.applyMatrix4(new THREE.Matrix4().copy(t.bindMatrix).invert().multiply(new THREE.Matrix4().makeScale(skin.f, skin.f, skin.f)));
  return g;
}

/** Hang a weighted geometry (weighToBody) on a character's skeleton, next to its own skin. */
export function bindToBody(body: CharacterBody, g: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], name: string): THREE.SkinnedMesh | null {
  const t = BodySkin.of(body)?.target;
  if (!t) return null;
  const out = new THREE.SkinnedMesh(g, material);
  out.name = `${name} (skinned)`;
  out.userData.worn = true; // armour, not the body (BodyTuck leaves it alone)
  out.castShadow = true;
  out.receiveShadow = true;
  out.frustumCulled = false; // bounds don't follow the animation
  // Same place in the hierarchy as the body's skin, so the bind matrix means the same thing.
  t.parent?.add(out);
  out.position.copy(t.position);
  out.quaternion.copy(t.quaternion);
  out.scale.copy(t.scale);
  out.bind(t.skeleton, t.bindMatrix);
  return out;
}
