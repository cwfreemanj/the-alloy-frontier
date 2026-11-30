/** The trading post (docs/trading-post.md): requests at Bram's stall and what the server answers. */
import type { MarketCategory, MarketGoods, MarketPick } from '@alloy/session';
import type { Rarity } from '@alloy/item-gen';

export type MarketQuery =
  | { op: 'browse'; text: string; category: MarketCategory | 'all'; sort: 'price' | 'new'; page: number }
  | { op: 'list'; pick: MarketPick; price: number }
  | { op: 'buy'; listing: string; price: number }
  | { op: 'cancel'; listing: string }
  | { op: 'collect' };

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

export interface MarketReply {
  id: number;
  ok: boolean;
  message?: string;
  /** A page of search results (browse). */
  page?: { listings: MarketListingView[]; total: number; page: number; pages: number };
  /** This player's own listings, and what waits in their collection box. */
  mine: MarketListingView[];
  mail: { coins: number; goods: number };
  /** Server time, to show how long listings have left. */
  now: number;
}
