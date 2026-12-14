/**
 * The quick distance lookups against ones that skip nothing (docs/perf/2026-12-13-loading-and-frame-rate.md): the ground,
 * where things stand and what the server allows all come from these, so being quick must change no answer.
 */
import { describe, expect, it } from 'vitest';
import { FRONTIER_BIOMES, FRONTIER_TRAILS, FRONTIER_ZONES, RIVERS, branchSdf, distToFrontierWays, distToPoly, distXZ, riverAt, riverSamples } from '../src';

/** Points all over the map, the same every time, with more of them by the river and the new paths. */
const points = (() => {
  let s = 4321;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const out: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < 6000; i++) out.push({ x: -200 + r() * 420, z: -200 + r() * 580 });
  const near = [...RIVERS.flatMap((q) => riverSamples(q)), ...FRONTIER_BIOMES.flatMap((b) => [...b.path, ...b.trails.flatMap((t) => t.full)])];
  for (const p of near) for (let i = 0; i < 12; i++) out.push({ x: p.x + (r() - 0.5) * 24, z: p.z + (r() - 0.5) * 24 });
  return out;
})();

describe('quick distances', () => {
  it('measure like Math.hypot', () => {
    for (const p of points.slice(0, 500)) expect(distXZ(p.x, p.z)).toBeCloseTo(Math.hypot(p.x, p.z), 10);
  });

  it('find the nearest stretch of the river, as measuring every one would', () => {
    for (const p of points) {
      let least = Infinity;
      for (const r of RIVERS) least = Math.min(least, distToPoly(p, [...riverSamples(r)]).d);
      const h = riverAt(p);
      // (The river is only looked for within 36 m of its middle.)
      if (least >= 36 + 1e-6) expect(h, JSON.stringify(p)).toBeNull();
      else if (least < 36 - 1e-6) expect(h!.d, JSON.stringify(p)).toBeCloseTo(least, 9);
    }
  });

  it('answer about the point they are asked about, whoever asked before', () => {
    const [a, b] = [points.find((p) => riverAt(p))!, points.filter((p) => riverAt(p))[200]];
    const first = { ...riverAt(a)! };
    const other = riverAt(b)!;
    expect(other.d).not.toBe(first.d);
    expect({ ...riverAt({ ...a })! }).toEqual(first);
  });

  it('give the same distance to the new paths as every path, zone and trail measured in turn', () => {
    for (const p of points) {
      let d = Infinity;
      for (const b of FRONTIER_BIOMES) {
        d = Math.min(d, distToPoly(p, b.path).d - 10);
        for (const t of b.trails) d = Math.min(d, distToPoly(p, t.full).d - 4.5, Math.hypot(p.x - t.end.x, p.z - t.end.z) - t.r);
      }
      for (const z of FRONTIER_ZONES) d = Math.min(d, Math.hypot(p.x - z.center.x, p.z - z.center.z) - z.radius);
      expect(branchSdf(p), JSON.stringify(p)).toBeCloseTo(d, 9);
      const ways = Math.min(7, ...FRONTIER_BIOMES.map((b) => distToPoly(p, b.path).d), ...FRONTIER_TRAILS.map((t) => distToPoly(p, t.full).d));
      expect(distToFrontierWays(p, 7), JSON.stringify(p)).toBeCloseTo(ways, 9);
    }
  });
});
