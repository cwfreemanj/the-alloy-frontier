/**
 * Sheet metal (docs/gear-finish.md): a plate laid over a curved surface (a chest, a shin, the back of a hand), as thick as
 * asked, its edges rolled over as an armourer does, with ridges raised along it. Armour is almost all made of these.
 */
import * as THREE from 'three';
import type { Billet } from './Billet';
import { clamp, lerp } from './shapes';

type V3 = THREE.Vector3;
/** A surface to lay plate on: a point for each (u, v), both 0..1. */
export type Skin = (u: number, v: number) => V3;

/** A line raised (or, below 0, sunk) along the sheet at `u`: `w` to each side of it (in u), `h(v)` metres high. */
export interface Crease {
  u: number;
  w: number;
  h: (v: number) => number;
  /** 1 a sharp ridge, 2 or more a soft one. */
  soft?: number;
}

export interface Sheet {
  thick: number;
  /** How big the rolled edge is on each side, as a radius in metres: [u = 0, u = 1, v = 0, v = 1]. 0: only eased. */
  bead?: [number, number, number, number];
  cols: number;
  rows: number;
  creases?: Crease[];
  lift?: (u: number, v: number) => number;
  wear?: (u: number, v: number) => number;
  /** It closes on itself across u (a cuff, a greave). */
  wrap?: boolean;
  /** Somewhere on its inner side, so it knows which way it faces. */
  inner: V3;
  /** Its ridges are sharp: creased wherever it bends more than its maker's limit. */
  sharp?: boolean;
  /** Its inside: only a turned-in lip (default), all of it, or none. */
  back?: 'lip' | 'full' | 'none';
  /** Points at these places across u and up v, besides the even ones. */
  us?: number[];
  vs?: number[];
}

interface Slot {
  /** How far from the low or high edge (metres), or neither. */
  lo: number;
  hi: number;
  /** Between the two edge bands: 0..1. */
  t: number;
  /** A fixed place instead. */
  at: number;
}

const EASE = 0.0008;
/** Where a rolled edge stops and the plate goes on, in its own radius. */
const FOOT = 2.2;
const bandOf = (r: number): number[] => (r <= 0 ? [0, EASE] : r < 0.0036 ? [0, r * 0.5, r * 1.25, r * FOOT] : [0, r * 0.22, r * 0.75, r * 1.35, r * 1.82, r * FOOT, r * 3.4]);
/** Is a strip between two slots part of the rolled edge? */
const rolled = (a: Slot, b: Slot, lo: number, hi: number): boolean =>
  (lo > 0 && a.lo >= 0 && b.lo >= 0 && Math.max(a.lo, b.lo) < lo * (FOOT + 0.01)) || (hi > 0 && a.hi >= 0 && b.hi >= 0 && Math.max(a.hi, b.hi) < hi * (FOOT + 0.01));
/** The rolled edge's height, `d` in from the edge. */
const roll = (d: number, r: number): number => (r <= 0 || d < 0 || d >= r * 2 ? 0 : Math.sqrt(Math.max(0, r * r - (d - r) ** 2)));

function slotsOf(n: number, lo: number, hi: number, wrap: boolean, at: number[]): Slot[] {
  const out: Slot[] = [];
  if (wrap) {
    const all = Array.from({ length: n + 1 }, (_, i) => i / n);
    for (const a of at) if (!all.some((x) => Math.abs(x - a) < 0.12 / n)) all.push(a);
    // An even place right beside an asked-for one only makes a sliver.
    return all
      .filter((x) => at.includes(x) || x === 0 || x === 1 || !at.some((a) => Math.abs(a - x) < 0.25 / n))
      .sort((x, y) => x - y)
      .map((x) => ({ lo: -1, hi: -1, t: 0, at: x }));
  }
  for (const d of bandOf(lo)) out.push({ lo: d, hi: -1, t: 0, at: -1 });
  const inner: Slot[] = [];
  for (let i = 1; i < n; i++) if (!at.some((a) => Math.abs(a - i / n) < 0.3 / n)) inner.push({ lo: -1, hi: -1, t: i / n, at: -1 });
  for (const a of at) inner.push({ lo: -1, hi: -1, t: a, at: a });
  inner.sort((x, y) => x.t - y.t);
  out.push(...inner);
  for (const d of bandOf(hi).reverse()) out.push({ lo: -1, hi: d, t: 0, at: -1 });
  return out;
}

const A = new THREE.Vector3();
const B = new THREE.Vector3();
const C = new THREE.Vector3();

/** How much parameter one metre straight in from an edge is, there. */
function perMetre(S: Skin, u: number, v: number, acrossU: boolean): number {
  const e = 0.004;
  const u0 = clamp(u - e, 0, 1);
  const u1 = clamp(u + e, 0, 1);
  const v0 = clamp(v - e, 0, 1);
  const v1 = clamp(v + e, 0, 1);
  A.copy(S(u1, v)).sub(S(u0, v)).divideScalar(u1 - u0);
  B.copy(S(u, v1)).sub(S(u, v0)).divideScalar(v1 - v0);
  const [into, along] = acrossU ? [A, B] : [B, A];
  const l = along.length() || 1;
  C.copy(into).addScaledVector(along, -into.dot(along) / (l * l));
  return 1 / Math.max(C.length(), 1e-3);
}

/** Lay a sheet over a surface. */
export function sheet(b: Billet, S: Skin, o: Sheet): void {
  const [bl, br, bb, bt] = o.bead ?? [0, 0, 0, 0];
  const wrap = Boolean(o.wrap);
  const creases = o.creases ?? [];
  const us = [...(o.us ?? [])];
  for (const c of creases) for (const k of c.w > 0.02 ? [-1, -0.5, 0, 0.5, 1] : [-1, 0, 1]) us.push(wrap ? (((c.u + k * c.w) % 1) + 1) % 1 : c.u + k * c.w);
  const U = slotsOf(o.cols, bl, br, wrap, us.filter((x) => x > 0 && x < 1).sort((x, y) => x - y));
  const V = slotsOf(o.rows, bb, bt, false, [...(o.vs ?? [])].sort((x, y) => x - y));
  const nu = U.length;
  const nv = V.length;
  const wide = [bandOf(bl).at(-1)!, bandOf(br).at(-1)!];
  const high = [bandOf(bb).at(-1)!, bandOf(bt).at(-1)!];
  /** A slot's place, given how much parameter a metre is at each end. */
  const place = (s: Slot, k: [number, number], w: number[]): number => {
    if (s.at >= 0) return s.at;
    const k0 = Math.min(k[0], 0.24 / w[0]);
    const k1 = Math.min(k[1], 0.24 / w[1]);
    if (s.lo >= 0) return s.lo * k0;
    if (s.hi >= 0) return 1 - s.hi * k1;
    return lerp(w[0] * k0, 1 - w[1] * k1, s.t);
  };
  const midU = U.map((s) => (s.at >= 0 ? s.at : s.lo >= 0 ? 0.01 : s.hi >= 0 ? 0.99 : s.t));
  const midV = V.map((s) => (s.at >= 0 ? s.at : s.lo >= 0 ? 0.01 : s.hi >= 0 ? 0.99 : s.t));
  const kv = midU.map((u): [number, number] => [perMetre(S, u, 0, false), perMetre(S, u, 1, false)]);
  const ku = wrap ? [] : midV.map((v): [number, number] => [perMetre(S, 0, v, true), perMetre(S, 1, v, true)]);
  const at: V3[][] = [];
  const uvs: Array<Array<[number, number]>> = [];
  for (let j = 0; j < nv; j++) {
    const row: V3[] = [];
    const uv: Array<[number, number]> = [];
    for (let i = 0; i < nu; i++) {
      const v = place(V[j], kv[i], high);
      const u = wrap ? U[i].at : place(U[i], ku[j], wide);
      row.push(S(u, v).clone());
      uv.push([u, v]);
    }
    at.push(row);
    uvs.push(uv);
  }
  // Which way is out, from the points themselves.
  const normal = (i: number, j: number, out: V3): V3 => {
    const i0 = wrap ? (i === 0 ? nu - 2 : i - 1) : Math.max(0, i - 1);
    const i1 = wrap ? (i === nu - 1 ? 1 : i + 1) : Math.min(nu - 1, i + 1);
    A.copy(at[j][i1]).sub(at[j][i0]);
    B.copy(at[Math.min(nv - 1, j + 1)][i]).sub(at[Math.max(0, j - 1)][i]);
    out.crossVectors(A, B);
    const l = out.length();
    return l > 1e-14 ? out.divideScalar(l) : out.set(0, 1, 0);
  };
  const ci = nu >> 1;
  const cj = nv >> 1;
  const facing = normal(ci, cj, new THREE.Vector3()).dot(C.copy(at[cj][ci]).sub(o.inner)) >= 0 ? 1 : -1;
  // How far along the sheet each point is, for its grain.
  const run = [0];
  for (let i = 1; i < nu; i++) run.push(run[i - 1] + at[cj][i].distanceTo(at[cj][i - 1]));
  const rise = [0];
  for (let j = 1; j < nv; j++) rise.push(rise[j - 1] + at[j][ci].distanceTo(at[j - 1][ci]));
  const front: number[][] = [];
  const back: number[][] = [];
  const n = new THREE.Vector3();
  for (let j = 0; j < nv; j++) {
    const f: number[] = [];
    const k: number[] = [];
    for (let i = 0; i < nu; i++) {
      const [u, v] = uvs[j][i];
      const p = at[j][i];
      normal(i, j, n).multiplyScalar(facing);
      const rolls = [roll(U[i].lo, bl) / (bl || 1), roll(U[i].hi, br) / (br || 1), roll(V[j].lo, bb) / (bb || 1), roll(V[j].hi, bt) / (bt || 1)];
      const h = Math.max(rolls[0] * bl, rolls[1] * br, rolls[2] * bb, rolls[3] * bt);
      const beaded = Math.max(...rolls);
      let up = o.lift?.(u, v) ?? 0;
      let ridge = 0;
      for (const c of creases) {
        let d = Math.abs(u - c.u);
        if (wrap) d = Math.min(d, 1 - d);
        d /= c.w;
        if (d >= 1) continue;
        const k = (1 - d) ** (c.soft ?? 1.3);
        const hh = c.h(v);
        up += hh * k;
        ridge = Math.abs(hh * k) > Math.abs(ridge) ? hh * k : ridge;
      }
      // Rubbed bright along its rolled edges and its ridges, dark in the crease beside them.
      const near = Math.min(...[U[i].lo >= 0 && bl > 0 ? U[i].lo / bl : 9, U[i].hi >= 0 && br > 0 ? U[i].hi / br : 9, V[j].lo >= 0 && bb > 0 ? V[j].lo / bb : 9, V[j].hi >= 0 && bt > 0 ? V[j].hi / bt : 9]);
      const edgeOnly = near === 9 && Math.min(U[i].lo < 0 ? 1 : U[i].lo, U[i].hi < 0 ? 1 : U[i].hi, V[j].lo < 0 ? 1 : V[j].lo, V[j].hi < 0 ? 1 : V[j].hi) <= EASE;
      const w = beaded > 0.2 ? 0.25 + beaded * 0.6 : near < 2.3 && near > 1.7 ? -0.45 : edgeOnly ? 0.7 : Math.max(clamp(ridge * 260, -0.5, 0.8), o.wear?.(u, v) ?? 0);
      const t = o.thick + h + up - (edgeOnly && near === 9 && Math.min(U[i].lo < 0 ? 1 : U[i].lo, U[i].hi < 0 ? 1 : U[i].hi, V[j].lo < 0 ? 1 : V[j].lo, V[j].hi < 0 ? 1 : V[j].hi) === 0 ? Math.min(EASE, o.thick * 0.35) : 0);
      f.push(b.point(p.x + n.x * t, p.y + n.y * t, p.z + n.z * t, run[i], rise[j], w));
      k.push(o.back === 'none' ? -1 : b.point(p.x + n.x * up, p.y + n.y * up, p.z + n.z * up, run[i], rise[j], -0.25));
    }
    front.push(f);
    back.push(k);
  }
  const quad = (p: number, q: number, r: number, s: number): void => (facing > 0 ? b.quad(p, q, r, s) : b.quad(p, s, r, q));
  // The plate is one smooth surface and its rolled edge another. Left to their angles, which change along a plate, a ridge
  // or the foot of an edge was a crease in some places and not in others: it broke off half way, or showed a row of teeth.
  const plate = o.sharp ? 0 : b.surfaces();
  const edge = b.surfaces() + 1;
  const eased = (p: Slot, q: Slot, lo: number, hi: number): boolean => (lo <= 0 && p.lo >= 0 && q.lo >= 0) || (hi <= 0 && p.hi >= 0 && q.hi >= 0);
  for (let j = 0; j + 1 < nv; j++)
    for (let i = 0; i + 1 < nu; i++) {
      const roll = rolled(U[i], U[i + 1], bl, br) || rolled(V[j], V[j + 1], bb, bt);
      b.surface = roll ? (plate ? plate + 1 : edge) : eased(U[i], U[i + 1], wrap ? 1 : bl, wrap ? 1 : br) || eased(V[j], V[j + 1], bb, bt) ? 0 : plate;
      quad(front[j][i], front[j][i + 1], front[j + 1][i + 1], front[j + 1][i]);
    }
  b.surface = 0;
  if (o.back === 'none') return;
  // Its wall, round the edge (part of the roll, where there is one), and what shows of its inside.
  const wall = (r: number): number => (r > 0 ? (plate ? plate + 1 : edge) : 0);
  for (let i = 0; i + 1 < nu; i++) {
    b.surface = wall(bb);
    quad(back[0][i], back[0][i + 1], front[0][i + 1], front[0][i]);
    b.surface = wall(bt);
    quad(front[nv - 1][i], front[nv - 1][i + 1], back[nv - 1][i + 1], back[nv - 1][i]);
  }
  if (!wrap)
    for (let j = 0; j + 1 < nv; j++) {
      b.surface = wall(bl);
      quad(back[j][0], front[j][0], front[j + 1][0], back[j + 1][0]);
      b.surface = wall(br);
      quad(front[j][nu - 1], back[j][nu - 1], back[j + 1][nu - 1], front[j + 1][nu - 1]);
    }
  b.surface = 0;
  const full = o.back === 'full';
  const lipU = (i: number): boolean => !wrap && (U[i].lo >= 0 || U[i].hi >= 0);
  const lipV = (j: number): boolean => V[j].lo >= 0 || V[j].hi >= 0;
  // The lip is one strip, from the edge to the end of its band.
  const uAt = Array.from({ length: nu }, (_, i) => i).filter((i) => full || wrap || !lipU(i) || U[i].lo === 0 || U[i].hi === 0 || U[i].lo === wide[0] || U[i].hi === wide[1]);
  const vAt = Array.from({ length: nv }, (_, j) => j).filter((j) => full || !lipV(j) || V[j].lo === 0 || V[j].hi === 0 || V[j].lo === high[0] || V[j].hi === high[1]);
  for (let y = 0; y + 1 < vAt.length; y++)
    for (let x = 0; x + 1 < uAt.length; x++) {
      const [i, i1, j, j1] = [uAt[x], uAt[x + 1], vAt[y], vAt[y + 1]];
      if (!full && !((lipU(i) && lipU(i1) && (U[i].lo >= 0) === (U[i1].lo >= 0)) || (lipV(j) && lipV(j1) && (V[j].lo >= 0) === (V[j1].lo >= 0)))) continue;
      quad(back[j][i], back[j1][i], back[j1][i1], back[j][i1]);
    }
}

/** A place along an edge: on the sheet's inner face, which way is out of the sheet, and which way is off the edge. */
export interface Rail {
  p: V3;
  n: V3;
  off: V3;
}

/** The edge of a surface as a rail, round the sides asked for, in order: 'b' v = 0, 'r' u = 1, 't' v = 1, 'l' u = 0. */
export function railOf(S: Skin, sides: string, steps: number, inner: V3): Rail[] {
  const out: Rail[] = [];
  const e = 0.01;
  for (const side of sides)
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const [u, v] = side === 'b' ? [t, 0] : side === 'r' ? [1, t] : side === 't' ? [1 - t, 1] : [0, 1 - t];
      const p = S(u, v).clone();
      const [du, dv] = side === 'b' ? [0, -e] : side === 'r' ? [e, 0] : side === 't' ? [0, e] : [-e, 0];
      const off = p.clone().sub(S(u - du, v - dv)).normalize();
      const along = S(clamp(u + e, 0, 1), v).clone().sub(S(clamp(u - e, 0, 1), v));
      const up = S(u, clamp(v + e, 0, 1)).clone().sub(S(u, clamp(v - e, 0, 1)));
      const n = along.cross(up).normalize();
      if (n.dot(C.copy(p).sub(inner)) < 0) n.negate();
      out.push({ p, n, off });
    }
  return out;
}

/** Metal folded over an edge: a bright line round a plate. `w` metres of it show on the face; the sheet under it is `thick`. */
export function binding(b: Billet, rail: Rail[], w: number, thick: number, closed: boolean, proud = 0.0014): void {
  const prof: Array<[number, number, number]> = [
    [-w, thick * 0.8, -0.4],
    [-w * 0.86, thick + proud, 0.45],
    [-w * 0.12, thick + proud, 0.6],
    [w * 0.16, thick * 0.5, 1],
    [-w * 0.1, -proud * 0.7, 0.4],
  ];
  const rows: number[][] = prof.map(() => []);
  let run = 0;
  const count = rail.length + (closed ? 1 : 0);
  for (let i = 0; i < count; i++) {
    const r = rail[i % rail.length];
    if (i) run += r.p.distanceTo(rail[i - 1].p);
    prof.forEach(([a, n, e], k) => rows[k].push(b.point(r.p.x + r.off.x * a + r.n.x * n, r.p.y + r.off.y * a + r.n.y * n, r.p.z + r.off.z * a + r.n.z * n, run, k * 0.004, e)));
  }
  // Facing: the second row must stand out of the first, along the rail's own way round.
  const a = rail[0];
  const t = C.copy(rail[1 % rail.length].p).sub(a.p);
  const right = A.crossVectors(t, a.off).dot(a.n) > 0;
  b.skin(rows, !right);
}

/** A strap: a flat ribbon along a path, `out` pointing off what it lies on at each place. */
export function ribbon(b: Billet, path: V3[], out: V3[], width: number, thick: number): void {
  const n = path.length;
  if (n < 2) return;
  const T = new THREE.Vector3();
  const W = new THREE.Vector3();
  const half = width / 2;
  const prof: Array<[number, number, number]> = [
    [-half, 0, -0.2],
    [-half, thick * 0.6, 0.3],
    [-half * 0.82, thick, 0.25],
    [0, thick * 1.08, 0],
    [half * 0.82, thick, 0.25],
    [half, thick * 0.6, 0.3],
    [half, 0, -0.2],
  ];
  const rows: number[][] = [];
  let run = 0;
  for (let i = 0; i < n; i++) {
    if (i) run += path[i].distanceTo(path[i - 1]);
    T.copy(path[Math.min(n - 1, i + 1)]).sub(path[Math.max(0, i - 1)]).normalize();
    W.crossVectors(T, out[i]).normalize();
    rows.push(prof.map(([x, y, e], k) => b.point(path[i].x + W.x * x + out[i].x * y, path[i].y + W.y * x + out[i].y * y, path[i].z + W.z * x + out[i].z * y, (k / 6) * width, run, e)));
  }
  b.skin(rows);
  // Its two cut ends.
  for (const [row, flip] of [[rows[0], true], [rows[n - 1], false]] as const) for (let k = 1; k + 1 < row.length; k++) flip ? b.tri(row[0], row[k + 1], row[k]) : b.tri(row[0], row[k], row[k + 1]);
}
