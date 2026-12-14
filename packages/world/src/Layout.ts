/**
 * Emberhold Frontier region layout (GDD 5.2). One continuous map; zones are
 * labels on a single terrain, not separately loaded levels.
 * Coordinates are metres. +Z is north (village -> foundry) and +X is west: seen from above with north up, +X is on
 * the left, as the camera shows it (facing north, west is on your left). Until 10 Dec 2026 the names had +X as east,
 * a mirrored compass; the East and West gates' names were swapped then (docs/map.md).
 */
import type { BlueprintArea, MaterialId } from '@alloy/item-gen';
import type { Vec2 } from '@alloy/game-rules';
import { FRONTIER_ZONES, branchSdf } from './frontierGeometry';
import { distToSegment, distXZ } from './geometry2d';
import { placeAt, placeSdf } from './places';
import { riverWalkSdf } from './rivers';

export { distToSegment, distXZ } from './geometry2d';
export * from './frontierGeometry';

/** The first slice's four areas. */
export type BaseZoneId = 'village' | 'trail' | 'quarry' | 'foundry';
/** The nine zones of the three new paths (frontierGeometry.ts). */
export type FrontierZoneId =
  | 'cinder_steps'
  | 'slagfall_gorge'
  | 'ember_caldera'
  | 'frostbit_pass'
  | 'rimeglass_hollow'
  | 'glacier_heart'
  | 'briar_gate'
  | 'thornveil_deep'
  | 'sunken_grove';

export interface Zone {
  id: BaseZoneId | FrontierZoneId;
  name: string;
  center: Vec2;
  radius: number;
  subtitle: string;
  /** The area's own enemy level (the adaptive world raises it while strong players linger). */
  level: number;
}

/** The first slice's areas (the original playable area is built from these and PATH). */
export const BASE_ZONES: Zone[] = [
  { id: 'village', name: 'Emberhold Village', center: { x: 0, z: 0 }, radius: 34, subtitle: 'Forge, merchant and the Compact\'s last frontier outpost', level: 1 },
  { id: 'trail', name: 'Ironwood Trail', center: { x: 14, z: 82 }, radius: 46, subtitle: 'Scavengers prowl the iron-veined woods', level: 1 },
  { id: 'quarry', name: 'Ironglass Quarry', center: { x: 40, z: 168 }, radius: 32, subtitle: 'Conductive crystal and the constructs that guard it', level: 2 },
  { id: 'foundry', name: 'Dormant Foundry', center: { x: 2, z: 248 }, radius: 30, subtitle: 'An automated forge of the Meridian Network, not quite asleep', level: 4 },
];

/**
 * Every named area: the first slice's, then the nine zones of the new paths (stage 2). A frontier
 * zone's level is the middle of its range; each enemy there carries its own level too.
 */
export const ZONES: Zone[] = [
  ...BASE_ZONES,
  ...FRONTIER_ZONES.map((z): Zone => ({ id: z.id as FrontierZoneId, name: z.name, center: z.center, radius: z.radius, subtitle: z.blurb, level: Math.round((z.level[0] + z.level[1]) / 2) })),
];

/** The trail polyline linking all four areas. */
export const PATH: Vec2[] = [
  { x: 0, z: -14 },
  { x: 0, z: 30 },
  { x: 8, z: 58 },
  { x: 20, z: 92 },
  { x: 30, z: 124 },
  { x: 40, z: 148 },
  { x: 42, z: 168 },
  { x: 34, z: 192 },
  { x: 18, z: 212 },
  { x: 4, z: 226 },
  { x: 2, z: 248 },
];

export const PLAYER_SPAWN: Vec2 & { yaw: number } = { x: 0, z: -4, yaw: 0 };
export const RESPAWN_POINT: Vec2 = { x: -2, z: 2 };

export const NPCS = {
  orla: { id: 'orla', name: 'Master Smith Orla', role: 'Blacksmith · Quest giver', pos: { x: -9, z: 7 }, yaw: 0.9 },
  bram: { id: 'bram', name: 'Bram the Trader', role: 'Merchant', pos: { x: 11, z: 5 }, yaw: -1.2 },
  // The herb-wife (9 Dec 2026, the creative director's): herbs and cooking. South-west of the square, by the road in.
  ubrella: { id: 'ubrella', name: 'Ubrella', role: 'Herb-wife · Herbs and cooking', pos: { x: 6, z: -5 }, yaw: -0.9 },
} as const;
export type NpcId = keyof typeof NPCS;

/** The contract board on the village square, between the well and Bram's stall (docs/contracts.md). yaw: the way its face points (atan2(dx, dz)), toward the square. */
export const CONTRACT_BOARD = { x: 7.5, z: 11, yaw: -2.4 } as const;

/** Orla's anvil, inside the forge in front of the hearth (FORGE_PLAN.anvil; the baked scene places the model here). */
export const FORGE_ANVIL: Vec2 = { x: -15.03, z: 14.81 };
export const TRAINING_POST: Vec2 = { x: 5, z: -10 };

export interface NodeDef {
  id: string;
  material: MaterialId;
  pos: Vec2;
  /** Visual size (1 = standard node) and facing in degrees; generated seams vary these. */
  scale?: number;
  yaw?: number;
  /** Drawn as part of the instanced scenery (grove trees), not as its own object. */
  instanced?: boolean;
  /**
   * Frontier nodes (stage 2): how the deposit looks. `look` is the frontier resource it shows
   * (a deposit of Emberhold iron yields the game's iron ore), `grade` its place on that
   * resource's colour ramp (0..1), `rarity` the rarity of what it yields.
   */
  kind?: 'rock' | 'tree' | 'patch';
  look?: string;
  grade?: number;
  rarity?: string;
  biome?: string;
}

export const RESOURCE_NODES: NodeDef[] = [
  // Ironwood Trail: iron ore + ironwood
  { id: 'ore-t1', material: 'iron_ore', pos: { x: -6, z: 40 } },
  { id: 'ore-t2', material: 'iron_ore', pos: { x: 16, z: 52 } },
  { id: 'ore-t3', material: 'iron_ore', pos: { x: 3, z: 72 } },
  { id: 'ore-t4', material: 'iron_ore', pos: { x: 30, z: 88 } },
  { id: 'ore-t5', material: 'iron_ore', pos: { x: 14, z: 108 } },
  { id: 'ore-t6', material: 'iron_ore', pos: { x: 38, z: 116 } },
  { id: 'wood-t1', material: 'ironwood', pos: { x: 10, z: 36 } },
  { id: 'wood-t2', material: 'ironwood', pos: { x: -4, z: 60 } },
  { id: 'wood-t3', material: 'ironwood', pos: { x: 28, z: 70 } },
  { id: 'wood-t4', material: 'ironwood', pos: { x: 8, z: 96 } },
  // Ironglass Quarry
  { id: 'glass-q1', material: 'ironglass', pos: { x: 30, z: 160 } },
  { id: 'glass-q2', material: 'ironglass', pos: { x: 50, z: 158 } },
  { id: 'glass-q3', material: 'ironglass', pos: { x: 46, z: 178 } },
  { id: 'glass-q4', material: 'ironglass', pos: { x: 32, z: 178 } },
  { id: 'glass-q5', material: 'ironglass', pos: { x: 54, z: 170 } },
  { id: 'ore-q1', material: 'iron_ore', pos: { x: 26, z: 170 } },
  { id: 'ore-q2', material: 'iron_ore', pos: { x: 44, z: 150 } },
];

/** The enemies of the three new paths (stage 2; models are placeholders until the creative director's arrive). */
export type FrontierEnemyType =
  | 'cinder_scavenger'
  | 'slaghound'
  | 'magma_warden'
  | 'rime_stalker'
  | 'glass_wisp'
  | 'frost_colossus'
  | 'thorn_scavenger'
  | 'bramble_beast'
  | 'grove_matriarch'
  /** Wheal Orla's guardian, in the sump of the 100-fathom level (docs/mine.md). */
  | 'knocker'
  /** The Deepwood's hidden way's secret boss, in a party's copy of the cave under the mere (docs/pockets.md). */
  | 'mere_keeper'
  // The second roster (docs/enemies.md).
  | 'tuyere'
  | 'clinker'
  | 'frazil'
  | 'penitent'
  | 'woodwose'
  | 'puckfist';

export interface EnemySpawn {
  id: string;
  type: 'scavenger' | 'sentinel' | 'warden' | 'dummy' | 'raider' | 'raider_captain' | 'sow' | 'pig' | FrontierEnemyType;
  pos: Vec2;
  yaw: number;
  patrol?: Vec2[];
  /** This enemy's own level (frontier enemies vary within a zone); the area's level otherwise. */
  level?: number;
}

/**
 * Raids on Emberhold (AF-011, docs/raids.md). Raiders appear on the trail just north of the
 * village, walk in, and patrol the village (their home, so they never leave it). After a lost
 * raid the Captain camps on the Ironwood Trail. All points are clear of colliders (tested).
 */
export const RAID_POINTS = {
  /** Where raiders appear, at the mouth of the trail (they spread out to the sides). */
  entry: { x: 3, z: 42 } as Vec2,
  /** The raiders' home: the village square. */
  home: { x: 0, z: 4 } as Vec2,
  /** The route they walk through the village. */
  patrol: [{ x: 2, z: 24 }, { x: -6, z: 14 }, { x: 7, z: 2 }, { x: -5, z: -3 }, { x: 8, z: 14 }] as Vec2[],
  /** The Captain's camp after a lost raid. */
  camp: { x: 12, z: 68 } as Vec2,
  /** The watchtower whose lookout sounds the horn. */
  watchtower: { x: 19, z: 22 } as Vec2,
};

export const ENEMY_SPAWNS: EnemySpawn[] = [
  { id: 'dummy-1', type: 'dummy', pos: TRAINING_POST, yaw: Math.PI },
  { id: 'scav-1', type: 'scavenger', pos: { x: 4, z: 46 }, yaw: Math.PI, patrol: [{ x: 4, z: 46 }, { x: 12, z: 54 }, { x: -2, z: 52 }] },
  { id: 'scav-2', type: 'scavenger', pos: { x: 18, z: 78 }, yaw: Math.PI, patrol: [{ x: 18, z: 78 }, { x: 26, z: 82 }, { x: 14, z: 86 }] },
  { id: 'scav-3', type: 'scavenger', pos: { x: 24, z: 104 }, yaw: Math.PI, patrol: [{ x: 24, z: 104 }, { x: 32, z: 110 }, { x: 18, z: 112 }] },
  { id: 'scav-4', type: 'scavenger', pos: { x: 34, z: 132 }, yaw: Math.PI, patrol: [{ x: 34, z: 132 }, { x: 40, z: 138 }, { x: 28, z: 136 }] },
  { id: 'sent-1', type: 'sentinel', pos: { x: 38, z: 162 }, yaw: Math.PI },
  { id: 'sent-2', type: 'sentinel', pos: { x: 42, z: 178 }, yaw: Math.PI },
  { id: 'warden', type: 'warden', pos: { x: 2, z: 252 }, yaw: Math.PI },
];

/**
 * How far past the playable area's edge (`playableSdf` 0) a player still climbs before the hills stop them: the ground
 * players can walk on is where `playableSdf` is at most this (Player.ts; the map of the area draws its edge here).
 */
export const HILL_REACH = 4;

/** Everything walkable fits inside (the new paths reach x -137..158, z -162..140). */
export const WORLD_BOUNDS = { minX: -170, maxX: 190, minZ: -190, maxZ: 300 };

export function distToPath(p: Vec2): number {
  let d = Infinity;
  for (let i = 0; i < PATH.length - 1; i++) d = Math.min(d, distToSegment(p, PATH[i], PATH[i + 1]));
  return d;
}

/** Signed distance from the first slice's playable area (negative inside). */
export function basePlayableSdf(p: Vec2): number {
  let d = distToPath(p) - 13;
  for (const z of BASE_ZONES) d = Math.min(d, distXZ(p.x - z.center.x, p.z - z.center.z) - z.radius);
  return d;
}

/** Signed distance from the playable area, the three new paths and the river's banks included (negative inside). */
export function playableSdf(p: Vec2): number {
  const place = placeAt(p);
  if (place) return placeSdf(place, p);
  return Math.min(basePlayableSdf(p), branchSdf(p), riverWalkSdf(p));
}

export function zoneAt(p: Vec2): Zone {
  // A place under the world counts as the area it lies under (the Foundry Depths the Dormant Foundry, Wheal Orla the
  // Ironglass Quarry), for levels, finds and the adapting world.
  const place = placeAt(p);
  if (place) return ZONES.find((z) => z.id === place.zone)!;
  let best = ZONES[0];
  let bestD = Infinity;
  // On the new paths (outside the first slice's ground, and closer to them), only their zones count:
  // a ledge off the Ashfall Rift is the Rift's, even where the Ironwood Trail is nearer.
  const base = basePlayableSdf(p);
  const onBranch = base > 0 && branchSdf(p) < base;
  for (const z of onBranch ? ZONES.slice(BASE_ZONES.length) : BASE_ZONES) {
    const d = distXZ(p.x - z.center.x, p.z - z.center.z) / z.radius;
    if (d < bestD) {
      bestD = d;
      best = z;
    }
  }
  return best;
}

/**
 * Which blueprint area an area's finds are made from: the first slice's areas are their own; a zone on one of the
 * new paths is its path's (frontier stage 5: those blueprints come from the frontier generator).
 */
export function blueprintAreaOf(id: Zone['id']): BlueprintArea {
  if (id === 'village' || id === 'trail' || id === 'quarry' || id === 'foundry') return id;
  return (FRONTIER_ZONES.find((z) => z.id === id)?.biome ?? 'ashfall') as BlueprintArea;
}

/** Where a find is made, for `foundBlueprint`: the area, and on the new paths the zone's depth (1-3). */
export function blueprintWhereOf(id: Zone['id']): { area: BlueprintArea; depth?: number } {
  const z = FRONTIER_ZONES.find((q) => q.id === id);
  return z ? { area: blueprintAreaOf(id), depth: z.depth } : { area: blueprintAreaOf(id) };
}
