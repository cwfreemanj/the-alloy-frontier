/**
 * Wheal Orla's ore and enemies (docs/mine.md). Each level's seams run along its stopes' walls, as stage 1's ore sites run
 * along a zone's rim (layout.ts), at rarities that climb as the levels go down: the adit's are common, part of the first
 * hour; the 10-fathom level's uncommon and rare; then rare and epic at 30 fathoms, epic and legendary at 60, legendary and
 * mythic at 100, where the Knocker keeps the sump. The surface tops out at rare (docs/first-hour.md): everything above it
 * comes from down here. Kills here also roll their level's deep drops, and the blueprints they give are capped by the
 * level (mineReward). Everything is seeded, so the server and every browser agree, and the ids (m<level>_<n>) stay put
 * while the layout does.
 */
import type { MaterialId } from '@alloy/item-gen';
import type { Vec2 } from '@alloy/game-rules';
import { MINE_LEVELS, PLACES, placeAt, type EnemySpawn, type NodeDef, type Place, type PlaceId, type PlaceRoom } from '@alloy/world';
import { RESOURCES } from './data';
import { BIOMES, paletteAll } from './layout';
import { RIDX, materialInfo } from './rarity';
import type { RarityId } from './types';
import { rng, type Rand } from './rng';

/** What each level's seams are, by rarity: weights for [common, uncommon, rare, epic, legendary, mythic]. */
export const MINE_RARITY: Record<PlaceId, readonly number[]> = {
  depths: [0, 0, 0, 0, 0, 0],
  adit: [100, 0, 0, 0, 0, 0],
  fathom10: [0, 65, 35, 0, 0, 0],
  fathom30: [0, 0, 60, 40, 0, 0],
  fathom60: [0, 0, 0, 65, 35, 0],
  fathom100: [0, 0, 0, 0, 65, 35],
  // The hidden ways have no seams (docs/pockets.md).
  pocket_ashfall: [0, 0, 0, 0, 0, 0],
  pocket_rimeglass: [0, 0, 0, 0, 0, 0],
  pocket_thornveil: [0, 0, 0, 0, 0, 0],
};

/** The stopes that carry seams, and how many seams each. */
const SEAMS: Partial<Record<PlaceId, Record<string, number>>> = {
  adit: { old_stope: 2, old_workings: 2, winze_head: 1 },
  fathom10: { west_stope: 2, east_stope: 2, lode: 3 },
  fathom30: { west_stope: 2, east_stope: 2, caunter_lode: 3 },
  fathom60: { west_stope: 2, east_stope: 2, great_lode: 3 },
  fathom100: { west_stope: 2, east_stope: 2, sump: 2 },
};

/** Who keeps each level: [type, room, x and z across the room (0..1), level]. */
const KEEPERS: Partial<Record<PlaceId, Array<[EnemySpawn['type'], string, number, number, number]>>> = {
  adit: [
    ['scavenger', 'old_workings', 0.35, 0.4, 3],
    ['scavenger', 'old_workings', 0.65, 0.55, 4],
    ['glass_wisp', 'old_workings', 0.5, 0.8, 5],
    ['scavenger', 'winze_head', 0.5, 0.45, 5],
  ],
  fathom10: [
    ['slaghound', 'west_stope', 0.4, 0.45, 9],
    ['slaghound', 'west_stope', 0.6, 0.6, 10],
    ['cinder_scavenger', 'east_stope', 0.45, 0.5, 10],
    ['glass_wisp', 'east_stope', 0.6, 0.75, 11],
    ['sentinel', 'lode', 0.35, 0.5, 12],
    ['sentinel', 'lode', 0.65, 0.5, 13],
    ['slaghound', 'lode', 0.5, 0.75, 12],
  ],
  fathom30: [
    ['clinker', 'west_stope', 0.4, 0.4, 15],
    ['penitent', 'west_stope', 0.6, 0.65, 16],
    ['woodwose', 'east_stope', 0.4, 0.45, 16],
    ['tuyere', 'east_stope', 0.6, 0.7, 17],
    ['penitent', 'caunter_lode', 0.3, 0.4, 18],
    ['clinker', 'caunter_lode', 0.7, 0.4, 19],
    ['woodwose', 'caunter_lode', 0.5, 0.88, 20],
  ],
  fathom60: [
    ['woodwose', 'west_stope', 0.45, 0.4, 21],
    ['clinker', 'west_stope', 0.55, 0.7, 22],
    ['penitent', 'east_stope', 0.45, 0.4, 22],
    ['tuyere', 'east_stope', 0.55, 0.7, 23],
    ['slaghound', 'crossing', 0.3, 0.5, 21],
    ['slaghound', 'crossing', 0.7, 0.5, 21],
    ['frost_colossus', 'great_lode', 0.5, 0.3, 25],
    ['clinker', 'great_lode', 0.25, 0.75, 24],
    ['penitent', 'great_lode', 0.75, 0.75, 24],
  ],
  fathom100: [
    ['clinker', 'west_stope', 0.45, 0.4, 27],
    ['penitent', 'west_stope', 0.55, 0.7, 28],
    ['woodwose', 'east_stope', 0.45, 0.4, 28],
    ['tuyere', 'east_stope', 0.55, 0.7, 29],
    ['clinker', 'sump', 0.3, 0.2, 30],
    ['clinker', 'sump', 0.7, 0.2, 30],
    // The Knocker, in the middle of the sump: for a group (docs/mine.md).
    ['knocker', 'sump', 0.5, 0.6, 32],
  ],
};

/**
 * What a kill on each level adds to the enemy's own drops: the epic, legendary and mythic materials that stage 1 took off
 * the surface's elites come back here, rarer the deeper. [material, chance, fewest, most].
 */
export const MINE_DROPS: Partial<Record<PlaceId, ReadonlyArray<[string, number, number, number]>>> = {
  fathom30: [['obsidian_alloy', 0.1, 1, 1], ['neon_kyanite', 0.08, 1, 1], ['colossus_hide', 0.06, 1, 1]],
  fathom60: [['obsidian_alloy', 0.12, 1, 2], ['magma_scale', 0.1, 1, 1], ['chronium', 0.08, 1, 1], ['memory_crystal', 0.04, 1, 1], ['orichalcum', 0.03, 1, 1]],
  fathom100: [['orichalcum', 0.12, 1, 2], ['dusk_ruby', 0.08, 1, 1], ['heartbark', 0.08, 1, 1], ['aurorium_gold', 0.06, 1, 1], ['abyss_amethyst', 0.03, 1, 1]],
};

/** The best a found blueprint can be on each level (rarity index): rare to 10 fathoms, as on the surface, then a rarity
 *  more for each level below. */
export const MINE_FIND_MAX: Partial<Record<PlaceId, number>> = { adit: 2, fathom10: 2, fathom30: 3, fathom60: 4, fathom100: 5 };

/** The deep levels' finds come from the paths' generator at depths past the paths' own (DEPTH_RARITY 4-6). */
const FIND_DEPTH: Partial<Record<PlaceId, number>> = { fathom30: 4, fathom60: 5, fathom100: 6 };
const PATHS = ['ashfall', 'rimeglass', 'thornveil'] as const;

/**
 * What a kill at this point adds, down the mine: the level's deep drops, and how good a blueprint it can give. On the deep
 * levels a find is a path's (the mine is under all three: which one comes from the enemy's id, so it costs no roll).
 */
export function mineReward(p: Vec2, enemyId = ''): { max: number; drops: ReadonlyArray<[string, number, number, number]>; area?: (typeof PATHS)[number]; depth?: number } | null {
  const pl = placeAt(p);
  if (!pl || pl.id === 'depths') return null;
  const depth = FIND_DEPTH[pl.id];
  const out = { max: MINE_FIND_MAX[pl.id] ?? 2, drops: MINE_DROPS[pl.id] ?? [] };
  if (depth === undefined) return out;
  let h = 0;
  for (const c of enemyId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return { ...out, area: PATHS[h % PATHS.length], depth };
}

/** Seam nodes stand this far from the wall, and this far apart. */
const OFF_WALL = 1.1;
const STEP = 3;

const pick = <T>(R: Rand, list: readonly T[]): T => list[Math.floor(R() * list.length) % list.length];

/**
 * Everything on the paths that's dug with a pickaxe and isn't alive (metals, shards, crystals, salts and copper; not the
 * woods, nor ichor), with the biome it's from: the mine is under all of them.
 */
export const MINE_ORES: ReadonlyArray<{ id: string; biome: string; rarity: RarityId }> = BIOMES.flatMap((b) =>
  paletteAll(b).flatMap((id) => {
    const info = materialInfo(id);
    const organic = (info?.traits as Record<string, number> | undefined)?.organic ?? 0;
    return info && info.tool === 'pickaxe' && info.kind !== 'wood' && organic < 0.5 ? [{ id, biome: b.id, rarity: info.rarity }] : [];
  }),
);
const ORES = MINE_ORES;

function rollLevelRarity(R: Rand, weights: readonly number[]): number {
  const total = weights.reduce((a, b) => a + b, 0);
  let x = R() * total;
  for (let i = 0; i < weights.length; i++) if ((x -= weights[i]) < 0) return i;
  return 0;
}

/** Is there an opening (another room or tunnel) just past this wall spot? Seams leave doorways clear. */
const opening = (pl: Place, room: PlaceRoom, x: number, z: number): boolean =>
  pl.rooms.some((r) => r !== room && x >= r.minX - 2 && x <= r.maxX + 2 && z >= r.minZ - 2 && z <= r.maxZ + 2);

/** Seams keep 4 m from the level's ways up and down (the ladder, a winze and its windlass), so E there means the way. */
const nearWay = (pl: Place, x: number, z: number): boolean =>
  [pl.arrival, pl.wayUp, ...PLACES.filter((b) => b.above === pl.id).flatMap((b) => [b.wayDown, b.exit])].some((w) => Math.hypot(w.x - x, w.z - z) <= 4);

/** A seam along one wall of a room: spots from the wall's middle outwards, kept clear of doorways. */
function seamSpots(pl: Place, room: PlaceRoom, wall: 'n' | 's' | 'e' | 'w', n: number): Array<{ x: number; z: number; yaw: number }> {
  const alongX = wall === 'n' || wall === 's';
  const lo = alongX ? room.minX : room.minZ;
  const hi = alongX ? room.maxX : room.maxZ;
  const mid = (lo + hi) / 2;
  const fixed = wall === 'n' ? room.maxZ - OFF_WALL : wall === 's' ? room.minZ + OFF_WALL : wall === 'e' ? room.maxX - OFF_WALL : room.minX + OFF_WALL;
  // Facing out of the wall, into the room.
  const yaw = wall === 'n' ? Math.PI : wall === 's' ? 0 : wall === 'e' ? -Math.PI / 2 : Math.PI / 2;
  // Spots every STEP along the wall from its middle, kept 2 m from its ends and clear of doorways; the n nearest the middle.
  const spots: Array<{ x: number; z: number; yaw: number; along: number }> = [];
  for (let j = -20; j <= 20; j++) {
    const along = mid + j * STEP;
    if (along < lo + 2 || along > hi - 2) continue;
    const x = alongX ? along : fixed;
    const z = alongX ? fixed : along;
    if (!opening(pl, room, x, z) && !nearWay(pl, x, z)) spots.push({ x, z, yaw, along });
  }
  return spots
    .sort((a, b) => Math.abs(a.along - mid) - Math.abs(b.along - mid))
    .slice(0, n)
    .sort((a, b) => a.along - b.along)
    .map(({ x, z, yaw: y }) => ({ x, z, yaw: y }));
}

export interface MinePlan {
  nodes: NodeDef[];
  spawns: EnemySpawn[];
}

/** Plan one level: its seams and keepers. */
export function planLevel(pl: Place, index: number): MinePlan {
  const R = rng(`wheal-orla|${pl.id}`);
  const nodes: NodeDef[] = [];
  const weights = MINE_RARITY[pl.id];
  for (const [roomId, count] of Object.entries(SEAMS[pl.id] ?? {})) {
    const room = pl.rooms.find((r) => r.id === roomId)!;
    // The room's walls, longest first; each seam takes the next one.
    const walls = (['n', 's', 'e', 'w'] as const)
      .map((w) => ({ w, len: w === 'n' || w === 's' ? room.maxX - room.minX : room.maxZ - room.minZ }))
      .sort((a, b) => b.len - a.len || 'nsew'.indexOf(a.w) - 'nsew'.indexOf(b.w));
    for (let s = 0; s < count; s++) {
      const ri = rollLevelRarity(R, weights);
      const pool = ORES.filter((o) => RIDX[o.rarity] === ri);
      const ore = pick(R, pool.length ? pool : ORES.filter((o) => o.rarity === 'common'));
      const n = 3 + Math.floor(R() * 3);
      const spots = seamSpots(pl, room, walls[s % walls.length].w, n);
      spots.forEach((p, i) => {
        const grade = Math.round((0.25 + (0.6 * i) / Math.max(1, spots.length - 1) + (R() - 0.5) * 0.1) * 100) / 100;
        nodes.push({
          id: `m${index}_${nodes.length + 1}`,
          material: (RESOURCES[ore.id]?.game ?? ore.id) as MaterialId,
          pos: { x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100 },
          scale: 0.75 + RIDX[ore.rarity] * 0.14,
          yaw: Math.round((p.yaw * 180) / Math.PI + (R() - 0.5) * 30),
          kind: 'rock',
          look: ore.id,
          rarity: ore.rarity,
          grade: Math.min(1, Math.max(0, grade)),
          biome: ore.biome,
        });
      });
    }
  }
  const spawns: EnemySpawn[] = (KEEPERS[pl.id] ?? []).map(([type, roomId, fx, fz, level], i) => {
    const room = pl.rooms.find((r) => r.id === roomId)!;
    return {
      id: `mine-${pl.id}-${i + 1}`,
      type,
      pos: { x: Math.round((room.minX + (room.maxX - room.minX) * fx) * 10) / 10, z: Math.round((room.minZ + (room.maxZ - room.minZ) * fz) * 10) / 10 },
      // Facing back towards the way in.
      yaw: Math.PI,
      level,
    };
  });
  return { nodes, spawns };
}

const PLANS = MINE_LEVELS.map((pl, i) => planLevel(pl, i));

/** Wheal Orla's seams, every level's. */
export const MINE_NODES: NodeDef[] = PLANS.flatMap((p) => p.nodes);
/** Wheal Orla's keepers: world enemies, which respawn as the world's do; only players down there are sent them. */
export const MINE_SPAWNS: EnemySpawn[] = PLANS.flatMap((p) => p.spawns);
