/**
 * The forms gear is shaped into (docs/gear-finish.md): turned, barred, plated, swept, lofted and cut. Each lays itself on
 * a Billet, eases its corners, and marks where an edge would be rubbed bright. Sizes are metres; uv is metres too (the
 * swatch size is applied at the end), except where a grain counts turns.
 */
import * as THREE from 'three';
import type { Billet } from './Billet';

const TAU = Math.PI * 2;
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
export const ramp = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a || 1e-9), 0, 1);
  return t * t * (3 - 2 * t);
};

/** A point of a section or a profile: across, up, and how exposed it is. */
export type Pt = [x: number, y: number, edge?: number];

/**
 * A path with its corners eased by `r`: a convex corner (the path turning left) becomes a small rounded edge, rubbed
 * bright; a concave one a dark crevice. The wear stops a little way past the edge. Small fittings do with less (`fine`
 * false): the edge is one narrow face.
 */
export function eased(path: Pt[], r: number, sharp = 1, fine = true): Pt[] {
  const out: Pt[] = [];
  const n = path.length;
  for (let i = 0; i < n; i++) {
    const p = path[i];
    if (i === 0 || i === n - 1) {
      out.push(p);
      continue;
    }
    const a = path[i - 1];
    const c = path[i + 1];
    const l1 = Math.hypot(p[0] - a[0], p[1] - a[1]);
    const l2 = Math.hypot(c[0] - p[0], c[1] - p[1]);
    if (l1 < 1e-7 || l2 < 1e-7) continue;
    const d1 = [(p[0] - a[0]) / l1, (p[1] - a[1]) / l1];
    const d2 = [(c[0] - p[0]) / l2, (c[1] - p[1]) / l2];
    const turn = Math.atan2(d1[0] * d2[1] - d1[1] * d2[0], d1[0] * d2[0] + d1[1] * d2[1]);
    if (Math.abs(turn) < 0.26) {
      out.push(p);
      continue;
    }
    const k = Math.min(r, l1 * 0.32, l2 * 0.32);
    const e = turn > 0 ? sharp : -0.6;
    if (!fine) {
      out.push([p[0] - d1[0] * k * 0.7, p[1] - d1[1] * k * 0.7, e * 0.7], [p[0] + d2[0] * k * 0.7, p[1] + d2[1] * k * 0.7, e * 0.7]);
      continue;
    }
    const A: Pt = [p[0] - d1[0] * k, p[1] - d1[1] * k, e * 0.5];
    const B: Pt = [p[0] + d2[0] * k, p[1] + d2[1] * k, e * 0.5];
    const M: Pt = [(A[0] + B[0]) / 4 + p[0] / 2, (A[1] + B[1]) / 4 + p[1] / 2, e];
    if (l1 > k * 3.4) out.push([p[0] - d1[0] * k * 2.1, p[1] - d1[1] * k * 2.1, 0]);
    out.push(A, M, B);
    if (l2 > k * 3.4) out.push([p[0] + d2[0] * k * 2.1, p[1] + d2[1] * k * 2.1, 0]);
  }
  return out;
}

/** A smooth curve through points (centripetal, so it never overshoots into loops), `per` steps between each two. */
export function through(points: Pt[], per: number): Pt[] {
  if (points.length < 3) return points;
  const c = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal');
  const out: Pt[] = [];
  const n = (points.length - 1) * per;
  for (let i = 0; i <= n; i++) {
    const p = c.getPoint(i / n);
    out.push([p.x, p.y, 0]);
  }
  return out;
}

export interface Turn {
  seg?: number;
  /** How much deeper than wide (z against x). */
  oval?: number;
  /** Flutes round it: how many, how deep (a share of the radius), and how far they wind per metre up it. */
  flutes?: [n: number, depth: number, wind: number];
  /** The grain counts turns: v goes up one per turn of `pitch` metres, wound like a strip. */
  wound?: number;
  /** Flat facets instead of a round (a crease between each two). */
  facets?: boolean;
}

/** Turned round the y axis: a profile of [radius, y], from the bottom up, the outside on its right. */
export function turned(b: Billet, profile: Pt[], t: Turn = {}): void {
  const seg = t.seg ?? 24;
  const oval = t.oval ?? 1;
  const wide = Math.max(...profile.map((p) => p[0]), 1e-5);
  const rows: number[][] = [];
  let v = 0;
  profile.forEach((p, i) => {
    if (i) v += Math.hypot(p[0] - profile[i - 1][0], p[1] - profile[i - 1][1]);
    const row: number[] = [];
    if (t.facets) {
      // Each corner a narrow worn face between two flats.
      const put = (a: number, to: number, u: number): void => {
        const x = lerp(Math.sin(a), Math.sin(to), 0.07) * p[0];
        const z = lerp(Math.cos(a), Math.cos(to), 0.07) * p[0] * oval;
        row.push(b.point(x, p[1], z, u * TAU * wide, v, Math.max(p[2] ?? 0, 0.8)));
      };
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * TAU;
        if (j) put(a, a - TAU / seg, (j - 0.07) / seg);
        else put(0, -TAU / seg, -0.07 / seg);
        if (j < seg) put(a, a + TAU / seg, (j + 0.07) / seg);
      }
      rows.push(row);
      return;
    }
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * TAU;
      let r = p[0];
      let e = p[2] ?? 0;
      if (t.flutes) {
        const f = Math.cos(a * t.flutes[0] + p[1] * t.flutes[2]);
        r *= 1 + t.flutes[1] * (f - 1) * 0.5;
        e += f > 0.7 ? 0.3 : f < -0.7 ? -0.5 : 0;
      }
      const u = (j / seg) * TAU * wide;
      row.push(t.wound ? b.point(Math.sin(a) * r, p[1], Math.cos(a) * r * oval, u, p[1] / t.wound + j / seg, e) : b.point(Math.sin(a) * r, p[1], Math.cos(a) * r * oval, u, v, e));
    }
    rows.push(row);
  });
  b.skin(rows);
}

/** A bar's girth at one place along it (y): half its width (x) and depth (z), its middle, and how round its corners are. */
export interface Station {
  y: number;
  w: number;
  d: number;
  x?: number;
  z?: number;
  round?: number;
}

/** Stations every so often along a bar, on smooth curves through the ones given. */
function flowing(s: Station[], n: number): Station[] {
  const keys = ['w', 'd', 'x', 'z', 'round'] as const;
  const val = (q: Station, k: (typeof keys)[number]): number => q[k] ?? (k === 'round' ? 0.0022 : 0);
  const slope = keys.map((k) => {
    const d = s.slice(1).map((q, i) => (val(q, k) - val(s[i], k)) / (q.y - s[i].y || 1e-9));
    return s.map((_, i) => (i === 0 ? d[0] : i === s.length - 1 ? d[d.length - 1] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  });
  const out: Station[] = [];
  const y0 = s[0].y;
  const y1 = s[s.length - 1].y;
  let i = 0;
  for (let j = 0; j <= n; j++) {
    const y = lerp(y0, y1, j / n);
    while (i < s.length - 2 && y > s[i + 1].y) i++;
    const h = s[i + 1].y - s[i].y || 1e-9;
    const t = clamp((y - s[i].y) / h, 0, 1);
    const tt = t * t;
    const ttt = tt * t;
    const q: Station = { y, w: 0, d: 0 };
    keys.forEach((k, m) => (q[k] = (2 * ttt - 3 * tt + 1) * val(s[i], k) + (ttt - 2 * tt + t) * h * slope[m][i] + (-2 * ttt + 3 * tt) * val(s[i + 1], k) + (ttt - tt) * h * slope[m][i + 1]));
    out.push(q);
  }
  return out;
}

/** A bar along y through these stations, its long edges and its ends eased. `flow`: this many stations, on smooth curves. */
export function bar(b: Billet, given: Station[], opts: { ends?: [boolean, boolean]; ease?: number; flow?: number } = {}): void {
  const stations = opts.flow ? flowing(given, opts.flow) : given;
  const ends = opts.ends ?? [true, true];
  const rows: number[][] = [];
  const row = (s: Station, inset: number, edge: number, yy = s.y): void => {
    const w = Math.max(1e-5, s.w - inset);
    const d = Math.max(1e-5, s.d - inset);
    const r = Math.min(s.round ?? 0.0022, w * 0.42, d * 0.42);
    const cx = s.x ?? 0;
    const cz = s.z ?? 0;
    const out: number[] = [];
    let u = 0;
    let px = 0;
    let pz = 0;
    const put = (x: number, z: number, e: number): void => {
      if (out.length) u += Math.hypot(x - px, z - pz);
      px = x;
      pz = z;
      out.push(b.point(cx + x, yy, cz + z, u, yy, Math.max(e, edge)));
    };
    const m = r * 0.293;
    // Front, right, back, left: seen from outside each runs left to right.
    put(-w + m, d - m, 1);
    for (const [ax, az, bx, bz, dx, dz] of [
      [-w, d, w, d, 1, 0],
      [w, d, w, -d, 0, -1],
      [w, -d, -w, -d, -1, 0],
      [-w, -d, -w, d, 0, 1],
    ]) {
      const len = Math.abs(bx - ax) + Math.abs(bz - az);
      const f = Math.min(r * 2.3, len * 0.42);
      put(ax + dx * r, az + dz * r, 0.5);
      put(ax + dx * f, az + dz * f, 0);
      put(bx - dx * f, bz - dz * f, 0);
      put(bx - dx * r, bz - dz * r, 0.5);
      // The corner after this side.
      put(bx - Math.sign(bx) * m, bz - Math.sign(bz) * m, 1);
    }
    rows.push(out);
  };
  const first = stations[0];
  const last = stations[stations.length - 1];
  const ease = opts.ease ?? 0.0022;
  const k0 = Math.min(ease, first.w * 0.4, first.d * 0.4);
  const k1 = Math.min(ease, last.w * 0.4, last.d * 0.4);
  if (ends[0]) {
    row(first, k0 * 2.2, 0);
    row(first, k0, 0.5);
    row(first, k0 * 0.293, 1, first.y + k0 * 0.293);
    row(first, 0, 0.5, first.y + k0);
  } else row(first, 0, 0);
  const mid = stations.length > 2 ? stations.slice(1, -1) : [];
  if (ends[0]) row(at(stations, first.y + k0 * 2.2), 0, 0, first.y + k0 * 2.2);
  for (const s of mid) row(s, 0, 0);
  if (ends[1]) {
    row(at(stations, last.y - k1 * 2.2), 0, 0, last.y - k1 * 2.2);
    row(last, 0, 0.5, last.y - k1);
    row(last, k1 * 0.293, 1, last.y - k1 * 0.293);
    row(last, k1, 0.5);
    row(last, k1 * 2.2, 0);
  } else row(last, 0, 0);
  b.skin(rows);
  if (ends[0]) lid(b, rows[0], true);
  if (ends[1]) lid(b, rows[rows.length - 1], false);
}

/** Close a ring of points flat, its grain laid straight across. */
function lid(b: Billet, ring: number[], under: boolean): void {
  let cx = 0;
  let cy = 0;
  let cz = 0;
  const n = ring.length - 1;
  for (let i = 0; i < n; i++) ((cx += b.at[ring[i] * 3] / n), (cy += b.at[ring[i] * 3 + 1] / n), (cz += b.at[ring[i] * 3 + 2] / n));
  const mid = b.point(cx, cy, cz, cx, cz);
  const own = ring.map((i) => b.point(b.at[i * 3], b.at[i * 3 + 1], b.at[i * 3 + 2], b.at[i * 3], b.at[i * 3 + 2]));
  for (let i = 0; i < n; i++) under ? b.tri(mid, own[i + 1], own[i]) : b.tri(mid, own[i], own[i + 1]);
}

/** A bar's girth at a height between two of its stations. */
function at(stations: Station[], y: number): Station {
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1];
    const c = stations[i];
    if (y > c.y && i < stations.length - 1) continue;
    const t = clamp((y - a.y) / (c.y - a.y || 1e-9), 0, 1);
    return { y, w: lerp(a.w, c.w, t), d: lerp(a.d, c.d, t), x: lerp(a.x ?? 0, c.x ?? 0, t), z: lerp(a.z ?? 0, c.z ?? 0, t), round: lerp(a.round ?? 0.0022, c.round ?? 0.0022, t) };
  }
  return stations[0];
}

// ---------------------------------------------------------------- outlines and plates

export type Flat = Array<[number, number]>;

const areaOf = (p: Flat): number => {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const [x, y] = p[i];
    const [x2, y2] = p[(i + 1) % p.length];
    s += x * y2 - x2 * y;
  }
  return s / 2;
};

/**
 * A closed outline, counter-clockwise, with its gentle bends drawn as curves and its corners (sharper than `corner`
 * degrees) kept, a point at least every `gap` metres.
 */
export function smoothed(points: Flat, corner = 50, gap = 0.012, straight = Infinity): Flat {
  let p = points.filter((q, i) => {
    const o = points[(i + 1) % points.length];
    return Math.hypot(q[0] - o[0], q[1] - o[1]) > 1e-6;
  });
  if (areaOf(p) < 0) p = [...p].reverse();
  const n = p.length;
  const turnAt = (i: number): number => {
    const a = p[(i + n - 1) % n];
    const b = p[i];
    const c = p[(i + 1) % n];
    return Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]))) * (180 / Math.PI);
  };
  const sharp = p.map((_, i) => turnAt(i) > corner);
  const out: Flat = [];
  for (let i = 0; i < n; i++) {
    const p1 = p[i];
    const p2 = p[(i + 1) % n];
    const p0 = sharp[i] ? [2 * p1[0] - p2[0], 2 * p1[1] - p2[1]] : p[(i + n - 1) % n];
    const p3 = sharp[(i + 1) % n] ? [2 * p2[0] - p1[0], 2 * p2[1] - p1[1]] : p[(i + 2) % n];
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const line = (sharp[i] && sharp[(i + 1) % n]) || len > straight;
    const steps = Math.max(1, Math.ceil(len / gap));
    const t0 = Math.sqrt(Math.hypot(p1[0] - p0[0], p1[1] - p0[1])) || 1e-6;
    const t1 = Math.sqrt(len) || 1e-6;
    const t2 = Math.sqrt(Math.hypot(p3[0] - p2[0], p3[1] - p2[1])) || 1e-6;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const q: [number, number] = [0, 0];
      for (let k = 0; k < 2; k++) {
        if (line) {
          q[k] = lerp(p1[k], p2[k], t);
          continue;
        }
        const m1 = ((p1[k] - p0[k]) / t0 - (p2[k] - p0[k]) / (t0 + t1) + (p2[k] - p1[k]) / t1) * t1;
        const m2 = ((p2[k] - p1[k]) / t1 - (p3[k] - p1[k]) / (t1 + t2) + (p3[k] - p2[k]) / t2) * t1;
        const tt = t * t;
        const ttt = tt * t;
        q[k] = (2 * ttt - 3 * tt + 1) * p1[k] + (ttt - 2 * tt + t) * m1 + (-2 * ttt + 3 * tt) * p2[k] + (ttt - tt) * m2;
      }
      out.push(q);
    }
  }
  return out;
}

/** Which way is in from each point of an outline (one unit of inset), and how far in it can go before the far side. */
export function inwards(p: Flat): { dir: Flat; room: number[] } {
  const n = p.length;
  const dir: Flat = [];
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n];
    const b = p[i];
    const c = p[(i + 1) % n];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
    const l2 = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1e-9;
    // Left of a counter-clockwise edge is inside.
    const n1 = [-(b[1] - a[1]) / l1, (b[0] - a[0]) / l1];
    const n2 = [-(c[1] - b[1]) / l2, (c[0] - b[0]) / l2];
    let x = n1[0] + n2[0];
    let y = n1[1] + n2[1];
    const l = Math.hypot(x, y) || 1e-9;
    x /= l;
    y /= l;
    const k = 1 / Math.max(0.3, x * n1[0] + y * n1[1]);
    dir.push([x * k, y * k]);
  }
  const far = (x: number, y: number): number => {
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = p[i];
      const [bx, by] = p[(i + 1) % n];
      const dx = bx - ax;
      const dy = by - ay;
      const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1e-12), 0, 1);
      const ex = ax + dx * t - x;
      const ey = ay + dy * t - y;
      const d = ex * ex + ey * ey;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  };
  let size = 0;
  for (const [x, y] of p) size = Math.max(size, Math.abs(x - p[0][0]), Math.abs(y - p[0][1]));
  const room = p.map(([x, y], i) => {
    let lo = 0;
    let hi = size;
    for (let k = 0; k < 14; k++) {
      const m = (lo + hi) / 2;
      if (far(x + dir[i][0] * m, y + dir[i][1] * m) >= m * 0.985) lo = m;
      else hi = m;
    }
    return lo;
  });
  // A neighbour's room is a limit too, so the rings never fold over at a corner.
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const gap = Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]);
      room[j] = Math.min(room[j], room[i] + gap);
      room[n - 1 - i] = Math.min(room[n - 1 - i], room[(n - i) % n] + Math.hypot(p[n - 1 - i][0] - p[(n - i) % n][0], p[n - 1 - i][1] - p[(n - i) % n][1]));
    }
  return { dir, room };
}

export interface Plate {
  /** Half its thickness at (x, y), `d` metres in from the edge. */
  half: (x: number, y: number, d: number, i: number) => number;
  /** How far in the rings of points lie, from the edge (metres, rising). The first is the edge itself (0). */
  rings: number[] | ((i: number) => number[]);
  /** How exposed each ring is. */
  wear?: number[] | ((i: number, ring: number) => number);
  /** Where its middle layer lies (a shield's curve). */
  bow?: (x: number, y: number) => number;
  /** A hole through it, clockwise or not. */
  hole?: Flat;
  /** Leave the back off (nothing sees it). */
  front?: boolean;
  /** The back's own thickness, if it isn't the front's mirror. */
  back?: (x: number, y: number, d: number, i: number) => number;
  /** A wide sheet with a curve to it: this many more rings, closing on its middle, so it keeps the curve there too. */
  web?: number;
}

/** A plate cut to an outline: rings of points stepping in from its edge, front and back, and a rim between them. */
export function plate(b: Billet, outline: Flat, o: Plate): void {
  const bow = o.bow ?? (() => 0);
  const side = (line: Flat, isHole: boolean): { front: number[]; back: number[]; flat: Flat } => {
    const { dir, room } = inwards(line);
    const n = line.length;
    const ringsOf = (i: number): number[] => (typeof o.rings === 'function' ? o.rings(i) : o.rings);
    const count = ringsOf(0).length;
    const F: number[][] = [];
    const B: number[][] = [];
    let flat: Flat = line;
    let deep: number[] = line.map(() => 0);
    const drawn = (by: number[]): Flat => line.map(([x, y], i): [number, number] => [x + dir[i][0] * by[i], y + dir[i][1] * by[i]]);
    for (let r = 0; r < count; r++) {
      const f: number[] = [];
      const k: number[] = [];
      const was = deep;
      const want = (deep = line.map((_, i) => Math.min(ringsOf(i)[r], isHole ? Infinity : room[i] * 0.98)));
      flat = drawn(deep);
      // Drawn in past the round of a corner, a ring folds over itself there and a web can't close on it: it stops short.
      if (o.web && !isHole && r) for (let part = 0.7; part > 0.05 && !middleOf(flat); part *= 0.7) flat = drawn((deep = want.map((d, i) => lerp(was[i], d, part))));
      for (let j = 0; j <= n; j++) {
        const i = j % n;
        const d = deep[i];
        const [x, y] = flat[i];
        const e = typeof o.wear === 'function' ? o.wear(i, r) : (o.wear?.[r] ?? 0);
        const mid = bow(x, y);
        f.push(b.point(x, y, mid + o.half(x, y, d, i), x, y, e));
        if (!o.front) k.push(b.point(x, y, mid - (o.back ?? o.half)(x, y, d, i), -x, y, e));
      }
      F.push(f);
      B.push(k);
    }
    b.skin(F);
    if (!o.front) {
      b.skin(B, true);
      // The rim: its own points, its grain running along the edge.
      const top: number[] = [];
      const low: number[] = [];
      let u = 0;
      for (let j = 0; j <= n; j++) {
        const i = j % n;
        if (j) u += Math.hypot(line[i][0] - line[j - 1][0], line[i][1] - line[j - 1][1]);
        const mid = bow(line[i][0], line[i][1]);
        const h = o.half(line[i][0], line[i][1], 0, i);
        const g = (o.back ?? o.half)(line[i][0], line[i][1], 0, i);
        const e = typeof o.wear === 'function' ? o.wear(i, 0) : (o.wear?.[0] ?? 0);
        top.push(b.point(line[i][0], line[i][1], mid + h, u, h, e));
        low.push(b.point(line[i][0], line[i][1], mid - g, u, -g, e));
      }
      b.skin([low, top]);
    }
    return { front: F[F.length - 1], back: B[B.length - 1], flat };
  };
  const out = side(outline, false);
  const middle = o.web && !o.hole ? middleOf(out.flat) : null;
  if (middle) return closeIn(b, out, o, middle, o.web!);
  // What's left in the middle is filled in flat.
  let hole: ReturnType<typeof side> | null = null;
  if (o.hole) hole = side(areaOf(o.hole) > 0 ? [...o.hole].reverse() : o.hole, true);
  const tris = THREE.ShapeUtils.triangulateShape(
    out.flat.map(([x, y]) => new THREE.Vector2(x, y)),
    hole ? [hole.flat.map(([x, y]) => new THREE.Vector2(x, y))] : [],
  );
  const f = [...out.front.slice(0, -1), ...(hole ? hole.front.slice(0, -1) : [])];
  const k = [...out.back.slice(0, -1), ...(hole ? hole.back.slice(0, -1) : [])];
  for (const [p, q, r] of tris) {
    b.tri(f[p], f[q], f[r]);
    if (!o.front) b.tri(k[p], k[r], k[q]);
  }
}

/** The middle of an outline, or null if part of it is hidden from there (a crescent). */
export function middleOf(line: Flat): [number, number] | null {
  let [area, cx, cy] = [0, 0, 0];
  line.forEach((p, i) => {
    const q = line[(i + 1) % line.length];
    const a = p[0] * q[1] - q[0] * p[1];
    area += a;
    cx += (p[0] + q[0]) * a;
    cy += (p[1] + q[1]) * a;
  });
  if (Math.abs(area) < 1e-6) return null;
  (cx /= 3 * area), (cy /= 3 * area);
  const seen = line.every((p, i) => {
    const q = line[(i + 1) % line.length];
    return ((p[0] - cx) * (q[1] - cy) - (q[0] - cx) * (p[1] - cy)) * Math.sign(area) > -1e-7;
  });
  return seen ? [cx, cy] : null;
}

/** Rings drawn in to the middle of what a plate's own rings leave. */
function closeIn(b: Billet, s: { front: number[]; back: number[]; flat: Flat }, o: Plate, [cx, cy]: [number, number], rings: number): void {
  const n = s.flat.length;
  const bow = o.bow ?? (() => 0);
  for (const back of o.front ? [false] : [false, true]) {
    const half = back ? (o.back ?? o.half) : o.half;
    const rows = [back ? s.back : s.front];
    for (let k = 1; k <= rings; k++) {
      const t = 1 - k / rings;
      const row: number[] = [];
      for (let j = 0; j <= n; j++) {
        const [px, py] = s.flat[j % n];
        const x = cx + (px - cx) * t;
        const y = cy + (py - cy) * t;
        row.push(b.point(x, y, bow(x, y) + half(x, y, Infinity, j % n) * (back ? -1 : 1), back ? -x : x, y, 0));
      }
      rows.push(row);
    }
    b.skin(rows, back);
  }
}

/** Is (x, y) inside an outline? */
export function inside(p: Flat, x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
}

// ---------------------------------------------------------------- tubes, rings, lofts

/**
 * A tube along a smooth path in 3D: `r(t)` its radius, `flat` how deep it is against its width, with rounded ends.
 * `twist`: the grain counts turns (cord and wire), one every so many metres.
 */
export function tube(b: Billet, path: THREE.Vector3[], r: (t: number) => number, o: { sides?: number; steps?: number; flat?: number; twist?: number; ends?: boolean; wear?: number; straight?: boolean } = {}): void {
  const sides = o.sides ?? 10;
  const curve = path.length > 2 && !o.straight ? new THREE.CatmullRomCurve3(path, false, 'centripetal') : null;
  const steps = o.steps ?? (path.length - 1) * 8;
  const flat = o.flat ?? 1;
  const length = curve ? curve.getLength() : path.reduce((s, p, i) => (i ? s + p.distanceTo(path[i - 1]) : 0), 0);
  const P = new THREE.Vector3();
  const T = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const first = path[1].clone().sub(path[0]);
  // A normal that turns with the path and never flips.
  N.set(0, 0, 1).cross(first).normalize();
  if (N.lengthSq() < 0.5) N.set(1, 0, 0);
  const rows: number[][] = [];
  const ring = (rr: number, push: number, v: number, e: number): void => {
    const row: number[] = [];
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * TAU;
      const x = Math.cos(a) * rr;
      const z = Math.sin(a) * rr * flat;
      row.push(b.point(P.x + N.x * x + B.x * z + T.x * push, P.y + N.y * x + B.y * z + T.y * push, P.z + N.z * x + B.z * z + T.z * push, o.twist ? j / sides : (j / sides) * TAU * rr, v, e));
    }
    rows.push(row);
  };
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (curve) {
      curve.getPointAt(t, P);
      curve.getTangentAt(t, T);
    } else {
      const s = t * (path.length - 1);
      const k = Math.min(path.length - 2, Math.floor(s));
      P.lerpVectors(path[k], path[k + 1], s - k);
      T.subVectors(path[k + 1], path[k]).normalize();
    }
    N.addScaledVector(T, -N.dot(T)).normalize();
    B.crossVectors(T, N);
    const rr = Math.max(1e-5, r(t));
    const v = o.twist ? (t * length) / o.twist : t * length;
    if (i === 0 && o.ends !== false) for (const [k, p] of [[0.001, -0.55], [0.55, -0.46], [0.86, -0.25]]) ring(rr * k, rr * p, v, o.wear ?? 0.25);
    ring(rr, 0, v, o.wear ?? 0);
    if (i === steps && o.ends !== false) for (const [k, p] of [[0.86, 0.25], [0.55, 0.46], [0.001, 0.55]]) ring(rr * k, rr * p, v, o.wear ?? 0.25);
  }
  b.skin(rows);
}

/** A ring in the xy plane (axis z), `arc` degrees of it. */
export function hoop(b: Billet, R: number, r: number, o: { seg?: number; sides?: number; arc?: number; twist?: number; wear?: number; flat?: number } = {}): void {
  const seg = o.seg ?? 24;
  const sides = o.sides ?? 8;
  const arc = ((o.arc ?? 360) * Math.PI) / 180;
  const rows: number[][] = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * arc;
    const row: number[] = [];
    for (let j = 0; j <= sides; j++) {
      const c = (j / sides) * TAU;
      const out = R + Math.cos(c) * r;
      const v = (i / seg) * arc * R;
      row.push(b.point(Math.cos(a) * out, Math.sin(a) * out, Math.sin(c) * r * (o.flat ?? 1), o.twist ? j / sides : c * r, o.twist ? v / o.twist : v, (o.wear ?? 0.4) * Math.max(0, Math.cos(c))));
    }
    rows.push(row);
  }
  b.skin(rows, true);
}

/** One height of a loft: [y, middle x, middle z, half width, how far forward, how far back]. */
export type Girth = [y: number, cx: number, cz: number, hx: number, zf: number, zb: number];

/** A place along a loft: its girth there, which way its side runs (out, up) and which way is out of it. */
export interface Along {
  girth: Girth;
  run: [number, number];
  out: [number, number];
}

/**
 * A loft's side as a smooth curve, by distance along it: from the ring at the bottom to the one at the top, whether it
 * climbs like a wall or lies out flat like a brim. Past either end it carries on straight.
 */
export function loftSide(rings: Girth[]): { length: number; at: (s: number) => Along } {
  const r = [...rings].sort((a, b) => a[0] - b[0]);
  const wide = (g: Girth): number => (g[3] + (g[4] + g[5]) / 2) / 2;
  const s = [0];
  for (let i = 1; i < r.length; i++) s.push(s[i - 1] + Math.max(1e-6, Math.hypot(r[i][0] - r[i - 1][0], wide(r[i]) - wide(r[i - 1]))));
  const n = r.length;
  const slope: number[][] = r.map(() => []);
  for (let k = 0; k < 6; k++) {
    const d: number[] = [];
    for (let i = 0; i + 1 < n; i++) d.push((r[i + 1][k] - r[i][k]) / (s[i + 1] - s[i]));
    for (let i = 0; i < n; i++) slope[i][k] = i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  }
  const length = s[n - 1];
  const raw = (x: number): Girth => {
    if (x <= 0) return r[0].map((v, k) => v + slope[0][k] * x) as Girth;
    if (x >= length) return r[n - 1].map((v, k) => v + slope[n - 1][k] * (x - length)) as Girth;
    let i = 0;
    while (i < n - 2 && x > s[i + 1]) i++;
    const h = s[i + 1] - s[i];
    const t = (x - s[i]) / h;
    const tt = t * t;
    const ttt = tt * t;
    return r[i].map((v, k) => (2 * ttt - 3 * tt + 1) * v + (ttt - 2 * tt + t) * h * slope[i][k] + (-2 * ttt + 3 * tt) * r[i + 1][k] + (ttt - tt) * h * slope[i + 1][k]) as Girth;
  };
  const e = Math.min(0.002, length * 0.02);
  return {
    length,
    at: (x) => {
      const a = raw(x - e);
      const c = raw(x + e);
      const dr = wide(c) - wide(a);
      const dy = c[0] - a[0];
      const l = Math.hypot(dr, dy) || 1;
      return { girth: raw(x), run: [dr / l, dy / l], out: [dy / l, -dr / l] };
    },
  };
}

/** A point of a loft's section at angle `a`, drawn in by `inset`. */
export function around(g: Girth, a: number, power: number, inset = 0): [number, number] {
  const e = 2 / clamp(power, 1, 6);
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [g[1] + Math.sign(c) * Math.abs(c) ** e * (g[3] - inset), g[2] + Math.sign(s) * Math.abs(s) ** e * ((s >= 0 ? g[4] : g[5]) - inset)];
}

// ---------------------------------------------------------------- cut stones

/**
 * A cut stone on the y axis: girdle radius `r` at y = 0, crown height `up` with a flat table, and a pavilion `down`
 * (0: set flat, its back unseen). Flat facets, `n` round it.
 */
export function stone(b: Billet, r: number, up: number, down: number, n: number, table = 0.56): void {
  const ringAt = (rr: number, y: number, turn: number): number[] => Array.from({ length: n }, (_, i) => b.point(Math.sin(((i + turn) / n) * TAU) * rr, y, Math.cos(((i + turn) / n) * TAU) * rr, 0, 0));
  const girdle = ringAt(r, 0, 0);
  const top = ringAt(r * 0.97, up * 0.16, 0);
  const star = ringAt(r * lerp(table, 1, 0.5), up * 0.7, 0.5);
  const tab = ringAt(r * table, up, 0);
  const j = (i: number): number => (i + 1) % n;
  for (let i = 0; i < n; i++) {
    b.quad(girdle[i], girdle[j(i)], top[j(i)], top[i]);
    b.tri(top[i], top[j(i)], star[i]);
    b.tri(star[i], top[j(i)], star[j(i)]);
    b.tri(star[i], tab[j(i)], tab[i]);
    b.tri(star[i], star[j(i)], tab[j(i)]);
    if (i > 0 && i < n - 1) b.tri(tab[0], tab[i], tab[i + 1]);
  }
  if (down > 0) {
    const under = ringAt(r * 0.55, -down * 0.55, 0.5);
    const tip = b.point(0, -down, 0, 0, 0);
    for (let i = 0; i < n; i++) {
      b.tri(girdle[j(i)], girdle[i], under[i]);
      b.tri(girdle[j(i)], under[i], under[j(i)]);
      b.tri(under[j(i)], under[i], tip);
    }
  }
}
