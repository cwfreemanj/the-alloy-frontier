/**
 * The compass (Layout.ts, docs/map.md): +z is north and +x is west. Seen from above with north up, +x is on the left, as
 * the camera shows it, so facing north, west is on your left. Names that say east or west must agree: until 10 Dec 2026
 * the world called +x east, and facing north the "East gate" was on your left.
 */
import { describe, expect, it } from 'vitest';
import { FRONTIER_BIOMES } from '../src/frontierGeometry';
import { MINE_LEVELS } from '../src/places';

const midX = (r: { minX: number; maxX: number }): number => (r.minX + r.maxX) / 2;

describe('the compass: +x is west', () => {
  it('names each gate by the side its path leaves from', () => {
    expect(FRONTIER_BIOMES.map((b) => b.gate).sort()).toEqual(['East gate', 'South gate', 'West gate']);
    for (const b of FRONTIER_BIOMES) {
      const start = b.path[0];
      if (b.gate === 'West gate') expect(start.x, b.name).toBeGreaterThan(0);
      if (b.gate === 'East gate') expect(start.x, b.name).toBeLessThan(0);
    }
  });

  it("names the mine's east and west rooms by their side of the plat, and their ids agree", () => {
    let named = 0;
    for (const pl of MINE_LEVELS) {
      const plat = pl.rooms.find((r) => r.id === 'plat');
      for (const r of pl.rooms) {
        const west = /\bWest\b/.test(r.name);
        const east = /\bEast\b/.test(r.name);
        if (!west && !east) continue;
        named++;
        expect(plat, `${pl.id} has a plat to measure from`).toBeDefined();
        if (west) expect(midX(r), `${pl.id}: ${r.name}`).toBeGreaterThan(midX(plat!));
        if (east) expect(midX(r), `${pl.id}: ${r.name}`).toBeLessThan(midX(plat!));
        expect(r.id.startsWith(west ? 'west_' : 'east_'), `${pl.id}: ${r.id} is ${r.name}`).toBe(true);
      }
    }
    expect(named).toBe(16);
  });
});
