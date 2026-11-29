/**
 * Proficiency: three disciplines (Smithing, Crafting, Alchemy), each with a gathering root and per-item branches.
 * Branches level fast by making that item; disciplines level slowly from everything in them. Higher-tier designs
 * need both. Plus durability: items wear with use and break (kept, unusable) at zero until repaired.
 *
 * Naming in the game today: the proficiency screen calls Smithing/Crafting/Alchemy "branches". In this design they
 * are the trees (disciplines) and the per-item tracks are the branches (docs/frontier-systems.md, decision F1).
 */
import { RARITY, RIDX } from './rarity';
import type { RarityId, RootId, ToolKind, TreeId } from './types';

export interface BranchDef {
  label: string;
  tree: TreeId;
  /** The workshop equipment type it makes ('food', 'oil', 'refine' for alchemy outputs). */
  type: string;
  shapes: string[] | null;
  perk: string;
  tool: ToolKind | null;
}
const B = (label: string, tree: TreeId, type: string, shapes: string[] | null, perk: string, tool: ToolKind | null = null): BranchDef => ({ label, tree, type, shapes, perk, tool });
export const BRANCHES: Record<string, BranchDef> = {
  long_sword: B('Long sword', 'smithing', 'long_sword', null, 'Balanced edge: −5% stamina per swing'),
  short_sword: B('Short sword', 'smithing', 'short_sword', null, 'Quick draw: +6% attack speed'),
  greatsword: B('Greatsword', 'smithing', 'greatsword', null, 'Heavy fuller: +10% stagger'),
  dagger: B('Dagger', 'smithing', 'dagger', null, 'Needle point: +4% critical chance'),
  axe: B('Axe', 'smithing', 'axe', null, 'Bearded hook: hits pull shields aside'),
  mace: B('Mace', 'smithing', 'mace', null, 'Crushing head: +8% damage to armoured foes'),
  staff: B('Staff', 'smithing', 'staff', null, 'Tuned focus: +8% spell power'),
  bow: B('Bow', 'smithing', 'bow', null, 'Seasoned limbs: +10% draw speed'),
  shield: B('Shield', 'smithing', 'shield', null, 'Riveted rim: +10% block'),
  helm: B('Helm', 'smithing', 'helmet', ['kettle', 'crested', 'greathelm', 'horned'], 'Padded liner: −10% stun time'),
  plate: B('Chest plate', 'smithing', 'chest', ['plate', 'lamellar', 'brigandine', 'harness', 'ribs', 'geode'], 'Articulated plates: +5% armour'),
  pauldrons: B('Pauldrons', 'smithing', 'pauldrons', null, 'Flared lames: blocks glancing blows'),
  vambraces: B('Bracers', 'smithing', 'bracers', ['plate', 'lamellar', 'geode', 'frame'], 'Edge catch: parries a little easier'),
  gauntlets: B('Gauntlets', 'smithing', 'gloves', ['gauntlet', 'lames', 'mech', 'crystal'], 'Firm grip: −5% stamina per swing'),
  platelegs: B('Platelegs', 'smithing', 'legs', ['platelegs', 'lamellar', 'splint', 'frame'], 'Hinged knees: no run slowdown'),
  greaves: B('Greaves', 'smithing', 'greaves', ['plate', 'lamellar', 'geode', 'frame'], 'Shin guards: +5% armour'),
  sabatons: B('Sabatons', 'smithing', 'boots', ['sabatons', 'crystal', 'field'], 'Sure footing: no knockdown on slopes'),
  pickaxes: B('Pickaxes', 'smithing', 'pickaxe', null, 'Toolsmith: pickaxes lose 20% less durability', 'pickaxe'),
  woodaxes: B('Wood axes', 'smithing', 'axe', ['felling', 'bearded', 'double'], 'Keen bit: timber falls 10% faster', 'axe'),
  hat: B('Hats and hoods', 'crafting', 'helmet', ['wizard', 'ranger', 'tophat', 'hood', 'aviator', 'crown'], 'Milliner: hats roll an extra cosmetic flourish'),
  cape: B('Capes', 'crafting', 'cape', null, 'Tailor’s drape: capes add +3% movement speed'),
  garment: B('Garments', 'crafting', 'chest', ['jerkin', 'robe'], 'Lined seams: +10% durability on cloth'),
  trousers: B('Trousers', 'crafting', 'legs', ['trousers', 'breeches'], 'Gusset: +5% stamina recovery'),
  leather: B('Leatherwork', 'crafting', 'gloves', ['leather', 'claw'], 'Supple hide: +4% attack speed'),
  boots: B('Boots', 'crafting', 'boots', ['leather', 'trail', 'pointed'], 'Trail sole: +4% movement speed'),
  ring: B('Rings', 'crafting', 'ring', null, 'Gem setter: rings roll one more attribute'),
  necklace: B('Necklaces', 'crafting', 'necklace', null, 'Chainwright: necklaces gain +10% to their attributes'),
  sickles: B('Sickles', 'crafting', 'sickle', null, 'Clean cut: +1 herb or fibre now and then', 'sickle'),
  toolmaking: B('Lashed tools', 'crafting', 'pickaxe', ['mattock', 'hammer', 'ice'], 'Light lashing: lashed tools gather 10% faster', 'pickaxe'),
  potion: B('Potions', 'alchemy', 'potion', ['flask', 'vial', 'phial', 'decanter'], 'Steady hand: +1 potion per brew'),
  elixir: B('Elixirs', 'alchemy', 'potion', ['ampoule', 'cell', 'orb', 'gourd'], 'Long steep: elixirs last 20% longer'),
  cooking: B('Cooking', 'alchemy', 'food', null, 'Camp cook: meals feed one more'),
  oils: B('Weapon oils', 'alchemy', 'oil', null, 'Thin coat: oils last 10 more hits'),
  refining: B('Refining', 'alchemy', 'refine', null, 'Clean melt: 1 fewer input per refine'),
};
export const TREES: Record<TreeId, { label: string; root: RootId; rootLabel: string; covers: string; station: string }> = {
  smithing: { label: 'Smithing', root: 'mining', rootLabel: 'Mining', covers: 'Weapons, armour, shields and tools', station: 'Anvil' },
  crafting: { label: 'Crafting', root: 'woodcutting', rootLabel: 'Woodcutting', covers: 'Hats, capes, cloth, leather, jewellery and lashed tools', station: 'Workbench' },
  alchemy: { label: 'Alchemy', root: 'herbalism', rootLabel: 'Herbalism', covers: 'Potions, elixirs, food, weapon oils and refined materials', station: 'Alchemy table' },
};
type Perk = [id: string, name: string, text: string];
/** Pick one of two every 10 levels (docs/proficiency-tree.md, confirmed D22). */
export const TREE_PERKS: Record<TreeId, Record<number, [Perk, Perk]>> = {
  smithing: {
    10: [['quick_temper', 'Quick temper', 'Tempering never costs quality'], ['bellows', 'Bellows hand', '+1 hammer strike at every heat']],
    20: [['flux_saver', 'Flux saver', 'Recipes need 1 less flux'], ['masterwork_eye', 'Masterwork eye', '+5% chance of a rarer result']],
    30: [['ironglass_adept', 'Ironglass adept', 'Crystal recipes 3 levels sooner'], ['toolwright', 'Toolwright', 'Tools gather 10% faster']],
    40: [['mender', 'Mender', 'Repairs cost half the materials'], ['reforger', 'Reforger', 'Reforging keeps the item’s max durability']],
  },
  crafting: {
    10: [['fine_cut', 'Fine cut', 'Cut puzzles show the fine grain more clearly'], ['thrifty', 'Thrifty', '10% chance to keep a material']],
    20: [['dyer', 'Dyer', 'Recolour gear (cosmetic)'], ['salvager', 'Salvager', 'Break down gear for some materials back']],
    30: [['fibre_sense', 'Fibre sense', 'Gather fibre with wood'], ['gemcutter', 'Gemcutter', 'Jewellery attributes +10%']],
    40: [['patternmaker', 'Patternmaker', 'One more pattern piece choice'], ['couturier', 'Couturier', 'Set pieces cost 1 less of each material']],
  },
  alchemy: {
    10: [['quick_hands', 'Quick hands', 'Potion cooldown 2 s shorter'], ['herbal_lore', 'Herbal lore', '+1 herb per pick']],
    20: [['enchanter', 'Enchanter', 'May add a minor imbuement to forged gear'], ['distiller', 'Distiller', '+1 brew action']],
    30: [['transmuter', 'Transmuter', 'Refining needs one fewer input'], ['green_thumb', 'Green thumb', 'Herbs regrow faster']],
    40: [['philosopher', 'Philosopher', 'Hazards curdle less'], ['banquet', 'Banquet', 'Meals last twice as long']],
  },
};
export const ROOTS: Record<RootId, string> = { mining: 'Mining', woodcutting: 'Woodcutting', herbalism: 'Herbalism' };
export type Track = 'branch' | 'tree' | 'root';
export const xpToNext: Record<Track, (l: number) => number> = { branch: (l) => 40 + 22 * l, tree: (l) => 110 + 55 * l + 2 * l * l, root: (l) => 60 + 30 * l };
export const MAX_LEVEL: Record<Track, number> = { branch: 50, tree: 100, root: 100 };

export interface Level {
  level: number;
  xp: number;
}
export interface Profile {
  trees: Record<TreeId, Level>;
  branches: Record<string, Level>;
  roots: Record<RootId, Level>;
  /** `${tree}:${level}` -> chosen perk id. */
  perks: Record<string, string>;
}
export function newProfile(): Profile {
  const lv = (): Level => ({ level: 1, xp: 0 });
  return {
    trees: { smithing: lv(), crafting: lv(), alchemy: lv() },
    branches: Object.fromEntries(Object.keys(BRANCHES).map((k) => [k, lv()])),
    roots: { mining: lv(), woodcutting: lv(), herbalism: lv() },
    perks: {},
  };
}
/** Add XP; returns the level-ups that happened. */
export function addXp(profile: Profile, kind: Track, id: string, amount: number): { kind: Track; id: string; level: number }[] {
  const box = (kind === 'branch' ? profile.branches : kind === 'tree' ? (profile.trees as Record<string, Level>) : (profile.roots as Record<string, Level>))[id];
  if (!box) return [];
  const ups: { kind: Track; id: string; level: number }[] = [];
  box.xp += Math.max(0, Math.round(amount));
  while (box.level < MAX_LEVEL[kind] && box.xp >= xpToNext[kind](box.level)) {
    box.xp -= xpToNext[kind](box.level);
    box.level++;
    ups.push({ kind, id, level: box.level });
  }
  return ups;
}
export const hasPerk = (profile: Profile, id: string): boolean => Object.values(profile.perks).includes(id);
/** Choose a perk at a milestone: only once the level is reached, and only one of the pair. */
export function choosePerk(profile: Profile, tree: TreeId, level: number, perk: string): boolean {
  const pair = TREE_PERKS[tree][level];
  if (!pair || profile.trees[tree].level < level || profile.perks[`${tree}:${level}`] || !pair.some((p) => p[0] === perk)) return false;
  profile.perks[`${tree}:${level}`] = perk;
  return true;
}
export function branchUnlocks(id: string): { level: number; text: string }[] {
  const br = BRANCHES[id];
  return [
    { level: 1, text: `Basic ${br.label.toLowerCase()} patterns (everyone has these)` },
    { level: RARITY[1].branchLevel, text: 'Uncommon designs' },
    { level: 5, text: 'Second silhouette family' },
    { level: RARITY[2].branchLevel, text: 'Rare designs' },
    { level: 10, text: '+1 attribute slot on what you make' },
    { level: 12, text: `Perk: ${br.perk}` },
    { level: RARITY[3].branchLevel, text: 'Epic designs' },
    { level: 20, text: 'Masterwork variants (+1 rarity on a perfect craft)' },
    { level: RARITY[4].branchLevel, text: 'Legendary designs' },
    { level: 30, text: 'Signature finish: your mark on every piece' },
    { level: RARITY[5].branchLevel, text: 'Mythic designs' },
  ];
}
export interface Requirement {
  tree: TreeId;
  treeLevel: number;
  branch: string;
  branchLevel: number;
}
/** Both levels are needed for higher-tier designs; everyone can make the basics. */
export function canCraft(profile: Profile, req: Requirement): { ok: boolean; why: string[] } {
  const why: string[] = [];
  if (profile.trees[req.tree].level < req.treeLevel) why.push(`${TREES[req.tree].label} ${req.treeLevel}`);
  if ((profile.branches[req.branch]?.level ?? 1) < req.branchLevel) why.push(`${BRANCHES[req.branch].label} ${req.branchLevel}`);
  return { ok: !why.length, why };
}
/** Rarer blueprints need a higher discipline level to learn. */
export const learnLevel = (rarity: RarityId): number => RARITY[RIDX[rarity]].learn;
/** Gathering speed of a tool from its craft quality; lashed tools are lighter and quicker. */
export const toolSpeed = (branch: string, quality: number): number => Math.round((0.9 + quality * 0.3) * (branch === 'toolmaking' ? 1.15 : 1) * 100) / 100;

// ---------------------------------------------------------------- durability

export type DurabilityClass = 'weapon' | 'shield' | 'armor' | 'cloth' | 'jewel' | 'tool';
const DUR_BASE: Record<DurabilityClass, number> = { weapon: 140, shield: 180, armor: 170, cloth: 120, jewel: 220, tool: 90 };
export function durabilityClass(type: string): DurabilityClass | null {
  if (['greatsword', 'long_sword', 'short_sword', 'dagger', 'axe', 'mace', 'staff', 'bow'].includes(type)) return 'weapon';
  if (type === 'shield') return 'shield';
  if (type === 'pickaxe' || type === 'sickle' || type === 'tool') return 'tool';
  if (type === 'ring' || type === 'necklace') return 'jewel';
  if (type === 'cape') return 'cloth';
  if (['helmet', 'chest', 'pauldrons', 'bracers', 'gloves', 'legs', 'greaves', 'boots'].includes(type)) return 'armor';
  return null;
}
/** Rarer, better-crafted, higher-branch and enchanted pieces last longer. 0 for things that don't wear. */
export function maxDurability(o: { type: string; rarity: RarityId; quality?: number; branchLevel?: number; enchant?: number; cloth?: boolean }): number {
  const cls = durabilityClass(o.type);
  if (!cls) return 0;
  const base = DUR_BASE[o.cloth && cls === 'armor' ? 'cloth' : cls];
  return Math.round(base * (1 + 0.35 * RIDX[o.rarity]) * (0.75 + 0.5 * (o.quality ?? 0.75)) * (1 + 0.015 * (o.branchLevel ?? 1)) * (1 + 0.25 * (o.enchant ?? 0)));
}
export interface Durable {
  durability: { cur: number; max: number };
  broken: boolean;
}
/** Use wears an item; at zero it breaks (it is never destroyed). Returns true when it just broke. */
export function wear(item: Durable, amount = 1): boolean {
  if (item.broken) return false;
  item.durability.cur = Math.max(0, item.durability.cur - amount);
  if (item.durability.cur === 0) item.broken = true;
  return item.broken;
}
/**
 * The ways back from wear or a break, by fraction of the blueprint's core materials:
 *   repair  — restores to max; max drops 4% each time (a Mender halves the cost). Branch level − 5.
 *   reforge — broken items only: 60% of the core materials and the craft puzzle again; max restored.
 *   refine  — one material a rarity above the item: restores and raises max 10%. Branch level + 2.
 */
export const REPAIR = { repairShare: 0.3, menderShare: 0.15, repairMaxLoss: 0.04, reforgeShare: 0.6, refineGain: 0.1 } as const;
export function repair(item: Durable): void {
  item.durability.max = Math.max(10, Math.round(item.durability.max * (1 - REPAIR.repairMaxLoss)));
  item.durability.cur = item.durability.max;
  item.broken = false;
}
export function refine(item: Durable): void {
  item.durability.max = Math.round(item.durability.max * (1 + REPAIR.refineGain));
  item.durability.cur = item.durability.max;
  item.broken = false;
}
