/**
 * Reputation and Bram's shared stock (playtest, 2 Dec; docs/reputation.md).
 *
 * - **Reputation is each player's own, with each person in the world.** Trading with Bram (buying his goods and
 *   blueprints, selling him scrolls) raises it. It's kept on the character (`SessionData.reputation`).
 * - **Bram's blueprints are the same for everyone on a day,** in a limited number of copies for the whole world. The
 *   world server keeps the count (`ShopStock`); a guest, playing in their own browser, has the shop to themselves.
 * - **At a higher standing Bram keeps one more blueprint aside for that player each day,** and it gets better with
 *   the standing.
 *
 * All numbers are first values to tune (decision F3).
 */
import { RARITY_ORDER, generateBlueprint, type GeneratedBlueprint } from '@alloy/item-gen';
import { REPUTATION_MAX } from '@alloy/save';

/** The people a character can have a standing with. */
export const REPUTATION_NPCS = ['bram', 'orla'] as const;
export type ReputationNpc = (typeof REPUTATION_NPCS)[number];

/** Standings, from the first one up, and the points each starts at. */
export const REPUTATION_TIERS = [
  { name: 'Stranger', at: 0 },
  { name: 'Known', at: 50 },
  { name: 'Valued', at: 150 },
  { name: 'Trusted', at: 400 },
  { name: 'Friend', at: 1000 },
] as const;

/** Points: one for every this many coins traded, at least one a trade. The most a character can hold. */
export const REPUTATION_COINS_PER_POINT = 4;
export { REPUTATION_MAX };

/** A character's points with someone (0 if none). */
export const reputationOf = (rep: Record<string, number> | undefined, npc: string): number => {
  const n = rep && Object.prototype.hasOwnProperty.call(rep, npc) ? rep[npc] : 0;
  return Number.isInteger(n) && n > 0 ? n : 0;
};

/** The standing (its index in REPUTATION_TIERS) for some points. */
export function reputationTier(points: number): number {
  let t = 0;
  for (let i = 0; i < REPUTATION_TIERS.length; i++) if (points >= REPUTATION_TIERS[i].at) t = i;
  return t;
}

/** How far a character is from the next standing: points into this one, and the points the next needs (null at the top). */
export function reputationProgress(points: number): { tier: number; name: string; next: { name: string; at: number } | null } {
  const tier = reputationTier(points);
  const next = REPUTATION_TIERS[tier + 1];
  return { tier, name: REPUTATION_TIERS[tier].name, next: next ? { name: next.name, at: next.at } : null };
}

/** Points for a trade of this many coins (either way). */
export const reputationFor = (coins: number): number => (Number.isFinite(coins) && coins > 0 ? Math.max(1, Math.round(coins / REPUTATION_COINS_PER_POINT)) : 0);

/**
 * Points for selling materials to Bram: whole points only, rounded down, with no minimum. Selling one unit at a time
 * would otherwise earn a point a sale while being paid for it; rounding down means a split sale never earns more than
 * selling the lot at once.
 */
export const reputationForSale = (coins: number): number => (Number.isFinite(coins) && coins > 0 ? Math.floor(coins / REPUTATION_COINS_PER_POINT) : 0);

/** Add points (in place). Returns the standing before and after. */
export function addReputation(rep: Record<string, number>, npc: string, points: number): { before: number; after: number } {
  const was = reputationOf(rep, npc);
  const now = Math.min(REPUTATION_MAX, was + Math.max(0, Math.floor(points)));
  rep[npc] = now;
  return { before: reputationTier(was), after: reputationTier(now) };
}

// ---------------- Bram's shared stock ----------------

/** Copies of each of the day's shared blueprints, for the whole world (the trail one, then the quarry one). */
export const SHOP_COPIES = [4, 2] as const;

/**
 * How many of each shared blueprint are left today, for the whole world. The world server keeps one and saves it with
 * the world state; it starts each day afresh.
 */
export class ShopStock {
  day = -1;
  sold: number[] = [];
  /** Changed since the last save. */
  dirty = false;

  private roll(day: number): void {
    if (day !== this.day) {
      this.day = day;
      this.sold = SHOP_COPIES.map(() => 0);
    }
  }

  /** Copies of an offer left on a day. */
  left(day: number, offer: number): number {
    this.roll(day);
    return Math.max(0, (SHOP_COPIES[offer] ?? 0) - (this.sold[offer] ?? 0));
  }

  /** Take a copy (after a sale). */
  take(day: number, offer: number): void {
    this.roll(day);
    this.sold[offer] = (this.sold[offer] ?? 0) + 1;
    this.dirty = true;
  }

  /** What's left of each shared offer on a day. */
  view(day: number): number[] {
    return SHOP_COPIES.map((_, i) => this.left(day, i));
  }

  save(): { day: number; sold: number[] } {
    return { day: this.day, sold: [...this.sold] };
  }

  /** Read a saved stock (ignored if malformed). */
  restore(raw: unknown): void {
    const r = raw as { day?: unknown; sold?: unknown } | null;
    if (!r || !Number.isInteger(r.day) || !Array.isArray(r.sold) || r.sold.length > SHOP_COPIES.length || !r.sold.every((n) => Number.isInteger(n) && n >= 0 && n <= 1000)) return;
    this.day = r.day as number;
    this.sold = SHOP_COPIES.map((_, i) => (r.sold as number[])[i] ?? 0);
  }
}

/**
 * The blueprint Bram keeps aside for one character on a day, at a standing (Known and up; null below). Better with the
 * standing: a higher level, the foundry's designs from Trusted, and the rarest of one more roll for each standing.
 */
export function favouredBlueprint(character: string, day: number, tier: number, slot = 0): GeneratedBlueprint | null {
  if (tier < 1) return null;
  const level = 2 + 2 * tier;
  const area = tier >= 3 ? 'foundry' : 'quarry';
  let best: GeneratedBlueprint | null = null;
  // The first slot keeps its old seeds, so the blueprint a player saw kept aside today stays the same.
  const tag = slot ? `favour${slot + 1}` : 'favour';
  for (let roll = 0; roll <= tier; roll++) {
    const bp = generateBlueprint(`shop:bram:${tag}:${character}:${day}:${roll}`, { area, source: 'trade', sourceId: 'bram', level });
    if (!best || RARITY_ORDER.indexOf(bp.rarity) > RARITY_ORDER.indexOf(best.rarity) || (bp.rarity === best.rarity && bp.worth > best.worth)) best = bp;
  }
  return best;
}

/**
 * Every blueprint Bram keeps aside for one character on a day (playtest 3 Dec: his shop grows with the standing): one
 * from Known, a second from Trusted.
 */
export function favouredBlueprints(character: string, day: number, tier: number): GeneratedBlueprint[] {
  const out: GeneratedBlueprint[] = [];
  for (let slot = 0; slot < (tier >= 3 ? 2 : tier >= 1 ? 1 : 0); slot++) {
    const bp = favouredBlueprint(character, day, tier, slot);
    if (bp) out.push(bp);
  }
  return out;
}

/** What Bram asks for the blueprint he kept aside: less than his shop price (a friend's price). */
export const FAVOUR_MARKUP = 1.5;

// ---------------- Orla's standing ----------------

/**
 * What Orla takes off her repairs and perk re-picks at each standing (Stranger … Friend). Paying her for either raises
 * the standing, a point for every 4 coins, like trading with Bram.
 */
export const ORLA_DISCOUNT = [0, 0.05, 0.1, 0.15, 0.2] as const;
export const orlaDiscount = (tier: number): number => ORLA_DISCOUNT[Math.max(0, Math.min(ORLA_DISCOUNT.length - 1, tier))];
/** A price after a discount: rounded, and never below one coin. */
export const discounted = (coins: number, discount: number): number => Math.max(1, Math.round(coins * (1 - discount)));
