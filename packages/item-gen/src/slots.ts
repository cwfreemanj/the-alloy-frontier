/**
 * Choosing what goes into a piece (docs/forge-rules.md): its slots, what may fill them, how strong the result is, and
 * what each optional material adds. Pure rules, shared by the browser's forecast and the world server. The same rules do
 * for the anvil (weapons, shields, armor) and the workbench (rings, necklaces, capes).
 *
 * - A piece has a **core** and, where its recipe says so, a **frame**; shards, a crystal and an infusion can be added.
 * - The core's rarity decides how far the maker's skill can carry the piece (its item level); the power curve turns
 *   that level into damage or defense. It never gives less than the old skill formula did.
 * - Shards, crystals and infusions each add one small effect, stronger the rarer they are.
 * - A ring's or necklace's core is its metal, and its crystal is the stone: that gives attributes. A cape's core is its
 *   cloth, a hide or a fibre, and it can have a lining.
 *
 * - A found pattern adds something of its own: a better share, a note its smith left, and a little more when it's made
 *   exactly as written.
 *
 * A blueprint's own recipe always works, exactly as written. The limits are on swapping materials in.
 *
 * The numbers (shares, the curve, the cap, the effects) are STAND-INS for the creative director to set.
 */
import type { BlueprintDefinition, MaterialRequirement } from './blueprints';
import { smithFactor, type StatModifier } from './formulas';
import { hash53 } from './rng';
import { FRONTIER_MATERIALS } from './frontierMaterials';
import { MATERIALS, materialName } from './materials';
import { RARITY_ORDER, SLOT_IDS, type Affix, type GearBonuses, type ItemFamily, type MaterialId, type MaterialRole, type Rarity, type SlotId } from './types';

// ---------------------------------------------------------------- materials

/** The first slice's own forge materials, as the Model Workshop has them (tested against @alloy/frontier's data). */
const CORE_FORGE: Partial<Record<MaterialId, { role: MaterialRole; lead: string; rarity: Rarity }>> = {
  iron_ore: { role: 'metal', lead: 'heat', rarity: 'common' },
  ironwood: { role: 'metal', lead: 'grain', rarity: 'common' },
  ironglass: { role: 'crystal', lead: 'light', rarity: 'uncommon' },
  binding_flux: { role: 'infusion', lead: 'ductility', rarity: 'common' },
};

export interface ForgeMaterial {
  role: MaterialRole;
  /** The trait it has most of. */
  lead: string;
  /** 0 common ... 5 mythic. */
  tier: number;
}

/** A material as the forge uses it, or null for one no slot takes (hides, fibres, herbs, food, potions). */
export function forgeMaterial(id: MaterialId): ForgeMaterial | null {
  const own = (Object.prototype.hasOwnProperty.call(CORE_FORGE, id) ? CORE_FORGE[id] : undefined) ?? (Object.prototype.hasOwnProperty.call(FRONTIER_MATERIALS, id) ? FRONTIER_MATERIALS[id as keyof typeof FRONTIER_MATERIALS] : undefined);
  if (!own?.role || !own.lead) return null;
  return { role: own.role, lead: own.lead, tier: Math.max(0, RARITY_ORDER.indexOf(own.rarity)) };
}

/** What a slot takes: one of the forge's roles, or cloth (a hide or a fibre, for capes). */
export type SlotTakes = MaterialRole | 'cloth';

export interface SlotMaterial {
  takes: SlotTakes;
  /** The trait it has most of; for cloth, whether it's a hide or a fibre. */
  lead: string;
  /** 0 common ... 5 mythic. */
  tier: number;
}

/** A material as a slot sees it, or null for one no slot takes (herbs, food, potions). */
export function slotMaterial(id: MaterialId): SlotMaterial | null {
  const m = forgeMaterial(id);
  if (m) return { takes: m.role, lead: m.lead, tier: m.tier };
  const kind = Object.prototype.hasOwnProperty.call(MATERIALS, id) ? MATERIALS[id].kind : undefined;
  if (kind !== 'hide' && kind !== 'fibre') return null;
  return { takes: 'cloth', lead: kind, tier: Math.max(0, RARITY_ORDER.indexOf(FRONTIER_MATERIALS[id as keyof typeof FRONTIER_MATERIALS].rarity)) };
}

/** How a piece is put together: at the anvil, or at the workbench as jewellery or a cape. */
export type PieceKind = 'forged' | 'jewel' | 'cape';
export const pieceKind = (family: ItemFamily): PieceKind => (family === 'ring' || family === 'necklace' ? 'jewel' : family === 'cape' ? 'cape' : 'forged');

const SLOT_NAMES: Record<PieceKind, Partial<Record<SlotId, string>>> = {
  forged: { core: 'Core', frame: 'Frame', shards: 'Shards', crystal: 'Crystal', infusion: 'Infusion' },
  jewel: { core: 'Metal', crystal: 'Stone', infusion: 'Infusion' },
  cape: { core: 'Cloth', lining: 'Lining', frame: 'Clasp', crystal: 'Brooch', infusion: 'Infusion' },
};
/** What a part is called on this kind of piece: a ring's crystal is its stone. */
export const slotName = (slot: SlotId, kind: PieceKind = 'forged'): string => SLOT_NAMES[kind][slot] ?? SLOT_NAMES.cape[slot] ?? slot;
/** The parts' names where the kind of piece doesn't matter. */
export const SLOT_NAME = Object.fromEntries(SLOT_IDS.map((s) => [s, slotName(s)])) as Record<SlotId, string>;
const TAKES_NOUN: Record<SlotTakes, string> = { metal: 'a metal or timber', shards: 'shards', crystal: 'a crystal', infusion: 'an infusion', cloth: 'a hide or a fibre' };

// ---------------------------------------------------------------- patterns

export interface PatternSlot {
  slot: SlotId;
  quantity: number;
  /** What the recipe puts here. Missing: the slot is optional, empty unless its maker fills it. */
  recipe?: MaterialId;
  takes: SlotTakes;
  /** The kind of piece it's part of. */
  of: PieceKind;
}
export interface Pattern {
  kind: PieceKind;
  slots: PatternSlot[];
  /** What the recipe takes besides (a hide grip): always used as written. */
  extras: MaterialRequirement[];
}

/**
 * The slots of a blueprint, read from its recipe, or null if its materials can't be chosen: what alchemy makes, tools
 * (nobody has decided what a better core gives a pickaxe), and pieces that can't be made.
 */
export function patternOf(bp: BlueprintDefinition): Pattern | null {
  if (!bp.craftable || bp.family === 'tool' || bp.branch === 'alchemy') return null;
  const kind = pieceKind(bp.family);
  if (kind !== 'forged') return bp.branch === 'crafting' ? benchPattern(bp, kind) : null;
  if (bp.branch === 'crafting' || FAMILY_SHARE[bp.family] === undefined) return null;
  const slots: PatternSlot[] = [];
  const extras: MaterialRequirement[] = [];
  const has = (s: SlotId) => slots.some((x) => x.slot === s);
  for (const m of bp.materials) {
    const role = forgeMaterial(m.materialId)?.role;
    const slot: SlotId | undefined = role === 'metal' ? (!has('core') ? 'core' : !has('frame') ? 'frame' : undefined) : role;
    if (slot && role && !has(slot)) slots.push({ slot, quantity: m.quantity, recipe: m.materialId, takes: role, of: kind });
    else extras.push({ ...m });
  }
  const core = slots.find((s) => s.slot === 'core');
  if (!core) return null;
  // Big pieces take two of an added material, the rest one.
  const added = core.quantity >= 4 ? 2 : 1;
  for (const slot of ['shards', 'crystal', 'infusion'] as const) if (!has(slot)) slots.push({ slot, quantity: added, takes: slot, of: kind });
  return { kind, slots: inOrder(slots), extras };
}

const inOrder = (slots: PatternSlot[]) => slots.sort((a, b) => SLOT_IDS.indexOf(a.slot) - SLOT_IDS.indexOf(b.slot));

/**
 * What the workbench makes. A ring or necklace: its metal, a stone and an infusion. A cape: its cloth (the Emberleaf
 * cloak's is the herb's own fibre), a lining, its clasp if the recipe has one, a brooch and an infusion.
 */
function benchPattern(bp: BlueprintDefinition, kind: 'jewel' | 'cape'): Pattern | null {
  const slots: PatternSlot[] = [];
  const extras: MaterialRequirement[] = [];
  const has = (s: SlotId) => slots.some((x) => x.slot === s);
  for (const m of bp.materials) {
    const takes = slotMaterial(m.materialId)?.takes ?? (kind === 'cape' && MATERIALS[m.materialId].kind === 'herb' ? 'cloth' : undefined);
    const slot: SlotId | undefined =
      takes === 'metal' ? (kind === 'jewel' ? 'core' : 'frame') : takes === 'cloth' ? (kind === 'cape' ? (has('core') ? 'lining' : 'core') : undefined) : takes === 'shards' ? undefined : takes;
    if (slot && takes && !has(slot)) slots.push({ slot, quantity: m.quantity, recipe: m.materialId, takes, of: kind });
    else extras.push({ ...m });
  }
  if (!has('core')) return null;
  if (kind === 'cape' && !has('lining')) slots.push({ slot: 'lining', quantity: LINING_QUANTITY, takes: 'cloth', of: kind });
  for (const slot of ['crystal', 'infusion'] as const) if (!has(slot)) slots.push({ slot, quantity: 1, takes: slot, of: kind });
  return { kind, slots: inOrder(slots), extras };
}
/** How much hide or fibre a lining takes. */
const LINING_QUANTITY = 2;

/** Materials a smith asks for, by slot. A slot left out keeps the recipe's material, or stays empty if it has none. */
export type SlotChoice = Partial<Record<SlotId, MaterialId>>;

export interface FilledSlot {
  slot: SlotId;
  materialId: MaterialId;
  quantity: number;
  /** The recipe fills this slot (perhaps with something else). False: the smith added it. */
  recipe: boolean;
}

/** Smithing needed to choose a material of each rarity (RARITY[].treeLevel in @alloy/frontier, tested against it). */
export const MATERIAL_LEVEL: Record<Rarity, number> = { common: 0, uncommon: 5, rare: 15, epic: 30, legendary: 50, mythic: 70 };
/** How many rarities above its own a pattern can take: a common one up to rare, an epic one up to mythic. */
export const PATTERN_REACH = 2;

export type SlotCheck = { ok: true } | { ok: false; error: 'wrong_slot' | 'material_level' | 'pattern_rarity'; message: string };

/** Whether a maker can put this material in this slot of this pattern. The recipe's own material always passes. */
export function checkSlot(s: PatternSlot, id: MaterialId, skill: number, patternRarity: Rarity = 'common'): SlotCheck {
  if (id === s.recipe) return { ok: true };
  const m = slotMaterial(id);
  if (!m || m.takes !== s.takes) return { ok: false, error: 'wrong_slot', message: `${materialName(id)} can’t go there: the ${slotName(s.slot, s.of).toLowerCase()} takes ${TAKES_NOUN[s.takes]}.` };
  const rarity = RARITY_ORDER[m.tier];
  if (!(skill >= MATERIAL_LEVEL[rarity])) return { ok: false, error: 'material_level', message: `${materialName(id)} needs ${s.of === 'forged' ? 'Smithing' : 'Crafting'} ${MATERIAL_LEVEL[rarity]}.` };
  const needs = m.tier - PATTERN_REACH;
  if (needs > RARITY_ORDER.indexOf(patternRarity)) return { ok: false, error: 'pattern_rarity', message: `${materialName(id)} is ${rarity}: it needs ${/^[aeiou]/.test(RARITY_ORDER[needs]) ? 'an' : 'a'} ${RARITY_ORDER[needs]} pattern or better.` };
  return { ok: true };
}

/** The pattern with the smith's choices in it, or why not. */
export function fillSlots(pattern: Pattern, choice: SlotChoice | undefined, skill: number, patternRarity: Rarity = 'common'): { ok: true; filled: FilledSlot[] } | Exclude<SlotCheck, { ok: true }> {
  const asked = choice ?? {};
  for (const key of Object.keys(asked)) if (!pattern.slots.some((s) => s.slot === key)) return { ok: false, error: 'wrong_slot', message: `This pattern has no ${(SLOT_IDS as readonly string[]).includes(key) ? slotName(key as SlotId, pattern.kind).toLowerCase() : 'such'} slot.` };
  const filled: FilledSlot[] = [];
  for (const s of pattern.slots) {
    const id = asked[s.slot] ?? s.recipe;
    if (id === undefined) continue;
    const ok = checkSlot(s, id, skill, patternRarity);
    if (!ok.ok) return ok;
    filled.push({ slot: s.slot, materialId: id, quantity: s.quantity, recipe: s.recipe !== undefined });
  }
  return { ok: true, filled };
}

/** A material's name as part of a piece's: "Starsteel", "Ember Opal". */
const titled = (id: MaterialId) => materialName(id).replace(/(^| )[a-z]/g, (c) => c.toUpperCase());

/**
 * What a piece is called. A standard pattern is named for its core ("Iron Longsword"), so one made of something else
 * says so instead: "Starsteel Longsword", "Tempered Cobalt Steel Longsword". Jewellery named for its stone changes with the
 * stone ("Ember Opal Focus Ring"), and a cape with its cloth. Found patterns keep the name they came with.
 */
export function pieceName(bp: BlueprintDefinition, filled: readonly FilledSlot[]): string {
  if (isFoundPattern(bp.id)) return bp.name;
  const pattern = patternOf(bp);
  /** What was put in this part instead of the recipe's, or undefined. */
  const swapped = (slot: SlotId) => {
    const id = filled.find((f) => f.slot === slot)?.materialId;
    return id && id !== pattern?.slots.find((s) => s.slot === slot)?.recipe ? id : undefined;
  };
  const core = swapped('core');
  if (pattern?.kind === 'cape') return core ? bp.name.replace(/^Emberleaf (Weave )?/, (_, weave: string | undefined) => `${titled(core)} ${slotMaterial(core)?.lead === 'fibre' ? (weave ?? '') : ''}`) : bp.name;
  if (pattern?.kind === 'jewel') {
    const stone = swapped('crystal');
    if (stone && /^(Ironglass|Ember) /.test(bp.name)) return bp.name.replace(/^(Ironglass|Ember) /, `${titled(stone)} `);
  }
  if (!core) return bp.name;
  return bp.name.replace(/^(Tempered )?(Iron|Ironwood|Steel) /, (_, tempered: string | undefined) => `${tempered ?? ''}${titled(core)} `);
}

// ---------------------------------------------------------------- power

/** The power budget of an item level (28 Nov, D26): 22 at level 1, 37 at 10, 79 at 30, 320 at 100. */
export function powerBudget(level: number): number {
  const l = Number.isFinite(level) ? Math.max(0, Math.min(100, level)) : 0;
  return 20 + 1.5 * l + 0.015 * l * l;
}

/** Each family's share of the budget, as damage or defense. Fitted to the iron pieces at the level each one needs. */
export const FAMILY_SHARE: Partial<Record<ItemFamily, number>> = {
  longsword: 0.93,
  shortsword: 0.69,
  greatsword: 1.3,
  axe: 0.97,
  mace: 0.89,
  dagger: 0.51,
  staff: 0.73,
  bow: 0.87,
  shield: 0.65,
  helmet: 0.37,
  chest: 0.78,
  legs: 0.56,
  shoulders: 0.35,
  gloves: 0.23,
  boots: 0.28,
};

/** The highest item level each core rarity reaches: where the next rarity starts. */
const CORE_TOP = [5, 15, 30, 50, 70, 100];
/**
 * Nothing forged counts as more than this for now (agreed 4 Dec 2026): the strongest path enemies are level 28 to 31.
 * Raise it when tougher areas exist. Until then an epic or better core is as strong as a rare one at level 30.
 */
export const ITEM_LEVEL_CAP = 30;

/** The item level a smith reaches with a core of this tier (0 common ... 5 mythic). */
export function itemLevel(coreTier: number, skill: number): number {
  const top = CORE_TOP[Math.max(0, Math.min(5, Math.floor(coreTier) || 0))];
  return Math.max(1, Math.min(ITEM_LEVEL_CAP, top, Math.floor(Number.isFinite(skill) ? skill : 0)));
}

/** A found pattern's share is 5% better per rarity. */
export const PATTERN_SHARE = 0.05;
/**
 * Jewellery and capes give bonuses, not one stat to share the budget, so theirs grow as the budget does from the level
 * the plain ones are made at.
 */
const BENCH_LEVEL: Partial<Record<ItemFamily, number>> = { ring: 1, necklace: 3, cape: 1 };

/**
 * What multiplies a pattern's base damage or defense: the power its item level gives, or the old skill factor when
 * that is more. So nothing is ever weaker than it was before these rules (ironglass armour, or plain iron in a
 * master's hands).
 */
export function powerOf(bp: BlueprintDefinition, filled: readonly FilledSlot[], skill: number, patternRarity: Rarity = 'common'): { level: number; power: number } {
  const core = filled.find((f) => f.slot === 'core');
  const level = itemLevel(core ? (slotMaterial(core.materialId)?.tier ?? 0) : 0, skill);
  const better = 1 + PATTERN_SHARE * Math.max(0, RARITY_ORDER.indexOf(patternRarity));
  const from = BENCH_LEVEL[bp.family];
  if (from !== undefined) return { level, power: Math.max(smithFactor(skill), (better * powerBudget(level)) / powerBudget(from)) };
  const base = bp.baseDefense ?? bp.baseDamage;
  return { level, power: Math.max(smithFactor(skill), base > 0 ? ((FAMILY_SHARE[bp.family] ?? 0) * better * powerBudget(level)) / base : 0) };
}

// ---------------------------------------------------------------- what the other slots add

/** How strong an effect is, by the material's tier. Common materials add a flat +1 instead. */
const EFFECT_POWER = [0, 1.25, 1.55, 1.9, 2.3, 2.8];

interface Effect {
  name: string;
  /** On a weapon: one stat, as a share (0.02 = +2%; a negative stamina cost is a saving). */
  weapon: [keyof StatModifier, number];
  /** On armor and shields: defense as a share, or flat health or stamina. */
  armor: ['defense' | 'maxHealth' | 'maxStamina', number];
}

/** A crystal's effect, by the trait it has most of. The names are the Model Workshop's. */
const CRYSTAL_EFFECT: Record<string, Effect> = {
  density: { name: 'Ironskin', weapon: ['stagger', 0.06], armor: ['defense', 0.04] },
  heat: { name: 'Emberblood', weapon: ['damage', 0.03], armor: ['maxHealth', 8] },
  cold: { name: 'Frostward', weapon: ['stagger', 0.06], armor: ['defense', 0.04] },
  ductility: { name: 'Quickstep', weapon: ['staminaCostMultiplier', -0.04], armor: ['maxStamina', 7] },
  grain: { name: 'Keen Edge', weapon: ['critChance', 0.02], armor: ['defense', 0.04] },
  celestial: { name: 'Radiance', weapon: ['damage', 0.03], armor: ['maxHealth', 8] },
  tech: { name: 'Overclock', weapon: ['attackSpeed', 0.025], armor: ['maxStamina', 7] },
  organic: { name: 'Regrowth', weapon: ['staminaCostMultiplier', -0.04], armor: ['maxHealth', 8] },
  growth: { name: 'Vigor', weapon: ['stagger', 0.06], armor: ['maxHealth', 8] },
  elasticity: { name: 'Second Wind', weapon: ['staminaCostMultiplier', -0.04], armor: ['maxStamina', 7] },
  void: { name: 'Hunger', weapon: ['damage', 0.03], armor: ['defense', 0.04] },
  light: { name: 'Clarity', weapon: ['critChance', 0.02], armor: ['maxStamina', 7] },
  resonance: { name: 'Arc Charge', weapon: ['attackSpeed', 0.025], armor: ['maxStamina', 7] },
};

/** An infusion's element, by the trait it has most of. */
const FIRE: Effect = { name: 'Fire infusion', weapon: ['damage', 0.025], armor: ['maxHealth', 6] };
const FROST: Effect = { name: 'Frost infusion', weapon: ['stagger', 0.05], armor: ['defense', 0.03] };
const STORM: Effect = { name: 'Storm infusion', weapon: ['attackSpeed', 0.02], armor: ['maxStamina', 6] };
const LIVING: Effect = { name: 'Living infusion', weapon: ['staminaCostMultiplier', -0.03], armor: ['maxHealth', 6] };
const LIGHT: Effect = { name: 'Light infusion', weapon: ['critChance', 0.015], armor: ['maxStamina', 6] };
const VOID: Effect = { name: 'Void infusion', weapon: ['damage', 0.025], armor: ['defense', 0.03] };
const INFUSION_EFFECT: Record<string, Effect> = { heat: FIRE, grain: FIRE, density: FROST, cold: FROST, tech: STORM, resonance: STORM, organic: LIVING, growth: LIVING, elasticity: LIVING, celestial: LIGHT, light: LIGHT, ductility: LIGHT, void: VOID };

/** Shards work the edge of a weapon, or the face of a plate. */
const SHARD_EFFECT: Effect = { name: 'Shard edge', weapon: ['critChance', 0.02], armor: ['defense', 0.03] };

/**
 * A stone in a ring or necklace gives an attribute, one point for each rarity (uncommon 1 ... mythic 5), by the trait it
 * has most of. It keeps the name it has in a blade.
 */
type AttributeKey = 'strength' | 'dexterity' | 'vitality' | 'endurance';
const STONE_GIVES: Record<string, AttributeKey> = {
  density: 'vitality',
  heat: 'strength',
  cold: 'vitality',
  ductility: 'endurance',
  grain: 'dexterity',
  celestial: 'strength',
  tech: 'endurance',
  organic: 'vitality',
  growth: 'vitality',
  elasticity: 'endurance',
  void: 'strength',
  light: 'dexterity',
  resonance: 'dexterity',
};
/** A cape's lining: hide is warm, fibre is light. Common ones count for this much of an uncommon's power. */
const LINING: Record<string, ArmorEffect> = { hide: ['maxHealth', 8], fibre: ['maxStamina', 7] };
const COMMON_LINING = 0.6;
/** Jewellery and capes have little or no defense to raise by a share, so what would do that gives health there instead. */
const forBench = ([stat, amount]: ArmorEffect, slot: SlotId): ArmorEffect => (stat === 'defense' ? ['maxHealth', slot === 'crystal' ? 8 : 6] : [stat, amount]);

/** A metal frame where the recipe has timber: heavier. Timber where it has metal: lighter. */
const FRAME_WEIGHT = { stagger: 0.04, attackSpeed: 0.02 } as const;
/** Each rarity of a frame above common. */
const FRAME_TIER = { staminaCost: 0.01, maxStamina: 2 } as const;

export interface SlotEffects {
  /** Listed on the piece, each with its slot. */
  affixes: Affix[];
  weapon: StatModifier[];
  /** Multiplies defense. */
  defense: number;
  /** Added to damage or defense at the end. */
  flat: number;
  bonuses: GearBonuses;
}

type WeaponEffect = Effect['weapon'];
type ArmorEffect = Effect['armor'];

const STAT_LABEL: Record<string, string> = { damage: 'damage', attackSpeed: 'attack speed', stagger: 'stagger', staminaCostMultiplier: 'stamina cost', critChance: 'critical chance', defense: 'defense', maxHealth: 'max health', maxStamina: 'max stamina' };
const pct = (x: number) => `${x < 0 ? '-' : '+'}${Math.round(Math.abs(x) * 1000) / 10}%`;

const none = (): SlotEffects => ({ affixes: [], weapon: [], defense: 1, flat: 0, bonuses: {} });

function list(out: SlotEffects, slot: SlotId | 'pattern', name: string, description: string): void {
  out.affixes.push({ id: `${slot}_${name.toLowerCase().replace(/[^a-z]+/g, '_')}`, name, description, slot });
}

/** Add one effect. It's rounded first, so what the text says is exactly what is applied. */
function add(out: SlotEffects, slot: SlotId | 'pattern', name: string, [stat, amount]: WeaponEffect | ArmorEffect): void {
  const flat = stat === 'maxHealth' || stat === 'maxStamina';
  const v = flat ? Math.round(amount) : Math.round(amount * 1000) / 1000;
  if (stat === 'maxHealth' || stat === 'maxStamina') out.bonuses[stat] = (out.bonuses[stat] ?? 0) + v;
  else if (stat === 'defense') out.defense *= 1 + v;
  else out.weapon.push({ [stat]: stat === 'critChance' ? v : 1 + v });
  list(out, slot, name, `${flat ? `+${v}` : pct(v)} ${STAT_LABEL[stat]}`);
}

/** Add attribute points. */
function addPoints(out: SlotEffects, slot: SlotId, name: string, attribute: AttributeKey, n: number): void {
  out.bonuses.attributes = { ...(out.bonuses.attributes ?? {}), [attribute]: (out.bonuses.attributes?.[attribute] ?? 0) + n };
  list(out, slot, name, `+${n} ${attribute[0].toUpperCase()}${attribute.slice(1)}`);
}

/** What the stone, lining, clasp, brooch and infusion of a workbench piece add to it. */
function benchEffects(pattern: Pattern, filled: readonly FilledSlot[]): SlotEffects {
  const out = none();
  for (const f of filled) {
    const m = slotMaterial(f.materialId);
    if (!m || f.slot === 'core' || MATERIALS[f.materialId].kind === 'buffer') continue;
    const name = materialName(f.materialId);
    if (f.slot === 'lining') {
      const [stat, amount] = LINING[m.lead];
      add(out, 'lining', `${name} lining`, [stat, amount * (EFFECT_POWER[m.tier] || COMMON_LINING)]);
    } else if (f.slot === 'frame') {
      if (m.tier) add(out, 'frame', `${name} clasp`, ['maxStamina', FRAME_TIER.maxStamina * m.tier]);
    } else if (m.tier === 0) {
      add(out, f.slot, name, ['maxHealth', 3]);
    } else {
      const e = (f.slot === 'crystal' ? CRYSTAL_EFFECT : INFUSION_EFFECT)[m.lead] ?? SHARD_EFFECT;
      if (f.slot === 'crystal' && pattern.kind === 'jewel') addPoints(out, 'crystal', e.name, STONE_GIVES[m.lead] ?? 'vitality', m.tier);
      else {
        const [stat, amount] = forBench(e.armor, f.slot);
        add(out, f.slot, e.name, [stat, amount * EFFECT_POWER[m.tier]]);
      }
    }
  }
  return out;
}

/** What the frame, shards, crystal and infusion of a piece add to it. Every effect is one the game applies today. */
export function slotEffects(pattern: Pattern, filled: readonly FilledSlot[], armor: boolean): SlotEffects {
  if (pattern.kind !== 'forged') return benchEffects(pattern, filled);
  const out = none();
  for (const f of filled) {
    const m = forgeMaterial(f.materialId);
    if (!m || f.slot === 'core') continue;
    if (f.slot === 'frame') {
      const was = pattern.slots.find((s) => s.slot === 'frame')?.recipe;
      const timber = (id: MaterialId | undefined) => id !== undefined && MATERIALS[id].kind === 'secondary';
      const parts: string[] = [];
      if (armor) {
        if (m.tier) (out.bonuses.maxStamina = (out.bonuses.maxStamina ?? 0) + FRAME_TIER.maxStamina * m.tier), parts.push(`+${FRAME_TIER.maxStamina * m.tier} max stamina`);
      } else {
        const heavier = Number(timber(was)) - Number(timber(f.materialId)); // 1 heavier, -1 lighter, 0 as it was
        if (was && heavier) {
          out.weapon.push({ stagger: 1 + FRAME_WEIGHT.stagger * heavier, attackSpeed: 1 - FRAME_WEIGHT.attackSpeed * heavier });
          parts.push(`${pct(FRAME_WEIGHT.stagger * heavier)} stagger`, `${pct(-FRAME_WEIGHT.attackSpeed * heavier)} attack speed`);
        }
        if (m.tier) out.weapon.push({ staminaCostMultiplier: 1 - FRAME_TIER.staminaCost * m.tier }), parts.push(`${pct(-FRAME_TIER.staminaCost * m.tier)} stamina cost`);
      }
      if (parts.length) list(out, 'frame', `${materialName(f.materialId)} frame`, parts.join(', '));
      continue;
    }
    // Flux steadies the forge and nothing else, in a slot or out of it.
    if (MATERIALS[f.materialId].kind === 'buffer') continue;
    if (m.tier === 0) {
      out.flat += 1;
      list(out, f.slot, materialName(f.materialId), `+1 ${armor ? 'defense' : 'damage'}`);
      continue;
    }
    const e = f.slot === 'shards' ? SHARD_EFFECT : ((f.slot === 'crystal' ? CRYSTAL_EFFECT : INFUSION_EFFECT)[m.lead] ?? SHARD_EFFECT);
    const [stat, base] = armor ? e.armor : e.weapon;
    add(out, f.slot, e.name, [stat, base * EFFECT_POWER[m.tier]] as WeaponEffect | ArmorEffect);
  }
  return out;
}

// ---------------------------------------------------------------- what a found pattern adds

/** Every found blueprint's id starts this way; the standard patterns' don't. */
export const isFoundPattern = (id: string): boolean => id.startsWith('gbp_');

/** What the smith who drew a found pattern worked out: one of these, by the pattern, stronger the rarer it is. */
const NOTE_WEAPON: readonly WeaponEffect[] = [['damage', 0.03], ['critChance', 0.02], ['attackSpeed', 0.025], ['stagger', 0.06], ['staminaCostMultiplier', -0.04]];
const NOTE_ARMOR: readonly ArmorEffect[] = [['defense', 0.04], ['maxHealth', 8], ['maxStamina', 7]];
const NOTE_BENCH: readonly ArmorEffect[] = [['maxHealth', 8], ['maxStamina', 7]];
export const NOTE_NAME = 'Smith’s note';
export const NOTE_NAME_BENCH = 'Maker’s note';
/** Making a found pattern exactly as it is written: 5% damage or defense, or health from what the workbench makes. */
export const TO_THE_LETTER = 0.05;
export const TO_THE_LETTER_HEALTH = 6;
export const TO_THE_LETTER_NAME = 'To the letter';

/**
 * What a found pattern adds to any piece made from it, whatever goes in: its smith's note (uncommon and rarer). The same
 * pattern always has the same one, worked out from its id, so blueprints found before this have theirs too.
 */
export function patternNote(bp: BlueprintDefinition, rarity: Rarity): SlotEffects {
  const out = none();
  const tier = RARITY_ORDER.indexOf(rarity);
  if (!isFoundPattern(bp.id) || tier < 1 || !patternOf(bp)) return out;
  const bench = pieceKind(bp.family) !== 'forged';
  const pool = bench ? NOTE_BENCH : bp.baseDefense !== undefined ? NOTE_ARMOR : NOTE_WEAPON;
  const [stat, base] = pool[hash53(`${bp.id}|note`) % pool.length];
  add(out, 'pattern', bench ? NOTE_NAME_BENCH : NOTE_NAME, [stat, base * EFFECT_POWER[tier]] as WeaponEffect | ArmorEffect);
  return out;
}

/** What a found pattern gives when it's made exactly as written ("+5%", "+6 max health"). */
export function letterText(bp: BlueprintDefinition): string {
  return pieceKind(bp.family) === 'forged' ? pct(TO_THE_LETTER) : `+${TO_THE_LETTER_HEALTH} max health`;
}

/** Everything a piece's materials and its pattern add to it. */
export function pieceEffects(bp: BlueprintDefinition, pattern: Pattern, filled: readonly FilledSlot[], rarity: Rarity = 'common'): SlotEffects {
  const armor = bp.baseDefense !== undefined;
  const made = slotEffects(pattern, filled, armor);
  if (!isFoundPattern(bp.id)) return made;
  const own = patternNote(bp, rarity);
  // Every slot as the recipe has it, and nothing added.
  if (filled.every((f) => f.materialId === pattern.slots.find((s) => s.slot === f.slot)?.recipe)) add(own, 'pattern', TO_THE_LETTER_NAME, pattern.kind !== 'forged' ? ['maxHealth', TO_THE_LETTER_HEALTH] : armor ? ['defense', TO_THE_LETTER] : ['damage', TO_THE_LETTER]);
  const sum = (k: 'maxHealth' | 'maxStamina') => (made.bonuses[k] ?? 0) + (own.bonuses[k] ?? 0);
  return {
    affixes: [...own.affixes, ...made.affixes],
    weapon: [...own.weapon, ...made.weapon],
    defense: own.defense * made.defense,
    flat: made.flat,
    // Only the piece's own materials give attributes; a pattern never does.
    bonuses: { ...(made.bonuses.attributes ? { attributes: made.bonuses.attributes } : {}), ...(sum('maxHealth') ? { maxHealth: sum('maxHealth') } : {}), ...(sum('maxStamina') ? { maxStamina: sum('maxStamina') } : {}) },
  };
}
