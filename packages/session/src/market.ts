/**
 * The trading post (docs/trading-post.md): players list things for a price at Bram's stall, and anyone can buy
 * them there, even while the seller is offline. The server holds what is listed; these are the rules for taking
 * goods out of a bag to list them and putting goods (or coins) into one.
 */
import { MAX_SCROLLS, addMaterial, addScroll, arrivingItem, cloneInventory, discardItem, discardScroll, equipInfo, herbTraits, herbsOf, insertItem, lotName, type InventoryState, type ItemWear } from '@alloy/crafting';
import { applyCarriedWear, wearToCarry } from './durability';
import { MATERIALS, itemDisplayName, type GeneratedBlueprint, type ItemInstance, type MaterialId, type Rarity } from '@alloy/item-gen';

export const MARKET_LIMITS = {
  /** Active listings per character. */
  perSeller: 20,
  /** All listings on the post. */
  total: 2000,
  minPrice: 1,
  maxPrice: 1_000_000,
  /** The listing fee: a share of the price, paid when listing and not returned (it takes coins out of the game). */
  feeRate: 0.02,
  /** How long a listing stays up (ms). Unsold goods go back to the seller's collection box. */
  durationMs: 3 * 24 * 60 * 60 * 1000,
  pageSize: 30,
} as const;

export type MarketCategory = 'weapon' | 'armor' | 'tool' | 'accessory' | 'blueprint' | 'material';
export const MARKET_CATEGORIES: Array<{ id: MarketCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'weapon', label: 'Weapons' },
  { id: 'armor', label: 'Armour' },
  { id: 'tool', label: 'Tools' },
  { id: 'accessory', label: 'Rings, necks, capes' },
  { id: 'blueprint', label: 'Blueprints' },
  { id: 'material', label: 'Materials and potions' },
];

/** What a listing holds. */
export type MarketGoods =
  /** An item, and its wear (stage 7: it travels with the item; none when it's as made). */
  | { kind: 'item'; item: ItemInstance; wear?: ItemWear }
  | { kind: 'scroll'; bp: GeneratedBlueprint }
  /** traits: what a potion was brewed with. Listings from before have none. */
  | { kind: 'material'; materialId: MaterialId; quantity: number; quality: number; traits?: Record<string, number> };

/** What the seller asks to list (from their own bag). */
export type MarketPick = { kind: 'item'; id: string } | { kind: 'scroll'; id: string } | { kind: 'material'; lotId: string; quantity: number };

export function listingFee(price: number): number {
  return Math.max(1, Math.ceil(price * MARKET_LIMITS.feeRate));
}

export function goodsName(g: MarketGoods): string {
  if (g.kind === 'item') return itemDisplayName(g.item);
  if (g.kind === 'scroll') return `Blueprint: ${g.bp.name}`;
  return `${lotName(g)} ×${g.quantity}`;
}

export function goodsRarity(g: MarketGoods): Rarity | null {
  return g.kind === 'item' ? g.item.result.rarity : g.kind === 'scroll' ? g.bp.rarity : null;
}

export function goodsCategory(g: MarketGoods): MarketCategory {
  if (g.kind === 'scroll') return 'blueprint';
  if (g.kind === 'material') return 'material';
  const slot = equipInfo(g.item).slot;
  if (slot === 'weapon' || slot === 'offhand') return 'weapon';
  if (slot === 'tool') return 'tool';
  if (slot === 'ring' || slot === 'neck' || slot === 'cape') return 'accessory';
  return 'armor';
}

/** Take the picked goods and the listing fee from a bag. Nothing changes on failure. */
export function takeForListing(inv: InventoryState, pick: MarketPick, price: number): { ok: true; inventory: InventoryState; goods: MarketGoods; fee: number } | { ok: false; message: string } {
  if (!Number.isInteger(price) || price < MARKET_LIMITS.minPrice || price > MARKET_LIMITS.maxPrice) return { ok: false, message: `A price is ${MARKET_LIMITS.minPrice} to ${MARKET_LIMITS.maxPrice.toLocaleString('en-US')} coins.` };
  const fee = listingFee(price);
  if (inv.coins < fee) return { ok: false, message: `The listing fee is ${fee} coins.` };
  const r = takeGoods(inv, pick, 'selling it');
  if (!r.ok) return r;
  r.inventory.coins -= fee;
  return { ...r, fee };
}

/**
 * Take the picked goods out of a bag (to list them, or put them in a guild chest). `doing` finishes the refusals
 * ("Unequip it before selling it."). Nothing changes on failure.
 */
export function takeGoods(inv: InventoryState, pick: MarketPick, doing = 'selling it'): { ok: true; inventory: InventoryState; goods: MarketGoods } | { ok: false; message: string } {
  let d: InventoryState;
  let goods: MarketGoods;
  if (pick.kind === 'item') {
    const item = Object.prototype.hasOwnProperty.call(inv.items, pick.id) ? inv.items[pick.id] : undefined;
    if (!item) return { ok: false, message: 'You don’t have that item.' };
    if (inv.wear?.[pick.id]?.broken) return { ok: false, message: `Repair it at the anvil before ${doing}.` };
    const r = discardItem(inv, pick.id);
    if (!r.ok) return { ok: false, message: r.error === 'equipped' ? `Unequip it before ${doing}.` : r.error === 'last_tool' ? 'Keep at least one working tool of each kind for gathering.' : r.message };
    d = r.inventory;
    const wear = wearToCarry(inv, pick.id);
    goods = wear ? { kind: 'item', item, wear } : { kind: 'item', item };
  } else if (pick.kind === 'scroll') {
    const bp = inv.scrolls && Object.prototype.hasOwnProperty.call(inv.scrolls, pick.id) ? inv.scrolls[pick.id] : undefined;
    const r = discardScroll(inv, pick.id);
    if (!bp || !r.ok) return { ok: false, message: 'You don’t have that blueprint.' };
    d = r.inventory;
    goods = { kind: 'scroll', bp };
  } else {
    const lot = inv.lots.find((l) => l.lotId === pick.lotId);
    if (!lot) return { ok: false, message: 'You don’t have that material.' };
    if (!Number.isInteger(pick.quantity) || pick.quantity < 1 || pick.quantity > lot.quantity) return { ok: false, message: `You have ${lot.quantity} of that.` };
    d = cloneInventory(inv);
    const dl = d.lots.find((l) => l.lotId === pick.lotId)!;
    dl.quantity -= pick.quantity;
    d.lots = d.lots.filter((l) => l.quantity > 0);
    goods = { kind: 'material', materialId: lot.materialId, quantity: pick.quantity, quality: lot.quality, ...(herbsOf(lot.traits).length ? { traits: herbTraits(herbsOf(lot.traits)) } : {}) };
  }
  return { ok: true, inventory: d, goods };
}

/** Whether a bag can take these goods (blueprints have a limit). */
export function canReceive(inv: InventoryState, goods: MarketGoods[]): boolean {
  const scrolls = goods.filter((g) => g.kind === 'scroll').length;
  return Object.keys(inv.scrolls ?? {}).length + scrolls <= MAX_SCROLLS;
}

/**
 * Put goods (and coins) into a bag. Items whose id is taken arrive under a new one. Null if they don't fit. `origin`
 * is where materials came from (lots from the same place merge).
 */
export function giveGoods(inv: InventoryState, goods: MarketGoods[], coins = 0, origin = 'trading-post'): InventoryState | null {
  if (!canReceive(inv, goods)) return null;
  let d = cloneInventory(inv);
  for (const g of goods) {
    if (g.kind === 'item') {
      const arrived = arrivingItem(d, g.item);
      insertItem(d, arrived);
      applyCarriedWear(d, arrived.itemId, g.wear);
    }
    else if (g.kind === 'scroll') {
      const r = addScroll(d, g.bp);
      if (!r.ok) return null;
      d = r.inventory;
    } else {
      const r = addMaterial(d, { materialId: g.materialId, quantity: g.quantity, quality: g.quality, origin, traits: g.traits });
      if (!r.ok) return null;
      d = r.inventory;
    }
  }
  d.coins += coins;
  return d;
}

/** A material id from untrusted data. */
export function isMarketMaterial(id: unknown): id is MaterialId {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(MATERIALS, id);
}
