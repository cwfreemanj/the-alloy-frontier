/**
 * Records (docs/leaderboard.md; GDD v0.7, D46): a leaderboard for the prototype and testing, kept apart so it can be
 * removed or replaced. Here: what a signed-in character's records are, read from the character the server owns and
 * saves (never from what a browser says), how a record is kept (the better of what was seen and what is held now), and
 * how a board ranks the characters on it. The world server keeps the boards (apps/server/src/records.ts); the browser
 * only shows them (apps/web/src/ui/Records.ts).
 */
import { ENEMIES, WEAPON_FAMILIES, branchLevel, createProgression, type ProgressionState } from '@alloy/game-rules';
import type { WeaponFamily } from '@alloy/item-gen';
import type { SessionData } from '@alloy/save';
import { MINE_LEVELS } from '@alloy/world';

/** The boards, in the order the window lists them. */
export const RECORD_IDS = ['rank', 'mastery', 'smithing', 'crafting', 'alchemy', 'kills', 'bosses', 'made', 'masterwork', 'mine'] as const;
export type RecordId = (typeof RECORD_IDS)[number];
export const isRecordId = (v: unknown): v is RecordId => (RECORD_IDS as readonly unknown[]).includes(v);

/** How many places each board shows. */
export const RECORDS_TOP = 10;

/** The enemy types that are bosses (the elites): their kills count on "Bosses felled". */
export const BOSS_TYPES: readonly string[] = Object.keys(ENEMIES).filter((t) => ENEMIES[t].kind === 'elite');

/** What each board is called, and what it counts (the window's words). */
export const RECORDS: Record<RecordId, { name: string; counts: string }> = {
  rank: { name: 'Adventurer rank', counts: 'The highest adventurer rank. Experience towards the next rank decides a tie.' },
  mastery: { name: 'Weapon mastery', counts: 'The highest mastery of any one kind of weapon.' },
  smithing: { name: 'Smithing', counts: 'Blacksmithing mastery, from making pieces at the anvil.' },
  crafting: { name: 'Crafting', counts: 'The Crafting level, from making pieces at the workbench.' },
  alchemy: { name: 'Alchemy', counts: 'The Alchemy level, from brewing.' },
  kills: { name: 'Enemies defeated', counts: 'Every enemy defeated, bosses included.' },
  bosses: { name: 'Bosses felled', counts: 'Every boss defeated, each time it falls.' },
  made: { name: 'Pieces made', counts: 'Pieces made at the anvil and the workbench, Quick and Masterwork.' },
  masterwork: { name: 'Best Masterwork', counts: 'The best hammering of a Masterwork the character made itself. A piece sold or given away still counts.' },
  mine: { name: 'Deepest in Wheal Orla', counts: 'The deepest level of the mine the character has gone down to.' },
};

/** A record: higher is better. `tie` (higher is better) decides between equal values; `note` is shown with it. */
export interface RecordValue {
  v: number;
  tie?: number;
  note?: string;
}
export type CharacterRecords = Partial<Record<RecordId, RecordValue>>;

/** A record as the boards keep it: with when it was reached (the server's clock, ms), which decides a full tie. */
export interface HeldRecord extends RecordValue {
  at: number;
}

/** One character on the boards, by its character key (never shown), with the name it goes by. */
export interface RecordHolder {
  key: string;
  name: string;
  records: Partial<Record<RecordId, HeldRecord>>;
}

/** What a new character starts with: a record counts once it's more than this (a board of beginners tells nothing). */
const NEW_CHARACTER: ProgressionState = createProgression();
const STARTS: Record<RecordId, number> = {
  rank: NEW_CHARACTER.adventurer.rank,
  mastery: NEW_CHARACTER.weaponMastery.longsword.level,
  smithing: NEW_CHARACTER.professions.blacksmithing.mastery,
  crafting: branchLevel(NEW_CHARACTER, 'crafting'),
  alchemy: branchLevel(NEW_CHARACTER, 'alchemy'),
  kills: 0,
  bosses: 0,
  made: 0,
  masterwork: 0,
  mine: 0,
};

/** A whole number from 0, whatever was stored. */
const whole = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);
/** A 0..1 score as the forge shows it: a whole percentage. */
const percent = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) ? Math.min(100, Math.max(0, Math.round(x * 100))) : 0);

/** The most-trained weapon: its level, its experience towards the next, and its name. */
function bestWeapon(p: ProgressionState): RecordValue | undefined {
  let best: RecordValue | undefined;
  for (const [family, m] of Object.entries(p.weaponMastery)) {
    if (!m) continue;
    const r: RecordValue = { v: whole(m.level), tie: whole(m.xp), note: WEAPON_FAMILIES[family as WeaponFamily]?.name ?? family };
    if (betterRecord(r, best)) best = r;
  }
  return best;
}

/**
 * The best Masterwork among the pieces a character holds that it made itself (its maker's mark): how well the hammering
 * went (0 to 100, as the forge shows it), the piece's rating deciding a tie, and its name. The generated name, never a
 * custom one: the boards are shown to everyone.
 */
function bestMasterwork(data: SessionData, makerId: string): RecordValue | undefined {
  if (!makerId) return undefined;
  let best: RecordValue | undefined;
  for (const it of Object.values(data.inventory.items)) {
    if (it.source !== 'masterwork_forge' || it.forge?.makerId !== makerId) continue;
    const r: RecordValue = { v: percent(it.forge.forgeScore), tie: whole(it.result?.rating), note: it.displayName };
    if (betterRecord(r, best)) best = r;
  }
  return best;
}

/** Kills of the enemy types that pass `count`, from a character's kill counts. */
function killsOf(kills: Record<string, number>, count: (type: string) => boolean): number {
  let n = 0;
  for (const [type, k] of Object.entries(kills)) if (count(type)) n += whole(k);
  return n;
}

/**
 * A character's records, read from its saved data. `makerId`: its maker's mark, to find the Masterworks it made. The
 * mine's isn't in a save (the server sees it as it lets a character down: mineRecord). Records no better than a new
 * character's are left out.
 */
export function recordsOf(data: SessionData, makerId: string): CharacterRecords {
  const p = data.progression;
  const kills = data.stats?.kills ?? {};
  const all: CharacterRecords = {
    rank: { v: whole(p.adventurer.rank), tie: whole(p.adventurer.xp) },
    mastery: bestWeapon(p),
    smithing: { v: whole(p.professions.blacksmithing.mastery), tie: whole(p.professions.blacksmithing.xp) },
    crafting: { v: whole(branchLevel(p, 'crafting')), tie: whole(p.professions.crafting?.xp) },
    alchemy: { v: whole(branchLevel(p, 'alchemy')), tie: whole(p.professions.alchemy?.xp) },
    kills: { v: killsOf(kills, (t) => ENEMIES[t]?.kind !== 'dummy') },
    bosses: { v: killsOf(kills, (t) => ENEMIES[t]?.kind === 'elite') },
    made: { v: whole(data.stats?.crafted) },
    masterwork: bestMasterwork(data, makerId),
  };
  const out: CharacterRecords = {};
  for (const id of RECORD_IDS) {
    const r = all[id];
    if (r && r.v > STARTS[id]) out[id] = r;
  }
  return out;
}

/** The record for going down to a place: which level of Wheal Orla it is, from 1 (the Adit); null if it isn't one. */
export function mineRecord(place: string): RecordValue | null {
  const i = MINE_LEVELS.findIndex((p) => p.id === place);
  return i < 0 ? null : { v: i + 1 };
}

/** A level of Wheal Orla by its record (1: the Adit), as a board shows it: "The 60-Fathom Level". */
export function mineLevelName(v: number): string {
  const name = MINE_LEVELS[v - 1]?.name ?? `Level ${v}`;
  const level = name.includes(': ') ? name.slice(name.indexOf(': ') + 2) : name;
  return level.charAt(0).toUpperCase() + level.slice(1);
}

/** Is `a` better than `b` (or is there no `b`)? */
export function betterRecord(a: RecordValue, b: RecordValue | undefined): boolean {
  return !b || a.v > b.v || (a.v === b.v && (a.tie ?? 0) > (b.tie ?? 0));
}

/**
 * Fold the records a character holds now into those the boards keep for it: each keeps the better of the two (selling a
 * piece doesn't take its Masterwork off the board), with the time it was reached. Returns whether anything changed.
 */
export function mergeRecords(held: RecordHolder['records'], now: CharacterRecords, at: number): boolean {
  let changed = false;
  for (const id of RECORD_IDS) {
    const r = now[id];
    if (!r || !betterRecord(r, held[id])) continue;
    held[id] = { v: r.v, ...(r.tie ? { tie: r.tie } : {}), ...(r.note ? { note: r.note } : {}), at };
    changed = true;
  }
  return changed;
}

/** The holders of a record, best first: by value, then the tie, then who reached it first, then by name. */
export function rankBoard(holders: Iterable<RecordHolder>, id: RecordId): RecordHolder[] {
  const on = [...holders].filter((h) => h.records[id]);
  return on.sort((a, b) => {
    const x = a.records[id]!;
    const y = b.records[id]!;
    return y.v - x.v || (y.tie ?? 0) - (x.tie ?? 0) || x.at - y.at || a.name.localeCompare(b.name);
  });
}

/** A place on a board, as a player sees it. */
export interface RecordsRow {
  name: string;
  v: number;
  note?: string;
}

/** One board as a player sees it: the top ten, and the player's own place when they hold the record (1 is first). */
export interface RecordsBoardView {
  id: RecordId;
  top: RecordsRow[];
  you?: { place: number; v: number; note?: string };
}

/** The boards as a player sees them (the 'records' message), in RECORD_IDS order. */
export interface RecordsView {
  boards: RecordsBoardView[];
}

/** A ranked board as a player sees it: `you` is the asker's character key (null: a guest, who is on no board). */
export function boardView(id: RecordId, ranked: readonly RecordHolder[], you: string | null): RecordsBoardView {
  const row = (h: RecordHolder): RecordsRow => {
    const r = h.records[id]!;
    return { name: h.name, v: r.v, ...(r.note ? { note: r.note } : {}) };
  };
  const out: RecordsBoardView = { id, top: ranked.slice(0, RECORDS_TOP).map(row) };
  const i = you ? ranked.findIndex((h) => h.key === you) : -1;
  if (i >= 0) {
    const { name: _name, ...mine } = row(ranked[i]);
    out.you = { place: i + 1, ...mine };
  }
  return out;
}

/** A record's value in words, as a board shows it: a level, a count, a hammering, or a level of the mine. */
export function recordText(id: RecordId, v: number): string {
  if (id === 'masterwork') return `${v}%`;
  if (id === 'mine') return mineLevelName(v);
  return v.toLocaleString('en-US');
}

/** "1st", "2nd", "3rd", "11th", "22nd". */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
}
