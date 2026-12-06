/**
 * Crafting orders (docs/crafting-orders.md, roadmap item 9): a player asks for a piece ("make me a helm, Rare or
 * better, rating 40 or more") and puts up the payment, which the trading post holds. A crafter who makes one hands it
 * over at Bram's stall and is paid at once; the piece waits in the asker's collection box. Only a piece's own maker
 * can fill an order with it, and the maker's mark says who that is.
 *
 * These are the rules both sides use: the server checks every request with them, and the browser shows them.
 */
import { BRANCHES } from '@alloy/frontier';
import { RARITY_LABEL, RARITY_ORDER, blueprintOf, rarityIndex, type ItemInstance, type Rarity } from '@alloy/item-gen';
import { slotOf, type InventoryState } from '@alloy/crafting';
import { branchOf, type BranchId } from './branches';
import { durabilityOf, maxDurabilityOf } from './durability';
import { takeGoods, type MarketGoods } from './market';
import { PLAYER_ID } from './session';

export const ORDER_LIMITS = {
  /** Open orders per character. */
  perBuyer: 10,
  /** All open orders. */
  total: 1000,
  minPrice: 1,
  maxPrice: 1_000_000,
  /** The posting fee: a share of the payment, paid when posting and not returned, like a listing's. */
  feeRate: 0.02,
  /** How long an order stays up (ms). Unfilled, the payment goes back to the asker's collection box. */
  durationMs: 7 * 24 * 60 * 60 * 1000,
  maxRating: 10_000,
  pageSize: 30,
} as const;

/** What an order asks for. */
export interface OrderSpec {
  /** The kind of piece: an item branch (Helm, Long sword, Rings…). */
  branch: BranchId;
  /** At least this rare. */
  rarity: Rarity;
  /** At least this rating (0: any). */
  rating: number;
}

/** The kinds of piece that can be ordered: Smithing's and Crafting's. Alchemy makes materials, not pieces. */
export const ORDERABLE: ReadonlyArray<{ id: BranchId; label: string; discipline: 'smithing' | 'crafting' }> = Object.entries(BRANCHES)
  .filter(([, b]) => b.tree === 'smithing' || b.tree === 'crafting')
  .map(([id, b]) => ({ id: id as BranchId, label: b.label, discipline: b.tree as 'smithing' | 'crafting' }));
const ORDERABLE_IDS = new Set<string>(ORDERABLE.map((o) => o.id));

export const isOrderable = (branch: unknown): branch is BranchId => typeof branch === 'string' && ORDERABLE_IDS.has(branch);

/** A spec from untrusted data, or null. */
export function validOrderSpec(v: unknown): OrderSpec | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (!isOrderable(o.branch) || !(RARITY_ORDER as readonly unknown[]).includes(o.rarity)) return null;
  if (!Number.isInteger(o.rating) || (o.rating as number) < 0 || (o.rating as number) > ORDER_LIMITS.maxRating) return null;
  return { branch: o.branch, rarity: o.rarity as Rarity, rating: o.rating as number };
}

export function orderFee(price: number): number {
  return Math.max(1, Math.ceil(price * ORDER_LIMITS.feeRate));
}

/** "Helm, Rare or better, rating 40 or more". */
export function orderName(spec: OrderSpec): string {
  const kind = BRANCHES[spec.branch]?.label ?? spec.branch;
  const rarity = spec.rarity === 'common' ? '' : `, ${RARITY_LABEL[spec.rarity]}${spec.rarity === 'mythic' ? '' : ' or better'}`;
  return `${kind}${rarity}${spec.rating > 0 ? `, rating ${spec.rating} or more` : ''}`;
}

/**
 * The maker's mark: who made a piece, as others see it. Null for a piece signed as "You" (made in a browser, or in the
 * world before the mark came in), which says nothing about who that was.
 */
export function makerMark(item: Pick<ItemInstance, 'forge'>): string | null {
  const f = item.forge;
  return f && typeof f.makerName === 'string' && f.makerId !== PLAYER_ID && f.makerName ? f.makerName : null;
}

/** Why a piece doesn't answer an order (null: it does). Who made it is checked separately. */
export function orderMisfit(spec: OrderSpec, item: ItemInstance): string | null {
  const bp = blueprintOf(item);
  if (!bp || branchOf(bp) !== spec.branch) return `The order is for ${(BRANCHES[spec.branch]?.label ?? spec.branch).toLowerCase()}.`;
  if (rarityIndex(item.result.rarity) < rarityIndex(spec.rarity)) return `The order asks for ${RARITY_LABEL[spec.rarity]} or better.`;
  if (item.result.rating < spec.rating) return `The order asks for a rating of ${spec.rating} or more.`;
  return null;
}

/** Why this character can't hand this piece over for an order (null: they can). `maker` is their own mark's id. */
export function fillRefusal(inv: InventoryState, spec: OrderSpec, item: ItemInstance, maker: string): string | null {
  if (item.forge?.makerId !== maker) return 'Only a piece you made can fill an order.';
  const misfit = orderMisfit(spec, item);
  if (misfit) return misfit;
  const d = durabilityOf(inv, item);
  if (d.broken || d.cur < d.max || d.max < maxDurabilityOf(item)) return 'An order is for a new piece: this one has been used.';
  return null;
}

/** Take the payment and the posting fee from a bag. Nothing changes on failure. */
export function takeForOrder(inv: InventoryState, price: number): { ok: true; inventory: InventoryState; fee: number } | { ok: false; message: string } {
  if (!Number.isInteger(price) || price < ORDER_LIMITS.minPrice || price > ORDER_LIMITS.maxPrice) return { ok: false, message: `A payment is ${ORDER_LIMITS.minPrice} to ${ORDER_LIMITS.maxPrice.toLocaleString('en-US')} coins.` };
  const fee = orderFee(price);
  if (inv.coins < price + fee) return { ok: false, message: `You need ${(price + fee).toLocaleString('en-US')} coins: the payment and a ${fee} coin fee.` };
  return { ok: true, inventory: { ...inv, coins: inv.coins - price - fee }, fee };
}

/**
 * Take a piece out of the crafter's bag to fill an order, and pay them. Nothing changes on failure. Unequipped, not
 * broken, and not their last tool of a kind, as for selling.
 */
export function takeForFill(inv: InventoryState, itemId: string, spec: OrderSpec, maker: string, price: number): { ok: true; inventory: InventoryState; goods: Extract<MarketGoods, { kind: 'item' }> } | { ok: false; message: string } {
  const item = Object.prototype.hasOwnProperty.call(inv.items, itemId) ? inv.items[itemId] : undefined;
  if (!item) return { ok: false, message: 'You don’t have that piece.' };
  const why = fillRefusal(inv, spec, item, maker);
  if (why) return { ok: false, message: why };
  const r = takeGoods(inv, { kind: 'item', id: itemId }, 'handing it over');
  if (!r.ok) return r;
  r.inventory.coins += price;
  return { ok: true, inventory: r.inventory, goods: r.goods as Extract<MarketGoods, { kind: 'item' }> };
}

/** The pieces in a bag that could fill this order (made by `maker`, unequipped and as new). */
export function piecesFor(inv: InventoryState, spec: OrderSpec, maker: string): ItemInstance[] {
  return inv.itemOrder.map((id) => inv.items[id]).filter((it): it is ItemInstance => !!it && !slotOf(inv, it.itemId) && !fillRefusal(inv, spec, it, maker));
}
