/**
 * Stage 2 (docs/frontier-systems.md): the three new paths are part of the game's world. The ground
 * matches the Model Workshop, the gates are open and every path and trail can be walked, the old
 * ground is unchanged, and every node and enemy is real game data.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ENEMIES } from '@alloy/game-rules';
import { isMaterialId } from '@alloy/item-gen';
import {
  ALL_RESOURCE_NODES,
  BASE_ZONES,
  ZONES,
  baseTerrainHeight,
  basePlayableSdf,
  buildWorldColliders,
  emberholdItems,
  inDeepWater,
  playableSdf,
  riverAt,
  surfaceHeight,
  terrainHeight,
  zoneAt,
} from '@alloy/world';
import {
  BIOMES,
  ENEMIES as FRONTIER_ENEMY_TABLE,
  FRONTIER_ADDED,
  FRONTIER_NODES,
  FRONTIER_PLAN,
  FRONTIER_POOLS,
  FRONTIER_ROSTER,
  FRONTIER_SPAWNS,
  FRONTIER_TREE_NODES,
  buildGameColliders,
  gameMaterial,
  planFrontier,
} from '../src';

const golden = JSON.parse(readFileSync(new URL('../../world/test/frontier-terrain.golden.json', import.meta.url), 'utf8')) as { points: [number, number, number, number][] };

describe('the three new paths in the game world (stage 2)', () => {
  it('has the Model Workshop ground, and the first slice’s ground where it was', () => {
    let lowered = 0;
    for (const [x, z, h, base] of golden.points) {
      // The workshop's ground, with the river's valley and channel in it (stage 4): lower near the river (the hills
      // fall away from its banks), the same everywhere else, except the hill walls outside the playable area, lower
      // since 12 Dec 2026 (hillRise: at most 29 m where they stood 93 m).
      const hill = basePlayableSdf({ x, z }) > 0;
      if (riverAt({ x, z }) || hill) expect(terrainHeight(x, z), `${x},${z}`).toBeLessThan(h + 0.1);
      else expect(terrainHeight(x, z), `${x},${z}`).toBeCloseTo(h, 6);
      expect(terrainHeight(x, z)).toBeLessThanOrEqual(surfaceHeight(x, z));
      if (hill) expect(baseTerrainHeight(x, z), `${x},${z}`).toBeLessThanOrEqual(base + 1e-6);
      else expect(baseTerrainHeight(x, z), `${x},${z}`).toBeCloseTo(base, 6);
      if (hill && base - baseTerrainHeight(x, z) > 1) lowered++;
    }
    expect(lowered).toBeGreaterThan(0);
    // Everything inside the first slice's own playable area stands exactly where it did.
    for (const it of emberholdItems()) if (basePlayableSdf(it) < -4) expect(terrainHeight(it.x, it.z)).toBe(baseTerrainHeight(it.x, it.z));
  });

  it('names the nine new zones, and keeps the first slice’s four first', () => {
    expect(ZONES.slice(0, 4).map((z) => z.id)).toEqual(['village', 'trail', 'quarry', 'foundry']);
    expect(ZONES).toHaveLength(13);
    for (const b of BIOMES)
      for (const z of b.zones) {
        expect(zoneAt(z.center).id).toBe(z.id);
        expect(playableSdf(z.center)).toBeLessThan(0);
      }
    // A trail's ledge belongs to its own path, not to the nearer Ironwood Trail.
    for (const b of BIOMES) for (const t of b.trails) expect(b.zones.map((z) => z.id)).toContain(zoneAt(t.end).id);
    for (const z of BASE_ZONES) expect(zoneAt(z.center).id).toBe(z.id);
  });

  it('opens the east and west gates and lets you walk every path and trail from the village', () => {
    const world = buildGameColliders();
    const walk = (pts: { x: number; z: number }[], label: string) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5);
        const L = Math.hypot(b.x - a.x, b.z - a.z);
        const [px, pz] = [-(b.z - a.z) / L, (b.x - a.x) / L];
        for (let k = 0; k <= n; k++) {
          const x = a.x + ((b.x - a.x) * k) / n;
          const z = a.z + ((b.z - a.z) * k) / n;
          // The deepest zones have a pool in the middle (the Sunken Grove's is the river's mere): the path ends at its shore.
          if (FRONTIER_POOLS.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + 1) || inDeepWater({ x, z })) continue;
          // A way through within a few metres of the line (a deposit or ruin may sit on it), on the ground or on a floor
          // over it (the bridge).
          const free = [0, 1, -1, 2, -2, 3, -3].some((o) => {
            const [qx, qz] = [x + px * o, z + pz * o];
            const floor = world.highestFloorNear(qx, qz, 0.1, terrainHeight(qx, qz));
            return !world.blocksPoint(qx, floor + 0.3, qz, 0.35) && playableSdf({ x: qx, z: qz }) < 0;
          });
          expect(free, `${label} blocked at ${x.toFixed(1)},${z.toFixed(1)}`).toBe(true);
        }
      }
    };
    for (const b of BIOMES) {
      walk([{ x: 0, z: 2 }, ...b.path], b.name);
      for (const t of b.trails) {
        // From the nearest point of the path to the trail's start, then up it to the ledge.
        walk(t.full, `${b.name}: ${t.name}`);
      }
    }
    // The palisade still stands everywhere else.
    expect(emberholdItems().filter((i) => i.model === 'palisade')).toHaveLength(24);
  });

  it('keeps the first slice’s nodes, and only drops the grove trees that stood in the new valleys', () => {
    const ids = new Set(ALL_RESOURCE_NODES.map((n) => n.id));
    for (const id of ['ore-t1', 'glass-q1', 'wood-t1', 'herb-0', 'wood-g0']) expect(ids.has(id)).toBe(true);
    expect(buildWorldColliders().count).toBeGreaterThan(500);
  });

  it('makes every frontier deposit, patch and tree a real game node', () => {
    expect(FRONTIER_NODES).toHaveLength(FRONTIER_PLAN.nodes.length + FRONTIER_PLAN.patches.length + FRONTIER_ADDED.nodes.length);
    for (const n of [...FRONTIER_NODES, ...FRONTIER_TREE_NODES]) {
      expect(isMaterialId(n.material), `${n.id}: ${n.material}`).toBe(true);
      expect(playableSdf(n.pos), n.id).toBeLessThan(0);
    }
    expect(gameMaterial('emberhold_iron')).toBe('iron_ore');
    expect(new Set([...FRONTIER_NODES, ...FRONTIER_TREE_NODES, ...ALL_RESOURCE_NODES].map((n) => n.id)).size).toBe(FRONTIER_NODES.length + FRONTIER_TREE_NODES.length + ALL_RESOURCE_NODES.length);
    // The plan the game uses is the workshop's default.
    expect(planFrontier('FRONTIER-1').nodes.map((n) => n.id)).toEqual(FRONTIER_PLAN.nodes.map((n) => n.id));
  });

  it('puts every frontier enemy on clear, walkable ground, with rules and drops the game knows', () => {
    const world = buildGameColliders();
    expect(FRONTIER_SPAWNS).toHaveLength(FRONTIER_PLAN.enemies.length + FRONTIER_ADDED.guards.length + FRONTIER_ROSTER.length);
    for (const s of FRONTIER_SPAWNS) {
      expect(ENEMIES[s.type], s.type).toBeDefined();
      expect(world.blocksPoint(s.pos.x, terrainHeight(s.pos.x, s.pos.z) + 0.3, s.pos.z, 0.5), s.id).toBe(false);
      expect(playableSdf(s.pos), s.id).toBeLessThan(0);
      expect(s.level).toBeGreaterThanOrEqual(ENEMIES[s.type].level);
    }
    for (const [type, def] of Object.entries(FRONTIER_ENEMY_TABLE)) {
      const rules = ENEMIES[type];
      expect(rules, type).toBeDefined();
      expect(rules.name.toLowerCase()).toBe(def.name.toLowerCase());
      expect(rules.kind === 'elite').toBe(!!def.elite);
      // The same drops as the workshop's table, in the game's material ids.
      expect(rules.drops).toEqual(def.drops.map(([id, chance, lo, hi]) => [gameMaterial(id), chance, lo, hi]));
      for (const [id] of rules.drops ?? []) expect(isMaterialId(id), `${type}: ${id}`).toBe(true);
    }
  });
});
