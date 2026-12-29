/**
 * A blade, ground the way a real one is (docs/gear-finish.md): a honed edge, a hollow-ground bevel up to a shoulder, then
 * either a ridge down the middle or a fuller, the groove that lightens a sword; thinner towards the point, with a curved
 * tip and an unsharpened ricasso by the guard. It keeps the generator's length, width, taper and curve.
 */
import type { Billet } from './Billet';
import { clamp, lerp, ramp } from './shapes';

export interface BladeSpec {
  len: number;
  w: number;
  thick: number;
  /** The bevel's share of the half width. */
  bevel: number;
  /** The point's length (m), and how much narrower the blade is where it starts. */
  tip: number;
  taper: number;
  /** How far the point is set over, as a share of the length. */
  curve: number;
  /** Its outline, [along, width] in shares; none: straight. */
  pts?: Array<[number, number]>;
  /** The fuller: from and to along the blade (m), half its width, and its depth as a share of the half thickness. */
  groove?: { from: number; to: number; half: number; depth: number };
}

export interface BladeForm {
  /** Half the width at `y` metres up. */
  half: (y: number) => number;
  /** Where the middle line is at `y`. */
  mid: (y: number) => number;
  /** The surface's height off the middle plane at (x from the middle line, y). */
  z: (x: number, y: number) => number;
}

/** A blade's outline as a smooth function (0..1 along it), and its shape across. */
export function bladeForm(s: BladeSpec): BladeForm & { ricasso: number; turns: number[]; section: (y: number) => Array<[x: number, z: number, edge: number]> } {
  const L = s.len;
  const raw: Array<[number, number]> = s.pts && s.pts.length >= 2 ? s.pts : [[0, 1], [1 - s.tip / L, Math.max(0.05, 1 - s.taper)], [1, 0]];
  const pts = [...raw].sort((a, b) => a[0] - b[0]);
  const top = Math.max(...pts.map((p) => p[1]));
  const n = pts.length;
  const ricasso = n > 3 && pts[0][1] === pts[1][1] && pts[1][0] < 0.12 ? pts[1][0] : 0;
  // A monotone curve through the outline, except into the point, which is an arc.
  const d = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / (p[0] - pts[i][0] || 1e-9));
  const m = pts.map((_, i) => (i === 0 ? d[0] : i >= n - 2 ? d[Math.max(0, n - 3)] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  const pointed = pts[n - 1][1] < 0.02;
  const f = (t: number): number => {
    const x = clamp(t, 0, 1);
    let i = 0;
    while (i < n - 2 && x > pts[i + 1][0]) i++;
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const h = x1 - x0 || 1e-9;
    const u = (x - x0) / h;
    if (i === n - 2 && pointed) {
      // Into the point: carrying on the sides' own line at first, then drawn in.
      const lead = clamp(m[i] * h, -y0 * 0.6, y0 * 0.3);
      return Math.max(0, (y0 + lead * u) * (1 - u ** 2.1) ** 0.86);
    }
    const uu = u * u;
    const uuu = uu * u;
    const m1 = i === n - 2 ? d[i] : m[i + 1];
    return Math.max(0, (2 * uuu - 3 * uu + 1) * y0 + (uuu - 2 * uu + u) * h * m[i] + (-2 * uuu + 3 * uu) * y1 + (uuu - uu) * h * m1);
  };
  const half = (y: number): number => (s.w / 2) * f(y / L);
  const thick = (y: number): number => {
    const t = clamp(y / L, 0, 1);
    return (s.thick / 2) * (0.35 + (0.65 * f(t)) / top) * (1 - 0.26 * ramp(0.12, 1, t));
  };
  const blunt = (y: number): number => (ricasso ? 1 - ramp(ricasso * 0.86, ricasso * 1.5, y / L) : 0);
  const bevelAt = (y: number): number => lerp(clamp(s.bevel, 0.3, 0.72), 0.14, blunt(y));
  const g = s.groove;
  /** How much of the fuller there is here (it runs out at its end, and starts under the collar). */
  const grooved = (y: number): number => (g ? ramp(g.from - 0.004, g.from + 0.012, y) * (1 - ramp(g.to - Math.min(0.06, (g.to - g.from) * 0.3), g.to, y)) : 0);
  /** Half a section, from the edge in to the middle: [x, z, exposed]. */
  const section = (y: number): Array<[number, number, number]> => {
    const hw = half(y);
    const th = Math.max(1e-6, Math.min(thick(y), hw * 0.9));
    const k = bevelAt(y);
    const flat = blunt(y);
    const hone = Math.min(0.0016, hw * 0.16);
    const rim = lerp(0, th * 0.5, flat);
    const shoulder = hw * (1 - k);
    const c = grooved(y);
    const ridged = !g;
    const zs = ridged ? th * lerp(0.7, 0.96, flat) : th * 0.94;
    const lip = g ? Math.min(g.half * lerp(0.5, 1, c), shoulder * 0.86) : 0;
    const floor = g ? g.depth * c : 0;
    const cut = lerp(zs, rim, (hw - hone - shoulder) / Math.max(1e-9, hw - shoulder));
    const out: Array<[number, number, number]> = [
      [hw, rim, 1 - 0.4 * flat],
      [hw - hone, Math.max(cut, rim) + hone * 0.16 * (1 - flat), 0.72 - 0.3 * flat],
      [hw - hone * 2.1, lerp(zs, rim, (hw - hone * 2.1 - shoulder) / Math.max(1e-9, hw - shoulder)) - th * 0.02, 0],
      [lerp(shoulder, hw, 0.5), lerp(zs, rim, 0.5) - th * 0.09 * (1 - flat), 0],
      [shoulder, zs, 0.34],
    ];
    if (ridged) out.push([shoulder * 0.5, lerp(th, zs, 0.46), 0], [0, th, 0.4]);
    else
      out.push(
        [lerp(lip, shoulder, 0.55), th * 0.985, 0],
        [lip * 1.12, th, 0.12],
        [lip, th * (1 - 0.06 * floor), 0.5 * c],
        [lip * 0.74, th * (1 - 0.7 * floor), -0.5 * c],
        [lip * 0.36, th * (1 - 0.95 * floor), -0.45 * c],
        [0, th * (1 - floor), -0.35 * c],
      );
    return out;
  };
  const z = (x: number, y: number): number => {
    const p = section(y);
    const ax = Math.abs(x);
    for (let i = 1; i < p.length; i++) if (ax >= p[i][0]) return lerp(p[i][1], p[i - 1][1], (ax - p[i][0]) / Math.max(1e-9, p[i - 1][0] - p[i][0]));
    return p[p.length - 1][1];
  };
  return { half, mid: (y) => s.curve * L * clamp(y / L, 0, 1) ** 2, z, ricasso, turns: pts.map((p) => p[0]), section };
}

/** Lay a blade on a billet: its base at y = 0, its point up. The floor of its fuller is the billet's second stuff. */
export function blade(b: Billet, s: BladeSpec, rows = 30): BladeForm {
  const f = bladeForm(s);
  const L = s.len;
  // Rows where the outline or the fuller turns, close together at the point.
  const ys = new Set<number>();
  for (let i = 0; i <= rows; i++) ys.add(i / rows);
  for (const t of [0.965, 0.982, 0.993]) ys.add(t);
  if (f.ricasso) for (const k of [0.86, 1, 1.12, 1.25, 1.38, 1.5]) ys.add(f.ricasso * k);
  if (s.groove) for (const y of [s.groove.from - 0.004, s.groove.from + 0.004, s.groove.from + 0.012, s.groove.to - 0.03, s.groove.to - 0.015, s.groove.to]) ys.add(clamp(y / L, 0, 1));
  for (const t of f.turns) ys.add(t);
  const list = [...ys].sort((a, c) => a - c).filter((t, i, all) => i === 0 || i === all.length - 1 || t - all[i - 1] > 0.0022);
  const front: number[][] = [];
  const back: number[][] = [];
  const right: number[][] = [];
  const left: number[][] = [];
  for (const t of list) {
    const y = t * L;
    const x0 = f.mid(y);
    const sec = f.section(y);
    const F: number[] = [];
    const B: number[] = [];
    // Left edge, in to the middle, out to the right edge; the back the same, seen from behind.
    const across = [...sec.map(([x, z, e]): [number, number, number] => [-x, z, e]), ...sec.slice(0, -1).reverse()];
    for (const [x, z, e] of across) {
      b.stuff = e < -0.1 ? 1 : 0; // down in the fuller, which keeps its own darker colour
      F.push(b.point(x0 + x, y, z, x, y, e));
      B.push(b.point(x0 - x, y, -z, x + 0.05, y, e));
    }
    b.stuff = 0;
    front.push(F);
    back.push(B);
    const [hw, rim, e] = sec[0];
    right.push([b.point(x0 + hw, y, rim, 0, y, e), b.point(x0 + hw, y, -rim, rim * 2, y, e)]);
    left.push([b.point(x0 - hw, y, -rim, 0, y, e), b.point(x0 - hw, y, rim, rim * 2, y, e)]);
  }
  b.skin(front);
  b.skin(back);
  b.skin(right);
  b.skin(left);
  return f;
}

/**
 * A blade of stone (ironglass): struck, not ground, so each face is a run of flat facets, no two alike, meeting on a
 * wandering ridge. `rnd` gives the same facets every time for the same piece; `lit`: the light its ridge has of its own.
 */
export function knapped(b: Billet, s: BladeSpec, rnd: () => number, rows = 9, lit = 0.12): BladeForm {
  const f = bladeForm({ ...s, groove: undefined });
  const L = s.len;
  const ts = Array.from({ length: rows + 1 }, (_, i) => (i === 0 ? 0 : i === rows ? 1 : (i + (rnd() - 0.5) * 0.55) / rows));
  const faces = [1, -1].map(() => ts.map(() => [(rnd() - 0.5) * 0.34, 0.3 + rnd() * 0.3, 0.3 + rnd() * 0.3, 0.86 + rnd() * 0.14]));
  const nicks = ts.map((_, i) => (i === 0 || i === rows ? [1, 1] : [0.94 + rnd() * 0.08, 0.94 + rnd() * 0.08]));
  [1, -1].forEach((side, k) => {
    const lay = ts.map((t, i) => {
      const y = t * L;
      const hw = f.half(y);
      const th = Math.min(hw * 0.9, (s.thick / 2) * (0.4 + 0.6 * clamp(hw / (s.w / 2), 0, 1)) * faces[k][i][3] * 1.15);
      const [ridge, a, c] = faces[k][i];
      const x0 = f.mid(y);
      // Left edge, a facet's corner, the ridge, a facet's corner, right edge.
      const pts: Array<[number, number, number]> = [
        [-hw * nicks[i][0], 0, 0.75],
        [-hw * (1 - a * 0.9), th * 0.62, 0.1],
        [hw * ridge, th, 0.3],
        [hw * (1 - c * 0.9), th * 0.62, 0.1],
        [hw * nicks[i][1], 0, 0.75],
      ];
      return pts.map(([x, z, e]) => b.point(x0 + x, y, side * z, x, y, e, lit * (z / Math.max(1e-6, th))));
    });
    for (let r = 0; r + 1 < lay.length; r++)
      for (let c = 0; c + 1 < 5; c++) {
        const p = [lay[r][c], lay[r][c + 1], lay[r + 1][c + 1], lay[r + 1][c]];
        if (side < 0) p.reverse();
        // Split along either diagonal, so the facets lean both ways.
        if ((r + c + k) % 2) (b.tri(p[0], p[1], p[2]), b.tri(p[0], p[2], p[3]));
        else (b.tri(p[1], p[2], p[3]), b.tri(p[1], p[3], p[0]));
      }
  });
  return f;
}

type Spot = [x: number, y: number];
/** The part of a convex shape where `keep` isn't below 0. */
function cut(shape: Spot[], keep: (p: Spot) => number): Spot[] {
  const out: Spot[] = [];
  shape.forEach((p, i) => {
    const q = shape[(i + 1) % shape.length];
    const a = keep(p);
    const c = keep(q);
    if (a >= 0) out.push(p);
    if (a >= 0 !== c >= 0) out.push([lerp(p[0], q[0], a / (a - c)), lerp(p[1], q[1], a / (a - c))]);
  });
  return out;
}

/**
 * A blade of mirror glass (ironglass), cut as a crystal grows: few faces, each dead flat, with hard edges between them. Its
 * outline is a run of straight sides, turning where the recipe's turns but a little higher on one side than the other; from
 * every side the same bevel climbs to one broad middle face, which ends in a point of its own where the bevels meet.
 */
export function prism(b: Billet, s: BladeSpec, rnd: () => number): BladeForm {
  const f = bladeForm({ ...s, groove: undefined });
  const L = s.len;
  const lean = (0.024 + rnd() * 0.014) * (rnd() < 0.5 ? 1 : -1);
  const inner = f.turns.filter((t) => t > 0.05 && t < 0.95);
  if (!inner.length) inner.push(0.35, 0.82);
  const side = (k: 1 | -1): Spot[] => [0, ...inner.map((t, i) => t + k * lean * (i % 2 ? -1 : 1) * Math.min(1, (1 - t) * 3))].map((t): Spot => [f.mid(t * L) + k * f.half(t * L), t * L]);
  const outline: Spot[] = [...side(1), [f.mid(L), L], ...side(-1).reverse()];
  // Struck off square: a side that turns inward would break the bevels' run.
  for (let i = 0; i < outline.length; i++) {
    const [p, q, r] = [outline.at(i - 1)!, outline[i], outline[(i + 1) % outline.length]];
    if ((q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]) <= 0) outline.splice(i, 1), (i = -1);
  }
  // How far in from each side a spot is. (Not from the blade's root, which is in its guard.)
  const from = outline.slice(0, -1).map((p, i) => {
    const q = outline[i + 1];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return (at: Spot): number => ((q[0] - p[0]) * (at[1] - p[1]) - (q[1] - p[1]) * (at[0] - p[0])) / l;
  });
  const wide = Math.max(...outline.map(([x, y]) => Math.abs(x - f.mid(y))));
  const top = s.thick / 2;
  const bevel = wide * clamp(s.bevel, 0.3, 0.72) * 0.88;
  const hone = Math.min(0.0016, wide * 0.09);
  const step = Math.min(top * 0.3, hone * 1.1);
  const height = (d: number): number => (d < hone ? (d / hone) * step : lerp(step, top, clamp((d - hone) / (bevel - hone), 0, 1)));
  const lay = (shape: Spot[], deep: (p: Spot) => number, bright: (d: number) => number): void => {
    if (shape.length < 3) return;
    for (const face of [1, -1]) {
      const ring = shape.map((p) => b.point(p[0], p[1], face * height(deep(p)), p[0], p[1], bright(deep(p))));
      if (face < 0) ring.reverse();
      for (let i = 1; i + 1 < ring.length; i++) b.tri(ring[0], ring[i], ring[i + 1]);
    }
  };
  from.forEach((d, i) => {
    // What's nearer to this side than to any other.
    const mine = from.reduce((shape, e, j) => (i === j ? shape : cut(shape, (p) => e(p) - d(p))), outline);
    lay(cut(mine, (p) => hone - d(p)), d, (x) => 1 - 0.5 * (x / hone));
    lay(cut(cut(mine, (p) => d(p) - hone), (p) => bevel - d(p)), d, () => 0);
  });
  lay(
    from.reduce((shape, d) => cut(shape, (p) => d(p) - bevel), outline),
    () => bevel,
    () => 0,
  );
  return f;
}
