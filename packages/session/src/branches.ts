/**
 * Item branches (frontier stage 4, docs/frontier-stage-4.md): per-item tracks under the three disciplines
 * (Smithing, Crafting, Alchemy). Making an item trains its branch quickly; the discipline still grows from
 * everything in it, as before. A found blueprint needs both: the discipline level it already asked for, and the
 * branch level for its rarity (Uncommon 3, Rare 8, Epic 15, Legendary 25, Mythic 35). Basics need no branch level.
 *
 * The branch table, XP curve and rarity levels come from the workshop design (@alloy/frontier). This file only
 * maps the game's blueprints onto it and keeps the levels in `progression.itemBranches`.
 */
import { BRANCHES, MAX_LEVEL, RARITY, RIDX, xpToNext, type RarityId } from '@alloy/frontier';
import type { ProgressionState } from '@alloy/game-rules';
export { validItemBranches, ITEM_BRANCH_MAX } from '@alloy/game-rules';
import type { BlueprintDefinition, Rarity } from '@alloy/item-gen';

export type BranchId = keyof typeof BRANCHES & string;
export type Discipline = 'smithing' | 'crafting' | 'alchemy';
export const BRANCH_MAX = MAX_LEVEL.branch;

/** Branch XP is the craft's discipline XP times this: branches level faster than their discipline. */
export const BRANCH_XP_SCALE = 1.5;
/** Branch XP per potion brewed (the Potions and Elixirs branches). */
export const BRANCH_XP_PER_BREW = 9;

/** The game's brews and the branch each trains. */
export const BREW_BRANCH: Record<string, BranchId> = { healing_salve: 'potion', stamina_tonic: 'elixir' };

/** The item branch a blueprint trains, or null if it trains none (starter gear can't be made). */
export function branchOf(bp: Pick<BlueprintDefinition, 'family' | 'branch' | 'itemBranch' | 'equip'>): BranchId | null {
  if (bp.itemBranch) return bp.itemBranch in BRANCHES ? (bp.itemBranch as BranchId) : null;
  const crafting = bp.branch === 'crafting';
  switch (bp.family) {
    case 'longsword':
      return 'long_sword';
    case 'mace':
      return 'mace';
    // Playtest 3 Dec: the other weapon families each train their own branch.
    case 'shortsword':
      return 'short_sword';
    case 'greatsword':
      return 'greatsword';
    case 'dagger':
      return 'dagger';
    case 'axe':
      return 'axe';
    case 'staff':
      return 'staff';
    case 'bow':
      return 'bow';
    case 'shield':
      return 'shield';
    case 'helmet':
      return crafting ? 'hat' : 'helm';
    case 'chest':
      return crafting ? 'garment' : 'plate';
    case 'legs':
      return crafting ? 'trousers' : 'platelegs';
    case 'shoulders':
      return 'pauldrons';
    case 'gloves':
      return crafting ? 'leather' : 'gauntlets';
    case 'boots':
      return crafting ? 'boots' : 'sabatons';
    case 'cape':
      return 'cape';
    case 'ring':
      return 'ring';
    case 'necklace':
      return 'necklace';
    case 'tool': {
      const kind = bp.equip?.tool?.kind;
      if (kind === 'herbalism') return 'sickles';
      if (crafting) return 'toolmaking';
      return kind === 'woodcutting' ? 'woodaxes' : 'pickaxes';
    }
    default:
      return null;
  }
}

export const branchDiscipline = (id: BranchId): Discipline => BRANCHES[id].tree;
export const branchLabel = (id: string): string => BRANCHES[id]?.label ?? id;

export function itemBranchLevel(p: ProgressionState, id: string): number {
  return p.itemBranches?.[id]?.level ?? 1;
}

/** Add branch XP in place. Returns the levels reached (empty if none). */
export function addBranchXp(p: ProgressionState, id: BranchId, xp: number): number[] {
  if (!(id in BRANCHES) || !Number.isFinite(xp) || xp <= 0) return [];
  const all = (p.itemBranches ??= {});
  const b = (all[id] ??= { level: 1, xp: 0 });
  if (b.level >= BRANCH_MAX) return [];
  b.xp += Math.min(Math.round(xp), 10_000);
  const ups: number[] = [];
  while (b.level < BRANCH_MAX && b.xp >= xpToNext.branch(b.level)) {
    b.xp -= xpToNext.branch(b.level);
    b.level++;
    ups.push(b.level);
  }
  if (b.level >= BRANCH_MAX) b.xp = 0;
  return ups;
}

/** The branch level a blueprint of this rarity needs (Common 0: everyone can make the basics). */
export const branchLevelFor = (rarity: Rarity): number => RARITY[RIDX[rarity as RarityId] ?? 0].branchLevel;

/** What unlocks at a branch level: the rarity of designs it opens (the rest of the design's list comes later). */
export function branchMilestones(): { level: number; text: string; rarity: Rarity }[] {
  return RARITY.slice(1).map((r) => ({ level: r.branchLevel, text: `${r.label} designs`, rarity: r.id as Rarity }));
}
export function nextBranchMilestone(level: number): { level: number; text: string } | null {
  return branchMilestones().find((m) => m.level > level) ?? null;
}

/**
 * Whether this character's branch level is enough for a blueprint of this rarity. Rarity: the found blueprint's
 * (standard patterns are common). Returns the branch and level it needs when it isn't.
 */
export function branchGate(p: ProgressionState, bp: BlueprintDefinition, rarity: Rarity = 'common'): { ok: true; branch: BranchId | null } | { ok: false; branch: BranchId; need: number; have: number } {
  const branch = branchOf(bp);
  if (!branch) return { ok: true, branch };
  const need = branchLevelFor(rarity);
  const have = itemBranchLevel(p, branch);
  return have >= need ? { ok: true, branch } : { ok: false, branch, need, have };
}
