/**
 * Live characters of signed-in players, owned by the server.
 *
 * While a player is in the world, the server holds their character in memory, applies
 * every change with the shared rules (@alloy/session), and writes it to storage itself:
 * a few seconds after a change, and right away when the player leaves. The same character
 * object is shared if the account reconnects (or signs in on another device) before the
 * old connection is gone, so two copies never diverge.
 */
import { deserialize, serialize, type SessionData } from '@alloy/save';
import { Session, ensureNodes, newSessionData, type SessionEvent } from '@alloy/session';
import type { AccountService } from './accounts/service';
import { createHash } from 'node:crypto';

/**
 * The maker's mark a character's pieces are signed with (docs/crafting-orders.md): stable, and not the character's
 * store key, which other players never see.
 */
export const makerOf = (key: string): string => `mk_${createHash('sha256').update(`maker|${key}`).digest('hex').slice(0, 16)}`;

/**
 * Where characters are loaded from and saved to, by character key: the account id for slot 1,
 * `<accountId>~<slot>` for the others (see accounts/service.ts charKey).
 */
export interface CharacterStore {
  load(key: string): Promise<SessionData | null>;
  save(key: string, data: SessionData): Promise<void>;
  /**
   * Save several characters at once: all or none. `extra` rows (key, value; null clears one) are written in the
   * same all-or-nothing write: the trading post's listings and collection box change with the characters.
   */
  saveMany(entries: { key: string; data: SessionData }[], extra?: [string, unknown][]): Promise<void>;
}

export function accountCharacterStore(svc: AccountService, now: () => number = Date.now): CharacterStore {
  return {
    async load(key) {
      const rec = await svc.getSaveByKey(key);
      if (!rec) return null;
      const r = deserialize(rec.raw);
      if (!r.ok) throw new Error(`Stored character ${key} is invalid: ${r.reason}`);
      return r.data;
    },
    async save(key, data) {
      const t = now();
      await svc.serverPutSave(key, serialize(data, t), t);
    },
    async saveMany(entries, extra) {
      const t = now();
      await svc.serverPutSaves(entries.map((e) => ({ key: e.key, raw: serialize(e.data, t), savedAt: t })), extra);
    },
  };
}

/** In-memory store for tests. */
export class MemoryCharacterStore implements CharacterStore {
  readonly saved = new Map<string, SessionData>();
  /** Extra rows written with characters (the trading post), for tests to read. */
  readonly rows = new Map<string, unknown>();
  writes = 0;
  /** Tests: make the next joint save fail. */
  failNext = false;
  async load(id: string) {
    const d = this.saved.get(id);
    return d ? (JSON.parse(JSON.stringify(d)) as SessionData) : null;
  }
  async save(id: string, data: SessionData) {
    this.writes++;
    this.saved.set(id, JSON.parse(JSON.stringify(data)) as SessionData);
  }
  async saveMany(entries: { key: string; data: SessionData }[], extra: [string, unknown][] = []) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('test: save failed');
    }
    const copies = entries.map((e) => [e.key, JSON.parse(JSON.stringify(e.data)) as SessionData] as const);
    for (const [k, d] of copies) this.saved.set(k, d);
    for (const [k, v] of extra) this.rows.set(k, JSON.parse(JSON.stringify(v ?? null)));
  }
}

export interface LiveCharacter {
  accountId: string;
  session: Session;
  /** Changed since the last write. */
  dirty: boolean;
  changedAt: number;
  lastGatherAt: number;
  /** Events waiting to go to the client with the next 'char' message. */
  pending: SessionEvent[];
  /** A 'char' message is owed to the client. */
  due: boolean;
  lastSentAt: number;
  /**
   * A change spanning this and another character (a give) is being saved. Until it lands, this character
   * isn't written on its own, and the world server refuses its actions.
   */
  saving?: boolean;
}

/** How long a changed character waits before it is written (writes are batched). */
export const SAVE_DELAY_MS = 5000;

export class CharacterHost {
  private live = new Map<string, { c: LiveCharacter; refs: number }>();
  private writing = new Map<string, Promise<void>>();
  /** Last storage error, for logs and tests. */
  lastError: string | null = null;

  constructor(
    private store: CharacterStore,
    private now: () => number = Date.now,
  ) {}

  /** Take a reference to an account's character, loading it (or creating a new one) if needed. */
  async open(accountId: string): Promise<LiveCharacter> {
    const cur = this.live.get(accountId);
    if (cur) {
      cur.refs++;
      return cur.c;
    }
    while (this.writing.has(accountId)) await this.writing.get(accountId); // a just-closed copy may still be saving
    const again = this.live.get(accountId);
    if (again) {
      again.refs++;
      return again.c;
    }
    const data = (await this.store.load(accountId)) ?? newSessionData(this.now());
    ensureNodes(data);
    const c: LiveCharacter = { accountId, session: new Session(data), dirty: false, changedAt: 0, lastGatherAt: 0, pending: [], due: true, lastSentAt: 0 };
    const raced = this.live.get(accountId);
    if (raced) {
      raced.refs++;
      return raced.c;
    }
    this.live.set(accountId, { c, refs: 1 });
    return c;
  }

  /** Drop a reference; the last one writes the character (if changed) and unloads it. */
  release(c: LiveCharacter): void {
    const e = this.live.get(c.accountId);
    if (!e || e.c !== c) return;
    if (--e.refs > 0) return;
    this.live.delete(c.accountId);
    if (c.dirty) void this.write(c);
  }

  changed(c: LiveCharacter): void {
    if (!c.dirty) c.changedAt = this.now();
    c.dirty = true;
  }

  /** Write characters that have been changed for a while (call about once a second). */
  flushDue(delayMs = SAVE_DELAY_MS): void {
    const t = this.now();
    for (const { c } of this.live.values()) if (c.dirty && t - c.changedAt >= delayMs) void this.write(c);
  }

  /** Write everything now (shutdown). */
  async flushAll(): Promise<void> {
    for (const { c } of this.live.values()) if (c.dirty) void this.write(c);
    await Promise.all([...this.writing.values()]);
  }

  get loadedCount(): number {
    return this.live.size;
  }

  /** Is this account's character in the world right now (on any device)? */
  isLoaded(accountId: string): boolean {
    return this.live.has(accountId);
  }

  /** Resolves once any save of this account that is still being written has landed. */
  async settled(accountId: string): Promise<void> {
    await this.writing.get(accountId);
  }

  /**
   * Write several characters now, in one all-or-nothing save: for changes that span them (a scroll given
   * from one player to another). It waits for any write of theirs already under way, so it lands last.
   * Resolves true once the save has committed, false if nothing was written. Until then the characters
   * are marked `saving` and aren't written on their own, so a separate save can't land one side of the change.
   * On false the caller must undo the change on both characters (they are then saved again normally).
   */
  saveTogether(cs: LiveCharacter[], extra: [string, unknown][] = []): Promise<boolean> {
    const prev = Promise.all(cs.map((c) => this.writing.get(c.accountId) ?? Promise.resolve()));
    for (const c of cs) {
      c.dirty = false;
      c.saving = true;
    }
    const snapshot = cs.map((c) => ({ key: c.accountId, data: JSON.parse(JSON.stringify(c.session.data)) as SessionData }));
    const done: Promise<boolean> = prev
      .then(() => this.store.saveMany(snapshot, extra))
      .then(
        () => true,
        (e: unknown) => {
          this.lastError = (e as Error).message;
          console.error(`Could not save characters ${cs.map((c) => c.accountId).join(', ')} together: ${this.lastError}`);
          return false;
        },
      );
    const p: Promise<void> = done.then(() => {
      for (const c of cs) if (this.writing.get(c.accountId) === p) this.writing.delete(c.accountId);
    });
    for (const c of cs) this.writing.set(c.accountId, p);
    return done;
  }

  /**
   * Call once the caller has acted on saveTogether's result (and undone the change if it failed): the
   * characters can be written on their own again, and any that changed meanwhile, or left, are written now.
   */
  endSaving(cs: LiveCharacter[], failed: boolean): void {
    for (const c of cs) {
      c.saving = false;
      if (failed) this.changed(c);
      if (c.dirty && (failed || !this.live.has(c.accountId))) void this.write(c);
    }
  }

  private write(c: LiveCharacter): Promise<void> {
    const prev = this.writing.get(c.accountId) ?? Promise.resolve();
    if (c.saving) {
      // Written with the other side of its change, or after it (endSaving).
      c.dirty = true;
      return prev;
    }
    c.dirty = false;
    const snapshot = JSON.parse(JSON.stringify(c.session.data)) as SessionData;
    const p = prev
      .then(() => this.store.save(c.accountId, snapshot))
      .catch((e: unknown) => {
        // Keep it dirty so the next flush retries.
        this.lastError = (e as Error).message;
        c.dirty = true;
        console.error(`Could not save character ${c.accountId}: ${this.lastError}`);
      })
      .finally(() => {
        if (this.writing.get(c.accountId) === p) this.writing.delete(c.accountId);
      });
    this.writing.set(c.accountId, p);
    return p;
  }
}
