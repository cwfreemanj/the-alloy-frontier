/** What's special about a found pattern and a set, in words: on scrolls, at the anvil, in Bram's shop and on the character. */
import { PATTERN_REACH, PATTERN_SHARE, RARITY_LABEL, RARITY_ORDER, TO_THE_LETTER, TO_THE_LETTER_NAME, isFoundPattern, patternNote, patternOf, type GeneratedBlueprint } from '@alloy/item-gen';
import { SET_DEFS, setBonusText, setPieceName, type SetDef } from '@alloy/session';
import { h } from './dom';
import { icon } from './icons';
import { tip } from './Tip';

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** A found forge pattern's extras, each with an icon and why (none for the workbench's, a tool's or a brew's). */
export function patternParts(bp: GeneratedBlueprint): Array<{ icon: string; name: string; text: string; why: string }> {
  if (!isFoundPattern(bp.piece.id) || !patternOf(bp.piece)) return [];
  const tier = RARITY_ORDER.indexOf(bp.rarity);
  const note = patternNote(bp.piece, bp.rarity).affixes[0];
  return [
    ...(tier ? [{ icon: 'up', name: 'Stronger pattern', text: `+${pct(tier * PATTERN_SHARE)}`, why: 'Found patterns make stronger pieces: 5% more for each rarity.' }] : []),
    ...(note ? [{ icon: 'scroll', name: note.name, text: note.description, why: 'On every piece made from this blueprint, whatever goes in it.' }] : []),
    { icon: 'check', name: TO_THE_LETTER_NAME, text: `+${pct(TO_THE_LETTER)}`, why: 'When it’s made exactly as written, with nothing swapped or added.' },
    { icon: 'crystal', name: 'Takes up to', text: RARITY_LABEL[RARITY_ORDER[Math.min(5, tier + PATTERN_REACH)]], why: 'The rarest materials you can choose for it at the anvil.' },
  ];
}

/** The same in one line, for lists. */
export function patternText(bp: GeneratedBlueprint): string | null {
  const parts = patternParts(bp);
  return parts.length ? parts.map((p) => `${p.name} ${p.text}`).join(' · ') : null;
}

/** A set's steps in a line: "2 worn: +15 max health · 4 worn: +5% defense". */
export function setText(id: string | undefined): string | null {
  const set = id ? SET_DEFS.get(id) : undefined;
  return set?.steps.length ? set.steps.map((s) => `${s.at} worn: ${setBonusText(s.bonus)}`).join(' · ') : null;
}

/** An icon for each kind of set piece. */
const PIECE_ICON: Record<string, string> = { shield: 'offhand', helm: 'head', plate: 'chest', pauldrons: 'shoulders', gauntlets: 'hands', platelegs: 'legs', sabatons: 'feet', cape: 'cape', ring: 'ring', necklace: 'neck' };

/** A set as this character has it: its pieces as icons, lit when worn, and what each step gives. */
export function setBlock(set: SetDef, worn: readonly string[]): HTMLElement {
  return h(
    'div',
    { class: 'set-block', 'data-testid': `set-${set.id}` },
    h('div', { class: 'row' }, h('b', null, set.name), h('span', { class: 'spacer' }), h('span', { class: worn.length >= 2 ? 'good' : 'muted', 'data-testid': `set-count-${set.id}` }, `${worn.length}/${set.pieces.length}`)),
    h('div', { class: 'set-pieces' }, ...set.pieces.map((p) => tip(h('span', { class: worn.includes(p) ? 'on' : '' }, icon(PIECE_ICON[p] ?? 'rank')), `${setPieceName(p)}${worn.includes(p) ? ' (worn)' : ''}`))),
    h('div', { class: 'set-steps' }, ...set.steps.map((s) => h('div', { class: worn.length >= s.at ? 'good' : 'dim' }, h('i', null, String(s.at)), setBonusText(s.bonus)))),
  );
}
