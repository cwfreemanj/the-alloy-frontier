/**
 * The second quest: "Bench Marks" (docs/bench-marks.md). It opens when "The Edge You Make" is done and goes out along the three
 * paths, a third of the way at a time, with something to make between each: at the workbench, over a potion, at the anvil.
 *
 * A bench mark is a level groove cut in stone, with an arrow under it, that a surveyor measures heights from (a "bench" for
 * the measuring staff).
 *
 * The words are PLACEHOLDERS for the creative director. The stones themselves are in @alloy/frontier (marks.ts).
 */
import type { QuestDef } from './quest';

/** The stones each part asks for, in any order, by where they stand: two zones, then the side trail its boss is on. */
export const MARK_STAGES = {
  near: ['cinder_steps', 'frostbit_pass', 'briar_gate'],
  middle: ['slagfall_gorge', 'rimeglass_hollow', 'thornveil_deep'],
  far: ['caldera_rim', 'glacier_crown', 'root_terrace'],
} as const;

export const QUEST_BENCH_MARKS: QuestDef = {
  id: 'bench_marks',
  name: 'Bench Marks',
  tier: 'epic',
  honour: 'surveyor',
  steps: [
    { id: 'survey', title: 'The Survey’s Stones', description: 'Speak with Master Smith Orla. The Survey has work on the three paths.', objective: { type: 'talk', npc: 'orla' }, marker: 'orla' },
    { id: 'near_marks', title: 'Near Ground', description: 'Read the bench marks at the near end of each path, in any order. Each stone is at the far side of its ground.', objective: { type: 'marks', ids: [...MARK_STAGES.near] }, marker: 'mark', xp: 120 },
    { id: 'near_report', title: 'Three Fingers Low', description: 'Tell Orla what the stones say.', objective: { type: 'talk', npc: 'orla' }, marker: 'orla' },
    { id: 'bench', title: 'Against the Weather', description: 'Make a ring, necklace or cape at the workbench, with a material you choose yourself.', objective: { type: 'event', event: 'craft_bench' }, marker: 'bench', xp: 60 },
    { id: 'brew', title: 'Something for the Road', description: 'Brew a potion with a herb in it (press I, then choose a potion in the bag).', objective: { type: 'event', event: 'brew_herbs' }, xp: 60 },
    { id: 'middle_marks', title: 'Middle Ground', description: 'Read the marks halfway along each path, in any order. It’s harder country: go at about level 9.', objective: { type: 'marks', ids: [...MARK_STAGES.middle] }, marker: 'mark', xp: 280 },
    { id: 'middle_report', title: 'Six Stones, One Mistake', description: 'Take the numbers back to Orla.', objective: { type: 'talk', npc: 'orla' }, marker: 'orla' },
    { id: 'core', title: 'Harder Metal', description: 'Forge a weapon, shield or armor at the anvil with a core you choose yourself.', objective: { type: 'event', event: 'craft_core' }, marker: 'forge', xp: 80 },
    { id: 'far_marks', title: 'What Sits on the Stone', description: 'Read the last three marks, up the side trail at the end of each path. Something big has settled on each: beat it first. Bring a friend.', objective: { type: 'marks', ids: [...MARK_STAGES.far] }, marker: 'mark', xp: 700 },
    { id: 'level', title: 'On the Level', description: 'Tell Orla what moved.', objective: { type: 'talk', npc: 'orla' }, marker: 'orla', xp: 200 },
  ],
};
