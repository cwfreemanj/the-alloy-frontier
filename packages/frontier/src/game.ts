/**
 * The three new paths, as the game uses them (docs/frontier-systems.md, stage 2): the plan
 * (planFrontier) turned into the game's resource nodes and enemy spawns, the paths' scenery, and
 * the colliders the browser and the server both build. Everything here is pure and seeded, so the
 * server and every browser agree.
 */
import type { MaterialId } from '@alloy/item-gen';
import { ColliderWorld, RIVER_CLEAR, type Collider, basePlayableSdf, buildWorldColliders, itemColliders, placeColliders, distToSegment, terrainHeight, waterSdf, type EmberholdModel, type EnemySpawn, type FrontierEnemyType, type NodeDef, type WorldItem } from '@alloy/world';
import { RESOURCES } from './data';
import { planAdded, type Keep } from './added';
import { BIOMES, biomeAt, landSdfX, playableSdfX, planFrontier, type FrontierPlan, type PlannedNode } from './layout';
import { planRoster } from './roster';
import { RIDX } from './rarity';
import { rng } from './rng';
import { MINE_NODES } from './mine';

/** The plan the game uses (the workshop's default seed, so the preview and the game match). */
export const FRONTIER_SEED = 'FRONTIER-1';
export const FRONTIER_PLAN: FrontierPlan = planFrontier(FRONTIER_SEED);

/** The game's material for a frontier resource (Emberhold iron is the game's iron ore, and so on). */
export const gameMaterial = (id: string): MaterialId => (RESOURCES[id]?.game ?? id) as MaterialId;

/** Scenery on the new paths: an item of the baked scene's kinds, plus how wide its trunk or rock blocks. */
export interface FrontierScenery extends WorldItem {
  biome: string;
  /** Whether it blocks (0: far-off scatter, logs, shrubs): a tree's trunk radius; rocks block with their model's shapes. */
  solid: number;
  /** Tint for the workshop's model, and how far toward it (as in the workshop). */
  tint?: string;
  k?: number;
}

/**
 * The paths' trees, rocks, ice spires and slag vents and the Deepwood's shrubs (Model Workshop
 * expedition.js `biomeScatter`, the same rules and counts). Kept off the paths, away from anything
 * placed, and out of the first slice's own playable area. As made, before the river: ids count in it.
 */
const SCATTER: FrontierScenery[] = (() => {
  const items: FrontierScenery[] = [];
  const plan = FRONTIER_PLAN;
  for (const b of BIOMES) {
    const R = rng(`${FRONTIER_SEED}|scatter|${b.id}`);
    const rand = (a: number, c: number) => a + (c - a) * R();
    const pts = [...b.path, ...b.zones.map((z) => z.center)];
    const minX = Math.min(...pts.map((p) => p.x)) - 40;
    const maxX = Math.max(...pts.map((p) => p.x)) + 40;
    const minZ = Math.min(...pts.map((p) => p.z)) - 40;
    const maxZ = Math.max(...pts.map((p) => p.z)) + 40;
    const nTrees = b.id === 'thornveil' ? 420 : b.id === 'rimeglass' ? 200 : 110;
    const pickT = (list: [string, number][]) => {
      let t = R() * list.reduce((s, x) => s + x[1], 0);
      for (const [m, w] of list) if ((t -= w) <= 0) return m;
      return list[0][0];
    };
    const placed = [...plan.nodes, ...plan.patches, ...plan.chests, ...plan.camps, ...plan.relics].filter((n) => n.biome === b.id);
    const nearGame = (x: number, z: number) => placed.some((n) => Math.hypot(n.x - x, n.z - z) < 3.5);
    for (let i = 0, count = 0; i < nTrees * 8 && count < nTrees; i++) {
      const x = rand(minX, maxX);
      const z = rand(minZ, maxZ);
      const here = biomeAt(x, z);
      if (!here || here.biome !== b) continue;
      const sd = landSdfX({ x, z });
      if (sd > 22 || basePlayableSdf({ x, z }) < 4) continue;
      const inner = sd < -2;
      let dp = Infinity;
      for (let k = 0; k < b.path.length - 1; k++) dp = Math.min(dp, distToSegment({ x, z }, b.path[k], b.path[k + 1]));
      for (const t of b.trails) for (let k = 0; k < t.full.length - 1; k++) dp = Math.min(dp, distToSegment({ x, z }, t.full[k], t.full[k + 1]) + 1);
      if (dp < 4.5 || (inner && R() > (b.id === 'thornveil' ? 0.3 : 0.08)) || nearGame(x, z)) continue;
      const model = pickT(b.trees) as EmberholdModel;
      const s = rand(0.8, 1.5) * (model === 'fallen_log' ? 0.9 : 1);
      items.push({ model, x, z, yaw: rand(0, 360), scale: s, y: model === 'fallen_log' ? -0.1 : 0, biome: b.id, tint: b.treeTint, k: b.id === 'thornveil' ? 0.25 : 0.6, solid: model !== 'fallen_log' ? 0.5 * s : 0 });
      count++;
    }
    for (let i = 0, count = 0; i < 120 * 10 && count < 120; i++) {
      const x = rand(minX, maxX);
      const z = rand(minZ, maxZ);
      const here = biomeAt(x, z);
      if (!here || here.biome !== b) continue;
      const sd = landSdfX({ x, z });
      if (sd > 26 || basePlayableSdf({ x, z }) < 4 || nearGame(x, z)) continue;
      if (sd < -1 && R() > 0.25) continue;
      const s = rand(0.5, 1.8);
      items.push({ model: 'rock_cluster', x, z, yaw: rand(0, 360), scale: s, y: -0.25 * s, biome: b.id, tint: b.ground[2], k: 0.5, solid: 1.0 * s });
      count++;
    }
    // Ice spires (Rimeglass) and slag vents (Ashfall) on the zone walls: a few, and none crowding the ore sites, so
    // the crystals that catch the eye are the ore (6 Dec 2026: there were 7 + 3 per depth, right up to the seams).
    if (b.id !== 'thornveil')
      for (const zone of b.zones)
        for (let i = 0; i < 4 + zone.depth * 2; i++) {
          const a = R() * Math.PI * 2;
          const rr = zone.radius * rand(0.86, 1.15);
          const x = zone.center.x + Math.cos(a) * rr;
          const z = zone.center.z + Math.sin(a) * rr;
          if (nearGame(x, z) || plan.nodes.some((n) => n.biome === b.id && Math.hypot(n.x - x, n.z - z) < 6)) continue;
          items.push({ model: b.id === 'rimeglass' ? 'ironglass_cluster' : 'rock_cluster', x, z, yaw: rand(0, 360), scale: rand(0.9, 1.9), y: -0.1, biome: b.id, tint: b.id === 'rimeglass' ? '#e8f8ff' : '#201816', k: 0.65, solid: 0.7 });
        }
    if (b.id === 'thornveil')
      for (let i = 0, count = 0; i < 2600 && count < 260; i++) {
        const x = rand(minX, maxX);
        const z = rand(minZ, maxZ);
        const here = biomeAt(x, z);
        if (!here || here.biome !== b || landSdfX({ x, z }) > 8 || basePlayableSdf({ x, z }) < 4 || nearGame(x, z)) continue;
        items.push({ model: 'shrub', x, z, yaw: rand(0, 360), scale: rand(0.7, 1.5), y: -0.08, biome: b.id, tint: '#3c6a2c', k: 0.35, solid: 0 });
        count++;
      }
  }
  // Round for stable ids and small data.
  for (const it of items) Object.assign(it, { x: Math.round(it.x * 100) / 100, z: Math.round(it.z * 100) / 100, yaw: Math.round(it.yaw), scale: Math.round(it.scale * 1000) / 1000 });
  return items;
})();

/** Out of the river's water and clear of its edge (stage 4: what stood there made way, nothing else moved). */
const dry = (it: { x: number; z: number }): boolean => waterSdf(it) >= RIVER_CLEAR;

/** The paths' scenery, less what made way for the river. */
export const FRONTIER_SCENERY: FrontierScenery[] = SCATTER.filter(dry);

/**
 * Ironwood trees on the new paths that stand on walkable ground are choppable, like every
 * ironwood tree in the first slice (drawn with the scenery). Ids count in the scatter as made.
 */
export const FRONTIER_TREE_NODES: NodeDef[] = SCATTER.map((it, i) => ({ it, i }))
  .filter(({ it }) => it.model === 'ironwood_tree' && landSdfX(it) < -0.5 && dry(it))
  .map(({ it, i }) => ({ id: `wood-f${i}`, material: 'ironwood', pos: { x: it.x, z: it.z }, scale: it.scale / 1.15, yaw: it.yaw, instanced: true }));

/** Lava in the caldera and the gorge, a frozen pool in the Glacier Heart, dark water in the Sunken Grove. */
export const FRONTIER_POOLS: Array<{ zone: string; x: number; z: number; r: number; color: string; hot: boolean }> = (
  [
    ['ember_caldera', '#ff5a12', 5.5, true],
    ['slagfall_gorge', '#ff6a1a', 2.4, true],
    ['glacier_heart', '#9fdcff', 6, false],
    ['sunken_grove', '#24423a', 7, false],
  ] as const
).map(([zone, color, r, hot]) => {
  const z = BIOMES.flatMap((b) => b.zones).find((q) => q.id === zone)!;
  return { zone, x: z.center.x + (hot ? 0 : -3), z: z.center.z + (hot ? 0 : 2), r, color, hot };
});

const toNode = (n: PlannedNode): NodeDef => {
  const R = rng(`look|${n.id}`);
  return {
    id: n.id,
    material: gameMaterial(n.material),
    pos: { x: Math.round(n.x * 100) / 100, z: Math.round(n.z * 100) / 100 },
    scale: n.kind === 'rock' ? 0.75 + RIDX[n.rarity] * 0.14 : n.kind === 'tree' ? 1.2 : 1,
    yaw: Math.round(R() * 360),
    kind: n.kind,
    look: n.material,
    rarity: n.rarity,
    ...(n.grade !== undefined ? { grade: n.grade } : {}),
    biome: n.biome,
  };
};

/** What the plan put down, its scenery and the pools: later additions keep clear of all of it. */
const PLAN_KEEP: Keep[] = [
  ...FRONTIER_PLAN.nodes.map((n): Keep => ({ x: n.x, z: n.z, r: 3 })),
  ...FRONTIER_PLAN.patches.map((n): Keep => ({ x: n.x, z: n.z, r: 2.6 })),
  ...FRONTIER_PLAN.chests.map((n): Keep => ({ x: n.x, z: n.z, r: 3 })),
  ...FRONTIER_PLAN.camps.map((n): Keep => ({ x: n.x, z: n.z, r: 7 })),
  ...FRONTIER_PLAN.relics.map((n): Keep => ({ x: n.x, z: n.z, r: 4.5 })),
  ...FRONTIER_PLAN.enemies.map((n): Keep => ({ x: n.x, z: n.z, r: 2.5 })),
  // As made (before the river), so what was placed beside it stays where it was.
  ...SCATTER.map((it): Keep => ({ x: it.x, z: it.z, r: it.solid + 2 })),
  ...FRONTIER_POOLS.map((p): Keep => ({ x: p.x, z: p.z, r: p.r + 2 })),
];

/** The deposits and patches that make every material findable (added.ts), clear of the plan, its scenery and the pools. */
export const FRONTIER_ADDED = planAdded(FRONTIER_SEED, PLAN_KEEP);

/** The second roster (roster.ts, docs/enemies.md), clear of all of the above and of the added deposits and guards. */
export const FRONTIER_ROSTER = planRoster(FRONTIER_SEED, [
  ...PLAN_KEEP,
  ...FRONTIER_ADDED.nodes.map((n): Keep => ({ x: n.x, z: n.z, r: 3 })),
  ...FRONTIER_ADDED.guards.map((n): Keep => ({ x: n.x, z: n.z, r: 3 })),
]);

/** Every frontier deposit, tree and gather patch, as game nodes (the added ones last). */
export const FRONTIER_NODES: NodeDef[] = [...FRONTIER_PLAN.nodes, ...FRONTIER_PLAN.patches, ...FRONTIER_ADDED.nodes].map(toNode);

/** Scenery that blocks with its model's own shapes (itemColliders) rather than one round trunk. */
const ROCKS = new Set(['rock_cluster', 'ironglass_cluster']);

/**
 * One piece of the paths' scenery's colliders (none if it isn't solid). Rocks and crystal clusters block where they're
 * drawn: the same shapes as the first slice's (itemColliders), at their scale and turn (11 Dec 2026: one circle of
 * 0.7 m, whatever the rock's size, let players walk into them). Trees block at the trunk.
 */
export function frontierSceneryColliders(it: FrontierScenery): Collider[] {
  if (it.solid <= 0) return [];
  if (ROCKS.has(it.model)) return itemColliders(it);
  return [{ type: 'circle', x: it.x, z: it.z, r: it.solid, top: terrainHeight(it.x, it.z) + 8 }];
}

/** How a relic ruin blocks: circles [x, z, r, height] in its own frame (before its scale). */
const RELIC_SHAPES: Record<string, Array<[number, number, number, number]>> = {
  pylon: [[0, 0, 1.0, 5]],
  arch: [
    [-1.85, 0, 0.5, 3.6],
    [1.85, 0, 0.5, 3.6],
  ],
  conduit: [
    [-2.6, 0, 0.45, 1.2],
    [-1.3, 0, 0.45, 1.2],
    [0, 0, 0.45, 1.2],
    [1.3, 0, 0.45, 1.2],
    [2.6, 0, 0.45, 1.2],
  ],
  automaton: [[0, 0.3, 1.0, 1.4]],
  lamp: [[0, 0, 0.25, 3.6]],
};

/** Add the new paths' colliders: solid scenery, trees and rock deposits, relic ruins and the pools. */
export function addFrontierColliders(world: ColliderWorld): ColliderWorld {
  for (const it of FRONTIER_SCENERY) for (const c of frontierSceneryColliders(it)) world.add(c);
  for (const n of FRONTIER_NODES) {
    if (n.kind === 'patch') continue;
    const ri = RIDX[(n.rarity ?? 'common') as keyof typeof RIDX] ?? 0;
    world.add({ type: 'circle', x: n.pos.x, z: n.pos.z, r: n.kind === 'tree' ? 0.6 : 0.9 + ri * 0.08, top: terrainHeight(n.pos.x, n.pos.z) + (n.kind === 'tree' ? 8 : 1.6) });
  }
  for (const r of FRONTIER_PLAN.relics) {
    const a = (r.yaw * Math.PI) / 180;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const base = terrainHeight(r.x, r.z);
    for (const [lx, lz, rad, h] of RELIC_SHAPES[r.kind] ?? []) {
      const x = r.x + (cos * lx + sin * lz) * r.scale;
      const z = r.z + (-sin * lx + cos * lz) * r.scale;
      world.add({ type: 'circle', x, z, r: rad * r.scale, top: base + h * r.scale });
    }
  }
  for (const p of FRONTIER_POOLS) world.add({ type: 'circle', x: p.x, z: p.z, r: p.r * 0.85, top: terrainHeight(p.x, p.z) + 2 });
  return world;
}

/** The whole world's colliders: the first slice's and the new paths'. Server and browser build the same. */
export function buildGameColliders(): ColliderWorld {
  const world = addFrontierColliders(buildWorldColliders());
  // The places under the world (places.ts): the Foundry Depths' walls (their doors are each copy's own), and Wheal
  // Orla's walls and roof.
  for (const w of placeColliders()) world.add(w);
  return world;
}

/** Every gatherable node in the game: the first slice's, the new paths', and Wheal Orla's (mine.ts). */
export const FRONTIER_ALL_NODES: NodeDef[] = [...FRONTIER_NODES, ...FRONTIER_TREE_NODES, ...MINE_NODES];

/**
 * Every frontier enemy, as a game spawn with its own level. They hold their ground until they see
 * someone (no patrols: an idle enemy sends nothing over the network, and there are over 70 of them).
 * One the plan put inside a rock, tree or ruin steps out to the nearest clear ground.
 */
export const FRONTIER_SPAWNS: EnemySpawn[] = (() => {
  const world = buildGameColliders();
  const clear = (x: number, z: number) => !world.blocksPoint(x, terrainHeight(x, z) + 0.3, z, 0.6) && playableSdfX({ x, z }) < -1;
  return [...FRONTIER_PLAN.enemies, ...FRONTIER_ADDED.guards, ...FRONTIER_ROSTER].map((e) => {
    let x = Math.round(e.x * 100) / 100;
    let z = Math.round(e.z * 100) / 100;
    if (!clear(x, z))
      search: for (let r = 0.75; r <= 6; r += 0.75)
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          const nx = Math.round((e.x + Math.cos(a) * r) * 100) / 100;
          const nz = Math.round((e.z + Math.sin(a) * r) * 100) / 100;
          if (clear(nx, nz)) {
            [x, z] = [nx, nz];
            break search;
          }
        }
    return { id: e.id, type: e.type as FrontierEnemyType, pos: { x, z }, yaw: Math.round(rng(`yaw|${e.id}`)() * 628) / 100, level: e.level };
  });
})();

