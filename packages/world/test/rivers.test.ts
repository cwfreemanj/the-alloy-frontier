/**
 * The river (world plan stage 4, docs/rivers.md): its water runs downhill between banks that hold it, the ground is only
 * ever cut into, its banks below the falls are walkable and its deep middle isn't, every road that meets it crosses by a
 * bridge or a ford, and nothing stands in it.
 */
import { describe, expect, it } from 'vitest';
import {
  ALL_RESOURCE_NODES,
  CONTAINERS,
  ENEMY_SPAWNS,
  FRONTIER_BIOMES,
  NPCS,
  PATH,
  RIVERS,
  RIVER_CLEAR,
  RIVER_CROSSINGS,
  STEP_UP,
  buildWorldColliders,
  crossingAxes,
  emberholdItems,
  fordStones,
  inDeepWater,
  playableSdf,
  riverAt,
  riverSamples,
  surfaceHeight,
  terrainHeight,
  waterDepth,
  waterSdf,
} from '../src';

const river = RIVERS[0];
const S = riverSamples(river);
const below = S.filter((q) => q.s >= river.walkFrom);
const at = (q: { x: number; z: number; tx: number; tz: number }, side: number, off: number) => ({ x: q.x - q.tz * side * off, z: q.z + q.tx * side * off });

describe('the river', () => {
  it('runs downhill: falls out of the ridge, then a level that never rises', () => {
    expect(river.length).toBeGreaterThan(150);
    // The falls drop more than ten metres.
    expect(S[0].level - below[0].level).toBeGreaterThan(10);
    for (let i = 1; i < below.length; i++) expect(below[i].level, `s=${below[i].s.toFixed(0)}`).toBeLessThanOrEqual(below[i - 1].level + 1e-9);
  });

  it('keeps its water between banks, in a channel cut into the ground', () => {
    for (const q of below) {
      // The middle is under water, by about its depth.
      const mid = terrainHeight(q.x, q.z);
      expect(mid, `s=${q.s.toFixed(0)}`).toBeLessThan(q.level - q.depth * 0.8);
      // No dry ground next to the water is below its surface (it would spill).
      for (const side of [-1, 1])
        for (const off of [0.6, 1.5, 2.5]) {
          const p = at(q, side, q.w + off);
          const h = riverAt(p)!;
          if (h.d < h.w + 0.4) continue; // the inside of a bend: that's the water again
          expect(terrainHeight(p.x, p.z), `s=${q.s.toFixed(0)} side ${side} +${off}`).toBeGreaterThan(h.level - 0.1);
        }
    }
  });

  it('only ever lowers the ground, and leaves it alone away from the river', () => {
    for (let x = -10; x <= 60; x += 3.7)
      for (let z = -145; z <= 35; z += 3.7) {
        const h = terrainHeight(x, z);
        expect(h).toBeLessThanOrEqual(surfaceHeight(x, z) + 1e-9);
        if (!riverAt({ x, z })) expect(h).toBe(surfaceHeight(x, z));
      }
    // The village inside its palisade is as it was.
    for (let a = 0; a < 360; a += 15) {
      const x = Math.sin((a * Math.PI) / 180) * 26;
      const z = Math.cos((a * Math.PI) / 180) * 26;
      expect(terrainHeight(x, z)).toBe(surfaceHeight(x, z));
    }
  });

  it('has walkable banks below the falls, and no way up the falls', () => {
    for (const q of below) for (const side of [-1, 1]) expect(playableSdf(at(q, side, q.w + 2)), `s=${q.s.toFixed(0)}`).toBeLessThan(0);
    // Halfway up the falls is outside the walkable area.
    const falls = S[Math.floor(S.findIndex((q) => q.s >= river.walkFrom) / 2)];
    expect(playableSdf(falls)).toBeGreaterThan(0);
  });

  it('blocks its deep middle, but not the shallows, the ford or anyone on a deck', () => {
    const world = buildWorldColliders();
    let deep = 0;
    for (const q of below) {
      const bed = terrainHeight(q.x, q.z);
      const isDeep = inDeepWater(q, bed);
      if (q.depth >= 1.3) {
        deep++;
        expect(isDeep, `s=${q.s.toFixed(0)}`).toBe(true);
        // Wading in is stopped, from either bank.
        expect(world.blocksPoint(q.x, bed + 0.3, q.z, 0.1), `s=${q.s.toFixed(0)}`).toBe(true);
      }
      // The shallow edge can be waded (except under a deck).
      const edge = at(q, 1, q.w * 0.9);
      if (RIVER_CROSSINGS.some((c) => c.kind !== 'ford' && Math.hypot(c.x - edge.x, c.z - edge.z) < c.half + c.width + 0.5)) continue;
      expect(world.blocksPoint(edge.x, terrainHeight(edge.x, edge.z) + 0.3, edge.z, 0.1), `s=${q.s.toFixed(0)} edge`).toBe(false);
    }
    expect(deep).toBeGreaterThan(below.length / 2);
    // Wherever the water is deep enough that the server refuses it, a collider stops a player first.
    for (const q of below)
      for (const off of [0, 0.3, 0.5, 0.6, 0.7]) {
        const p = at(q, 1, q.w * off);
        if (inDeepWater(p)) expect(world.blocksPoint(p.x, terrainHeight(p.x, p.z) + 0.3, p.z, 0.3), `s=${q.s.toFixed(0)} ${off}`).toBe(true);
      }
  });

  it('has a bridge, a jetty and a ford you can walk on, from the banks', () => {
    const world = buildWorldColliders();
    expect(RIVER_CROSSINGS.map((c) => c.kind).sort()).toEqual(['bridge', 'ford', 'jetty']);
    for (const c of RIVER_CROSSINGS) {
      const { ux, uz } = crossingAxes(c);
      if (c.kind === 'ford') {
        // Shallow enough to wade all the way, with stones to step on.
        expect(inDeepWater(c)).toBe(false);
        expect(waterDepth(riverAt(c)!)).toBeLessThan(0.45);
        for (const p of fordStones(c)) expect(c.top - terrainHeight(p.x, p.z)).toBeLessThanOrEqual(STEP_UP);
        continue;
      }
      // Each end is a step up from the ground there (a jetty's outer end is over the water).
      for (const k of c.kind === 'bridge' ? [-1, 1] : [-1]) {
        const g = terrainHeight(c.x + ux * k * c.half, c.z + uz * k * c.half);
        expect(c.top - g, `${c.kind} end ${k}`).toBeGreaterThanOrEqual(0);
        expect(c.top - g, `${c.kind} end ${k}`).toBeLessThanOrEqual(STEP_UP);
      }
      // All along, the deck is the floor, and nothing stops someone walking on it.
      for (let t = -c.half + 0.3; t <= c.half - 0.3; t += 0.4) {
        const x = c.x + ux * t;
        const z = c.z + uz * t;
        expect(world.highestFloorNear(x, z, 0.1, terrainHeight(x, z)), `${c.kind} ${t.toFixed(1)}`).toBeCloseTo(c.top, 6);
        expect(world.blocksPoint(x, c.top + 0.3, z, 0.35), `${c.kind} ${t.toFixed(1)}`).toBe(false);
        expect(inDeepWater({ x, z }, c.top)).toBe(false);
      }
    }
  });

  it('is crossed by every road that meets it at a bridge or a ford', () => {
    const lines = [PATH, ...FRONTIER_BIOMES.flatMap((b) => [b.path, ...b.trails.map((t) => t.full)])];
    let crossed = 0;
    for (const l of lines)
      for (let i = 0; i < l.length - 1; i++) {
        const L = Math.hypot(l[i + 1].x - l[i].x, l[i + 1].z - l[i].z);
        for (let t = 0; t <= L; t += 0.5) {
          const p = { x: l[i].x + ((l[i + 1].x - l[i].x) * t) / L, z: l[i].z + ((l[i + 1].z - l[i].z) * t) / L };
          if (waterSdf(p) > 0) continue;
          crossed++;
          expect(
            RIVER_CROSSINGS.some((c) => c.kind !== 'jetty' && Math.hypot(c.x - p.x, c.z - p.z) < c.half + 1),
            `${p.x.toFixed(1)},${p.z.toFixed(1)}`,
          ).toBe(true);
        }
      }
    // The Ashfall road at the bridge, and the trail to the Canopy Ruin at the ford.
    expect(crossed).toBeGreaterThan(4);
  });

  it('has nothing standing in it', () => {
    for (const it of emberholdItems()) expect(waterSdf(it), it.model).toBeGreaterThanOrEqual(RIVER_CLEAR);
    for (const n of ALL_RESOURCE_NODES) expect(waterSdf(n.pos), n.id).toBeGreaterThanOrEqual(RIVER_CLEAR);
    for (const c of CONTAINERS) expect(waterSdf(c.pos), c.id).toBeGreaterThan(RIVER_CLEAR);
    for (const e of ENEMY_SPAWNS) expect(waterSdf(e.pos), e.id).toBeGreaterThan(RIVER_CLEAR);
    for (const n of Object.values(NPCS)) expect(waterSdf(n.pos), n.id).toBeGreaterThan(RIVER_CLEAR);
  });
});
