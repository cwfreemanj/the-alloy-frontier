/** The menus' own sums: where the tree's branches go, what a description's numbers are, and the Codex's shelves. */
import { describe, expect, it } from 'vitest';
import { ENEMIES, PERKS } from '@alloy/game-rules';
import { MATERIALS, MATERIAL_IDS, PROCESSES } from '@alloy/item-gen';
import { BRANCHES, FRONTIER_SPAWNS, foundBlueprint } from '@alloy/frontier';
import { PERK_ICON, placeBranches, trunkY, type TreeBranch } from '../src/ui/ProficiencyTree';
import { SIDES } from '../src/ui/ProficiencyScreen';
import { numbersIn } from '../src/ui/InventoryScreen';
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
