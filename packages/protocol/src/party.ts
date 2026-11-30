/**
 * Parties (docs/parties.md): small groups the server keeps while their members are in the world.
 * Members hear party chat anywhere, see each other's health, and share kill credit nearby.
 */

export const PARTY_LIMITS = {
  maxSize: 5,
  /** How long an invite can be accepted (ms). */
  inviteMs: 60_000,
  /** Party members within this range (m) of a kill share the credit, even if they didn't hit it. */
  shareRange: 50,
} as const;

/** A party as its members see it. */
export interface PartyInfo {
  id: string;
  /** The leader's player id. */
  leader: string;
  /** In the order they joined; the leader is among them. */
  members: Array<{ id: string; name: string }>;
}

export type PartyOp =
  | { op: 'invite'; name: string }
  | { op: 'accept'; from: string }
  | { op: 'decline'; from: string }
  | { op: 'leave' }
  | { op: 'kick'; id: string }
  | { op: 'lead'; id: string };
