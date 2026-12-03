/**
 * Every material a player carries, as pictured tiles grouped by kind (playtest 3 Dec: "please implement a panel that
 * shows EVERY material/resource a player has wherever that panel may be necessary - inventory, smithing, merchant,
 * etc."). The inventory, the forge, the workbench and Bram's shop all use it; a screen can add a button to each tile
 * (selling, offering in a trade) and mark the ones its recipe needs.
 */
import { materialInfo } from '@alloy/frontier';
import { averageQuality, materialTotal, type InventoryState } from '@alloy/crafting';
import { MATERIALS, materialName, type MaterialId, type Rarity } from '@alloy/item-gen';
import { RARITY_COLORS } from '../entities/Weapons';
import { h } from './dom';
import { thumb } from './ItemThumbs';

/** The kinds, in the order they're shown, and their headings. */
const GROUPS: Array<{ label: string; kinds: string[] }> = [
  { label: 'Ores and metals', kinds: ['primary'] },
  { label: 'Timber', kinds: ['secondary'] },
  { label: 'Shards and crystals', kinds: ['catalyst'] },
  { label: 'Infusions and flux', kinds: ['infusion', 'buffer'] },
  { label: 'Herbs', kinds: ['herb'] },
  { label: 'Fibre', kinds: ['fibre'] },
  { label: 'Hides', kinds: ['hide'] },
  { label: 'Food', kinds: ['food'] },
  { label: 'Potions', kinds: ['consumable'] },
];

export interface MaterialsGridOptions {
  /** Only these (default: every material carried). */
  only?: (id: MaterialId) => boolean;
  /** Tiles to mark (a recipe's inputs). */
  needed?: ReadonlySet<string>;
  /** A control on each tile (a sell or offer button), or null for none on that one. */
  action?: (id: MaterialId, total: number) => HTMLElement | null;
  /** Shown when there's nothing to list. */
  empty?: string;
  /** Show the group headings (default true). */
  headings?: boolean;
  /** For tests: data-testid prefix on each tile (default "mat"). */
  testid?: string;
}

/** A material's rarity on the frontier's ladder (the core four are common, ironglass uncommon). */
export function materialRarity(id: string): Rarity {
  return (materialInfo(id === 'iron_ore' ? 'emberhold_iron' : id)?.rarity ?? 'common') as Rarity;
}

/** One tile: the picture, the name, how many and their quality. */
export function materialTile(inv: InventoryState, id: MaterialId, opts: MaterialsGridOptions = {}): HTMLElement {
  const total = materialTotal(inv, id);
  const q = averageQuality(inv, id);
  const rarity = materialRarity(id);
  const def = MATERIALS[id];
  return h(
    'div',
    {
      class: `mat-tile ${opts.needed?.has(id) ? 'needed' : ''}`,
      style: `--rar:${RARITY_COLORS[rarity]}`,
      'data-testid': `${opts.testid ?? 'mat'}-${id}`,
      'data-material': id,
      title: `${materialName(id)} (${rarity})${def?.description ? `\n${def.description}` : ''}${q === null ? '' : `\nAverage quality ${Math.round(q * 100)}%`}`,
    },
    thumb({ material: id }, 'mat-pic', materialName(id)),
    h('div', { class: 'mat-name' }, materialName(id)),
    h('div', { class: 'mat-meta' }, h('b', null, `×${total}`), q === null ? null : h('span', null, `q ${Math.round(q * 100)}%`)),
    opts.action?.(id, total) ?? null,
  );
}

/** The grid: every material carried (or the ones asked for), grouped by kind. */
export function materialsGrid(inv: InventoryState, opts: MaterialsGridOptions = {}): HTMLElement {
  const carried = new Set<string>();
  for (const l of inv.lots) if (l.quantity > 0) carried.add(l.materialId);
  const ids = (Object.keys(MATERIALS) as MaterialId[]).filter((id) => carried.has(id) && (opts.only?.(id) ?? true));
  const root = h('div', { class: 'mat-grid-wrap', 'data-testid': `${opts.testid ?? 'mat'}-grid` });
  if (!ids.length) {
    root.append(h('div', { class: 'small muted' }, opts.empty ?? 'No materials carried. Gather them along the trails, or buy them from Bram.'));
    return root;
  }
  for (const g of GROUPS) {
    const list = ids.filter((id) => g.kinds.includes(MATERIALS[id].kind));
    if (!list.length) continue;
    if (opts.headings !== false) root.append(h('div', { class: 'mat-group' }, g.label, h('span', { class: 'muted' }, ` · ${list.length}`)));
    root.append(h('div', { class: 'mat-grid' }, ...list.map((id) => materialTile(inv, id, opts))));
  }
  return root;
}
