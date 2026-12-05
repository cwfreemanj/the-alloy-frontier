/**
 * Which potion keys 5 and 6 drink, when a player carries several kinds (docs/alchemy.md). Kept in this browser: it's a
 * convenience, and the rules only hear about it when one is drunk.
 */
import { potionStacks, type ConsumableId, type InventoryState } from '@alloy/crafting';

const KEY = 'alloy-frontier.potions';
let picked: Partial<Record<string, string>> | null = null;

function load(): Partial<Record<string, string>> {
  if (picked) return picked;
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    picked = v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, m]) => typeof m === 'string')) : {};
  } catch {
    picked = {};
  }
  return picked;
}

/** The mix its key drinks: the one chosen while there's any of it, or else the best carried (undefined when there's none). */
export function mixToDrink(inv: InventoryState, id: ConsumableId): string | undefined {
  const stacks = potionStacks(inv, id);
  const chosen = load()[id];
  return (stacks.find((s) => s.key === chosen) ?? stacks[0])?.key;
}

export function chooseMix(id: ConsumableId, mix: string): void {
  load()[id] = mix;
  try {
    localStorage.setItem(KEY, JSON.stringify(picked));
  } catch {
    // Private browsing: it's remembered until the page closes.
  }
}
