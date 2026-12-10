/**
 * Ubrella, the herb-wife of Emberhold (9 Dec 2026, the creative director's): she knows herbs and cooking. Talking to her
 * opens her lore: every herb a potion can take, what it adds, how rare it is, the Alchemy it needs and how many you carry;
 * how to brew with them; and what she'll cook once the pot is hot (cooking isn't in the game yet, and she says so).
 * It only shows what the rules already say (packages/crafting/src/herbs.ts): nothing here changes the character.
 */
import { HERB_IDS, herbLevel, herbText } from '@alloy/crafting';
import { proficiencyLevel } from '@alloy/game-rules';
import { RARITY_LABEL, RARITY_ORDER, materialName, type Rarity } from '@alloy/item-gen';
import { materialRarity } from '@alloy/session';
import { NPCS } from '@alloy/world';
import type { Session } from '../state/Session';
import { clear, h } from './dom';
import { icon } from './icons';
import { tierBadge } from './Quests';

type View = 'talk' | 'herbs' | 'brew' | 'cook';

export class UbrellaPanel {
  readonly el = h('div', { class: 'overlay', role: 'dialog', 'aria-label': NPCS.ubrella.name, 'data-testid': 'ubrella' });
  private view: View = 'talk';

  constructor(
    private session: Session,
    private onClose: () => void,
  ) {
    this.render();
  }

  render(): void {
    clear(this.el);
    const lines = this.lines();
    const back = h('button', { class: 'btn', 'data-testid': 'ubrella-back', onclick: () => ((this.view = 'talk'), this.render()) }, 'Back');
    const options =
      this.view === 'talk'
        ? [
            h('button', { class: 'btn primary', 'data-testid': 'ubrella-herbs', onclick: () => ((this.view = 'herbs'), this.render()) }, '1. Tell me about herbs'),
            h('button', { class: 'btn', 'data-testid': 'ubrella-brew', onclick: () => ((this.view = 'brew'), this.render()) }, '2. How do I brew with them?'),
            h('button', { class: 'btn', 'data-testid': 'ubrella-cook', onclick: () => ((this.view = 'cook'), this.render()) }, '3. What’s cooking?'),
            h('button', { class: 'btn', 'data-testid': 'ubrella-bye', onclick: () => this.onClose() }, '4. Goodbye'),
          ]
        : [back, h('button', { class: 'btn', onclick: () => this.onClose() }, 'Goodbye')];
    this.el.append(
      h(
        'div',
        { class: `panel dialog ubrella${this.view === 'herbs' ? ' wide' : ''}` },
        h(
          'div',
          { class: 'panel-body' },
          h('div', { class: 'speaker' }, NPCS.ubrella.name),
          h('div', { class: 'role' }, NPCS.ubrella.role),
          ...lines.map((l) => h('p', null, l)),
          this.view === 'herbs' ? this.herbList() : null,
          h('div', { class: 'opts' }, ...options),
        ),
      ),
    );
  }

  private lines(): string[] {
    switch (this.view) {
      case 'talk':
        return [
          'Mind the racks, love, the mossbell’s still drying. I’m Ubrella. Orla keeps the fire, Bram keeps the coin, and I keep everyone in this village fed and patched.',
          'If it grows, I can tell you what it’s good for. If it swims, runs or roots, I can tell you how to cook it.',
        ];
      case 'herbs':
        return ['Every one of these goes in a potion, one or two at a time, over the base the recipe asks for. The rarer the leaf, the more Alchemy it takes to use it well.'];
      case 'brew':
        return [
          'Open your bag (I) and pick a potion. Its card has “Add herbs”: choose up to two of what you carry, and it tells you what they’ll do.',
          'Brew it carefully and each herb pulls the mix its own way. Keep it in the gold ring and you’ll have a better potion. Herbs that last work for a minute or two after you drink; honey makes them last longer.',
          'One potion’s herbs at a time, mind. Drink another with herbs that last, and they take the first one’s place.',
        ];
      case 'cook':
        return [
          'Rime trout, trail berries, ironwood honey… I’ve a pot for all of it. But the pot’s not hot yet: cooking isn’t ready in Emberhold.',
          'Keep what you catch and pick. When the fire’s lit, you’ll bring them to me.',
        ];
    }
  }

  /** Every herb, plainest first: its rarity, what it adds, the Alchemy it needs, and how many you carry. */
  private herbList(): HTMLElement {
    const alchemy = proficiencyLevel(this.session.data.progression, 'alchemy');
    const totals = this.session.totals();
    const herbs = [...HERB_IDS].sort((a, b) => RARITY_ORDER.indexOf(materialRarity(a)) - RARITY_ORDER.indexOf(materialRarity(b)) || materialName(a).localeCompare(materialName(b)));
    return h(
      'div',
      { class: 'herb-guide', 'data-testid': 'ubrella-herb-list' },
      ...herbs.map((id) => {
        const r: Rarity = materialRarity(id);
        const need = herbLevel(id);
        const have = totals[id] ?? 0;
        return h(
          'div',
          { class: `herb-row${have > 0 ? ' have' : ''}`, 'data-rarity': r },
          tierBadge(r),
          h('b', null, materialName(id)),
          h('span', { class: 'herb-does' }, herbText(id)),
          h('span', { class: `herb-need${alchemy >= need ? ' ok' : ''}`, title: `Alchemy ${need} to use it (you have ${alchemy})` }, icon('flask'), need > 0 ? `Alchemy ${need}` : 'Anyone'),
          h('span', { class: 'herb-have', title: 'In your bag' }, have > 0 ? `×${have}` : '—'),
        );
      }),
      h('p', { class: 'herb-foot' }, `${RARITY_LABEL.common} herbs grow on every path; the rarer ones deeper out, and the rarest only where few go.`),
    );
  }
}
