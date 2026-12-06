import { describe, expect, it } from 'vitest';
import { ENEMIES } from '@alloy/game-rules';
import { distToSegment } from '@alloy/world';
import { BIOMES, FRONTIER_ADDED, FRONTIER_PLAN, FRONTIER_ROSTER, FRONTIER_SPAWNS, ROSTER, rosterTypes } from '../src';

describe('the second roster (docs/enemies.md)', () => {
  it('gives every path two new enemy types the game knows, none of them already on another path', () => {
    const seen = new Set(BIOMES.flatMap((b) => [...b.enemies, b.elite]));
    for (const b of BIOMES) {
      const types = rosterTypes(b.id);
      expect(types, b.id).toHaveLength(2);
      for (const t of types) {
        expect(ENEMIES[t], t).toBeDefined();
        expect(ENEMIES[t].kind, t).not.toBe('elite');
        expect(seen.has(t), t).toBe(false);
        seen.add(t);
      }
    }
  });

  it('places each zone its share, swarms together, inside the zone and at its levels', () => {
    for (const b of BIOMES)
      for (const zone of b.zones)
        for (const entry of ROSTER[b.id]) {
          const here = FRONTIER_ROSTER.filter((e) => e.zone === zone.id && e.type === entry.type);
          expect(here, `${zone.id} ${entry.type}`).toHaveLength(entry.groups[zone.depth - 1] * entry.size);
          for (const e of here) {
            expect(Math.hypot(e.x - zone.center.x, e.z - zone.center.z), e.id).toBeLessThan(zone.radius + 3);
            expect(e.level).toBeGreaterThanOrEqual(zone.level[0]);
            expect(e.level).toBeLessThanOrEqual(zone.level[1]);
            expect(e.level).toBeGreaterThanOrEqual(ENEMIES[e.type].level);
          }
          // A swarm's members stand close together, at one level.
          for (let g = 0; g < entry.groups[zone.depth - 1]; g++) {
            const group = here.filter((e) => e.id.startsWith(`e_roster_${zone.id}_${entry.type}_${g}_`));
            expect(group).toHaveLength(entry.size);
            for (const e of group) {
              expect(Math.hypot(e.x - group[0].x, e.z - group[0].z)).toBeLessThan(3);
              expect(e.level).toBe(group[0].level);
            }
          }
        }
  });

  it('comes after everything already placed, with ids of its own, and leaves it where it was', () => {
    const before = [...FRONTIER_PLAN.enemies, ...FRONTIER_ADDED.guards];
    expect(FRONTIER_SPAWNS.slice(0, before.length).map((s) => s.id)).toEqual(before.map((e) => e.id));
    expect(FRONTIER_SPAWNS.slice(before.length).map((s) => s.id)).toEqual(FRONTIER_ROSTER.map((e) => e.id));
    expect(new Set(FRONTIER_SPAWNS.map((s) => s.id)).size).toBe(FRONTIER_SPAWNS.length);
    // Clear of every enemy placed before it.
    for (const e of FRONTIER_ROSTER) for (const o of before) expect(Math.hypot(e.x - o.x, e.z - o.z), `${e.id} by ${o.id}`).toBeGreaterThan(2.5);
  });

  it('keeps off the paths and trails', () => {
    const lines = BIOMES.flatMap((b) => [b.path, ...b.trails.map((t) => t.full)]);
    for (const e of FRONTIER_ROSTER)
      for (const l of lines) for (let i = 1; i < l.length; i++) expect(distToSegment(e, l[i - 1], l[i]), e.id).toBeGreaterThan(2);
  });
});
