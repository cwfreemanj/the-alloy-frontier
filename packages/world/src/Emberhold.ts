/**
 * The Emberhold first area as authored in the Model Workshop: baked placements (emberholdData.ts)
 * plus per-model collision footprints. Pure data + maths (no rendering), so the world server builds
 * exactly the same colliders as the browser.
 */
import { ColliderWorld, type Collider } from './Colliders';
import { FORGE_ANVIL, PATH, RESOURCE_NODES, basePlayableSdf, type NodeDef } from './Layout';
import { FRONTIER_BIOMES, branchSdf } from './frontierGeometry';
import { FORGE_HALL, FORGE_SHAPES } from './forge';
import { terrainHeight } from './Terrain';
import { addRiverColliders, waterSdf } from './rivers';
import { EMBERHOLD_MODELS, EMBERHOLD_SEAMS, EMBERHOLD_STATIC, type EmberholdModel } from './emberholdData';

export { EMBERHOLD_MODELS, EMBERHOLD_TIME, type EmberholdModel } from './emberholdData';

/** One baked world item. y is the offset above the terrain at (x, z); yaw is in degrees. */
export interface WorldItem {
  model: EmberholdModel;
  x: number;
  z: number;
  y: number;
  yaw: number;
  scale: number;
}

/** Compass bearing of a point from the village centre (degrees, 0 = +Z, 90 = +X). */
const bearing = (x: number, z: number) => (((Math.atan2(x, z) * 180) / Math.PI) % 360 + 360) % 360;
/** Palisade segments this close (degrees) to a gate's bearing are taken out to open it. */
const GATE_HALF_WIDTH = 8.5;
const GATES = FRONTIER_BIOMES.flatMap((b) => (b.gateBearing === null ? [] : [b.gateBearing]));

/**
 * Whether a baked item makes way for the three new paths (stage 2): the palisade where the east
 * and west gates open, and the hills' scatter (trees, rocks, ridges) that stood where the new
 * valleys are now. Nothing inside the first slice's own playable area goes, except what would stand
 * in or right by the river (stage 4).
 */
function makesWay(it: WorldItem): boolean {
  if (waterSdf(it) < RIVER_CLEAR) return true;
  // The rock ridges and mesas laid on the hill walls: they sat on the slopes like loose pieces (12 Dec 2026, the creative
  // director), and nothing reaches them.
  if (it.model === 'ridge_chunk' || it.model === 'mesa_tile') return true;
  if (it.model === 'palisade') return GATES.some((g) => Math.abs(((bearing(it.x, it.z) - g + 540) % 360) - 180) < GATE_HALF_WIDTH);
  return basePlayableSdf(it) > 0 && branchSdf(it) < 6;
}

/** How far from the water's edge anything placed keeps (a tree's roots, a rock). */
export const RIVER_CLEAR = 1.5;

let baked: WorldItem[] | null = null;
/** The baked scene as it was made, in bake order (ids below are counted in it, so they stay stable). */
function bakedItems(): WorldItem[] {
  if (!baked) {
    baked = [];
    for (let i = 0; i < EMBERHOLD_STATIC.length; i += 6) {
      const s = EMBERHOLD_STATIC;
      baked.push({ model: EMBERHOLD_MODELS[s[i]], x: s[i + 1], z: s[i + 2], y: s[i + 3], yaw: s[i + 4], scale: s[i + 5] });
    }
    // The forge is walk-in now: Orla's anvil stands inside, in front of the hearth (the baked
    // scene still has it outside, where the old shed's front was).
    const anvil = baked.find((it) => it.model === 'forge_anvil');
    if (anvil) Object.assign(anvil, { x: FORGE_ANVIL.x, z: FORGE_ANVIL.z, yaw: FORGE_HALL.yaw });
  }
  return baked;
}

let items: WorldItem[] | null = null;
/** Every static item of the area (buildings, props, scatter), in bake order, with the new gates open. */
export function emberholdItems(): WorldItem[] {
  if (!items) {
    items = bakedItems().filter((it) => !makesWay(it));
    // Banners either side of each new gate (as in the Model Workshop).
    for (const g of GATES)
      for (const side of [-1, 1]) {
        const a = ((g + side * 9.5) * Math.PI) / 180;
        items.push({ model: 'order_banner', x: Math.round(Math.sin(a) * 31.5 * 100) / 100, z: Math.round(Math.cos(a) * 31.5 * 100) / 100, y: 0, yaw: g, scale: 1 });
      }
  }
  return items;
}

/** Minable nodes at the heart of each generated ore / crystal seam (in addition to RESOURCE_NODES). */
export const SEAM_NODES: NodeDef[] = EMBERHOLD_SEAMS.map((n) => ({ id: n.id, material: n.material, pos: { x: n.x, z: n.z }, scale: n.scale, yaw: n.yaw }));

/**
 * Every ironwood tree of the generated scenery is a node too (players expect any ironwood tree to
 * be choppable). Ids follow the bake order; `instanced` marks nodes drawn with the scenery.
 * The scale is relative to the node model's own 1.15.
 */
export const GROVE_NODES: NodeDef[] = bakedItems()
  .filter((it) => it.model === 'ironwood_tree')
  .map((it, i) => ({ it, node: { id: `wood-g${i}`, material: 'ironwood' as const, pos: { x: it.x, z: it.z }, scale: it.scale / 1.15, yaw: it.yaw, instanced: true } }))
  // Counted in the baked scene so ids stay the same; trees that made way for the new paths are gone.
  .filter(({ it }) => !makesWay(it))
  .map(({ node }) => node);


/** Collision shapes in a model's own metres: circles [x, z, r, height] and rectangles [x, z, halfW, halfD, height]. */
type Opts = { bottom?: number; walk?: boolean };
type Shape = ['c', number, number, number, number, Opts?] | ['r', number, number, number, number, number, Opts?];
// The authored trees' trunks and root flares reach ~0.6 m at ankle height (11 Dec 2026: 0.35 let players into them).
const TRUNK: Shape[] = [['c', 0, 0, 0.45, 8]];
const SHAPES: Partial<Record<EmberholdModel, Shape[]>> = {
  // Walk-in: walls, hearth, loft and stairs (see forge.ts).
  forge_hall: FORGE_SHAPES,
  forge_anvil: [['r', 0, -0.65, 0.95, 0.95, 1.0]],
  barrels_crates: [['r', -0.05, -0.25, 1.15, 0.85, 1.1]],
  steam_pipes: [['r', 0.3, 0, 2.3, 0.3, 2.6]],
  brazier: [['c', 0, 0, 0.45, 1.8]],
  market_stall: [
    ['r', 0, -0.05, 1.85, 0.7, 2.4],
    ['c', 1.9, 1.4, 0.45, 0.9],
    ['c', -1.7, 0.9, 0.12, 2],
    ['c', 1.7, 0.9, 0.12, 2],
  ],
  frontier_cottage: [['r', 0, 0, 3.5, 2.8, 7]],
  order_chapterhouse: [['r', 0, 0.3, 4.6, 6.8, 10]],
  clocktower: [['r', 0, 0, 2.0, 2.0, 20]],
  watchtower: [
    ['c', -1.4, -1.4, 0.25, 6.5],
    ['c', 1.4, -1.4, 0.25, 6.5],
    ['c', -1.4, 1.4, 0.25, 6.5],
    ['c', 1.4, 1.4, 0.25, 6.5],
  ],
  brass_well: [['c', -0.2, 0, 1.2, 2.9]],
  bench: [['r', 0, 0, 0.9, 0.3, 0.6]],
  gear_sun_monument: [['c', 0, 0, 1.7, 7]],
  aether_lamp: [['c', 0, 0, 0.2, 3.7]],
  order_gatehouse: [
    ['r', -4.2, 0, 1.0, 1.1, 7.6],
    ['r', 4.2, 0, 1.0, 1.1, 7.6],
    ['r', -2.5, 0, 0.9, 0.8, 6.8],
    ['r', 2.5, 0, 0.9, 0.8, 6.8],
  ],
  order_banner: [['c', 0, 0, 0.2, 4.6]],
  palisade: [['r', 0, 0, 3.05, 0.25, 2.8]],
  gilded_birch: TRUNK,
  ironwood_tree: TRUNK,
  broadleaf_tree: TRUNK,
  telegraph_pole: [['c', 0, 0, 0.2, 6]],
  signpost: [['c', 0, 0, 0.15, 2.9]],
  cliff_wall: [['r', 0, 0.4, 7.4, 1.3, 7.5]],
  mine_cart: [['r', 0, 0, 0.7, 1.9, 1.2]],
  steam_pumphouse: [
    ['r', 0, 0, 2.5, 2.0, 5.2],
    ['c', 2.7, -1.1, 0.15, 4.2],
    ['c', 4.8, -0.8, 0.15, 4.2],
    ['c', 2.7, 1.1, 0.15, 4.2],
    ['c', 4.8, 1.0, 0.15, 4.2],
  ],
  aether_beacon: [['c', 0, 0, 1.8, 15]],
  foundry_core: [
    ['c', 0, 0, 6.6, 0.5],
    ['c', 0, 0, 3.3, 6.5],
    ['c', 3.25, 3.25, 0.6, 6.5],
    ['c', -3.25, 3.25, 0.6, 6.5],
    ['c', 3.25, -3.25, 0.6, 6.5],
    ['c', -3.25, -3.25, 0.6, 6.5],
  ],
  // Fitted to the drawn models' footprints between ankle and head height (11 Dec 2026: one circle covered 72% of a
  // rock cluster, and players walked into its outer stones). apps/web/test/scenery-colliders.test.ts checks them.
  iron_ore_node: [
    ['c', -0.05, -0.05, 0.95, 1.5],
    ['c', 0.25, -0.15, 0.75, 1.5],
    ['c', 0.95, 0.55, 0.35, 1.5],
  ],
  ironglass_cluster: [
    ['c', 0.05, 0.05, 1.1, 2],
    ['c', 0.35, 0.05, 0.95, 2],
    ['c', -0.35, 0.05, 0.85, 2],
  ],
  fallen_log: [['r', 0, 0.2, 2.0, 0.45, 1.0]],
  rock_cluster: [
    ['c', -0.05, 0.05, 1.1, 1.3],
    ['c', 0.45, -0.05, 0.85, 1.3],
    ['c', 1.25, 0.55, 0.5, 1.3],
    ['c', -0.95, 0.55, 0.5, 1.3],
  ],
};

/** A stable pseudo-random number in [0, 1) for a position (the browser picks scenery looks with it, too). */
export function hash01(x: number, z: number, salt = 0): number {
  const s = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/** The first slice's rocks are drawn as one of three authored rocks (apps/web AuthoredScenery SWAPS), picked by place. */
export const ROCK_LOOKS = ['boulder', 'stones', 'slab'] as const;
export function rockLook(it: { x: number; z: number }): (typeof ROCK_LOOKS)[number] {
  return ROCK_LOOKS[Math.floor(hash01(it.x, it.z) * ROCK_LOOKS.length) % ROCK_LOOKS.length];
}

/**
 * Each authored rock's shapes, in the rock cluster's frame (they're drawn at its width): fitted to their footprints
 * between ankle and head height (11 Dec 2026: drawn up to 1.5 m wider than the one circle they had, players walked into
 * them; measured from the meshes the game draws). apps/web/test/scenery-colliders.test.ts checks that the browser draws
 * the look these are picked for.
 */
export const ROCK_LOOK_SHAPES: Record<(typeof ROCK_LOOKS)[number], Shape[]> = {
  boulder: [
    ['c', 0.03, -0.08, 1.55, 3.0],
    ['c', -0.18, 0.23, 1.3, 3.0],
  ],
  slab: [
    ['c', 0.03, -0.08, 1.45, 1.6],
    ['c', 0.83, -0.58, 0.75, 1.6],
    ['c', -0.48, -0.38, 1.05, 1.6],
  ],
  stones: [
    ['c', 0.43, 0.03, 1.05, 2.3],
    ['c', -0.88, 0.33, 0.65, 2.3],
    ['c', -0.38, -0.38, 0.5, 2.3],
    ['c', 1.23, -0.58, 0.35, 2.3],
  ],
};

/** One of the first slice's items' colliders as the world builds them: its rocks by the authored rock drawn there. */
export function placedColliders(it: WorldItem): Collider[] {
  return itemColliders(it, it.model === 'rock_cluster' ? ROCK_LOOK_SHAPES[rockLook(it)] : undefined);
}

/** Add one item's colliders. */
function addItem(world: ColliderWorld, it: WorldItem): void {
  for (const c of placedColliders(it)) world.add(c);
}

/**
 * One item's colliders (rotation matches three.js: world = Ry(yaw) * local): what the world is built of, and what the
 * map of the area draws (apps/web MapData.ts).
 */
export function itemColliders(it: WorldItem, shapes = SHAPES[it.model]): Collider[] {
  const out: Collider[] = [];
  if (!shapes) return out;
  const a = (it.yaw * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const s = it.scale;
  const base = terrainHeight(it.x, it.z) + it.y;
  const axisAligned = Math.abs(((it.yaw % 90) + 90) % 90) < 0.5 || Math.abs(((it.yaw % 90) + 90) % 90) > 89.5;
  for (const sh of shapes) {
    const x = it.x + (cos * sh[1] + sin * sh[2]) * s;
    const z = it.z + (-sin * sh[1] + cos * sh[2]) * s;
    const o = (sh[0] === 'c' ? sh[5] : sh[6]) ?? {};
    const span = { ...(o.bottom !== undefined ? { bottom: base + o.bottom * s } : {}), ...(o.walk ? { walk: true } : {}) };
    if (sh[0] === 'c') {
      out.push({ type: 'circle', x, z, r: sh[3] * s, top: base + sh[4] * s, ...span });
      continue;
    }
    const hw = sh[3] * s;
    const hd = sh[4] * s;
    const top = base + sh[5] * s;
    if (axisAligned) {
      const swap = Math.abs(sin) > 0.5;
      const ex = swap ? hd : hw;
      const ez = swap ? hw : hd;
      out.push({ type: 'box', minX: x - ex, maxX: x + ex, minZ: z - ez, maxZ: z + ez, top, ...span });
    } else out.push({ type: 'obb', x, z, hw, hd, cos, sin, top, ...span });
  }
  return out;
}

/** Colliders for the whole area. Deterministic: the server and every browser build the same set. */
export function buildWorldColliders(): ColliderWorld {
  const world = new ColliderWorld();
  for (const it of emberholdItems()) addItem(world, it);
  // Ironwood nodes are standing trees: their trunks block like any other tree.
  // Hand-placed quest trees (the grove's trees are already in the scenery above).
  for (const n of RESOURCE_NODES) if (n.material === 'ironwood') addItem(world, { model: 'ironwood_tree', x: n.pos.x, z: n.pos.z, y: 0, yaw: 0, scale: 1.15 });
  // The river's deep water, its bridge, jetty and stepping stones.
  addRiverColliders(world);
  return world;
}

/**
 * Emberleaf patches (herbs, no tool needed): along both sides of the trail from the village to
 * the quarry, every ~11 m, 4-8 m off the path, skipping spots inside buildings, rocks or trees.
 * Deterministic: the server and every browser place the same patches.
 */
export const HERB_NODES: NodeDef[] = (() => {
  const world = buildWorldColliders();
  let seed = 7331;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const out: NodeDef[] = [];
  for (let i = 0; i < PATH.length - 1 && PATH[i].z < 150; i++) {
    const a = PATH[i];
    const b = PATH[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const nx = -(b.z - a.z) / len;
    const nz = (b.x - a.x) / len;
    for (let d = 5; d < len; d += 8) {
      const side = rnd() < 0.5 ? -1 : 1;
      const off = side * (4 + rnd() * 4);
      const x = a.x + ((b.x - a.x) * d) / len + nx * off;
      const z = a.z + ((b.z - a.z) * d) / len + nz * off;
      if (world.blocksPoint(x, 0.3, z, 1.2)) continue;
      out.push({ id: `herb-${out.length}`, material: 'emberleaf', pos: { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 }, scale: 0.8 + rnd() * 0.4, yaw: rnd() * 360 });
    }
  }
  return out;
})();

/** Every node the player can gather from: the hand-placed quest nodes, the generated seams, the grove and the herbs. */
export const ALL_RESOURCE_NODES: NodeDef[] = [...RESOURCE_NODES, ...SEAM_NODES, ...GROVE_NODES, ...HERB_NODES];
