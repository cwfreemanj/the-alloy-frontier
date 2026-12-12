/** Equipping the first weapon they forged teaches a new player its first skill, in time for the Foundry Warden (12 Dec 2026). */
import { describe, expect, it } from 'vitest';
import { createInventory, grantItem } from '@alloy/crafting';
import { QUEST_EDGE_YOU_MAKE } from '@alloy/game-rules';
import { Session, newSessionData, type SessionEvent } from '../src';

const EQUIP = QUEST_EDGE_YOU_MAKE.steps.findIndex((x) => x.id === 'equip');

/** A character at the step that asks for a weapon of their own making, with one of this pattern made. */
function atTheAnvil(blueprint: string, step = EQUIP) {
  const s = new Session(newSessionData(1));
  s.data.quest = { ...s.data.quest, stepIndex: step, progress: {} };
  const r = grantItem(createInventory('t'), `made-${blueprint}`, blueprint, 1);
  if (!r.ok || !r.item) throw new Error(`no ${blueprint}`);
  const made = { ...r.item, source: 'quick_forge' as const };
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

  it('is once a character: before or after that step, equipping a weapon teaches nothing', () => {
    for (const step of [EQUIP - 2, EQUIP + 1]) {
      const { s, made } = atTheAnvil('ironwood_bow', step);
      s.equip(made.itemId);
      expect(s.masteryOf('bow')).toBe(1);
    }
  });
});
