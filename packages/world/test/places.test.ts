/**
 * The places under the world (places.ts): each a region of its own, its ways in and out where a player can stand, its
 * walls round its rooms and not across them, a roof the camera meets and players walk under, and the Foundry Depths
 * exactly as before.
 */
import { describe, expect, it } from 'vitest';
import {
  ColliderWorld,
  DEPTHS_REGION,
  MINE_LEVELS,
  PLACES,
  WORLD_BOUNDS,
  depthsSdf,
  inDepths,
  placeAt,
  placeById,
  placeSdf,
  playableSdf,
  roofOf,
  roomIn,
  terrainHeight,
  zoneAt,
  type Place,
} from '../src';

const overlap = (a: Place['region'], b: Place['region']) => a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ;

describe('the places under the world', () => {
  it('each has a region of its own, east of everything walkable above', () => {
    for (const a of PLACES) {
      expect(a.region.minX, a.id).toBeGreaterThan(WORLD_BOUNDS.maxX + 500);
      for (const r of a.rooms) {
        expect(r.minX >= a.region.minX && r.maxX <= a.region.maxX && r.minZ >= a.region.minZ && r.maxZ <= a.region.maxZ, `${a.id}/${r.id}`).toBe(true);
      }
      for (const b of PLACES) if (a !== b) expect(overlap(a.region, b.region), `${a.id} and ${b.id}`).toBe(false);
    }
  });

  it('puts every arrival and way up in a room, and every way down and exit where a player stands above', () => {
    for (const p of PLACES) {
      for (const [what, at] of [['arrival', p.arrival], ['way up', p.wayUp]] as const) {
        expect(placeAt(at)?.id, `${p.id} ${what}`).toBe(p.id);
        expect(placeSdf(p, at), `${p.id} ${what}`).toBeLessThan(-0.5);
      }
      for (const [what, at] of [['way down', p.wayDown], ['exit', p.exit]] as const) {
        expect(placeAt(at)?.id ?? null, `${p.id} ${what}`).toBe(p.above);
        expect(playableSdf(at), `${p.id} ${what}`).toBeLessThan(-0.5);
      }
    }
  });

  it('walls the rooms in, without a wall inside any of them', () => {
    for (const p of MINE_LEVELS) {
      const w = new ColliderWorld();
      for (const c of p.walls()) w.add(c);
      const inside = (x: number, z: number) => p.rooms.some((r) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ);
      for (const r of p.rooms) {
        // Every metre of the room is open.
        for (let x = r.minX + 0.5; x < r.maxX; x += 1) for (let z = r.minZ + 0.5; z < r.maxZ; z += 1) expect(w.blocksPoint(x, 1, z, 0), `${p.id}/${r.id} at ${x},${z}`).toBe(false);
        // Just past each side, unless another room or tunnel carries on there, is wall.
        const sides: Array<[number, number]> = [];
        for (let x = r.minX + 0.5; x < r.maxX; x += 1) sides.push([x, r.minZ - 0.5], [x, r.maxZ + 0.5]);
        for (let z = r.minZ + 0.5; z < r.maxZ; z += 1) sides.push([r.minX - 0.5, z], [r.maxX + 0.5, z]);
        for (const [x, z] of sides) if (!inside(x, z)) expect(w.blocksPoint(x, 1, z, 0), `${p.id}/${r.id} wall at ${x},${z}`).toBe(true);
      }
      // A few dozen boxes, not one a metre.
      expect(p.walls().length, p.id).toBeLessThan(80);
    }
  });

  it('roofs the mine: the camera meets it, and players walk under it', () => {
    for (const p of MINE_LEVELS) {
      const roof = roofOf(p)!;
      const w = new ColliderWorld();
      w.add(roof);
      const { x, z } = p.arrival;
      expect(w.blocksPoint(x, p.floor + p.roof! + 0.3, z)).toBe(true);
      expect(w.blocksPoint(x, p.floor + 2, z)).toBe(false);
      const moved = w.resolve({ x, z }, 0.4, p.floor);
      expect(moved.x).toBeCloseTo(x, 6);
      expect(moved.z).toBeCloseTo(z, 6);
    }
    expect(roofOf(placeById('depths'))).toBeNull();
  });

  it('gives the mine its own flat floor, counted as the Ironglass Quarry', () => {
    for (const p of MINE_LEVELS) {
      expect(terrainHeight(p.arrival.x, p.arrival.z)).toBe(p.floor);
      expect(zoneAt(p.arrival).id).toBe('quarry');
      expect(roomIn(p, p.arrival)?.id, p.id).toBe(p.rooms[0].id);
    }
    expect(MINE_LEVELS.every((p) => p.shared)).toBe(true);
    // Each level is reached from the one above it.
    MINE_LEVELS.forEach((p, i) => expect(p.above).toBe(i === 0 ? null : MINE_LEVELS[i - 1].id));
  });

  it('leaves the Foundry Depths as they were', () => {
    const d = placeById('depths');
    expect(d.region).toEqual(DEPTHS_REGION);
    for (let x = DEPTHS_REGION.minX - 10; x <= DEPTHS_REGION.maxX + 10; x += 7.3)
      for (let z = DEPTHS_REGION.minZ - 10; z <= DEPTHS_REGION.maxZ + 10; z += 9.1) {
        const p = { x, z };
        expect(placeAt(p)?.id === 'depths', `${x},${z}`).toBe(inDepths(p));
        if (!inDepths(p)) continue;
        expect(placeSdf(d, p)).toBe(depthsSdf(p));
        expect(playableSdf(p)).toBe(depthsSdf(p));
        expect(terrainHeight(x, z)).toBe(0);
        expect(zoneAt(p).id).toBe('foundry');
      }
    expect(d.shared).toBe(false);
  });
});
