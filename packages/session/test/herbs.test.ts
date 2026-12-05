/** Herbs in potions, as the authority applies them: who may add them, how long they work, and where a potion takes them. */
import { describe, expect, it } from 'vitest';
import { foundBlueprint } from '@alloy/frontier';
import { addScroll, potionStacks, recipeHerbs } from '@alloy/crafting';
import type { MaterialId } from '@alloy/item-gen';
import { Session, applyAction, brewBoardFor, characterStats, giveGoods, goodsName, newSessionData, quoteMaterialSale, takeForListing } from '../src';

function alchemist(level = 20): Session {
  const s = new Session(newSessionData(1000));
  s.data.progression.professions.alchemy = { level, xp: 0 };
  for (const m of ['emberleaf', 'mossbell', 'cinderbloom', 'duskroot', 'heartvine', 'trail_berries'] as MaterialId[]) s.gather('test', m, 20, 0.5, {});
  return s;
}
const act = (s: Session, a: Parameters<typeof applyAction>[1]) => applyAction(s, a, { pos: null });
const brew = (s: Session, herbs: string[], recipe = 'healing_salve', qty = 1) => act(s, { k: 'brew', recipe, qty, herbs });
const keys = (s: Session) => potionStacks(s.data.inventory, 'healing_salve').map((x) => `${x.key}:${x.quantity}`);

describe('adding herbs', () => {
  it('needs the Alchemy for them', () => {
    const s = alchemist(14);
    expect(brew(s, ['cinderbloom', 'mossbell'])).toMatchObject({ ok: true });
    expect(brew(s, ['duskroot'])).toMatchObject({ ok: false, error: 'herb_level', message: 'Duskroot needs Alchemy 15 (yours: 14).' });
    expect(brew(s, ['iron_ore'])).toMatchObject({ ok: false, error: 'wrong_herb' });
    expect(brew(s, ['mossbell', 'cinderbloom', 'trail_berries'])).toMatchObject({ ok: false, error: 'wrong_herb' });
    expect(brew(s, 'mossbell' as never)).toMatchObject({ ok: false, error: 'wrong_herb' });
    expect(keys(s)).toEqual(['cinderbloom+mossbell:1']);
  });

  it('puts them on the careful brew’s chart, and the same moves replay', () => {
    const s = alchemist();
    const board = brewBoardFor(s.data.inventory, 'healing_salve', ['cinderbloom'])!;
    expect(board.ingredients).toEqual(['emberleaf', 'cinderbloom']);
    expect(act(s, { k: 'brew', recipe: 'healing_salve', qty: 1, herbs: ['cinderbloom'], evidence: { grind: 'fine', moves: ['cinderbloom'] } }).ok).toBe(true);
    // Without saying it was added, it isn't on the chart.
    expect(act(s, { k: 'brew', recipe: 'healing_salve', qty: 1, evidence: { grind: 'fine', moves: ['cinderbloom'] } })).toMatchObject({ ok: false, error: 'invalid_evidence' });
  });

  it('a found recipe’s herbs go in its potions at the level the recipe asks for', () => {
    for (let i = 0, seen = 0; i < 4000 && seen < 5; i++) {
      const bp = foundBlueprint(`herb-${i}`, { source: 'chest', sourceId: 'x', area: 'rimeglass', level: 15, depth: 2 });
      if (!bp.brew || !recipeHerbs(bp.brew.inputs).length) continue;
      seen++;
      const s = alchemist(bp.requirement.level);
      const add = addScroll(s.data.inventory, bp);
      if (!add.ok) throw new Error(add.message);
      s.data.inventory = add.inventory;
      (s.data.progression.itemBranches ??= {})[bp.piece.itemBranch!] = { level: 50, xp: 0 };
      for (const m of bp.brew.inputs) s.gather('test', m.materialId, m.quantity, 0.5, {});
      expect(act(s, { k: 'brew', recipe: bp.id, qty: 1 }), bp.name).toMatchObject({ ok: true });
      expect(potionStacks(s.data.inventory, bp.brew.output)[0].herbs.slice().sort()).toEqual(recipeHerbs(bp.brew.inputs).slice().sort());
    }
  });
});

describe('drinking one', () => {
  const stats = (s: Session) => {
    const c = characterStats(s);
    return { damage: c.damageBonus, crit: c.weapon.critChance, health: c.maxHealth, defense: c.defense };
  };

  it('changes the character’s own stats until it wears off', () => {
    const s = alchemist(60);
    const before = stats(s);
    expect(brew(s, ['duskroot', 'heartvine']).ok).toBe(true);
    const r = act(s, { k: 'consume', item: 'healing_salve', mix: 'duskroot+heartvine' });
    expect(r.ok).toBe(true);
    const drunk = r.events.find((e) => e.type === 'consumed')!;
    expect(drunk).toMatchObject({ herbs: ['duskroot', 'heartvine'] });
    const seconds = (drunk as { seconds: number }).seconds;
    expect(seconds).toBeGreaterThan(60);
    expect(stats(s).damage).toBeCloseTo(before.damage + 0.08, 6);
    expect(stats(s).health).toBe(before.health + 30);
    s.data.playTime += seconds - 1;
    expect(s.activeBrew!.left).toBeCloseTo(1, 6);
    s.data.playTime += 1;
    expect(s.activeBrew).toBeNull();
    expect(stats(s)).toEqual(before);
  });

  it('one mix at a time: the next takes its place, and a plain one leaves it', () => {
    const s = alchemist();
    for (const h of [['cinderbloom'], ['mossbell'], ['trail_berries'], []]) brew(s, h);
    const drink = (mix: string) => {
      s.data.playTime += 10; // past the cooldown
      expect(act(s, { k: 'consume', item: 'healing_salve', mix }).ok, mix).toBe(true);
      return s.activeBrew?.herbs.join('+') ?? null;
    };
    expect([drink('cinderbloom'), drink(''), drink('trail_berries'), drink('mossbell')]).toEqual(['cinderbloom', 'cinderbloom', 'cinderbloom', 'mossbell']);
    s.data.playTime += 10;
    expect(act(s, { k: 'consume', item: 'healing_salve', mix: 'cinderbloom' })).toMatchObject({ ok: false, error: 'none_left' });
  });

  it('ignores nonsense in an edited save', () => {
    const s = alchemist();
    const before = stats(s);
    for (const brew of [{ herbs: ['ether_lotus'], until: 1e9, of: 60 }, { herbs: 'ether_lotus', until: 60, of: 60 }, { herbs: ['iron_ore'], until: 60, of: 60 }, { herbs: ['ether_lotus'], until: NaN, of: 60 }, {}, null]) {
      s.data.player.brew = brew as never;
      expect(stats(s), JSON.stringify(brew)).toEqual(before);
    }
  });
});

describe('passing one on', () => {
  it('keeps its herbs when it’s listed at the trading post, and the listing says so', () => {
    const s = alchemist();
    brew(s, ['mossbell', 'cinderbloom'], 'healing_salve', 3);
    const lot = s.data.inventory.lots.find((l) => l.materialId === 'healing_salve')!;
    s.data.inventory.coins = 500;
    const listed = takeForListing(s.data.inventory, { kind: 'material', lotId: lot.lotId, quantity: 2 }, 50);
    if (!listed.ok) throw new Error(listed.message);
    expect(goodsName(listed.goods)).toBe('Healing Salve with cinderbloom and mossbell ×2');
    const buyer = giveGoods(alchemist().data.inventory, [JSON.parse(JSON.stringify(listed.goods))])!;
    expect(potionStacks(buyer, 'healing_salve')).toMatchObject([{ key: 'cinderbloom+mossbell', quantity: 2 }]);
  });

  it('and when it’s dropped and picked up, one kind at a time', () => {
    const s = alchemist();
    brew(s, ['mossbell'], 'healing_salve', 2);
    brew(s, [], 'healing_salve', 1);
    expect(s.dropMaterial('healing_salve', 2)).toBeNull(); // a plain one and one with mossbell
    expect(keys(s)).toEqual(['mossbell:2', ':1']);
    expect(s.dropMaterial('healing_salve', 1)).toMatchObject({ quantity: 1 }); // the plain one first
    const goods = s.dropMaterial('healing_salve', 2)!;
    expect(keys(s)).toEqual([]);
    expect(s.pickUp(JSON.parse(JSON.stringify(goods)))).toBe(true);
    expect(keys(s)).toEqual(['mossbell:2']);
  });

  it('Bram takes the plain ones first', () => {
    const s = alchemist();
    s.gather('poor', 'emberleaf', 2, 0.1, {});
    brew(s, ['mossbell'], 'healing_salve', 1);
    brew(s, [], 'healing_salve', 1);
    const plain = s.data.inventory.lots.find((l) => l.materialId === 'healing_salve' && !l.traits)!;
    expect(quoteMaterialSale(s.data.inventory, 'healing_salve', 1)!.take).toEqual([{ lotId: plain.lotId, n: 1 }]);
  });
});
