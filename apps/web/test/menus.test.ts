/** The menus' own sums: where the tree's branches go, what a description's numbers are, and the Codex's shelves. */
import { describe, expect, it } from 'vitest';
import { ENEMIES, PERKS } from '@alloy/game-rules';
import { materialTotal, type InventoryState } from '@alloy/crafting';
import { BLUEPRINTS, CRAFTABLE_BLUEPRINTS, MATERIALS, MATERIAL_IDS, PROCESSES } from '@alloy/item-gen';
import { BRANCHES, FRONTIER_SPAWNS, foundBlueprint } from '@alloy/frontier';
import { PERK_ICON, placeBranches, trunkY, type TreeBranch } from '../src/ui/ProficiencyTree';
import { SIDES } from '../src/ui/ProficiencyScreen';
import { canMake, recipeNeeds, stocked } from '../src/ui/RecipeList';
import { carriedByKind } from '../src/ui/MaterialsGrid';
import { materialKind, materialUses, numbersIn } from '../src/ui/GearDetails';
import { levelsOf, sortOf } from '../src/ui/Codex';
import { patternParts } from '../src/ui/PatternInfo';
import { hasIcon } from '../src/ui/icons';

const branch = (id: string, side: 'left' | 'right'): TreeBranch => ({ id, label: id, level: 1, frac: 0, next: null, side, soon: false, picture: () => null as never });

describe('the proficiency tree', () => {
  it('has room for every item branch of every discipline, and none sit on each other', () => {
    for (const d of ['smithing', 'crafting', 'alchemy'] as const) {
      const ids = Object.keys(BRANCHES).filter((id) => BRANCHES[id].tree === d);
      expect(ids.length).toBeGreaterThan(0);
      for (const id of SIDES[d].onLeft) expect(ids, `${d} lists ${id}`).toContain(id);
      const spots = placeBranches(ids.map((id) => branch(id, SIDES[d].onLeft.includes(id) ? 'left' : 'right')));
      expect(spots.map((s) => s.b.id).sort(), d).toEqual([...ids].sort());
      for (const a of spots)
        for (const b of spots) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.b.id} and ${b.b.id}`).toBeGreaterThan(100);
    }
  });

  it('puts higher levels higher up the trunk', () => {
    let last = trunkY(0);
    for (let l = 1; l <= 100; l++) {
      expect(trunkY(l), `level ${l}`).toBeLessThan(last);
      last = trunkY(l);
    }
    expect(trunkY(140)).toBe(trunkY(100));
  });

  it('has an icon for every perk', () => {
    for (const p of PERKS) expect(hasIcon(PERK_ICON[p.id] ?? ''), p.id).toBe(true);
  });
});

describe('the bag', () => {
  it('finds the numbers in a process description', () => {
    expect(numbersIn('Weight toward the tip: +8% damage, −5% attack speed.')).toBe('+8% damage, −5% attack speed');
    expect(numbersIn('Nothing to count here')).toBe('Nothing to count here');
    for (const p of Object.values(PROCESSES))
      for (const [id, x] of [...Object.entries(p.patterns), ...Object.entries(p.finishes)]) {
        if (!/[+−-]\d/.test(x.description)) continue;
        const said = x.description.match(/[+−-]\d+(?:\.\d+)?%?/g)!;
        expect(numbersIn(x.description).match(/[+−-]\d+(?:\.\d+)?%?/g), `${id}: ${x.description}`).toEqual(said);
      }
  });

  it('gives every extra of a found pattern an icon, a name, a few words and the reason', () => {
    let seen = 0;
    for (let i = 0; i < 60; i++) {
      const bp = foundBlueprint(`menu-${i}`, { source: 'chest', sourceId: 'test', area: 'ashfall', level: 16, depth: 3 });
      for (const p of patternParts(bp)) {
        seen++;
        expect(hasIcon(p.icon), p.icon).toBe(true);
        for (const t of [p.name, p.text, p.why]) expect(t.length).toBeGreaterThan(1);
        expect(p.text.length, p.text).toBeLessThan(48);
      }
    }
    expect(seen).toBeGreaterThan(20);
  });
});

describe('the stations', () => {
  const bag = (lots: Array<[string, number, number]>) => ({ lots: lots.map(([materialId, quantity, quality], i) => ({ lotId: `l${i}`, materialId, quantity, quality, origin: 'test' })) }) as unknown as InventoryState;

  it('lists what every recipe takes once each, with the flux last', () => {
    for (const bp of CRAFTABLE_BLUEPRINTS) {
      const needs = recipeNeeds({ bp, flux: bp.buffer.min });
      expect(new Set(needs.map((n) => n.materialId)).size, bp.id).toBe(needs.length);
      const flux = bp.materials.filter((m) => m.materialId === bp.buffer.materialId).reduce((n, m) => n + m.quantity, bp.buffer.min);
      expect(needs.find((n) => n.materialId === bp.buffer.materialId)?.quantity ?? 0, bp.id).toBe(flux);
      if (flux) expect(needs.at(-1)!.materialId, bp.id).toBe(bp.buffer.materialId);
    }
  });

  it('can make what it has the makings of, and shows a piece as if what is missing were there', () => {
    const bp = BLUEPRINTS.iron_longsword;
    const r = { bp, flux: bp.buffer.min };
    const some = bag([['iron_ore', 1, 0.9]]);
    expect(canMake(some, r)).toBe(false);
    const full = stocked(some, recipeNeeds(r));
    expect(canMake(full, r)).toBe(true);
    expect(materialTotal(full, 'iron_ore')).toBe(bp.materials.find((m) => m.materialId === 'iron_ore')!.quantity);
    expect(some.lots).toHaveLength(1); // the real bag is left alone
    expect(stocked(full, recipeNeeds(r))).toBe(full);
  });

  it('has a shelf for every material that can be carried', () => {
    const all = bag(MATERIAL_IDS.map((id) => [id, 3, 0.5]));
    expect(carriedByKind(all).flatMap((s) => s.ids).sort()).toEqual([...MATERIAL_IDS].sort());
    expect(carriedByKind(bag([]))).toEqual([]);
  });

  it('says what each material is and is for, in words that fit', () => {
    for (const id of MATERIAL_IDS) {
      expect(materialKind(id), id).toMatch(/^[A-Z][a-z]+$/);
      for (const u of materialUses(id)) {
        expect(hasIcon(u.icon), u.icon).toBe(true);
        expect(u.text.length, `${id}: ${u.text}`).toBeLessThan(60);
      }
    }
  });
});

describe('the Codex', () => {
  it('has a shelf for every material', () => {
    const shelves = new Set(['metal', 'wood', 'shards', 'crystal', 'infusion', 'herb', 'fibre', 'hide', 'food', 'potion']);
    for (const id of MATERIAL_IDS) expect(shelves.has(sortOf(id)), `${id} (${MATERIALS[id].kind})`).toBe(true);
    expect(sortOf('ironwood')).toBe('wood');
    expect(sortOf('iron_ore')).toBe('metal');
    expect(sortOf('storm_quartz')).toBe('shards');
    expect(sortOf('ember_opal')).toBe('crystal');
    expect(sortOf('healing_salve')).toBe('potion');
  });

  it('says the levels an enemy is really met at', () => {
    expect(levelsOf('warden')).toBe(String(ENEMIES.warden.level));
    const met = FRONTIER_SPAWNS.filter((s) => s.type === 'slaghound').map((s) => s.level!);
    expect(levelsOf('slaghound')).toBe(`${Math.min(...met)}–${Math.max(...met)}`);
  });
});
