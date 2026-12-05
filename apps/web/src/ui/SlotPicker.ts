/**
 * Choosing what goes into a piece at the anvil (docs/forge-rules.md): a card for each part, and for the part being chosen,
 * every material carried that fits it. What a smith can't use yet is there too, greyed, with the reason. The rules (slots,
 * levels, effects) are @alloy/item-gen's: this only shows them.
 */
import { materialTotal, type InventoryState } from '@alloy/crafting';
import {
  MATERIALS,
  SLOT_NAME,
  SLOT_ROLE,
  RARITY_LABEL,
  RARITY_ORDER,
  checkSlot,
  forgeMaterial,
  itemLevel,
  materialName,
  slotEffects,
  type MaterialId,
  type Pattern,
  type PatternSlot,
  type Rarity,
  type SlotChoice,
  type SlotId,
} from '@alloy/item-gen';
import { RARITY_COLORS } from '../entities/Weapons';
import { h } from './dom';
import { icon } from './icons';
import { thumb } from './ItemThumbs';
import { tip, tipBox } from './Tip';

export interface SlotPickerOptions {
  inv: InventoryState;
  pattern: Pattern;
  choice: SlotChoice;
  /** The smith's level, and the pattern's rarity (a found one's; standard patterns are common). */
  skill: number;
  rarity: Rarity;
  armor: boolean;
  /** The part whose materials are showing. */
  open: string | null;
  disabled: boolean;
  /** What the piece's damage or defense would be with this in that part ("61 defense"), or null if it can't be made. */
  stat: (slot: SlotId, id: MaterialId) => string | null;
  onOpen: (slot: SlotId | null) => void;
  /** null: what the recipe has there (nothing, for an optional part). */
  onChoose: (slot: SlotId, id: MaterialId | null) => void;
}

/** What each part is for, in a sentence. */
const ABOUT: Record<SlotId, { weapon: string; armor: string }> = {
  core: { weapon: 'The blade or head. Rarer metal carries your skill further, so it hits harder.', armor: 'The plate itself. Rarer metal carries your skill further, so it protects more.' },
  frame: { weapon: 'The grip or haft. Metal is heavier than timber, and rarer frames cost less stamina to swing.', armor: 'The backing. Rarer frames add stamina.' },
  shards: { weapon: 'Worked into the edge, for more critical hits.', armor: 'Worked into the face, for more defense.' },
  crystal: { weapon: 'Set into the piece. What it adds depends on the crystal.', armor: 'Set into the piece. What it adds depends on the crystal.' },
  infusion: { weapon: 'Run through the metal. What it adds depends on its element.', armor: 'Run through the metal. What it adds depends on its element.' },
};
const WHERE: Record<SlotId, string> = { core: 'metals or timber', frame: 'metals or timber', shards: 'shards', crystal: 'crystals', infusion: 'infusions' };

const rarityOf = (id: MaterialId): Rarity => RARITY_ORDER[forgeMaterial(id)?.tier ?? 0];

/** What a material does in a part, in a few words. */
export function slotText(o: Pick<SlotPickerOptions, 'pattern' | 'armor' | 'skill'>, s: PatternSlot, id: MaterialId): string {
  if (s.slot === 'core') return `Item level ${itemLevel(forgeMaterial(id)?.tier ?? 0, o.skill)}`;
  const fx = slotEffects(o.pattern, [{ slot: s.slot, materialId: id, quantity: s.quantity, recipe: !!s.recipe }], o.armor).affixes[0];
  return fx ? fx.description : s.slot === 'frame' ? 'No change' : 'Adds nothing';
}

export interface PartCardOptions {
  name: string;
  /** null: nothing in it. */
  id: MaterialId | null;
  have: number;
  need: number;
  color: string;
  on?: boolean;
  swapped?: boolean;
  tip: () => Node;
  attrs?: Record<string, unknown>;
  disabled?: boolean;
  /** Open what it can be changed to. Absent: it's as the recipe has it. */
  pick?: () => void;
}

/** One part of a piece: what it's called, what's in it, and how many are carried of how many it takes. */
export function partCard(o: PartCardOptions): HTMLElement {
  const cls = `part ${o.on ? 'on' : ''} ${o.swapped ? 'swapped' : ''} ${o.id ? '' : 'empty'} ${o.pick ? '' : 'fixed'}`;
  const body = [
    h('span', { class: 'part-name' }, o.name),
    o.id ? thumb({ material: o.id }, 'part-pic', materialName(o.id)) : h('span', { class: 'part-pic plus' }, '+'),
    h('b', null, o.id ? materialName(o.id) : 'Optional'),
    o.id ? h('i', { class: o.have >= o.need ? 'good' : 'bad' }, `${o.have}/${o.need}`) : null,
  ];
  const attrs = { ...o.attrs, class: cls, style: `--rar:${o.color}` };
  return tip(o.pick ? h('button', { ...attrs, 'aria-expanded': String(!!o.on), 'aria-label': `${o.name}: ${o.id ? materialName(o.id) : 'empty'}. Choose.`, disabled: o.disabled, onclick: o.pick }, ...body) : h('div', { ...attrs, tabindex: '0' }, ...body), o.tip);
}

/** A card for each part of the pattern. */
export function slotCards(o: SlotPickerOptions): HTMLElement[] {
  return o.pattern.slots.map((s) => {
    const id = o.choice[s.slot] ?? s.recipe ?? null;
    return partCard({
      name: SLOT_NAME[s.slot],
      id,
      have: id ? materialTotal(o.inv, id) : 0,
      need: s.quantity,
      color: id ? RARITY_COLORS[rarityOf(id)] : 'transparent',
      on: o.open === s.slot,
      swapped: o.choice[s.slot] !== undefined,
      tip: () => tipBox(SLOT_NAME[s.slot], ABOUT[s.slot][o.armor ? 'armor' : 'weapon'], id ? h('div', { class: 'ember' }, `${materialName(id)}: ${slotText(o, s, id).toLowerCase()}`) : `Takes ${s.quantity}`, h('div', { class: 'tip-key' }, 'Click to choose what goes in it')),
      attrs: { 'data-testid': `slot-${s.slot}`, 'data-material': id ?? '' },
      disabled: o.disabled,
      pick: () => o.onOpen(o.open === s.slot ? null : s.slot),
    });
  });
}

/** The head of what opens under the parts: what it's for, and a way back. */
export const trayHead = (name: string, about: string, onDone: () => void): HTMLElement =>
  h('div', { class: 'pick-head' }, h('h3', { class: 'prof-h' }, name), h('span', { class: 'cs-note' }, about), h('button', { class: 'cs-btn small', 'data-testid': 'slot-tray-close', onclick: onDone }, 'Done'));

/** The materials for the part being chosen. */
export function slotTray(o: SlotPickerOptions): HTMLElement | null {
  const s = o.pattern.slots.find((x) => x.slot === o.open);
  if (!s) return null;
  const role = SLOT_ROLE[s.slot];
  const now = o.choice[s.slot] ?? s.recipe;
  const options = (Object.keys(MATERIALS) as MaterialId[])
    .filter((id) => forgeMaterial(id)?.role === role && (materialTotal(o.inv, id) > 0 || id === s.recipe || id === now))
    .map((id) => {
      const have = materialTotal(o.inv, id);
      return { id, have, enough: have >= s.quantity, check: checkSlot(s, id, o.skill, o.rarity), tier: forgeMaterial(id)!.tier };
    })
    // What can be used now first, the rarest of it at the front.
    .sort((a, b) => Number(b.check.ok) - Number(a.check.ok) || Number(b.enough) - Number(a.enough) || b.tier - a.tier || materialName(a.id).localeCompare(materialName(b.id)));
  const row = (x: (typeof options)[number]) => {
    const usable = x.check.ok && x.enough;
    const rarity = rarityOf(x.id);
    const stat = usable && s.slot === 'core' ? o.stat(s.slot, x.id) : null;
    const why = x.check.ok ? (x.enough ? null : `Needs ${s.quantity}`) : x.check.message.replace(`${materialName(x.id)} needs`, 'Needs').replace(`${materialName(x.id)} is ${rarity}: it needs`, 'Needs').replace(/\.$/, '');
    return tip(
      h(
        'button',
        {
          class: `pick ${x.id === now ? 'on' : ''} ${usable ? '' : 'locked'}`,
          'data-testid': `pick-${x.id}`,
          style: `--rar:${RARITY_COLORS[rarity]}`,
          'aria-pressed': String(x.id === now),
          'aria-disabled': String(!usable),
          onclick: () => {
            if (usable) o.onChoose(s.slot, x.id === s.recipe ? null : x.id);
          },
        },
        thumb({ material: x.id }, 'pick-pic', materialName(x.id)),
        h('span', null, h('b', null, materialName(x.id)), why ? h('small', { class: 'bad' }, why) : h('small', null, stat ?? slotText(o, s, x.id))),
        x.id === now ? icon('check') : h('i', { class: x.enough ? '' : 'bad' }, String(x.have)),
      ),
      () => tipBox(materialName(x.id), h('div', { class: 'muted' }, `${RARITY_LABEL[rarity]} · ${x.have} carried, takes ${s.quantity}${x.id === s.recipe ? ' · what the recipe asks for' : ''}`), why ? h('div', { class: 'bad' }, why) : null, MATERIALS[x.id].description),
    );
  };
  return h(
    'div',
    { class: 'pick-tray', 'data-testid': 'slot-tray', role: 'group', 'aria-label': `Materials for the ${SLOT_NAME[s.slot].toLowerCase()}` },
    trayHead(SLOT_NAME[s.slot], ABOUT[s.slot][o.armor ? 'armor' : 'weapon'], () => o.onOpen(null)),
    h(
      'div',
      { class: 'bag-well pick-list' },
      options.length ? null : h('div', { class: 'cs-note', 'data-testid': 'slot-none' }, `You carry no ${WHERE[s.slot]}. Gather them along the trails.`),
      s.recipe || !now ? null : h('button', { class: 'pick', 'data-testid': 'pick-none', style: '--rar:transparent', onclick: () => o.onChoose(s.slot, null) }, h('span', { class: 'pick-pic plus' }, '–'), h('span', null, h('b', null, 'Nothing'), h('small', null, 'Leave it empty'))),
      ...options.map(row),
    ),
  );
}
