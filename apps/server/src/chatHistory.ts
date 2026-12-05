/**
 * Chat history (docs/chat.md, "History"): the recent world, guild and whisper lines, kept in memory so a player coming
 * into the world (after a reconnect, a reload or a new visit) is sent what was said. Say and party chat aren't kept:
 * say is for whoever is standing there, and a party ends for a player who disconnects.
 *
 * Who a line is shown to is decided as when it was said, plus: a guild's lines only from when the player joined it,
 * and nothing from a player they now ignore.
 */
import { CHAT_HISTORY, type ChatLineMsg } from '@alloy/protocol';

/** A kept line, with who said it (their character key, or `guest:<id>`) for the ignore list. */
interface Kept {
  line: ChatLineMsg & { lid: string; at: number };
  fromKey: string;
}

const isGuest = (key: string): boolean => key.startsWith('guest:');
/** The count in a line's id: the order lines were said in. */
const seq = (k: Kept): number => Number(k.line.lid.slice(k.line.lid.indexOf('.') + 1));

export class ChatHistory {
  /** Line ids are unique across restarts: this server's start, then a count. */
  private readonly boot = Date.now().toString(36);
  private n = 0;
  private world: Kept[] = [];
  private guilds = new Map<string, Kept[]>();
  /** Character key -> whispers they sent or received. */
  private whispers = new Map<string, Kept[]>();

  /** Give a line its id and time (the same object goes to its listeners and into history). */
  stamp<T extends ChatLineMsg>(line: T, now: number): T & { lid: string; at: number } {
    return Object.assign(line, { lid: `${this.boot}.${++this.n}`, at: now });
  }

  private static push(list: Kept[], k: Kept, max: number): void {
    list.push(k);
    if (list.length > max) list.splice(0, list.length - max);
  }

  keepWorld(line: ChatLineMsg & { lid: string; at: number }, fromKey: string): void {
    ChatHistory.push(this.world, { line, fromKey }, CHAT_HISTORY.world);
  }

  keepGuild(guildId: string, line: ChatLineMsg & { lid: string; at: number }, fromKey: string): void {
    let list = this.guilds.get(guildId);
    if (!list) this.guilds.set(guildId, (list = []));
    ChatHistory.push(list, { line, fromKey }, CHAT_HISTORY.guild);
  }

  /** A whisper, kept for both sides that are characters (a guest's key means nothing after this visit). */
  keepWhisper(line: ChatLineMsg & { lid: string; at: number }, fromKey: string, toKey: string): void {
    for (const key of new Set([fromKey, toKey])) {
      if (isGuest(key)) continue;
      let list = this.whispers.get(key);
      if (!list) this.whispers.set(key, (list = []));
      ChatHistory.push(list, { line, fromKey }, CHAT_HISTORY.whispers);
    }
  }

  /** A guild ended. */
  dropGuild(guildId: string): void {
    this.guilds.delete(guildId);
  }

  /** A character was deleted (a new one could be given its key). */
  dropCharacter(key: string): void {
    this.whispers.delete(key);
  }

  /**
   * What to send a player coming into the world, oldest first: world chat, their guild's chat since they joined it,
   * and their whispers. `ignoring(fromKey)` hides lines from players they ignore.
   */
  replay(who: { key: string; guild: { id: string; since: number } | null }, ignoring: (fromKey: string) => boolean): ChatLineMsg[] {
    const kept = [...this.world, ...(who.guild ? (this.guilds.get(who.guild.id) ?? []).filter((k) => k.line.at >= who.guild!.since) : []), ...(isGuest(who.key) ? [] : (this.whispers.get(who.key) ?? []))];
    return kept
      .filter((k) => k.fromKey === who.key || !ignoring(k.fromKey))
      .sort((a, b) => a.line.at - b.line.at || seq(a) - seq(b))
      .map((k) => {
        // The connection id it was said from means nothing now; whether it was this player's own line does.
        const { from: _from, ...rest } = k.line;
        return { ...rest, ...(k.fromKey === who.key ? { self: true } : {}) };
      });
  }
}
