/**
 * Every material can be found, and every path blueprint made (docs/forge-ingredients.md, phase 0). Sources that count
 * are the ones open to everyone: deposits, trees, patches, enemy drops, and what Bram sells a Stranger.
 *
 * Since 6 Dec 2026 the surface tops out at rare (docs/first-hour.md): everything up to rare is found there, and nothing
 * rarer is. Epic, legendary and mythic materials come from Wheal Orla's deep levels (docs/mine.md): their seams, their
 * deep drops, and the Knocker.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ENEMIES } from '@alloy/game-rules';
import { MATERIALS } from '@alloy/item-gen';
import { ADDED_MATERIALS, MINE_DROPS, FRONTIER_ADDED, FRONTIER_NODES, FRONTIER_PLAN, FRONTIER_SPAWNS, FRONTIER_TREE_NODES, RESOURCES, RIDX, SURFACE_MAX_RARITY, buildGameColliders, foundBlueprint, gameMaterial, materialInfo } from '@alloy/frontier';
import { placeAt, playableSdf, terrainHeight, zoneAt } from '@alloy/world';
import { bramShelves } from '../src/shop';
import { GAME_NODES } from '../src';

/** Made at the cauldron, not gathered (Bram sells both too). */
const BREWED = ['healing_salve', 'stamina_tonic'];
const spawned = new Set<string>(FRONTIER_SPAWNS.map((s) => s.type));
/** What the mine gives: its seams, the deep drops of its levels, and the Knocker's (docs/mine.md). */
const mine = new Set<string>([
  ...GAME_NODES.filter((n) => placeAt(n.pos)).map((n) => n.material),
  ...Object.values(MINE_DROPS).flatMap((d) => (d ?? []).map(([id]) => id)),
  ...(ENEMIES.knocker?.drops ?? []).map(([id]) => id),
]);
const sources = new Set<string>([
  ...GAME_NODES.filter((n) => !placeAt(n.pos)).map((n) => n.material),
  ...Object.values(ENEMIES).filter((e) => spawned.has(e.id)).flatMap((e) => (e.drops ?? []).map(([id]) => id)),
  ...bramShelves(0).flatMap((e) => (e.materialId ? [e.materialId] : [])),
  ...BREWED,
]);

/** A game material's rarity index (the game's iron ore is the workshop's Emberhold iron, and so on). */
const frontierId = new Map(Object.entries(RESOURCES).flatMap(([id, r]) => (r.game ? [[r.game, id] as const] : [])));
const rarityOf = (id: string) => RIDX[materialInfo(frontierId.get(id) ?? id)?.rarity ?? 'common'];

describe('every material can be found', () => {
  it('has a source for all of them up to rare, without needing a standing with Bram', () => {
    expect(Object.keys(MATERIALS).filter((id) => rarityOf(id) <= SURFACE_MAX_RARITY && !sources.has(id))).toEqual([]);
  });

  it('gives nothing rarer than rare on the surface, and epic to mythic down the mine', () => {
    expect([...sources].filter((id) => rarityOf(id) > SURFACE_MAX_RARITY)).toEqual([]);
    expect(Object.keys(MATERIALS).filter((id) => rarityOf(id) > SURFACE_MAX_RARITY).length).toBeGreaterThan(20);
    const deep = [...mine].filter((id) => rarityOf(id) > SURFACE_MAX_RARITY);
    expect(deep.length).toBeGreaterThan(10);
    for (const r of [3, 4, 5]) expect(deep.some((id) => rarityOf(id) === r), `rarity ${r}`).toBe(true);
  });

  it('can make every blueprint the paths give', () => {
    const missing = new Set<string>();
    for (let i = 0; i < 10_000; i++) {
      const area = (['ashfall', 'rimeglass', 'thornveil'] as const)[i % 3];
      const depth = 1 + (Math.floor(i / 3) % 3);
      const source = (['enemy', 'chest', 'environment'] as const)[Math.floor(i / 9) % 3];
      const b = foundBlueprint(`findable-${i}`, { area, depth, source, sourceId: 'x', level: 3 + depth * 7 });
      if (RIDX[b.rarity] > SURFACE_MAX_RARITY) missing.add(`a ${b.rarity} blueprint`);
      for (const m of b.brew ? b.brew.inputs : b.piece!.materials) if (!sources.has(m.materialId)) missing.add(m.materialId);
    }
    expect([...missing]).toEqual([]);
  });

  it('puts each added material in its zone: two nodes, or one guarded one from epic up', () => {
    for (const [zone, materials] of ADDED_MATERIALS)
      for (const id of materials) {
        const nodes = FRONTIER_NODES.filter((n) => n.id.startsWith('add_') && n.material === gameMaterial(id));
        const guarded = ['epic', 'legendary', 'mythic'].includes(nodes[0]?.rarity ?? '');
        expect(nodes, id).toHaveLength(guarded ? 1 : 2);
        for (const n of nodes) expect(zoneAt(n.pos).id, n.id).toBe(zone);
        expect(FRONTIER_ADDED.guards.some((g) => g.guard === nodes[0].id), id).toBe(guarded);
      }
  });

  it('leaves everything that was there before where it was, with the same ids (saves refer to them)', () => {
    const old = FRONTIER_PLAN.nodes.length + FRONTIER_PLAN.patches.length;
    const now = [
      FRONTIER_NODES.slice(0, old).map((n) => [n.id, n.material, n.pos]),
      FRONTIER_TREE_NODES.map((n) => [n.id, n.pos]),
      FRONTIER_SPAWNS.slice(0, FRONTIER_PLAN.enemies.length).map((s) => [s.id, s.type, s.pos, s.level]),
    ];
    // Taken after the re-plan of 6 Dec 2026 (ore sites on the zone rims, docs/first-hour.md), which moved and renumbered
    // the plan's nodes, the trees and the spawns on purpose. It changes only if the plan itself is changed on purpose.
    // 11 Dec 2026: rocks block where they're drawn now, and two spawns that stood inside one (e_ashfall_9, e_thornveil_43)
    // step 0.75 m out of it, as FRONTIER_SPAWNS does for any; nothing else moved.
    expect(createHash('sha256').update(JSON.stringify(now)).digest('hex')).toBe('ba402b4036bf2e4a4bd7c329596f2a1146c0f3171d698e07396cd6a929c1ce57');
  });

  it('can be walked to from the village', () => {
    const world = buildGameColliders();
    const STEP = 0.5;
    const key = (i: number, j: number) => `${i},${j}`;
    const open = (i: number, j: number) => {
      const [x, z] = [i * STEP, j * STEP];
      return playableSdf({ x, z }) < -0.3 && !world.blocksPoint(x, terrainHeight(x, z) + 0.3, z, 0.4);
    };
    const start: [number, number] = [0, 4];
    expect(open(...start)).toBe(true);
    const seen = new Set([key(...start)]);
    const queue = [start];
    for (let q = 0; q < queue.length; q++) {
      const [i, j] = queue[q];
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = key(i + di, j + dj);
        if (seen.has(k) || !open(i + di, j + dj)) continue;
        seen.add(k);
        queue.push([i + di, j + dj]);
      }
    }
    // Somewhere to stand within 2 m of each: the gather range is 2.6 m (RANGE.node).
    const near = (p: { x: number; z: number }) => {
      for (let i = Math.floor((p.x - 2) / STEP); i <= (p.x + 2) / STEP; i++) for (let j = Math.floor((p.z - 2) / STEP); j <= (p.z + 2) / STEP; j++) if (Math.hypot(i * STEP - p.x, j * STEP - p.z) <= 2 && seen.has(key(i, j))) return true;
      return false;
    };
    expect(FRONTIER_NODES.filter((n) => n.id.startsWith('add_') && !near(n.pos)).map((n) => n.id)).toEqual([]);
  });
});
