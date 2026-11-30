/** Stage 3: tools as items — one slot per kind, tier from rarity, broken (kept, repairable). */
import { describe, expect, it } from 'vitest';
import type { ItemInstance } from '@alloy/item-gen';
import {
  TOOL_SLOT,
  createInventory,
  discardItem,
  equipItem,
  equippedTool,
  grantItem,
  isBroken,
  normalizeEquipped,
  slotsFor,
  toolTier,
  validateInventory,
  type InventoryState,
} from '../src';

let tx = 0;
function give(inv: InventoryState, bp: string, rarity?: ItemInstance['result']['rarity']): { inv: InventoryState; id: string } {
  const r = grantItem(inv, `tool-${++tx}`, bp, 1000);
  if (!r.ok || !r.item) throw new Error('grant failed');
  if (rarity) r.inventory.items[r.item.itemId].result.rarity = rarity;
  return { inv: r.inventory, id: r.item.itemId };
}

describe('tool slots', () => {
  it('puts each kind of tool in its own slot', () => {
    let inv = createInventory('p1');
    const pick = give(inv, 'worn_pickaxe');
    const axe = give(pick.inv, 'worn_hatchet');
    const sickle = give(axe.inv, 'worn_sickle');
    inv = sickle.inv;
    expect(slotsFor(inv.items[pick.id])).toEqual([TOOL_SLOT.mining]);
    expect(slotsFor(inv.items[axe.id])).toEqual([TOOL_SLOT.woodcutting]);
    expect(slotsFor(inv.items[sickle.id])).toEqual([TOOL_SLOT.herbalism]);
    for (const id of [pick.id, axe.id, sickle.id]) {
      const r = equipItem(inv, id, 1);
      expect(r.ok).toBe(true);
      if (r.ok) inv = r.inventory;
    }
    expect(inv.equipped.tool).toBe(pick.id);
    expect(inv.equipped.tool_wood).toBe(axe.id);
    expect(inv.equipped.tool_herb).toBe(sickle.id);
    expect(equippedTool(inv, 'woodcutting').item?.itemId).toBe(axe.id);
  });

  it('sends an old client\'s "tool" slot to the tool\'s own slot', () => {
    const { inv, id } = give(createInventory('p1'), 'worn_hatchet');
    const r = equipItem(inv, id, 1, 'tool');
    expect(r.ok && r.slot).toBe('tool_wood');
  });

  it('moves an axe out of an old save\'s single tool slot', () => {
    const { inv, id } = give(createInventory('p1'), 'worn_hatchet');
    const old = inv as InventoryState & { equipped: Record<string, string | null | undefined> };
    old.equipped = { weapon: null, tool: id };
    expect(validateInventory(old).ok).toBe(true);
    normalizeEquipped(old);
    expect(old.equipped.tool).toBeNull();
    expect(old.equipped.tool_wood).toBe(id);
    expect(old.equipped.tool_herb).toBeNull();
  });
});

describe('tool tier', () => {
  it('is the rarity + 1, and at least the blueprint\'s own tier', () => {
    let inv = createInventory('p1');
    const ids: Record<string, string> = {};
    for (const r of ['common', 'uncommon', 'rare', 'epic'] as const) {
      const g = give(inv, 'iron_pickaxe', r);
      inv = g.inv;
      ids[r] = g.id;
    }
    expect(toolTier(inv.items[ids.common], 'mining')).toBe(1);
    expect(toolTier(inv.items[ids.uncommon], 'mining')).toBe(2);
    expect(toolTier(inv.items[ids.rare], 'mining')).toBe(3);
    expect(toolTier(inv.items[ids.epic], 'mining')).toBe(4);
    // Not that kind of tool: tier 0.
    expect(toolTier(inv.items[ids.epic], 'woodcutting')).toBe(0);
    const glass = give(inv, 'ironglass_pickaxe', 'common');
    expect(toolTier(glass.inv.items[glass.id], 'mining')).toBe(2);
  });

  it('keeps starter and lashed tools at tier 1, whatever they roll', () => {
    const lashed = give(createInventory('p1'), 'lashed_pickaxe', 'rare');
    expect(toolTier(lashed.inv.items[lashed.id], 'mining')).toBe(1);
    const sickle = give(lashed.inv, 'worn_sickle', 'uncommon');
    expect(toolTier(sickle.inv.items[sickle.id], 'herbalism')).toBe(1);
  });
});

describe('broken tools', () => {
  it('keeps a broken tool but gives it tier 0', () => {
    let { inv, id } = give(createInventory('p1'), 'worn_pickaxe');
    const r = equipItem(inv, id, 1);
    if (r.ok) inv = r.inventory;
    expect(equippedTool(inv, 'mining').tier).toBe(1);
    inv.wear = { [id]: { broken: true } };
    expect(isBroken(inv, id)).toBe(true);
    expect(equippedTool(inv, 'mining')).toMatchObject({ tier: 0, broken: true });
    expect(validateInventory(inv).ok).toBe(true);
  });

  it('rejects malformed wear', () => {
    const { inv, id } = give(createInventory('p1'), 'worn_pickaxe');
    expect(validateInventory({ ...inv, wear: [] }).ok).toBe(false);
    expect(validateInventory({ ...inv, wear: { [id]: { broken: 'yes' } } }).ok).toBe(false);
    expect(validateInventory({ ...inv, wear: { ['x'.repeat(65)]: { broken: true } } }).ok).toBe(false);
  });

  it('keeps the last working tool of a kind: a broken spare doesn’t count, and a broken one can go', () => {
    const a = give(createInventory('p1'), 'worn_pickaxe');
    const b = give(a.inv, 'iron_pickaxe');
    const inv = b.inv;
    inv.wear = { [a.id]: { broken: true } };
    // The iron pickaxe is the only one that works: it stays.
    expect(discardItem(inv, b.id)).toMatchObject({ ok: false, error: 'last_tool' });
    // The broken one may be thrown away.
    expect(discardItem(inv, a.id).ok).toBe(true);
    // But not the only pickaxe, even broken: it can be repaired.
    const only = give(createInventory('p1'), 'worn_pickaxe');
    only.inv.wear = { [only.id]: { broken: true } };
    expect(discardItem(only.inv, only.id)).toMatchObject({ ok: false, error: 'last_tool' });
  });

  it('drops the wear entry with the item, and on load for items no longer owned', () => {
    const a = give(createInventory('p1'), 'worn_pickaxe');
    const b = give(a.inv, 'iron_pickaxe');
    const inv = b.inv;
    inv.wear = { [a.id]: { broken: true }, 'itm-gone': { broken: true } };
    const d = discardItem(inv, a.id);
    expect(d.ok).toBe(true);
    if (d.ok) expect(d.inventory.wear?.[a.id]).toBeUndefined();
    normalizeEquipped(inv);
    expect(inv.wear['itm-gone']).toBeUndefined();
  });
});
