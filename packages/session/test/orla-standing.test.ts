/** Orla's standing (docs/reputation.md): paying her for repairs and re-picks raises it, and it takes a share off both. */
import { describe, expect, it } from 'vitest';
import { equipItem, grantItem, type InventoryState } from '@alloy/crafting';
import { respecFee } from '@alloy/game-rules';
import { FORGE_ANVIL, NPCS } from '@alloy/world';
import { deserialize, serialize } from '@alloy/save';
import { ORLA_DISCOUNT, Session, applyAction, discounted, durabilityOf, newSessionData, orlaDiscount, repairQuote, reputationFor, wearItem } from '../src';

const at = (p: { x: number; z: number }) => ({ pos: { x: p.x, z: p.z } });

/** A session wearing an iron chestplate, made legendary (a common one costs a coin to mend) and broken (a full repair). */
function brokenChest(rep?: number) {
  const s = new Session(newSessionData(1000));
  s.talk('orla');
  const r = grantItem(s.data.inventory, 'grant-chest', 'iron_chestplate', 1000);
  if (!r.ok || !r.item) throw new Error('grant failed');
  const e = equipItem(r.inventory, r.item.itemId, 1);
  if (!e.ok) throw new Error('equip failed');
  s.data.inventory = e.inventory;
  const chest = r.item.itemId;
  const inv: InventoryState = s.data.inventory;
  inv.items[chest].result.rarity = 'legendary';
  while (wearItem(inv, chest, 50) === 'worn');
  inv.coins = 10_000;
  if (rep !== undefined) s.data.reputation = { orla: rep };
  return { s, chest };
}

describe("Orla's standing", () => {
  it('takes more off at each standing, never below a coin', () => {
    expect(ORLA_DISCOUNT).toEqual([0, 0.05, 0.1, 0.15, 0.2]);
    expect(orlaDiscount(0)).toBe(0);
    expect(orlaDiscount(4)).toBe(0.2);
    expect(orlaDiscount(99)).toBe(0.2);
    expect(discounted(100, 0.15)).toBe(85);
    expect(discounted(1, 0.2)).toBe(1);
  });

  it('repairs cost less with a better standing, and paying for one raises it', () => {
    const stranger = brokenChest();
    const trusted = brokenChest(400);
    const full = repairQuote(stranger.s.data.inventory, stranger.s.data.inventory.items[stranger.chest])!.coins;
    expect(stranger.s.repairQuote(stranger.s.data.inventory.items[stranger.chest])!.coins).toBe(full);
    const q = trusted.s.repairQuote(trusted.s.data.inventory.items[trusted.chest])!;
    expect(Math.abs(q.coins - full * 0.85)).toBeLessThanOrEqual(1); // 15% off before rounding
    expect(q.coins).toBeLessThan(full);

    // The anvil charges the discounted price, and the points come from what was paid.
    expect(applyAction(trusted.s, { k: 'repair', item: trusted.chest }, at(FORGE_ANVIL))).toMatchObject({ ok: true });
    expect(trusted.s.data.inventory.coins).toBe(10_000 - q.coins);
    expect(trusted.s.standing('orla').points).toBe(400 + reputationFor(q.coins));
    expect(durabilityOf(trusted.s.data.inventory, trusted.s.data.inventory.items[trusted.chest]).broken).toBe(false);

    // A stranger pays full price and gains the same way (with Orla only).
    expect(applyAction(stranger.s, { k: 'repair', item: stranger.chest }, at(FORGE_ANVIL))).toMatchObject({ ok: true });
    expect(stranger.s.standing('orla').points).toBe(reputationFor(full));
    expect(stranger.s.standing('bram').points).toBe(0);
  });

  it('re-picking perks costs less with a better standing, and raises it; saves keep it', () => {
    const s = new Session(newSessionData(1000));
    s.data.inventory.coins = 10_000;
    s.data.reputation = { orla: 150 }; // Valued: 10% off
    s.data.progression.perks = { 'smithing:10': 'weaponsmith' };
    const fee = discounted(respecFee(s.data.progression, 'smithing'), 0.1);
    expect(s.respecFee('smithing')).toBe(fee);
    const coins = s.data.inventory.coins;
    expect(applyAction(s, { k: 'perkRespec', branch: 'smithing' }, at(NPCS.orla.pos))).toMatchObject({ ok: true });
    expect(s.data.inventory.coins).toBe(coins - fee);
    expect(s.standing('orla').points).toBe(150 + reputationFor(fee));
    const back = deserialize(serialize(s.data, 1));
    expect(back).toMatchObject({ ok: true, data: { reputation: { orla: 150 + reputationFor(fee) } } });
  });

  it('says so when the standing rises', () => {
    const { s, chest } = brokenChest(49);
    const r = applyAction(s, { k: 'repair', item: chest }, at(FORGE_ANVIL));
    expect(r.ok).toBe(true);
    expect(s.standing('orla').name).toBe('Known');
    expect(JSON.stringify(r.events)).toContain('Orla now counts you as Known: 5% off');
  });
});
