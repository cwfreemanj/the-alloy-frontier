/**
 * Chat and emotes: the rules the browser and the server share. The server decides who hears what
 * (the browser only says which channel and to whom), and shows every line as plain text.
 */

/** Channels a player can speak in. 'say' is heard nearby (with a speech bubble). */
export const CHAT_CHANNELS = ['say', 'world', 'party', 'guild', 'whisper'] as const;
export type ChatChannel = (typeof CHAT_CHANNELS)[number];

export const CHAT_LIMITS = {
  /** Longest message, in characters (after cleaning). */
  maxLength: 200,
  /** How far (m) a 'say' carries. */
  sayRange: 30,
  /** How far (m) other players see an emote. */
  emoteRange: 40,
  /** Messages and emotes in a burst, then one every refillMs. */
  burst: 5,
  refillMs: 2000,
} as const;

/**
 * Chat history (docs/chat.md, "History"): the lines the server remembers, to send a player when they come into the world,
 * so a reconnect or a reload doesn't lose what was said. Kept in memory only: a server restart starts it again.
 */
export const CHAT_HISTORY = {
  /** World chat, for everyone. */
  world: 50,
  /** Each guild's chat, from when the player joined the guild. */
  guild: 50,
  /** Each signed-in character's whispers, sent and received. */
  whispers: 30,
  /** Lines the browser keeps (it keeps them across a reload of the page, for the same character). */
  shown: 80,
} as const;

export interface EmoteDef {
  id: string;
  /** The chat line, after the player's name: "Neal waves." */
  text: string;
  label: string;
}

/** Emotes, in the order the emote menu shows them. Animations for them are chosen in the browser. */
export const EMOTES: readonly EmoteDef[] = [
  { id: 'wave', label: 'Wave', text: 'waves.' },
  { id: 'bow', label: 'Bow', text: 'bows.' },
  { id: 'cheer', label: 'Cheer', text: 'cheers!' },
  { id: 'laugh', label: 'Laugh', text: 'laughs.' },
  { id: 'dance', label: 'Dance', text: 'dances.' },
  { id: 'salute', label: 'Salute', text: 'salutes.' },
  { id: 'point', label: 'Point', text: 'points.' },
  { id: 'shrug', label: 'Shrug', text: 'shrugs.' },
  { id: 'sit', label: 'Sit', text: 'sits down.' },
  { id: 'look', label: 'Look around', text: 'looks around.' },
  // From the Universal Animation Library (14 Dec 2026), for the emote wheel.
  { id: 'talk', label: 'Chat', text: 'chats away.' },
  { id: 'kneel', label: 'Kneel', text: 'kneels.' },
  { id: 'shadowbox', label: 'Shadowbox', text: 'shadowboxes.' },
  { id: 'conjure', label: 'Conjure', text: 'conjures a little light.' },
  { id: 'torch', label: 'Raise a light', text: 'holds up a light.' },
  { id: 'crouch', label: 'Crouch', text: 'crouches low.' },
];

export function emoteDef(id: unknown): EmoteDef | null {
  return EMOTES.find((e) => e.id === id) ?? null;
}

/**
 * A message as it will be shown: control and invisible formatting characters removed, runs of
 * spaces collapsed, trimmed and cut to the limit. Empty means there is nothing to send.
 */
export function cleanChatText(raw: string): string {
  return raw
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CHAT_LIMITS.maxLength);
}

/** Flood control: a burst of messages, then one every refillMs. */
export interface ChatBucket {
  tokens: number;
  at: number;
}

export function newChatBucket(now: number): ChatBucket {
  return { tokens: CHAT_LIMITS.burst, at: now };
}

/** Takes one message from the bucket; false when the player is sending too fast. */
export function takeChatToken(b: ChatBucket, now: number): boolean {
  const refill = Math.floor((now - b.at) / CHAT_LIMITS.refillMs);
  if (refill > 0) {
    b.tokens = Math.min(CHAT_LIMITS.burst, b.tokens + refill);
    b.at += refill * CHAT_LIMITS.refillMs;
  }
  if (b.tokens >= CHAT_LIMITS.burst) b.at = now;
  if (b.tokens <= 0) return false;
  b.tokens--;
  return true;
}

/** A guest's world name ends in this; whispers find them by the name without it too. */
export const GUEST_SUFFIX = ' (guest)';

/**
 * Who a whisper is for: the player whose name matches (any case), or whose name without the guest
 * mark matches. Several players with that name: 'ambiguous'.
 */
export function findByName<T extends { name: string }>(players: Iterable<T>, wanted: string): T | 'ambiguous' | null {
  const w = wanted.trim().toLowerCase();
  if (!w) return null;
  const list = [...players];
  const exact = list.filter((p) => p.name.toLowerCase() === w);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return 'ambiguous';
  const base = list.filter((p) => p.name.toLowerCase().endsWith(GUEST_SUFFIX) && p.name.slice(0, -GUEST_SUFFIX.length).toLowerCase() === w);
  if (base.length === 1) return base[0];
  return base.length > 1 ? 'ambiguous' : null;
}
