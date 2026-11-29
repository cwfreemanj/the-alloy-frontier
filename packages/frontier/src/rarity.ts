/**
 * Resource rarity (common to mythic), the material lookup, prices and gathering tools (docs/frontier-systems.md).
 * Rarer resources sit deeper, guarded or remote; take longer to gather; and need a better tool.
 */
import { GATHERABLES, RESOURCES, RESOURCE_RARITY } from './data';
import { clamp } from './rng';
import type { MaterialInfo, RarityId, RootId, ToolKind } from './types';

export interface RarityTier {
  id: RarityId;
  label: string;
  color: string;
  /** Discipline level to work a material of this rarity (and to craft at it). */
  treeLevel: number;
  /** Item branch level to make an item of this rarity. */
  branchLevel: number;
  /** Discipline level to learn a blueprint of this rarity. */
  learn: number;
  /** A blueprint's base worth in coins. */
  worth: number;
  /** What a merchant pays for one unit; buying costs 2.5x. */
  price: number;
  /** Seconds before a gathered node regrows. */
  respawn: number;
  /** Gathering time multiplier. */
  gather: number;
}
export const RARITY: readonly RarityTier[] = [
  { id: 'common', label: 'Common', color: '#b9b4aa', treeLevel: 0, branchLevel: 0, learn: 0, worth: 25, price: 2, respawn: 30, gather: 1 },
  { id: 'uncommon', label: 'Uncommon', color: '#6fd17a', treeLevel: 5, branchLevel: 3, learn: 3, worth: 80, price: 6, respawn: 60, gather: 1.5 },
  { id: 'rare', label: 'Rare', color: '#4fa8ff', treeLevel: 15, branchLevel: 8, learn: 10, worth: 260, price: 18, respawn: 120, gather: 2.2 },
  { id: 'epic', label: 'Epic', color: '#b57bff', treeLevel: 30, branchLevel: 15, learn: 22, worth: 840, price: 55, respawn: 240, gather: 3.1 },
  { id: 'legendary', label: 'Legendary', color: '#ffb03a', treeLevel: 50, branchLevel: 25, learn: 40, worth: 2700, price: 170, respawn: 480, gather: 4.3 },
  { id: 'mythic', label: 'Mythic', color: '#ff5a7a', treeLevel: 70, branchLevel: 35, learn: 60, worth: 8600, price: 520, respawn: 900, gather: 6 },
];
export const RIDX: Record<RarityId, number> = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4, mythic: 5 };
export const rarityOf = (id: RarityId | undefined): RarityTier => RARITY[RIDX[id ?? 'common'] ?? 0];

export const WOODS = new Set(['ironwood', 'briarwood', 'ashwood', 'frostpine']);
export const ALL_MATERIALS: readonly string[] = [...Object.keys(RESOURCES), ...Object.keys(GATHERABLES)];

/** One lookup for anything that can sit in a satchel; null for unknown ids. */
export function materialInfo(id: string): MaterialInfo | null {
  const r = RESOURCES[id];
  if (r) {
    const wood = WOODS.has(id);
    return { id, name: r.name, rarity: RESOURCE_RARITY[id] ?? 'common', kind: wood ? 'wood' : r.role, role: r.role, color: r.color, description: r.description, tool: wood ? 'axe' : 'pickaxe', traits: r.traits };
  }
  const g = GATHERABLES[id];
  if (g) return { id, name: g.name, rarity: g.rarity, kind: g.kind, role: null, color: g.color, description: g.description, tool: g.drop ? null : 'sickle', traits: RESOURCES[g.essence]?.traits ?? {} };
  return null;
}
export const materialPrice = (id: string): number => rarityOf(materialInfo(id)?.rarity).price;

// ---------------------------------------------------------------- tools and gathering

export const TOOLS: Record<ToolKind, { label: string; root: RootId; gathers: string; equip: string }> = {
  pickaxe: { label: 'Pickaxe', root: 'mining', gathers: 'ore, stone and crystal', equip: 'pickaxe' },
  axe: { label: 'Wood axe', root: 'woodcutting', gathers: 'timber', equip: 'axe' },
  sickle: { label: 'Sickle', root: 'herbalism', gathers: 'herbs, fibre and food', equip: 'sickle' },
};
/** A tool's tier is its rarity + 1: tier n cleanly gathers rarity n (common = 1 ... mythic = 6). */
export const toolTier = (rarity: RarityId): number => RIDX[rarity] + 1;

export type GatherResult =
  | { can: false; gap: number; need: number; reason: string }
  | { can: true; gap: number; need: number; time: number; toolBreak: number; nodeLoss: number; wear: number; yieldBonus: number };

/**
 * What a stroke at a node does. gap = how many tiers the tool is below the node's rarity.
 *   gap <= 0: clean. gap 1: risky. gap 2: very risky. gap >= 3: the tool glances off.
 * A tool that breaks is kept (broken, repairable); a lost node gives nothing and regrows later.
 * The root level (mining, woodcutting, herbalism) shortens the time and steadies the hand.
 */
export function gatherRules({ rarity, toolTier: tier, rootLevel = 1 }: { rarity: RarityId; toolTier: number; rootLevel?: number }): GatherResult {
  const ri = RIDX[rarity] ?? 0;
  const need = ri + 1;
  const gap = need - tier;
  const steady = clamp(rootLevel / 100, 0, 1);
  if (tier <= 0) return { can: false, gap: need, need, reason: 'You need a tool for this.' };
  if (gap >= 3) return { can: false, gap, need, reason: `Your tool glances off: ${RARITY[ri].label.toLowerCase()} needs a tier ${need} tool (tier ${need - 2} at the very least).` };
  const over = Math.max(0, -gap);
  const time = Math.round(2.0 * RARITY[ri].gather * Math.pow(0.82, over) * (1 - steady * 0.3) * 10) / 10;
  const toolBreak = gap <= 0 ? 0.004 : gap === 1 ? 0.12 * (1 - steady * 0.4) : 0.35 * (1 - steady * 0.3);
  const nodeLoss = gap <= 0 ? 0 : gap === 1 ? 0.25 * (1 - steady * 0.5) : 0.55 * (1 - steady * 0.3);
  const wear = gap <= 0 ? 1 : 1 + gap * 3;
  return { can: true, gap, need, time, toolBreak: Math.round(toolBreak * 1000) / 1000, nodeLoss: Math.round(nodeLoss * 1000) / 1000, wear, yieldBonus: over >= 2 ? 1 : 0 };
}
