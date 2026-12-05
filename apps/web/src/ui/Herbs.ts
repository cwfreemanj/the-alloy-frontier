/**
 * Herbs in the bag's potion card (docs/alchemy.md): adding one or two to a brew, choosing which of the potions carried its key
 * drinks, and the strip on the main screen while a potion's herbs are working. The rules are @alloy/crafting's herbs.ts.
 */
import './alchemy.css';
import { HERB_IDS, MAX_HERBS, herbLevel, herbText, herbsOf, lastingText, lasts, materialTotal, mixEffects, potionStacks, type ConsumableId, type InventoryState } from '@alloy/crafting';
import { RARITY_LABEL, materialName, type MaterialId } from '@alloy/item-gen';
import { RARITY_COLORS } from '../entities/Weapons';
import { materialColour } from '../entities/MaterialModels';
import { chooseMix, mixToDrink } from '../state/PotionKeys';
import { effectRow } from './DetailCard';
import { h } from './dom';
import { icon } from './icons';
import { thumb } from './ItemThumbs';
import { materialRarity } from './GearDetails';
import { tip, tipBox } from './Tip';

export interface HerbPickerOptions {
  inv: InventoryState;
  /** The Alchemy level. */
  level: number;
  /** The recipe's own herbs: always in it. */
  own: readonly MaterialId[];
  added: readonly MaterialId[];
  onChange: (added: MaterialId[]) => void;
}

/** The herbs carried, to add one or two, and what the ones in it do. */
export function herbPicker(o: HerbPickerOptions): HTMLElement {
  const room = MAX_HERBS - o.own.length;
  const full = o.added.length >= room;
  const ids = HERB_IDS.filter((id) => !o.own.includes(id) && (materialTotal(o.inv, id) > 0 || o.added.includes(id)));
  const tile = (id: MaterialId) => {
    const on = o.added.includes(id);
    const need = herbLevel(id);
    const locked = o.level < need;
    const why = locked ? `Needs Alchemy ${need}` : !on && full ? `A potion holds ${MAX_HERBS}` : null;
    const r = materialRarity(id);
    return tip(
      h(
        'button',
        {
          class: `herb ${on ? 'on' : ''} ${why ? 'shut' : ''}`,
          style: `--rar:${RARITY_COLORS[r]}`,
          'data-testid': `herb-${id}`,
          'aria-pressed': String(on),
          'aria-disabled': String(!!why),
          'aria-label': `${materialName(id)}: ${herbText(id)}`,
          onclick: () => {
            if (!why) o.onChange(on ? o.added.filter((x) => x !== id) : [...o.added, id]);
          },
        },
        thumb({ material: id }, 'herb-pic', materialName(id)),
        h('span', { class: 'bag-n' }, String(materialTotal(o.inv, id))),
        locked ? h('span', { class: 'herb-lock', 'aria-hidden': 'true' }, icon('lock')) : null,
      ),
      () => tipBox(materialName(id), h('div', { class: 'muted' }, RARITY_LABEL[r]), herbText(id), why ? h('div', { class: 'bad' }, why) : h('div', { class: 'tip-key' }, on ? 'Click to leave it out' : 'Click to add one to each')),
    );
  };
  const all = [...o.own, ...o.added];
  const longer = mixEffects(all).longer;
  return h(
    'div',
    { class: 'herbs', 'data-testid': 'herb-picker' },
    room > 0 ? h('h4', { class: 'bag-h' }, 'Add herbs ', h('span', { class: 'herb-of' }, `${o.added.length}/${room}`)) : null,
    room > 0 ? (ids.length ? h('div', { class: 'herb-grid' }, ...ids.map(tile)) : h('div', { class: 'cs-note' }, 'Herbs, berries and honey from the trails each add an effect.')) : null,
    all.length
      ? h(
          'div',
          { class: 'bag-fxs', 'data-testid': 'brew-effects' },
          ...all.map((id) => effectRow(thumb({ material: id }, 'bag-fx-pic', materialName(id)), materialName(id), herbText(id), `${materialName(id)}: ${herbText(id)}${o.own.includes(id) ? '. It’s in the recipe.' : ''}`)),
          lasts(all) ? effectRow(icon('time'), 'Lasts', longer ? '1½ to 3 minutes' : '1 to 2 minutes', 'Longer from a better potion. One potion’s herbs work at a time: the next with any takes their place.') : null,
        )
      : null,
  );
}

/** What the herbs in a potion do, a line each, for its card wherever it's shown. Null for a plain one, or anything else. */
export function potionHerbs(traits: Record<string, number> | undefined): HTMLElement | null {
  const herbs = herbsOf(traits);
  return herbs.length ? h('div', { class: 'bag-fxs', 'data-testid': 'potion-herbs' }, ...herbs.map((id) => effectRow(thumb({ material: id }, 'bag-fx-pic', materialName(id)), materialName(id), herbText(id), `Brewed with ${materialName(id).toLowerCase()}`))) : null;
}

/** The kinds carried, when there's more than one or any has herbs: the one chosen is what its key drinks. Null otherwise. */
export function potionPicker(inv: InventoryState, id: ConsumableId, key: string, onPick: () => void): HTMLElement | null {
  const stacks = potionStacks(inv, id);
  if (!stacks.some((s) => s.key)) return null;
  const now = mixToDrink(inv, id);
  return h(
    'div',
    { class: 'mixes', 'data-testid': 'mixes' },
    h('h4', { class: 'bag-h' }, 'Yours'),
    ...stacks.map((s) =>
      tip(
        h(
          'button',
          { class: `mix ${s.key === now ? 'on' : ''}`, 'data-testid': `mix-${s.key || 'plain'}`, 'aria-pressed': String(s.key === now), onclick: () => (chooseMix(id, s.key), onPick()) },
          s.herbs.length ? h('span', { class: 'mix-pics' }, ...s.herbs.map((x) => thumb({ material: x }, 'bag-fx-pic', materialName(x)))) : null,
          h('span', { class: 'mix-name' }, s.herbs.length ? s.herbs.map((x) => materialName(x)).join(', ') : 'Plain'),
          s.key === now ? h('kbd', null, key) : null,
          h('b', null, `×${s.quantity}`),
        ),
        () => tipBox(s.herbs.length ? s.herbs.map((x) => materialName(x)).join(' and ') : 'Plain', ...s.herbs.map((x) => herbText(x)), `Quality ${Math.round(s.quality * 100)}%${s.quantity > 1 ? ' at best' : ''}`, h('div', { class: 'tip-key' }, s.key === now ? `Key ${key} drinks this one` : `Click for key ${key} to drink this one`)),
      ),
    ),
  );
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** What's working, over the skill bar: what each herb gives and how long is left. Cheap to call every frame. */
export class BrewStrip {
  readonly el = h('div', { class: 'brew-strip', 'data-testid': 'brew-active', role: 'status' });
  private shown = '';
  private left = h('b');

  constructor() {
    this.el.hidden = true;
  }

  update(brew: { herbs: MaterialId[]; left: number; of: number } | null): void {
    const key = brew?.herbs.join() ?? '';
    if (key !== this.shown) {
      this.shown = key;
      this.el.hidden = !brew;
      this.el.replaceChildren(...(brew?.herbs ?? []).filter((id) => lasts([id])).map((id) => h('span', null, h('i', { style: `background:${materialColour(id)}` }), lastingText(id))), this.left);
    }
    if (!brew) return;
    const t = clock(Math.ceil(brew.left));
    if (this.left.textContent !== t) this.left.textContent = t;
    this.el.style.setProperty('--left', String(Math.max(0, Math.min(1, brew.left / brew.of))));
  }
}
