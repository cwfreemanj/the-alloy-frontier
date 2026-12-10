/** The second quest, "Bench Marks" (docs/bench-marks.md), as the authority runs it. */
import { describe, expect, it } from 'vitest';
import { BENCH_MARKS, benchMark } from '@alloy/frontier';
import { MARK_STAGES, QUEST_BENCH_MARKS, QUEST_EDGE_YOU_MAKE, QUEST_LINE, applyQuestEvent, createQuestState } from '@alloy/game-rules';
import { deserialize, serialize } from '@alloy/save';
import { NPCS } from '@alloy/world';
import { Session, applyAction, newSessionData } from '../src';

/** A character who has finished the first quest. */
function smith(): Session {
  const s = new Session(newSessionData(1000));
  s.data.quest = { questId: 'the_edge_you_make', stepIndex: QUEST_EDGE_YOU_MAKE.steps.length, progress: {}, completed: true, log: [] };
  return s;
}
const orla = (s: Session) => applyAction(s, { k: 'talk', npc: 'orla' }, { pos: NPCS.orla.pos });
const read = (s: Session, id: string) => applyAction(s, { k: 'mark', id }, { pos: benchMark(id)!.pos });
const at = (s: Session) => s.step()?.id ?? 'done';

describe('the line of quests', () => {
  it('opens the second when the first is done, and keeps the first as it was', () => {
    const s = new Session(newSessionData(1000));
    expect(s.activeQuest()!.def).toBe(QUEST_EDGE_YOU_MAKE);
    expect(orla(s).ok).toBe(true);
    expect(s.data.quests).toBeUndefined();
    s.data.quest = { ...s.data.quest, stepIndex: 9 };
    expect(at(s)).toBe('report');
    // One talk ends the first; it doesn't also start the second.
    orla(s);
    expect(s.data.quest.completed).toBe(true);
    expect(at(s)).toBe('survey');
    expect(s.passed('commission')).toBe(true);
    orla(s);
    expect(at(s)).toBe('near_marks');
    expect(s.data.quest).toMatchObject({ questId: 'the_edge_you_make', completed: true });
  });

  it('saves and loads, refuses nonsense, and loads saves from before', () => {
    const s = smith();
    orla(s);
    read(s, 'cinder_steps');
    const back = deserialize(serialize(s.data, 1));
    expect(back.ok && back.data.quests!.bench_marks.stepIndex).toBe(1);
    expect(back.ok && back.data.marks).toEqual(['cinder_steps']);
    expect(deserialize(serialize(smith().data, 1)).ok).toBe(true);
    const bad = (change: (d: Session['data']) => void) => {
      const d = JSON.parse(JSON.stringify(s.data)) as Session['data'];
      change(d);
      expect(deserialize(serialize(d, 1))).toMatchObject({ ok: false, reason: 'Quest state invalid' });
    };
    bad((d) => (d.quests!.bench_marks.stepIndex = 99));
    bad((d) => (d.quests = { the_edge_you_make: d.quest }));
    bad((d) => (d.quests = { nonsense: d.quests!.bench_marks }));
    bad((d) => (d.quests!.bench_marks.questId = 'the_edge_you_make'));
    bad((d) => (d.quest = { ...d.quests!.bench_marks }));
    bad((d) => (d.marks = 'cinder_steps' as never));
  });
});

describe('reading the stones', () => {
  it('needs standing at one, gives XP once, and counts in any order', () => {
    const s = smith();
    orla(s);
    const [a, b, c] = MARK_STAGES.near;
    expect(applyAction(s, { k: 'mark', id: a }, { pos: benchMark(b)!.pos })).toMatchObject({ ok: false, error: 'out_of_range' });
    expect(applyAction(s, { k: 'mark', id: 'nowhere' }, { pos: { x: 0, z: 0 } })).toMatchObject({ ok: false, error: 'unknown_mark' });
    const xp = () => JSON.stringify(s.data.progression.adventurer);
    expect(read(s, c).ok).toBe(true);
    const once = xp();
    expect(read(s, c).ok).toBe(true);
    expect(xp()).toBe(once);
    expect(s.activeQuest()!.state.progress).toEqual({ [a]: 0, [b]: 0, [c]: 1 });
    read(s, a);
    expect(at(s)).toBe('near_marks');
    read(s, b);
    expect(at(s)).toBe('near_report');
  });

  it('counts ones read before they were asked for', () => {
    const s = smith();
    for (const id of MARK_STAGES.near) expect(read(s, id).ok).toBe(true);
    expect(at(s)).toBe('survey');
    orla(s);
    expect(at(s)).toBe('near_report');
  });

  it('won’t read one a boss is on until it has been beaten', () => {
    const s = smith();
    const m = benchMark('caldera_rim')!;
    expect(read(s, m.id)).toMatchObject({ ok: false, error: 'guarded', message: 'The Magma Warden has settled on this one. Beat it first.' });
    s.recordKill(m.guard!);
    expect(read(s, m.id).ok).toBe(true);
  });
});

describe('the whole quest', () => {
  it('goes from Orla’s first word to her last, with something to make between, and pays', () => {
    const s = smith();
    s.data.progression.professions.alchemy = { level: 1, xp: 0 };
    s.data.progression.professions.blacksmithing.mastery = 30;
    orla(s);
    for (const id of MARK_STAGES.near) read(s, id);
    const coins = s.inventory.coins;
    expect(at(s)).toBe('near_report');
    orla(s);
    expect(s.inventory.coins).toBe(coins + 60);
    // What she hands over is enough for both things she asks for.
    expect(at(s)).toBe('bench');
    const make = (blueprintId: string, slots?: Record<string, string>) => s.forge({ txId: s.nextTxId('t'), blueprintId, mode: 'quick', bufferQuantity: 2, ...(slots ? { slots } : {}) } as never);
    s.gather('t', 'iron_ore', 8, 0.5, {});
    expect(make('iron_band').ok).toBe(true);
    expect(at(s)).toBe('bench'); // as written doesn't count
    expect(make('emberleaf_cloak', { core: 'flax_fibre' }).ok).toBe(true);
    expect(at(s)).toBe('brew');
    // A plain Healing Salve has a herb in it: Emberleaf.
    expect(applyAction(s, { k: 'brew', recipe: 'healing_salve', qty: 1 }, { pos: null }).ok).toBe(true);
    expect(at(s)).toBe('middle_marks');
    for (const id of MARK_STAGES.middle) read(s, id);
    const scrolls = () => Object.keys(s.inventory.scrolls ?? {}).length;
    const had = scrolls();
    orla(s);
    expect(scrolls()).toBe(had + 1);
    expect(at(s)).toBe('core');
    s.gather('t', 'binding_flux', 10, 0.5, {});
    s.gather('t', 'ironwood', 4, 0.5, {});
    s.gather('t', 'starsteel', 4, 0.5, {});
    expect(make('iron_longsword').ok).toBe(true);
    expect(at(s)).toBe('core');
    expect(make('iron_longsword', { core: 'starsteel' }).ok).toBe(true);
    expect(at(s)).toBe('far_marks');
    for (const id of MARK_STAGES.far) {
      s.recordKill(benchMark(id)!.guard!);
      expect(read(s, id).ok, id).toBe(true);
    }
    expect(at(s)).toBe('level');
    const before = s.inventory.coins;
    const r = orla(s);
    expect(r.events.some((e) => e.type === 'quest_complete')).toBe(true);
    expect(s.inventory.coins).toBe(before + 400);
    expect(scrolls()).toBe(had + 2);
    expect(at(s)).toBe('done');
    expect(s.data.marks).toHaveLength(BENCH_MARKS.length);
    // Talking to her again pays nothing more.
    const after = JSON.stringify(s.inventory);
    orla(s);
    expect(JSON.stringify(s.inventory)).toBe(after);
    expect(deserialize(serialize(s.data, 1)).ok).toBe(true);
  });

  it('only moves on for the step it’s at', () => {
    const q = createQuestState(QUEST_BENCH_MARKS);
    expect(applyQuestEvent(QUEST_BENCH_MARKS, q, { type: 'marks', read: BENCH_MARKS.map((m) => m.id) }, 0).state.stepIndex).toBe(0);
    expect(applyQuestEvent(QUEST_BENCH_MARKS, q, { type: 'event', event: 'brew_herbs' }, 0).state.stepIndex).toBe(0);
    expect(QUEST_LINE.map((d) => d.id)).toEqual(['the_edge_you_make', 'bench_marks']);
    const ids = QUEST_LINE.flatMap((d) => d.steps.map((x) => x.id));
    expect(new Set(ids).size).toBe(ids.length); // the screens and Orla's words go by these
  });
});

/** A smith saved at a step of "Bench Marks", with `alchemy` if they have brewed. */
function savedAt(step: string, alchemy?: { level: number; xp: number }): Session['data'] {
  const d = JSON.parse(JSON.stringify(smith().data)) as Session['data'];
  d.quests = { bench_marks: { questId: 'bench_marks', stepIndex: QUEST_BENCH_MARKS.steps.findIndex((x) => x.id === step), progress: {}, completed: false, log: [] } };
  if (alchemy) d.progression.professions.alchemy = alchemy;
  return d;
}
/** Loaded as the server (or a guest's browser) loads a character: from its save. */
function load(d: Session['data']): Session {
  const back = deserialize(serialize(d, 1));
  if (!back.ok) throw new Error(back.reason);
  return new Session(back.data);
}
const brewSalve = (s: Session, more: { herbs?: string[]; evidence?: { grind: string; moves: string[] } } = {}) => applyAction(s, { k: 'brew', recipe: 'healing_salve', qty: 1, ...more }, { pos: null });

describe('“Something for the Road”: brew a potion with a herb in it', () => {
  it('is done by a plain potion from the bag, for Emberleaf is a herb (until 10 Dec 2026, 60 of them weren’t)', () => {
    for (const recipe of ['healing_salve', 'stamina_tonic']) {
      const s = load(savedAt('brew'));
      s.gather('t', 'emberleaf', 3, 0.6, {});
      const xp = JSON.stringify(s.data.progression.adventurer);
      const r = applyAction(s, { k: 'brew', recipe, qty: 1 }, { pos: null });
      expect(r.ok, recipe).toBe(true);
      expect(r.events).toContainEqual(expect.objectContaining({ type: 'quest_step', title: 'Something for the Road', next: 'Middle Ground' }));
      expect(at(s), recipe).toBe('middle_marks');
      expect(JSON.stringify(s.data.progression.adventurer)).not.toBe(xp); // its 60 XP
    }
  });

  it('is done by a careful brew of Emberleaf alone, and by a potion with a herb added', () => {
    const careful = load(savedAt('brew'));
    careful.gather('t', 'emberleaf', 2, 0.6, {});
    expect(brewSalve(careful, { evidence: { grind: 'coarse', moves: ['emberleaf'] } }).ok).toBe(true);
    expect(at(careful)).toBe('middle_marks');
    const added = load(savedAt('brew'));
    for (const id of ['emberleaf', 'mossbell'] as const) added.gather('t', id, 2, 0.6, {});
    expect(brewSalve(added, { herbs: ['mossbell'] }).ok).toBe(true);
    expect(at(added)).toBe('middle_marks');
  });

  it('isn’t done by a brew that fails', () => {
    const s = load(savedAt('brew'));
    expect(brewSalve(s)).toMatchObject({ ok: false, error: 'missing_materials' });
    expect(at(s)).toBe('brew');
  });

  it('counts potions brewed before it was asked for, as the stones are counted', () => {
    const s = load(savedAt('bench', { level: 2, xp: 10 }));
    for (const [id, n] of [['flax_fibre', 6], ['ironwood', 1], ['binding_flux', 2], ['emberleaf', 4]] as const) s.gather('t', id, n, 0.6, {});
    expect(s.forge({ txId: s.nextTxId('t'), blueprintId: 'emberleaf_cloak', mode: 'quick', bufferQuantity: 2, slots: { core: 'flax_fibre' } } as never).ok).toBe(true);
    expect(at(s)).toBe('middle_marks');
    expect(s.data.quests!.bench_marks.log.map((l) => l.stepId)).toEqual(['bench', 'brew']);
  });

  it('lets a character saved at it with potions brewed go on when it loads, once; one that never brewed waits for a potion', () => {
    // As the owner's was on 9 Dec 2026: about 60 potions brewed at the step while it didn't count them.
    const stuck = load(savedAt('brew', { level: 4, xp: 30 }));
    expect(at(stuck)).toBe('middle_marks');
    expect(stuck.data.quests!.bench_marks.log.map((l) => l.stepId)).toEqual(['brew']);
    const xp = JSON.stringify(stuck.data.progression.adventurer);
    const again = load(stuck.data);
    expect(at(again)).toBe('middle_marks');
    expect(JSON.stringify(again.data.progression.adventurer)).toBe(xp); // paid once
    expect(again.data.quests!.bench_marks.log).toHaveLength(1);
    const never = load(savedAt('brew'));
    expect(at(never)).toBe('brew');
    never.gather('t', 'emberleaf', 2, 0.6, {});
    expect(brewSalve(never).ok).toBe(true);
    expect(at(never)).toBe('middle_marks');
  });
});
