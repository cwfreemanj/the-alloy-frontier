/**
 * What the parts of a piece are for and what a material does in one, in words: for any screen that lets a player choose
 * them (the anvil, the workbench). The rules are @alloy/item-gen's slots.ts; this only says them.
 */
import { itemLevel, slotEffects, slotMaterial, type MaterialId, type Pattern, type PatternSlot, type PieceKind, type SlotId, type SlotTakes } from '@alloy/item-gen';

/** At the anvil, on a weapon and on armor. */
const FORGED: Partial<Record<SlotId, { weapon: string; armor: string }>> = {
  core: { weapon: 'The blade or head. Rarer metal carries your skill further, so it hits harder.', armor: 'The plate itself. Rarer metal carries your skill further, so it protects more.' },
  frame: { weapon: 'The grip or haft. Metal is heavier than timber, and rarer frames cost less stamina to swing.', armor: 'The backing. Rarer frames add stamina.' },
  shards: { weapon: 'Worked into the edge, for more critical hits.', armor: 'Worked into the face, for more defense.' },
  crystal: { weapon: 'Set into the piece. What it adds depends on the crystal.', armor: 'Set into the piece. What it adds depends on the crystal.' },
  infusion: { weapon: 'Run through the metal. What it adds depends on its element.', armor: 'Run through the metal. What it adds depends on its element.' },
};
/** At the workbench. */
const BENCH: Record<Exclude<PieceKind, 'forged'>, Partial<Record<SlotId, string>>> = {
  jewel: {
    core: 'The band or the chain. Rarer metal carries your skill further, so its own bonuses are bigger.',
    crystal: 'Set in the metal. Which attribute it gives depends on the stone, and rarer stones give more.',
    infusion: 'Worked into the metal, for a little health or stamina.',
  },
  cape: {
    core: 'The cape itself. Rarer cloth carries your skill further, so its defense and bonuses are bigger.',
    lining: 'Hide is warm and adds health. Fibre is light and adds stamina.',
    frame: 'What holds it closed. Rarer ones add stamina.',
    crystal: 'Pinned at the shoulder. What it adds depends on the crystal.',
    infusion: 'Worked into the cloth, for a little health or stamina.',
  },
};

/** What a part is for, in a sentence or two. `armor` only matters at the anvil. */
export const slotAbout = (pattern: Pattern, slot: SlotId, armor: boolean): string => (pattern.kind === 'forged' ? FORGED[slot]?.[armor ? 'armor' : 'weapon'] : BENCH[pattern.kind][slot]) ?? '';

const KINDS: Record<SlotTakes, string> = { metal: 'metals or timber', shards: 'shards', crystal: 'crystals', infusion: 'infusions', cloth: 'hides or fibres' };
/** What to say when a player carries nothing that fits. */
export const slotNone = (takes: SlotTakes): string => `You carry no ${KINDS[takes]}. ${takes === 'cloth' ? 'Beasts drop hides, and fibres grow along the trails.' : 'Gather them along the trails.'}`;

/** What a material does in a part, in a few words. */
export function slotText(o: { pattern: Pattern; armor: boolean; skill: number }, s: PatternSlot, id: MaterialId): string {
  if (s.slot === 'core') return `Item level ${itemLevel(slotMaterial(id)?.tier ?? 0, o.skill)}`;
  const fx = slotEffects(o.pattern, [{ slot: s.slot, materialId: id, quantity: s.quantity, recipe: !!s.recipe }], o.armor).affixes[0];
  return fx ? fx.description : s.slot === 'frame' ? 'No change' : 'Adds nothing';
}
