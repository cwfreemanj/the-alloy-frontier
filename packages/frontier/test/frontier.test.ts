/**
 * Frontier rules (docs/frontier-systems.md). golden.json was generated from the Model Workshop's frontier.js, so
 * these tests also prove the game and the workshop preview agree for the same seeds.
 */
import { describe, expect, it } from 'vitest';
import {
  ALL_MATERIALS,
  BIOMES,
  BRANCHES,
  DROP,
  RESOURCES,
  RESOURCE_RARITY,
  RIDX,
  TRAILS_X,
  addXp,
  biomeAt,
  brewBoard,
  brewScore,
  brewStep,
  canCraft,
  canPlace,
  choosePerk,
  cutBoard,
  cutScore,
  gatherRules,
  generateBlueprint,
  materialInfo,
  maxDurability,
  newProfile,
  planFrontier,
  playableSdfX,
  repair,
  rollLoot,
  setsOf,
  wear,
  type BrewState,
  type FrontierBlueprintContext,
  type Placed,
} from '@alloy/frontier';
import golden from './golden.json';

describe('resource rarity', () => {
  it('classifies every workshop resource and knows every gatherable', () => {
    for (const id of Object.keys(RESOURCES)) expect(RESOURCE_RARITY[id]).toBeDefined();
    for (const id of ALL_MATERIALS) expect(materialInfo(id)).not.toBeNull();
    const per = [0, 0, 0, 0, 0, 0];
    for (const r of Object.values(RESOURCE_RARITY)) per[RIDX[r]]++;
    expect(per.every((n) => n > 0)).toBe(true);
  });
  it('uses only known, role-correct resources in every biome', () => {
    for (const b of BIOMES) for (const [role, list] of Object.entries(b.palette)) for (const id of list) expect(RESOURCES[id]?.role).toBe(role);
  });
});

describe('gathering tools', () => {
  it('matches the workshop: clean at tier, risky one or two tiers short, refuses three', () => {
    const got = ([['common', 1], ['rare', 1], ['epic', 1], ['mythic', 4]] as const).map(([r, t]) => gatherRules({ rarity: r, toolTier: t, rootLevel: 1 }));
    expect(got).toEqual(golden.gather);
  });
  it('gets faster and safer with a better tool and a higher root', () => {
    const a = gatherRules({ rarity: 'rare', toolTier: 3 });
    const b = gatherRules({ rarity: 'rare', toolTier: 5 });
    const c = gatherRules({ rarity: 'rare', toolTier: 2, rootLevel: 80 });
    const d = gatherRules({ rarity: 'rare', toolTier: 2, rootLevel: 1 });
    if (!a.can || !b.can || !c.can || !d.can) throw new Error('expected gatherable');
    expect(b.time).toBeLessThan(a.time);
    expect(c.toolBreak).toBeLessThan(d.toolBreak);
  });
});

describe('the three paths', () => {
  it('places the same plan as the workshop for the same seed', () => {
    const plan = planFrontier('FRONTIER-1');
    expect({ nodes: plan.nodes.length, patches: plan.patches.length, enemies: plan.enemies.length, chests: plan.chests.length, relics: plan.relics.length }).toEqual(golden.counts);
    expect(plan.nodes.slice(0, 12).map((n) => ({ id: n.id, material: n.material, rarity: n.rarity, x: +n.x.toFixed(3), z: +n.z.toFixed(3), grade: +(n.grade ?? 0).toFixed(3) }))).toEqual(golden.nodes);
    expect(planFrontier('FRONTIER-1')).toEqual(plan);
  });
  it('keeps every path, zone and trail walkable, and everything placed inside them', () => {
    for (const b of BIOMES)
      for (const path of [b.path, ...b.trails.map((t) => t.full)])
        for (let i = 0; i < path.length - 1; i++)
          for (let s = 0; s <= 1; s += 0.1) expect(playableSdfX({ x: path[i].x + (path[i + 1].x - path[i].x) * s, z: path[i].z + (path[i + 1].z - path[i].z) * s })).toBeLessThan(-1);
    const plan = planFrontier('ANOTHER');
    for (const n of [...plan.nodes, ...plan.patches]) expect(playableSdfX(n)).toBeLessThan(-1);
    expect(TRAILS_X).toHaveLength(9);
  });
  it('gets rarer with depth, with one mythic seam per path by its elite', () => {
    const plan = planFrontier('FRONTIER-1');
    for (const b of BIOMES) {
      const avg = (d: number) => {
        const ns = plan.nodes.filter((n) => n.biome === b.id && Math.round(n.depth) === d);
        return ns.reduce((s, n) => s + RIDX[n.rarity], 0) / ns.length;
      };
      expect(avg(3)).toBeGreaterThan(avg(1));
      expect(plan.nodes.some((n) => n.biome === b.id && n.rarity === 'mythic')).toBe(true);
      expect(plan.enemies.filter((e) => e.biome === b.id && e.elite)).toHaveLength(1);
    }
  });
  it('agrees with the workshop on where a point is', () => {
    expect(([[62, 0], [-88, 50], [-6, -140], [83, 39], [0, 0]] as const).map(([x, z]) => {
      const b = biomeAt(x, z);
      return b ? { biome: b.biome.id, zone: b.zone?.id ?? null, trail: b.trail?.id ?? null, depth: +b.depth.toFixed(3) } : null;
    })).toEqual(golden.biomeAt);
  });
});

describe('blueprints', () => {
  it('match the workshop field for field (bar the stat estimate)', () => {
    for (const g of golden.blueprints) {
      const bp = generateBlueprint(g.seed, g.ctx as FrontierBlueprintContext);
      const afterName = (l: string) => l.slice(l.indexOf(': '));
      const { ctx: _c, seed: _s, ...want } = g;
      expect({ id: bp.id, rarity: bp.rarity, tree: bp.tree, branch: bp.branch, materials: bp.materials, requirement: bp.requirement, learnLevel: bp.learnLevel, worth: bp.worth, set: bp.set?.id ?? null, lore: afterName(bp.lore) }).toEqual({ ...want, lore: afterName(g.lore) });
    }
  });
  it('use the biome’s own resources, stay in bounds, and price by rarity', () => {
    for (const b of BIOMES)
      for (let i = 0; i < 60; i++) {
        const bp = generateBlueprint(`T-${i}`, { biome: b.id, depth: 1 + (i % 3), level: 3 + i, source: i % 2 ? 'enemy' : 'chest', sourceId: b.enemies[0] });
        expect(bp.name.length).toBeLessThanOrEqual(48);
        expect(bp.lore.length).toBeLessThanOrEqual(600);
        expect(bp.materials.length).toBeGreaterThan(0);
        for (const m of bp.materials) expect(materialInfo(m.id)).not.toBeNull();
        expect(BRANCHES[bp.branch].tree).toBe(bp.tree);
      }
  });
  it('keep one design across a set’s pieces', () => {
    const seen = new Map<string, string>();
    for (let i = 0; i < 400; i++) {
      const bp = generateBlueprint(`S-${i}`, { biome: 'rimeglass', depth: 3, level: 20, source: 'elite', sourceId: 'frost_colossus', boost: true });
      if (!bp.set) continue;
      const key = JSON.stringify(bp.design.spec.ingredients);
      expect(seen.get(bp.set.id) ?? key).toBe(key);
      seen.set(bp.set.id, key);
    }
    expect(seen.size).toBeGreaterThan(0);
    expect(setsOf('ashfall')).toEqual(setsOf('ashfall'));
  });
  it('drop at the game’s rates', () => {
    expect(DROP.enemy).toBe(0.05);
    expect(DROP.elite).toBe(0.5);
    let n = 0;
    for (let i = 0; i < 2000; i++) if (rollLoot(`L${i}`, 'enemy', { biome: 'ashfall', depth: 1, level: 5, type: 'slaghound' }).blueprint) n++;
    expect(n / 2000).toBeGreaterThan(0.03);
    expect(n / 2000).toBeLessThan(0.07);
  });
});

describe('proficiency and durability', () => {
  it('levels branches faster than disciplines and gates designs on both', () => {
    const p = newProfile();
    addXp(p, 'branch', 'long_sword', 500);
    addXp(p, 'tree', 'smithing', 500);
    expect(p.branches.long_sword.level).toBeGreaterThan(p.trees.smithing.level);
    expect(canCraft(p, { tree: 'smithing', treeLevel: 15, branch: 'long_sword', branchLevel: 3 }).ok).toBe(false);
    expect(canCraft(p, { tree: 'smithing', treeLevel: 0, branch: 'long_sword', branchLevel: 0 }).ok).toBe(true);
    expect(choosePerk(p, 'smithing', 10, 'bellows')).toBe(false);
    p.trees.smithing.level = 10;
    expect(choosePerk(p, 'smithing', 10, 'bellows')).toBe(true);
    expect(choosePerk(p, 'smithing', 10, 'quick_temper')).toBe(false);
  });
  it('wears items down to a break that keeps the item, and repairs it', () => {
    const max = maxDurability({ type: 'long_sword', rarity: 'rare', quality: 0.8 });
    expect(max).toBeGreaterThan(maxDurability({ type: 'long_sword', rarity: 'common', quality: 0.8 }));
    const item = { durability: { cur: 2, max }, broken: false };
    expect(wear(item, 1)).toBe(false);
    expect(wear(item, 5)).toBe(true);
    expect(item.broken).toBe(true);
    repair(item);
    expect(item.broken).toBe(false);
    expect(item.durability.max).toBeLessThan(max);
    expect(maxDurability({ type: 'tool', rarity: 'epic' })).toBeGreaterThan(0);
  });
});

describe('crafting and alchemy puzzles', () => {
  it('builds solvable cut boards that match the workshop and score fine grain', () => {
    const b = cutBoard('S1', 'ornate');
    expect({ cells: b.cells, best: b.best.fine }).toEqual(golden.cut);
    const layout = b.best.layout as Placed[];
    const placed: Placed[] = [];
    for (const p of layout) {
      expect(canPlace(b, placed, p.key, p.rot, p.x, p.y)).toBe(true);
      placed.push(p);
    }
    expect(cutScore(b, placed)).toBe(1);
    expect(cutScore(b, placed.slice(0, 1))).toBeLessThan(0.4);
  });
  it('builds brew boards with a clean route to the target', () => {
    const b = brewBoard('s1', ['emberleaf', 'mossbell', 'binding_flux'], 'rare');
    expect({ target: b.target, hazards: b.hazards.length, actions: b.actions }).toEqual(golden.brew);
    let best = 0;
    const go = (st: BrewState, d: number): void => {
      best = Math.max(best, brewScore(b, st));
      if (d === 0 || best >= 0.75) return;
      for (const a of [...b.ingredients, 'dilute']) {
        const r = brewStep(st, b, a, 'fine');
        if (r) go(r, d - 1);
      }
    };
    go({ at: [0, 0], used: 0, curdles: 0, path: [[0, 0]], log: [] }, 5);
    expect(best).toBeGreaterThanOrEqual(0.75);
  });
});
