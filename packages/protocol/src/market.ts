/**
 * The trading post (docs/trading-post.md) and its crafting orders (docs/crafting-orders.md): requests at Bram's stall
 * and what the server answers.
 */
import type { BranchId, MarketCategory, MarketGoods, MarketPick, OrderSpec } from '@alloy/session';
import type { Rarity } from '@alloy/item-gen';

export type MarketQuery =
  | { op: 'browse'; text: string; category: MarketCategory | 'all'; sort: 'price' | 'new'; page: number }
  | { op: 'list'; pick: MarketPick; price: number }
  | { op: 'buy'; listing: string; price: number }
  | { op: 'cancel'; listing: string }
  | { op: 'collect' }
  /** Crafting orders: find them, post one (the payment is held), fill one with a piece you made, or take yours down. */
  | { op: 'orders'; branch: BranchId | 'all'; sort: 'pay' | 'new'; page: number }
  | { op: 'order'; spec: OrderSpec; price: number }
  | { op: 'fill'; order: string; item: string; price: number }
  | { op: 'withdraw'; order: string };

export interface MarketListingView {
  id: string;
  seller: string;
  /** This player's own listing. */
  mine: boolean;
  price: number;
  name: string;
  rarity: Rarity | null;
  category: MarketCategory;
  goods: MarketGoods;
  expiresAt: number;
}

/** An open crafting order, as players see it. */
export interface OrderView {
  id: string;
  /** Who asked (their character's name). */
  buyer: string;
  /** This player's own order. */
  mine: boolean;
  spec: OrderSpec;
  /** What it asks for, in words ("Helm, Rare or better"). */
  name: string;
  /** What the crafter is paid. */
  price: number;
  expiresAt: number;
}

export interface MarketReply {
  id: number;
  ok: boolean;
  message?: string;
  /** A page of search results (browse). */
  page?: { listings: MarketListingView[]; total: number; page: number; pages: number };
  /** This player's own listings, and what waits in their collection box. */
  mine: MarketListingView[];
  mail: { coins: number; goods: number };
  /** A page of crafting orders (the orders request). */
  orders?: { orders: OrderView[]; total: number; page: number; pages: number };
  /** This player's own open orders. Servers from before crafting orders don't send it. */
  myOrders?: OrderView[];
  /** This player's own maker's mark (the id their pieces are signed with), to show which of them can fill an order. */
  maker?: string;
  /** Server time, to show how long listings have left. */
  now: number;
}
