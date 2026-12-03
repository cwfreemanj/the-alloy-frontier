/**
 * Trading between two players (docs/trading.md). The server keeps the offers; this checks them against the
 * characters and makes the swap, all at once or not at all.
 */
import { MAX_SCROLLS, addScroll, arrivingItem, cloneInventory, discardItem, discardScroll, insertItem, slotOf, type InventoryState, type ItemWear } from '@alloy/crafting';
import { applyCarriedWear, wearToCarry } from './durability';
import type { GeneratedBlueprint, ItemInstance } from '@alloy/item-gen';

export const TRADE_LIMITS = {
  /** Items and scrolls each side can put in. */
  maxItems: 12,
  maxScrolls: 12,
  maxCoins: 1_000_000,
  /** How close (m) the two players must be to start and to finish a trade. */
  range: 8,
  /** How long a trade request can be accepted (ms). */
  requestMs: 60_000,
} as const;

/** What one side puts in. Ids are from the giver's own inventory. */
export interface TradeOffer {
  items: string[];
  scrolls: string[];
  coins: number;
}

export const emptyOffer = (): TradeOffer => ({ items: [], scrolls: [], coins: 0 });

/** Why an offer can't be made from this inventory, or null if it can. */
export function checkOffer(inv: InventoryState, o: TradeOffer): string | null {
  if (o.items.length > TRADE_LIMITS.maxItems || o.scrolls.length > TRADE_LIMITS.maxScrolls) return 'That is too much for one trade.';
  if (new Set(o.items).size !== o.items.length || new Set(o.scrolls).size !== o.scrolls.length) return 'An item is in the trade twice.';
  if (!Number.isInteger(o.coins) || o.coins < 0 || o.coins > TRADE_LIMITS.maxCoins) return 'That isn’t an amount of coins.';
  if (o.coins > inv.coins) return 'You don’t have that many coins.';
  for (const id of o.items) {
    if (!Object.prototype.hasOwnProperty.call(inv.items, id)) return 'You don’t have that item.';
    if (slotOf(inv, id)) return 'Unequip it before trading it.';
    if (inv.wear?.[id]?.broken) return 'Repair it at the anvil before trading it.';
  }
  for (const id of o.scrolls) if (!inv.scrolls || !Object.prototype.hasOwnProperty.call(inv.scrolls, id)) return 'You don’t have that blueprint.';
  // Giving every tool of a kind away is refused the same way discarding the last one is.
  let draft = inv;
  for (const id of o.items) {
    const r = discardItem(draft, id);
    if (!r.ok) return r.error === 'last_tool' ? 'Keep at least one tool of each kind for gathering.' : r.message;
    draft = r.inventory;
  }
  return null;
}

/** What one side hands over: the items and blueprints themselves. */
export interface TradeGoods {
  items: ItemInstance[];
  /** Each item's wear (stage 7), by its id in the giver's bag: it travels with the item. */
  wear?: Record<string, ItemWear>;
  scrolls: GeneratedBlueprint[];
  coins: number;
}

export function goodsOf(inv: InventoryState, o: TradeOffer): TradeGoods {
  const wear: Record<string, ItemWear> = {};
  for (const id of o.items) {
    const w = wearToCarry(inv, id);
    if (w) wear[id] = w;
  }
  return { items: o.items.map((id) => inv.items[id]).filter(Boolean), wear, scrolls: o.scrolls.map((id) => inv.scrolls?.[id]).filter((b): b is GeneratedBlueprint => !!b), coins: o.coins };
}

/**
 * Swap both offers. Returns both new inventories, or why it can't happen (nothing changes then).
 * Received items keep their ids, makers and provenance; received scrolls get new scroll ids.
 */
export function executeTrade(a: InventoryState, b: InventoryState, oa: TradeOffer, ob: TradeOffer): { ok: true; a: InventoryState; b: InventoryState } | { ok: false; side: 'a' | 'b'; message: string } {
  const ea = checkOffer(a, oa);
  if (ea) return { ok: false, side: 'a', message: ea };
  const eb = checkOffer(b, ob);
  if (eb) return { ok: false, side: 'b', message: eb };
  const ga = goodsOf(a, oa);
  const gb = goodsOf(b, ob);
  const take = (inv: InventoryState, o: TradeOffer): InventoryState => {
    let d = cloneInventory(inv);
    for (const id of o.items) d = (discardItem(d, id) as { inventory: InventoryState }).inventory;
    for (const id of o.scrolls) d = (discardScroll(d, id) as { inventory: InventoryState }).inventory;
    d.coins -= o.coins;
    return d;
  };
  const give = (inv: InventoryState, g: TradeGoods, side: 'a' | 'b'): InventoryState | { ok: false; side: 'a' | 'b'; message: string } => {
    if (Object.keys(inv.scrolls ?? {}).length + g.scrolls.length > MAX_SCROLLS) return { ok: false, side, message: `can carry at most ${MAX_SCROLLS} blueprints` };
    let d = inv;
    // An item whose id is taken here (starter tools share ids across characters) arrives under a new one.
    for (const it of g.items) {
      const arrived = arrivingItem(d, it);
      insertItem(d, arrived);
      applyCarriedWear(d, arrived.itemId, g.wear?.[it.itemId]);
    }
    for (const bp of g.scrolls) {
      const r = addScroll(d, bp);
      if (!r.ok) return { ok: false, side, message: r.message };
      d = r.inventory;
    }
    d.coins += g.coins;
    return d;
  };
  const na = give(take(a, oa), gb, 'a');
  if ('ok' in na) return na;
  const nb = give(take(b, ob), ga, 'b');
  if ('ok' in nb) return nb;
  return { ok: true, a: na, b: nb };
}
