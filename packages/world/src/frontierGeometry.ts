/**
 * The shape of the three new paths out of Emberhold (docs/frontier-systems.md, stage 2): each path's
 * line, its three zones, its side trails to ledges and hollows, and how far the ground drifts up or
 * down along it. Pure geometry, so the terrain, colliders and the server all agree; what grows,
 * lives and drops there is in @alloy/frontier.
 *
 * The numbers are the Model Workshop's (frontier.js), unchanged.
 */
import type { Vec2 } from '@alloy/game-rules';
import { distToSegment, distXZ } from './geometry2d';

export interface FrontierZoneGeom {
  id: string;
  name: string;
  center: Vec2;
  radius: number;
  /** 1 near the gate .. 3 at the bottom. */
  depth: number;
  /** Enemy levels in the zone. */
  level: [number, number];
  blurb: string;
  biome: string;
}

export interface FrontierTrailGeom {
  id: string;
  name: string;
  path: Vec2[];
  end: Vec2;
  /** Radius of the ledge or hollow at the end. */
  r: number;
  /** Metres up (or down, negative) at the ledge. */
  rise: number;
  depth: number;
  biome: string;
  /** path + end. */
  full: Vec2[];
}

export interface FrontierBiomeGeom {
  id: 'ashfall' | 'rimeglass' | 'thornveil';
  name: string;
  gate: string;
  /** Where the gate is round the palisade, in degrees from north (+Z) toward +X: 90 is due west, as +X is west (Layout.ts). */
  gateBearing: number | null;
  path: Vec2[];
  zones: FrontierZoneGeom[];
  /** Height gained per metre along the path. */
  lift: number;
  trails: FrontierTrailGeom[];
}

const Z = (biome: string, id: string, name: string, x: number, z: number, radius: number, depth: number, level: [number, number], blurb: string): FrontierZoneGeom => ({ id, name, center: { x, z }, radius, depth, level, blurb, biome });
const TR = (biome: string, id: string, name: string, path: Vec2[], end: Vec2, r: number, rise: number, depth: number): FrontierTrailGeom => ({ id, name, path, end, r, rise, depth, biome, full: [...path, end] });

export const FRONTIER_BIOMES: FrontierBiomeGeom[] = [
  {
    id: 'ashfall',
    name: 'Ashfall Rift',
    gate: 'West gate',
    gateBearing: 79,
    path: [{ x: 29, z: 6 }, { x: 46, z: 4 }, { x: 64, z: 0 }, { x: 80, z: -10 }, { x: 98, z: -18 }, { x: 114, z: -6 }, { x: 130, z: 6 }],
    zones: [
      Z('ashfall', 'cinder_steps', 'Cinder Steps', 62, 0, 17, 1, [3, 8], 'Cooled slag terraces. Iron, flux and thistle. Scavengers pick the vents.'),
      Z('ashfall', 'slagfall_gorge', 'Slagfall Gorge', 98, -18, 18, 2, [9, 16], 'A cracked gorge. Hounds den between garnet seams and opal vents.'),
      Z('ashfall', 'ember_caldera', 'Ember Caldera', 134, 8, 21, 3, [17, 26], 'A black-glass caldera. Ember opal, sunstone and the Magma Warden.'),
    ],
    lift: -0.02,
    trails: [
      TR('ashfall', 'slag_terraces', 'Slag Terraces', [{ x: 66, z: 14 }, { x: 72, z: 28 }, { x: 80, z: 36 }], { x: 83, z: 39 }, 7, 5, 1.5),
      TR('ashfall', 'vent_ridge', 'Vent Ridge', [{ x: 100, z: -34 }, { x: 108, z: -46 }, { x: 117, z: -50 }], { x: 121, z: -52 }, 7, 6, 2.5),
      TR('ashfall', 'caldera_rim', 'Caldera Rim', [{ x: 127, z: 28 }, { x: 125, z: 39 }, { x: 118, z: 46 }], { x: 112, z: 49 }, 6.5, 6, 3.4),
    ],
  },
  {
    id: 'rimeglass',
    name: 'Rimeglass Hollow',
    gate: 'East gate',
    gateBearing: 292,
    path: [{ x: -28, z: 12 }, { x: -44, z: 16 }, { x: -60, z: 22 }, { x: -74, z: 34 }, { x: -88, z: 50 }, { x: -98, z: 66 }, { x: -106, z: 86 }],
    zones: [
      Z('rimeglass', 'frostbit_pass', 'Frostbit Pass', -60, 22, 16, 1, [3, 8], 'A windy pass. Slate, frost glass and lichen; stalkers watch the ridge.'),
      Z('rimeglass', 'rimeglass_hollow', 'Glasswake Caves', -88, 50, 18, 2, [9, 16], 'Ice caves where ironglass grows through the walls.'),
      Z('rimeglass', 'glacier_heart', 'Glacier Heart', -108, 90, 21, 3, [17, 26], 'The frozen core: glacial heart, frostbloom and the Frost Colossus.'),
    ],
    lift: 0.045,
    trails: [
      TR('rimeglass', 'windscour_ledge', 'Windscour Ledge', [{ x: -66, z: 7 }, { x: -76, z: -5 }, { x: -85, z: -11 }], { x: -89, z: -14 }, 7, 6, 1.5),
      TR('rimeglass', 'icefall_shelf', 'Icefall Shelf', [{ x: -105, z: 45 }, { x: -118, z: 40 }, { x: -127, z: 34 }], { x: -131, z: 32 }, 7, 7, 2.5),
      TR('rimeglass', 'glacier_crown', 'Glacier Crown', [{ x: -96, z: 109 }, { x: -93, z: 119 }, { x: -87, z: 128 }], { x: -82, z: 134 }, 6.5, 7, 3.4),
    ],
  },
  {
    id: 'thornveil',
    name: 'Thornveil Deepwood',
    gate: 'South gate',
    // Through the village's open south side (no palisade there).
    gateBearing: null,
    path: [{ x: -2, z: -30 }, { x: -6, z: -44 }, { x: -10, z: -60 }, { x: -2, z: -78 }, { x: 8, z: -96 }, { x: 2, z: -116 }, { x: -6, z: -138 }],
    zones: [
      Z('thornveil', 'briar_gate', 'Briar Gate', -10, -60, 16, 1, [3, 8], 'Briar thickets over old copper ruins. Flax, berries and briarwood.'),
      Z('thornveil', 'thornveil_deep', 'Thornveil Deep', 8, -96, 18, 2, [9, 16], 'Canopy shade. Jadeite blades, glowcaps and thorn scavengers.'),
      Z('thornveil', 'sunken_grove', 'Sunken Grove', -6, -140, 22, 3, [17, 26], 'A drowned grove lit gold. Jade seed, starsteel and the Grove Matriarch.'),
    ],
    lift: -0.035,
    trails: [
      TR('thornveil', 'mossy_hollow', 'Mossy Hollow', [{ x: -25, z: -62 }, { x: -39, z: -70 }, { x: -49, z: -74 }], { x: -53, z: -76 }, 7, -3, 1.5),
      TR('thornveil', 'canopy_ruin', 'Canopy Ruin', [{ x: 25, z: -94 }, { x: 39, z: -102 }, { x: 49, z: -110 }], { x: 53, z: -112 }, 7, 5, 2.5),
      TR('thornveil', 'root_terrace', 'Root Terrace', [{ x: -27, z: -146 }, { x: -41, z: -152 }], { x: -46, z: -155 }, 6.5, 4, 3.4),
    ],
  },
];

export const FRONTIER_ZONES: FrontierZoneGeom[] = FRONTIER_BIOMES.flatMap((b) => b.zones);
export const FRONTIER_TRAILS: FrontierTrailGeom[] = FRONTIER_BIOMES.flatMap((b) => b.trails);

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Distance to a polyline, how far along it the nearest point is (metres), and its length. */
export function distToPoly(p: Vec2, path: Vec2[]): { d: number; s: number; len: number } {
  let d = Infinity;
  let best = 0;
  let acc = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const L = distXZ(b.x - a.x, b.z - a.z);
    const dd = distToSegment(p, a, b);
    if (dd < d) {
      d = dd;
      best = acc + clamp(((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / (L * L), 0, 1) * L;
    }
    acc += L;
  }
  return { d, s: best, len: acc };
}

/** A line and the box it fits in: the box says cheaply when the line can't be near. */
interface Line {
  path: Vec2[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
const line = (path: Vec2[]): Line => ({ path, minX: Math.min(...path.map((p) => p.x)), maxX: Math.max(...path.map((p) => p.x)), minZ: Math.min(...path.map((p) => p.z)), maxZ: Math.max(...path.map((p) => p.z)) });
const PATH_LINES: Line[] = FRONTIER_BIOMES.map((b) => line(b.path));
const TRAIL_LINES: Line[] = FRONTIER_TRAILS.map((t) => line(t.full));

/** At least how far a point is from anything in the box (negative inside it). */
const boxGap = (l: Line, p: Vec2): number => Math.max(l.minX - p.x, p.x - l.maxX, l.minZ - p.z, p.z - l.maxZ);

/** Distance to the nearest of the new paths and side trails, when that's under `within`; else `within`. */
export function distToFrontierWays(p: Vec2, within: number): number {
  let d = within;
  for (const l of PATH_LINES) if (boxGap(l, p) < d) d = Math.min(d, distToPoly(p, l.path).d);
  for (const l of TRAIL_LINES) if (boxGap(l, p) < d) d = Math.min(d, distToPoly(p, l.path).d);
  return d;
}

/** A box around everything below, for a cheap early-out (the paths, zones and trails with room). */
const BOX = (() => {
  const pts = FRONTIER_BIOMES.flatMap((b) => [...b.path, ...b.zones.map((z) => z.center), ...b.trails.flatMap((t) => t.full)]);
  return { minX: Math.min(...pts.map((p) => p.x)) - 30, maxX: Math.max(...pts.map((p) => p.x)) + 30, minZ: Math.min(...pts.map((p) => p.z)) - 30, maxZ: Math.max(...pts.map((p) => p.z)) + 30 };
})();

/** Signed distance to the new paths, zones and trails (negative inside). */
export function branchSdf(p: Vec2): number {
  let d = Infinity;
  // The round ones first: with one near, most lines' boxes are already farther than it.
  for (const z of FRONTIER_ZONES) d = Math.min(d, distXZ(p.x - z.center.x, p.z - z.center.z) - z.radius);
  for (const t of FRONTIER_TRAILS) d = Math.min(d, distXZ(p.x - t.end.x, p.z - t.end.z) - t.r);
  for (const l of PATH_LINES) if (boxGap(l, p) - 10 < d) d = Math.min(d, distToPoly(p, l.path).d - 10);
  for (const l of TRAIL_LINES) if (boxGap(l, p) - 4.5 < d) d = Math.min(d, distToPoly(p, l.path).d - 4.5);
  return d;
}

/** branchSdf, but only worked out near the new paths (far away, a lower bound is enough). */
export function branchSdfNear(p: Vec2, within: number): number {
  const out = Math.max(BOX.minX - p.x, p.x - BOX.maxX, BOX.minZ - p.z, p.z - BOX.maxZ);
  if (out > within) return out;
  return branchSdf(p);
}

/** The nearest side trail: signed distance (negative inside) and how far along it (0 start .. 1 ledge). */
export function trailAt(x: number, z: number): { trail: FrontierTrailGeom; d: number; s: number } | null {
  let best: { trail: FrontierTrailGeom; d: number; s: number } | null = null;
  for (const t of FRONTIER_TRAILS) {
    const q = distToPoly({ x, z }, t.full);
    const de = distXZ(x - t.end.x, z - t.end.z) - t.r;
    const d = Math.min(q.d - 4.5, de);
    if (!best || d < best.d) best = { trail: t, d, s: de <= 0 ? 1 : q.s / q.len };
  }
  return best;
}
