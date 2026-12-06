/**
 * Ignoring a player (docs/chat.md, "Ignoring a player"): you stop hearing from them, and their invites and requests don't
 * reach you. The server keeps the list and enforces it; signed-in players' lists are saved with their character.
 */

export const IGNORE_LIMITS = {
  maxIgnored: 100,
} as const;

/** This player's ignore list. `key` names the player (a character key, or a guest's id for this session). */
export interface IgnoreView {
  list: Array<{ key: string; name: string }>;
}

export type IgnoreOp = { op: 'add'; name: string } | { op: 'remove'; key: string };
