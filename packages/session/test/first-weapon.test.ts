/** A new smith forges their first weapon before they go out (30 Dec 2026): Orla's makings, the anvil, and what it teaches. */
import { describe, expect, it } from 'vitest';
import { grantItem } from '@alloy/crafting';
import { SKILL_LEVELS, isWeaponFamily } from '@alloy/game-rules';
import { CRAFTABLE_BLUEPRINTS, type WeaponFamily } from '@alloy/item-gen';
import { FORGE_ANVIL, NPCS } from '@alloy/world';
import { FIRST_MAKINGS, Session, applyAction, newSessionData, type SessionEvent } from '../src';

const at = (p: { x: number; z: number }) => ({ pos: { x: p.x, z: p.z } });
const orla = (s: Session) => applyAction(s, { k: 'talk', npc: 'orla' }, at(NPCS.orla.pos));
let tx = 0;
const forge = (s: Session, blueprintId: string, bufferQuantity = 4) => applyAction(s, { k: 'forge', req: { txId: `tx-first-${++tx}`, blueprintId, mode: 'quick', bufferQuantity } }, at(FORGE_ANVIL));
/** A new character who has just taken the commission. */
function apprentice() {
  const s = new Session(newSessionData(1000));
  const events: SessionEvent[] = [];
  s.on((e) => events.push(e));
  orla(s);
  return { s, events };
}
/** The makings gone, on something that isn't a weapon. */
const spend = (s: Session) => (s.data.inventory = { ...s.data.inventory, lots: s.data.inventory.lots.filter((x) => x.materialId === 'binding_flux') });

/** The plain patterns: a weapon a beginner's skill can make of iron, ironwood and one piece of ironglass. */
const PLAIN = CRAFTABLE_BLUEPRINTS.filter((b) => isWeaponFamily(b.family) && /^(iron|ironwood)_/.test(b.id));

describe('the first weapon', () => {
  it('Orla gives the makings, once, and no sword', () => {
    const { s, events } = apprentice();
    expect(s.step()?.id).toBe('quick_forge');
    expect(s.equipped()).toBeNull();
    for (const [id, n] of FIRST_MAKINGS) expect(s.totals()[id], id).toBe(n);
    expect(events).toContainEqual({ type: 'toast', text: 'Received 6 Iron Ore, 4 Ironwood, 1 Ironglass Shard', tone: 'good' });
    orla(s);
    for (const [id, n] of FIRST_MAKINGS) expect(s.totals()[id], id).toBe(n);
    expect(s.equipped()).toBeNull();
  });

  it('there is a plain pattern for every kind of weapon', () => {
    const kinds = new Set(CRAFTABLE_BLUEPRINTS.flatMap((b) => (isWeaponFamily(b.family) ? [b.family] : [])));
    expect(new Set(PLAIN.map((b) => b.family))).toEqual(kinds);
  });

  it.each(PLAIN.map((b) => [b.name, b.id, b.family as WeaponFamily] as const))('the makings are enough for the %s: it goes into the hand and teaches its first skill', (_name, id, family) => {
    const { s, events } = apprentice();
    const r = forge(s, id);
    expect(r).toMatchObject({ ok: true });
    expect(s.equipped()?.blueprintId).toBe(id);
    expect(s.step()?.id).toBe('first_blood');
    expect(s.masteryOf(family)).toBe(SKILL_LEVELS[0]);
    expect(s.usableSkills()).toHaveLength(1);
    expect(s.skillBar[0]).toBe(s.usableSkills()[0]);
    expect(events.filter((e) => e.type === 'skill_learned')).toHaveLength(1);
  });

  it('what is left over counts for the gathering, and is never enough to finish it', () => {
    const { s } = apprentice();
    forge(s, 'iron_dagger');
    s.recordKill('scavenger');
    expect(s.step()?.id).toBe('gather');
    expect(s.data.quest.progress).toEqual({ iron_ore: 5, ironwood: 2, ironglass: 1 });
  });

  it('a helmet is not a weapon: the step waits', () => {
    const { s } = apprentice();
    for (const m of ['iron_ore', 'ironwood'] as const) s.gather('test', m, 20, 0.6, {});
    expect(forge(s, 'iron_helmet')).toMatchObject({ ok: true });
    expect(s.step()?.id).toBe('quick_forge');
    expect(s.data.inventory.equipped.head).toBeFalsy();
  });

  it('a weapon already in hand stays there: the new one is put on by choice, and teaches then', () => {
    const { s } = apprentice();
    const bought = grantItem(s.data.inventory, 'bought', 'worn_longsword', 1);
    if (!bought.ok || !bought.item) throw new Error('grant failed');
    s.data.inventory = bought.inventory;
    s.equip(bought.item.itemId);
    expect(s.usableSkills()).toEqual([]);
    const r = forge(s, 'ironwood_bow');
    expect(s.equipped()?.itemId).toBe(bought.item.itemId);
    expect(s.masteryOf('bow')).toBe(1);
    if (!r.ok) throw new Error('forge failed');
    s.equip(r.item!.itemId);
    expect(s.usableSkills()).toEqual(['rain_of_arrows']);
  });
});

describe('the makings spent on something else', () => {
  it('Orla lends the training sword, into the hand, once', () => {
    const { s } = apprentice();
    expect(s.canBorrowSword()).toBe(false);
    spend(s);
    expect(s.canMakeWeapon()).toBe(false);
    expect(s.canBorrowSword()).toBe(true);
    orla(s);
    expect(s.equipped()?.blueprintId).toBe('worn_longsword');
    expect(s.step()?.id).toBe('quick_forge');
    expect(s.usableSkills()).toEqual([]);
    // Thrown away: she doesn't hand out another, nor more makings.
    s.unequip('weapon');
    s.discard(Object.values(s.data.inventory.items).find((i) => i.blueprintId === 'worn_longsword')!.itemId);
    const before = s.totals();
    orla(s);
    expect(s.canBorrowSword()).toBe(false);
    expect(s.equipped()).toBeNull();
    expect(s.totals()).toEqual(before);
  });

  it('not with the makings of a weapon still in the bag, or a weapon', () => {
    const { s } = apprentice();
    spend(s);
    s.gather('test', 'iron_ore', 1, 0.5, {});
    s.gather('test', 'ironwood', 1, 0.5, {});
    expect(s.canMakeWeapon()).toBe(true); // a dagger
    expect(s.canBorrowSword()).toBe(false);
    spend(s);
    const r = grantItem(s.data.inventory, 'bought', 'worn_longsword', 1);
    if (!r.ok) throw new Error('grant failed');
    s.data.inventory = r.inventory;
    expect(s.canBorrowSword()).toBe(false);
  });

  it('only while the first weapon is still to be made', () => {
    const { s } = apprentice();
    const r = forge(s, 'iron_longsword');
    if (!r.ok) throw new Error('forge failed');
    s.unequip('weapon');
    s.discard(r.item!.itemId);
    spend(s);
    expect(s.canBorrowSword()).toBe(false);
  });
});
