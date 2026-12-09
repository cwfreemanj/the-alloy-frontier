/**
 * Records (docs/leaderboard.md; GDD v0.7, D46): the leaderboard, for the prototype and testing, kept apart so it can be
 * removed or replaced. docs/leaderboard.md lists every line that wires it in.
 *
 * The boards are read from signed-in characters as the server loads and saves them (recordingStore), never from what a
 * browser says. One record isn't in a save: the deepest level of Wheal Orla, seen as the server lets a character down
 * (reached). Each record keeps the best the boards have seen (the rules: records.ts in @alloy/session). Guests are on no
 * board. The boards are one row of storage, written every so often while they change, and on shutdown.
 */
import type { SessionData } from '@alloy/save';
import { RECORD_IDS, boardView, isRecordId, mergeRecords, mineRecord, rankBoard, recordsOf, type CharacterRecords, type RecordHolder, type RecordId, type RecordsView } from '@alloy/session';
import { makerOf, type CharacterStore, type LiveCharacter } from './characters';

/** The storage row the boards are kept in. */
export const RECORDS_KEY = 'records';
/** How often changed boards are written (ms): records change with every save of a character in the world. */
export const RECORDS_SAVE_EVERY_MS = 30_000;
/** The most characters kept (under 600 bytes each): past it, the one seen longest ago comes off. */
export const RECORDS_MAX_HOLDERS = 1000;
/** A player is answered at most this often (ms): an answer is a few kilobytes. */
export const RECORDS_ASK_EVERY_MS = 1000;

interface Holder extends RecordHolder {
  /** When the boards last read this character (ms). */
  seen: number;
}

export interface RecordsData {
  v: 1;
  holders: Holder[];
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A holder as stored, or null if it isn't one. Records that aren't well-formed are dropped. */
function readHolder(raw: unknown): Holder | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.key !== 'string' || !o.key || o.key.length > 128 || typeof o.name !== 'string' || !o.name || o.name.length > 32) return null;
  const records: Holder['records'] = {};
  if (o.records && typeof o.records === 'object') {
    for (const [id, r] of Object.entries(o.records as Record<string, unknown>)) {
      if (!isRecordId(id) || !r || typeof r !== 'object') continue;
      const x = r as Record<string, unknown>;
      if (!finite(x.v) || !finite(x.at) || (x.tie !== undefined && !finite(x.tie)) || (x.note !== undefined && (typeof x.note !== 'string' || x.note.length > 80))) continue;
      records[id] = { v: x.v, at: x.at, ...(x.tie !== undefined ? { tie: x.tie as number } : {}), ...(x.note !== undefined ? { note: x.note as string } : {}) };
    }
  }
  return { key: o.key, name: o.name, records, seen: finite(o.seen) ? o.seen : 0 };
}

export class RecordBook {
  private holders = new Map<string, Holder>();
  /** The boards, ranked (null: something changed since they were). */
  private ranked: Record<RecordId, RecordHolder[]> | null = null;
  /** When each player (by connection) was last answered. */
  private answered = new Map<string, number>();
  /** Changed since the last write. */
  private dirty = false;
  private writing: Promise<void> = Promise.resolve();
  /** Writes the boards (set by the world server when there is storage). */
  persist: ((data: RecordsData) => Promise<void>) | null = null;

  constructor(private now: () => number = () => Date.now()) {}

  /** Load saved boards. Returns false (and keeps what it has) if the data is unreadable; bad entries are skipped. */
  restore(raw: unknown): boolean {
    const d = raw as RecordsData | null;
    if (!d || typeof d !== 'object' || d.v !== 1 || !Array.isArray(d.holders)) return false;
    this.holders.clear();
    for (const h of d.holders) {
      const held = readHolder(h);
      if (held) this.holders.set(held.key, held);
    }
    while (this.holders.size > RECORDS_MAX_HOLDERS) this.dropOldest();
    this.ranked = null;
    return true;
  }

  save(): RecordsData {
    return { v: 1, holders: JSON.parse(JSON.stringify([...this.holders.values()])) as Holder[] };
  }

  /** How many characters are on the boards (on any of them). */
  get size(): number {
    return this.holders.size;
  }

  /** A signed-in character as the server loads or saves it: its store key and data. One without a name waits for one. */
  observe(key: string, data: SessionData): void {
    if (data.name) this.hold(key, data.name, recordsOf(data, makerOf(key)));
  }

  /** A signed-in character has been let down to a place: a level of Wheal Orla is a record. */
  reached(c: LiveCharacter, place: string): void {
    const r = mineRecord(place);
    const name = c.session.data.name;
    if (r && name) this.hold(c.accountId, name, { mine: r });
  }

  /** A deleted character comes off the boards. */
  forget(key: string): void {
    if (this.holders.delete(key)) this.changed();
  }

  private hold(key: string, name: string, records: CharacterRecords): void {
    const t = this.now();
    let h = this.holders.get(key);
    const added = !h;
    if (!h) {
      if (this.holders.size >= RECORDS_MAX_HOLDERS) this.dropOldest();
      h = { key, name, records: {}, seen: t };
      this.holders.set(key, h);
    }
    h.seen = t;
    const renamed = h.name !== name;
    h.name = name;
    if (mergeRecords(h.records, records, t) || added || renamed) this.changed();
  }

  private dropOldest(): void {
    let oldest: Holder | null = null;
    for (const h of this.holders.values()) if (!oldest || h.seen < oldest.seen) oldest = h;
    if (oldest) this.holders.delete(oldest.key);
  }

  private changed(): void {
    this.ranked = null;
    this.dirty = true;
  }

  /**
   * The boards for one player: `asker` is their connection, `key` their character's store key (null: a guest, who is on
   * no board). Null if they asked again too soon.
   */
  view(asker: string, key: string | null): RecordsView | null {
    const t = this.now();
    const last = this.answered.get(asker);
    if (last !== undefined && t - last < RECORDS_ASK_EVERY_MS) return null;
    this.answered.set(asker, t);
    if (this.answered.size > 1000) for (const [k, at] of this.answered) if (t - at >= RECORDS_ASK_EVERY_MS) this.answered.delete(k);
    const ranked = (this.ranked ??= Object.fromEntries(RECORD_IDS.map((id) => [id, rankBoard(this.holders.values(), id)])) as Record<RecordId, RecordHolder[]>);
    return { boards: RECORD_IDS.map((id) => boardView(id, ranked[id], key)) };
  }

  /** Write the boards if they changed since the last write. In order; a failed write is logged and tried again next time. */
  write(): Promise<void> {
    const p = this.persist;
    if (!p || !this.dirty) return this.writing;
    this.dirty = false;
    const data = this.save();
    this.writing = this.writing.then(() =>
      p(data).catch((e: unknown) => {
        this.dirty = true;
        console.error(`Could not save the records: ${String((e as Error).message).split('\n')[0]}`);
      }),
    );
    return this.writing;
  }
}

/** A character store that shows the boards every signed-in character it loads, and every one it has saved. */
export function recordingStore(store: CharacterStore, book: RecordBook): CharacterStore {
  return {
    async load(key) {
      const data = await store.load(key);
      if (data) book.observe(key, data);
      return data;
    },
    async save(key, data) {
      await store.save(key, data);
      book.observe(key, data);
    },
    async saveMany(entries, extra) {
      await store.saveMany(entries, extra);
      for (const e of entries) book.observe(e.key, e.data);
    },
  };
}
