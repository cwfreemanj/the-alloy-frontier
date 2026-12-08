/**
 * The tiles things are shown as, everywhere: the bag, the Codex, the stations and the trades. One picture on a plain ground,
 * its rarity along the edge, and at most a number and a mark; the words are in its tooltip. Also the bar of buttons that
 * shows one kind at a time, the shelf a kind sits on, and the well they lie in, which remembers how far it was scrolled.
 */
import type { Rarity } from '@alloy/item-gen';
import { RARITY_COLORS } from '../entities/Weapons';
import { h } from './dom';
import { icon } from './icons';
import { tip } from './Tip';

export interface TileOptions {
  rarity: Rarity;
  art: Node;
  /** What it is, for screen readers. */
  label: string;
  tip: () => Node | string;
  on?: boolean;
  cls?: string;
  attrs?: Record<string, unknown>;
  marks?: Array<Node | null | false>;
  /** Absent: it can only be looked at. */
  pick?: () => void;
  /** A second click on the same tile. */
  twice?: () => void;
}

export function tile(o: TileOptions): HTMLElement {
  const attrs = { ...o.attrs, class: `bag-tile ${o.rarity} ${o.on ? 'selected' : ''} ${o.cls ?? ''}`, 'aria-label': o.label, style: `--rar:${RARITY_COLORS[o.rarity]}` };
  const inside = [o.art, ...(o.marks ?? [])];
  if (!o.pick) return tip(h('div', { ...attrs, role: 'img', tabindex: '0' }, ...inside), o.tip);
  const onclick = (e: MouseEvent) => {
    // The screen redraws on the first click, so the second lands on the new tile: the click's count says which it is.
    if (e.detail === 2 && o.twice) return o.twice();
    if (e.detail > 1) return;
    o.pick!();
  };
  return tip(h('button', { ...attrs, 'aria-pressed': String(!!o.on), onclick }, ...inside), o.tip);
}

/** How many, in a tile's corner. */
export const count = (n: number): HTMLElement => h('span', { class: 'bag-n' }, n > 9999 ? `${Math.floor(n / 1000)}k` : String(n));
/** A round mark in a tile's corner. */
export const mark = (kind: 'worn' | 'better' | 'recipe' | 'lock' | 'picked', ic: string): HTMLElement => h('span', { class: `bag-mark ${kind}`, 'aria-hidden': 'true' }, icon(ic));

export interface BarTab {
  id: string;
  icon: string;
  label: string;
  /** How many there are of it. */
  n?: number;
  attrs?: Record<string, unknown>;
}

/** Buttons that show one kind at a time. `compact`: icons, with only the open one named, and that only if there's room. */
export function kindBar(tabs: readonly BarTab[], open: string, pick: (id: string) => void, compact: boolean, ...extra: Array<Node | null>): HTMLElement {
  return h(
    'div',
    { class: `bag-bar ${compact ? 'compact' : ''}`, role: 'group', 'aria-label': 'Show' },
    ...tabs.map((t) => {
      const b = h(
        'button',
        { ...t.attrs, class: 'bag-tab', 'aria-pressed': String(t.id === open), 'aria-label': t.n === undefined ? t.label : `${t.label}, ${t.n}`, onclick: () => pick(t.id) },
        icon(t.icon),
        h('span', { class: 'bag-tab-name' }, t.label),
        t.n === undefined ? null : h('span', { class: 'bag-tab-n' }, String(t.n)),
      );
      // Named on the bar already, or not.
      return tip(b, () => (b.querySelector('.bag-tab-name')!.clientWidth ? null : t.label));
    }),
    h('span', { class: 'spacer' }),
    ...extra,
  );
}

/** Tiles of one kind under their name (nothing at all if there are none and nothing to say about it). */
export function shelf(label: string | null, tiles: HTMLElement[], empty?: string): HTMLElement | null {
  if (!tiles.length && !empty) return null;
  return h('section', { class: 'bag-shelf' }, label ? h('h3', null, label) : null, tiles.length ? h('div', { class: 'bag-grid' }, ...tiles) : h('div', { class: 'cs-note' }, empty ?? ''));
}

/** The dark well tiles lie in. Screens redraw on every click: it goes back to where it was scrolled. */
export class Well {
  private top = 0;
  /** Back to the top (another kind is shown). */
  reset(): void {
    this.top = 0;
  }
  el(attrs: Record<string, unknown>, ...children: Array<Node | null>): HTMLElement {
    const well = h('div', { ...attrs, class: `bag-well ${attrs.class ?? ''}` }, ...children);
    well.addEventListener('scroll', () => (this.top = well.scrollTop), { passive: true });
    if (this.top) requestAnimationFrame(() => (well.scrollTop = this.top));
    return well;
  }
}
