/**
 * The guild chest (docs/guilds.md, "The guild chest"): each guild's shared storage, kept at Bram's stall. Any member
 * puts things in; the leader and officers take what they need, and members take a few things a day. The server holds
 * what's in it, like the trading post's listings.
 */
import type { MarketGoods, MarketPick } from '@alloy/session';

export const GUILD_CHEST_LIMITS = {
  /** Places in a chest. A material put in joins a matching one already there. */
  places: 50,
  maxCoins: 10_000_000,
  /** What a member (not an officer or the leader) may take out each day (UTC). */
  memberThings: 5,
  memberCoins: 100,
  /** Lines kept in the chest's log. */
  logLines: 40,
} as const;

export type GuildChestQuery =
  | { op: 'view' }
  | { op: 'put'; pick: MarketPick }
  | { op: 'putCoins'; amount: number }
  /** quantity: for materials, how many of the stack (all of it when left out). */
  | { op: 'take'; entry: string; quantity?: number }
  | { op: 'takeCoins'; amount: number };

export interface GuildChestEntryView {
  id: string;
  goods: MarketGoods;
  name: string;
  /** Who put it in (the latest, for a material others added to), and when. */
  by: string;
  at: number;
}

export interface GuildChestView {
  guild: string;
  coins: number;
  entries: GuildChestEntryView[];
  /** Newest first: "Ada put in Iron Ingot ×10". */
  log: Array<{ at: number; text: string }>;
  places: number;
  /** What this player may still take today; null for the leader and officers (no limit). */
  left: { things: number; coins: number } | null;
}

export interface GuildChestReply {
  id: number;
  ok: boolean;
  message?: string;
  /** The chest as it is now (null when the player can't use one). */
  chest: GuildChestView | null;
}
