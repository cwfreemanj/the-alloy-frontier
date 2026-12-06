/** The Survey's bench marks (docs/bench-marks.md): one in each zone, where a player can get to it, matching the quest's steps. */
import { describe, expect, it } from 'vitest';
import { ENEMIES, MARK_STAGES, QUEST_BENCH_MARKS } from '@alloy/game-rules';
import { CONTAINERS, terrainHeight } from '@alloy/world';
import { BENCH_MARKS, BIOMES, FRONTIER_ALL_NODES, FRONTIER_SPAWNS, MARK_RANGE, benchMark, buildGameColliders, playableSdfX } from '../src';

describe('the bench marks', () => {
  it('stand three to a path, and the quest asks for each once', () => {
    expect(BENCH_MARKS).toHaveLength(9);
    const asked = QUEST_BENCH_MARKS.steps.flatMap((s) => (s.objective.type === 'marks' ? s.objective.ids : []));
    expect([...asked].sort()).toEqual(BENCH_MARKS.map((m) => m.id).sort());
    // A part is one depth, with a stone on each path.
    for (const [stage, depth] of [['near', 1], ['middle', 2], ['far', 3]] as const) {
      const marks = MARK_STAGES[stage].map((id) => benchMark(id)!);
      expect(marks.map((m) => m.depth), stage).toEqual([depth, depth, depth]);
      expect(new Set(marks.map((m) => m.biome)).size, stage).toBe(3);
    }
  });

  it('are on clear ground where they say, on the far side from the village', () => {
    const world = buildGameColliders();
    for (const m of BENCH_MARKS) {
      const zone = BIOMES.flatMap((b) => [...b.zones, ...b.trails.map((t) => ({ id: t.id, center: t.end, radius: t.r * 1.2 }))]).find((z) => z.id === m.id)!;
      const { x, z } = m.pos;
      expect(Math.hypot(x - zone.center.x, z - zone.center.z), m.place).toBeLessThan(zone.radius);
      expect(Math.hypot(x, z), m.place).toBeGreaterThan(Math.hypot(zone.center.x, zone.center.z));
      expect(playableSdfX({ x, z }), m.place).toBeLessThan(-1);
      expect(world.blocksPoint(x, terrainHeight(x, z) + 0.3, z, 1), m.place).toBe(false);
      // Nothing else to press E on within reach of it.
      for (const n of [...FRONTIER_ALL_NODES, ...CONTAINERS]) expect(Math.hypot(n.pos.x - x, n.pos.z - z), `${m.place} and ${n.id}`).toBeGreaterThan(MARK_RANGE);
    }
  });

  it('have a boss on the far ones, and it’s there to be fought', () => {
    for (const m of BENCH_MARKS) {
      expect(!!m.guard, m.place).toBe(m.depth === 3);
      if (!m.guard) continue;
      expect(ENEMIES[m.guard].kind).toBe('elite');
      const boss = FRONTIER_SPAWNS.find((s) => s.type === m.guard)!;
      expect(Math.hypot(boss.pos.x - m.pos.x, boss.pos.z - m.pos.z), m.place).toBeLessThan(12);
    }
  });
});
