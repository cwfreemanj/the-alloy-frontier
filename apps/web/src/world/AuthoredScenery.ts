/**
 * Authored scenery: which Model Workshop models are replaced by which authored models, in the first
 * slice (Meshy's) and on the three new paths (Quaternius's MegaKit), which scenery is no longer drawn
 * (clutter on the steep hill walls outside the playable area), and where cliff faces line the valley edges.
 *
 * Pure placement maths (deterministic), used by EmberholdWorld.
 */
import { basePlayableSdf, branchSdf, terrainHeight, type WorldItem } from '@alloy/world';
import type { FoliageLook } from './Foliage';

export interface Swap {
  /** Authored variants, picked per instance by position. */
  variants: string[];
  /** Variants for instances outside the playable area (the hills around the valley). */
  outside?: string[];
  /** Match the replaced model's height ('y') or width ('x'). */
  fit: 'x' | 'y';
}

export const SWAPS: Record<string, Swap> = {
  // Gatherable groves keep ironwood; the hillside forest of the same model becomes pines.
  ironwood_tree: { variants: ['ironwood', 'ironwood_young'], outside: ['pine_tall', 'pine_wide', 'pine_young', 'pine_tall'], fit: 'y' },
  broadleaf_tree: { variants: ['oak_autumn', 'tree_golden'], outside: ['pine_wide', 'oak_autumn', 'pine_tall'], fit: 'y' },
  gilded_birch: { variants: ['tree_golden', 'pine_young'], fit: 'y' },
  shrub: { variants: ['shrub', 'ferns', 'shrub'], fit: 'y' },
  rock_cluster: { variants: ['boulder', 'stones', 'slab'], fit: 'x' },
  cliff_wall: { variants: ['cliff', 'rockwall'], fit: 'x' },
  ridge_chunk: { variants: ['ridge'], fit: 'x' },
  forge_anvil: { variants: ['forge_anvil'], fit: 'y' },
};

// ---------------------------------------------------------------- the MegaKit's trees

/** One way to draw a replaced tree: a model, its size and an area's look (Foliage.ts). */
export interface TreeVariant {
  /** An authored model, or LOG: the workshop's own log under the kit's bark. */
  id: string;
  /** Height against the replaced workshop model's (1 the same). */
  size?: number;
  /** Or a height in metres (at the item's scale 1). */
  metres?: number;
  look?: FoliageLook;
}
export interface TreeSwap {
  /** Picked per instance by position. */
  variants: TreeVariant[];
  /** For instances off the walkable ground (if different). */
  outside?: TreeVariant[];
  /** For the instances that are choppable nodes: they keep the ironwood's look everywhere. */
  choppable?: TreeVariant[];
}

/** The workshop's fallen log, drawn with the kit's dead-tree bark (the free pack has no logs). */
export const LOG = 'workshop_log';

/**
 * Ironwood, the one choppable tree, reads the same everywhere: red-orange leaves on a dark, twisted
 * trunk, like the first slice's groves (Meshy's ironwood). No other tree on the paths has red leaves.
 */
const IRONWOOD: FoliageLook = { leaf: '#b03a22' };
const CHARRED: FoliageLook = { bark: '#1a1411', barkK: 0.55 };
const FROST: FoliageLook = { leaf: '#557d6c', snow: 0.85 };
/** The fern spreads wide and low: about 0.5 m tall and 1.7 m across at scale 1. */
const FERN: TreeVariant = { id: 'mk_fern', size: 0.55 };

/**
 * The three new paths, by biome then workshop model. Each path keeps its own character: burnt snags in the
 * Ashfall Rift (and its logs), snowy pines on the Rimeglass pass, broad canopies and great twisted trees in
 * the Thornveil, with gilded crowns for its birches and a briar of bushes and ferns.
 */
export const FRONTIER_SWAPS: Record<string, Record<string, TreeSwap>> = {
  ashfall: {
    ironwood_tree: {
      variants: [
        { id: 'mk_dead_1', size: 1.15, look: CHARRED },
        { id: 'mk_dead_2', size: 1.3, look: CHARRED },
      ],
      choppable: [{ id: 'mk_twisted_1', look: { ...IRONWOOD, leaf: '#9e3d24', bark: '#2a201c', barkK: 0.35 } }],
    },
    // Logs lie on the walkable ground; beyond it they stand as burnt snags.
    fallen_log: {
      variants: [{ id: LOG, look: CHARRED }],
      outside: [
        { id: 'mk_dead_4', metres: 9, look: CHARRED },
        { id: 'mk_dead_5', metres: 11, look: CHARRED },
        { id: LOG, look: CHARRED },
      ],
    },
  },
  rimeglass: {
    ironwood_tree: {
      variants: [
        { id: 'mk_pine_2', size: 1.05, look: FROST },
        { id: 'mk_pine_4', size: 1.2, look: FROST },
        { id: 'mk_pine_5', size: 1.1, look: FROST },
      ],
      choppable: [{ id: 'mk_twisted_3', look: { ...IRONWOOD, snow: 0.6 } }],
    },
    gilded_birch: {
      variants: [
        { id: 'mk_pine_5', size: 0.9, look: { ...FROST, leaf: '#6b8f78' } },
        { id: 'mk_pine_2', size: 0.85, look: { ...FROST, leaf: '#6b8f78' } },
      ],
    },
  },
  thornveil: {
    broadleaf_tree: {
      variants: [
        { id: 'mk_common_1', size: 1.35, look: { leaf: '#4f7d2c' } },
        { id: 'mk_common_3', size: 1.4, look: { leaf: '#5c8a34' } },
        { id: 'mk_common_5', size: 1.45, look: { leaf: '#557f2e' } },
        { id: 'mk_twisted_3', size: 2.2, look: { leaf: '#3f6a2a' } },
      ],
    },
    gilded_birch: {
      variants: [
        { id: 'mk_common_5', size: 1.1, look: { leaf: '#e3c04e' } },
        { id: 'mk_common_3', size: 1.0, look: { leaf: '#ecd068' } },
      ],
    },
    ironwood_tree: {
      variants: [
        { id: 'mk_pine_4', size: 1.15, look: { leaf: '#3d5e34' } },
        { id: 'mk_common_5', size: 1.0, look: { leaf: '#4f7d2c' } },
      ],
      choppable: [{ id: 'mk_twisted_1', look: IRONWOOD }],
    },
    // Half ferns (the lightest), a bush, a bush in flower: one variant object listed twice is one mesh.
    shrub: { variants: [{ id: 'mk_bush', size: 1.0, look: { leaf: '#4a7330' } }, FERN, { id: 'mk_bush_flowers', size: 0.95, look: { leaf: '#4a7330' } }, FERN] },
  },
};

/**
 * The first slice with the MegaKit's trees instead of Meshy's: a preview for choosing (`?trees=megakit`),
 * not the default. Its groves keep the ironwood's look; the autumn colours stay.
 */
export const FIRST_SLICE_MEGAKIT: Record<string, TreeSwap> = {
  ironwood_tree: {
    variants: [
      { id: 'mk_twisted_1', look: IRONWOOD },
      { id: 'mk_twisted_3', look: IRONWOOD },
    ],
    outside: [
      { id: 'mk_pine_2', size: 1.1 },
      { id: 'mk_pine_4', size: 1.25 },
      { id: 'mk_pine_5', size: 1.1 },
    ],
  },
  broadleaf_tree: {
    variants: [
      { id: 'mk_common_1', size: 1.3, look: { leaf: '#c8702a' } },
      { id: 'mk_common_3', size: 1.35, look: { leaf: '#d08a30' } },
    ],
    outside: [
      { id: 'mk_pine_2', size: 1.2 },
      { id: 'mk_common_1', size: 1.3, look: { leaf: '#c8702a' } },
    ],
  },
  gilded_birch: {
    variants: [
      { id: 'mk_common_5', size: 1.0, look: { leaf: '#e3c04e' } },
      { id: 'mk_common_3', size: 0.95, look: { leaf: '#ecd068' } },
    ],
  },
  shrub: { variants: [{ id: 'mk_bush', size: 1.0, look: { leaf: '#5a7a2a' } }, FERN, { id: 'mk_bush_flowers', size: 0.95, look: { leaf: '#5a7a2a' } }] },
};

/**
 * Which variant an instance gets: the choppable list for choppable trees, the outside list off the
 * walkable ground (`walkable` < 0 means on it), the main list otherwise; then one picked by position.
 */
export function treeVariant(swap: TreeSwap, it: { x: number; z: number }, walkable: number, choppable: boolean): TreeVariant {
  const list = choppable && swap.choppable ? swap.choppable : swap.outside && walkable > 0 ? swap.outside : swap.variants;
  return list[Math.floor(hash01(it.x, it.z, 11) * list.length) % list.length];
}

/** Every authored model the swaps above can use. */
export const MEGAKIT_IDS = [...new Set([...Object.values(FRONTIER_SWAPS).flatMap((b) => Object.values(b)), ...Object.values(FIRST_SLICE_MEGAKIT)].flatMap((s) => [...s.variants, ...(s.outside ?? []), ...(s.choppable ?? [])]).map((v) => v.id).filter((id) => id !== LOG))];

export const AUTHORED_SCENERY_IDS = [...new Set(Object.values(SWAPS).flatMap((s) => [...s.variants, ...(s.outside ?? [])]).concat(['cliff', 'rockwall']))];

const slopeAt = (x: number, z: number) => Math.hypot(terrainHeight(x + 1, z) - terrainHeight(x - 1, z), terrainHeight(x, z + 1) - terrainHeight(x, z - 1)) / 2;

/** Loose scenery that is no longer drawn: on the steep hill walls outside the playable area. */
const CLUTTER = new Set(['ironwood_tree', 'broadleaf_tree', 'gilded_birch', 'shrub', 'rock_cluster']);
export function hiddenScenery(model: string, x: number, z: number): boolean {
  return CLUTTER.has(model) && basePlayableSdf({ x, z }) > 0 && slopeAt(x, z) > 0.6;
}

/** A stable pseudo-random number in [0, 1) for a position. */
export function hash01(x: number, z: number, salt = 0): number {
  const s = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

export function variantFor(swap: Swap, it: WorldItem): string {
  const list = swap.outside && basePlayableSdf({ x: it.x, z: it.z }) > 0 ? swap.outside : swap.variants;
  return list[Math.floor(hash01(it.x, it.z) * list.length) % list.length];
}

export interface CliffSpot {
  x: number;
  z: number;
  /** Facing (radians, three.js yaw): the cliff's front looks into the valley. */
  yaw: number;
  /** Width in metres. */
  width: number;
  /** Base height: the lowest ground under the piece, sunk a little so no edge floats. */
  y: number;
  model: 'cliff' | 'rockwall';
}

/**
 * Cliff faces along the valley edge: just outside the playable area where the hills rise
 * steeply, about 17 m apart, each turned to face into the valley.
 */
export function cliffSpots(): CliffSpot[] {
  const cand: Array<{ x: number; z: number; s: number }> = [];
  for (let x = -175; x <= 195; x += 4)
    for (let z = -195; z <= 330; z += 4) {
      // The first slice's valley only: the new paths keep the workshop's own hills (sandstone
      // cliffs would look wrong in the ash, ice and moss).
      const d = basePlayableSdf({ x, z });
      if (d < 2 || d > 7 || branchSdf({ x, z }) < 14) continue;
      const s = slopeAt(x, z);
      if (s > 0.42) cand.push({ x, z, s });
    }
  // Steepest first, then keep those far enough from the ones already taken.
  cand.sort((a, b) => b.s - a.s);
  const out: CliffSpot[] = [];
  for (const c of cand) {
    if (out.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < 17)) continue;
    const e = 1.5;
    const gx = basePlayableSdf({ x: c.x + e, z: c.z }) - basePlayableSdf({ x: c.x - e, z: c.z });
    const gz = basePlayableSdf({ x: c.x, z: c.z + e }) - basePlayableSdf({ x: c.x, z: c.z - e });
    // The model's front is +Z; face down the gradient (back toward the playable area).
    const yaw = Math.atan2(-gx, -gz);
    const width = 15 + hash01(c.x, c.z, 3) * 7;
    // Lowest ground across its width and depth (the hill falls away under one end).
    const ax = Math.cos(yaw), az = -Math.sin(yaw); // local +x in the world
    const fx = Math.sin(yaw), fz = Math.cos(yaw); // local +z (front)
    let low = Infinity;
    for (let u = -0.5; u <= 0.5; u += 0.125)
      for (const v of [-3, 0, 3]) low = Math.min(low, terrainHeight(c.x + ax * u * width + fx * v, c.z + az * u * width + fz * v));
    out.push({ x: c.x, z: c.z, yaw, width, y: low - 1.5, model: hash01(c.x, c.z, 5) < 0.55 ? 'cliff' : 'rockwall' });
  }
  return out;
}
