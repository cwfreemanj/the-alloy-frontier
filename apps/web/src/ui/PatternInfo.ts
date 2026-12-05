/** What's special about a found pattern and a set, in words: on scrolls, at the anvil, in Bram's shop and on the character. */
import { PATTERN_REACH, PATTERN_SHARE, RARITY_LABEL, RARITY_ORDER, TO_THE_LETTER, isFoundPattern, patternNote, patternOf, type GeneratedBlueprint, type ItemInstance } from '@alloy/item-gen';
import { SET_DEFS, setBonusText, setOfItem, setPieceName, wornSets, type Session, type SetDef } from '@alloy/session';
import { h } from './dom';

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** A found forge pattern's extras, or null for a recipe without any (the workbench's, a tool's, a brew). */
export function patternText(bp: GeneratedBlueprint): string | null {
  if (!isFoundPattern(bp.piece.id) || !patternOf(bp.piece)) return null;
  const tier = RARITY_ORDER.indexOf(bp.rarity);
  const note = patternNote(bp.piece, bp.rarity).affixes[0];
  return [
    tier ? `${pct(tier * PATTERN_SHARE)} stronger pattern` : null,
    note ? `${note.name.toLowerCase()} ${note.description}` : null,
    `+${pct(TO_THE_LETTER)} when made as written`,
    `takes materials up to ${RARITY_LABEL[RARITY_ORDER[Math.min(5, tier + PATTERN_REACH)]]}`,
  ]
    .filter((x): x is string => !!x)
    .join(' · ')
    .replace(/^[a-z]/, (c) => c.toUpperCase());
}

/** A set's steps in a line: "2 worn: +15 max health · 4 worn: +5% defense". */
export function setText(id: string | undefined): string | null {
  const set = id ? SET_DEFS.get(id) : undefined;
  return set?.steps.length ? set.steps.map((s) => `${s.at} worn: ${setBonusText(s.bonus)}`).join(' · ') : null;
}

/** A set as this character has it: which pieces are worn, and which steps that gives. */
export function setBlock(set: SetDef, worn: readonly string[]): HTMLElement {
  return h(
    'div',
    { class: 'set-block', 'data-testid': `set-${set.id}` },
    h('div', { class: 'row' }, h('b', null, set.name), h('span', { class: 'spacer' }), h('span', { class: worn.length >= 2 ? 'good' : 'muted', 'data-testid': `set-count-${set.id}` }, `${worn.length} of ${set.pieces.length} worn`)),
    h('div', { class: 'small set-pieces' }, ...set.pieces.map((p) => h('span', { class: worn.includes(p) ? 'good' : 'dim' }, setPieceName(p)))),
    ...set.steps.map((s) => h('div', { class: `small ${worn.length >= s.at ? 'good' : 'dim'}` }, `${s.at} worn: ${setBonusText(s.bonus)}`)),
  );
}

/** The set an item is part of, for its details (null: none). */
export function itemSet(s: Session, item: ItemInstance): HTMLElement | null {
  const set = setOfItem(s.inventory, item);
  return set ? setBlock(set, wornSets(s.inventory, s.gear()).find((w) => w.set === set)?.worn ?? []) : null;
}
