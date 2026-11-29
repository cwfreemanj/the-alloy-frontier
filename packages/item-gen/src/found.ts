/**
 * Generated ("found") blueprints: the records, sealing and validation the game relies on
 * (docs/blueprint-contract.md), and the creative director's generator (contract section 1), which replaced the
 * stand-in. The rest of the game only relies on the `GeneratedBlueprint` shape and on `sealBlueprint` /
 * `validateBlueprint`, so blueprints already in saves (sealed by the stand-in) stay valid.
 */
import { BLUEPRINTS, getBlueprint, type BlueprintDefinition } from './blueprints';
import { isMaterialId } from './materials';
import { FRONTIER_MATERIALS, type FrontierMaterialId } from './frontierMaterials';
import { Rng, hashHex, stableStringify } from './rng';
import { RARITY_ORDER, type MaterialId, type Rarity } from './types';

export type BlueprintArea = 'village' | 'trail' | 'quarry' | 'foundry';
export type BlueprintSource = 'enemy' | 'chest' | 'environment' | 'quest' | 'trade';

/** Where and why a blueprint is being made. The server fills this in. */
export interface BlueprintContext {
  area: BlueprintArea;
  source: BlueprintSource;
  /** The enemy type, container id or quest step. */
  sourceId: string;
  /** The area's current enemy level (adaptive world), 1-10. */
  level: number;
}

/** One found blueprint: it teaches one item (a set piece is its own blueprint). */
export interface GeneratedBlueprint {
  /** 'gbp_' + a hash of the generator, seed and context. */
  id: string;
  generator: { name: string; version: number };
  seed: string;
  context: BlueprintContext;
  rarity: Rarity;
  name: string;
  lore: string;
  /** What it makes, in the standard blueprint format; `piece.id` is the blueprint's id. */
  piece: BlueprintDefinition;
  set?: { id: string; name: string; pieces: number };
  requirement: { branch: 'smithing' | 'crafting' | 'alchemy'; level: number };
  worth: number;
  /** Hash of everything above (tampering check). */
  integrity: string;
}

export const BLUEPRINT_LIMITS = { name: 48, lore: 600, setPieces: 8, materials: 6, quantity: 99, worth: 1_000_000, level: 1000 } as const;

const AREAS: readonly BlueprintArea[] = ['village', 'trail', 'quarry', 'foundry'];
const SOURCES: readonly BlueprintSource[] = ['enemy', 'chest', 'environment', 'quest', 'trade'];
const SLOTS = ['weapon', 'offhand', 'head', 'shoulders', 'neck', 'cape', 'chest', 'belt', 'hands', 'legs', 'feet', 'ring', 'tool'];

// ---------------------------------------------------------------- sealing and validation

function body(bp: Omit<GeneratedBlueprint, 'integrity'> | GeneratedBlueprint): Omit<GeneratedBlueprint, 'integrity'> {
  const { integrity: _i, ...rest } = bp as GeneratedBlueprint;
  return rest;
}

/** Seal a blueprint: its integrity hash covers every field. */
export function sealBlueprint(bp: Omit<GeneratedBlueprint, 'integrity'>): GeneratedBlueprint {
  return { ...bp, integrity: hashHex(stableStringify(body(bp))) };
}

const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

/** Whether a blueprint definition is one the forge can safely use (a generated piece, or one copied into an item). */
export function validPiece(p: unknown): p is BlueprintDefinition {
  if (!p || typeof p !== 'object') return false;
  const b = p as BlueprintDefinition;
  if (!str(b.id, 64) || !str(b.name, BLUEPRINT_LIMITS.name) || !str(b.family, 32) || typeof b.tier !== 'string' || typeof b.description !== 'string' || b.description.length > BLUEPRINT_LIMITS.lore) return false;
  if (!num(b.baseDamage, 0, 10_000) || !num(b.baseAttackSpeed, 0.1, 10) || !num(b.baseStagger, 0, 10_000) || !num(b.baseStaminaMultiplier, 0.1, 10)) return false;
  if (b.baseDefense !== undefined && !num(b.baseDefense, 0, 10_000)) return false;
  if (b.itemBranch !== undefined && !str(b.itemBranch, 32)) return false;
  if (b.equip !== undefined && (!b.equip || !SLOTS.includes(b.equip.slot))) return false;
  if (!Array.isArray(b.materials) || b.materials.length === 0 || b.materials.length > BLUEPRINT_LIMITS.materials) return false;
  for (const m of b.materials) if (!m || !isMaterialId(m.materialId) || !Number.isInteger(m.quantity) || m.quantity < 1 || m.quantity > BLUEPRINT_LIMITS.quantity) return false;
  if (!b.buffer || !isMaterialId(b.buffer.materialId) || !Number.isInteger(b.buffer.min) || b.buffer.min < 0 || b.buffer.min > BLUEPRINT_LIMITS.quantity || !Number.isInteger(b.buffer.standardBatch) || b.buffer.standardBatch < 1) return false;
  if (!num(b.masteryRequirement, 0, BLUEPRINT_LIMITS.level) || typeof b.craftable !== 'boolean') return false;
  if (!Array.isArray(b.modes) || !b.modes.length || b.modes.some((m) => m !== 'quick' && m !== 'masterwork')) return false;
  if (!Array.isArray(b.allowedSpecializations) || !b.allowedSpecializations.length || !Array.isArray(b.potentialImbuements)) return false;
  if (!b.masteryXp || !num(b.masteryXp.quick, 0, 10_000) || !num(b.masteryXp.masterwork, 0, 10_000)) return false;
  if (!b.visual || typeof b.visual !== 'object' || !num(b.visual.length, 0.1, 5)) return false;
  return true;
}

/** Whether something is an intact generated blueprint (shape, bounds and seal). */
export function validateBlueprint(raw: unknown): raw is GeneratedBlueprint {
  if (!raw || typeof raw !== 'object') return false;
  const b = raw as GeneratedBlueprint;
  if (!str(b.id, 64) || !b.id.startsWith('gbp_') || !str(b.seed, 128) || !b.generator || !str(b.generator.name, 32) || !num(b.generator.version, 0, 1e6)) return false;
  const c = b.context;
  if (!c || !AREAS.includes(c.area) || !SOURCES.includes(c.source) || !str(c.sourceId, 64) || !num(c.level, 0, 100)) return false;
  if (!RARITY_ORDER.includes(b.rarity) || !str(b.name, BLUEPRINT_LIMITS.name) || typeof b.lore !== 'string' || b.lore.length > BLUEPRINT_LIMITS.lore) return false;
  if (!validPiece(b.piece) || b.piece.id !== b.id) return false;
  if (b.set !== undefined && (!b.set || !str(b.set.id, 64) || !str(b.set.name, BLUEPRINT_LIMITS.name) || !Number.isInteger(b.set.pieces) || b.set.pieces < 1 || b.set.pieces > BLUEPRINT_LIMITS.setPieces)) return false;
  if (!b.requirement || !['smithing', 'crafting', 'alchemy'].includes(b.requirement.branch) || !num(b.requirement.level, 0, BLUEPRINT_LIMITS.level)) return false;
  if (!num(b.worth, 0, BLUEPRINT_LIMITS.worth)) return false;
  return typeof b.integrity === 'string' && b.integrity === hashHex(stableStringify(body(b)));
}

// ---------------------------------------------------------------- the generator (creative director)

/** The chance a blueprint drops, per source (contract section 1). Container keys match the containers' kinds. */
export const BLUEPRINT_DROP = {
  /** A defeated enemy (elites much more). */
  enemy: 0.05,
  elite: 0.5,
  /** Searching: chests and trail caches often, barrels rarely. */
  chest: 0.3,
  cache: 0.2,
  barrel: 0.02,
} as const;

/**
 * Resource rarity of the game's materials (contract: `RESOURCE_RARITY`), the frontier's included (from
 * `@alloy/frontier`'s data, docs/frontier-systems.md).
 */
export const RESOURCE_RARITY: Record<MaterialId, Rarity> = {
  iron_ore: 'common',
  ironwood: 'common',
  binding_flux: 'common',
  emberleaf: 'common',
  ironglass: 'uncommon',
  healing_salve: 'common',
  stamina_tonic: 'common',
  // The frontier materials carry the workshop's rarity (stage 1).
  ...(Object.fromEntries(Object.entries(FRONTIER_MATERIALS).map(([id, m]) => [id, m.rarity])) as Record<FrontierMaterialId, Rarity>),
};

/** A blueprint's coin worth: fixed by its rarity, stepped up a little by the area's level. */
export const BLUEPRINT_WORTH: Record<Rarity, number> = { common: 25, uncommon: 80, rare: 260, epic: 840, legendary: 2700, mythic: 8600 };
export function blueprintWorth(rarity: Rarity, level: number): number {
  return Math.round((BLUEPRINT_WORTH[rarity] * (1 + Math.max(0, level) / 20)) / 5) * 5;
}

/** The standard patterns a found blueprint is drawn from, by area (what the forge already knows how to make). */
const BASES: Record<BlueprintArea, string[]> = {
  village: ['iron_longsword', 'iron_mace', 'iron_shield', 'iron_helmet'],
  trail: ['iron_longsword', 'tempered_longsword', 'iron_mace', 'iron_shield', 'iron_helmet', 'iron_chestplate', 'iron_platelegs'],
  quarry: ['ironglass_longsword', 'ironglass_mace', 'ironglass_shield', 'ironglass_helmet', 'ironglass_chestplate', 'ironglass_platelegs'],
  foundry: ['tempered_longsword', 'ironglass_longsword', 'ironglass_mace', 'ironglass_shield', 'ironglass_chestplate', 'ironglass_platelegs'],
};
/** Workshop silhouettes a design may take (all known to the game's look generator). */
const SHAPES: Record<string, string[]> = {
  mace: ['flanged', 'spiked', 'cog', 'cage', 'hammer', 'turned'],
  shield: ['round', 'heater', 'kite', 'tower', 'cog', 'buckler'],
  helmet: ['kettle', 'crested', 'greathelm', 'horned', 'hood'],
  chest: ['plate', 'lamellar', 'brigandine', 'jerkin'],
  legs: ['platelegs', 'lamellar', 'splint', 'breeches'],
};
/** Each area's resources set its look: the workshop blends that match what is gathered there. */
const AREA_BLENDS: Record<BlueprintArea, string[]> = {
  village: ['emberhold_smithy'],
  trail: ['emberhold_smithy', 'ironwood_ranger', 'briarheart'],
  quarry: ['quarry_glass', 'prism_ember', 'frostglass'],
  foundry: ['foundry_core', 'coalward', 'ion_assembly'],
};
const AREA: Record<BlueprintArea, { name: string; words: string[]; materials: string }> = {
  village: { name: 'Emberhold', words: ['Hearth', 'Watch', 'Ember'], materials: 'red Emberhold iron and flux' },
  trail: { name: 'the Ironwood Trail', words: ['Ironwood', 'Trailwarden', 'Briar'], materials: 'iron-hard timber and trail iron' },
  quarry: { name: 'the Ironglass Quarry', words: ['Quarry', 'Glasswright', 'Prism'], materials: 'cyan ironglass grown through iron' },
  foundry: { name: 'the Dormant Foundry', words: ['Foundry', 'Cinder', 'Warden'], materials: 'basalt plate, cinder and copper conduits' },
};
const RARITY_WORDS: Record<Rarity, string[]> = {
  common: ['Plain', 'Sturdy', 'Frontier'],
  uncommon: ['Fine', 'Balanced', 'Watchman’s'],
  rare: ['Etched', 'Tempered', 'Scout’s'],
  epic: ['Gilded', 'Compact', 'Masterwrought'],
  legendary: ['Meridian', 'Sunforged', 'Oathbound'],
  mythic: ['Aetherbound', 'First Forge', 'Starsteel'],
};
const SOURCE_LORE: Record<BlueprintSource, string> = {
  enemy: 'Taken from a fallen foe; the vellum still smells of smoke.',
  chest: 'Folded small and tucked beneath a false bottom.',
  environment: 'Scratched into slate by a smith who never came back for it.',
  quest: 'Given in thanks, with instructions to make good use of it.',
  trade: 'Passed from hand to hand along the frontier.',
};
const VOICES = ['never quench it in still water', 'the flux must go in hot or not at all', 'three were made; this pattern is the last', 'the old Order paid in coin and favours for one of these', 'it sings when the inlay is set right'];

/** How often a found armour blueprint is a set piece. The creative director asked for sets to be rare (2026-11-28). */
export const SET_CHANCE = 0.05;
/** One set per area. Every piece of a set shares one design: the set's blend and a silhouette fixed per type. */
const SETS: Record<BlueprintArea, { id: string; name: string; pieces: number; blend: string }> = {
  village: { id: 'set_emberhold_watch', name: 'Emberhold Watch', pieces: 4, blend: 'emberhold_smithy' },
  trail: { id: 'set_ironwood_ranger', name: 'Ironwood Ranger', pieces: 4, blend: 'ironwood_ranger' },
  quarry: { id: 'set_quarry_warden', name: 'Quarry Warden', pieces: 4, blend: 'quarry_glass' },
  foundry: { id: 'set_foundry_core', name: 'Foundry Core', pieces: 4, blend: 'foundry_core' },
};
const pickOf = <T>(r: Rng, a: readonly T[]): T => a[Math.floor(r.next() * a.length) % a.length];
const hashPick = <T>(key: string, a: readonly T[]): T => a[parseInt(hashHex(key).slice(0, 8), 16) % a.length];

const GENERATOR = { name: 'frontier', version: 1 };

/**
 * Make a found blueprint (contract section 1). Its rarity comes from three things, as designed:
 *   - the rarity of the resources it asks for (RESOURCE_RARITY),
 *   - the item level (the area's adaptive level, 1-10),
 *   - the design's potential (a seeded roll; chests and quests lean higher).
 * Rarer designs ask for more material and a higher smithing level, and are worth more (fixed by rarity).
 * The look comes from the area's resources; set pieces share their set's design. Pure: same inputs, same blueprint.
 */
export function generateBlueprint(seed: string, ctx: BlueprintContext): GeneratedBlueprint {
  const r = new Rng(`blueprint:${GENERATOR.name}:${GENERATOR.version}:${seed}:${stableStringify(ctx)}`);
  const level = Math.max(1, Math.min(10, Math.floor(ctx.level) || 1));
  const base = getBlueprint(pickOf(r, BASES[ctx.area])) ?? BLUEPRINTS.iron_longsword;
  const armor = base.baseDefense !== undefined;
  const set = armor && r.next() < SET_CHANCE ? SETS[ctx.area] : undefined;
  // Rarity: resources, item level and potential.
  const tierOf = (m: { materialId: MaterialId; quantity: number }) => RARITY_ORDER.indexOf(RESOURCE_RARITY[m.materialId] ?? 'common');
  const qty = base.materials.reduce((a, m) => a + m.quantity, 0) || 1;
  const resource = base.materials.reduce((a, m) => a + tierOf(m) * m.quantity, 0) / qty;
  const potential = r.next();
  const bonus = ctx.source === 'chest' ? 0.3 : ctx.source === 'quest' ? 0.5 : 0;
  const score = 0.5 * resource * 2 + 0.3 * (level / 10) * 5 + 0.2 * potential * 5 + bonus;
  let tier = Math.max(0, Math.min(5, Math.round(score - 0.6)));
  if (set) tier = Math.max(tier, 2);
  const rarity = RARITY_ORDER[tier];
  // Design: the area's look, or the set's.
  const id = `gbp_${hashHex(stableStringify({ g: GENERATOR, seed, ctx })).slice(0, 16)}`;
  const shapes = base.look ? SHAPES[base.look.type] : undefined;
  const look = base.look
    ? {
        ...base.look,
        ...(shapes ? { shape: set ? hashPick(`${set.id}:${base.look.type}`, shapes) : pickOf(r, shapes) } : {}),
        blend: set ? set.blend : pickOf(r, AREA_BLENDS[ctx.area]),
      }
    : undefined;
  const word = set ? set.name : `${pickOf(r, RARITY_WORDS[rarity])}${tier >= 3 ? ` ${pickOf(r, AREA[ctx.area].words)}` : ''}`;
  const name = `${word} ${base.name}`.slice(0, BLUEPRINT_LIMITS.name);
  const up = 1 + 0.05 * tier;
  const piece: BlueprintDefinition = {
    ...base,
    id,
    name,
    tier: `${rarity[0].toUpperCase()}${rarity.slice(1)} pattern`,
    description: `A ${rarity} ${base.name.toLowerCase()} pattern from ${AREA[ctx.area].name}, worked in ${AREA[ctx.area].materials}.`.slice(0, BLUEPRINT_LIMITS.lore),
    baseDamage: armor ? base.baseDamage : Math.round(base.baseDamage * up),
    baseStagger: armor ? base.baseStagger : Math.round(base.baseStagger * up),
    ...(armor ? { baseDefense: Math.round((base.baseDefense ?? 0) * (1 + 0.06 * tier)) } : {}),
    materials: base.materials.map((m) => ({ ...m, quantity: Math.min(BLUEPRINT_LIMITS.quantity, m.quantity + Math.floor(tier / 2)) })),
    buffer: { ...base.buffer, min: base.buffer.min + Math.floor(tier / 2), standardBatch: base.buffer.standardBatch + Math.floor(tier / 2) },
    masteryRequirement: base.masteryRequirement + 3 * tier,
    craftable: true,
    masteryXp: { quick: base.masteryXp.quick + 5 * tier, masterwork: base.masteryXp.masterwork + 10 * tier },
    ...(look ? { look } : {}),
  };
  const lore = `${SOURCE_LORE[ctx.source]} ${set ? `One of the ${set.pieces} pieces of the ${set.name}. ` : ''}A smith’s hand notes: “${pickOf(r, VOICES)}.”`.slice(0, BLUEPRINT_LIMITS.lore);
  return sealBlueprint({ id, generator: GENERATOR, seed, context: { ...ctx, level }, rarity, name, lore, piece, ...(set ? { set: { id: set.id, name: set.name, pieces: set.pieces } } : {}), requirement: { branch: 'smithing', level: piece.masteryRequirement }, worth: blueprintWorth(rarity, level) });
}

/**
 * Blueprints from NPCs and quests (AF-025; the creative director listed both as sources on 2026-11-28).
 * STAND-IN numbers, theirs to change: Bram offers two found blueprints a day, at twice their worth, and Orla
 * gives one when the main quest ends.
 */
export const BLUEPRINT_SHOP = { offers: 2, markup: 2 } as const;
export const QUEST_BLUEPRINT = { area: 'foundry', level: 3 } as const;

/** The shop's day: a new set of offers every real (UTC) day. STAND-IN until the "day" decision (AF-012). */
export function shopDay(now: number): number {
  return Math.floor(now / 86_400_000);
}

/** Bram's blueprints for sale on a day, for one character (the same character and day give the same ones). */
export function shopBlueprints(character: string, day: number): GeneratedBlueprint[] {
  const out: GeneratedBlueprint[] = [];
  for (let i = 0; i < BLUEPRINT_SHOP.offers; i++) {
    out.push(generateBlueprint(`shop:bram:${character}:${day}:${i}`, { area: i % 2 === 0 ? 'trail' : 'quarry', source: 'trade', sourceId: 'bram', level: 2 + 2 * i }));
  }
  return out;
}

/** What Bram asks for a blueprint. */
export function shopPrice(bp: GeneratedBlueprint): number {
  return Math.round(bp.worth * BLUEPRINT_SHOP.markup);
}

/** The blueprint Orla gives when the main quest ends. */
export function questBlueprint(character: string, step: string): GeneratedBlueprint {
  return generateBlueprint(`quest:${character}:${step}`, { area: QUEST_BLUEPRINT.area, source: 'quest', sourceId: step, level: QUEST_BLUEPRINT.level });
}
