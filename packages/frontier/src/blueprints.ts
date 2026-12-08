/**
 * Generated blueprints for the new paths (docs/frontier-systems.md): built from the biome's own resources, unique per
 * player and area, with a small chance of set pieces that share one design. The game's current areas use the
 * contract generator in `@alloy/item-gen` (found.ts); this one takes over as the new paths and materials go live.
 *
 * Fields: item design and type, estimated stats, possible attributes, rarity, lore, resources required, proficiency
 * required (discipline + branch), the level to learn it, and worth (fixed by rarity, stepped by item level).
 */
import { GATHERABLES, RESOURCES, RESOURCE_RARITY } from './data';
import { BIOME, BIOMES, ENEMIES, SURFACE_MAX_RARITY, paletteAll, rollRarity, materialOfRarity, type BiomeDef } from './layout';
import { BRANCHES, maxDurability, toolSpeed, type Profile, type Requirement } from './progression';
import { RARITY, RIDX, WOODS, materialInfo, rarityOf } from './rarity';
import { clamp, hashSeed, pick, pickW, rng, type Rand } from './rng';
import type { RarityId, Role, TreeId } from './types';

export interface MaterialNeed {
  id: string;
  qty: number;
}
export interface Ingredients {
  metal: string;
  shards: string;
  crystal: string;
  infusion: string;
  parts: Record<Role, number>;
  resourceSeed: string;
}
export type BlueprintSource = 'enemy' | 'elite' | 'chest' | 'cache' | 'quest' | 'trade';
export interface FrontierBlueprintContext {
  biome: string;
  depth: number;
  level: number;
  source: BlueprintSource;
  sourceId?: string;
  tree?: TreeId;
  branch?: string;
  /** Review builds only: 4x set chance. */
  boost?: boolean;
  /** The rarest it may be (a rarity index). Default: the surface's, rare (SURFACE_MAX_RARITY); the mine will pass its own. */
  max?: number;
  /** The least rare it may be (a rarity index, at most `max`): a hidden way's chest (docs/pockets.md). */
  min?: number;
}
export interface FrontierSet {
  id: string;
  name: string;
  biome: string;
  rarity: RarityId;
  seed: string;
  ingredients: Ingredients;
  pieces: string[];
}
export interface FrontierBlueprint {
  format: 'alloy-blueprint';
  version: number;
  id: string;
  seed: string;
  context: { biome: string; depth: number; level: number; source: BlueprintSource; sourceId: string };
  name: string;
  rarity: RarityId;
  level: number;
  tree: TreeId;
  branch: string;
  type: string;
  /** The design for the workshop generator: equipment type and spec (seed, rarity, ingredients, shape). */
  design: { type: string; spec: { seed: string; rarity: RarityId; ingredients: Ingredients; family: 'auto'; shape: string } };
  materials: MaterialNeed[];
  requirement: Requirement;
  learnLevel: number;
  worth: number;
  estimate: { stats: Record<string, number>; durability: number };
  attributes: string[];
  set?: { id: string; name: string; pieces: string[]; piece: string; rarity: RarityId };
  lore: string;
}

export const FRONTIER_VERSION = 1;
/** Blueprint drop chances per source (the game's numbers: docs/blueprint-contract.md), and the set-piece share. */
export const DROP: Record<BlueprintSource | 'barrel' | 'set', number> = { enemy: 0.05, elite: 0.5, chest: 0.3, cache: 0.2, barrel: 0.02, quest: 1, trade: 1, set: 0.05 };
const TREE_ODDS: Record<BlueprintSource, [TreeId, number][]> = {
  enemy: [['smithing', 5], ['crafting', 3], ['alchemy', 2]],
  elite: [['smithing', 5], ['crafting', 4], ['alchemy', 1]],
  chest: [['smithing', 4], ['crafting', 4], ['alchemy', 2]],
  cache: [['smithing', 3], ['crafting', 3], ['alchemy', 4]],
  quest: [['smithing', 1]],
  trade: [['smithing', 2], ['crafting', 2], ['alchemy', 1]],
};
const SET_PIECES = ['helm', 'plate', 'pauldrons', 'gauntlets', 'platelegs', 'sabatons', 'cape', 'necklace'];
const SET_PIECES_CLOTH = ['hat', 'garment', 'cape', 'trousers', 'leather', 'boots', 'ring', 'necklace'];
const SIZE: Record<string, number> = { sickle: 2, greatsword: 6, long_sword: 4, short_sword: 3, dagger: 2, axe: 4, mace: 4, staff: 4, bow: 3, shield: 5, pickaxe: 3, helmet: 3, chest: 6, pauldrons: 3, bracers: 2, gloves: 2, legs: 5, greaves: 2, boots: 3, cape: 4, ring: 1, necklace: 1, potion: 2, food: 2, oil: 2, refine: 4 };
const TRAIT_NAME: Record<string, string> = { density: 'Ironskin', heat: 'Emberblood', ductility: 'Quickstep', grain: 'Keen Edge', celestial: 'Radiance', tech: 'Overclock', cold: 'Frostward', organic: 'Regrowth', growth: 'Vigor', elasticity: 'Second Wind', void: 'Hunger', light: 'Clarity', resonance: 'Arc Charge' };
/** Base numbers per item type (the workshop generator's), before rarity, level and craft quality. */
const WEAPON_BASE: Record<string, number> = { sickle: 9, greatsword: 34, long_sword: 22, short_sword: 16, dagger: 11, axe: 24, mace: 23, staff: 18, bow: 20, pickaxe: 14 };
const ARMOUR_BASE: Record<string, number> = { helmet: 6, chest: 14, pauldrons: 5, bracers: 3, gloves: 3, legs: 10, greaves: 4, boots: 4, cape: 2, shield: 12 };

/** A design's four ingredients near rarity `ri` (each role a step either way at random), never above `max`. */
function designIngredients(R: Rand, b: BiomeDef, ri: number, max = SURFACE_MAX_RARITY): Ingredients {
  const resourceSeed = `${b.id.toUpperCase()}-${Math.floor(R() * 9999)}`;
  const pickRole = (role: Role) => {
    const list = b.palette[role];
    const want = clamp(ri + Math.round((R() - 0.6) * 2), 0, max);
    let bestId = list[0];
    let bestD = 9;
    for (const id of list) {
      const d = Math.abs(RIDX[RESOURCE_RARITY[id]] - want) + R() * 0.4;
      // Drawn for every one either way, so a cap changes no other roll.
      if (RIDX[RESOURCE_RARITY[id]] > max) continue;
      if (d < bestD) [bestD, bestId] = [d, id];
    }
    return bestId;
  };
  const metal = pickRole('metal');
  const shards = pickRole('shards');
  const crystal = pickRole('crystal');
  const infusion = pickRole('infusion');
  const parts = { metal: 55 + Math.floor(R() * 20), shards: 10 + Math.floor(R() * 15), crystal: 8 + Math.floor(R() * 14), infusion: 8 + Math.floor(R() * 10) };
  return { metal, shards, crystal, infusion, parts, resourceSeed };
}
/** A biome's sets: finite and seeded by the biome, so every piece found later matches the same design. */
export function setsOf(biomeId: string): FrontierSet[] {
  const b = BIOME[biomeId];
  return b.words.set.map((nm, i) => {
    const R = rng(`set|${biomeId}|${i}`);
    const ri = 2 + (i % 3);
    const cloth = i === 1;
    const pieces = (cloth ? SET_PIECES_CLOTH : SET_PIECES).filter((_, k) => k % (i + 1) === 0 || R() < 0.55).slice(0, 6);
    while (pieces.length < 4) pieces.push((cloth ? SET_PIECES_CLOTH : SET_PIECES)[pieces.length]);
    // The rare set is found on the surface, so its ingredients keep to rare too; the epic and legendary sets are the mine's.
    return { id: `set_${biomeId}_${i}`, name: `${nm} ${cloth ? 'Regalia' : 'Harness'}`, biome: biomeId, rarity: RARITY[ri].id, seed: `SET-${biomeId.toUpperCase()}-${i}`, ingredients: designIngredients(R, b, ri, ri <= SURFACE_MAX_RARITY ? SURFACE_MAX_RARITY : 5), pieces: [...new Set(pieces)] };
  });
}
function materialsFor(b: BiomeDef, branch: string, ing: Ingredients, ri: number, max = SURFACE_MAX_RARITY): MaterialNeed[] {
  const br = BRANCHES[branch];
  const size = SIZE[br.type] ?? 3;
  const out = new Map<string, number>();
  const add = (id: string, q: number) => out.set(id, (out.get(id) ?? 0) + Math.max(1, Math.round(q)));
  // Only what may be found where the design is (never above `max`).
  const ok = (g: string) => RIDX[GATHERABLES[g].rarity] <= max;
  const fibres = b.gather.filter((g) => GATHERABLES[g].kind === 'fibre' && ok(g));
  const hides = Object.keys(GATHERABLES).filter((g) => GATHERABLES[g].kind === 'hide' && ok(g) && (ENEMIES[b.enemies[0]].drops.some((d) => d[0] === g) || ENEMIES[b.enemies[1]].drops.some((d) => d[0] === g) || ENEMIES[b.elite].drops.some((d) => d[0] === g)));
  const herbs = b.gather.filter((g) => GATHERABLES[g].kind === 'herb' && ok(g));
  const foods = b.gather.filter((g) => GATHERABLES[g].kind === 'food' && ok(g));
  const near = (list: string[]) => list.reduce((best, id) => (Math.abs(RIDX[GATHERABLES[id].rarity] - ri) < Math.abs(RIDX[GATHERABLES[best].rarity] - ri) ? id : best), list[0]);
  const woods = paletteAll(b).filter((id) => WOODS.has(id));
  const wood = woods.length ? woods.reduce((x, y) => (Math.abs(RIDX[RESOURCE_RARITY[y]] - ri) < Math.abs(RIDX[RESOURCE_RARITY[x]] - ri) ? y : x)) : 'ironwood';
  if (br.tool && br.tree === 'smithing') {
    add(ing.metal, 3);
    add(ing.shards, 1);
    add(wood, 1);
    add(ing.infusion, 1);
    if (ri >= 2) add(ing.crystal, 1);
  } else if (br.tool) {
    add(wood, 2);
    add(fibres.length ? near(fibres) : 'flax_fibre', 2);
    add(br.type === 'sickle' ? ing.metal : ing.shards, 1);
    if (ri >= 2) add(ing.crystal, 1);
  } else if (br.tree === 'smithing') {
    add(ing.metal, size * 1.0);
    add(ing.shards, size * 0.4);
    if (ri >= 1 || size >= 4) add(ing.crystal, Math.max(1, size * 0.25));
    add(ing.infusion, 1 + Math.floor(size / 3));
    if (['long_sword', 'short_sword', 'greatsword', 'dagger', 'axe', 'mace'].includes(branch) && hides.length) add(near(hides), 1);
  } else if (br.tree === 'crafting') {
    const jewel = branch === 'ring' || branch === 'necklace';
    if (jewel) {
      add(ing.metal, 2);
      add(ing.crystal, 1 + (ri >= 3 ? 1 : 0));
      add(ing.infusion, 1);
    } else {
      const leathery = ['leather', 'boots', 'trousers'].includes(branch);
      if (leathery && hides.length) add(near(hides), size * 0.8);
      if (fibres.length) add(near(fibres), size * (leathery ? 0.4 : 1));
      else add('flax_fibre', size);
      add(ing.infusion, 1);
      if (ri >= 2) add(ing.crystal, 1);
      if (branch === 'cape' || branch === 'hat') add(ing.metal, 1);
    }
  } else {
    if (branch === 'refining') {
      add(ing.metal, 4);
      add(ing.infusion, 1);
    } else if (branch === 'cooking') {
      add(foods.length ? near(foods) : 'trail_berries', 2);
      add(near(herbs), 1);
      add('emberleaf', 1);
    } else {
      add(near(herbs), 2);
      if (herbs.length > 1) add(herbs[(herbs.indexOf(near(herbs)) + 1) % herbs.length], 1);
      add(branch === 'oils' ? ing.shards : ing.infusion, 1);
      if (ri >= 2) add(ing.crystal, 1);
    }
  }
  return [...out].map(([id, qty]) => ({ id, qty }));
}

function avgRarity(mats: MaterialNeed[]): number {
  let s = 0;
  let n = 0;
  for (const m of mats) {
    s += RIDX[materialInfo(m.id)!.rarity] * m.qty;
    n += m.qty;
  }
  return n ? s / n : 0;
}
function possibleAttributes(ing: Ingredients, ri: number): string[] {
  const traits: Record<string, number> = {};
  for (const role of ['metal', 'shards', 'crystal', 'infusion'] as Role[]) for (const [t, v] of Object.entries(RESOURCES[ing[role]].traits)) traits[t] = (traits[t] ?? 0) + (v ?? 0) * (ing.parts[role] / 100);
  return Object.entries(traits)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2 + Math.min(2, ri))
    .map(([t]) => TRAIT_NAME[t]);
}
function loreFor(R: Rand, bp: { name: string; rarity: RarityId; branch: string; materials: MaterialNeed[]; set?: { name: string; pieces: string[] } }, b: BiomeDef, ctx: FrontierBlueprintContext, where: string): string {
  const src: Record<BlueprintSource, string> = { enemy: `torn from a ${ENEMIES[ctx.sourceId ?? '']?.name.toLowerCase() ?? 'raider'}'s pack`, elite: `carried by the ${ENEMIES[ctx.sourceId ?? '']?.name ?? 'warden'}`, chest: 'sealed in a waxed chest', cache: 'rolled inside a trail cache', quest: 'given in thanks', trade: 'bought at the exchange' };
  const mats = bp.materials.slice(0, 3).map((m) => materialInfo(m.id)!.name.toLowerCase());
  const voice = pick(R, ['A smith’s hand notes', 'In faded chalk', 'Scratched in the margin', 'The maker writes', 'Under a soot thumbprint']);
  const line = pick(R, [`it was meant for whoever holds the ${b.words.place} road`, `the ${mats[0]} must be worked while it still remembers the ground`, `never quench it in still water`, `the old Order paid in coin and favours for one of these`, `three were made; this pattern is the last`, `it sings when ${mats[mats.length - 1]} is set right`]);
  const label = rarityOf(bp.rarity).label;
  const setLine = bp.set ? ` One of the ${bp.set.pieces.length} pieces of the ${bp.set.name}.` : '';
  return `${bp.name}: ${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label.toLowerCase()} ${BRANCHES[bp.branch].label.toLowerCase()} pattern from ${where}, ${src[ctx.source] ?? 'found'}. Worked in ${mats.join(', ')}. ${voice}: “${line}.”${setLine}`.slice(0, 600);
}
/** Item level and craft quality scale the base numbers (speed-like stats don't scale). */
export function scaleStats(stats: Record<string, number>, level: number, quality: number): Record<string, number> {
  const k = (1 + (level - 1) * 0.045) * (0.85 + quality * 0.3);
  return Object.fromEntries(Object.entries(stats).map(([s, v]) => [s, ['speed', 'reach', 'weight', 'tier', 'gatherSpeed'].includes(s) ? v : Math.round(v * k)]));
}
export const worthOf = (rarity: RarityId, level: number): number => Math.round((rarityOf(rarity).worth * (1 + level / 40)) / 5) * 5;

/** generateBlueprint(seed, ctx): pure and deterministic (matches the workshop's generator field for field, bar the estimate). */
export function generateBlueprint(seed: string, ctx: FrontierBlueprintContext): FrontierBlueprint {
  const b = BIOME[ctx.biome] ?? BIOMES[0];
  const R = rng(`${seed}|${b.id}|${ctx.source}|${ctx.level}`);
  // 0-3 on the paths; 4-6 in Wheal Orla's deep levels (mine.ts), whose finds are also capped by `max`.
  const depth = clamp(ctx.depth ?? 1, 0, 6);
  const level = clamp(Math.round(ctx.level ?? 1), 1, 60);
  const max = clamp(Math.round(ctx.max ?? SURFACE_MAX_RARITY), 0, 5);
  const setChance = DROP.set * (ctx.source === 'elite' ? 3 : ctx.source === 'chest' ? 1.6 : 1) * (ctx.boost ? 4 : 1);
  const asSet = !ctx.branch && R() < setChance;
  let set: FrontierSet | null = null;
  let branch = ctx.branch;
  if (asSet) {
    // Shallow zones only drop the biome's rare set; deeper ones its epic and legendary sets too, where they may be
    // (not on the surface, which tops out at rare).
    const sets = setsOf(b.id).filter((q) => RIDX[q.rarity] <= Math.min(Math.round(depth) + 1, max));
    if (sets.length) {
      set = sets[Math.floor(R() * sets.length)];
      branch = pick(R, set.pieces);
    }
  }
  const tree: TreeId = branch ? BRANCHES[branch].tree : ctx.tree ?? pickW(R, TREE_ODDS[ctx.source] ?? TREE_ODDS.enemy);
  if (!branch) branch = pick(R, Object.keys(BRANCHES).filter((k) => BRANCHES[k].tree === tree));
  const br = BRANCHES[branch];
  const min = clamp(Math.round(ctx.min ?? 0), 0, max);
  const matRarity = set ? RIDX[set.rarity] : Math.max(min, rollRarity(R, depth, ctx.source === 'elite' ? 0.5 : ctx.source === 'chest' ? 0.25 : 0, max));
  const ing = set ? set.ingredients : designIngredients(R, b, matRarity, max);
  const materials = materialsFor(b, branch, ing, matRarity, max);
  const potential = R();
  const score = 0.5 * avgRarity(materials) + 0.3 * clamp((level / 26) * 5, 0, 5) + 0.2 * potential * 5 + (ctx.source === 'elite' ? 0.6 : ctx.source === 'chest' ? 0.25 : 0);
  let ri = clamp(Math.round(score - 0.35), min, max);
  if (set) ri = Math.max(ri, RIDX[set.rarity]);
  const rarity = RARITY[ri].id;
  const shape = br.shapes ? (set ? 'auto' : pick(R, br.shapes)) : 'auto';
  const itemSeed = set ? `${set.seed}|${br.type}` : `${b.words.place.toUpperCase()}-${hashSeed(`${seed}|design`).toString(36).toUpperCase()}`;
  const shapeFinal = set && br.shapes ? br.shapes[hashSeed(`${set.seed}|${branch}`) % br.shapes.length] : shape;
  // The estimate: base numbers by type (the client's generator refines the look and the exact stats).
  const pow = 1 + ri * 0.18;
  let stats: Record<string, number> = {};
  if (WEAPON_BASE[br.type]) stats.damage = WEAPON_BASE[br.type] * pow;
  if (ARMOUR_BASE[br.type]) stats.armor = ARMOUR_BASE[br.type] * pow;
  if (br.type === 'food' || br.type === 'oil') R(); // the workshop picks a recipe here; keep the draw so seeds match
  if (br.type === 'oil') stats.hits = 30 + ri * 10;
  stats = scaleStats(stats, level, 0.75);
  if (br.tool) Object.assign(stats, { tier: ri + 1, gatherSpeed: toolSpeed(branch, 0.75) });
  const word = pick(R, b.words.adj);
  const name = (set ? `${set.name.split(' ')[0]} ${br.label}` : ri >= 3 ? `${word} ${br.label}` : br.label).slice(0, 48);
  const tr = RARITY[ri];
  const requirement: Requirement = { tree, treeLevel: tr.treeLevel + (ri ? Math.floor(level / 5) : 0), branch, branchLevel: tr.branchLevel };
  const durability = Math.round(maxDurability({ type: br.tool ? 'tool' : br.type, rarity, quality: 0.75, branchLevel: requirement.branchLevel }) * (branch === 'toolmaking' ? 0.75 : 1));
  const bp: FrontierBlueprint = {
    format: 'alloy-blueprint',
    version: FRONTIER_VERSION,
    id: `gbp_${hashSeed(`${FRONTIER_VERSION}|${seed}|${JSON.stringify(ctx)}`).toString(36)}`,
    seed,
    context: { biome: b.id, depth, level, source: ctx.source, sourceId: ctx.sourceId ?? ctx.source },
    name,
    rarity,
    level,
    tree,
    branch,
    type: br.type,
    design: { type: br.type, spec: { seed: itemSeed, rarity, ingredients: ing, family: 'auto', shape: shapeFinal } },
    materials,
    requirement,
    learnLevel: tr.learn,
    worth: worthOf(rarity, level),
    estimate: { stats, durability },
    attributes: possibleAttributes(ing, ri).slice(0, 6),
    lore: '',
  };
  if (set) bp.set = { id: set.id, name: set.name, pieces: set.pieces, piece: branch, rarity: set.rarity };
  bp.lore = loreFor(R, bp, b, ctx, b.zones[Math.max(0, Math.round(depth) - 1)]?.name ?? b.name);
  return bp;
}

/** Loot for a kill or a search: materials, coins and maybe a blueprint (rolled with DROP). */
export function rollLoot(seed: string, source: BlueprintSource, ctx: { biome: string; depth: number; level: number; type?: string; boost?: boolean; sourceId?: string }): { materials: MaterialNeed[]; blueprint: FrontierBlueprint | null; coins: number } {
  const R = rng(`${seed}|loot`);
  const out: { materials: MaterialNeed[]; blueprint: FrontierBlueprint | null; coins: number } = { materials: [], blueprint: null, coins: 0 };
  const b = BIOME[ctx.biome];
  if (source === 'enemy' || source === 'elite') {
    for (const [id, ch, lo, hi] of ENEMIES[ctx.type ?? '']?.drops ?? []) if (R() < ch) out.materials.push({ id, qty: lo + Math.floor(R() * (hi - lo + 1)) });
    out.coins = Math.round((source === 'elite' ? 60 : 4) * (1 + ctx.level * 0.15) * (0.7 + R() * 0.6));
  } else {
    const n = source === 'chest' ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const ri = rollRarity(R, ctx.depth, 0.15);
      const id = materialOfRarity(R, b, ri, R() < 0.35 ? 'gather' : 'node');
      out.materials.push({ id, qty: 1 + Math.floor(R() * (RIDX[materialInfo(id)!.rarity] >= 3 ? 1 : 3)) });
    }
    out.coins = Math.round((source === 'chest' ? 30 : 12) * (1 + ctx.depth) * (0.7 + R() * 0.6));
  }
  if (R() < Math.min(1, (ctx.boost ? 4 : 1) * (DROP[source] ?? 0))) out.blueprint = generateBlueprint(`${seed}|bp`, { biome: ctx.biome, depth: ctx.depth, level: ctx.level, source, sourceId: ctx.sourceId ?? source });
  return out;
}

/** Craft quality can move rarity: a near-perfect craft at branch 20+ is a masterwork (+1); a poor one (< 40%) drops one. */
export function craftedRarity(bp: FrontierBlueprint, quality: number, profile: Profile): { rarity: RarityId; masterwork: boolean } {
  let ri = RIDX[bp.rarity];
  const masterwork = quality >= 0.95 && (profile.branches[bp.branch]?.level ?? 1) >= 20;
  if (masterwork) ri = Math.min(5, ri + 1);
  if (quality < 0.4) ri = Math.max(0, ri - 1);
  return { rarity: RARITY[ri].id, masterwork };
}
/** XP for a craft: the branch fast, the discipline slower. */
export function craftXp(bp: FrontierBlueprint, quality: number): { branch: number; tree: number } {
  const branch = Math.round(45 * (1 + RIDX[bp.rarity] * 0.8) * (0.5 + quality) * (1 + bp.level / 30));
  return { branch, tree: Math.round(branch * 0.45) };
}
/** Whether every material in a blueprint can be worked at the profile's discipline level. */
export function canWorkMaterials(profile: Profile, bp: FrontierBlueprint): { ok: boolean; blocked: string[] } {
  const blocked = bp.materials.filter((m) => profile.trees[bp.tree].level < rarityOf(materialInfo(m.id)!.rarity).treeLevel).map((m) => m.id);
  return { ok: !blocked.length, blocked };
}
