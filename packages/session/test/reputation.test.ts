/** Reputation and Bram's shared stock (docs/reputation.md; playtest, 2 Dec). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NPCS } from '@alloy/world';
import { MERCHANT_STOCK } from '@alloy/crafting';
import { RARITY_ORDER, shopDay } from '@alloy/item-gen';
import { deserialize, serialize } from '@alloy/save';
import { REPUTATION_TIERS, SHOP_COPIES, Session, ShopStock, applyAction, favouredBlueprint, newSessionData, reputationFor, reputationTier } from '../src';

const DAY = 86_400_000;
const atBram = { pos: { x: NPCS.bram.pos.x, z: NPCS.bram.pos.z } };
const rich = (createdAt = 1000) => {
  const s = new Session(newSessionData(createdAt));
  s.data.inventory.coins = 1_000_000;
  return s;
};

afterEach(() => vi.useRealTimers());

describe('reputation', () => {
  it('rises with trade: a point for every 4 coins, at least one a trade, through the standings', () => {
    expect(reputationFor(1)).toBe(1);
    expect(reputationFor(40)).toBe(10);
    expect(reputationFor(0)).toBe(0);
    expect(REPUTATION_TIERS.map((t) => t.name)).toEqual(['Stranger', 'Known', 'Valued', 'Trusted', 'Friend']);
    expect(reputationTier(0)).toBe(0);
    expect(reputationTier(49)).toBe(0);
    expect(reputationTier(50)).toBe(1);
    expect(reputationTier(1_000_000)).toBe(4);
  });

  it('is each character’s own: buying and selling with Bram raise it, and saves keep it', () => {
    const a = rich(1000);
    const b = rich(2000);
    expect(a.standing('bram')).toMatchObject({ points: 0, name: 'Stranger' });
    const ore = MERCHANT_STOCK.find((x) => x.id === 'iron_ore')!;
    expect(applyAction(a, { k: 'buy', stock: 'iron_ore', qty: 20 }, atBram).ok).toBe(true);
    expect(a.standing('bram').points).toBe(reputationFor(ore.price * 20));
    expect(a.standing('bram').name).toBe('Known');
    expect(b.standing('bram').points).toBe(0);
    const back = deserialize(serialize(a.data, 1));
    expect(back.ok && back.data.reputation).toEqual({ bram: reputationFor(ore.price * 20) });
    expect(deserialize(serialize({ ...a.data, reputation: { bram: -1 } }, 1))).toMatchObject({ ok: false, reason: 'Reputation invalid' });
    const old = { ...a.data };
    delete old.reputation;
    expect(deserialize(serialize(old, 1)).ok).toBe(true);
  });
});

describe("Bram's shared blueprints", () => {
  it('are the same for every character on a day', () => {
    vi.useFakeTimers();
    vi.setSystemTime(200 * DAY + 5000);
    const a = rich(1000).blueprintOffers();
    const b = rich(2000).blueprintOffers();
    expect(a.map((o) => o.bp.id)).toEqual(b.map((o) => o.bp.id));
    expect(a.every((o) => o.shared)).toBe(true);
  });

  it('run out for the whole world: the world server’s stock is shared by every buyer', () => {
    vi.useFakeTimers();
    vi.setSystemTime(200 * DAY + 5000);
    const stock = new ShopStock();
    const day = shopDay(Date.now());
    const buyers = Array.from({ length: SHOP_COPIES[1] + 1 }, (_, i) => rich(1000 + i));
    // The quarry blueprint (offer 1) has SHOP_COPIES[1] copies.
    for (let i = 0; i < SHOP_COPIES[1]; i++) expect(applyAction(buyers[i], { k: 'buyBlueprint', offer: 1 }, { ...atBram, stock }).ok, `buyer ${i}`).toBe(true);
    expect(stock.left(day, 1)).toBe(0);
    expect(buyers[SHOP_COPIES[1]].blueprintOffers(Date.now(), stock)[1].left).toBe(0);
    expect(applyAction(buyers[SHOP_COPIES[1]], { k: 'buyBlueprint', offer: 1 }, { ...atBram, stock })).toMatchObject({ ok: false, message: expect.stringContaining('sold every copy') });
    // The other one still has copies; tomorrow brings new ones.
    expect(stock.left(day, 0)).toBe(SHOP_COPIES[0]);
    expect(stock.left(day + 1, 1)).toBe(SHOP_COPIES[1]);
    // It survives a save and a restore.
    const again = new ShopStock();
    stock.take(day + 1, 0);
    again.restore(JSON.parse(JSON.stringify(stock.save())));
    expect(again.left(day + 1, 0)).toBe(SHOP_COPIES[0] - 1);
    again.restore({ day: 'x', sold: [] }); // malformed: ignored
    expect(again.left(day + 1, 0)).toBe(SHOP_COPIES[0] - 1);
  });

  it('keeps one more aside for a character from Known, better with the standing', () => {
    vi.useFakeTimers();
    vi.setSystemTime(200 * DAY + 5000);
    const s = rich();
    expect(s.blueprintOffers()).toHaveLength(2);
    s.data.reputation = { bram: REPUTATION_TIERS[1].at };
    const offers = s.blueprintOffers();
    expect(offers).toHaveLength(3);
    expect(offers[2]).toMatchObject({ shared: false, left: null });
    // Only for them: another character at the same standing gets another one.
    const t = rich(9999);
    t.data.reputation = { bram: REPUTATION_TIERS[1].at };
    expect(t.blueprintOffers()[2].bp.id).not.toBe(offers[2].bp.id);
    // It isn't counted against the world's copies, and can be bought once.
    const stock = new ShopStock();
    expect(applyAction(s, { k: 'buyBlueprint', offer: 2 }, { ...atBram, stock }).ok).toBe(true);
    expect(stock.view(shopDay(Date.now()))).toEqual([...SHOP_COPIES]);
    expect(applyAction(s, { k: 'buyBlueprint', offer: 2 }, { ...atBram, stock })).toMatchObject({ ok: false });
    // Better standing: a higher level, and over many days rarer on the whole.
    const rank = (tier: number) => {
      let n = 0;
      for (let d = 0; d < 40; d++) n += RARITY_ORDER.indexOf(favouredBlueprint('c', d, tier)!.rarity);
      return n;
    };
    expect(favouredBlueprint('c', 1, 0)).toBeNull();
    expect(favouredBlueprint('c', 1, 4)!.context.level).toBeGreaterThan(favouredBlueprint('c', 1, 1)!.context.level);
    expect(rank(4)).toBeGreaterThan(rank(1));
  });
});

describe("Bram's materials", () => {
  it('sells crafting materials at a premium, and only market grade', () => {
    const s = rich();
    for (const id of ['iron_ore', 'ironwood', 'ironglass', 'emberleaf'] as const) {
      const e = MERCHANT_STOCK.find((x) => x.materialId === id)!;
      expect(e.price, id).toBeGreaterThanOrEqual(8);
      expect(e.quality, id).toBeLessThan(0.5);
      expect(applyAction(s, { k: 'buy', stock: e.id, qty: 3 }, atBram).ok, id).toBe(true);
      expect(s.data.inventory.lots.find((l) => l.materialId === id)).toMatchObject({ quantity: 3, quality: e.quality });
    }
  });
});
