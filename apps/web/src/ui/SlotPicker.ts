/**
 * Choosing what goes into a piece, at the anvil or the workbench (docs/forge-rules.md): a strip with one card per part,
 * and under it, for the part being chosen, every material carried that fits it. What can't be used yet is there too,
 * greyed, with the reason. The rules (slots, levels, effects) are @alloy/item-gen's: this only shows them.
 */
import { materialTotal, type InventoryState } from '@alloy/crafting';
import {
  MATERIALS,
  RARITY_LABEL,
  RARITY_ORDER,
  checkSlot,
  materialName,
  slotMaterial,
  slotName,
  type MaterialId,
  type Pattern,
  type PatternSlot,
  type Rarity,
  type SlotChoice,
  type SlotId,
} from '@alloy/item-gen';
import { RARITY_COLORS } from '../entities/Weapons';
import { h } from './dom';
import { thumb } from './ItemThumbs';
import { slotAbout, slotNone, slotText } from './SlotWords';

export interface SlotPickerOptions {
  inv: InventoryState;
  pattern: Pattern;
  choice: SlotChoice;
  /** The smith's level, and the pattern's rarity (a found one's; standard patterns are common). */
  skill: number;
  rarity: Rarity;
  armor: boolean;
  /** The part whose materials are showing. */
  open: SlotId | null;
  disabled: boolean;
  /** What the piece's damage or defense would be with this in that part ("61 defense"), or null if it can't be made. */
  stat: (slot: SlotId, id: MaterialId) => string | null;
  onOpen: (slot: SlotId | null) => void;
  /** null: what the recipe has there (nothing, for an optional part). */
  onChoose: (slot: SlotId, id: MaterialId | null) => void;
  onReset: () => void;
}

const rarityOf = (id: MaterialId): Rarity => RARITY_ORDER[slotMaterial(id)?.tier ?? 0];

function card(o: SlotPickerOptions, s: PatternSlot): HTMLElement {
  const id = o.choice[s.slot] ?? s.recipe;
  const on = o.open === s.slot;
  const have = id ? materialTotal(o.inv, id) : 0;
  const swapped = o.choice[s.slot] !== undefined;
  return h(
    'button',
    {
      class: `fxm-card ${on ? 'on' : ''} ${swapped ? 'swapped' : ''} ${id ? '' : 'empty'}`,
      'data-testid': `slot-${s.slot}`,
      'data-material': id ?? '',
      'aria-expanded': String(on),
      'aria-label': `${slotName(s.slot, s.of)}: ${id ? materialName(id) : 'empty'}. Choose.`,
      title: `${slotName(s.slot, s.of)}. ${slotAbout(o.pattern, s.slot, o.armor)}`,
      style: id ? `--rar:${RARITY_COLORS[rarityOf(id)]}` : '',
      disabled: o.disabled,
      onclick: () => o.onOpen(on ? null : s.slot),
    },
    id ? thumb({ material: id }, 'fxm-pic', materialName(id)) : h('span', { class: 'fxm-pic plus' }, '+'),
    h(
      'span',
      { class: 'fxm-text' },
      h('span', { class: 'fxm-name' }, slotName(s.slot, s.of)),
      h('b', null, id ? materialName(id) : 'Optional'),
      id ? h('span', { class: have >= s.quantity ? 'good' : 'bad' }, `${have}/${s.quantity}`) : h('span', { class: 'dim' }, `Takes ${s.quantity}`),
      id && !(s.slot === 'frame' && id === s.recipe) ? h('span', { class: 'dim fxm-fx' }, slotText(o, s, id)) : null,
    ),
  );
}

function tray(o: SlotPickerOptions, s: PatternSlot): HTMLElement {
  const now = o.choice[s.slot] ?? s.recipe;
  const ids = (Object.keys(MATERIALS) as MaterialId[]).filter((id) => id === s.recipe || (slotMaterial(id)?.takes === s.takes && (materialTotal(o.inv, id) > 0 || id === now)));
  const options = ids
    .map((id) => {
      const check = checkSlot(s, id, o.skill, o.rarity);
      const have = materialTotal(o.inv, id);
      return { id, have, enough: have >= s.quantity, check, tier: slotMaterial(id)?.tier ?? 0 };
    })
    // What can be used now first, the rarest of it at the front.
    .sort((a, b) => Number(b.check.ok) - Number(a.check.ok) || Number(b.enough) - Number(a.enough) || b.tier - a.tier || materialName(a.id).localeCompare(materialName(b.id)));
  const tile = (x: (typeof options)[number]) => {
    const usable = x.check.ok && x.enough;
    const rarity = rarityOf(x.id);
    const stat = usable && s.slot === 'core' ? o.stat(s.slot, x.id) : null;
    const why = x.check.ok ? (x.enough ? null : `Needs ${s.quantity}`) : x.check.message.replace(`${materialName(x.id)} needs`, 'Needs').replace(`${materialName(x.id)} is ${rarity}: it needs`, 'Needs').replace(/\.$/, '');
    return h(
      'button',
      {
        class: `fxm-opt ${x.id === now ? 'on' : ''} ${usable ? '' : 'locked'}`,
        'data-testid': `pick-${x.id}`,
        style: `--rar:${RARITY_COLORS[rarity]}`,
        'aria-pressed': String(x.id === now),
        'aria-disabled': String(!usable),
        title: `${materialName(x.id)} (${RARITY_LABEL[rarity]})\n${MATERIALS[x.id].description}`,
        onclick: () => {
          if (usable) o.onChoose(s.slot, x.id === s.recipe ? null : x.id);
        },
      },
      thumb({ material: x.id }, 'fxm-opt-pic', materialName(x.id)),
      h('b', null, materialName(x.id)),
      h('span', { class: 'small' }, h('span', { class: x.enough ? 'good' : 'bad' }, `${x.have}/${s.quantity}`), x.id === s.recipe ? h('span', { class: 'dim' }, ' · recipe') : null),
      why ? h('span', { class: 'small bad' }, why) : h('span', { class: 'small muted' }, stat ?? slotText(o, s, x.id)),
    );
  };
  return h(
    'div',
    { class: 'fxm-tray', 'data-testid': 'slot-tray', role: 'group', 'aria-label': `Materials for the ${slotName(s.slot, s.of).toLowerCase()}` },
    h('div', { class: 'row fxm-tray-head' }, h('b', null, slotName(s.slot, s.of)), h('span', { class: 'small muted' }, slotAbout(o.pattern, s.slot, o.armor)), h('span', { class: 'spacer' }), h('button', { class: 'btn small', 'data-testid': 'slot-tray-close', onclick: () => o.onOpen(null) }, 'Done')),
    options.length ? null : h('div', { class: 'small muted', 'data-testid': 'slot-none' }, slotNone(s.takes)),
    h(
      'div',
      { class: 'fxm-opts' },
      s.recipe || !now ? null : h('button', { class: 'fxm-opt none', 'data-testid': 'pick-none', onclick: () => o.onChoose(s.slot, null) }, h('span', { class: 'fxm-opt-pic plus' }, '–'), h('b', null, 'Nothing'), h('span', { class: 'small muted' }, 'Leave it empty')),
      ...options.map(tile),
    ),
  );
}

/** The strip of parts, and the materials for the one being chosen. */
export function slotPicker(o: SlotPickerOptions): HTMLElement {
  const open = o.open ? o.pattern.slots.find((s) => s.slot === o.open) : undefined;
  const changed = Object.keys(o.choice).length > 0;
  return h(
    'div',
    { class: 'fxm', 'data-testid': 'forge-slots' },
    h(
      'div',
      { class: 'row' },
      h('div', { class: 'fx-sub-h' }, '→ Materials'),
      h('span', { class: 'small dim' }, 'Click a part to change what it’s made of.'),
      h('span', { class: 'spacer' }),
      changed ? h('button', { class: 'linkish', 'data-testid': 'slots-reset', disabled: o.disabled, onclick: () => o.onReset() }, 'Back to the recipe') : null,
    ),
    h('div', { class: 'fxm-strip' }, ...o.pattern.slots.map((s) => card(o, s))),
    open ? tray(o, open) : null,
  );
}
