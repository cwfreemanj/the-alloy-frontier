/**
 * Looking for a group (docs/parties.md, "Looking for a group"): players, or a party's leader for the party, say they want
 * company and what for. Everyone in the world sees the list, wherever they are.
 */

/** What a group is wanted for (a fixed list: nothing typed, so nothing to moderate). */
export const LFG_WHAT = ['depths', 'boss', 'contracts', 'quest', 'any'] as const;
export type LfgWhat = (typeof LFG_WHAT)[number];

export const LFG_NAMES: Record<LfgWhat, string> = {
  depths: 'The Foundry Depths',
  boss: 'A path’s boss',
  contracts: 'Contracts',
  quest: 'The quest',
  any: 'Anything',
};

export const LFG_LIMITS = {
  /** A listing lasts this long (ms) unless it's renewed. */
  listMs: 30 * 60_000,
} as const;

/** One listing, as everyone sees it. */
export interface LfgEntry {
  /** The player listed (a party's leader, for a party). */
  id: string;
  name: string;
  what: LfgWhat;
  /** Adventurer rank (signed-in players; a guest's lives in their browser). */
  rank: number | null;
  /** 1 alone, or the party's size. */
  size: number;
}

export type LfgOp = { op: 'list'; what: LfgWhat } | { op: 'clear' } | { op: 'ask'; id: string };

export const isLfgWhat = (v: unknown): v is LfgWhat => typeof v === 'string' && (LFG_WHAT as readonly string[]).includes(v);
