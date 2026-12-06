import { describe, expect, it } from 'vitest';
import { BRANCHES } from '@alloy/frontier';
import { ORDERABLE, ORDER_LIMITS, isOrderable, orderFee, orderName, takeForOrder, validOrderSpec } from '../src';

/** Crafting orders' shared rules (docs/crafting-orders.md); the server's use of them is in apps/server/test/orders.test.ts. */
describe('crafting order rules', () => {
  it('any piece Smithing or Crafting makes can be ordered; Alchemy makes materials, not pieces', () => {
    const trees = new Set(ORDERABLE.map((o) => BRANCHES[o.id].tree));
    expect([...trees].sort()).toEqual(['crafting', 'smithing']);
    expect(ORDERABLE.length).toBe(Object.values(BRANCHES).filter((b) => b.tree !== 'alchemy').length);
    expect(isOrderable('helm')).toBe(true);
    expect(isOrderable('potion')).toBe(false);
    expect(isOrderable('__proto__')).toBe(false);
  });

  it('reads a spec from untrusted data', () => {
    expect(validOrderSpec({ branch: 'ring', rarity: 'rare', rating: 40 })).toEqual({ branch: 'ring', rarity: 'rare', rating: 40 });
    expect(validOrderSpec({ branch: 'ring', rarity: 'rare', rating: 40, extra: 1 })).toEqual({ branch: 'ring', rarity: 'rare', rating: 40 });
    for (const bad of [null, 'ring', { branch: 'ring', rarity: 'rare' }, { branch: 'ring', rarity: 'gold', rating: 0 }, { branch: 'ring', rarity: 'rare', rating: 1.5 }, { branch: 'ring', rarity: 'rare', rating: ORDER_LIMITS.maxRating + 1 }, { branch: 'cooking', rarity: 'common', rating: 0 }])
      expect(validOrderSpec(bad), JSON.stringify(bad)).toBeNull();
  });

  it('says what an order asks for in words', () => {
    expect(orderName({ branch: 'helm', rarity: 'common', rating: 0 })).toBe('Helm');
    expect(orderName({ branch: 'helm', rarity: 'rare', rating: 40 })).toBe('Helm, Rare or better, rating 40 or more');
    expect(orderName({ branch: 'ring', rarity: 'mythic', rating: 0 })).toBe('Rings, Mythic');
  });

  it('holds the payment and a 2% fee (at least 1), and refuses what it can’t', () => {
    expect(orderFee(10)).toBe(1);
    expect(orderFee(1000)).toBe(20);
    const inv = { coins: 1020 } as Parameters<typeof takeForOrder>[0];
    const r = takeForOrder(inv, 1000);
    expect(r).toMatchObject({ ok: true, fee: 20 });
    expect(r.ok && r.inventory.coins).toBe(0);
    expect(inv.coins).toBe(1020);
    expect(takeForOrder(inv, 1001)).toMatchObject({ ok: false });
    expect(takeForOrder(inv, 0)).toMatchObject({ ok: false });
    expect(takeForOrder(inv, 2.5)).toMatchObject({ ok: false });
  });
});
