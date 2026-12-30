/** Data-driven quest progression (GDD 5.3 "The Edge You Make", and the chain after it: benchMarks.ts). */
import { QUEST_BENCH_MARKS } from './benchMarks';

export type QuestObjective =
  | { type: 'talk'; npc: string }
  | { type: 'kill'; enemy: string; count: number }
  | { type: 'have'; items: Record<string, number> }
  | { type: 'event'; event: string }
  /** Read these bench marks, in any order. */
  | { type: 'marks'; ids: string[] };

export interface QuestStepDef {
  id: string;
  title: string;
  description: string;
  objective: QuestObjective;
  /** World marker key for the objective tracker/minimap. */
  marker?: string;
  /** Adventurer XP for finishing it (40 unless it says). */
  xp?: number;
}

export interface QuestDef {
  id: string;
  name: string;
  steps: QuestStepDef[];
  /**
   * Its tier (quest tiers, Dec 2026, docs/contracts.md): common to mythic like gear, from what it asks. "The Edge You
   * Make" ends at the Foundry Warden (rare); "Bench Marks" sends you up all three paths to their bosses (epic).
   */
  tier?: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';
  /** An honour (titles.ts) for finishing it. */
  honour?: string;
  /** Set once its steps have been put in another order: which order this is (the first is 1), and the ids as they came before. */
  order?: { n: number; before: readonly string[] };
}

export interface QuestState {
  questId: string;
  stepIndex: number;
  progress: Record<string, number>;
  completed: boolean;
  log: Array<{ stepId: string; at: number }>;
  /** Which order of the steps `stepIndex` counts in (QuestDef.order). Missing: the first, in a save from before they moved. */
  order?: number;
}

export type QuestEvent =
  | { type: 'talk'; npc: string }
  | { type: 'kill'; enemy: string }
  | { type: 'event'; event: string }
  | { type: 'inventory'; totals: Record<string, number> }
  /** Every bench mark read so far. */
  | { type: 'marks'; read: readonly string[] };

/**
 * A new smith makes the weapon they'll fight with before they first go out (30 Dec 2026): until then the forge came sixth,
 * and a playtester who had come for it stopped before they got there. The masterwork is what the gathering trip is for.
 */
export const QUEST_EDGE_YOU_MAKE: QuestDef = {
  id: 'the_edge_you_make',
  name: 'The Edge You Make',
  tier: 'rare',
  order: { n: 2, before: ['commission', 'first_blood', 'gather', 'return', 'compare', 'quick_forge', 'masterwork', 'equip', 'foundry', 'report'] },
  steps: [
    { id: 'commission', title: 'A Smith\'s Commission', description: 'Speak with Master Smith Orla at the Emberhold forge.', objective: { type: 'talk', npc: 'orla' }, marker: 'orla' },
    { id: 'quick_forge', title: 'Your First Weapon', description: 'Forge a weapon at the anvil in the forge hall: a sword, an axe, a staff, a bow, any kind.', objective: { type: 'event', event: 'craft_quick' }, marker: 'forge' },
    { id: 'first_blood', title: 'Learn the Blade', description: 'Defeat an Ironwood Scavenger on the trail north of the village.', objective: { type: 'kill', enemy: 'scavenger', count: 1 }, marker: 'trail' },
    { id: 'gather', title: 'Raw Materials', description: 'Gather iron ore and ironwood on the trail, and ironglass in the quarry.', objective: { type: 'have', items: { iron_ore: 5, ironwood: 2, ironglass: 3 } }, marker: 'quarry' },
    { id: 'return', title: 'Back to the Anvil', description: 'Return to Orla at the forge.', objective: { type: 'talk', npc: 'orla' }, marker: 'orla' },
    { id: 'compare', title: 'Know the Market', description: 'Compare Bram\'s merchant stock with what you could forge.', objective: { type: 'event', event: 'open_merchant' }, marker: 'bram' },
    { id: 'masterwork', title: 'Masterwork', description: 'Forge a weapon in the Masterwork Forge (heat, hammer, temper). Any kind counts.', objective: { type: 'event', event: 'craft_masterwork' }, marker: 'forge' },
    { id: 'equip', title: 'Your Own Edge', description: 'Equip your masterwork (Inventory: I).', objective: { type: 'event', event: 'equip_crafted' } },
    { id: 'foundry', title: 'The Dormant Foundry', description: 'Defeat the Foundry Warden in the ruins beyond the quarry. Your weapon’s first skill is on key 1.', objective: { type: 'kill', enemy: 'warden', count: 1 }, marker: 'foundry' },
    { id: 'report', title: 'The Edge You Made', description: 'Report to Orla.', objective: { type: 'talk', npc: 'orla' }, marker: 'orla' },
  ],
};

/** The quests in the order they open: each when the one before is done. */
export const QUEST_LINE: readonly QuestDef[] = [QUEST_EDGE_YOU_MAKE, QUEST_BENCH_MARKS];
export const QUESTS: Record<string, QuestDef> = Object.fromEntries(QUEST_LINE.map((q) => [q.id, q]));

export function createQuestState(def: QuestDef): QuestState {
  return { questId: def.id, stepIndex: 0, progress: {}, completed: false, log: [], ...(def.order ? { order: def.order.n } : {}) };
}

/**
 * A saved quest in the order its steps come in today (QuestDef.order): at the step it was on, or past it if everything up to
 * there is done but the step itself now comes earlier. Nothing already done is asked for again.
 */
export function inTodaysOrder(def: QuestDef, s: QuestState): QuestState {
  if (!def.order || s.order === def.order.n) return s;
  const at = (id: string) => def.steps.findIndex((x) => x.id === id);
  const on = def.order.before[s.stepIndex];
  const done = def.order.before.slice(0, s.stepIndex).map(at);
  return { ...s, stepIndex: Math.max(on === undefined ? 0 : at(on), 1 + Math.max(-1, ...done)), order: def.order.n };
}

export function currentStep(def: QuestDef, s: QuestState): QuestStepDef | null {
  return s.completed ? null : (def.steps[s.stepIndex] ?? null);
}

function matches(obj: QuestObjective, ev: QuestEvent, progress: Record<string, number>): boolean {
  switch (obj.type) {
    case 'talk':
      return ev.type === 'talk' && ev.npc === obj.npc;
    case 'event':
      return ev.type === 'event' && ev.event === obj.event;
    case 'kill':
      if (ev.type !== 'kill' || ev.enemy !== obj.enemy) return false;
      progress[obj.enemy] = (progress[obj.enemy] ?? 0) + 1;
      return progress[obj.enemy] >= obj.count;
    case 'have':
      if (ev.type !== 'inventory') return false;
      for (const [k, n] of Object.entries(obj.items)) progress[k] = Math.min(n, ev.totals[k] ?? 0);
      return Object.entries(obj.items).every(([k, n]) => (ev.totals[k] ?? 0) >= n);
    case 'marks':
      if (ev.type !== 'marks') return false;
      for (const id of obj.ids) progress[id] = ev.read.includes(id) ? 1 : 0;
      return obj.ids.every((id) => ev.read.includes(id));
  }
}

export interface QuestUpdate {
  state: QuestState;
  completedSteps: QuestStepDef[];
  questCompleted: boolean;
}

/** Apply an event. Pure: returns a new state. Only the current step can advance. */
export function applyQuestEvent(def: QuestDef, s: QuestState, ev: QuestEvent, now: number): QuestUpdate {
  const state: QuestState = JSON.parse(JSON.stringify(s));
  const completedSteps: QuestStepDef[] = [];
  const step = currentStep(def, state);
  if (!step) return { state, completedSteps, questCompleted: false };
  if (matches(step.objective, ev, state.progress)) {
    completedSteps.push(step);
    state.log.push({ stepId: step.id, at: now });
    state.stepIndex++;
    state.progress = {};
    if (state.stepIndex >= def.steps.length) state.completed = true;
  }
  return { state, completedSteps, questCompleted: state.completed && completedSteps.length > 0 };
}

export function describeProgress(def: QuestDef, s: QuestState): string[] {
  const step = currentStep(def, s);
  if (!step) return [];
  const o = step.objective;
  if (o.type === 'kill') return [`${s.progress[o.enemy] ?? 0}/${o.count}`];
  if (o.type === 'have') return Object.entries(o.items).map(([k, n]) => `${k}:${s.progress[k] ?? 0}/${n}`);
  if (o.type === 'marks') return o.ids.map((id) => `${id}:${s.progress[id] ?? 0}/1`);
  return [];
}
