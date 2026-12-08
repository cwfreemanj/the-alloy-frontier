/** Bram's own shelves for each player, and selling him materials and gear (playtests 3 and 8 Dec; docs/reputation.md). */
import { describe, expect, it } from 'vitest';
import { NPCS } from '@alloy/world';
import { MERCHANT_STOCK, addScroll, grantItem, insertItem, materialTotal, merchantItem, slotOf } from '@alloy/crafting';
import { BLUEPRINTS, MATERIALS, RARITY_ORDER, generateBlueprint, generateItem, type ItemInstance, type Rarity } from '@alloy/item-gen';
import { GEAR_RARITY_STEP, MAX_SALE_PICKS, REPUTATION_TIERS, Session, applyAction, bramNextShelf, bramShelves, favouredBlueprints, gearSaleBlock, gearSalePrice, materialBuyPrice, newSessionData, quoteMaterialSale, reputationFor, reputationForSale, sellMany } from '../src';

const atBram = { pos: { x: NPCS.bram.pos.x, z: NPCS.bram.pos.z } };
const fresh = (coins = 0) => {
  const s = new Session(newSessionData(1000));
  s.data.inventory.coins = coins;
  return s;
};
const standing = (s: Session, tier: number) => ((s.data.reputation ??= {}).bram = REPUTATION_TIERS[tier].at);

describe("Bram's shelves", () => {
  it('grow with the standing: a Stranger sees his starting goods, each standing adds better gear and rarer materials', () => {
    expect(bramShelves(0).map((e) => e.id)).toEqual(MERCHANT_STOCK.map((e) => e.id));
    for (let t = 1; t < REPUTATION_TIERS.length; t++) {
      const now = bramShelves(t);
      const before = bramShelves(t - 1);
      expect(now.length, `tier ${t}`).toBeGreaterThan(before.length);
      expect(now.slice(0, before.length)).toEqual(before);
      // Something to wear or hold, and something to make with, at every standing.
      expect(now.some((e) => e.tier === t && e.kind === 'item'), `gear at tier ${t}`).toBe(true);
      expect(now.some((e) => e.tier === t && e.kind === 'material'), `materials at tier ${t}`).toBe(true);
      expect(bramNextShelf(t - 1)).toEqual(now.filter((e) => e.tier === t));
    }
    expect(bramNextShelf(4)).toEqual([]);
    const all = bramShelves(4);
    expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
    for (const e of all) {
      if (e.kind === 'item') expect(BLUEPRINTS[e.blueprintId as keyof typeof BLUEPRINTS]?.look, `${e.id} has a forge look (its picture)`).toBeTruthy();
      else expect(MATERIALS[e.materialId!], e.id).toBeTruthy();
      expect(e.price).toBeGreaterThan(0);
    }
  });

  it('are each player’s own: a Stranger can’t buy what a Trusted customer can', () => {
    const a = fresh(10_000);
    const b = fresh(10_000);
    standing(b, 3);
    const r = applyAction(a, { k: 'buy', stock: 'shop_ironglass_longsword', qty: 1 }, atBram);
    expect(r.ok).toBe(false);
    expect(a.data.inventory.coins).toBe(10_000);
    expect(applyAction(b, { k: 'buy', stock: 'shop_ironglass_longsword', qty: 1 }, atBram).ok).toBe(true);
    expect(Object.values(b.data.inventory.items).some((i) => i.blueprintId === 'ironglass_longsword')).toBe(true);
    expect(applyAction(b, { k: 'buy', stock: 'shop_starsteel', qty: 3 }, atBram).ok).toBe(true);
    expect(materialTotal(b.data.inventory, 'starsteel')).toBe(3);
  });

  it('keeps a second blueprint aside from Trusted', () => {
    expect(favouredBlueprints('c', 9, 0)).toHaveLength(0);
    expect(favouredBlueprints('c', 9, 1)).toHaveLength(1);
    expect(favouredBlueprints('c', 9, 2)).toHaveLength(1);
    const two = favouredBlueprints('c', 9, 3);
    expect(two).toHaveLength(2);
    expect(two[0].id).not.toBe(two[1].id);
  });
});

describe('selling materials to Bram', () => {
  it('pays for them, the worst lots first, and raises the standing', () => {
    const s = fresh(0);
    s.gather('a', 'iron_ore', 5, 0.9, {});
    s.gather('b', 'iron_ore', 5, 0.2, {});
    s.gather('c', 'starsteel', 2, 0.6, {});
    const quote = quoteMaterialSale(s.data.inventory, 'iron_ore', 5)!;
    expect(quote.coins).toBe(5 * materialBuyPrice('iron_ore', 0.2)!);
    const r = applyAction(s, { k: 'sellMat', mat: 'iron_ore', qty: 5 }, atBram);
    expect(r.ok).toBe(true);
    expect(s.data.inventory.coins).toBe(quote.coins);
    // The good ore stayed.
    expect(s.data.inventory.lots.filter((l) => l.materialId === 'iron_ore').map((l) => [l.quantity, l.quality])).toEqual([[5, 0.9]]);
    expect(s.standing('bram').points).toBe(reputationForSale(quote.coins));
    expect(applyAction(s, { k: 'sellMat', mat: 'starsteel', qty: 2 }, atBram).ok).toBe(true);
    expect(materialTotal(s.data.inventory, 'starsteel')).toBe(0);
  });

  it('earns no more standing sold one at a time than all at once', () => {
    const whole = fresh(0);
    const split = fresh(0);
    for (const s of [whole, split]) s.gather('a', 'iron_ore', 50, 0.2, {});
    expect(applyAction(whole, { k: 'sellMat', mat: 'iron_ore', qty: 50 }, atBram).ok).toBe(true);
    for (let i = 0; i < 50; i++) expect(applyAction(split, { k: 'sellMat', mat: 'iron_ore', qty: 1 }, atBram).ok).toBe(true);
    expect(split.data.inventory.coins).toBe(whole.data.inventory.coins);
    expect(split.standing('bram').points).toBeLessThanOrEqual(whole.standing('bram').points);
    expect(reputationForSale(1)).toBe(0);
    expect(reputationForSale(7)).toBe(1);
  });

  it('refuses what you don’t have, flux, far from him, and odd amounts', () => {
    const s = fresh(0);
    s.gather('a', 'iron_ore', 3, 0.5, {});
    s.gather('f', 'binding_flux', 3, 0.5, {});
    expect(applyAction(s, { k: 'sellMat', mat: 'iron_ore', qty: 4 }, atBram).ok).toBe(false);
    expect(applyAction(s, { k: 'sellMat', mat: 'binding_flux', qty: 1 }, atBram).ok).toBe(false);
    expect(applyAction(s, { k: 'sellMat', mat: 'iron_ore', qty: 1 }, { pos: { x: 0, z: -40 } }).ok).toBe(false);
    expect(applyAction(s, { k: 'sellMat', mat: 'iron_ore', qty: 0 }, atBram).ok).toBe(false);
    expect(applyAction(s, { k: 'sellMat', mat: 'not_a_thing', qty: 1 }, atBram).ok).toBe(false);
    expect(s.data.inventory.coins).toBe(0);
    expect(materialTotal(s.data.inventory, 'iron_ore')).toBe(3);
  });

  it('never pays as much as he sells for: buying from him and selling back loses coins', () => {
    for (const e of bramShelves(4)) {
      if (e.kind !== 'material') continue;
      const back = materialBuyPrice(e.materialId!, e.quality ?? 0.5);
      if (back === null) continue;
      expect(back, e.id).toBeLessThan(e.price);
    }
  });

});

/** A piece forged from its blueprint's own materials, all at one quality, given a rarity (the price looks at nothing else). */
const forged = (blueprintId: string, quality: number, rarity?: Rarity): ItemInstance => {
  const it = generateItem({
    itemId: `itm-${blueprintId}-${quality}-${rarity ?? 'rolled'}`,
    seed: `seed-${blueprintId}`,
    blueprintId,
    source: 'quick_forge',
    mode: 'quick',
    materials: BLUEPRINTS[blueprintId].materials.map((m, i) => ({ lotId: `l${i}`, materialId: m.materialId, quantity: m.quantity, quality })),
    bufferQuantity: BLUEPRINTS[blueprintId].buffer.standardBatch,
    maker: { id: 'p1', name: 'Tester', mastery: 20 },
    createdAt: 1000,
  });
  return rarity ? { ...it, result: { ...it.result, rarity } } : it;
};
const give = (s: Session, it: ItemInstance): string => (insertItem(s.data.inventory, it), it.itemId);
const toolOf = (s: Session, blueprintId: string): string => Object.values(s.data.inventory.items).find((i) => i.blueprintId === blueprintId)!.itemId;

describe('selling gear to Bram (playtest 8 Dec)', () => {
  it('pays what its materials would fetch, times a step for its rarity', () => {
    const it = forged('iron_longsword', 0.6, 'common');
    const worth = it.materials.reduce((n, m) => n + (materialBuyPrice(m.materialId, m.quality) ?? 0) * m.quantity, 0);
    expect(worth).toBeGreaterThan(0);
    expect(gearSalePrice(it)).toBe(Math.max(1, Math.round(worth)));
    // Each rarity pays at least as much as the one below; a legendary three times a common.
    const prices = RARITY_ORDER.map((r) => gearSalePrice(forged('ironglass_longsword', 0.6, r)));
    for (let i = 1; i < prices.length; i++) expect(prices[i], RARITY_ORDER[i]).toBeGreaterThanOrEqual(prices[i - 1]);
    expect(prices[RARITY_ORDER.indexOf('legendary')]).toBeGreaterThan(prices[0]);
    expect(GEAR_RARITY_STEP.legendary).toBe(3);
    // Better materials, a better price.
    expect(gearSalePrice(forged('ironglass_longsword', 0.95, 'rare'))).toBeGreaterThan(gearSalePrice(forged('ironglass_longsword', 0.1, 'rare')));
  });

  it('pays a third of what he charged for his own gear, so buying and selling back loses coins', () => {
    for (const e of bramShelves(4)) {
      if (e.kind !== 'item') continue;
      const back = gearSalePrice(merchantItem('x', 'x', e.blueprintId!, 0));
      expect(back, e.id).toBe(Math.max(1, Math.floor(e.price / 3)));
      expect(back, e.id).toBeLessThan(e.price);
    }
    const s = fresh(10_000);
    standing(s, 3);
    expect(applyAction(s, { k: 'buy', stock: 'shop_ironglass_longsword', qty: 1 }, atBram).ok).toBe(true);
    const id = Object.values(s.data.inventory.items).find((i) => i.blueprintId === 'ironglass_longsword')!.itemId;
    expect(applyAction(s, { k: 'sellItem', item: id }, atBram).ok).toBe(true);
    expect(s.data.inventory.coins).toBe(10_000 - 140 + 46);
  });

  it('prices Orla’s gifts and the starting tools from their recipe, never under a coin', () => {
    const s = fresh();
    for (const it of Object.values(s.data.inventory.items)) expect(gearSalePrice(it), it.blueprintId).toBeGreaterThanOrEqual(1);
    const r = grantItem(s.data.inventory, 'grant-test-sword', 'worn_longsword', 1);
    if (!r.ok || !r.item) throw new Error('grant failed');
    expect(gearSalePrice(r.item)).toBe(1);
  });

  it('sells through the rules: the piece goes, the coins come, and the standing rises as a material sale does', () => {
    const s = fresh();
    const it = forged('ironglass_longsword', 0.8, 'epic');
    const id = give(s, it);
    const coins = gearSalePrice(it);
    expect(coins).toBeGreaterThanOrEqual(4);
    const r = applyAction(s, { k: 'sellItem', item: id }, atBram);
    expect(r.ok).toBe(true);
    expect(s.data.inventory.coins).toBe(coins);
    expect(s.data.inventory.items[id]).toBeUndefined();
    expect(s.data.inventory.itemOrder).not.toContain(id);
    expect(s.data.reputation?.bram ?? 0).toBe(reputationForSale(coins));
    expect(JSON.stringify(r.events)).toContain(`for ${coins} coins`);
    // Sold once: the second time there's nothing to sell.
    expect(applyAction(s, { k: 'sellItem', item: id }, atBram).ok).toBe(false);
    expect(s.data.inventory.coins).toBe(coins);
  });

  it('refuses worn gear, the last working tool of a kind, what you don’t have, and far from him', () => {
    const s = fresh();
    const pick = toolOf(s, 'worn_pickaxe');
    expect(slotOf(s.data.inventory, pick)).toBe('tool');
    const worn = applyAction(s, { k: 'sellItem', item: pick }, atBram);
    expect(worn).toMatchObject({ ok: false, message: 'Take it off before selling it.' });
    expect(applyAction(s, { k: 'unequip', slot: 'tool' }, atBram).ok).toBe(true);
    expect(applyAction(s, { k: 'sellItem', item: pick }, atBram)).toMatchObject({ ok: false, message: 'Keep one working tool of each kind for gathering.' });
    expect(gearSaleBlock(s.data.inventory, pick)?.error).toBe('last_tool');
    // With a second pick in the bag, the worn one can go.
    give(s, forged('iron_pickaxe', 0.5, 'common'));
    expect(gearSaleBlock(s.data.inventory, pick)).toBeNull();
    const far = { pos: { x: NPCS.bram.pos.x + 20, z: NPCS.bram.pos.z } };
    expect(applyAction(s, { k: 'sellItem', item: pick }, far)).toMatchObject({ ok: false, error: 'out_of_range' });
    expect(applyAction(s, { k: 'sellItem', item: 'not-mine' }, atBram).ok).toBe(false);
    expect(s.data.inventory.coins).toBe(0);
    expect(s.data.inventory.items[pick]).toBeTruthy();
    expect(applyAction(s, { k: 'sellItem', item: pick }, atBram).ok).toBe(true);
    expect(s.data.inventory.coins).toBeGreaterThan(0);
  });

  it('never pays more than he charged for materials made into gear (to legendary; mythic at most breaks even)', () => {
    for (const e of bramShelves(4)) {
      if (e.kind !== 'material' || MATERIALS[e.materialId!].kind === 'consumable') continue;
      const back = materialBuyPrice(e.materialId!, e.quality ?? 0.5);
      if (back === null) continue;
      expect(back * GEAR_RARITY_STEP.legendary, e.id).toBeLessThan(e.price);
      expect(back * GEAR_RARITY_STEP.mythic, e.id).toBeLessThanOrEqual(e.price);
    }
  });
});

describe('selling many things at once (playtest 8 Dec: no more Sell, Sell, Sell)', () => {
  /** A bag with two spare swords, some ore, and a found blueprint scroll. */
  const stocked = () => {
    const s = fresh(0);
    const a = give(s, forged('iron_longsword', 0.4, 'common'));
    const b = give(s, forged('ironglass_longsword', 0.7, 'rare'));
    s.gather('ore', 'iron_ore', 6, 0.5, {});
    const add = addScroll(s.data.inventory, generateBlueprint('sell-many', { area: 'quarry', source: 'enemy', sourceId: 'sentinel', level: 5 }));
    if (!add.ok) throw new Error(add.message);
    s.data.inventory = add.inventory;
    return { s, a, b, scroll: add.scrollId };
  };

  it('sells gear, materials and a scroll with one action, for what each would fetch alone', () => {
    const one = stocked();
    const alone = stocked();
    const picks = [{ item: one.a }, { item: one.b }, { mat: 'iron_ore', qty: 4 }, { scroll: one.scroll }];
    const r = applyAction(one.s, { k: 'sellMany', picks }, atBram);
    expect(r.ok).toBe(true);
    for (const a of [{ k: 'sellItem', item: alone.a }, { k: 'sellItem', item: alone.b }, { k: 'sellMat', mat: 'iron_ore', qty: 4 }, { k: 'sellScroll', scroll: alone.scroll }] as const) expect(applyAction(alone.s, a, atBram).ok, a.k).toBe(true);
    expect(one.s.data.inventory.coins).toBe(alone.s.data.inventory.coins);
    expect(one.s.data.inventory.coins).toBeGreaterThan(0);
    expect(one.s.data.inventory.items[one.a]).toBeUndefined();
    expect(one.s.data.inventory.items[one.b]).toBeUndefined();
    expect(materialTotal(one.s.data.inventory, 'iron_ore')).toBe(2);
    expect(one.s.data.inventory.scrolls?.[one.scroll]).toBeUndefined();
    // One toast for the lot, and the log says what went.
    const text = JSON.stringify(r.ok && r.events);
    expect(text).toContain(`Sold 4 things to Bram for ${one.s.data.inventory.coins} coins.`);
    expect(text).toContain('4 Iron Ore');
  });

  it('raises the standing as the sales would: gear and materials as sales, scrolls as any trade', () => {
    const { s, a, b, scroll } = stocked();
    const goods = gearSalePrice(s.data.inventory.items[a]) + gearSalePrice(s.data.inventory.items[b]) + quoteMaterialSale(s.data.inventory, 'iron_ore', 6)!.coins;
    const scrolls = s.data.inventory.scrolls![scroll].worth;
    expect(applyAction(s, { k: 'sellMany', picks: [{ item: a }, { item: b }, { mat: 'iron_ore', qty: 6 }, { scroll }] }, atBram).ok).toBe(true);
    expect(s.data.inventory.coins).toBe(goods + scrolls);
    expect(s.data.reputation?.bram ?? 0).toBe(reputationForSale(goods) + reputationFor(scrolls));
  });

  it('keeps what he won’t take and says why, and sells the rest', () => {
    const s = fresh(0);
    const spare = give(s, forged('iron_longsword', 0.4, 'common'));
    const worn = toolOf(s, 'worn_pickaxe');
    const r = applyAction(s, { k: 'sellMany', picks: [{ item: worn }, { item: spare }, { item: 'not-mine' }] }, atBram);
    expect(r.ok).toBe(true);
    expect(s.data.inventory.items[worn]).toBeTruthy();
    expect(s.data.inventory.items[spare]).toBeUndefined();
    expect(JSON.stringify(r.ok && r.events)).toContain('Kept 2 things: Take it off before selling it.');
  });

  it('of two pickaxes picked, keeps the second as the last working one', () => {
    const s = fresh(0);
    expect(applyAction(s, { k: 'unequip', slot: 'tool' }, atBram).ok).toBe(true);
    const first = toolOf(s, 'worn_pickaxe');
    const second = give(s, forged('iron_pickaxe', 0.5, 'common'));
    const r = sellMany(s.data.inventory, [{ item: first }, { item: second }]);
    expect(r.sold.map((l) => l.pick)).toEqual([{ item: first }]);
    expect(r.kept).toMatchObject([{ pick: { item: second }, message: 'Keep one working tool of each kind for gathering.' }]);
    // Pure: the bag it was given is unchanged.
    expect(s.data.inventory.items[first]).toBeTruthy();
  });

  it('sells nothing and says why when he takes none of it, or far from him', () => {
    const s = fresh(0);
    const worn = toolOf(s, 'worn_pickaxe');
    expect(applyAction(s, { k: 'sellMany', picks: [{ item: worn }] }, atBram)).toMatchObject({ ok: false, message: 'Kept Worn Pickaxe: Take it off before selling it.' });
    const spare = give(s, forged('iron_longsword', 0.4, 'common'));
    const far = { pos: { x: NPCS.bram.pos.x + 20, z: NPCS.bram.pos.z } };
    expect(applyAction(s, { k: 'sellMany', picks: [{ item: spare }] }, far)).toMatchObject({ ok: false, error: 'out_of_range' });
    expect(s.data.inventory.coins).toBe(0);
    expect(s.data.inventory.items[spare]).toBeTruthy();
  });

  it('takes at most MAX_SALE_PICKS in one sale', () => {
    const s = fresh(0);
    s.gather('ore', 'iron_ore', 500, 0.5, {});
    const r = sellMany(s.data.inventory, Array.from({ length: MAX_SALE_PICKS + 20 }, () => ({ mat: 'iron_ore', qty: 1 })));
    expect(r.sold).toHaveLength(MAX_SALE_PICKS);
  });
});
