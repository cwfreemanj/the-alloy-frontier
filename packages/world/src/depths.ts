/**
 * The Foundry Depths (docs/foundry-depths.md): a region of its own, west of everything, reached only by the server moving a
 * party there. Every party's copy is at these same coordinates; the server keeps them apart. The ground (`terrainHeight`)
 * and the walls (`playableSdf`) know this region, so movement, the server's height check and the enemies need nothing more.
 *
 * Coordinates are absolute metres, like the rest of the world. The rooms run north (+z) from the stairs.
 */
import type { Vec2 } from '@alloy/game-rules';
import type { Collider } from './Colliders';
import type { EnemySpawn } from './Layout';

/** The whole region: inside it, the ground is the Depths' floor. Far from anything else in the world. */
export const DEPTHS_REGION = { minX: 960, maxX: 1040, minZ: -20, maxZ: 140 } as const;
/** The floor's height everywhere in the Depths. */
export const DEPTHS_FLOOR = 0;
/** The walls' height. */
export const DEPTHS_WALL_HEIGHT = 7;

export type DepthsRoomId = 'stairs' | 'charging_floor' | 'bosh' | 'pig_bed';

export interface DepthsRoom {
  id: DepthsRoomId;
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** The rooms, in order. The stairs are where a party arrives and leaves. Names are stand-ins for the creative director. */
export const DEPTHS_ROOMS: readonly DepthsRoom[] = [
  { id: 'stairs', name: 'The Stairs', minX: 994, maxX: 1006, minZ: 0, maxZ: 8 },
  { id: 'charging_floor', name: 'The Charging Floor', minX: 986, maxX: 1014, minZ: 8, maxZ: 40 },
  { id: 'bosh', name: 'The Bosh', minX: 984, maxX: 1016, minZ: 40, maxZ: 72 },
  { id: 'pig_bed', name: 'The Pig Bed', minX: 982, maxX: 1018, minZ: 72, maxZ: 120 },
];

export interface DepthsDoor {
  id: string;
  /** The room it leads out of: it opens when that room is beaten. */
  from: DepthsRoomId;
  z: number;
  minX: number;
  maxX: number;
}

/** The doors between the rooms: each opens when everything in the room before it is beaten. */
export const DEPTHS_DOORS: readonly DepthsDoor[] = [
  { id: 'door_bosh', from: 'charging_floor', z: 40, minX: 997, maxX: 1003 },
  { id: 'door_pig_bed', from: 'bosh', z: 72, minX: 997, maxX: 1003 },
];

/** Where a party arrives (and comes back to after falling), facing into the Depths. */
export const DEPTHS_ARRIVAL = { x: 1000, z: 3, yaw: 0 } as const;
/** The foot of the stairs, where E takes you back up. */
export const DEPTHS_WAY_UP: Vec2 = { x: 1000, z: 1 };
/** The way down, in the Dormant Foundry: beside its core. */
export const DEPTHS_WAY_DOWN: Vec2 = { x: -7, z: 266 };
/** Where players come up again, facing away from the way down. */
export const DEPTHS_EXIT = { x: -7, z: 262, yaw: Math.PI } as const;
/** How close to the way down (or up) a player must stand to use it. */
export const DEPTHS_REACH = 3;

export const inDepths = (p: { x: number; z: number }): boolean =>
  p.x >= DEPTHS_REGION.minX && p.x <= DEPTHS_REGION.maxX && p.z >= DEPTHS_REGION.minZ && p.z <= DEPTHS_REGION.maxZ;

/** The room at a point (null between rooms or outside the Depths). */
export function depthsRoomAt(p: Vec2): DepthsRoom | null {
  for (const r of DEPTHS_ROOMS) if (p.x >= r.minX && p.x <= r.maxX && p.z >= r.minZ && p.z < r.maxZ) return r;
  return null;
}

/** Signed distance from the rooms (negative inside), for `playableSdf` in the Depths. */
export function depthsSdf(p: Vec2): number {
  let d = Infinity;
  for (const r of DEPTHS_ROOMS) {
    const dx = Math.max(r.minX - p.x, 0, p.x - r.maxX);
    const dz = Math.max(r.minZ - p.z, 0, p.z - r.maxZ);
    const outside = Math.hypot(dx, dz);
    const inside = Math.min(p.x - r.minX, r.maxX - p.x, p.z - r.minZ, r.maxZ - p.z);
    d = Math.min(d, outside > 0 ? outside : -inside);
  }
  return d;
}

const T = 1; // wall thickness
const wall = (minX: number, maxX: number, minZ: number, maxZ: number): Collider => ({ type: 'box', minX, maxX, minZ, maxZ, top: DEPTHS_WALL_HEIGHT });

/** The walls, as colliders: the rooms' sides, and the cross walls with a gap for each door. */
export function depthsWalls(): Collider[] {
  const out: Collider[] = [];
  const [stairs, charging, bosh, pig] = DEPTHS_ROOMS;
  // The stairs: back and sides.
  out.push(wall(stairs.minX - T, stairs.maxX + T, stairs.minZ - T, stairs.minZ));
  out.push(wall(stairs.minX - T, stairs.minX, stairs.minZ, stairs.maxZ), wall(stairs.maxX, stairs.maxX + T, stairs.minZ, stairs.maxZ));
  // Each room's sides.
  for (const r of [charging, bosh, pig]) out.push(wall(r.minX - T, r.minX, r.minZ, r.maxZ), wall(r.maxX, r.maxX + T, r.minZ, r.maxZ));
  // The Charging Floor's near wall, either side of the stairs.
  out.push(wall(charging.minX - T, stairs.minX, charging.minZ - T, charging.minZ), wall(stairs.maxX, charging.maxX + T, charging.minZ - T, charging.minZ));
  // Cross walls, wide enough for both rooms, with the door's gap.
  for (const d of DEPTHS_DOORS) {
    const a = DEPTHS_ROOMS.find((r) => r.minZ === d.z) ?? bosh;
    const b = DEPTHS_ROOMS.find((r) => r.maxZ === d.z) ?? charging;
    const minX = Math.min(a.minX, b.minX) - T;
    const maxX = Math.max(a.maxX, b.maxX) + T;
    out.push(wall(minX, d.minX, d.z - T / 2, d.z + T / 2), wall(d.maxX, maxX, d.z - T / 2, d.z + T / 2));
  }
  // The far wall.
  out.push(wall(pig.minX - T, pig.maxX + T, pig.maxZ, pig.maxZ + T));
  return out;
}

/** A closed door, as a collider (the browser and each copy add it, and take it away when it opens). */
export const doorCollider = (d: DepthsDoor): Collider => ({ type: 'box', minX: d.minX, maxX: d.maxX, minZ: d.z - T / 2, maxZ: d.z + T / 2, top: DEPTHS_WALL_HEIGHT });

/**
 * Does a move from a to b go through a closed door? (The server's check of reported positions: it doesn't run the walls'
 * colliders, so this is what keeps a party out of a room it hasn't reached.)
 */
export function crossesClosedDoor(a: Vec2, b: Vec2, open: ReadonlySet<string>): boolean {
  for (const d of DEPTHS_DOORS) {
    if (open.has(d.id)) continue;
    if ((a.z < d.z) !== (b.z < d.z)) return true;
  }
  return false;
}

/** Enemies of a copy: where each stands, by room. Levels are stand-ins until people have fought here. */
export interface DepthsSpawn {
  key: string;
  type: EnemySpawn['type'];
  room: DepthsRoomId;
  pos: Vec2;
  yaw: number;
  level: number;
}

export const DEPTHS_SPAWNS: readonly DepthsSpawn[] = [
  { key: 'hound-1', type: 'slaghound', room: 'charging_floor', pos: { x: 994, z: 22 }, yaw: Math.PI, level: 18 },
  { key: 'hound-2', type: 'slaghound', room: 'charging_floor', pos: { x: 1006, z: 22 }, yaw: Math.PI, level: 18 },
  { key: 'hound-3', type: 'slaghound', room: 'charging_floor', pos: { x: 1000, z: 30 }, yaw: Math.PI, level: 18 },
  { key: 'sentinel-1', type: 'sentinel', room: 'charging_floor', pos: { x: 992, z: 34 }, yaw: Math.PI, level: 18 },
  { key: 'sentinel-2', type: 'sentinel', room: 'charging_floor', pos: { x: 1008, z: 34 }, yaw: Math.PI, level: 18 },
  { key: 'warden', type: 'warden', room: 'bosh', pos: { x: 1000, z: 62 }, yaw: Math.PI, level: 20 },
  { key: 'sentinel-3', type: 'sentinel', room: 'bosh', pos: { x: 991, z: 54 }, yaw: Math.PI, level: 19 },
  { key: 'sentinel-4', type: 'sentinel', room: 'bosh', pos: { x: 1009, z: 54 }, yaw: Math.PI, level: 19 },
  { key: 'sow', type: 'sow', room: 'pig_bed', pos: { x: 1000, z: 113 }, yaw: Math.PI, level: 22 },
];

/** The Sow's moulds along both walls of the Pig Bed: where its pigs come out. */
export const SOW_MOULDS: readonly Vec2[] = [80, 85, 90, 95, 100, 105].flatMap((z) => [
  { x: 985.5, z },
  { x: 1014.5, z },
]);
