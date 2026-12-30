/**
 * A shield of ironglass (docs/gear-finish.md): panes of mirror glass leaded into an iron lattice, laid out as a jeweller
 * cuts a stone: one broad table round the boss, then a ring of facets from it out to the rim, so that each holds its own
 * piece of the world. The sheet keeps the recipe's curve, and with it the rim, the gems and the rivets keep their places;
 * it's the panes' shading that's flat (parts.ts, Made.mirror).
 */
import type { Billet } from './Billet';
import { clamp, lerp, turned, type Flat } from './shapes';

type Spot = [x: number, y: number];

export interface Lattice {
  /** Each pane's outline, counter-clockwise. The first is the table, if there is one. */
  panes: Flat[];
  /** The bars between them, and the studs where those meet. */
  bars: Array<[Spot, Spot]>;
  studs: Spot[];
}

const cross = (a: Spot, b: Spot): number => a[0] * b[1] - a[1] * b[0];
const apart = (a: Spot, b: Spot): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** How the panes lie in an outline (counter-clockwise, round the origin): `clear` metres round the middle are the boss's. */
export function lattice(line: Flat, clear: number): Lattice {
  const n = line.length;
  const run = [0];
  for (let i = 0; i < n; i++) run.push(run[i] + apart(line[i], line[(i + 1) % n]));
  const round = run[n];
  const want = clamp(round / 8, 0.12, 0.27);
  if (!line.every((p, i) => cross(p, line[(i + 1) % n]) > 0)) return sectors(line, want);
  const spot = (at: number): Spot => {
    const d = ((at % round) + round) % round;
    let i = 0;
    while (i < n - 1 && run[i + 1] <= d) i++;
    const t = (d - run[i]) / (run[i + 1] - run[i] || 1);
    const q = line[(i + 1) % n];
    return [lerp(line[i][0], q[0], t), lerp(line[i][1], q[1], t)];
  };
  // The facets' points stand at the outline's own corners, the sharpest first, then evenly between those.
  const turn = line.map((p, i): number => {
    const a = line[(i + n - 1) % n];
    const c = line[(i + 1) % n];
    const u: Spot = [p[0] - a[0], p[1] - a[1]];
    const v: Spot = [c[0] - p[0], c[1] - p[1]];
    return Math.atan2(cross(u, v), u[0] * v[0] + u[1] * v[1]);
  });
  const way = (a: number, b: number): number => Math.min(Math.abs(a - b), round - Math.abs(a - b));
  const corners: number[] = [];
  for (const i of line.map((_, k) => k).filter((k) => turn[k] > 0.5).sort((a, b) => turn[b] - turn[a])) if (corners.every((c) => way(c, run[i]) > want * 0.45)) corners.push(run[i]);
  if (!corners.length) corners.push(run[line.reduce((best, p, i) => (p[1] > line[best][1] ? i : best), 0)]);
  corners.sort((a, b) => a - b);
  const outer: number[] = [];
  corners.forEach((c, i) => {
    const gap = (i + 1 < corners.length ? corners[i + 1] : corners[0] + round) - c;
    const k = Math.max(corners.length < 3 ? 3 : 1, Math.round(gap / want));
    for (let j = 0; j < k; j++) outer.push(c + (gap * j) / k);
  });
  const m = outer.length;
  const O = outer.map(spot);
  const T = outer.map((d, i): Spot => {
    const [x, y] = spot((d + (i + 1 < m ? outer[i + 1] : outer[0] + round)) / 2);
    const k = Math.min(0.72, Math.max(0.5, clear / Math.hypot(x, y)));
    return [x * k, y * k];
  });
  /** The outline from one point on it round to the next. */
  const along = (from: number, to: number): Flat => [spot(from), ...line.map((p, i): [Spot, number] => [p, run[i] < from - 1e-6 ? run[i] + round : run[i]]).filter(([, d]) => d > from + 0.004 && d < to - 0.004).sort((a, b) => a[1] - b[1]).map(([p]) => p), spot(to)];
  const panes: Flat[] = [T];
  const bars: Array<[Spot, Spot]> = [];
  for (let i = 0; i < m; i++) {
    const was = T[(i + m - 1) % m];
    panes.push([was, O[i], T[i]], [T[i], ...along(outer[i], i + 1 < m ? outer[i + 1] : outer[0] + round)]);
    bars.push([was, T[i]], [was, O[i]], [T[i], O[i]]);
  }
  return { panes, bars, studs: T };
}

/** An outline the middle can't see all of (a crescent): cut across, along rays from the middle. */
function sectors(line: Flat, want: number): Lattice {
  // Angles from straight up, so a crescent open below runs from one to the other without a break.
  const from = line.map(([x, y]) => Math.atan2(-x, y));
  const lo = Math.min(...from);
  const hi = Math.max(...from);
  const far = Math.max(...line.map(([x, y]) => Math.hypot(x, y)));
  const k = Math.max(3, Math.round(((hi - lo) * far) / want));
  const ray = (i: number): Spot => {
    const a = lerp(lo, hi, i / k);
    return [-Math.sin(a), Math.cos(a)];
  };
  const clip = (shape: Flat, keep: (p: Spot) => number): Flat => {
    const out: Flat = [];
    shape.forEach((p, i) => {
      const q = shape[(i + 1) % shape.length];
      const [a, c] = [keep(p), keep(q)];
      if (a >= 0) out.push(p);
      if (a >= 0 !== c >= 0) out.push([lerp(p[0], q[0], a / (a - c)), lerp(p[1], q[1], a / (a - c))]);
    });
    return out;
  };
  const panes: Flat[] = [];
  const bars: Array<[Spot, Spot]> = [];
  for (let i = 0; i < k; i++) {
    const [a, c] = [ray(i), ray(i + 1)];
    let shape = i > 0 ? clip(line, (p) => cross(a, p)) : line;
    if (i + 1 < k) shape = clip(shape, (p) => cross(p, c));
    // (Half planes, so what lies behind the middle comes with them.)
    const mid: Spot = [a[0] + c[0], a[1] + c[1]];
    shape = unspiked(clip(shape, (p) => p[0] * mid[0] + p[1] * mid[1]));
    if (shape.length < 3) continue;
    panes.push(shape);
    if (!i) continue;
    // Where the ray goes in and comes out.
    const hits = line.flatMap((p, j) => {
      const q = line[(j + 1) % line.length];
      const [s, t] = [cross(a, p), cross(a, q)];
      if (s >= 0 === t >= 0) return [];
      const u = s / (s - t);
      const d = lerp(p[0], q[0], u) * a[0] + lerp(p[1], q[1], u) * a[1];
      return d > 0 ? [d] : [];
    });
    if (hits.length > 1) bars.push([[a[0] * Math.min(...hits), a[1] * Math.min(...hits)], [a[0] * Math.max(...hits), a[1] * Math.max(...hits)]]);
  }
  return { panes, bars, studs: [] };
}

/** Without the spikes that cutting a bent shape leaves: out along the cut to the middle, where there's no shield, and back. */
function unspiked(shape: Flat): Flat {
  const out = [...shape];
  for (let i = 0; i < out.length && out.length > 2; ) {
    const [a, p, c] = [out[(i + out.length - 1) % out.length], out[i], out[(i + 1) % out.length]];
    const u: Spot = [p[0] - a[0], p[1] - a[1]];
    const v: Spot = [c[0] - p[0], c[1] - p[1]];
    const size = Math.hypot(...u) * Math.hypot(...v);
    if (size > 1e-9 && (Math.abs(cross(u, v)) > size * 1e-5 || u[0] * v[0] + u[1] * v[1] > 0)) i++;
    else {
      out.splice(i, 1);
      i = Math.max(0, i - 1);
    }
  }
  return out;
}

export interface Sheet {
  /** Where its middle lies, and how far its front and its back stand off that. */
  bow: (x: number, y: number) => number;
  front: number;
  back: number;
}
/** What the billet's stuffs stand for: the table and the outer panes, the bars, and the panes between. */
export const [PANE, LEAD, FACET] = [0, 1, 2];

/** Lay the panes and their bars, front and back. */
export function glaze(b: Billet, { panes, bars, studs }: Lattice, s: Sheet): void {
  for (const back of [false, true]) {
    const z = (x: number, y: number): number => s.bow(x, y) + (back ? -s.back : s.front);
    const up = back ? -1 : 1;
    panes.forEach((line, i) => {
      b.stuff = panes.length > 1 && studs.length && i % 2 ? FACET : PANE;
      const edge = line.flatMap((p, k) => {
        const q = line[(k + 1) % line.length];
        const steps = Math.max(1, Math.ceil(apart(p, q) / 0.06));
        return Array.from({ length: steps }, (_, j): Spot => [lerp(p[0], q[0], j / steps), lerp(p[1], q[1], j / steps)]);
      });
      const mid = centre(line);
      const wide = edge.reduce((sum, p) => sum + apart(p, mid), 0) / edge.length;
      // Its ground edge, where the light in the glass gathers, then the open face.
      const rings = [0, Math.min(0.3, 0.0085 / wide), ...(wide > 0.07 ? [0.55] : [])];
      const rows = rings.map((k, r) => {
        const row = edge.map(([x, y]) => {
          const [px, py] = [lerp(x, mid[0], k), lerp(y, mid[1], k)];
          return b.point(px, py, z(px, py), px, py, r ? 0 : 0.8);
        });
        return [...row, row[0]];
      });
      b.skin(rows, back);
      const last = rows[rows.length - 1];
      const heart = b.point(mid[0], mid[1], z(...mid), mid[0], mid[1], 0);
      for (let k = 0; k + 1 < last.length; k++) back ? b.tri(last[k + 1], last[k], heart) : b.tri(last[k], last[k + 1], heart);
    });
    b.stuff = LEAD;
    const w = 0.0042;
    const high = 0.0026;
    for (const [p, q] of bars) {
      const l = apart(p, q);
      if (l < 0.004) continue;
      const side: Spot = [(q[1] - p[1]) / l, -(q[0] - p[0]) / l];
      const steps = Math.max(1, Math.ceil(l / 0.06));
      b.skin(
        Array.from({ length: steps + 1 }, (_, j) => {
          const [x, y] = [lerp(p[0], q[0], j / steps), lerp(p[1], q[1], j / steps)];
          return ([[-1, -0.0008, 0], [-0.45, high, 0.62], [0.45, high, 0.62], [1, -0.0008, 0]] as const).map(([k, h, e]) => b.point(x + side[0] * k * w, y + side[1] * k * w, z(x, y) + up * h, k * w, (j / steps) * l, e));
        }),
        back,
      );
    }
    for (const [x, y] of studs) {
      const from = b.count;
      const r = 0.0082;
      turned(b, [[r, -0.001, 0], [r * 0.94, 0.0024, 0.5], [r * 0.5, 0.0046, 0.4], [0, 0.0052, 0.3]], { seg: 8 });
      const at = z(x, y);
      b.shift(from, (p) => p.set(x + p.x, y - up * p.z, at + up * p.y));
    }
  }
  b.stuff = PANE;
}

/** The middle of a pane by its area. */
function centre(line: Flat): Spot {
  let [area, cx, cy] = [0, 0, 0];
  line.forEach((p, i) => {
    const q = line[(i + 1) % line.length];
    const a = cross(p, q);
    area += a;
    cx += (p[0] + q[0]) * a;
    cy += (p[1] + q[1]) * a;
  });
  return Math.abs(area) < 1e-9 ? [line[0][0], line[0][1]] : [cx / (3 * area), cy / (3 * area)];
}
