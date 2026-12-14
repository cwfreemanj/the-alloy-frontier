/**
 * Rivers (world plan stage 4, docs/rivers.md): flowing water on the surface. Pure geometry, so the ground, the walkable
 * area, the colliders, the planners and the server all agree.
 *
 * A river is a line of knots, each with the water's half-width, its surface height (falling downstream) and how deep the
 * middle is. The line is smoothed and sampled about every 1.5 m, and everything else asks for the nearest sample:
 * - the ground is carved into a channel with shallow edges, a low bank and valley walls (`carveRivers`, applied to
 *   `terrainHeight`'s result);
 * - below the falls, the banks are walkable (`riverWalkSdf`, part of `playableSdf`);
 * - the deep middle blocks (`addRiverColliders`), except where a bridge, a jetty or a ford's stepping stones cross it;
 * - planners keep what they place off the water (`waterSdf`).
 */
import type { Vec2 } from '@alloy/game-rules';
import type { ColliderWorld } from './Colliders';
import { distXZ } from './geometry2d';
import { smoothstep } from './noise';

export interface RiverKnot {
  x: number;
  z: number;
  /** Half-width of the water. */
  w: number;
  /** Height of the water's surface. */
  level: number;
  /** How deep the middle is (metres below the surface). */
  depth: number;
}

export type CrossingKind = 'bridge' | 'ford' | 'jetty';

/** Where something crosses the river, or reaches out over it. Placed at the river's nearest point to `near`. */
export interface CrossingSpec {
  kind: CrossingKind;
  near: Vec2;
  /** A jetty's bank: +1 to the left of the flow, -1 to the right. */
  side?: 1 | -1;
}

export interface RiverCrossing {
  kind: CrossingKind;
  /** The middle of the deck (or of the line of stones). */
  x: number;
  z: number;
  /** Direction of the long axis (across the river; out over the water for a jetty), as a bearing atan2(dx, dz). */
  yaw: number;
  /** Half its length along that axis, and half its width. */
  half: number;
  width: number;
  /** Height of the deck, or of the stones' tops. */
  top: number;
  /** The water's surface there. */
  level: number;
}

export interface RiverDef {
  id: string;
  /** Upstream first. */
  knots: RiverKnot[];
  /** Up to here (metres along) the river comes down falls in a cleft; its banks are walkable below. */
  walkFrom: number;
  crossings: CrossingSpec[];
  /** Where the water froths (the foot of the falls, rapids): mist, and the river sounds louder. */
  rapids: Vec2[];
}

const K = (x: number, z: number, w: number, level: number, depth = 1.5): RiverKnot => ({ x, z, w, level, depth });

/**
 * The river of the first area: it comes down falls out of the ridge north of the West gate, passes under the bridge on
 * the Ashfall road, and runs round the village's south-west below the palisade (the riverfront, with a jetty). Past the
 * Thornveil road's start it keeps west of the Deepwood's zones, in a valley of its own, crosses the trail to the Canopy
 * Ruin at a ford with stepping stones, and ends in a mere just west of the Sunken Grove (where, they say, it sinks
 * into the ground and wells up again in the grove's still pool).
 *
 * It is routed round everything the frontier plan places (ore sites, herbs, enemies, chests, ruins: frontier
 * layout.ts), so none of it moves or is renumbered: saves refer to their ids.
 */
export const RIVER_DEFS: RiverDef[] = [
  {
    id: 'river',
    knots: [
      // Falls: from a cleft high in the ridge down to a plunge pool. Since the hills came down by half (PR #178) the
      // ridge here tops out under 12 m, so the falls start just below its crest, set into the ground all the way down
      // (14 Dec 2026, the creative director: the top of the falls hung in the air above the hill).
      K(44.15, 27.5, 1.4, 9.4, 0.4),
      K(43.8, 24.5, 1.7, 6.8, 0.45),
      K(43.2, 20, 2.1, 2.8, 0.5),
      K(42.7, 16.5, 2.8, -1.4, 1.6),
      // Past the West gate, under the bridge, the riverfront.
      K(41.95, 11, 3, -1.71),
      K(41.6, 4.4, 3, -2.3),
      K(40.6, -2.2, 3.2, -2.53),
      K(38.6, -9.4, 3, -2.56),
      // Round the village's south-west, below the palisade.
      K(35.1, -17.9, 3, -2.59),
      K(30.3, -26, 3, -2.62),
      K(23.9, -32, 3, -2.65),
      K(16.1, -36.4, 3, -2.95),
      K(9.0, -40.6, 3.1, -3.1),
      // West of Briar Gate and Thornveil Deep, in its own valley.
      K(12.5, -49, 3.2, -3.12),
      K(15, -60, 3.3, -3.14),
      K(18.5, -71, 3.3, -3.48),
      K(26.5, -80, 3.3, -3.88),
      K(32.5, -89, 3.4, -3.91),
      // The ford where the trail to the Canopy Ruin crosses: wide and shallow.
      K(34.5, -99.4, 4.2, -3.94, 0.32),
      K(33, -110, 3.3, -3.99),
      // A run of rapids, and the mere by the Sunken Grove.
      K(28.5, -119.5, 3.1, -4.7, 1.0),
      K(24.5, -127.5, 3.6, -5.2, 1.3),
      K(21.8, -135, 5.5, -5.4, 1.9),
    ],
    walkFrom: 11.5,
    crossings: [
      { kind: 'bridge', near: { x: 41.6, z: 4.6 } },
      { kind: 'jetty', near: { x: 40.4, z: -3.6 }, side: -1 },
      { kind: 'ford', near: { x: 34.5, z: -99.4 } },
    ],
    rapids: [
      { x: 42.7, z: 16.8 },
      { x: 26.6, z: -123.5 },
    ],
  },
];

// ---------------------------------------------------------------- shape of the channel

/** The bank rises this far above the water, over `SHORE` metres from the water's edge. */
export const BANK_RISE = 0.3;
const SHORE = 1.2;
/** Flat bank beyond the shore before the valley walls start. */
const BANK = 1.6;
/** Rise of the valley walls per metre. */
const WALL = 1.3;
/** Beyond this distance from the middle the ground is left alone. */
const REACH = 36;
/** Water deeper than this, with feet under the surface, is deep: it can't be waded. */
export const DEEP = 0.75;
/** How far from the middle the water is DEEP or deeper, as a share of the half-width (where the middle is depth deep). */
const deepShare = (depth: number) => Math.sqrt(Math.max(0, 1 - DEEP / depth));
/** A stretch with a middle shallower than this blocks nowhere (falls, fords, rapids). */
const BLOCK_DEPTH = 1.3;
/** Heights above the water: a bridge's deck, a jetty's, a stepping stone's top. */
const DECK = { bridge: 0.55, jetty: 0.45, ford: 0.1 } as const;

// ---------------------------------------------------------------- sampling

interface Sample {
  x: number;
  z: number;
  /** Metres along. */
  s: number;
  w: number;
  level: number;
  depth: number;
  /** Flow direction (unit). */
  tx: number;
  tz: number;
}

export interface River extends RiverDef {
  samples: Sample[];
  length: number;
  crossingsAt: RiverCrossing[];
}

const STEP = 1.5;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Catmull-Rom through the knots, every ~1.5 m; width, level and depth eased linearly between knots. */
function sampleRiver(knots: RiverKnot[]): Sample[] {
  const n = knots.length;
  const at = (i: number): RiverKnot => {
    if (i < 0) return { ...knots[0], x: 2 * knots[0].x - knots[1].x, z: 2 * knots[0].z - knots[1].z };
    if (i >= n) return { ...knots[n - 1], x: 2 * knots[n - 1].x - knots[n - 2].x, z: 2 * knots[n - 1].z - knots[n - 2].z };
    return knots[i];
  };
  const pts: Sample[] = [];
  for (let i = 0; i < n - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const steps = Math.max(2, Math.ceil(distXZ(p2.x - p1.x, p2.z - p1.z) / STEP));
    for (let k = 0; k < steps + (i === n - 2 ? 1 : 0); k++) {
      const t = k / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      pts.push({ x: cr(p0.x, p1.x, p2.x, p3.x), z: cr(p0.z, p1.z, p2.z, p3.z), s: 0, w: lerp(p1.w, p2.w, t), level: lerp(p1.level, p2.level, t), depth: lerp(p1.depth, p2.depth, t), tx: 0, tz: 0 });
    }
  }
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i) s += distXZ(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    pts[i].s = s;
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const L = distXZ(b.x - a.x, b.z - a.z) || 1;
    pts[i].tx = (b.x - a.x) / L;
    pts[i].tz = (b.z - a.z) / L;
  }
  return pts;
}

// ---------------------------------------------------------------- the nearest point of a river

export interface RiverHere {
  river: River;
  /** Distance from the middle of the river. */
  d: number;
  /** Metres along it. */
  s: number;
  /** Half-width of the water, its surface height and the middle's depth there. */
  w: number;
  level: number;
  depth: number;
  /** The nearest point of the middle line, and the flow direction there. */
  x: number;
  z: number;
  tx: number;
  tz: number;
  /** +1 to the left of the flow, -1 to the right. */
  side: 1 | -1;
}

const CELL = 4;
const grid = new Map<number, Array<[River, number]>>();
const cellAt = (gx: number, gz: number): number => (gx + 1024) * 2048 + gz + 1024;
let box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };

/** How far a point is from one stretch of a river (squared): enough to tell which is nearest. */
function farFrom(r: River, i: number, p: Vec2): number {
  const a = r.samples[i];
  const b = r.samples[i + 1];
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.z - a.z) * ez) / (ex * ex + ez * ez || 1)));
  const dx = p.x - (a.x + ex * t);
  const dz = p.z - (a.z + ez * t);
  return dx * dx + dz * dz;
}

function nearestOn(r: River, i: number, p: Vec2): RiverHere {
  const a = r.samples[i];
  const b = r.samples[i + 1];
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const L2 = ex * ex + ez * ez || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.z - a.z) * ez) / L2));
  const x = a.x + ex * t;
  const z = a.z + ez * t;
  const tx = lerp(a.tx, b.tx, t);
  const tz = lerp(a.tz, b.tz, t);
  return {
    river: r,
    d: distXZ(p.x - x, p.z - z),
    s: lerp(a.s, b.s, t),
    w: lerp(a.w, b.w, t),
    level: lerp(a.level, b.level, t),
    depth: lerp(a.depth, b.depth, t),
    x,
    z,
    tx,
    tz,
    // Left of the flow is along (-tz, tx).
    side: tx * (p.z - z) - tz * (p.x - x) > 0 ? 1 : -1,
  };
}

let lastX = NaN;
let lastZ = NaN;
let lastHere: RiverHere | null = null;
/**
 * The nearest river within reach of a point (its middle line, width, level and depth there), or null. The answer is
 * shared with whoever asks about the same point next (the ground asks two or three times), so it's only to be read.
 */
export function riverAt(p: Vec2): Readonly<RiverHere> | null {
  if (p.x < box.minX || p.x > box.maxX || p.z < box.minZ || p.z > box.maxZ) return null;
  if (p.x !== lastX || p.z !== lastZ) {
    lastHere = look(p);
    lastX = p.x;
    lastZ = p.z;
  }
  return lastHere;
}

function look(p: Vec2): RiverHere | null {
  const list = grid.get(cellAt(Math.floor(p.x / CELL), Math.floor(p.z / CELL)));
  if (!list) return null;
  let best = list[0];
  let least = Infinity;
  for (const s of list) {
    const d2 = farFrom(s[0], s[1], p);
    if (d2 < least) {
      least = d2;
      best = s;
    }
  }
  return least < REACH * REACH ? nearestOn(best[0], best[1], p) : null;
}

function placeCrossing(r: River, c: CrossingSpec): RiverCrossing {
  let best = r.samples[0];
  for (const q of r.samples) if (distXZ(q.x - c.near.x, q.z - c.near.z) < distXZ(best.x - c.near.x, best.z - c.near.z)) best = q;
  // Across the river: the left-hand normal of the flow.
  const nx = -best.tz;
  const nz = best.tx;
  if (c.kind === 'jetty') {
    const side = c.side ?? 1;
    // From the bank out to a third of the way across.
    const from = best.w + SHORE + 0.4;
    const to = best.w * 0.3;
    const mid = (from + to) / 2;
    return { kind: 'jetty', x: best.x + nx * side * mid, z: best.z + nz * side * mid, yaw: Math.atan2(-nx * side, -nz * side), half: (from - to) / 2, width: 0.85, top: best.level + DECK.jetty, level: best.level };
  }
  const half = c.kind === 'bridge' ? best.w + SHORE + 1.3 : best.w + 0.4;
  return { kind: c.kind, x: best.x, z: best.z, yaw: Math.atan2(nx, nz), half, width: c.kind === 'bridge' ? 1.7 : 0.5, top: best.level + DECK[c.kind], level: best.level };
}

export const RIVERS: River[] = RIVER_DEFS.map((d) => {
  const samples = sampleRiver(d.knots);
  const r: River = { ...d, samples, length: samples[samples.length - 1].s, crossingsAt: [] };
  r.crossingsAt = d.crossings.map((c) => placeCrossing(r, c));
  return r;
});

for (const r of RIVERS) {
  for (let i = 0; i < r.samples.length - 1; i++) {
    const a = r.samples[i];
    const b = r.samples[i + 1];
    const minX = Math.min(a.x, b.x) - REACH;
    const maxX = Math.max(a.x, b.x) + REACH;
    const minZ = Math.min(a.z, b.z) - REACH;
    const maxZ = Math.max(a.z, b.z) + REACH;
    box = { minX: Math.min(box.minX, minX), maxX: Math.max(box.maxX, maxX), minZ: Math.min(box.minZ, minZ), maxZ: Math.max(box.maxZ, maxZ) };
    for (let gx = Math.floor(minX / CELL); gx <= Math.floor(maxX / CELL); gx++)
      for (let gz = Math.floor(minZ / CELL); gz <= Math.floor(maxZ / CELL); gz++) {
        const k = cellAt(gx, gz);
        let list = grid.get(k);
        if (!list) grid.set(k, (list = []));
        list.push([r, i]);
      }
  }
}
// Keep only the stretches that can be the nearest somewhere in a square: those no farther from its middle than the
// nearest one, give or take the way from its middle to a corner, twice.
for (const [k, list] of grid) {
  const mid = { x: (Math.floor(k / 2048) - 1024 + 0.5) * CELL, z: ((k % 2048) - 1024 + 0.5) * CELL };
  const far = list.map(([r, i]) => Math.sqrt(farFrom(r, i, mid)));
  const reach = Math.min(...far) + CELL * Math.SQRT2 + 1e-6;
  grid.set(k, list.filter((_, n) => far[n] <= reach));
}

// ---------------------------------------------------------------- the ground, the water and walking

/** The river's own ground at a point: the channel (shallow at its edges), the shore, a flat bank, then valley walls. */
function channel(h: RiverHere): number {
  const { d, w, level, depth } = h;
  if (d < w) return level - depth * (1 - (d / w) ** 2);
  if (d < w + SHORE) return level + BANK_RISE * smoothstep(w, w + SHORE, d);
  return level + BANK_RISE + Math.max(0, d - (w + SHORE + BANK)) * WALL + smoothstep(REACH - 8, REACH, d) * 400;
}

/** A smooth minimum (k: how far apart a and b still blend). */
function smin(a: number, b: number, k: number): number {
  if (k < 1e-3) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** The ground with the rivers cut into it: never higher than it was, and never higher than the river's own shape. */
export function carveRivers(x: number, z: number, ground: number): number {
  const h = riverAt({ x, z });
  if (!h) return ground;
  // A hard minimum at the water and the shore (so the banks never sink under the surface), softening further out.
  return smin(ground, channel(h), 0.8 * smoothstep(h.w + SHORE, h.w + SHORE + 1.5, h.d));
}

/** Signed distance from the water's edge (negative in the water); Infinity far from any river. */
export function waterSdf(p: Vec2): number {
  const h = riverAt(p);
  return h ? h.d - h.w : Infinity;
}

/** How deep the water is at a point (0 out of it). */
export function waterDepth(h: RiverHere): number {
  return h.d < h.w ? h.depth * (1 - (h.d / h.w) ** 2) : 0;
}

/**
 * Is a point in water too deep to wade (with the feet at `y`, if given, under its surface)? A bridge or a jetty over it
 * has feet above the surface, so it isn't.
 */
export function inDeepWater(p: Vec2, y?: number): boolean {
  const h = riverAt(p);
  if (!h || waterDepth(h) < DEEP || h.depth < BLOCK_DEPTH) return false;
  return y === undefined || y < h.level - 0.25;
}

/**
 * A point out of the deep water, on the nearer bank (or the point itself if it isn't in deep water): where someone saved
 * where the river now runs starts.
 */
export function outOfRiver(p: Vec2): Vec2 {
  const h = riverAt(p);
  if (!h || !inDeepWater(p)) return { x: p.x, z: p.z };
  const d = h.w + SHORE + 0.8;
  return { x: h.x - h.tz * h.side * d, z: h.z + h.tx * h.side * d };
}

/**
 * Signed distance from the river's valley below the falls (negative inside): its water and walkable banks. The hills
 * rise from its edge as they do from a path's (Terrain.ts), and it is part of the playable area. It fades out, without
 * a step, towards the falls and at the edge of the river's reach; Infinity beyond.
 */
export function riverWalkSdf(p: Vec2): number {
  const h = riverAt(p);
  if (!h) return Infinity;
  const fade = smoothstep(h.river.walkFrom, h.river.walkFrom - 6, h.s) + smoothstep(REACH - 12, REACH, h.d);
  return h.d - (h.w + SHORE + BANK + 1.5) + fade * 150;
}

/** Every crossing of every river. */
export const RIVER_CROSSINGS: RiverCrossing[] = RIVERS.flatMap((r) => r.crossingsAt);

/** A crossing's long axis and its normal, as unit vectors (x, z). */
export function crossingAxes(c: RiverCrossing): { ux: number; uz: number; vx: number; vz: number } {
  const ux = Math.sin(c.yaw);
  const uz = Math.cos(c.yaw);
  return { ux, uz, vx: uz, vz: -ux };
}

/** The stepping stones of a ford, bank to bank. */
export function fordStones(c: RiverCrossing): Vec2[] {
  const { ux, uz } = crossingAxes(c);
  const n = Math.max(3, Math.round((c.half * 2) / 1.05));
  return Array.from({ length: n }, (_, i) => {
    const t = -c.half + ((i + 0.5) * (c.half * 2)) / n;
    // A little off the line, as stones are.
    const off = ((i * 7919) % 5) * 0.09 - 0.18;
    return { x: c.x + ux * t - uz * off, z: c.z + uz * t + ux * off };
  });
}

/**
 * The rivers' colliders: the deep middle (low, so a deck over it isn't stopped, but anyone wading is), and the walkable
 * decks of bridges and jetties, a bridge's rails, and a ford's stepping stones.
 */
export function addRiverColliders(world: ColliderWorld): ColliderWorld {
  for (const r of RIVERS) {
    const S = r.samples;
    for (let i = 0; i < S.length - 1; i++) {
      const a = S[i];
      const b = S[i + 1];
      if (Math.min(a.depth, b.depth) < BLOCK_DEPTH) continue;
      const L = distXZ(b.x - a.x, b.z - a.z) || 1;
      const tx = (b.x - a.x) / L;
      const tz = (b.z - a.z) / L;
      world.add({ type: 'obb', x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, hw: L / 2 + 0.3, hd: Math.max(a.w, b.w) * deepShare(Math.max(a.depth, b.depth)), cos: tx, sin: -tz, top: Math.max(a.level, b.level) + 0.15 });
    }
    const end = S[S.length - 1];
    if (end.depth >= BLOCK_DEPTH) world.add({ type: 'circle', x: end.x, z: end.z, r: end.w * deepShare(end.depth), top: end.level + 0.15 });
    for (const c of r.crossingsAt) {
      const { ux, uz, vx, vz } = crossingAxes(c);
      if (c.kind === 'ford') {
        for (const p of fordStones(c)) world.add({ type: 'circle', x: p.x, z: p.z, r: 0.42, top: c.top, walk: true });
        continue;
      }
      // The deck: its long axis is the obb's local x (world = Ry(yaw) * local, so local x is (cos, -sin)).
      world.add({ type: 'obb', x: c.x, z: c.z, hw: c.half, hd: c.width, cos: ux, sin: -uz, top: c.top, walk: true });
      if (c.kind === 'bridge')
        for (const side of [-1, 1])
          world.add({ type: 'obb', x: c.x + vx * side * (c.width - 0.08), z: c.z + vz * side * (c.width - 0.08), hw: c.half - 1.4, hd: 0.08, cos: ux, sin: -uz, top: c.top + 1.0, bottom: c.top - 0.2 });
    }
  }
  return world;
}

/** The river's samples, for drawing it (the middle line, half-width, level and depth every ~1.5 m). */
export function riverSamples(r: River): ReadonlyArray<Readonly<Sample>> {
  return r.samples;
}

export { STEP as RIVER_STEP };
