/**
 * Cloth, let fall (docs/gear-finish.md, "The smiths"). A garment starts as an even net a little looser than the body; the
 * body is stood in an easy stance, arms down, and the net is dropped on it until it lies still. The folds it settles
 * into are then carried back to the arms-out pose every model is stored in, so in the game they're there again as soon
 * as the arms come down, and shift with the body from there.
 */
import * as THREE from 'three';
import type { BodySkin } from '../../ArmourSkin';
import { clamp } from './field';
import type { Net, Solid } from './solid';

/** Each point's bones: `bones.length` shares to a point. */
export interface Weights {
  bones: string[];
  w: Float32Array;
}

const plain = (name: string): string => name.replace(/^mixamorig:?/, '');

/** Where a bone's joint is at rest (metres). */
export function jointOf(skin: BodySkin, bone: string): THREE.Vector3 {
  const i = skin.boneIndex(bone);
  if (i < 0) throw new Error(`no bone ${bone}`);
  return new THREE.Vector3().setFromMatrixPosition(skin.target.skeleton.boneInverses[i].clone().invert()).divideScalar(skin.f);
}

export type Stance = Record<string, [x: number, y: number, z: number]>;
/**
 * A stance: every bone's move from rest, in metres. `turns` says how far each joint turns, in degrees about the body's
 * own axes (x to its left, y up, z forward).
 */
export function stand(skin: BodySkin, turns: Stance): Map<string, THREE.Matrix4> {
  const out = new Map<string, THREE.Matrix4>();
  const bones = skin.target.skeleton.bones;
  const moveOf = (b: THREE.Object3D): THREE.Matrix4 => {
    const name = plain(b.name);
    const known = out.get(name);
    if (known) return known;
    const parent = b.parent && (b.parent as THREE.Bone).isBone ? moveOf(b.parent).clone() : new THREE.Matrix4();
    const t = turns[name];
    if (t && skin.boneIndex(name) >= 0) {
      const at = jointOf(skin, name);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...t.map((d) => (d * Math.PI) / 180) as [number, number, number], 'ZXY'));
      parent.multiply(new THREE.Matrix4().makeTranslation(at)).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(at.negate()));
    }
    out.set(name, parent);
    return parent;
  };
  for (const b of bones) moveOf(b);
  return out;
}

/** Each point's own move in a stance: its bones' moves, blended as the game blends them. */
export function blend(weights: Weights, moves: Map<string, THREE.Matrix4>, n: number): Float32Array {
  const m = weights.bones.map((b) => (moves.get(b) ?? new THREE.Matrix4()).elements);
  const out = new Float32Array(n * 12);
  const k = weights.bones.length;
  for (let i = 0; i < n; i++)
    for (let b = 0; b < k; b++) {
      const w = weights.w[i * k + b];
      if (w <= 0) continue;
      const e = m[b];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[i * 12 + r * 4 + c] += w * e[c * 4 + r];
    }
  return out;
}
/** Points moved by their own moves (blend), or taken back again. */
export function moved(at: Float32Array, m: Float32Array, back = false): Float32Array {
  const out = new Float32Array(at.length);
  const M = new THREE.Matrix4();
  const p = new THREE.Vector3();
  for (let i = 0; i < at.length / 3; i++) {
    const o = i * 12;
    M.set(m[o], m[o + 1], m[o + 2], m[o + 3], m[o + 4], m[o + 5], m[o + 6], m[o + 7], m[o + 8], m[o + 9], m[o + 10], m[o + 11], 0, 0, 0, 1);
    if (back) M.invert();
    p.set(at[i * 3], at[i * 3 + 1], at[i * 3 + 2]).applyMatrix4(M);
    out.set([p.x, p.y, p.z], i * 3);
  }
  return out;
}
/** The way each point faces, moved or taken back. */
export function turned(nor: Float32Array, m: Float32Array, back = false): Float32Array {
  const out = new Float32Array(nor.length);
  const M = new THREE.Matrix3();
  const p = new THREE.Vector3();
  for (let i = 0; i < nor.length / 3; i++) {
    const o = i * 12;
    M.set(m[o], m[o + 1], m[o + 2], m[o + 4], m[o + 5], m[o + 6], m[o + 8], m[o + 9], m[o + 10]);
    if (back) M.invert();
    p.set(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]).applyMatrix3(M).normalize();
    out.set([p.x, p.y, p.z], i * 3);
  }
  return out;
}

/** Which points each point is joined to, as [starts, ids]. */
export function joined(net: Net): [Uint32Array, Uint32Array] {
  const n = net.at.length / 3;
  const sets: Array<Set<number>> = Array.from({ length: n }, () => new Set());
  const { quads } = net;
  for (let q = 0; q < quads.length; q += 4)
    for (let k = 0; k < 4; k++) {
      const a = quads[q + k];
      const b = quads[q + ((k + 1) & 3)];
      if (a !== b) (sets[a].add(b), sets[b].add(a));
    }
  const start = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) start[i + 1] = start[i] + sets[i].size;
  const ids = new Uint32Array(start[n]);
  sets.forEach((s, i) => [...s].forEach((v, k) => (ids[start[i] + k] = v)));
  return [start, ids];
}

/** The bones of the body under each point, evened out over the net so cloth bends in curves, never in steps. */
export function weighNet(skin: BodySkin, net: Net, bones: string[], rounds: number): Weights {
  const n = net.at.length / 3;
  const k = bones.length;
  const names = skin.target.skeleton.bones.map((b) => plain(b.name));
  const slot = names.map((b) => bones.indexOf(b));
  const allow = skin.mask(bones);
  let w = new Float32Array(n * k);
  for (let i = 0; i < n; i++) {
    const s = skin.sample(net.at[i * 3], net.at[i * 3 + 1], net.at[i * 3 + 2], allow, 0);
    for (let j = 0; j < 4; j++) if (s.w[j] > 0 && slot[s.i[j]] >= 0) w[i * k + slot[s.i[j]]] += s.w[j];
  }
  const [start, ids] = joined(net);
  for (let r = 0; r < rounds; r++) {
    const next = new Float32Array(n * k);
    for (let i = 0; i < n; i++) {
      const c = start[i + 1] - start[i];
      for (let b = 0; b < k; b++) {
        let sum = 0;
        for (let e = start[i]; e < start[i + 1]; e++) sum += w[ids[e] * k + b];
        next[i * k + b] = 0.4 * w[i * k + b] + (c ? (0.6 * sum) / c : 0.6 * w[i * k + b]);
      }
    }
    w = next;
  }
  return strongest({ bones, w });
}

/** Only each point's four strongest bones: all a model can hold. */
export function strongest(weights: Weights): Weights {
  const k = weights.bones.length;
  const { w } = weights;
  for (let i = 0; i < w.length / k; i++) {
    const row = [...w.subarray(i * k, i * k + k)];
    const least = k > 4 ? [...row].sort((a, b) => b - a)[3] : 0;
    let sum = 0;
    for (let b = 0; b < k; b++) {
      if (row[b] < least || row[b] < 0.004) w[i * k + b] = 0;
      sum += w[i * k + b];
    }
    if (sum > 0) for (let b = 0; b < k; b++) w[i * k + b] /= sum;
  }
  return weights;
}

/** The way out at every point of a net. */
export function facing(at: Float32Array, quads: Uint32Array): Float32Array {
  const out = new Float32Array(at.length);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  for (let q = 0; q < quads.length; q += 4) {
    const [i, j, k, l] = [quads[q] * 3, quads[q + 1] * 3, quads[q + 2] * 3, quads[q + 3] * 3];
    a.set(at[k] - at[i], at[k + 1] - at[i + 1], at[k + 2] - at[i + 2]);
    b.set(at[l] - at[j], at[l + 1] - at[j + 1], at[l + 2] - at[j + 2]);
    a.cross(b);
    for (const v of [i, j, k, l]) {
      out[v] += a.x;
      out[v + 1] += a.y;
      out[v + 2] += a.z;
    }
  }
  for (let i = 0; i < out.length; i += 3) {
    const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1;
    out[i] /= l;
    out[i + 1] /= l;
    out[i + 2] /= l;
  }
  return out;
}

/** Evened out without shrinking (Taubin): `by` 0..1 a round. Points for which `hold` is true stay. */
export function smooth(net: Net, rounds: number, by = 0.5, hold?: (i: number) => boolean): void {
  const [start, ids] = joined(net);
  const { at } = net;
  const n = at.length / 3;
  const step = (f: number): void => {
    const was = Float32Array.from(at);
    for (let i = 0; i < n; i++) {
      const c = start[i + 1] - start[i];
      if (!c || hold?.(i)) continue;
      for (let k = 0; k < 3; k++) {
        let s = 0;
        for (let e = start[i]; e < start[i + 1]; e++) s += was[ids[e] * 3 + k];
        at[i * 3 + k] = was[i * 3 + k] + (s / c - was[i * 3 + k]) * f;
      }
    }
  };
  for (let r = 0; r < rounds; r++) {
    step(by);
    step(-by * 1.03);
  }
}

export interface Drape {
  /** The garment as cut: what its threads measure. */
  net: Net;
  /** Where it starts, in the stance. */
  from: Float32Array;
  /** How much longer a thread is than it was cut (1: just so), by which way it runs, at a point as cut. */
  slack: (dx: number, dy: number, dz: number, x: number, y: number, z: number) => number;
  /** Points held where they start (sewn to something, tucked in). */
  held: (i: number) => boolean;
  /** What it lies on, in the stance, and how far off it it's kept. */
  on: Solid;
  gap: number;
  /** How hard it is to bend: 0 linen, 1 thick leather. */
  stiff: number;
  /** Seconds it's given to settle. */
  time?: number;
  /** How much it clings where it touches, 0..1. */
  cling?: number;
}

/** Let it fall and settle (position-based dynamics in small steps). Returns where its points come to rest. */
export function drape(d: Drape): Float32Array {
  const { net, on, gap } = d;
  const { at, quads } = net;
  const n = at.length / 3;
  const x = Float64Array.from(d.from);
  const was = Float64Array.from(d.from);
  const v = new Float64Array(n * 3);
  const free = new Uint8Array(n);
  for (let i = 0; i < n; i++) free[i] = d.held(i) ? 0 : 1;
  // Its threads: along the weave, across its corners (softer), and over each fold line (softer still).
  const links: Array<[number, number, number]> = [];
  const seen = new Set<number>();
  const link = (a: number, b: number, kind: number): void => {
    if (a === b) return;
    const key = Math.min(a, b) * n + Math.max(a, b);
    if (seen.has(key)) return;
    seen.add(key);
    links.push([a, b, kind]);
  };
  const across = new Map<number, [number, number]>();
  for (let q = 0; q < quads.length; q += 4) for (let k = 0; k < 4; k++) link(quads[q + k], quads[q + ((k + 1) & 3)], 0);
  for (let q = 0; q < quads.length; q += 4) {
    link(quads[q], quads[q + 2], 1);
    link(quads[q + 1], quads[q + 3], 1);
    for (let k = 0; k < 4; k++) {
      const a = quads[q + k];
      const b = quads[q + ((k + 1) & 3)];
      const c = quads[q + ((k + 2) & 3)];
      const e = quads[q + ((k + 3) & 3)];
      const other = across.get(b * n + a);
      // The two faces on this edge: join what lies straight across it on either side.
      if (other) (link(e, other[0], 2), link(c, other[1], 2));
      else across.set(a * n + b, [e, c].reverse() as [number, number]);
    }
  }
  // In no order at all, so no pull runs one way through the cloth.
  let seed = 7;
  const rnd = (): number => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let i = links.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [links[i], links[j]] = [links[j], links[i]];
  }
  const m = links.length;
  const A = new Uint32Array(m);
  const B = new Uint32Array(m);
  const long = new Float64Array(m);
  const soft = new Float64Array(m);
  const h = 1 / 60 / 6;
  const softness = [0, 0.00002, 0.004 * (1 - d.stiff) ** 2 + 0.00001];
  links.forEach(([a, b, kind], i) => {
    A[i] = a * 3;
    B[i] = b * 3;
    const dx = at[b * 3] - at[a * 3];
    const dy = at[b * 3 + 1] - at[a * 3 + 1];
    const dz = at[b * 3 + 2] - at[a * 3 + 2];
    const l = Math.hypot(dx, dy, dz) || 1e-6;
    long[i] = l * d.slack(dx / l, dy / l, dz / l, (at[a * 3] + at[b * 3]) / 2, (at[a * 3 + 1] + at[b * 3 + 1]) / 2, (at[a * 3 + 2] + at[b * 3 + 2]) / 2);
    soft[i] = softness[kind] / (h * h) / 1000;
  });
  const steps = Math.round((d.time ?? 1.6) / h);
  const cling = d.cling ?? 0.35;
  const e = on.cell * 0.75;
  for (let s = 0; s < steps; s++) {
    const calm = s > steps * 0.7 ? 0.95 : 0.992;
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      for (let k = 0; k < 3; k++) was[o + k] = x[o + k];
      if (!free[i]) continue;
      v[o + 1] -= 9.8 * h;
      for (let k = 0; k < 3; k++) x[o + k] += v[o + k] * h;
    }
    for (let i = 0; i < m; i++) {
      const a = A[i];
      const b = B[i];
      const wa = free[a / 3];
      const wb = free[b / 3];
      const w = wa + wb;
      if (!w) continue;
      const dx = x[b] - x[a];
      const dy = x[b + 1] - x[a + 1];
      const dz = x[b + 2] - x[a + 2];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
      const g = (l - long[i]) / (w + soft[i]) / l;
      x[a] += dx * g * wa;
      x[a + 1] += dy * g * wa;
      x[a + 2] += dz * g * wa;
      x[b] -= dx * g * wb;
      x[b + 1] -= dy * g * wb;
      x[b + 2] -= dz * g * wb;
    }
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      if (free[i]) {
        const f = on.at(x[o], x[o + 1], x[o + 2]) - gap;
        if (f < 0) {
          let gx = on.at(x[o] + e, x[o + 1], x[o + 2]) - on.at(x[o] - e, x[o + 1], x[o + 2]);
          let gy = on.at(x[o], x[o + 1] + e, x[o + 2]) - on.at(x[o], x[o + 1] - e, x[o + 2]);
          let gz = on.at(x[o], x[o + 1], x[o + 2] + e) - on.at(x[o], x[o + 1], x[o + 2] - e);
          const l = Math.hypot(gx, gy, gz) || 1;
          gx /= l;
          gy /= l;
          gz /= l;
          x[o] -= gx * f;
          x[o + 1] -= gy * f;
          x[o + 2] -= gz * f;
          // It drags on what it lies on.
          for (let k = 0; k < 3; k++) {
            const slid = x[o + k] - was[o + k];
            x[o + k] -= slid * cling;
          }
        }
      }
      for (let k = 0; k < 3; k++) v[o + k] = clamp((x[o + k] - was[o + k]) / h, -4, 4) * calm;
    }
  }
  return Float32Array.from(x);
}
