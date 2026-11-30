/**
 * Guilds (docs/guilds.md): lasting groups of signed-in characters, saved by the server. Members hear guild
 * chat, see who is online, and the leader and officers run it.
 */

export const GUILD_LIMITS = {
  maxMembers: 50,
  maxGuilds: 500,
  nameMin: 3,
  nameMax: 24,
  motdMax: 200,
  /** How long an invite can be accepted (ms). */
  inviteMs: 60_000,
} as const;

export type GuildRank = 'leader' | 'officer' | 'member';

export const RANK_LABEL: Record<GuildRank, string> = { leader: 'Leader', officer: 'Officer', member: 'Member' };

/** A guild as its members see it. Members are named by their character key (stable across sessions). */
export interface GuildView {
  id: string;
  name: string;
  motd: string;
  /** This player's character key and rank. */
  me: string;
  rank: GuildRank;
  members: Array<{ key: string; name: string; rank: GuildRank; online: boolean }>;
}

export type GuildOp =
  | { op: 'create'; name: string }
  | { op: 'invite'; name: string }
  | { op: 'accept'; from: string }
  | { op: 'decline'; from: string }
  | { op: 'leave' }
  | { op: 'kick' | 'promote' | 'demote' | 'lead'; key: string }
  | { op: 'motd'; text: string }
  | { op: 'disband' };

/** A guild name as it will be shown, or null if it can't be one: letters, digits, spaces, ' and -. */
export function cleanGuildName(raw: string): string | null {
  const n = raw.replace(/\s+/g, ' ').trim();
  if (n.length < GUILD_LIMITS.nameMin || n.length > GUILD_LIMITS.nameMax) return null;
  return /^[\p{L}\p{N}][\p{L}\p{N} '-]*$/u.test(n) ? n : null;
}
