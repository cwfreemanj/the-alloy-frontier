/**
 * Durability (frontier stage 7, docs/frontier-systems.md): items wear with use and break at zero. A broken item is
 * kept, but gives nothing until it's repaired at the anvil. Items are sealed, so the wear is kept beside them, in the
 * character's `inventory.wear` (one entry per item that has been used), and travels with them when they change hands.
 *
 * The rules are the forge's (`maxDurability`, `wear`, `repair` in @alloy/frontier); this applies them to the game's
 * items. All numbers are first values to tune (decision F3).
 */
import { equipInfo, type InventoryState, type ItemWear } from '@alloy/crafting';
import { maxDurability, repair as repairRule, wear as wearRule, worthOf, type DurabilityClass, type RarityId } from '@alloy/frontier';
import type { ItemInstance } from '@alloy/item-gen';

/** A piece of the kind the forge's rules are written for, for each class of item. */
const TYPE_OF: Record<DurabilityClass, string> = { weapon: 'long_sword', shield: 'shield', armor: 'chest', cloth: 'cape', jewel: 'ring', tool: 'tool' };

/** How an item wears: weapons, shields, armour, cloth, jewellery or tools. */
export function durabilityClassOf(item: ItemInstance): DurabilityClass {
  const e = equipInfo(item);
  if (e.tool || e.slot === 'tool') return 'tool';
  switch (e.slot) {
    case 'weapon':
      return 'weapon';
    case 'offhand':
      return 'shield';
    case 'cape':
      return 'cloth';
    case 'ring':
    case 'neck':
      return 'jewel';
    default:
      return 'armor';
  }
}

/** An item's own most durability: its class and rarity, and how well it was forged. */
export function maxDurabilityOf(item: ItemInstance): number {
  const quality = Number.isFinite(item.forge?.forgeScore) ? Math.min(1, Math.max(0, item.forge.forgeScore)) : 0.5;
  return Math.max(1, maxDurability({ type: TYPE_OF[durabilityClassOf(item)], rarity: item.result.rarity as RarityId, quality }));
}

export interface Durability {
  cur: number;
  max: number;
  broken: boolean;
}

/**
 * An item's durability now. No entry: as made (full). A stage 3 break (no numbers): at zero. A max is never above the
 * item's own (a save can't raise it).
 */
export function durabilityOf(inv: InventoryState, item: ItemInstance): Durability {
  const own = maxDurabilityOf(item);
  const w = inv.wear?.[item.itemId];
  if (!w) return { cur: own, max: own, broken: false };
  const max = w.max !== undefined ? Math.min(own, Math.max(1, w.max)) : own;
  const cur = w.broken ? 0 : Math.min(max, Math.max(0, w.cur ?? max));
  return { cur, max, broken: w.broken || cur === 0 };
}

/** Whether an item has lost any durability, or been repaired (its max is below its own). */
export const isWorn = (inv: InventoryState, item: ItemInstance): boolean => {
  const d = durabilityOf(inv, item);
  return d.broken || d.cur < d.max;
};

/**
 * Wear an item down (in place). Returns 'broke' when this use broke it, 'worn' when it wore, or null when it can't
 * wear (not owned, or already broken).
 */
export function wearItem(inv: InventoryState, itemId: string, amount = 1): 'broke' | 'worn' | null {
  const item = inv.items[itemId];
  if (!item || !(amount > 0)) return null;
  const d = durabilityOf(inv, item);
  if (d.broken) return null;
  const piece = { durability: { cur: d.cur, max: d.max }, broken: false };
  const broke = wearRule(piece, Math.ceil(amount));
  (inv.wear ??= {})[itemId] = { broken: piece.broken, cur: piece.durability.cur, max: piece.durability.max };
  return broke ? 'broke' : 'worn';
}

/** Share of an item's worth that a full repair costs (the forge's 5%). */
export const REPAIR_WORTH_SHARE = 0.05;

/**
 * What repairing an item at the anvil costs, by how much it has lost (the forge's rule: 5% of its worth for a full
 * repair, at least a tenth of that), or null if it doesn't need repairing. Repairs cost coins only for now: the
 * forge's share of the blueprint's materials waits for the repair screen (decision for the directors). `discount` is
 * Orla's, by the character's standing with her (`Session.repairQuote` passes it).
 */
export function repairQuote(inv: InventoryState, item: ItemInstance, discount = 0): { coins: number; maxAfter: number } | null {
  const d = durabilityOf(inv, item);
  if (!d.broken && d.cur >= d.max) return null;
  const frac = Math.min(1, Math.max(0.1, (d.max - d.cur) / d.max));
  const full = worthOf(item.result.rarity as RarityId, 1) * REPAIR_WORTH_SHARE * frac;
  const coins = Math.max(1, Math.round(full * (1 - Math.min(0.5, Math.max(0, discount)))));
  const piece = { durability: { cur: d.cur, max: d.max }, broken: d.broken };
  repairRule(piece);
  return { coins, maxAfter: piece.durability.max };
}

/** Repair an item (in place): back to full, and its max drops a little (the forge's 4%). */
export function repairItem(inv: InventoryState, itemId: string): Durability | null {
  const item = inv.items[itemId];
  if (!item) return null;
  const d = durabilityOf(inv, item);
  const piece = { durability: { cur: d.cur, max: d.max }, broken: d.broken };
  repairRule(piece);
  (inv.wear ??= {})[itemId] = { broken: false, cur: piece.durability.cur, max: piece.durability.max };
  return { cur: piece.durability.cur, max: piece.durability.max, broken: false };
}

/** The wear entry an item carries to another bag (null: none, as made). */
export const wearToCarry = (inv: InventoryState, itemId: string): ItemWear | null => {
  const w = inv.wear?.[itemId];
  return w ? { ...w } : null;
};

/** Put a carried wear entry on an item that arrived (under its id in this bag). */
export function applyCarriedWear(inv: InventoryState, itemId: string, w: ItemWear | null | undefined): void {
  if (!w || typeof w !== 'object' || typeof w.broken !== 'boolean') return;
  const ok = w.cur === undefined ? w.max === undefined : Number.isInteger(w.cur) && Number.isInteger(w.max) && w.cur >= 0 && w.max! >= 1 && w.cur <= w.max!;
  if (!ok) return;
  (inv.wear ??= {})[itemId] = w.cur === undefined ? { broken: w.broken } : { broken: w.broken, cur: w.cur, max: w.max };
}
