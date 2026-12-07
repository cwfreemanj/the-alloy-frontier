/**
 * The hidden ways' portals and places (docs/pockets.md): each portal stands on walkable ground off the beaten way, clear of
 * everything the paths place, and each place's arrival, way back and chest are inside its rooms and apart from every other
 * place.
 */
import { describe, expect, it } from 'vitest';
import { PLACES, POCKET_CHESTS, POCKET_PLACES, POCKET_PORTALS, placeAt, placeSdf, playableSdf, terrainHeight, waterSdf } from '@alloy/world';
import { BENCH_MARKS, FRONTIER_NODES, FRONTIER_PLAN, FRONTIER_SPAWNS, FRONTIER_TREE_NODES, buildGameColliders } from '../src';

describe('the hidden ways', () => {
  it('stands each portal on clear, walkable ground, apart from everything placed', () => {
    const world = buildGameColliders();
    const placed = [
      ...FRONTIER_NODES.map((n) => ({ ...n.pos, what: n.id })),
      ...FRONTIER_TREE_NODES.map((n) => ({ ...n.pos, what: n.id })),
      ...FRONTIER_SPAWNS.map((e) => ({ ...e.pos, what: e.id })),
      ...FRONTIER_PLAN.chests.map((c) => ({ x: c.x, z: c.z, what: c.id })),
      ...FRONTIER_PLAN.relics.map((c) => ({ x: c.x, z: c.z, what: c.id })),
      ...BENCH_MARKS.map((m) => ({ ...m.pos, what: m.id })),
    ];
    for (const p of POCKET_PORTALS) {
      for (const spot of [p.at, POCKET_PLACES.find((q) => q.id === p.id)!.exit]) {
        expect(placeAt(spot), p.id).toBeNull();
        expect(playableSdf(spot), p.id).toBeLessThan(-1);
        expect(waterSdf(spot), p.id).toBeGreaterThan(2);
        expect(world.blocksPoint(spot.x, terrainHeight(spot.x, spot.z) + 0.3, spot.z, 0.8), p.id).toBe(false);
      }
      for (const t of placed) expect(Math.hypot(t.x - p.at.x, t.z - p.at.z), `${p.id} by ${t.what}`).toBeGreaterThan(2.5);
    }
  });

  it('has each place’s way in, way back and chest inside its rooms, and its region apart from every other place', () => {
    for (const pl of POCKET_PLACES) {
      expect(pl.shared).toBe(false);
      for (const spot of [pl.arrival, pl.wayUp, POCKET_CHESTS.find((c) => c.pocket === pl.id)!.pos]) {
        expect(placeAt(spot)?.id, pl.id).toBe(pl.id);
        expect(placeSdf(pl, spot), pl.id).toBeLessThan(-0.5);
      }
      for (const other of PLACES) {
        if (other === pl) continue;
        const apart = other.region.maxX < pl.region.minX || other.region.minX > pl.region.maxX || other.region.maxZ < pl.region.minZ || other.region.minZ > pl.region.maxZ;
        expect(apart, `${pl.id} and ${other.id}`).toBe(true);
      }
    }
  });

  it('asks for foes that are really there', () => {
    // The Icefall Shelf's guard: the planned enemy at that ledge, a real spawn.
    const guard = FRONTIER_PLAN.enemies.find((e) => e.trail === 'icefall_shelf' && !e.elite)!;
    expect(FRONTIER_SPAWNS.some((s) => s.id === guard.id)).toBe(true);
  });
});
