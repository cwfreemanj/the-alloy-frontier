/** Equipping the first weapon they forged teaches a new player its first skill (12 Dec 2026), and the masterwork its own. */
import { describe, expect, it } from 'vitest';
import { createInventory, grantItem } from '@alloy/crafting';
import { QUEST_EDGE_YOU_MAKE } from '@alloy/game-rules';
import { Session, newSessionData, type SessionEvent } from '../src';

const at = (id: string) => QUEST_EDGE_YOU_MAKE.steps.findIndex((x) => x.id === id);

/** A character at this step, with a weapon of this pattern made. */
function atTheAnvil(blueprint: string, step = at('equip'), source: 'quick_forge' | 'masterwork_forge' = 'masterwork_forge') {
  const s = new Session(newSessionData(1));
  s.data.quest = { ...s.data.quest, stepIndex: step, progress: {} };
  const r = grantItem(createInventory('t'), `made-${blueprint}`, blueprint, 1);
  if (!r.ok || !r.item) throw new Error(`no ${blueprint}`);
  const made = { ...r.item, source };
  s.data.inventory = { ...s.data.inventory, items: { ...s.data.inventory.items, [made.itemId]: made }, itemOrder: [...s.data.inventory.itemOrder, made.itemId] };
  const events: SessionEvent[] = [];
  s.on((e) => events.push(e));
  return { s, made, events };
}

describe('the first skill, with the first weapon of their own', () => {
  it.each([
    ['ironwood_bow', 'bow', 'rain_of_arrows'],
    ['ironwood_staff', 'staff', 'fireball'],
    ['iron_longsword', 'longsword', 'lunging_thrust'],
  ] as const)('an %s teaches its first skill, on key 1, as the Warden comes next', (blueprint, family, skill) => {
    const { s, made, events } = atTheAnvil(blueprint);
    expect(s.usableSkills()).toEqual([]);
    expect(s.equip(made.itemId)).toBe(true);
    expect(s.step()?.id).toBe('foundry');
    expect(s.masteryOf(family)).toBe(3);
    expect(s.usableSkills()).toEqual([skill]);
    expect(s.skillBar[0]).toBe(skill);
    expect(events).toContainEqual({ type: 'skill_learned', skill });
  });

  it('counts the practice already done, and gives nothing to one past the lesson', () => {
    const { s, made } = atTheAnvil('iron_longsword');
    s.data.progression.weaponMastery.longsword = { level: 2, xp: 60 };
    s.equip(made.itemId);
    expect(s.data.progression.weaponMastery.longsword).toEqual({ level: 3, xp: 0 });

    const past = atTheAnvil('iron_longsword');
    past.s.data.progression.weaponMastery.longsword = { level: 5, xp: 12 };
    past.s.equip(past.made.itemId);
    expect(past.s.data.progression.weaponMastery.longsword).toEqual({ level: 5, xp: 12 });
  });

  it('comes with the first weapon, not with every one after it', () => {
    const { s, made } = atTheAnvil('ironwood_bow', at('first_blood'), 'quick_forge');
    s.equip(made.itemId);
    expect(s.usableSkills()).toEqual(['rain_of_arrows']);
    const another = atTheAnvil('ironwood_staff', at('first_blood'), 'quick_forge');
    another.s.data.progression.weaponMastery.bow = { level: 3, xp: 0 };
    another.s.equip(another.made.itemId);
    expect(another.s.masteryOf('staff')).toBe(1);
  });

  it('teaches nothing before the first is forged, once the first quest is past it, or for one from a shop', () => {
    for (const step of [at('quick_forge'), at('foundry')]) {
      const { s, made } = atTheAnvil('ironwood_bow', step, 'quick_forge');
      s.equip(made.itemId);
      expect(s.masteryOf('bow')).toBe(1);
    }
    const { s, made } = atTheAnvil('ironwood_bow', at('gather'));
    s.data.inventory.items[made.itemId] = { ...made, source: 'merchant' };
    s.equip(made.itemId);
    expect(s.masteryOf('bow')).toBe(1);
  });

  it('a masterwork of another kind teaches its own, for the Warden; one of the same kind has nothing to add', () => {
    const other = atTheAnvil('ironwood_staff');
    other.s.data.progression.weaponMastery.longsword = { level: 3, xp: 0 };
    other.s.equip(other.made.itemId);
    expect(other.s.usableSkills()).toEqual(['fireball']);
    const same = atTheAnvil('iron_longsword');
    same.s.data.progression.weaponMastery.longsword = { level: 3, xp: 40 };
    same.s.equip(same.made.itemId);
    expect(same.s.data.progression.weaponMastery.longsword).toEqual({ level: 3, xp: 40 });
    expect(same.s.step()?.id).toBe('foundry');
  });
});

describe('the step that asks for the masterwork in hand', () => {
  /** The first weapon in hand at the masterwork step; a masterwork of this pattern is made there. */
  function atTheMasterwork() {
    const { s, made } = atTheAnvil('iron_longsword', at('masterwork'), 'quick_forge');
    s.equip(made.itemId);
    const r = grantItem(s.data.inventory, 'the-masterwork', 'ironwood_bow', 1);
    if (!r.ok || !r.item) throw new Error('grant failed');
    const master = { ...r.item, source: 'masterwork_forge' as const };
    s.data.inventory = { ...r.inventory, items: { ...r.inventory.items, [master.itemId]: master } };
    return { s, made, master };
  }

  it('waits for the masterwork: the first weapon, already in hand, does not answer it', () => {
    const { s, made, master } = atTheMasterwork();
    s.quest({ type: 'event', event: 'craft_masterwork' });
    expect(s.step()?.id).toBe('equip');
    expect(new Session(s.data).step()?.id).toBe('equip'); // nor when they come back
    s.unequip('weapon');
    s.equip(made.itemId);
    expect(s.step()?.id).toBe('equip'); // nor when it's put back on
    s.equip(master.itemId);
    expect(s.step()?.id).toBe('foundry');
  });

  it('is done at once with the masterwork in hand, or with the masterwork gone and another of their own in hand', () => {
    const held = atTheMasterwork();
    held.s.equip(held.master.itemId);
    held.s.quest({ type: 'event', event: 'craft_masterwork' });
    expect(held.s.step()?.id).toBe('foundry');
    const sold = atTheMasterwork();
    sold.s.quest({ type: 'event', event: 'craft_masterwork' });
    sold.s.discard(sold.master.itemId);
    expect(new Session(sold.s.data).step()?.id).toBe('foundry');
  });
});
