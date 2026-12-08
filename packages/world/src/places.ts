/**
 * Places under the world (docs/mine.md): regions of their own, far east of everything, that the server moves players
 * into and out of. The Foundry Depths (depths.ts) is one, a copy for each party; the levels of Wheal Orla, the mine under
 * the Ironglass Quarry, are the others, one copy that everyone shares.
 *
 * Inside a place's region the ground is its floor (`terrainHeight`), its rooms and tunnels are the walkable area
 * (`playableSdf`), and its walls and roof are colliders (`buildGameColliders`): movement, the server's checks and the
 * enemies need nothing more. Each level is its own region rather than one under another, because the ground is a
 * heightfield and gathering and hits are measured on the ground plane.
 *
 * Coordinates are absolute metres, like the rest of the world.
 */
import type { Vec2 } from '@alloy/game-rules';
import type { Collider } from './Colliders';
import type { BaseZoneId, FrontierEnemyType, FrontierZoneId } from './Layout';
import {
  DEPTHS_ARRIVAL,
  DEPTHS_EXIT,
  DEPTHS_FLOOR,
  DEPTHS_REGION,
  DEPTHS_ROOMS,
  DEPTHS_WALL_HEIGHT,
  DEPTHS_WAY_DOWN,
  DEPTHS_WAY_UP,
  depthsWalls,
} from './depths';

export type PlaceId = 'depths' | 'adit' | 'fathom10' | 'fathom30' | 'fathom60' | 'fathom100' | PocketId;

/** The hidden ways (docs/pockets.md): one on each new path. */
export type PocketId = 'pocket_ashfall' | 'pocket_rimeglass' | 'pocket_thornveil';

export interface PlaceRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** A room or a tunnel: named rooms are announced as a player walks in. */
export interface PlaceRoom extends PlaceRect {
  id: string;
  name: string;
}

export interface PlaceSpot {
  x: number;
  z: number;
  yaw: number;
}

export interface Place {
  id: PlaceId;
  /** What players see: the banner on arrival, the prompt at the way down. */
  name: string;
  /** Inside it, the ground is this place's floor. */
  region: PlaceRect;
  floor: number;
  wallHeight: number;
  /** A roof this high over the floor keeps the camera inside (null: none yet). */
  roof: number | null;
  rooms: readonly PlaceRoom[];
  /** The area it counts as, for levels, finds and the adapting world. */
  zone: BaseZoneId | FrontierZoneId;
  /** One copy that everyone shares (the mine), or one for each party (the Depths). */
  shared: boolean;
  /** Where players arrive coming down, and come back to after falling. */
  arrival: PlaceSpot;
  /** Where E takes a player back up. */
  wayUp: Vec2;
  /** Where the way down into it is: on the surface, or in the place above. */
  wayDown: Vec2;
  /** Where players come out again above, facing away from the way down. */
  exit: PlaceSpot;
  /** The place the way down is in (null: the surface). */
  above: PlaceId | null;
  /** What it takes to go down into it: the server checks the tool in hand and the mining level. */
  gate: { toolTier: number; mining: number } | null;
  /** Its walls, as colliders. */
  walls: () => Collider[];
}

/** How close to a way down (or up) a player must stand to use it. */
export const PLACE_REACH = 3;
const WALL = 1;

const rect = (id: string, name: string, minX: number, maxX: number, minZ: number, maxZ: number): PlaceRoom => ({ id, name, minX, maxX, minZ, maxZ });

const inRect = (r: PlaceRect, x: number, z: number): boolean => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;

/**
 * Walls round any set of rooms and tunnels laid edge to edge on whole metres: every metre square outside them that
 * touches them (corners too) is wall, merged into long boxes so there are few colliders.
 */
export function wallsAround(rooms: readonly PlaceRect[], floor: number, height: number): Collider[] {
  const minX = Math.min(...rooms.map((r) => r.minX)) - WALL;
  const maxX = Math.max(...rooms.map((r) => r.maxX)) + WALL;
  const minZ = Math.min(...rooms.map((r) => r.minZ)) - WALL;
  const maxZ = Math.max(...rooms.map((r) => r.maxZ)) + WALL;
  const open = (x: number, z: number): boolean => rooms.some((r) => x + 0.5 > r.minX && x + 0.5 < r.maxX && z + 0.5 > r.minZ && z + 0.5 < r.maxZ);
  const top = floor + height;
  // Runs of wall along x, row by row; a run the same as the one in the row before grows that box instead.
  const out: Collider[] = [];
  let before = new Map<string, Collider & { type: 'box' }>();
  for (let z = minZ; z < maxZ; z++) {
    const now = new Map<string, Collider & { type: 'box' }>();
    let start: number | null = null;
    for (let x = minX; x <= maxX; x++) {
      let wall = false;
      if (x < maxX && !open(x, z)) for (let dz = -1; dz <= 1 && !wall; dz++) for (let dx = -1; dx <= 1 && !wall; dx++) wall = open(x + dx, z + dz);
      if (wall && start === null) start = x;
      if (!wall && start !== null) {
        const key = `${start},${x}`;
        const grow = before.get(key);
        if (grow) {
          grow.maxZ = z + 1;
          now.set(key, grow);
        } else {
          const box: Collider & { type: 'box' } = { type: 'box', minX: start, maxX: x, minZ: z, maxZ: z + 1, top };
          out.push(box);
          now.set(key, box);
        }
        start = null;
      }
    }
    before = now;
  }
  return out;
}

/** The roof: a slab over the whole region that the camera meets and players walk under. */
export function roofOf(p: Place): Collider | null {
  if (p.roof === null) return null;
  const { minX, maxX, minZ, maxZ } = p.region;
  return { type: 'box', minX, maxX, minZ, maxZ, bottom: p.floor + p.roof, top: p.floor + p.roof + 40 };
}

/** The Foundry Depths, as it was built (depths.ts): its walls are its own, and its doors each copy's. */
const DEPTHS: Place = {
  id: 'depths',
  name: 'The Foundry Depths',
  region: DEPTHS_REGION,
  floor: DEPTHS_FLOOR,
  wallHeight: DEPTHS_WALL_HEIGHT,
  roof: null,
  rooms: DEPTHS_ROOMS,
  zone: 'foundry',
  shared: false,
  arrival: DEPTHS_ARRIVAL,
  wayUp: DEPTHS_WAY_UP,
  wayDown: DEPTHS_WAY_DOWN,
  exit: DEPTHS_EXIT,
  above: null,
  gate: null,
  walls: depthsWalls,
};

/*
 * Wheal Orla (Cornish hwel, "mine, workings"), under the Ironglass Quarry, named for the smith its ore goes to. Its adit
 * (Latin aditus, "an entrance") opens in the quarry's east cliff; its levels are named, as Cornish mines' were, by
 * their depth in fathoms below the adit.
 */
const MINE_HEIGHT = 6;
const MINE_ROOF = 5.5;

/** The adit: a shallow cave of common ore, part of the first hour. The winze at the back goes down. */
const ADIT_ROOMS: readonly PlaceRoom[] = [
  rect('adit', 'The Adit', 1238, 1242, 0, 24),
  rect('old_stope', 'The Old Stope', 1226, 1254, 24, 48),
  rect('crosscut', 'The Crosscut', 1254, 1278, 34, 38),
  rect('old_workings', 'The Old Workings', 1278, 1298, 22, 52),
  rect('winze_drift', 'The Winze Drift', 1238, 1242, 48, 64),
  rect('winze_head', 'The Winze Head', 1232, 1248, 64, 76),
];

/** The 10-fathom level: drifts east and west to two stopes, and north to the lode. */
const FATHOM10_ROOMS: readonly PlaceRoom[] = [
  rect('plat', 'The Plat', 1434, 1446, 0, 12),
  rect('west_drift', 'The West Drift', 1410, 1434, 4, 8),
  rect('west_stope', 'The West Stope', 1388, 1410, 0, 26),
  rect('east_drift', 'The East Drift', 1446, 1470, 4, 8),
  rect('east_stope', 'The East Stope', 1470, 1492, 0, 26),
  rect('north_drift', 'The North Drift', 1438, 1442, 12, 40),
  rect('lode', 'The Lode', 1424, 1456, 40, 66),
];

/**
 * Where the adit opens: in the quarry's east cliff (its cliff wall at 120 degrees round the pit), beside the steam pumphouse,
 * facing into the pit (quarry centre 40, 168; radius 32), 25 m out, just in front of the cliff's face. Clear of
 * the watchtower, the lamps and the ore.
 */
export const ADIT_MOUTH: PlaceSpot = { x: 61.65, z: 155.5, yaw: Math.atan2(40 - 61.65, 168 - 155.5) };

const ADIT: Place = {
  id: 'adit',
  name: 'Wheal Orla: the Adit',
  region: { minX: 1180, maxX: 1300, minZ: -20, maxZ: 120 },
  floor: 0,
  wallHeight: MINE_HEIGHT,
  roof: MINE_ROOF,
  rooms: ADIT_ROOMS,
  zone: 'quarry',
  shared: true,
  arrival: { x: 1240, z: 3, yaw: 0 },
  wayUp: { x: 1240, z: 1 },
  wayDown: { x: ADIT_MOUTH.x, z: ADIT_MOUTH.z },
  exit: { x: ADIT_MOUTH.x + Math.sin(ADIT_MOUTH.yaw) * 3, z: ADIT_MOUTH.z + Math.cos(ADIT_MOUTH.yaw) * 3, yaw: ADIT_MOUTH.yaw },
  above: null,
  gate: null,
  walls: () => wallsAround(ADIT_ROOMS, 0, MINE_HEIGHT),
};

const FATHOM10: Place = {
  id: 'fathom10',
  name: 'Wheal Orla: the 10-Fathom Level',
  region: { minX: 1380, maxX: 1500, minZ: -20, maxZ: 120 },
  floor: 0,
  wallHeight: MINE_HEIGHT,
  roof: MINE_ROOF,
  rooms: FATHOM10_ROOMS,
  zone: 'quarry',
  shared: true,
  arrival: { x: 1440, z: 5, yaw: 0 },
  wayUp: { x: 1440, z: 2 },
  wayDown: { x: 1240, z: 72 },
  exit: { x: 1240, z: 68, yaw: Math.PI },
  above: 'adit',
  gate: { toolTier: 2, mining: 10 },
  walls: () => wallsAround(FATHOM10_ROOMS, 0, MINE_HEIGHT),
};

/*
 * The deeper levels, each 200 m east of the one above, so nobody on one is ever near anybody on another. Each is reached by
 * a winze in the middle of the level above's lode, clear of its seams; each asks for a better pickaxe and more Mining. The
 * names of their rooms are the Cornish mines' own words: a plat is the landing at a shaft, a drift a level tunnel, a
 * crosscut one driven across the lodes, a stope where ore is cut, a caunter lode one that crosses the others, and the sump
 * the bottom, where the water gathers. The Knocker keeps the sump (docs/mine.md).
 */
const level = (id: PlaceId, name: string, x0: number, rooms: readonly PlaceRoom[], above: PlaceId, wayDown: { x: number; z: number }, gate: { toolTier: number; mining: number }): Place => ({
  id,
  name,
  region: { minX: x0 - 60, maxX: x0 + 60, minZ: -20, maxZ: 120 },
  floor: 0,
  wallHeight: MINE_HEIGHT,
  roof: MINE_ROOF,
  rooms,
  zone: 'quarry',
  shared: true,
  arrival: { x: x0, z: 5, yaw: 0 },
  wayUp: { x: x0, z: 2 },
  wayDown,
  exit: { x: wayDown.x, z: wayDown.z - 3.5, yaw: Math.PI },
  above,
  gate,
  walls: () => wallsAround(rooms, 0, MINE_HEIGHT),
});

/** The 30-fathom level: a drift north from the plat, crosscuts to two stopes, and the caunter lode. */
const FATHOM30_ROOMS: readonly PlaceRoom[] = [
  rect('plat', 'The Plat', 1634, 1646, 0, 12),
  rect('main_drift', 'The Main Drift', 1638, 1642, 12, 44),
  rect('west_crosscut', 'The West Crosscut', 1606, 1638, 26, 30),
  rect('west_stope', 'The West Stope', 1586, 1606, 14, 42),
  rect('east_crosscut', 'The East Crosscut', 1642, 1674, 26, 30),
  rect('east_stope', 'The East Stope', 1674, 1694, 14, 42),
  rect('caunter_lode', 'The Caunter Lode', 1620, 1660, 44, 76),
];

/** The 60-fathom level: an incline up to the crossing, drifts to two stopes, and north to the great lode. */
const FATHOM60_ROOMS: readonly PlaceRoom[] = [
  rect('plat', 'The Plat', 1834, 1846, 0, 12),
  rect('incline', 'The Incline', 1838, 1842, 12, 30),
  rect('crossing', 'The Crossing', 1826, 1854, 30, 46),
  rect('west_drift', 'The West Drift', 1804, 1826, 36, 40),
  rect('west_stope', 'The West Stope', 1784, 1804, 24, 58),
  rect('east_drift', 'The East Drift', 1854, 1876, 36, 40),
  rect('east_stope', 'The East Stope', 1876, 1896, 24, 58),
  rect('north_drift', 'The North Drift', 1838, 1842, 46, 70),
  rect('great_lode', 'The Great Lode', 1820, 1860, 70, 100),
];

/** The 100-fathom level, the bottom: crosscuts to two stopes, and the sump, where the Knocker is. */
const FATHOM100_ROOMS: readonly PlaceRoom[] = [
  rect('plat', 'The Plat', 2034, 2046, 0, 12),
  rect('deep_drift', 'The Deep Drift', 2038, 2042, 12, 36),
  rect('west_crosscut', 'The West Crosscut', 2010, 2038, 22, 26),
  rect('west_stope', 'The West Stope', 1990, 2010, 12, 40),
  rect('east_crosscut', 'The East Crosscut', 2042, 2070, 22, 26),
  rect('east_stope', 'The East Stope', 2070, 2090, 12, 40),
  rect('sump', 'The Sump', 2016, 2064, 36, 84),
];

const FATHOM30 = level('fathom30', 'Wheal Orla: the 30-Fathom Level', 1640, FATHOM30_ROOMS, 'fathom10', { x: 1440, z: 47 }, { toolTier: 3, mining: 20 });
const FATHOM60 = level('fathom60', 'Wheal Orla: the 60-Fathom Level', 1840, FATHOM60_ROOMS, 'fathom30', { x: 1640, z: 64 }, { toolTier: 4, mining: 30 });
const FATHOM100 = level('fathom100', 'Wheal Orla: the 100-Fathom Level', 2040, FATHOM100_ROOMS, 'fathom60', { x: 1840, z: 88 }, { toolTier: 5, mining: 40 });

/*
 * The hidden ways (docs/pockets.md): small caves, one for each new path, reached through a portal on the surface that only
 * a player who has earned it sees. Each party gets its own copy, as in the Depths. Each holds a chest with a blueprint
 * and what it takes to make it; the Deepwood's is kept by a secret boss. Their names are plain until they're given ones.
 */
export interface PocketPortal {
  id: PocketId;
  /** The path it's on. */
  biome: 'ashfall' | 'rimeglass' | 'thornveil';
  /** Where the portal stands on the surface, facing the way players come to it. */
  at: PlaceSpot;
}

/** Where each portal is: off the beaten way, clear of everything the paths place (tested). */
const portal = (id: PocketId, biome: PocketPortal['biome'], x: number, z: number, fromX: number, fromZ: number): PocketPortal => ({ id, biome, at: { x, z, yaw: Math.atan2(fromX - x, fromZ - z) } });
export const POCKET_PORTALS: readonly PocketPortal[] = [
  // At the back of the Vent Ridge ledge, off the Slagfall Gorge, behind the vents.
  portal('pocket_ashfall', 'ashfall', 117.5, -47, 108, -46),
  // At the back of the Icefall Shelf, past its seam.
  portal('pocket_rimeglass', 'rimeglass', -134.5, 28, -127, 34),
  // On the bank of the river's mere, east of the Sunken Grove.
  portal('pocket_thornveil', 'thornveil', 31.3, -127, 35, -118),
];
export const pocketPortal = (id: PocketId): PocketPortal => POCKET_PORTALS.find((p) => p.id === id)!;

/** A hidden way: a short way in, and a hollow at its end (larger for the boss's), with its chest at the back. */
function pocket(id: PocketId, name: string, x0: number, zone: FrontierZoneId, big: boolean): Place {
  const half = big ? 11 : 8;
  const rooms = [rect('way_in', 'The Way In', x0 - 2, x0 + 2, 0, 10), rect('cave', 'The Cave', x0 - half, x0 + half, 10, big ? 36 : 26)];
  const at = pocketPortal(id).at;
  return {
    id,
    name,
    region: { minX: x0 - 40, maxX: x0 + 40, minZ: -20, maxZ: 60 },
    floor: 0,
    wallHeight: MINE_HEIGHT,
    roof: MINE_ROOF,
    rooms,
    zone,
    shared: false,
    arrival: { x: x0, z: 3, yaw: 0 },
    wayUp: { x: x0, z: 1 },
    wayDown: { x: at.x, z: at.z },
    exit: { x: at.x + Math.sin(at.yaw) * 2.4, z: at.z + Math.cos(at.yaw) * 2.4, yaw: at.yaw },
    above: null,
    gate: null,
    walls: () => wallsAround(rooms, 0, MINE_HEIGHT),
  };
}

/** Each hidden way's place, east of Wheal Orla's levels. */
export const POCKET_PLACES: readonly Place[] = [
  pocket('pocket_ashfall', 'Under Vent Ridge', 2240, 'slagfall_gorge', false),
  pocket('pocket_rimeglass', 'Under the Icefall Shelf', 2340, 'rimeglass_hollow', false),
  pocket('pocket_thornveil', 'Under the Mere', 2440, 'sunken_grove', true),
];

/** Where each hidden way's chest stands: at the back of its hollow, facing the way in. */
export function pocketChest(id: PocketId): PlaceSpot {
  const pl = POCKET_PLACES.find((p) => p.id === id)!;
  const hollow = pl.rooms[1];
  return { x: (hollow.minX + hollow.maxX) / 2, z: hollow.maxZ - 2.5, yaw: Math.PI };
}

/**
 * Who keeps a hidden way: the Deepwood's has a secret boss in the middle of its hollow, facing the way in, and its chest
 * won't open while it stands. Each party's copy has its own, which doesn't come back once it falls.
 */
export const POCKET_KEEPERS: Partial<Record<PocketId, { type: FrontierEnemyType; at: PlaceSpot; level: number }>> = {
  pocket_thornveil: (() => {
    const hollow = POCKET_PLACES.find((p) => p.id === 'pocket_thornveil')!.rooms[1];
    return { type: 'mere_keeper', at: { x: (hollow.minX + hollow.maxX) / 2, z: (hollow.minZ + hollow.maxZ) / 2, yaw: Math.PI }, level: 30 };
  })(),
};

export const PLACES: readonly Place[] = [DEPTHS, ADIT, FATHOM10, FATHOM30, FATHOM60, FATHOM100, ...POCKET_PLACES];

/** Wheal Orla's levels, from the top down. */
export const MINE_LEVELS: readonly Place[] = [ADIT, FATHOM10, FATHOM30, FATHOM60, FATHOM100];

export const placeById = (id: PlaceId): Place => PLACES.find((p) => p.id === id)!;

/** Where a player in a place comes out above, all the way up: characters are saved there, and restart there. */
export function surfaceExit(pl: Place): PlaceSpot {
  let p = pl;
  while (p.above) p = placeById(p.above);
  return p.exit;
}

/** The place a point is in (null: the world above). */
export function placeAt(p: Vec2): Place | null {
  for (const pl of PLACES) if (inRect(pl.region, p.x, p.z)) return pl;
  return null;
}

/** The room or tunnel at a point (null between them, or outside the place). */
export function roomIn(pl: Place, p: Vec2): PlaceRoom | null {
  for (const r of pl.rooms) if (p.x >= r.minX && p.x <= r.maxX && p.z >= r.minZ && p.z < r.maxZ) return r;
  return null;
}

/** Signed distance from a place's rooms (negative inside), for `playableSdf` there. */
export function placeSdf(pl: Place, p: Vec2): number {
  let d = Infinity;
  for (const r of pl.rooms) {
    const dx = Math.max(r.minX - p.x, 0, p.x - r.maxX);
    const dz = Math.max(r.minZ - p.z, 0, p.z - r.maxZ);
    const outside = Math.hypot(dx, dz);
    const inside = Math.min(p.x - r.minX, r.maxX - p.x, p.z - r.minZ, r.maxZ - p.z);
    d = Math.min(d, outside > 0 ? outside : -inside);
  }
  return d;
}

/** The rock heaped round the adit's mouth (MineWorld.mouth draws it): circles either side of the opening and behind it. */
export function mouthColliders(): Collider[] {
  const { x, z, yaw } = ADIT_MOUTH;
  // The mouth's own frame: +z towards the pit, +x to its right.
  const at = (lx: number, lz: number) => ({ x: x + Math.cos(yaw) * lx + Math.sin(yaw) * lz, z: z - Math.sin(yaw) * lx + Math.cos(yaw) * lz });
  // Tops are heights, not heights above the ground: the quarry's rim there is under 3 m.
  return [
    { type: 'circle', ...at(-2.6, -1.6), r: 1.4, top: 8 },
    { type: 'circle', ...at(2.6, -1.6), r: 1.4, top: 8 },
    { type: 'circle', ...at(0, -3.2), r: 1.8, top: 8 },
  ];
}

/** Every place's walls and roof, and the rock round the adit's mouth, for the world's colliders (server and browser build the same). */
export function placeColliders(): Collider[] {
  const out: Collider[] = [...mouthColliders()];
  for (const pl of PLACES) {
    out.push(...pl.walls());
    const roof = roofOf(pl);
    if (roof) out.push(roof);
  }
  return out;
}
