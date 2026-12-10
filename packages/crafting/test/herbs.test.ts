/** Herbs in potions (docs/alchemy.md): what each adds, and that a potion keeps what it was brewed with. */
import { describe, expect, it } from 'vitest';
import { MATERIALS, MATERIAL_IDS, RARITY_ORDER, FRONTIER_MATERIALS, type MaterialId } from '@alloy/item-gen';
import { BREWS, HERBS, HERB_IDS, MIX_MAX_SECONDS, addMaterial, brew, brewRecipe, consume, consumableEffect, createInventory, hasHerb, herbLevel, herbText, herbsOf, lasts, materialTotal, mixEffects, mixKey, mixSeconds, mixText, potionStacks, recipeHerbs, validateInventory, type InventoryState } from '../src';

const bag = (mats: Array<[MaterialId, number, number?]>): InventoryState => {
  let inv = createInventory('p');
  for (const [materialId, quantity, quality] of mats) {
    const r = addMaterial(inv, { materialId, quantity, quality: quality ?? 0.5, origin: 'test' });
    if (!r.ok) throw new Error(r.message);
    inv = r.inventory;
  }
  return inv;
};
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

describe('what herbs do', () => {
  it('covers every herb there is but the base, with honey and berries, and says what each does', () => {
    const herbs = MATERIAL_IDS.filter((id) => MATERIALS[id].kind === 'herb' && id !== 'emberleaf');
    expect(new Set(HERB_IDS)).toEqual(new Set([...herbs, 'trail_berries', 'ironwood_honey']));
    for (const id of HERB_IDS) {
      expect(herbText(id), id).toMatch(/\d/);
      expect(Object.values(HERBS[id]!).some((v) => v > 0), id).toBe(true);
    }
    expect(herbText('duskroot')).toBe('+8% damage, −6% defense');
    expect(herbText('ironwood_honey')).toBe('+10 health, lasts 50% longer');
    expect(new Set(HERB_IDS.map(herbText)).size).toBe(HERB_IDS.length); // no two the same
  });

  it('counts Emberleaf as a herb in a potion, though it adds nothing: every recipe has one (Something for the Road)', () => {
    expect(hasHerb(['emberleaf'])).toBe(true);
    expect(hasHerb(['emberleaf', 'mossbell'])).toBe(true);
    expect(hasHerb(['trail_berries'])).toBe(true); // berries and honey go in as herbs
    expect(hasHerb(['frostbloom', 'arc_oil'])).toBe(true); // a found recipe's own
    expect(hasHerb(['iron_ore', 'binding_flux'])).toBe(false);
    expect(hasHerb([])).toBe(false);
    for (const r of Object.values(BREWS)) expect(hasHerb(Object.keys(r.inputs) as MaterialId[]), r.id).toBe(true);
  });

  it('asks for more Alchemy for a rarer one', () => {
    const tier = (id: MaterialId) => RARITY_ORDER.indexOf(FRONTIER_MATERIALS[id as keyof typeof FRONTIER_MATERIALS].rarity);
    for (const a of HERB_IDS) for (const b of HERB_IDS) if (tier(a) < tier(b)) expect(herbLevel(a), `${a} and ${b}`).toBeLessThan(herbLevel(b));
    expect(['mossbell', 'cinderbloom', 'duskroot', 'starpetal', 'heartvine', 'ether_lotus'].map((id) => herbLevel(id as MaterialId))).toEqual([0, 5, 15, 30, 50, 70]);
  });

  it('adds up, in any order, and lasts longer from a better potion', () => {
    expect(mixEffects(['cinderbloom', 'duskroot'])).toMatchObject({ damage: 0.12, defense: -0.06 });
    expect(mixEffects(['cinderbloom', 'cinderbloom']).damage).toBe(0.04);
    expect(mixKey(['mossbell', 'cinderbloom'])).toBe(mixKey(['cinderbloom', 'mossbell']));
    expect(mixText(['mossbell', 'ironwood_honey'])).toBe('with mossbell and ironwood honey');
    expect([mixSeconds(0, ['mossbell']), mixSeconds(0.5, ['mossbell']), mixSeconds(1, ['mossbell']), mixSeconds(1, ['mossbell', 'ironwood_honey'])]).toEqual([60, 90, 120, MIX_MAX_SECONDS]);
    // Berries and honey work at once and then they're done.
    expect(lasts(['trail_berries', 'ironwood_honey'])).toBe(false);
    expect(mixSeconds(1, ['trail_berries'])).toBe(0);
  });
});

describe('brewing with herbs', () => {
  const full = () => bag([['emberleaf', 12, 0.6], ['mossbell', 4, 0.1], ['cinderbloom', 3], ['duskroot', 1]]);

  it('takes one of each a potion, doesn’t let them change the quality, and records them', () => {
    const r = ok(brew(full(), 'healing_salve', 2, 0, 0, ['mossbell', 'cinderbloom']));
    expect(r.quality).toBe(0.6); // the leaves'
    expect((['emberleaf', 'mossbell', 'cinderbloom'] as const).map((m) => materialTotal(r.inventory, m))).toEqual([8, 2, 1]);
    const lot = r.inventory.lots.find((l) => l.materialId === 'healing_salve')!;
    expect(lot).toMatchObject({ quantity: 2, traits: { mossbell: 1, cinderbloom: 1 } });
    expect(herbsOf(lot.traits)).toEqual(['cinderbloom', 'mossbell']);
    expect(validateInventory(r.inventory)).toEqual({ ok: true });
    // Distiller's extra potion is as good as the others.
    expect(ok(brew(full(), 'healing_salve', 1, 0, 1, ['mossbell'])).inventory.lots.find((l) => l.materialId === 'healing_salve')!.quantity).toBe(2);
  });

  it('refuses a third herb, the same one twice, something that isn’t one, or too few, and takes nothing', () => {
    const inv = full();
    const before = JSON.stringify(inv);
    const no = (herbs: string[], error: string, qty = 1) => expect(brew(inv, 'healing_salve', qty, 0, 0, herbs as MaterialId[]), herbs.join()).toMatchObject({ ok: false, error });
    no(['mossbell', 'cinderbloom', 'duskroot'], 'too_many_herbs');
    no(['mossbell', 'mossbell'], 'wrong_herb');
    no(['iron_ore'], 'wrong_herb');
    no(['emberleaf'], 'wrong_herb');
    no(['toString'], 'wrong_herb');
    no(['duskroot'], 'missing_materials', 2);
    expect(JSON.stringify(inv)).toBe(before);
  });

  it('a found recipe’s own herbs work, and one more can join them', () => {
    const inputs = { frostbloom: 2, arc_oil: 1 };
    expect(recipeHerbs([{ materialId: 'frostbloom' }, { materialId: 'arc_oil' }, { materialId: 'emberleaf' }])).toEqual(['frostbloom']);
    const inv = bag([['frostbloom', 4], ['arc_oil', 2], ['mossbell', 2], ['glowcap', 2]]);
    expect(ok(brewRecipe(inv, { inputs, output: 'stamina_tonic' }, 1)).herbs).toEqual(['frostbloom']);
    expect(ok(brewRecipe(inv, { inputs, output: 'stamina_tonic' }, 1, 0, 0, ['mossbell'])).herbs).toEqual(['frostbloom', 'mossbell']);
    expect(brewRecipe(inv, { inputs, output: 'stamina_tonic' }, 1, 0, 0, ['mossbell', 'glowcap'])).toMatchObject({ ok: false, error: 'too_many_herbs' });
    expect(brewRecipe(inv, { inputs, output: 'stamina_tonic' }, 1, 0, 0, ['frostbloom'])).toMatchObject({ ok: false, error: 'wrong_herb' });
  });
});

describe('the potions carried', () => {
  const brewed = () => {
    let inv = bag([['emberleaf', 12, 0.6], ['mossbell', 4], ['trail_berries', 4]]);
    for (const herbs of [[], ['mossbell'], ['mossbell'], ['trail_berries', 'mossbell']] as MaterialId[][]) inv = ok(brew(inv, 'healing_salve', 1, 0, 0, herbs)).inventory;
    return inv;
  };

  it('are kept apart by what’s in them, and the same ones together', () => {
    expect(potionStacks(brewed(), 'healing_salve').map((s) => [s.key, s.quantity])).toEqual([['mossbell+trail_berries', 1], ['mossbell', 2], ['', 1]]);
    expect(potionStacks(brewed(), 'stamina_tonic')).toEqual([]);
  });

  it('are drunk by choice, or the best one; their herbs add to them', () => {
    const inv = brewed();
    const base = consumableEffect('healing_salve', 0.6);
    const plain = ok(consume(inv, 'healing_salve', ''));
    expect(plain.effect).toEqual({ ...base, herbs: [], seconds: 0 });
    const both = ok(consume(inv, 'healing_salve', 'mossbell+trail_berries'));
    expect(both.effect).toEqual({ heal: base.heal, stamina: 20, herbs: ['mossbell', 'trail_berries'], seconds: 96 });
    expect(potionStacks(both.inventory, 'healing_salve').map((s) => s.key)).toEqual(['mossbell', '']);
    expect(consume(both.inventory, 'healing_salve', 'mossbell+trail_berries')).toMatchObject({ ok: false, error: 'none_left' });
    expect(ok(consume(inv, 'healing_salve')).effect.heal).toBe(base.heal);
  });
});
