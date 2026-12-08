/**
 * The shapes behind the combat effects (docs/combat-effects.md): lightning paths and the branching burn lightning leaves.
 * Plain numbers, no drawing, so they can be tested and seeded.
 */

/** A small seeded random (mulberry32): the same seed, the same shapes. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface BoltOptions {
  /** Points along it, ends included (at least 2). */
  points: number;
  /** How far it strays from the straight line, as a share of its length. */
  jag: number;
  rnd?: () => number;
}

/**
 * A jagged line from a to b, as x, y, z triples (`points` of them). Each point strays from the straight line by at most
 * `jag` × the length, sideways only, and less towards the ends, so the bolt starts and ends exactly where it should.
 */
export function boltPath(ax: number, ay: number, az: number, bx: number, by: number, bz: number, o: BoltOptions): number[] {
  const rnd = o.rnd ?? Math.random;
  const n = Math.max(2, Math.floor(o.points));
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len = Math.hypot(dx, dy, dz) || 1e-6;
  // Two directions across the line.
  let ux = -dz;
  let uy = 0;
  let uz = dx;
  let ul = Math.hypot(ux, uy, uz);
  if (ul < 1e-6) {
    ux = 1;
    uy = 0;
    uz = 0;
    ul = 1;
  }
  ux /= ul;
  uy /= ul;
  uz /= ul;
  const vx = (dy * uz - dz * uy) / len;
  const vy = (dz * ux - dx * uz) / len;
  const vz = (dx * uy - dy * ux) / len;
  const out: number[] = [];
  // A random walk across the line, pulled back to it at both ends.
  let su = 0;
  let sv = 0;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    if (i > 0 && i < n - 1) {
      su += (rnd() - 0.5) * 2 * o.jag * len * 0.6;
      sv += (rnd() - 0.5) * 2 * o.jag * len * 0.6;
    }
    const envelope = Math.sin(Math.PI * t); // 0 at the ends
    const lim = o.jag * len;
    const cu = Math.max(-lim, Math.min(lim, su)) * envelope;
    const cv = Math.max(-lim, Math.min(lim, sv)) * envelope;
    out.push(ax + dx * t + ux * cu + vx * cv, ay + dy * t + uy * cu + vy * cv, az + dz * t + uz * cu + vz * cv);
  }
  return out;
}

/**
 * A bolt with forks: the main path, then `forks` shorter paths that leave it part-way and die out. Every path is a list
 * of x, y, z triples.
 */
export function forkedBolt(ax: number, ay: number, az: number, bx: number, by: number, bz: number, o: BoltOptions & { forks: number }): number[][] {
  const rnd = o.rnd ?? Math.random;
  const main = boltPath(ax, ay, az, bx, by, bz, o);
  const paths = [main];
  const n = main.length / 3;
  const len = Math.hypot(bx - ax, by - ay, bz - az);
  for (let f = 0; f < o.forks; f++) {
    const i = 1 + Math.floor(rnd() * Math.max(1, n - 3));
    const sx = main[i * 3];
    const sy = main[i * 3 + 1];
    const sz = main[i * 3 + 2];
    // Onward and aside: the rest of the way, turned, shortened.
    const rest = 1 - i / (n - 1);
    const reach = len * rest * (0.35 + rnd() * 0.3);
    let ex = bx - sx + (rnd() - 0.5) * len * 0.8;
    let ey = by - sy + (rnd() - 0.5) * len * 0.3;
    let ez = bz - sz + (rnd() - 0.5) * len * 0.8;
    const el = Math.hypot(ex, ey, ez) || 1;
    ex = (ex / el) * reach;
    ey = (ey / el) * reach;
    ez = (ez / el) * reach;
    paths.push(boltPath(sx, sy, sz, sx + ex, sy + ey, sz + ez, { points: Math.max(3, Math.round(o.points * 0.5)), jag: o.jag * 1.2, rnd }));
  }
  return paths;
}

/** One stroke of a burn: from (x0, y0) to (x1, y1) in a disc of radius 1, `w` wide (as a share of the radius). */
export interface Stroke {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  w: number;
}

/**
 * The branching burn lightning leaves on the ground (a Lichtenberg figure): arms out from the middle that fork and thin
 * as they go. Everything stays inside the unit disc.
 */
export function lichtenberg(rnd: () => number, arms = 9, steps = 9): Stroke[] {
  const out: Stroke[] = [];
  const grow = (x: number, y: number, ang: number, w: number, left: number, depth: number): void => {
    for (let s = 0; s < left; s++) {
      const step = 0.06 + rnd() * 0.05;
      ang += (rnd() - 0.5) * 0.9;
      let nx = x + Math.cos(ang) * step;
      let ny = y + Math.sin(ang) * step;
      const r = Math.hypot(nx, ny);
      if (r > 0.97) {
        nx = (nx / r) * 0.97;
        ny = (ny / r) * 0.97;
      }
      out.push({ x0: x, y0: y, x1: nx, y1: ny, w });
      x = nx;
      y = ny;
      w *= 0.86;
      if (r > 0.95 || w < 0.003) return;
      if (depth < 3 && rnd() < 0.28) grow(x, y, ang + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.6), w * 0.75, Math.ceil((left - s) * 0.7), depth + 1);
    }
  };
  for (let a = 0; a < arms; a++) {
    const ang = (a / arms) * Math.PI * 2 + (rnd() - 0.5) * 0.5;
    grow(Math.cos(ang) * 0.05, Math.sin(ang) * 0.05, ang, 0.035 + rnd() * 0.015, steps + Math.floor(rnd() * 4), 0);
  }
  return out;
}
