/**
 * The Codex (frontier stage 8): what this character has found, from the Model Workshop's Codex window, fed by the
 * game's own records.
 * - **Resources:** every material, named once you've gathered or held it, with how much you've gathered.
 * - **Blueprints:** the standard patterns, the found blueprints learned, those being learned (and how far), and the
 *   scrolls carried.
 * - **Bestiary:** every enemy, named once you've defeated one, with how many.
 *
 * Read-only: it shows what the character already records (the server's copy for a signed-in character).
 */
import { ENEMIES } from '@alloy/game-rules';
import { BLUEPRINTS, MATERIALS, MATERIAL_IDS, type MaterialId, type Rarity } from '@alloy/item-gen';
import { GATHERABLES, RARITY, RESOURCE_RARITY } from '@alloy/frontier';
import { LEARN_FORGES } from '@alloy/crafting';
import type { Session } from '../state/Session';
import { RARITY_COLORS } from '../entities/Weapons';
import { h } from './dom';

export type CodexTab = 'resources' | 'blueprints' | 'bestiary';

const KIND_LABEL: Record<string, string> = {
  primary: 'Metal',
  secondary: 'Wood',
  catalyst: 'Catalyst',
  crystal: 'Crystal',
  metal: 'Metal',
  wood: 'Wood',
  hide: 'Hide',
  fibre: 'Fibre',
  herb: 'Herb',
  food: 'Food',
  buffer: 'Flux',
};

const rarityOfMaterial = (id: string): Rarity => (RESOURCE_RARITY[id] ?? GATHERABLES[id]?.rarity ?? 'common') as Rarity;
const rarityLabel = (r: string) => RARITY.find((x) => x.id === r)?.label ?? r;
const pill = (r: Rarity) => h('span', { class: 'cx-pill', style: `color:${RARITY_COLORS[r] ?? '#b9b4aa'};border-color:${RARITY_COLORS[r] ?? '#b9b4aa'}` }, rarityLabel(r));
const RIDX: Record<string, number> = Object.fromEntries(RARITY.map((r, i) => [r.id, i]));

/** The Codex: three tabs, the chosen one shown. */
export function codexScreen(session: Session, tab: CodexTab, onTab: (t: CodexTab) => void): HTMLElement {
  const d = session.data;
  const inv = d.inventory;
  const gathered = d.stats.gathered ?? {};
  const kills = d.stats.kills ?? {};

  const tabs = h(
    'div',
    { class: 'cx-tabs', role: 'tablist' },
    ...(
      [
        ['resources', 'Resources'],
        ['blueprints', 'Blueprints'],
        ['bestiary', 'Bestiary'],
      ] as const
    ).map(([id, label]) => h('button', { class: `cs-btn small ${tab === id ? 'primary' : ''}`, role: 'tab', 'aria-selected': String(tab === id), 'data-codex-tab': id, onclick: () => onTab(id) }, label)),
  );

  let body: HTMLElement;
  if (tab === 'resources') {
    const known = (id: MaterialId) => (gathered[id] ?? 0) > 0 || inv.lots.some((l) => l.materialId === id && l.quantity > 0);
    // Found first, then by rarity and name.
    const ids = [...MATERIAL_IDS].sort((a, b) => Number(known(b)) - Number(known(a)) || (RIDX[rarityOfMaterial(a)] ?? 0) - (RIDX[rarityOfMaterial(b)] ?? 0) || MATERIALS[a].name.localeCompare(MATERIALS[b].name));
    const count = ids.filter(known).length;
    body = h(
      'div',
      null,
      h('div', { class: 'cs-note', 'data-testid': 'codex-count' }, `${count} of ${ids.length} materials found. Gathering or holding one names it here.`),
      h(
        'div',
        { class: 'cx-grid' },
        ...ids.map((id) => {
          const r = rarityOfMaterial(id);
          if (!known(id)) return h('div', { class: 'cx-entry locked', 'data-codex-material': id }, h('b', null, '???'), pill(r));
          const m = MATERIALS[id];
          const n = gathered[id] ?? 0;
          return h(
            'div',
            { class: 'cx-entry', 'data-codex-material': id },
            h('div', { class: 'row', style: 'gap:6px' }, h('b', null, m.name), pill(r), h('span', { class: 'cs-note' }, KIND_LABEL[m.kind] ?? m.kind)),
            h('div', { class: 'cs-note' }, m.description),
            h('div', { class: 'cs-note' }, n ? `${n} gathered` : 'Not gathered yet (you hold some)'),
          );
        }),
      ),
    );
  } else if (tab === 'blueprints') {
    const standard = Object.values(BLUEPRINTS).filter((b) => b.craftable);
    const learned = Object.values(inv.learned ?? {});
    const learning = Object.entries(inv.learning ?? {}).filter(([id]) => !inv.learned?.[id]);
    const scrolls = Object.values(inv.scrolls ?? {});
    const nameOf = (id: string) => scrolls.find((s) => s.piece.id === id)?.name ?? id;
    const rarityOfBp = (id: string) => scrolls.find((s) => s.piece.id === id)?.rarity ?? 'common';
    body = h(
      'div',
      null,
      h('div', { class: 'cs-note' }, `${learned.length} found ${learned.length === 1 ? 'blueprint' : 'blueprints'} learned · ${learning.length} being learned · ${scrolls.length} ${scrolls.length === 1 ? 'scroll' : 'scrolls'} carried · ${standard.length} standard patterns.`),
      h('h3', { class: 'cs-sub' }, h('span', { class: 'cs-diamond' }), 'Learned'),
      learned.length
        ? h('div', { class: 'cx-grid' }, ...learned.map((b) => h('div', { class: 'cx-entry', 'data-codex-blueprint': b.piece.id }, h('div', { class: 'row', style: 'gap:6px' }, h('b', null, b.name), pill(b.rarity)), h('div', { class: 'cs-note' }, b.set ? `Set: ${b.set.name}` : 'Make it without the scroll.'))))
        : h('div', { class: 'cs-note' }, 'None yet. Make a found blueprint from its scroll enough times and you learn it.'),
      h('h3', { class: 'cs-sub' }, h('span', { class: 'cs-diamond' }), 'Being learned'),
      learning.length
        ? h(
            'div',
            { class: 'cx-grid' },
            ...learning.map(([id, n]) => {
              const r = rarityOfBp(id) as Rarity;
              const need = LEARN_FORGES[r] ?? 1;
              return h('div', { class: 'cx-entry', 'data-codex-blueprint': id }, h('div', { class: 'row', style: 'gap:6px' }, h('b', null, nameOf(id)), pill(r)), h('div', { class: 'cs-note' }, `Made ${n} of ${need} times to learn it.`));
            }),
          )
        : h('div', { class: 'cs-note' }, 'Nothing in progress.'),
      h('h3', { class: 'cs-sub' }, h('span', { class: 'cs-diamond' }), 'Standard patterns'),
      h('div', { class: 'cs-note' }, standard.map((b) => b.name).join(' · ')),
    );
  } else {
    const ids = Object.keys(ENEMIES)
      .filter((id) => id !== 'dummy')
      .sort((a, b) => Number((kills[b] ?? 0) > 0) - Number((kills[a] ?? 0) > 0) || ENEMIES[a].level - ENEMIES[b].level);
    const count = ids.filter((id) => (kills[id] ?? 0) > 0).length;
    body = h(
      'div',
      null,
      h('div', { class: 'cs-note', 'data-testid': 'codex-count' }, `${count} of ${ids.length} enemies defeated. Defeating one names it here.`),
      h(
        'div',
        { class: 'cx-grid' },
        ...ids.map((id) => {
          const e = ENEMIES[id];
          const k = kills[id] ?? 0;
          if (!k) return h('div', { class: 'cx-entry locked', 'data-codex-enemy': id }, h('b', null, '???'), h('span', { class: 'cs-note' }, `level ${e.level}`));
          return h(
            'div',
            { class: 'cx-entry', 'data-codex-enemy': id },
            h('div', { class: 'row', style: 'gap:6px' }, h('b', null, e.name), h('span', { class: 'cs-note' }, `level ${e.level} · ${e.kind}`)),
            h('div', { class: 'cs-note' }, `${k} defeated · ${e.maxHealth} health · ${e.attacks.map((a) => a.name).join(', ')}`),
          );
        }),
      ),
    );
  }
  return h('div', { class: 'cx', 'data-testid': 'codex' }, tabs, body);
}
