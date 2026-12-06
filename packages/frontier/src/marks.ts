/**
 * The Survey's bench marks (docs/bench-marks.md): nine cut stones, three along each path, for the second quest. A bench mark is a level groove cut in stone, with an arrow under it, that surveyors measure heights from.
 *
 * They stand low and block nothing, so adding them moves no enemy, deposit or path. Their places are worked out here, the
 * same on the server and in every browser: on clear ground at the far side of a zone from the village, or by the path's boss.
 */
import type { Vec2 } from '@alloy/game-rules';
import { CONTAINERS, terrainHeight } from '@alloy/world';
import { FRONTIER_ALL_NODES, FRONTIER_PLAN, FRONTIER_SPAWNS, buildGameColliders } from './game';
import { BIOMES, playableSdfX } from './layout';

export interface BenchMark {
  /** Its zone's id, or its side trail's for the last on each path. */
  id: string;
  biome: string;
  /** 1 near the village, 2 the middle, 3 the far end, where the path's boss is. */
  depth: number;
  place: string;
  pos: Vec2;
  /** Which way its cut face looks: back toward the village, where you come from. */
  yaw: number;
  /** The boss that has to be beaten before the stone can be read (the far ones). */
  guard?: string;
}

export const BENCH_MARKS: readonly BenchMark[] = (() => {
  const world = buildGameColliders();
  const taken: Array<Vec2 & { r: number }> = [
    ...FRONTIER_ALL_NODES.map((n) => ({ ...n.pos, r: 3 })),
    ...FRONTIER_PLAN.chests.map((c) => ({ x: c.x, z: c.z, r: 3 })),
    ...FRONTIER_PLAN.camps.map((c) => ({ x: c.x, z: c.z, r: 5 })),
    ...FRONTIER_PLAN.relics.map((c) => ({ x: c.x, z: c.z, r: 4 })),
    ...CONTAINERS.map((c) => ({ ...c.pos, r: 3 })),
    ...FRONTIER_SPAWNS.map((e) => ({ ...e.pos, r: 2 })),
  ];
  const clear = (x: number, z: number) => playableSdfX({ x, z }) < -2 && !world.blocksPoint(x, terrainHeight(x, z) + 0.3, z, 1.4) && taken.every((t) => Math.hypot(t.x - x, t.z - z) > t.r);
  /** Of the clear ground within `radius` of `c`, the spot farthest out from the village. */
  const spot = (c: Vec2, radius: number): Vec2 => {
    let pos: Vec2 | null = null;
    for (let r = 1; r <= radius; r += 0.5)
      for (let k = 0; k < 36; k++) {
        const p = { x: Math.round((c.x + Math.cos((k / 18) * Math.PI) * r) * 10) / 10, z: Math.round((c.z + Math.sin((k / 18) * Math.PI) * r) * 10) / 10 };
        if ((!pos || Math.hypot(p.x, p.z) > Math.hypot(pos.x, pos.z)) && clear(p.x, p.z)) pos = p;
      }
    return pos ?? { x: c.x, z: c.z };
  };
  return BIOMES.flatMap((b) =>
    b.zones.map((zone): BenchMark => {
      // The last one is past the last zone, at the top of the path's deepest side trail: where its boss stands.
      const end = zone.depth === 3 ? b.trails.reduce((x, t) => (t.depth > x.depth ? t : x)) : null;
      const pos = end ? spot(end.end, end.r * 1.1) : spot(zone.center, zone.radius * 0.8);
      return { id: end?.id ?? zone.id, biome: b.id, depth: zone.depth, place: end?.name ?? zone.name, pos, yaw: Math.round(Math.atan2(-pos.x, -pos.z) * 100) / 100, ...(end ? { guard: b.elite } : {}) };
    }),
  );
})();

export const benchMark = (id: string): BenchMark | undefined => BENCH_MARKS.find((m) => m.id === id);
/** How close to stand to read one (m). */
export const MARK_RANGE = 2.6;
