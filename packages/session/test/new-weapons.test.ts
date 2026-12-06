/** The other weapon families (playtest 3 Dec): blueprints, branches, crafting and two hands. */
import { describe, expect, it } from 'vitest';
import { BLUEPRINTS } from '@alloy/item-gen';
import { WEAPON_FAMILIES } from '@alloy/game-rules';
import { equipItem, grantItem } from '@alloy/crafting';
import { Session, branchOf, newSessionData } from '../src';

const FAMILY_BRANCH = { shortsword: 'short_sword', greatsword: 'greatsword', dagger: 'dagger', axe: 'axe', staff: 'staff', bow: 'bow' } as const;

describe('new weapon families', () => {
  it('has an iron (or timber) and an ironglass blueprint of every family, each with a forge look and its own branch', () => {
    for (const [family, branch] of Object.entries(FAMILY_BRANCH)) {
      const bps = Object.values(BLUEPRINTS).filter((b) => b.family === family);
      expect(bps.length, family).toBeGreaterThanOrEqual(2);
      for (const bp of bps) {
        expect(bp.craftable, bp.id).toBe(true);
        expect(bp.look, bp.id).toBeTruthy();
        expect(branchOf(bp), bp.id).toBe(branch);
        expect((bp.equip?.hands ?? 1) === WEAPON_FAMILIES[family as keyof typeof WEAPON_FAMILIES].hands, `${bp.id} hands`).toBe(true);
      }
    }
  });

  it('can be forged with materials from the start, and trains its own branch', () => {
    const s = new Session(newSessionData(1));
    s.data.progression.professions.blacksmithing.mastery = 10;
    for (const m of ['iron_ore', 'ironwood', 'ironglass', 'binding_flux'] as const) s.gather('t', m, 40, 0.6, {});
    for (const id of ['iron_shortsword', 'iron_greatsword', 'iron_dagger', 'iron_axe', 'ironwood_staff', 'ironwood_bow']) {
      const r = s.forge({ txId: `t-${id}`, blueprintId: id, mode: 'quick', bufferQuantity: BLUEPRINTS[id].buffer.min });
      expect(r.ok, id).toBe(true);
      expect(s.data.progression.itemBranches?.[branchOf(BLUEPRINTS[id])!]?.xp ?? 0, id).toBeGreaterThan(0);
    }
  });

  it('takes the off-hand when a two-handed one is equipped', () => {
    let inv = new Session(newSessionData(1)).data.inventory;
    const shield = grantItem(inv, 'g1', 'iron_shield', 1);
    if (!shield.ok || !shield.item) throw new Error('grant');
    inv = shield.inventory;
    const bow = grantItem(inv, 'g2', 'ironwood_bow', 1);
    if (!bow.ok || !bow.item) throw new Error('grant');
    inv = bow.inventory;
    const a = equipItem(inv, shield.item.itemId, 1, 'offhand');
    if (!a.ok) throw new Error(a.message);
    const b = equipItem(a.inventory, bow.item.itemId, 2, 'weapon');
    if (!b.ok) throw new Error(b.message);
    expect(b.inventory.equipped.weapon).toBe(bow.item.itemId);
    expect(b.inventory.equipped.offhand).toBeNull();
  });
});
