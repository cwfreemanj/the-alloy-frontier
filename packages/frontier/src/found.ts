/**
 * Found blueprints for the whole game (frontier stage 5, docs/frontier-stage-5.md). The first slice's areas keep
 * their generator (`generateBlueprint` in @alloy/item-gen); the three new paths use this package's generator and
 * turn its designs into blueprints the game can make:
 *   - Smithing designs → a forge blueprint (the anvil);
 *   - Crafting designs → a workbench blueprint;
 *   - Alchemy designs → a brewing recipe (a better Healing Salve or Stamina Tonic from the path's herbs).
 *
 * A design keeps its name, rarity, lore, set, the path's materials and its item branch (stage 4). Its numbers,
 * forge steps and look type come from the game's own pattern for that item, so it plays like the rest of the game
 * (stronger by rarity, as found blueprints already were). The generator also designs items the game can't make yet
 * (hats, robes, leather, oils, food …); for those it rolls again, deterministically, until it lands on one it can.
 *
 * `item-gen` can't import this package (this one depends on it), so callers that make found blueprints use
 * `foundBlueprint` from here.
 */
import {
  BLUEPRINTS,
  BLUEPRINT_LIMITS,
  RARITY_ORDER,
  blueprintWorth,
  generateBlueprint as legacyBlueprint,
  hashHex,
  isFrontierArea,
  isMaterialId,
  materialName,
  pickDesign,
  sealBlueprint,
  stableStringify,
  type BlueprintContext,
  type BlueprintDefinition,
  type BrewSpec,
  type FrontierArea,
  type GeneratedBlueprint,
  type MaterialId,
} from '@alloy/item-gen';
import { generateBlueprint as frontierDesign, setsOf, type BlueprintSource as DesignSource, type FrontierBlueprint } from './blueprints';
import { RESOURCES } from './data';
import { BIOME } from './layout';
import { namedBlueprint, namedPiecesOf } from './named';
import { BRANCHES } from './progression';
import { hashSeed } from './rng';
import type { RarityId, TreeId } from './types';

/** The design branches the game can make today, per discipline. */
export const GAME_BRANCHES: Record<TreeId, readonly string[]> = {
  smithing: ['long_sword', 'short_sword', 'greatsword', 'dagger', 'mace', 'axe', 'staff', 'bow', 'shield', 'helm', 'plate', 'platelegs', 'pickaxes', 'woodaxes', 'pauldrons', 'gauntlets', 'sabatons'],
  crafting: ['cape', 'ring', 'necklace', 'sickles', 'toolmaking'],
  alchemy: ['potion', 'elixir'],
};
const MAKEABLE = new Set(Object.values(GAME_BRANCHES).flat());

/** The game pattern a design is built on: [shallow zones, deeper zones (depth 2+)]. */
const BASE_FOR: Record<string, [string, string]> = {
  long_sword: ['iron_longsword', 'ironglass_longsword'],
  short_sword: ['iron_shortsword', 'ironglass_shortsword'],
  greatsword: ['iron_greatsword', 'ironglass_greatsword'],
  dagger: ['iron_dagger', 'ironglass_dagger'],
  axe: ['iron_axe', 'ironglass_axe'],
  staff: ['ironwood_staff', 'ironglass_staff'],
  bow: ['ironwood_bow', 'ironglass_bow'],
  mace: ['iron_mace', 'ironglass_mace'],
  shield: ['iron_shield', 'ironglass_shield'],
  helm: ['iron_helmet', 'ironglass_helmet'],
  plate: ['iron_chestplate', 'ironglass_chestplate'],
  platelegs: ['iron_platelegs', 'ironglass_platelegs'],
  pauldrons: ['iron_pauldrons', 'ironglass_pauldrons'],
  gauntlets: ['iron_gauntlets', 'ironglass_gauntlets'],
  sabatons: ['iron_sabatons', 'ironglass_sabatons'],
  pickaxes: ['iron_pickaxe', 'ironglass_pickaxe'],
  woodaxes: ['iron_woodaxe', 'ironglass_woodaxe'],
  cape: ['emberleaf_cloak', 'emberleaf_cloak'],
  ring: ['iron_band', 'ironglass_ring'],
  necklace: ['ember_pendant', 'ember_pendant'],
  sickles: ['iron_sickle', 'ironglass_sickle'],
  toolmaking: ['lashed_pickaxe', 'lashed_pickaxe'],
};
/** Each path's look: workshop blends that match its resources (all known to the game's item renderer). */
export const PATH_BLENDS: Record<FrontierArea, readonly string[]> = {
  ashfall: ['coalward', 'prism_ember', 'foundry_core'],
  rimeglass: ['frostglass', 'quarry_glass'],
  thornveil: ['briarheart', 'ironwood_ranger'],
};
const BREW_OUTPUT: Record<string, BrewSpec['output']> = { potion: 'healing_salve', elixir: 'stamina_tonic' };
/** What one item of a branch is called (the design names items by the branch's label, which is plural for some). */
const ITEM_NAME: Record<string, string> = {
  long_sword: 'Long Sword',
  short_sword: 'Short Sword',
  greatsword: 'Greatsword',
  dagger: 'Dagger',
  axe: 'Axe',
  staff: 'Staff',
  bow: 'Bow',
  mace: 'Mace',
  shield: 'Shield',
  helm: 'Helm',
  plate: 'Chest Plate',
  platelegs: 'Platelegs',
  pickaxes: 'Pickaxe',
  woodaxes: 'Wood Axe',
  cape: 'Cape',
  ring: 'Ring',
  necklace: 'Necklace',
  sickles: 'Sickle',
  toolmaking: 'Lashed Pickaxe',
  potion: 'Healing Salve',
  elixir: 'Stamina Tonic',
};
/**
 * 2 (4 Dec 2026): the newer weapons (short swords, greatswords, daggers, axes, staves and bows) can be found, and a set
 * counts only the pieces the game can make.
 */
const GENERATOR = { name: 'frontier-paths', version: 2 };

/** The paths' sets with the pieces the game can make: hats, cloth and leather wait for the workbench. */
export const FRONTIER_SETS: ReadonlyArray<{ id: string; name: string; rarity: RarityId; pieces: readonly string[] }> = Object.keys(BIOME)
  .flatMap((b) => setsOf(b))
  .map((s) => ({ id: s.id, name: s.name, rarity: s.rarity, pieces: s.pieces.filter((p) => MAKEABLE.has(p)) }));

/** How rare a find may be: by default the surface's cap, rare (SURFACE_MAX_RARITY, docs/first-hour.md). */
export interface FindCap {
  /** A rarity index; the mine passes its own, deeper down. */
  max?: number;
}

/** A found blueprint for any area: the new paths from the frontier generator, the rest from item-gen's. */
export function foundBlueprint(seed: string, ctx: BlueprintContext, cap: FindCap = {}): GeneratedBlueprint {
  if (!isFrontierArea(ctx.area)) return legacyBlueprint(seed, ctx);
  return convertDesign(seed, ctx, designFor(seed, ctx, cap));
}

/** The pieces a hidden way's chest may hold (docs/pockets.md): weapons, armour, leg pieces and accessories. */
export const SECRET_PIECES: Readonly<Record<'weapon' | 'armour' | 'legs' | 'accessory', readonly string[]>> = {
  weapon: ['long_sword', 'short_sword', 'greatsword', 'dagger', 'mace', 'axe', 'staff', 'bow'],
  armour: ['plate', 'helm', 'pauldrons', 'gauntlets', 'sabatons', 'shield'],
  legs: ['platelegs'],
  accessory: ['ring', 'necklace', 'cape'],
};

/**
 * A seed's hash with every bit stirred (murmur3's finish). The workshop's hash moves its low bits very little between
 * seeds that differ only near the end, so a remainder of it repeats: the old pick reached 9 of its 18 pieces, and gave a
 * character the same kind from all three chests (docs/awakenings.md).
 */
export function mixedHash(s: string): number {
  let h = hashSeed(s);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** Which piece a hidden way's chest holds for this seed: a kind, evenly, then one of its pieces. */
export function secretPiece(seed: string): { kind: keyof typeof SECRET_PIECES; branch: string } {
  const kinds = Object.keys(SECRET_PIECES) as Array<keyof typeof SECRET_PIECES>;
  const kind = kinds[mixedHash(`${seed}|kind`) % kinds.length];
  const list = SECRET_PIECES[kind];
  return { kind, branch: list[mixedHash(`${seed}|piece`) % list.length] };
}

/**
 * What a hidden way's chest holds (docs/awakenings.md): one of the way's named pieces (named.ts), picked from the seed,
 * half the time each. A way without named pieces yet gives a secret blueprint, as it always has.
 */
export function chestBlueprint(seed: string, o: { area: FrontierArea; rarity: number; level: number; sourceId: string }): GeneratedBlueprint {
  const named = namedPiecesOf(o.area);
  const pick = named.length ? namedBlueprint(named[mixedHash(`${seed}|named`) % named.length].id) : null;
  return pick ?? secretBlueprint(seed, o);
}

/**
 * A secret blueprint (docs/pockets.md), for a hidden way's chest and a contract's reward: a piece picked from the seed
 * (first weapon, armour, legs or an accessory, evenly, then one of those), at exactly `rarity`, made from what its path
 * holds.
 */
export function secretBlueprint(seed: string, o: { area: FrontierArea; rarity: number; level: number; sourceId: string }): GeneratedBlueprint {
  const { branch } = secretPiece(seed);
  const ctx: BlueprintContext = { area: o.area, source: 'chest', sourceId: o.sourceId, level: o.level, depth: 3 };
  const design = frontierDesign(seed, { biome: o.area, depth: 3, level: clampLevel(o.level), source: 'chest', sourceId: o.sourceId, branch, max: o.rarity, min: o.rarity });
  return convertDesign(seed, ctx, design);
}

/** The source as the frontier generator knows it: a biome's elite is an 'elite'; an environment find is a cache. */
function designSource(ctx: BlueprintContext): DesignSource {
  if (ctx.source === 'enemy') return BIOME[ctx.area]?.elite === ctx.sourceId ? 'elite' : 'enemy';
  if (ctx.source === 'environment') return 'cache';
  return ctx.source;
}

const clampLevel = (n: number) => Math.max(1, Math.min(60, Math.round(n) || 1));
const clampDepth = (n: number | undefined) => Math.max(1, Math.min(3, Math.round(n ?? 1)));

/** The frontier design for a find, re-rolled (deterministically) until it is one the game can make. */
export function designFor(seed: string, ctx: BlueprintContext, cap: FindCap = {}): FrontierBlueprint {
  // `max` joins the design's context only when given, so every find without one keeps the id it always had.
  const dctx = { biome: ctx.area, depth: clampDepth(ctx.depth), level: clampLevel(ctx.level), source: designSource(ctx), sourceId: ctx.sourceId, ...(cap.max !== undefined ? { max: cap.max } : {}) };
  const first = frontierDesign(seed, dctx);
  if (MAKEABLE.has(first.branch)) return first;
  for (let k = 1; k < 8; k++) {
    const d = frontierDesign(`${seed}|again${k}`, dctx);
    if (MAKEABLE.has(d.branch)) return d;
  }
  // Still none: the same discipline, a branch picked from the seed.
  const list = GAME_BRANCHES[first.tree];
  return frontierDesign(seed, { ...dctx, branch: list[hashSeed(`${seed}|branch`) % list.length] });
}

function materialsOf(d: FrontierBlueprint): { materialId: MaterialId; quantity: number }[] {
  const out = new Map<MaterialId, number>();
  for (const m of d.materials) {
    // The workshop's Emberhold iron is the game's iron ore. (Until 4 Dec 2026 it was dropped, leaving 1 in 60 recipes with no metal.)
    const id = RESOURCES[m.id]?.game ?? m.id;
    if (isMaterialId(id)) out.set(id, Math.min(BLUEPRINT_LIMITS.quantity, (out.get(id) ?? 0) + Math.max(1, Math.round(m.qty))));
  }
  return [...out].slice(0, BLUEPRINT_LIMITS.materials).map(([materialId, quantity]) => ({ materialId, quantity }));
}

/** Turn a frontier design into the game's sealed blueprint. */
export function convertDesign(seed: string, ctx: BlueprintContext, d: FrontierBlueprint): GeneratedBlueprint {
  const area = ctx.area as FrontierArea;
  const depth = clampDepth(ctx.depth);
  const level = clampLevel(ctx.level);
  const context: BlueprintContext = { area, source: ctx.source, sourceId: ctx.sourceId, level, depth };
  const id = `gbp_${hashHex(stableStringify({ g: GENERATOR, seed, ctx: context })).slice(0, 16)}`;
  const tier = Math.max(0, RARITY_ORDER.indexOf(d.rarity));
  const rarity = RARITY_ORDER[tier];
  const label = `${rarity[0].toUpperCase()}${rarity.slice(1)}`;
  const branchName = BRANCHES[d.branch]?.label ?? d.branch;
  const mats = materialsOf(d);
  const place = BIOME[area]?.zones[depth - 1]?.name ?? BIOME[area]?.name ?? area;
  const description = `A ${rarity} ${(ITEM_NAME[d.branch] ?? branchName).toLowerCase()} ${d.tree === 'alchemy' ? 'recipe' : 'pattern'} from ${place}, worked in ${mats
    .slice(0, 3)
    .map((m) => materialName(m.materialId).toLowerCase())
    .join(', ')}.`.slice(0, BLUEPRINT_LIMITS.lore);
  // The design's name with the item's own name in place of the branch label ("Hoar Lashed tools" → "Hoar Lashed Pickaxe").
  const item = ITEM_NAME[d.branch] ?? branchName;
  // Below Epic the design names an item by its branch alone; the game adds the path ("Ashfall Cape").
  const plain = d.name === branchName;
  const name = (plain ? `${BIOME[area]?.words.place ?? ''} ${item}`.trim() : d.name.endsWith(branchName) ? `${d.name.slice(0, d.name.length - branchName.length)}${item}` : d.name).slice(0, BLUEPRINT_LIMITS.name);
  const setPieces = d.set ? (FRONTIER_SETS.find((s) => s.id === d.set!.id)?.pieces.length ?? d.set.pieces.length) : 0;
  const told = d.set ? d.lore.replace(`One of the ${d.set.pieces.length} pieces`, `One of the ${setPieces} pieces`) : d.lore;
  const lore = told.replace(`${branchName.toLowerCase()} pattern`, `${item.toLowerCase()} ${d.tree === 'alchemy' ? 'recipe' : 'pattern'}`).replace(d.name, name).slice(0, BLUEPRINT_LIMITS.lore);
  const blends = PATH_BLENDS[area];
  const blend = blends[hashSeed(`${d.design.spec.seed}|blend`) % blends.length];

  let piece: BlueprintDefinition;
  let brew: BrewSpec | undefined;
  if (d.tree === 'alchemy') {
    // A brewing recipe. Its piece describes it (and carries the item branch); it can't be forged.
    const inputs = mats.map((m) => ({ ...m, quantity: Math.min(20, m.quantity) }));
    brew = { output: BREW_OUTPUT[d.branch] ?? 'healing_salve', inputs, quality: Math.round(Math.min(0.3, 0.05 + 0.05 * tier) * 100) / 100, extra: tier >= 4 ? 2 : tier >= 2 ? 1 : 0 };
    const base = BLUEPRINTS.iron_band;
    piece = {
      ...base,
      id,
      name,
      family: 'potion' as BlueprintDefinition['family'],
      branch: 'alchemy',
      itemBranch: d.branch,
      tier: `${label} recipe`,
      description,
      materials: inputs,
      buffer: { ...base.buffer, min: 0, standardBatch: 1 },
      masteryRequirement: 1 + 3 * tier,
      craftable: false,
      equip: undefined,
      look: undefined,
    };
  } else {
    const base = BLUEPRINTS[BASE_FOR[d.branch]?.[depth >= 2 ? 1 : 0] ?? 'iron_longsword'] ?? BLUEPRINTS.iron_longsword;
    const armor = base.baseDefense !== undefined;
    const up = 1 + 0.05 * tier;
    // Any design of the type the Workshop draws, led by the blend's family (the branch's own shorter list kept the
    // cloth ones, from branches the game can't make yet, out of reach). A set keeps the design it was given, or for an
    // 'auto' branch one hashed from its seed, shared by the set.
    const given = d.design.spec.shape && d.design.spec.shape !== 'auto' ? d.design.spec.shape : undefined;
    const designed = base.look && !(d.set && given) ? pickDesign(base.look.type, blend, d.design.spec.seed) : undefined;
    const shape = designed ?? given ?? base.look?.shape;
    piece = {
      ...base,
      id,
      name,
      itemBranch: d.branch,
      tier: `${label} pattern`,
      description,
      baseDamage: armor ? base.baseDamage : Math.round(base.baseDamage * up),
      baseStagger: armor ? base.baseStagger : Math.round(base.baseStagger * up),
      ...(armor ? { baseDefense: Math.round((base.baseDefense ?? 0) * (1 + 0.06 * tier)) } : {}),
      materials: mats.length ? mats : base.materials,
      buffer: { ...base.buffer, min: base.buffer.min + Math.floor(tier / 2), standardBatch: base.buffer.standardBatch + Math.floor(tier / 2) },
      masteryRequirement: base.masteryRequirement + 3 * tier,
      craftable: true,
      masteryXp: { quick: base.masteryXp.quick + 5 * tier, masterwork: base.masteryXp.masterwork + 10 * tier },
      ...(base.look ? { look: { ...base.look, ...(shape ? { shape } : {}), blend } } : {}),
    };
    if (!base.look) delete (piece as { look?: unknown }).look;
  }
  if (piece.equip === undefined) delete (piece as { equip?: unknown }).equip;
  if (piece.look === undefined) delete (piece as { look?: unknown }).look;
  return sealBlueprint({
    id,
    generator: GENERATOR,
    seed,
    context,
    rarity,
    name,
    lore,
    piece,
    ...(d.set ? { set: { id: d.set.id, name: d.set.name.slice(0, BLUEPRINT_LIMITS.name), pieces: Math.min(BLUEPRINT_LIMITS.setPieces, setPieces) } } : {}),
    ...(brew ? { brew } : {}),
    requirement: { branch: d.tree, level: piece.masteryRequirement },
    worth: blueprintWorth(rarity, Math.min(20, level)),
  });
}
