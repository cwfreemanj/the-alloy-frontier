/**
 * The rest of a suit (docs/armour-lab.md): shoulders, hands and feet can be forged, equipped in their slot, show the
 * right workshop look, and train their item branch.
 */
import { describe, expect, it } from 'vitest';
import { getBlueprint } from '@alloy/item-gen';
import { createInventory, equipItem, grantItem } from '@alloy/crafting';
import { branchOf } from '../src/branches';

const PIECES = [
  { id: 'iron_pauldrons', slot: 'shoulders', look: 'pauldrons', branch: 'pauldrons' },
  { id: 'ironglass_pauldrons', slot: 'shoulders', look: 'pauldrons', branch: 'pauldrons' },
  { id: 'iron_gauntlets', slot: 'hands', look: 'gloves', branch: 'gauntlets' },
  { id: 'ironglass_gauntlets', slot: 'hands', look: 'gloves', branch: 'gauntlets' },
  { id: 'iron_sabatons', slot: 'feet', look: 'boots', branch: 'sabatons' },
  { id: 'ironglass_sabatons', slot: 'feet', look: 'boots', branch: 'sabatons' },
] as const;

describe('shoulders, hands and feet armour', () => {
  for (const p of PIECES) {
    it(`${p.id}: forgeable, worn on ${p.slot}, looks like ${p.look}, trains ${p.branch}`, () => {
      const bp = getBlueprint(p.id)!;
      expect(bp).toBeTruthy();
      expect(bp.craftable).toBe(true);
      expect(bp.equip?.slot).toBe(p.slot);
      expect(bp.look?.type).toBe(p.look);
      expect(bp.baseDefense).toBeGreaterThan(0);
      expect(branchOf(bp)).toBe(p.branch);
      const r = grantItem(createInventory('t'), `tx-${p.id}`, p.id, 1000);
      expect(r.ok && r.item?.result.defense).toBeGreaterThan(0);
      if (!r.ok || !r.item) return;
      const e = equipItem(r.inventory, r.item.itemId, 1);
      expect(e).toMatchObject({ ok: true, slot: p.slot });
    });
  }
});
