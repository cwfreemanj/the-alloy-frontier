/** The details panel the bag and the Codex share: a small picture, what it is, its numbers, and what you can do with it. */
import { RARITY_LABEL, type Rarity } from '@alloy/item-gen';
import { RARITY_COLORS } from '../entities/Weapons';
import { h } from './dom';
import { icon } from './icons';
import { tip } from './Tip';

/** `kind`: the few words after the rarity ("Longsword"). `rarity` null: something without one (an enemy). */
export function detailCard(testid: string, rarity: Rarity | null, art: Node, name: string, kind: string, badge: Node | null, body: Array<Node | null>, actions: Array<Node | null> = []): HTMLElement {
  return h(
    'section',
    { class: 'cs-panel bag-card', style: `--rar:${rarity ? RARITY_COLORS[rarity] : '#8c7a60'}`, 'data-testid': testid },
    h(
      'header',
      { class: 'bag-card-head' },
      h('div', { class: 'bag-card-art' }, art),
      h('div', { class: 'bag-card-title' }, h('h2', null, name), h('div', { class: 'bag-card-kind' }, rarity ? h('span', { class: 'bag-rar' }, RARITY_LABEL[rarity]) : null, h('span', null, kind)), badge),
    ),
    h('div', { class: 'bag-card-body' }, ...body),
    actions.some(Boolean) ? h('footer', { class: 'bag-card-actions' }, ...actions) : null,
  );
}

/** One number: an icon, a short label and the value; what it means is in its tooltip. */
export function statCell(ic: string, label: string, value: string, what: string, cls = '', testid?: string): HTMLElement {
  return tip(h('div', { class: 'bag-stat', 'data-testid': testid }, icon(ic), h('span', null, label), h('b', { class: cls }, value)), what);
}

/** One line: an icon or picture, a name, and what it does. */
export function effectRow(pic: Node, name: string, text: string, what: string | null, cls = ''): HTMLElement {
  return tip(h('div', { class: `bag-fx ${cls}` }, pic, h('span', null, name), h('b', null, text)), what);
}
