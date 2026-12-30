import { describe, expect, it } from 'vitest';
import {
  QUEST_BENCH_MARKS,
  QUEST_EDGE_YOU_MAKE,
  addSmithXp,
  addWeaponXp,
  applyQuestEvent,
  craftXp,
  createProgression,
  createQuestState,
  currentStep,
  inTodaysOrder,
  weaponXpForHit,
  type QuestEvent,
  type QuestState,
} from '../src';

describe('progression', () => {
  it('weapon and blacksmith mastery are separate', () => {
    const p = createProgression();
    const w = addWeaponXp(p, 'longsword', 1000).state;
    expect(w.weaponMastery.longsword.level).toBeGreaterThan(1);
    expect(w.professions.blacksmithing.mastery).toBe(p.professions.blacksmithing.mastery);
    const s = addSmithXp(p, 200).state;
    expect(s.professions.blacksmithing.mastery).toBeGreaterThan(10);
    expect(s.weaponMastery.longsword.level).toBe(1);
  });
  it('weapon mastery caps at 30; blacksmithing is open-ended', () => {
    expect(addWeaponXp(createProgression(), 'longsword', 1e9).state.weaponMastery.longsword.level).toBe(30);
    expect(addSmithXp(createProgression(), 1e6).state.professions.blacksmithing.mastery).toBeGreaterThan(100);
  });
  it('training dummies grant no weapon mastery (exploit guard)', () => {
    expect(weaponXpForHit('dummy', 50)).toBe(0);
    expect(weaponXpForHit('melee', 20)).toBeGreaterThan(0);
  });
  it('masterwork XP rewards forging quality', () => {
    expect(craftXp(60, 'masterwork', 1)).toBeGreaterThan(craftXp(60, 'masterwork', 0.2));
    expect(craftXp(60, 'quick', 1)).toBe(60);
  });
});

describe('quest: The Edge You Make', () => {
  const walkthrough: QuestEvent[] = [
    { type: 'talk', npc: 'orla' },
    { type: 'event', event: 'craft_quick' },
    { type: 'kill', enemy: 'scavenger' },
    { type: 'inventory', totals: { iron_ore: 5, ironwood: 2, ironglass: 3 } },
    { type: 'talk', npc: 'orla' },
    { type: 'event', event: 'open_merchant' },
    { type: 'event', event: 'craft_masterwork' },
    { type: 'event', event: 'equip_crafted' },
    { type: 'kill', enemy: 'warden' },
    { type: 'talk', npc: 'orla' },
  ];

  it('completes start to finish', () => {
    let s = createQuestState(QUEST_EDGE_YOU_MAKE);
    let done = false;
    walkthrough.forEach((ev, i) => {
      const u = applyQuestEvent(QUEST_EDGE_YOU_MAKE, s, ev, i);
      expect(u.completedSteps.length).toBe(1);
      s = u.state;
      done = u.questCompleted;
    });
    expect(done).toBe(true);
    expect(s.completed).toBe(true);
    expect(currentStep(QUEST_EDGE_YOU_MAKE, s)).toBeNull();
    expect(s.log).toHaveLength(QUEST_EDGE_YOU_MAKE.steps.length);
  });

  it('ignores out-of-order events', () => {
    let s = createQuestState(QUEST_EDGE_YOU_MAKE);
    s = applyQuestEvent(QUEST_EDGE_YOU_MAKE, s, { type: 'kill', enemy: 'warden' }, 0).state;
    s = applyQuestEvent(QUEST_EDGE_YOU_MAKE, s, { type: 'event', event: 'craft_quick' }, 0).state;
    expect(s.stepIndex).toBe(0);
  });

  it('tracks partial material progress', () => {
    const gather = QUEST_EDGE_YOU_MAKE.steps.findIndex((x) => x.id === 'gather');
    let s = createQuestState(QUEST_EDGE_YOU_MAKE);
    s.stepIndex = gather;
    s = applyQuestEvent(QUEST_EDGE_YOU_MAKE, s, { type: 'inventory', totals: { iron_ore: 2, ironwood: 2, ironglass: 0 } }, 0).state;
    expect(s.stepIndex).toBe(gather);
    expect(s.progress).toEqual({ iron_ore: 2, ironwood: 2, ironglass: 0 });
  });

  it('forges the first weapon before the first fight (30 Dec 2026)', () => {
    expect(QUEST_EDGE_YOU_MAKE.steps.map((x) => x.id)).toEqual(['commission', 'quick_forge', 'first_blood', 'gather', 'return', 'compare', 'masterwork', 'equip', 'foundry', 'report']);
  });
});

describe('a quest saved before its steps moved', () => {
  const def = QUEST_EDGE_YOU_MAKE;
  const before = def.order!.before;
  const saved = (stepIndex: number): QuestState => ({ questId: def.id, stepIndex, progress: {}, completed: stepIndex === before.length, log: [] });

  it('knows the same steps in both orders', () => {
    expect([...before].sort()).toEqual(def.steps.map((x) => x.id).sort());
  });

  it('stays at the step it was on', () => {
    for (const id of before.filter((x) => x !== 'quick_forge')) expect(currentStep(def, inTodaysOrder(def, saved(before.indexOf(id))))?.id, id).toBe(id);
  });

  it('goes on to the masterwork from the forging that now comes earlier', () => {
    expect(currentStep(def, inTodaysOrder(def, saved(before.indexOf('quick_forge'))))?.id).toBe('masterwork');
  });

  it('never asks again for a step already done', () => {
    before.forEach((_, i) => {
      const at = inTodaysOrder(def, saved(i)).stepIndex;
      for (const id of before.slice(0, i)) expect(def.steps.findIndex((x) => x.id === id), `${id} from step ${i}`).toBeLessThan(at);
    });
  });

  it('keeps a finished quest finished, and its progress and log', () => {
    expect(inTodaysOrder(def, saved(before.length))).toMatchObject({ stepIndex: def.steps.length, completed: true });
    const gathering = { ...saved(before.indexOf('gather')), progress: { iron_ore: 3 }, log: [{ stepId: 'commission', at: 5 }] };
    expect(inTodaysOrder(def, gathering)).toMatchObject({ progress: { iron_ore: 3 }, log: [{ stepId: 'commission', at: 5 }] });
  });

  it('is moved once: a new quest, one already moved and a quest that never changed stay as they are', () => {
    const fresh = createQuestState(def);
    expect(inTodaysOrder(def, fresh)).toBe(fresh);
    const once = inTodaysOrder(def, saved(3));
    expect(inTodaysOrder(def, once)).toBe(once);
    const marks = createQuestState(QUEST_BENCH_MARKS);
    expect(marks).not.toHaveProperty('order');
    expect(inTodaysOrder(QUEST_BENCH_MARKS, marks)).toBe(marks);
  });
});
