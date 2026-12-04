/** Bram's own shelves for each player, and selling him materials (playtest 3 Dec; docs/reputation.md). */
import { describe, expect, it } from 'vitest';
import { NPCS } from '@alloy/world';
import { MERCHANT_STOCK, materialTotal } from '@alloy/crafting';
import { BLUEPRINTS, MATERIALS } from '@alloy/item-gen';
import { REPUTATION_TIERS, Session, applyAction, bramNextShelf, bramShelves, favouredBlueprints, materialBuyPrice, newSessionData, quoteMaterialSale, reputationForSale } from '../src';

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
