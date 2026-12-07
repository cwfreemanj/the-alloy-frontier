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
import type { BaseZoneId } from './Layout';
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

export type PlaceId = 'depths' | 'adit' | 'fathom10';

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
  /** The first slice's area it counts as, for levels, finds and the adapting world. */
  zone: BaseZoneId;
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

export const PLACES: readonly Place[] = [DEPTHS, ADIT, FATHOM10];

/** Wheal Orla's levels, from the top down. */
export const MINE_LEVELS: readonly Place[] = [ADIT, FATHOM10];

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
