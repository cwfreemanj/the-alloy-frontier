/**
 * The townsfolk's rounds (src/townsfolk.ts): the same clock puts each of them in the same place for everyone, they walk
 * without jumping (round the loop too), stay a few steps from their posts (the rules measure talking from there), and
 * never walk through anything.
 */
import { describe, expect, it } from 'vitest';
import { buildGameColliders } from '@alloy/frontier';
import { NPCS, ROUNDS, roundAt, roundLength, terrainHeight, worldClock, type NpcId } from '../src';

const ids = Object.keys(ROUNDS) as NpcId[];

describe("the townsfolk's rounds", () => {
  it('give the same place for the same clock, on any computer', () => {
    const t = worldClock(Date.UTC(2026, 11, 16, 18, 30, 12, 250));
    for (const id of ids) {
      const a = roundAt(ROUNDS[id], t);
      const b = roundAt({ ...ROUNDS[id], stops: ROUNDS[id].stops.map((s) => ({ ...s })) }, t);
      expect(b).toEqual(a);
      // A whole number of rounds later, the same again.
      const c = roundAt(ROUNDS[id], t + 7 * roundLength(ROUNDS[id]));
      expect(c.x).toBeCloseTo(a.x, 6);
      expect(c.z).toBeCloseTo(a.z, 6);
    }
    // The clock is the real time, in seconds.
    expect(worldClock(90_000)).toBe(90);
  });

  it('walk without jumping, waiting at each stop, and set off at different times', () => {
    for (const id of ids) {
      const r = ROUNDS[id];
      const len = roundLength(r);
      const t0 = worldClock(Date.UTC(2026, 11, 14));
      let prev = roundAt(r, t0);
      let waited = 0;
      const dt = 0.05;
      for (let t = t0 + dt; t <= t0 + len + 1; t += dt) {
        const p = roundAt(r, t);
        expect(Math.hypot(p.x - prev.x, p.z - prev.z), `${id} at ${t - t0}`).toBeLessThanOrEqual(r.speed * dt + 1e-6);
        if (p.speed === 0) waited += dt;
        prev = p;
      }
      // They spend most of a round waiting at their stops.
      expect(waited / (len + 1)).toBeGreaterThan(0.5);
    }
    // Each with their own phase, so they don't all set off together.
    expect(new Set(ids.map((id) => ROUNDS[id].phase)).size).toBe(ids.length);
  });

  it('stay within a few steps of their posts, and start from them', () => {
    for (const id of ids) {
      const home = NPCS[id].pos;
      expect(ROUNDS[id].stops.some((s) => s.x === home.x && s.z === home.z)).toBe(true);
      for (const s of ROUNDS[id].stops) expect(Math.hypot(s.x - home.x, s.z - home.z), id).toBeLessThanOrEqual(3);
    }
  });

  it('never walk through anything', () => {
    const world = buildGameColliders();
    for (const id of ids) {
      const stops = ROUNDS[id].stops;
      stops.forEach((a, i) => {
        const b = stops[(i + 1) % stops.length];
        const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25);
        for (let k = 0; k <= n; k++) {
          const x = a.x + ((b.x - a.x) * k) / Math.max(1, n);
          const z = a.z + ((b.z - a.z) * k) / Math.max(1, n);
          expect(world.blocksPoint(x, terrainHeight(x, z) + 0.6, z, 0.3), `${id} at ${x.toFixed(2)}, ${z.toFixed(2)}`).toBe(false);
        }
      });
    }
  });
});
