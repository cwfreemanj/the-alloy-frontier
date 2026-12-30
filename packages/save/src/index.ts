/**
 * Character save format shared by the browser and the server (GDD 6.11): a versioned,
 * checksummed envelope around the player's session. The server runs the same
 * validation on every upload that the game runs on load.
 */
import { validateInventory, type InventoryState } from '@alloy/crafting';
import { QUESTS, QUEST_LINE, inTodaysOrder, validHonours, validItemBranches, validSkillBars, validWeaponChoices, type ProgressionState, type QuestState } from '@alloy/game-rules';
import { hashHex, stableStringify } from '@alloy/item-gen';

export interface NodeState {
  charges: number;
  respawnAt: number;
  gathers: number;
}

/** Contracts (docs/contracts.md): the ones a character holds, with progress, and the ones turned in, on the current board. */
export interface ContractsState {
  taken: Array<{ id: string; n: number }>;
  done: string[];
}

/** A quest's state is one the game could have: a quest there is, at a step it has. */
const validQuest = (q: QuestState | undefined, id: string): boolean => !!q && q.questId === id && Number.isInteger(q.stepIndex) && q.stepIndex >= 0 && q.stepIndex <= QUESTS[id].steps.length;
/** The quests after the first (optional: older saves have none). */
export function validLaterQuests(v: unknown): boolean {
  if (v === undefined) return true;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const later = QUEST_LINE.slice(1).map((q) => q.id);
  return Object.entries(v as Record<string, QuestState>).every(([id, q]) => later.includes(id) && validQuest(q, id) && typeof q.completed === 'boolean' && !!q.progress && typeof q.progress === 'object' && Array.isArray(q.log) && q.log.length <= 100);
}
/** The bench marks read (optional): at most 64 ids. */
export const validMarks = (v: unknown): boolean => v === undefined || (Array.isArray(v) && v.length <= 64 && v.every((m) => typeof m === 'string' && m.length > 0 && m.length <= 32));

/** The Codex's gathered counts: missing, or at most 500 material ids, each a whole number from 0. */
export function validGathered(v: unknown): boolean {
  if (v === undefined) return true;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const e = Object.entries(v as Record<string, unknown>);
  return e.length <= 500 && e.every(([k, n]) => k.length <= 64 && Number.isInteger(n) && (n as number) >= 0);
}

/** Exploring (docs/pockets.md): what opens the hidden ways, and which have been looted. */
export interface ExploreState {
  /** Enemies defeated on each path, by depth: "<path>:<depth>" (e.g. "ashfall:2"). */
  kills?: Record<string, number>;
  /** The named foes defeated (their spawn ids). */
  felled?: string[];
  /** The hidden ways looted, and secret bosses' rewards claimed (ids). */
  looted?: string[];
}

/** A save's exploring is well-formed (optional: older saves have none). Sizes are capped well above what play reaches. */
export function validExplore(v: unknown): boolean {
  if (v === undefined) return true;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const e = v as Record<string, unknown>;
  if (Object.keys(e).some((k) => k !== 'kills' && k !== 'felled' && k !== 'looted')) return false;
  const ids = (a: unknown): boolean => a === undefined || (Array.isArray(a) && a.length <= 64 && a.every((x) => typeof x === 'string' && x.length > 0 && x.length <= 48));
  if (!ids(e.felled) || !ids(e.looted)) return false;
  if (e.kills === undefined) return true;
  if (!e.kills || typeof e.kills !== 'object' || Array.isArray(e.kills)) return false;
  const k = Object.entries(e.kills as Record<string, unknown>);
  return k.length <= 64 && k.every(([key, n]) => key.length > 0 && key.length <= 32 && Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 1e9);
}

/** The most reputation points a character can hold with one person (docs/reputation.md). */
export const REPUTATION_MAX = 100_000;

/** A save's reputation is well-formed (optional: older saves have none): at most 32 people, whole points. */
export function validReputation(v: unknown): boolean {
  if (v === undefined) return true;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const e = Object.entries(v as Record<string, unknown>);
  return e.length <= 32 && e.every(([k, n]) => k.length <= 32 && Number.isInteger(n) && (n as number) >= 0 && (n as number) <= REPUTATION_MAX);
}

/** A save's contracts are well-formed (optional: older saves have none). */
export function validContracts(v: unknown): boolean {
  if (v === undefined) return true;
  if (!v || typeof v !== 'object') return false;
  const c = v as ContractsState;
  const id = (x: unknown): boolean => typeof x === 'string' && x.length > 0 && x.length <= 32;
  return (
    Array.isArray(c.taken) &&
    c.taken.length <= 3 &&
    c.taken.every((t) => !!t && id(t.id) && Number.isInteger(t.n) && t.n >= 0 && t.n <= 1000) &&
    Array.isArray(c.done) &&
    c.done.length <= 16 &&
    c.done.every(id)
  );
}

export interface SessionData {
  version: 1;
  /** The character's name (shown to other players). Older saves have none. */
  name?: string;
  createdAt: number;
  playTime: number;
  /**
   * potionReadyAt: play time (s) when the next potion may be used (optional in older saves).
   * brew: the herbs still working from the last potion that had any, until when, and how long that was in all.
   */
  player: { x: number; z: number; yaw: number; health: number; potionReadyAt?: number; brew?: { herbs: string[]; until: number; of: number } };
  inventory: InventoryState;
  progression: ProgressionState;
  quest: QuestState;
  /** The quests after the first, by id (docs/bench-marks.md). Older saves have none. */
  quests?: Record<string, QuestState>;
  /** Bench marks this character has read. */
  marks?: string[];
  world: {
    wardenDefeated: boolean;
    nodes: Record<string, NodeState>;
    introSeen: boolean;
    /** Searched containers: play time when each refills, and times searched (optional in older saves). */
    containers?: Record<string, { readyAt: number; n: number }>;
    /** Blueprints bought from Bram on his current day (optional in older saves). */
    bramBought?: { day: number; ids: string[] };
  };
  /** gathered: units of each material gathered, for the Codex (stage 8). Optional: older saves have none. */
  stats: { kills: Record<string, number>; crafted: number; deaths: number; startedAt: number; completedAt: number | null; gathered?: Record<string, number> };
  /** Snapshot taken when the quest ends (for the summary screen). */
  summary: { itemId: string | null; masteryAtStart: number; weaponLevelAtStart: number } | null;
  /** The contract board (optional in older saves). */
  contracts?: ContractsState;
  /** Reputation points with each person in the world (optional in older saves; docs/reputation.md). */
  reputation?: Record<string, number>;
  /** Exploring: what opens the hidden ways, and which have been looted (optional in older saves; docs/pockets.md). */
  explore?: ExploreState;
}

export const SAVE_FORMAT = 1;

interface SaveEnvelope {
  format: number;
  savedAt: number;
  checksum: string;
  data: SessionData;
}

export type LoadResult = { ok: true; data: SessionData; source: 'primary' | 'backup' } | { ok: false; reason: string };

export function serialize(data: SessionData, now: number): string {
  const env: SaveEnvelope = { format: SAVE_FORMAT, savedAt: now, checksum: hashHex(stableStringify(data)), data };
  return JSON.stringify(env);
}

/** Migration hook: upgrade older formats here as the schema evolves. */
function migrate(env: SaveEnvelope): SaveEnvelope {
  return env;
}

export function deserialize(raw: string): LoadResult {
  let env: SaveEnvelope;
  try {
    env = JSON.parse(raw) as SaveEnvelope;
  } catch {
    return { ok: false, reason: 'Save is not valid JSON' };
  }
  if (!env || typeof env !== 'object' || typeof env.format !== 'number') return { ok: false, reason: 'Save envelope missing' };
  if (env.format > SAVE_FORMAT) return { ok: false, reason: `Save format ${env.format} is newer than this build` };
  env = migrate(env);
  const d = env.data;
  if (!d || d.version !== 1) return { ok: false, reason: 'Unsupported session version' };
  if (hashHex(stableStringify(d)) !== env.checksum) return { ok: false, reason: 'Save checksum mismatch (corrupted or edited)' };
  const inv = validateInventory(d.inventory);
  if (!inv.ok) return { ok: false, reason: `Inventory invalid: ${inv.message}` };
  if (!validQuest(d.quest, QUEST_LINE[0].id) || !validLaterQuests(d.quests) || !validMarks(d.marks)) return { ok: false, reason: 'Quest state invalid' };
  const p = d.progression;
  if (!p || !Number.isFinite(p.professions?.blacksmithing?.mastery) || !Number.isFinite(p.weaponMastery?.longsword?.level)) {
    return { ok: false, reason: 'Progression invalid' };
  }
  if (!validItemBranches(p.itemBranches)) return { ok: false, reason: 'Item branches invalid' };
  if (!validSkillBars(p.skillBars)) return { ok: false, reason: 'Skill bars invalid' };
  if (!validWeaponChoices(p.weaponChoices)) return { ok: false, reason: 'Weapon choices invalid' };
  if (!validHonours(p.honours)) return { ok: false, reason: 'Honours invalid' };
  if (!Number.isFinite(d.player?.x) || !Number.isFinite(d.player?.z)) return { ok: false, reason: 'Player position invalid' };
  if (!validContracts(d.contracts)) return { ok: false, reason: 'Contracts invalid' };
  if (!validReputation(d.reputation)) return { ok: false, reason: 'Reputation invalid' };
  if (!validGathered(d.stats?.gathered)) return { ok: false, reason: 'Gathered counts invalid' };
  if (!validExplore(d.explore)) return { ok: false, reason: 'Exploring invalid' };
  if (d.name !== undefined && (typeof d.name !== 'string' || d.name.length > 32)) return { ok: false, reason: 'Character name invalid' };
  // A step is saved as a number: one from before the first quest's steps moved is put where that step is now.
  d.quest = inTodaysOrder(QUEST_LINE[0], d.quest);
  return { ok: true, data: d, source: 'primary' };
}


/** Largest save the server accepts (bytes). Current saves are a few KB. */
export const MAX_SAVE_BYTES = 512 * 1024;

/** When the envelope was written (0 if unreadable). */
export function savedAtOf(raw: string): number {
  try {
    const t = (JSON.parse(raw) as { savedAt?: unknown }).savedAt;
    return typeof t === 'number' && Number.isFinite(t) ? t : 0;
  } catch {
    return 0;
  }
}
