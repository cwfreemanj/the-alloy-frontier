/**
 * Progression layers (GDD 2.2, 2.3, 4.3). Weapon mastery and blacksmith mastery are
 * deliberately separate systems and must never be conflated.
 */
import { MATERIALS, isMaterialId, type WeaponFamily } from '@alloy/item-gen';
import { createAllocated, createAttributes, type AttributeLevels, type AttributeState } from './attributes';
import type { SkillBars, WeaponChoices } from './skills';

export interface ProgressionState {
  version: 1;
  adventurer: { rank: number; xp: number };
  /** Mastery per weapon family. Longsword always exists (older saves only have it). */
  weaponMastery: { longsword: { level: number; xp: number } } & Partial<Record<WeaponFamily, { level: number; xp: number }>>;
  /** Open-ended profession mastery (1-100 foundational ranks, continued growth proposed). */
  professions: { blacksmithing: { mastery: number; xp: number } } & Partial<Record<ProficiencyId, { level: number; xp: number }>>;
  /** Grow-by-use attributes. Optional: saves from before attributes have none (filled on load). */
  attributes?: AttributeState;
  /** Stat points spent per attribute. Unspent points are derived from the adventurer rank. */
  allocated?: AttributeLevels;
  /** The one skill bar of saves from before each weapon had its own (only longswords had skills). Read, never written. */
  skillBar?: Array<string | null>;
  /** Skill bars (keys 1-4) by weapon family: learned skill ids or null. A family without one has its skills in order. */
  skillBars?: SkillBars;
  /**
   * The weapon lessons chosen (skills.ts, docs/weapon-skills.md section 2): by family, the option taken at each level that
   * offers two. Optional: a level without one has the first of its two, which older saves had.
   */
  weaponChoices?: WeaponChoices;
  /** Perk chosen at each branch milestone, keyed "branch:level" (perks.ts). Optional in older saves. */
  perks?: Record<string, string>;
  /** Times each branch's perks were re-picked (the fee doubles). */
  perkRespecs?: Partial<Record<CraftBranch, number>>;
  /** The title shown above the name (titles.ts): a branch title or an honour, or null. Optional in older saves. */
  title?: string | null;
  /** Honours earned (titles.ts HONOURS: legendary and mythic contracts, epic story quests). Optional in older saves. */
  honours?: string[];
  /**
   * Item branches under the three disciplines (frontier stage 4): level and XP per branch id (BRANCHES in
   * @alloy/frontier, e.g. 'long_sword', 'ring', 'potion'). Optional: older saves start every branch at 1.
   */
  itemBranches?: Record<string, { level: number; xp: number }>;
}

export const WEAPON_MASTERY_MAX = 30;

/** Highest item branch level (frontier stage 4; MAX_LEVEL.branch in @alloy/frontier). */
export const ITEM_BRANCH_MAX = 50;
/** Item branch levels as saved: a plain object of { level 1-50, xp ≥ 0 } entries. Unknown ids are kept (newer builds). */
export function validItemBranches(v: unknown): boolean {
  if (v === undefined) return true;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const entries = Object.entries(v as Record<string, unknown>);
  if (entries.length > 64) return false;
  return entries.every(([k, e]) => {
    if (k.length < 1 || k.length > 32 || !e || typeof e !== 'object') return false;
    const { level, xp } = e as { level: unknown; xp: unknown };
    return Number.isInteger(level) && (level as number) >= 1 && (level as number) <= ITEM_BRANCH_MAX && typeof xp === 'number' && Number.isFinite(xp) && xp >= 0 && xp <= 1e6;
  });
}

/** Gathering proficiencies: improve by gathering (mining ore and ironglass, cutting ironwood, picking herbs). */
export const GATHERING_PROFICIENCIES = ['mining', 'woodcutting', 'herbalism'] as const;
export type GatheringProficiency = (typeof GATHERING_PROFICIENCIES)[number];

/**
 * The proficiency tree (docs/proficiency-tree.md, approved 2026-11-27): three crafting branches, each
 * with a gathering proficiency as its root. Smithing is blacksmithing mastery (open-ended); Crafting and
 * Alchemy have their own 1-100 level, like the gathering proficiencies.
 */
export const CRAFT_BRANCHES = ['smithing', 'crafting', 'alchemy'] as const;
export type CraftBranch = (typeof CRAFT_BRANCHES)[number];
/** Branches with their own level (Smithing uses blacksmithing mastery). */
export type LeveledBranch = Exclude<CraftBranch, 'smithing'>;
/** Everything kept in `professions` as { level, xp }. */
export type ProficiencyId = GatheringProficiency | LeveledBranch;

export const BRANCH_INFO: Record<CraftBranch, { name: string; root: GatheringProficiency; covers: string; trainedBy: string }> = {
  smithing: { name: 'Smithing', root: 'mining', covers: 'Weapons and armor', trainedBy: 'Forging at the anvil' },
  crafting: { name: 'Crafting', root: 'woodcutting', covers: 'Jewelry, capes, cosmetics and sets', trainedBy: 'Crafting at the workbench (coming with found blueprints)' },
  alchemy: { name: 'Alchemy', root: 'herbalism', covers: 'Potions, food and enchanting', trainedBy: 'Brewing' },
};
export const PROFICIENCY_NAMES: Record<ProficiencyId, string> = { mining: 'Mining', woodcutting: 'Woodcutting', herbalism: 'Herbalism', crafting: 'Crafting', alchemy: 'Alchemy' };
/** A perk choice every this many levels in a branch (the choices come in the next step). */
export const BRANCH_MILESTONE = 10;
export const nextMilestone = (level: number): number => (Math.floor(Math.max(0, level) / BRANCH_MILESTONE) + 1) * BRANCH_MILESTONE;
/** Alchemy XP per potion brewed. */
export const ALCHEMY_XP_PER_POTION = 6;
/** Potion quality added per Alchemy level above 1 (+0.4 at level 100). */
export const ALCHEMY_QUALITY_PER_LEVEL = 0.004;

/** A branch's level: blacksmithing mastery for Smithing, else the branch's own level. */
export function branchLevel(p: ProgressionState, b: CraftBranch): number {
  return b === 'smithing' ? p.professions.blacksmithing.mastery : (p.professions[b]?.level ?? 1);
}
export const PROFICIENCY_MAX = 100;
export const proficiencyXpToNext = (level: number) => 20 + 6 * level;
/** XP for one gather. */
export const GATHER_PROFICIENCY_XP = 5;
/** Extra-unit chance per level above 1 (added to the tool's). */
export const PROFICIENCY_YIELD_BONUS = 0.01;

/** Which proficiency a material trains. */
export function proficiencyFor(material: string): GatheringProficiency {
  if (material === 'ironwood') return 'woodcutting';
  if (material === 'emberleaf') return 'herbalism';
  // Frontier materials (stage 2) by kind: timber, and everything picked by hand.
  const kind = isMaterialId(material) ? MATERIALS[material].kind : null;
  if (kind === 'secondary') return 'woodcutting';
  if (kind === 'herb' || kind === 'fibre' || kind === 'food' || kind === 'hide') return 'herbalism';
  return 'mining';
}

/** Add XP to a gathering proficiency or a leveled branch, in place. Returns the levels gained. */
export function addProficiencyXp(p: ProgressionState, id: ProficiencyId, xp: number): number {
  if (!Number.isFinite(xp) || xp <= 0) return 0;
  const s = (p.professions[id] ??= { level: 1, xp: 0 });
  if (s.level >= PROFICIENCY_MAX) return 0;
  s.xp += Math.min(xp, 1000);
  let levels = 0;
  while (s.level < PROFICIENCY_MAX && s.xp >= proficiencyXpToNext(s.level)) {
    s.xp -= proficiencyXpToNext(s.level);
    s.level++;
    levels++;
  }
  if (s.level >= PROFICIENCY_MAX) s.xp = 0;
  return levels;
}

export const proficiencyLevel = (p: ProgressionState, id: ProficiencyId) => p.professions[id]?.level ?? 1;
export const ADVENTURER_RANK_MAX = 50;
/** PROTOTYPE DECISION: the player starts as an apprentice smith (mastery 10). */
export const STARTING_SMITH_MASTERY = 10;

export function createProgression(): ProgressionState {
  return {
    version: 1,
    adventurer: { rank: 1, xp: 0 },
    weaponMastery: { longsword: { level: 1, xp: 0 } },
    professions: { blacksmithing: { mastery: STARTING_SMITH_MASTERY, xp: 0 } },
    attributes: createAttributes(),
    allocated: createAllocated(),
  };
}

export const weaponXpToNext = (level: number) => 40 + 30 * level;
export const adventurerXpToNext = (rank: number) => 100 * rank;
/** Open-ended: each rank costs a little more; no hard cap. */
export const smithXpToNext = (mastery: number) => 20 + 4 * Math.max(0, mastery);

/** Small per-level weapon mastery bonus to damage (≤ +29% at 30). */
export function weaponMasteryDamageBonus(level: number): number {
  const l = Math.max(1, Math.min(WEAPON_MASTERY_MAX, Math.floor(level) || 1));
  return 0.01 * (l - 1);
}

function clone(p: ProgressionState): ProgressionState {
  return JSON.parse(JSON.stringify(p)) as ProgressionState;
}

export interface GainResult {
  state: ProgressionState;
  levelsGained: number;
}

export function addWeaponXp(p: ProgressionState, family: WeaponFamily, xp: number): GainResult {
  const s = clone(p);
  const wm = s.weaponMastery[family] ?? { level: 1, xp: 0 };
  let levels = 0;
  if (Number.isFinite(xp) && xp > 0) {
    wm.xp += xp;
    while (wm.level < WEAPON_MASTERY_MAX && wm.xp >= weaponXpToNext(wm.level)) {
      wm.xp -= weaponXpToNext(wm.level);
      wm.level++;
      levels++;
    }
    if (wm.level >= WEAPON_MASTERY_MAX) wm.xp = 0;
  }
  s.weaponMastery[family] = wm;
  return { state: s, levelsGained: levels };
}

export function addAdventurerXp(p: ProgressionState, xp: number): GainResult {
  const s = clone(p);
  let levels = 0;
  if (Number.isFinite(xp) && xp > 0) {
    s.adventurer.xp += xp;
    while (s.adventurer.rank < ADVENTURER_RANK_MAX && s.adventurer.xp >= adventurerXpToNext(s.adventurer.rank)) {
      s.adventurer.xp -= adventurerXpToNext(s.adventurer.rank);
      s.adventurer.rank++;
      levels++;
    }
  }
  return { state: s, levelsGained: levels };
}

export function addSmithXp(p: ProgressionState, xp: number): GainResult {
  const s = clone(p);
  const b = s.professions.blacksmithing;
  let levels = 0;
  if (Number.isFinite(xp) && xp > 0) {
    b.xp += Math.min(xp, 1e7);
    // Guard loop count against pathological inputs.
    let guard = 0;
    while (b.xp >= smithXpToNext(b.mastery) && guard++ < 10000) {
      b.xp -= smithXpToNext(b.mastery);
      b.mastery++;
      levels++;
    }
  }
  return { state: s, levelsGained: levels };
}

/** Blacksmith XP for a craft: masterwork rewards forging quality (meaningful production, GDD 4.3). */
export function craftXp(base: number, mode: 'quick' | 'masterwork', score: number): number {
  if (!Number.isFinite(base) || base <= 0) return 0;
  const s = Number.isFinite(score) ? Math.max(0, Math.min(1, score)) : 0;
  return Math.round(mode === 'quick' ? base : base * (0.5 + s));
}

/** Weapon mastery XP per hit; only from live, legitimate targets (no dummies, GDD 2.3). */
export function weaponXpForHit(targetKind: string, damage: number): number {
  if (targetKind === 'dummy' || !(damage > 0)) return 0;
  return Math.min(10, 1 + damage / 15);
}
