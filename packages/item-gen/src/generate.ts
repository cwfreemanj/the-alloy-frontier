/**
 * Deterministic procedural equipment generation (GDD 2.6, 4.11, 6.12; AF-004).
 *
 * Same seed + inputs + GENERATOR_VERSION => identical ItemInstance (apart from the
 * caller-supplied itemId/createdAt, which are also inputs). Final stats are
 * snapshotted into `result` so later balance changes never silently alter items.
 */
import { AWAKENINGS, awakeningOf, checkAwakening, resonanceOf, type HandSign } from './awakenings';
import { ARMOR_FINISH_MODS, ARMOR_PATTERN_MODS, applyArmorModifier } from './processes';
import { getBlueprint, type BlueprintDefinition } from './blueprints';
import { validPiece } from './found';
import {
  BALANCE_VERSION,
  GENERATOR_VERSION,
  LIMITS,
  SPECIALIZATIONS,
  TEMPERS,
  applyModifier,
  bufferFactor,
  clamp01,
  forgeFactor,
  formulaDamage,
  materialFactor,
  sanitize,
  smithFactor,
  type StatModifier,
} from './formulas';
import { MATERIALS } from './materials';
import { RARITY_AFFIX_COUNT, armorRating, equipmentRating, minRarity, rarityFromScore } from './rating';
import { Rng, hashHex, stableStringify } from './rng';
import { patternOf, pieceEffects, pieceName, powerOf, slotMaterial, type FilledSlot, type SlotEffects } from './slots';
import type {
  Affix,
  ConsumedMaterial,
  ForgeMode,
  GearBonuses,
  ForgeStageResult,
  HeatLevel,
  ItemInstance,
  ItemSource,
  Rarity,
  Specialization,
  TemperStrategy,
  WeaponStats,
} from './types';

export interface ImbuementDefinition {
  id: string;
  name: string;
  description: string;
  /** Active abilities occupy a hotkey slot (GDD 4.15). */
  active: boolean;
  staminaCost: number;
  cooldown: number;
  radius: number;
  damageMultiplier: number;
  staggerMultiplier: number;
}

/** Every ability a piece can wake, in the shape the menus have always read (built from AWAKENINGS, docs/awakenings.md). */
export const IMBUEMENTS: Record<string, ImbuementDefinition> = Object.fromEntries(
  Object.values(AWAKENINGS).map((a) => [
    a.id,
    { id: a.id, name: a.name, description: a.description, active: a.kind === 'key', staminaCost: a.staminaCost, cooldown: a.cooldown, radius: a.radius, damageMultiplier: a.damageMultiplier, staggerMultiplier: a.staggerMultiplier },
  ]),
);

interface AffixDefinition extends Affix {
  mod: StatModifier;
  mythicOnly?: boolean;
}

export const AFFIXES: AffixDefinition[] = [
  { id: 'honed', name: 'Honed', description: '+5% damage', mod: { damage: 1.05 } },
  { id: 'swift', name: 'Swift', description: '+5% attack speed', mod: { attackSpeed: 1.05 } },
  { id: 'tempered_spine', name: 'Tempered Spine', description: '+12% stagger', mod: { stagger: 1.12 } },
  { id: 'featherbalanced', name: 'Featherbalanced', description: '-8% stamina cost', mod: { staminaCostMultiplier: 0.92 } },
  { id: 'keen_eye', name: 'Keen Eye', description: '+4% critical chance', mod: { critChance: 0.04 } },
  {
    id: 'maker_resonance',
    name: "Maker's Resonance",
    description: '+10% damage and stagger',
    mod: { damage: 1.1, stagger: 1.1 },
    mythicOnly: true,
  },
];

/**
 * Armor and shield affixes (forge expansion). STARTER VALUES, like the armor blueprints. They change
 * the item's defense or give flat bonuses while it is worn (docs/equipment-contract.md).
 */
interface ArmorAffixDefinition extends Affix {
  defense?: number;
  bonuses?: GearBonuses;
  mythicOnly?: boolean;
}

export const ARMOR_AFFIXES: ArmorAffixDefinition[] = [
  { id: 'reinforced', name: 'Reinforced', description: '+8% defense', defense: 1.08 },
  { id: 'padded', name: 'Padded', description: '+12 max health', bonuses: { maxHealth: 12 } },
  { id: 'unburdened', name: 'Unburdened', description: '+10 max stamina', bonuses: { maxStamina: 10 } },
  { id: 'stalwart', name: 'Stalwart', description: '+1 Vitality', bonuses: { attributes: { vitality: 1 } } },
  { id: 'enduring', name: 'Enduring', description: '+1 Endurance', bonuses: { attributes: { endurance: 1 } } },
  { id: 'bulwark_resonance', name: 'Bulwark Resonance', description: '+15% defense and +20 max health', defense: 1.15, bonuses: { maxHealth: 20 }, mythicOnly: true },
];

/** A perk multiplier, bounded (1 when absent or nonsense). */
const perkMul = (m: number | undefined): number => (typeof m === 'number' && Number.isFinite(m) ? Math.max(1, Math.min(2, m)) : 1);

/** An accessory's base bonuses, scaled by craftsmanship (attributes stay whole numbers, at least their base). */
function scaleBonuses(b: GearBonuses | undefined, k: number): GearBonuses {
  if (!b) return {};
  const f = Number.isFinite(k) ? Math.max(0.5, Math.min(8, k)) : 1;
  const out: GearBonuses = {};
  if (b.maxHealth) out.maxHealth = Math.round(b.maxHealth * f);
  if (b.maxStamina) out.maxStamina = Math.round(b.maxStamina * f);
  if (b.attributes) out.attributes = Object.fromEntries(Object.entries(b.attributes).map(([a, v]) => [a, Math.max(v, Math.floor(v * f))]));
  return out;
}

/** Add one set of gear bonuses to another. */
function addBonuses(a: GearBonuses, b: GearBonuses | undefined): GearBonuses {
  if (!b) return a;
  const out: GearBonuses = { ...a };
  if (b.maxHealth) out.maxHealth = (out.maxHealth ?? 0) + b.maxHealth;
  if (b.maxStamina) out.maxStamina = (out.maxStamina ?? 0) + b.maxStamina;
  if (b.attributes) {
    out.attributes = { ...(out.attributes ?? {}) };
    for (const [k, v] of Object.entries(b.attributes)) out.attributes[k] = (out.attributes[k] ?? 0) + v;
  }
  return out;
}

export interface GenerationInput {
  itemId: string;
  seed: string;
  blueprintId: string;
  source: ItemSource;
  mode: ForgeMode | 'merchant' | 'quest';
  materials: ConsumedMaterial[];
  bufferQuantity: number;
  maker: { id: string; name: string; mastery: number };
  /** Masterwork puzzle score 0..1 (server must derive it from evidence, never trust a client value). */
  forgeScore?: number;
  specialization?: Specialization;
  temper?: TemperStrategy;
  stages?: ForgeStageResult[];
  createdAt: number;
  /** Used for merchant/quest stock that consumes no lots. */
  fixedMaterialQuality?: number;
  /** A found blueprint's definition (its id is `blueprintId`). Copied into the item. */
  blueprint?: BlueprintDefinition;
  /**
   * What fills each slot (slots.ts), for a pattern whose materials can be chosen: it decides the piece's power and
   * what its materials add. Missing (merchant, quest, tools): the skill formula alone, as before.
   */
  slots?: readonly FilledSlot[];
  /** A found pattern's rarity: the better it is, the stronger the piece. Standard patterns are common. */
  patternRarity?: Rarity;
  /** The set its blueprint belongs to, if any (found blueprints). */
  set?: { id: string; name: string };
  /** For showing what a piece would be: a middling rarity roll and no rolled affixes. Never for a real one. */
  forecast?: boolean;
  /**
   * The maker's perks (proficiency tree), as multipliers the authority worked out: damage (weapons),
   * defense (armor) and a rarity bonus added to the roll's score. `perks` names them for the record.
   */
  bonus?: { damage?: number; defense?: number; rarity?: number; perks?: string[]; affixes?: number; maxStamina?: number };
  /**
   * How a masterwork was heated and struck, for a named piece's signs (docs/awakenings.md). The authority reads these
   * from the evidence it replayed, never from the browser. The shard and the quench come from `slots` and `temper`.
   */
  signs?: { heat?: HeatLevel; hand?: readonly HandSign[] };
}

function weightedQuality(mats: ConsumedMaterial[], filter: (m: ConsumedMaterial) => boolean): number | undefined {
  let q = 0;
  let n = 0;
  for (const m of mats) {
    if (!filter(m)) continue;
    const qty = sanitize(m.quantity, 1e9);
    q += clamp01(m.quality) * qty;
    n += qty;
  }
  return n > 0 ? q / n : undefined;
}

const round = (x: number, dp: number) => {
  const f = 10 ** dp;
  return Math.round(x * f) / f;
};

function finalizeStats(s: WeaponStats): WeaponStats {
  return {
    damage: Math.max(1, Math.min(LIMITS.maxStat, Math.round(s.damage))),
    attackSpeed: round(Math.max(0.25, Math.min(4, s.attackSpeed)), 3),
    stagger: round(Math.max(0, Math.min(LIMITS.maxStat, s.stagger)), 1),
    staminaCostMultiplier: round(Math.max(0.1, Math.min(4, s.staminaCostMultiplier)), 3),
    critChance: round(clamp01(s.critChance), 3),
  };
}

export function computeIntegrity(item: Omit<ItemInstance, 'integrity' | 'history' | 'customName'>): string {
  const { itemId, seed, generatorVersion, balanceVersion, blueprintId, materials, buffer, forge, result, createdAt, source, blueprint } = item;
  // `blueprint` only when present, so items made before found blueprints keep their hash.
  return hashHex(
    stableStringify({ itemId, seed, generatorVersion, balanceVersion, blueprintId, materials, buffer, forge, result, createdAt, source, ...(blueprint ? { blueprint } : {}) }),
  );
}

export function verifyIntegrity(item: ItemInstance): boolean {
  return computeIntegrity(item) === item.integrity;
}

export class GenerationError extends Error {}

export function generateItem(input: GenerationInput): ItemInstance {
  const bp = input.blueprint && input.blueprint.id === input.blueprintId ? input.blueprint : getBlueprint(input.blueprintId);
  if (!bp) throw new GenerationError(`Unknown blueprint ${input.blueprintId}`);
  const rng = new Rng(`${input.seed}:${GENERATOR_VERSION}`);

  const mode = input.mode;
  const mastery = sanitize(input.maker.mastery, LIMITS.maxMastery);
  const specialization: Specialization = mode === 'masterwork' ? (input.specialization ?? 'balanced') : 'balanced';
  const temper: TemperStrategy = mode === 'masterwork' ? (input.temper ?? 'oil') : 'none';
  const score = mode === 'masterwork' ? clamp01(input.forgeScore ?? 0) : 0.5;

  // What the smith added to the recipe (an optional shard, say) has its own effect; its quality doesn't scale the piece.
  const added = new Set(input.slots?.filter((x) => !x.recipe).map((x) => x.materialId));
  const nonBuffer = (m: ConsumedMaterial) => MATERIALS[m.materialId]?.kind !== 'buffer' && !added.has(m.materialId);
  const materialQuality = clamp01(weightedQuality(input.materials, nonBuffer) ?? input.fixedMaterialQuality ?? 0.5);
  const catalystQuality =
    weightedQuality(input.materials, (m) => MATERIALS[m.materialId]?.kind === 'catalyst' && !added.has(m.materialId)) ?? materialQuality;

  const sf = smithFactor(mastery);
  // The slots decide how much of the maker's skill the piece can hold (never less than the plain skill factor).
  const pattern = input.slots ? patternOf(bp) : null;
  const made = pattern && input.slots ? powerOf(bp, input.slots, mastery, input.patternRarity) : null;
  const power = made?.power ?? sf;
  const extra: SlotEffects = pattern && input.slots ? pieceEffects(bp, pattern, input.slots, input.patternRarity) : { affixes: [], weapon: [], defense: 1, flat: 0, bonuses: {} };
  const mf = materialFactor(materialQuality);
  const bufferQty = sanitize(Math.floor(input.bufferQuantity), LIMITS.maxBufferQuantity);
  const bf = bufferFactor(bufferQty, bp.buffer.standardBatch);
  const ff = forgeFactor(mode, score);
  const fDamage = formulaDamage(bp.baseDamage, power, mf, bf, ff);

  let stats: WeaponStats = {
    damage: fDamage,
    attackSpeed: bp.baseAttackSpeed,
    // PROTOTYPE DECISION: craftsmanship also improves balance/poise damage, at half the smith rate.
    stagger: bp.baseStagger * (1 + (power - 1) * 0.5) * mf * ff,
    staminaCostMultiplier: bp.baseStaminaMultiplier,
    critChance: 0.05,
  };
  stats = applyModifier(stats, SPECIALIZATIONS[specialization].mod);
  stats = applyModifier(stats, TEMPERS[temper].mod);

  // Rarity: the exceptional nature of the roll (GDD 2.6), separate from rating.
  const roll = input.forecast ? 0.5 : rng.next();
  const masteryTerm = Math.min(1, (sf - 1) / 1.2);
  let rarity: Rarity;
  const rarityBonus = clamp01(input.bonus?.rarity ?? 0);
  if (mode === 'masterwork') {
    rarity = rarityFromScore(0.45 * score + 0.2 * materialQuality + 0.2 * masteryTerm + 0.15 * roll + rarityBonus);
  } else if (mode === 'quick') {
    // Quick Forge: limited traits/customisation (GDD 4.4) -> capped at Uncommon.
    rarity = minRarity(rarityFromScore(0.25 + 0.25 * materialQuality + 0.15 * masteryTerm + 0.15 * roll + rarityBonus), 'uncommon');
  } else {
    rarity = 'common';
  }

  // Armor and shields: defense scales with craftsmanship as a weapon's damage does; their weapon stats
  // stay neutral (only the main-hand item attacks), and they roll armor affixes instead.
  // Accessories (Crafting) work the same way, with base bonuses scaled by craftsmanship.
  if (bp.baseDefense !== undefined || bp.baseBonuses !== undefined) {
    const pool = ARMOR_AFFIXES.filter((a) => !a.mythicOnly || rarity === 'mythic');
    const more = Math.max(0, Math.min(2, Math.floor(input.bonus?.affixes ?? 0)));
    const defs = input.forecast ? [] : rng.shuffle(pool).slice(0, RARITY_AFFIX_COUNT[rarity] + more);
    if (!input.forecast && rarity === 'mythic' && !defs.some((a) => a.id === 'bulwark_resonance')) defs[defs.length - 1] = ARMOR_AFFIXES.find((a) => a.id === 'bulwark_resonance')!;
    const craft = power * mf * bf * ff;
    let defense = bp.baseDefense ? formulaDamage(bp.baseDefense, power, mf, bf, ff) * perkMul(input.bonus?.defense) : 0;
    let bonuses: GearBonuses = scaleBonuses(bp.baseBonuses, craft);
    const stamina = Math.max(0, Math.min(100, Math.floor(input.bonus?.maxStamina ?? 0)));
    if (stamina) bonuses = addBonuses(bonuses, { maxStamina: stamina });
    for (const a of defs) {
      if (a.defense) defense *= a.defense;
      bonuses = addBonuses(bonuses, a.bonuses);
    }
    defense *= extra.defense;
    bonuses = addBonuses(bonuses, extra.bonuses);
    // The Masterwork choices change how a protective piece protects (see processes.ts): the plate
    // layout chosen in step 1 and the hardening in step 4. Quick Forge is balanced/none: no change.
    if (bp.baseDefense !== undefined) {
      for (const m of [ARMOR_PATTERN_MODS[specialization], ARMOR_FINISH_MODS[temper]]) ({ defense, bonuses } = applyArmorModifier(defense, bonuses, m ?? {}));
    }
    defense = bp.baseDefense ? Math.max(1, Math.min(LIMITS.maxStat, Math.round(defense + extra.flat))) : 0;
    const neutral = finalizeStats({ damage: 1, attackSpeed: 1, stagger: 0, staminaCostMultiplier: 1, critChance: 0 });
    // A named piece of armour can wake its ability too (docs/awakenings.md); no other armour names one.
    const woke = awaken(bp, input, mode, score, catalystQuality, temper);
    return seal(bp, input, {
      mode,
      mastery,
      made,
      sf,
      mf,
      bf,
      ff,
      score,
      specialization,
      temper,
      fDamage: defense,
      stages: [...(input.stages ?? []), ...woke.stages],
      materialQuality,
      bufferQty,
      result: { ...neutral, rating: armorRating(defense, bonuses, woke.imbuements), rarity, affixes: [...extra.affixes, ...defs.map(({ id, name, description }) => ({ id, name, description }))], imbuements: woke.imbuements, ...(bp.baseDefense !== undefined ? { defense } : {}), ...(Object.keys(bonuses).length ? { bonuses } : {}) },
    });
  }

  const pool = AFFIXES.filter((a) => !a.mythicOnly || rarity === 'mythic');
  const affixDefs = input.forecast ? [] : rng.shuffle(pool).slice(0, RARITY_AFFIX_COUNT[rarity]);
  if (!input.forecast && rarity === 'mythic' && !affixDefs.some((a) => a.id === 'maker_resonance')) {
    affixDefs[affixDefs.length - 1] = AFFIXES.find((a) => a.id === 'maker_resonance')!;
  }
  for (const a of affixDefs) stats = applyModifier(stats, a.mod);
  for (const m of extra.weapon) stats = applyModifier(stats, m);
  stats = { ...stats, damage: stats.damage * perkMul(input.bonus?.damage) + extra.flat };
  const finalStats = finalizeStats(stats);

  // Material-born imbuement (GDD 4.15): needs a masterwork forge and conductive catalyst.
  const woke = awaken(bp, input, mode, score, catalystQuality, temper);
  const stages: ForgeStageResult[] = [...(input.stages ?? []), ...woke.stages];
  const imbuements = woke.imbuements;

  const affixes: Affix[] = [...extra.affixes, ...affixDefs.map(({ id, name, description }) => ({ id, name, description }))];
  const rating = equipmentRating(finalStats, imbuements);
  return seal(bp, input, {
    mode,
    mastery,
    made,
    sf,
    mf,
    bf,
    ff,
    score,
    specialization,
    temper,
    fDamage,
    stages,
    materialQuality,
    bufferQty,
    result: { ...finalStats, rating, rarity, affixes, imbuements },
  });
}

/**
 * The abilities a masterwork wakes (docs/awakenings.md), and what the forge says of each. The Storm Arc keeps its rule
 * and its words: 60% resonance, nothing else asked. A named piece's ability needs its three signs and its bar, and the
 * forge says which signs answered. A Quick Forge wakes nothing and says nothing.
 */
function awaken(bp: BlueprintDefinition, input: GenerationInput, mode: GenerationInput['mode'], score: number, catalystQuality: number, temper: TemperStrategy): { imbuements: string[]; stages: ForgeStageResult[] } {
  const imbuements: string[] = [];
  const stages: ForgeStageResult[] = [];
  if (mode !== 'masterwork') return { imbuements, stages };
  const resonance = resonanceOf(score, catalystQuality);
  const shard = input.slots?.find((f) => f.slot === 'shards');
  const signs = { shard: shard ? slotMaterial(shard.materialId)?.lead : undefined, heat: input.signs?.heat, quench: temper, hand: input.signs?.hand };
  for (const imb of bp.potentialImbuements) {
    const def = awakeningOf(imb);
    if (def?.signs) {
      const c = checkAwakening(def, resonance, signs);
      if (c.awakened) imbuements.push(imb);
      stages.push({ stage: 'finishing', label: 'Awakening', quality: round(resonance, 3), detail: c.detail });
      continue;
    }
    const name = def?.name ?? imb;
    const woke = resonance >= 0.6;
    if (woke) imbuements.push(imb);
    stages.push({ stage: 'finishing', label: 'Awakening', quality: round(resonance, 3), detail: `${name} ${woke ? 'awakened' : 'stayed dormant'} (${Math.round(resonance * 100)}% resonance, needs 60%).` });
  }
  return { imbuements, stages };
}

interface Sealed {
  mode: GenerationInput['mode'];
  mastery: number;
  /** The slot rules' item level and power, when they applied. */
  made: { level: number; power: number } | null;
  sf: number;
  mf: number;
  bf: number;
  ff: number;
  score: number;
  specialization: Specialization;
  temper: TemperStrategy;
  /** The formula's damage (weapons) or defense (armor) before affixes. */
  fDamage: number;
  stages: ForgeStageResult[];
  materialQuality: number;
  bufferQty: number;
  result: ItemInstance['result'];
}

/** Build the item record and seal it (integrity). Shared by weapons and armor; the fields are unchanged. */
function seal(bp: BlueprintDefinition, input: GenerationInput, x: Sealed): ItemInstance {
  const { mode, mastery, made, sf, mf, bf, ff, score, specialization, temper, fDamage, stages, materialQuality, bufferQty } = x;
  const base: Omit<ItemInstance, 'integrity' | 'history'> = {
    schemaVersion: 1,
    itemId: input.itemId,
    seed: input.seed,
    generatorVersion: GENERATOR_VERSION,
    balanceVersion: BALANCE_VERSION,
    blueprintId: bp.id,
    family: bp.family,
    displayName: made && input.slots ? pieceName(bp, input.slots) : bp.name,
    source: input.source,
    materials: input.materials.map((m) => ({ ...m })),
    materialQuality: round(materialQuality, 4),
    buffer: { materialId: bp.buffer.materialId, quantity: bufferQty, standardBatch: bp.buffer.standardBatch },
    potentialImbuements: [...bp.potentialImbuements],
    forge: {
      mode,
      makerId: input.maker.id,
      makerName: input.maker.name,
      mastery,
      smithFactor: round(sf, 4),
      materialFactor: round(mf, 4),
      bufferFactor: round(bf, 4),
      forgeFactor: round(ff, 4),
      forgeScore: round(score, 4),
      specialization,
      temper,
      formulaDamage: fDamage,
      stages,
      ...(made && input.slots ? { slots: Object.fromEntries(input.slots.map((f) => [f.slot, f.materialId])), level: made.level, power: round(made.power, 4) } : {}),
      ...(input.set ? { set: { id: input.set.id, name: input.set.name } } : {}),
      ...(input.bonus?.perks?.length ? { perks: [...input.bonus.perks] } : {}),
    },
    result: x.result,
    createdAt: input.createdAt,
    // Found blueprints aren't in the standard table: the item keeps a copy.
    ...(getBlueprint(bp.id) ? {} : { blueprint: JSON.parse(JSON.stringify(bp)) as BlueprintDefinition }),
  };
  return {
    ...base,
    history: [{ at: input.createdAt, event: `Created by ${input.maker.name} (${input.source})` }],
    integrity: computeIntegrity(base),
  };
}

/** The blueprint an item was made from: its own copy (found blueprints), else the standard table. */
export function blueprintOf(item: Pick<ItemInstance, 'blueprintId' | 'blueprint'>): BlueprintDefinition | undefined {
  return item.blueprint ?? getBlueprint(item.blueprintId);
}

export function itemDisplayName(item: ItemInstance): string {
  return item.customName ?? item.displayName;
}

/** Basic structural validation for loaded/received items. */
export function validateItem(item: unknown): item is ItemInstance {
  if (!item || typeof item !== 'object') return false;
  const it = item as ItemInstance;
  if (it.schemaVersion !== 1 || typeof it.itemId !== 'string') return false;
  // A standard blueprint, or the item's own copy of a found one.
  if (!getBlueprint(it.blueprintId) && !(validPiece(it.blueprint) && it.blueprint.id === it.blueprintId)) return false;
  const r = it.result;
  if (!r) return false;
  for (const k of ['damage', 'attackSpeed', 'stagger', 'staminaCostMultiplier', 'critChance', 'rating'] as const) {
    if (typeof r[k] !== 'number' || !Number.isFinite(r[k]) || r[k] < 0) return false;
  }
  return verifyIntegrity(it);
}
