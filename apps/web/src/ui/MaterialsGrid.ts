/**
 * Every material a player carries, as the bag's tiles on a shelf for each kind (playtest 3 Dec: "a panel that shows EVERY
 * material/resource a player has wherever that panel may be necessary"). At the anvil and the workbench it's one of the
 * buttons over the list, so it takes no room until it's wanted.
 */
import { averageQuality, materialTotal, type InventoryState } from '@alloy/crafting';
import { MATERIALS, RARITY_ORDER, materialName, type MaterialId } from '@alloy/item-gen';
import { materialRarity, materialTip } from './GearDetails';
import { thumb } from './ItemThumbs';
import { count, shelf, tile } from './Tiles';

/** The kinds, in the order they're shown, and their headings. */
export const MATERIAL_SHELVES: ReadonlyArray<{ label: string; kinds: readonly string[] }> = [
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

/** What's carried, the rarest first, on a shelf for each kind. */
export function carriedByKind(inv: InventoryState): Array<{ label: string; ids: MaterialId[] }> {
  const carried = new Set(inv.lots.filter((l) => l.quantity > 0).map((l) => l.materialId));
  const ids = (Object.keys(MATERIALS) as MaterialId[]).filter((id) => carried.has(id));
  return MATERIAL_SHELVES.map((s) => ({
    label: s.label,
    ids: ids.filter((id) => s.kinds.includes(MATERIALS[id].kind)).sort((a, b) => RARITY_ORDER.indexOf(materialRarity(b)) - RARITY_ORDER.indexOf(materialRarity(a)) || materialName(a).localeCompare(materialName(b))),
  })).filter((s) => s.ids.length);
}

/** The shelves. `needed`: what the chosen recipe uses, outlined. */
export function materialShelves(inv: InventoryState, opts: { needed?: ReadonlySet<string>; testid: string; empty: string }): Array<HTMLElement | null> {
  const shelves = carriedByKind(inv);
  if (!shelves.length) return [shelf(null, [], opts.empty)];
  return shelves.map((s) =>
    shelf(
      s.label,
      s.ids.map((id) =>
        tile({
          rarity: materialRarity(id),
          art: thumb({ material: id }, 'bag-art', materialName(id)),
          label: `${materialName(id)}, ${materialTotal(inv, id)}`,
          tip: () => materialTip(id, averageQuality(inv, id), opts.needed?.has(id) ? 'This piece uses it' : undefined),
          cls: opts.needed?.has(id) ? 'needed' : '',
          attrs: { 'data-testid': `${opts.testid}-${id}`, 'data-material': id },
          marks: [count(materialTotal(inv, id))],
        }),
      ),
    ),
  );
}
