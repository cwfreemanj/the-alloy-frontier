/**
 * Rarity for notifications (Dec 2026): the browser colours a toast by the rarity of what it is about (a legendary ore
 * gold, an epic piece purple, a mythic contract red). These answer "how rare is this?" for things that don't carry a
 * rarity themselves, such as a material id.
 */
import { RESOURCES, materialInfo } from '@alloy/frontier';
import { RARITY_ORDER, type Rarity } from '@alloy/item-gen';

/** The game's own name for a workshop resource, the other way round (iron_ore is the workshop's emberhold_iron). */
const FRONTIER_ID = new Map(Object.entries(RESOURCES).flatMap(([id, r]) => ((r as { game?: string }).game ? [[(r as { game: string }).game, id] as const] : [])));

/** A material's rarity (common for anything the workshop doesn't rate: brewed potions, the first slice's flux). */
export function materialRarity(id: string): Rarity {
  return (materialInfo(FRONTIER_ID.get(id) ?? id)?.rarity ?? 'common') as Rarity;
}

/** The rarest of a list (common for none). */
export function rarest(list: ReadonlyArray<Rarity | null | undefined>): Rarity {
  let best = 0;
  for (const r of list) if (r) best = Math.max(best, RARITY_ORDER.indexOf(r));
  return RARITY_ORDER[best];
}
