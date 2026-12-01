/**
 * Friends (docs/friends.md), kept by the server and saved in the same key-value storage as accounts (one row,
 * `friends:v1`, written when a list changes). Friends are character keys (the account id for slot 1,
 * `<accountId>~<slot>` for others). Friendship is mutual: accepting a request puts each on the other's list, and
 * removing a friend takes both off.
 */
import { FRIEND_LIMITS, type FriendsView } from '@alloy/protocol';

export const FRIENDS_KEY = 'friends:v1';

interface Friend {
  name: string;
  since: number;
}

export interface FriendsData {
  v: 1;
  /** Character key -> friend's character key -> what we know of them. */
  lists: Record<string, Record<string, Friend>>;
}

export class FriendBook {
  private lists = new Map<string, Map<string, Friend>>();
  /** Requests: asked character key -> asking character key -> asker's name and expiry. */
  private requests = new Map<string, Map<string, { name: string; until: number }>>();
  /** Saves the lists (set by the world server when there is storage). */
  persist: ((data: FriendsData) => Promise<void>) | null = null;
  private writing: Promise<void> = Promise.resolve();

  /** Load saved lists. Returns false (and keeps none) if the data is unreadable. */
  restore(raw: unknown): boolean {
    const d = raw as FriendsData | null;
    if (!d || d.v !== 1 || !d.lists || typeof d.lists !== 'object') return false;
    this.lists.clear();
    for (const [key, list] of Object.entries(d.lists)) {
      if (!list || typeof list !== 'object') continue;
      const m = new Map<string, Friend>();
      for (const [k, f] of Object.entries(list)) if (f && typeof f.name === 'string' && k !== key) m.set(k, { name: f.name, since: Number(f.since) || 0 });
      if (m.size) this.lists.set(key, m);
    }
    return true;
  }

  save(): FriendsData {
    const lists: FriendsData['lists'] = {};
    for (const [k, m] of this.lists) if (m.size) lists[k] = Object.fromEntries(m);
    return { v: 1, lists };
  }

  /** Write the lists (in order; a failed write is logged and the next change writes everything again). */
  private changed(): void {
    const p = this.persist;
    if (!p) return;
    const data = JSON.parse(JSON.stringify(this.save())) as FriendsData;
    this.writing = this.writing.then(() => p(data).catch((e: unknown) => console.error(`Could not save the friends lists: ${(e as Error).message.split('\n')[0]}`)));
  }

  /** Wait for pending writes (tests, shutdown). */
  flush(): Promise<void> {
    return this.writing;
  }

  /** Character keys of this character's friends. */
  keys(key: string): string[] {
    return [...(this.lists.get(key)?.keys() ?? [])];
  }

  isFriend(a: string, b: string): boolean {
    return this.lists.get(a)?.has(b) ?? false;
  }

  view(key: string, online: (key: string) => boolean): FriendsView {
    const friends = [...(this.lists.get(key) ?? new Map<string, Friend>()).entries()]
      .map(([k, f]) => ({ key: k, name: f.name, online: online(k) }))
      .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
    return { friends };
  }

  /** A character came into the world: its friends' lists show its current name. Returns the keys that changed. */
  touch(key: string, name: string): string[] {
    const changed: string[] = [];
    for (const k of this.keys(key)) {
      const f = this.lists.get(k)?.get(key);
      if (f && f.name !== name) {
        f.name = name;
        changed.push(k);
      }
    }
    if (changed.length) this.changed();
    return changed;
  }

  /** Ask to be friends. Returns an error, or null (the request is waiting for an answer). */
  request(fromKey: string, fromName: string, toKey: string, now: number): string | null {
    if (fromKey === toKey) return 'You can’t add yourself.';
    if (this.isFriend(fromKey, toKey)) return 'already';
    if ((this.lists.get(fromKey)?.size ?? 0) >= FRIEND_LIMITS.maxFriends) return `Your friends list is full (${FRIEND_LIMITS.maxFriends}).`;
    // They asked us first: asking back is the same as accepting.
    if (this.requests.get(fromKey)?.has(toKey)) return 'mutual';
    let m = this.requests.get(toKey);
    if (!m) this.requests.set(toKey, (m = new Map()));
    m.set(fromKey, { name: fromName, until: now + FRIEND_LIMITS.requestMs });
    return null;
  }

  /** Accept a request: each goes on the other's list. */
  accept(toKey: string, toName: string, fromKey: string, fromName: string, now: number): { error: string } | { ok: true } {
    const req = this.requests.get(toKey)?.get(fromKey);
    this.requests.get(toKey)?.delete(fromKey);
    if (!req || now > req.until) return { error: 'That friend request has expired.' };
    if (this.isFriend(toKey, fromKey)) return { ok: true };
    for (const k of [toKey, fromKey]) if ((this.lists.get(k)?.size ?? 0) >= FRIEND_LIMITS.maxFriends) return { error: k === toKey ? `Your friends list is full (${FRIEND_LIMITS.maxFriends}).` : `${fromName}’s friends list is full.` };
    this.link(toKey, fromKey, fromName, now);
    this.link(fromKey, toKey, toName, now);
    // Any request the other way is answered too.
    this.requests.get(fromKey)?.delete(toKey);
    this.changed();
    return { ok: true };
  }

  decline(toKey: string, fromKey: string): boolean {
    return this.requests.get(toKey)?.delete(fromKey) ?? false;
  }

  /** Remove a friend: each comes off the other's list. Returns their name, or null if they weren't a friend. */
  remove(key: string, other: string): string | null {
    const f = this.lists.get(key)?.get(other);
    if (!f) return null;
    this.unlink(key, other);
    this.unlink(other, key);
    this.changed();
    return f.name;
  }

  /** A character was deleted: it comes off every list. Returns the keys whose lists changed. */
  forget(key: string): string[] {
    const had = this.keys(key);
    for (const k of had) this.unlink(k, key);
    this.lists.delete(key);
    this.requests.delete(key);
    for (const m of this.requests.values()) m.delete(key);
    if (had.length) this.changed();
    return had;
  }

  private link(key: string, other: string, name: string, now: number): void {
    let m = this.lists.get(key);
    if (!m) this.lists.set(key, (m = new Map()));
    m.set(other, { name, since: now });
  }

  private unlink(key: string, other: string): void {
    const m = this.lists.get(key);
    m?.delete(other);
    if (m && !m.size) this.lists.delete(key);
  }
}
