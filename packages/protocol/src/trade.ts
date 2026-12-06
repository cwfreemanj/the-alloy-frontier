/** Trading (docs/trading.md): the trade window both players see. The server keeps it; see @alloy/session trade.ts. */
import type { TradeGoods, TradeOffer } from '@alloy/session';

/** One side of a trade. */
export interface TradeSide {
  id: string;
  name: string;
  offer: TradeOffer;
  /** The items and blueprints themselves, to show them. */
  goods: TradeGoods;
  accepted: boolean;
}

export interface TradeView {
  id: string;
  /** Changes whenever an offer changes: accepting names the version seen, so a late switch can't be accepted. */
  v: number;
  me: TradeSide;
  them: TradeSide;
}

export type TradeOp =
  | { op: 'request'; name: string }
  | { op: 'accept'; from: string }
  | { op: 'decline'; from: string }
  | { op: 'offer'; items: string[]; scrolls: string[]; coins: number; mats?: Array<{ lot: string; n: number }> }
  | { op: 'confirm'; v: number }
  | { op: 'cancel' };
