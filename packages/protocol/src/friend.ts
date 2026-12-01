/**
 * Friends (docs/friends.md): a lasting list of signed-in characters, kept by the server. Both sides agree: a request
 * is answered Y or N, and then each is on the other's list. Friends see each other come online.
 */

export const FRIEND_LIMITS = {
  maxFriends: 100,
  /** How long a request can be accepted (ms). */
  requestMs: 60_000,
} as const;

/** This player's friends as they see them. Friends are named by their character key (stable across sessions). */
export interface FriendsView {
  friends: Array<{ key: string; name: string; online: boolean }>;
}

export type FriendOp =
  | { op: 'add'; name: string }
  | { op: 'accept'; from: string }
  | { op: 'decline'; from: string }
  | { op: 'remove'; key: string };
