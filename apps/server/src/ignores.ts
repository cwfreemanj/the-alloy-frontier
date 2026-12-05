/**
 * Ignore lists (docs/chat.md, "Ignoring a player"), kept by the server and, for signed-in characters, saved in the same
 * key-value storage as accounts (one row, `ignores:v1`, written when a list changes). Owners and the ignored are
 * character keys; a guest is `guest:<their connection id>` and their list lasts the session.
 */
import { IGNORE_LIMITS, type IgnoreView } from '@alloy/protocol';

export const IGNORES_KEY = 'ignores:v1';

interface Ignored {
  name: string;
  since: number;
}

export interface IgnoresData {
  v: 1;
  /** Character key -> ignored player's key -> their name when ignored. */
  lists: Record<string, Record<string, Ignored>>;
}

const isGuest = (key: string): boolean => key.startsWith('guest:');

export class IgnoreBook {
  private lists = new Map<string, Map<string, Ignored>>();
  /** Saves the lists (set by the world server when there is storage). */
  persist: ((data: IgnoresData) => Promise<void>) | null = null;
  private writing: Promise<void> = Promise.resolve();

  /** Load saved lists. Returns false (and keeps none) if the data is unreadable. */
  restore(raw: unknown): boolean {
    const d = raw as IgnoresData | null;
    if (!d || d.v !== 1 || !d.lists || typeof d.lists !== 'object') return false;
    this.lists.clear();
    for (const [key, list] of Object.entries(d.lists)) {
      if (!list || typeof list !== 'object' || isGuest(key)) continue;
      const m = new Map<string, Ignored>();
      for (const [k, x] of Object.entries(list)) if (x && typeof x.name === 'string' && k !== key && !isGuest(k)) m.set(k, { name: x.name, since: Number(x.since) || 0 });
      if (m.size) this.lists.set(key, m);
    }
    return true;
  }

  /** What's saved: signed-in characters' lists, without guests (a guest's key means nothing after the session). */
  save(): IgnoresData {
    const lists: IgnoresData['lists'] = {};
    for (const [k, m] of this.lists) {
      if (isGuest(k)) continue;
      const kept = [...m.entries()].filter(([t]) => !isGuest(t));
      if (kept.length) lists[k] = Object.fromEntries(kept);
    }
    return { v: 1, lists };
  }

  private changed(owner: string): void {
    const p = this.persist;
    if (!p || isGuest(owner)) return;
    const data = JSON.parse(JSON.stringify(this.save())) as IgnoresData;
    this.writing = this.writing.then(() => p(data).catch((e: unknown) => console.error(`Could not save the ignore lists: ${(e as Error).message.split('\n')[0]}`)));
  }

  /** Wait for pending writes (tests, shutdown). */
  flush(): Promise<void> {
    return this.writing;
  }

  has(owner: string, target: string): boolean {
    return this.lists.get(owner)?.has(target) ?? false;
  }

  /** Returns an error message, or null when it's done. */
  add(owner: string, target: string, name: string, now: number): string | null {
    if (owner === target) return 'You can’t ignore yourself.';
    let m = this.lists.get(owner);
    if (m?.has(target)) return `You’re already ignoring ${name}.`;
    if ((m?.size ?? 0) >= IGNORE_LIMITS.maxIgnored) return `You can ignore at most ${IGNORE_LIMITS.maxIgnored} players.`;
    if (!m) this.lists.set(owner, (m = new Map()));
    m.set(target, { name, since: now });
    this.changed(owner);
    return null;
  }

  remove(owner: string, target: string): boolean {
    const m = this.lists.get(owner);
    if (!m?.delete(target)) return false;
    if (!m.size) this.lists.delete(owner);
    this.changed(owner);
    return true;
  }

  /** A character was deleted: its list goes, and it comes off everyone else's. */
  dropCharacter(key: string): void {
    let changed = this.lists.delete(key);
    for (const [owner, m] of this.lists) {
      if (!m.delete(key)) continue;
      changed = true;
      if (!m.size) this.lists.delete(owner);
    }
    if (changed) this.changed(key);
  }

  /**
   * A guest left: their own list goes, and they come off everyone else's (a guest who comes back is a new guest, so
   * the entry would no longer stand for anyone). Returns the owners whose lists changed.
   */
  forget(key: string): string[] {
    if (!isGuest(key)) return [];
    this.lists.delete(key);
    const changed: string[] = [];
    for (const [owner, m] of this.lists) {
      if (!m.delete(key)) continue;
      changed.push(owner);
      if (!m.size) this.lists.delete(owner);
    }
    return changed;
  }

  view(owner: string): IgnoreView {
    return { list: [...(this.lists.get(owner) ?? new Map<string, Ignored>()).entries()].map(([key, x]) => ({ key, name: x.name })).sort((a, b) => a.name.localeCompare(b.name)) };
  }
}
