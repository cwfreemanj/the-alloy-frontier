/**
 * Duels (docs/duels.md): two signed-in players agree to fight. Nothing is lost and nothing dropped: each has duel
 * health of their own, which the server keeps, and the server decides every hit from its own copy of the attacker's
 * weapon, as it does for hits on enemies.
 */

export const DUEL_LIMITS = {
  /** How close to challenge someone, and to accept (m). */
  range: 15,
  /** The ring, around the point between the two when the duel starts (m). */
  ringRadius: 14,
  /** Out of the ring this long, and the duel is lost (ms). */
  outsideMs: 3000,
  /** The countdown before the first blow (ms). */
  countdownMs: 3000,
  /** The longest a duel lasts (ms); then the one with more of their health left wins. */
  maxMs: 3 * 60_000,
  /** A challenge stands this long (ms). */
  requestMs: 30_000,
  /** Duel hits land at this share of what they'd do to an enemy: a player has far less health than most enemies. */
  damageScale: 0.5,
} as const;

export type DuelOp = { op: 'challenge'; name: string } | { op: 'accept'; from: string } | { op: 'decline'; from: string } | { op: 'yield' };

export interface DuelSide {
  id: string;
  name: string;
  hp: number;
  max: number;
}

/** A duel as one of the two sees it. */
export interface DuelView {
  id: string;
  me: DuelSide;
  them: DuelSide;
  /** The ring: centre and radius. */
  x: number;
  z: number;
  r: number;
  /** Milliseconds until the first blow may land (0 once it may), and until time runs out. */
  startsIn: number;
  endsIn: number;
  /** This player is outside the ring: milliseconds left to get back in. */
  outside?: number;
}

export type DuelEnd = 'beaten' | 'yielded' | 'left_ring' | 'left' | 'time' | 'down';

export interface DuelResult {
  /** Names; no winner for a draw. */
  winner: string | null;
  loser: string | null;
  reason: DuelEnd;
  /** Said to both, e.g. "Ada beat Bea." */
  text: string;
}

/** One hit in a duel, sent to both. `by` and `to` are player ids. */
export interface DuelHit {
  by: string;
  to: string;
  damage: number;
  crit: boolean;
  heavy: boolean;
  blocked: boolean;
  dodged: boolean;
  guardBroken: boolean;
}
