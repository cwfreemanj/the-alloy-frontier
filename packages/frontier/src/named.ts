/**
 * The named pieces of the hidden ways (docs/awakenings.md). Each way's chest holds one of its two, a weapon or a piece
 * of armour, half the time each; the other comes by trade, so a pair is something to hunt for. Each piece can wake an
 * ability of its own (AWAKENINGS in @alloy/item-gen), only when it's forged as its pattern's notes tell.
 *
 * They're found blueprints like any other, so they trade as scrolls, but fixed: every Hrofsele Greatsword pattern is the
 * same. Each is built on the game's own pattern for its item, made stronger by its rarity as found patterns are.
 *
 * The chest's own shard never answers the ability's shard sign, so the right one has to be found elsewhere.
 *
 * The pieces' own names stay plain (the way's name and the item). Their looks, models and lore are the creative
 * director's: what's here is a first pass.
 */
import {
  BLUEPRINTS,
  RARITY_ORDER,
  blueprintWorth,
  hashHex,
  sealBlueprint,
  stableStringify,
  type BlueprintContext,
  type BlueprintDefinition,
  type FrontierArea,
  type GeneratedBlueprint,
  type MaterialRequirement,
  type Rarity,
} from '@alloy/item-gen';

export interface NamedPiece {
  /** Its own id. */
  id: string;
  /** The hidden way whose chest holds it, and that way's path. */
  pocket: string;
  area: FrontierArea;
  name: string;
  /** The game's pattern it's built on. */
  base: string;
  /** Its design branch (frontier stage 4). */
  branch: string;
  /** The ability it can wake. */
  ability: string;
  rarity: Rarity;
  /** The level its pattern is found at (its worth, and the chest's level). */
  level: number;
  /** Its recipe, in the base pattern's slot order: core, shards, crystal, infusion, then a grip if it has one. */
  materials: MaterialRequirement[];
  look: { shape: string; blend: string };
  lore: string;
}

/**
 * The Hrofsele (Old English "roofed hall"): the Merewife's hall under the Deepwood, the Thornveil's hidden way. In
 * Beowulf the fight in Grendel's mother's hall gives both its abilities: the giants' sword and the war-net.
 *
 * The Moulin: the shaft meltwater bores down through a glacier, the Rimeglass path's hidden way. Each of its pieces comes
 * with the shard the other's ability asks for, so the pair is something to trade for.
 *
 * Part 4 of the plan adds the Hornito's.
 */
export const NAMED_PIECES: readonly NamedPiece[] = [
  {
    id: 'hrofsele_greatsword',
    pocket: 'pocket_thornveil',
    area: 'thornveil',
    name: 'Hrofsele Greatsword',
    base: 'ironglass_greatsword',
    branch: 'greatsword',
    ability: 'hildegicel',
    rarity: 'legendary',
    level: 30,
    // Its shards are celestial: the ability asks for cold ones.
    materials: [
      { materialId: 'aurorium_gold', quantity: 6 },
      { materialId: 'sunburst_shards', quantity: 2 },
      { materialId: 'violet_fluorite', quantity: 2 },
      { materialId: 'luminous_gold', quantity: 3 },
      { materialId: 'scav_leather', quantity: 1 },
    ],
    look: { shape: 'segmented', blend: 'briarheart' },
    lore: 'A giants’ blade from the Merewife’s hall, heavier than it looks. Its smith left three notes in the margin, the last two in a hand that takes some reading.',
  },
  {
    id: 'hrofsele_mail',
    pocket: 'pocket_thornveil',
    area: 'thornveil',
    name: 'Hrofsele Mail',
    base: 'ironglass_chestplate',
    branch: 'plate',
    ability: 'herenet',
    rarity: 'legendary',
    level: 30,
    // Its shards lead with growth: the ability asks for organic ones.
    materials: [
      { materialId: 'starsteel', quantity: 6 },
      { materialId: 'purple_shimmer', quantity: 2 },
      { materialId: 'violet_fluorite', quantity: 2 },
      { materialId: 'luminous_gold', quantity: 3 },
    ],
    look: { shape: 'lamellar', blend: 'briarheart' },
    lore: 'A shirt from the Merewife’s hall, ring through ring, still supple. Its smith left three notes in the margin, the last two in a hand that takes some reading.',
  },
  {
    id: 'moulin_staff',
    pocket: 'pocket_rimeglass',
    area: 'rimeglass',
    name: 'Moulin Staff',
    base: 'ironglass_staff',
    branch: 'staff',
    ability: 'debacle',
    rarity: 'epic',
    level: 22,
    // Its shards are cold (the sabatons' sign): the ability asks for grain ones. Core, shards, crystal, infusion, frame.
    materials: [
      { materialId: 'frostpine', quantity: 3 },
      { materialId: 'frost_glass', quantity: 2 },
      { materialId: 'aurora_beryl', quantity: 3 },
      { materialId: 'tidal_brine', quantity: 1 },
      { materialId: 'pallid_mithril', quantity: 1 },
    ],
    look: { shape: 'cage', blend: 'frostglass' },
    lore: 'A staff cut where the meltwater drops into the glacier, its cage still beaded with ice. Its smith left three notes in the margin, the last two in a hand that takes some reading.',
  },
  {
    id: 'moulin_sabatons',
    pocket: 'pocket_rimeglass',
    area: 'rimeglass',
    name: 'Moulin Sabatons',
    base: 'ironglass_sabatons',
    branch: 'sabatons',
    ability: 'embacle',
    rarity: 'epic',
    level: 22,
    // Its shards are grain (the staff's sign): the ability asks for cold ones.
    materials: [
      { materialId: 'pallid_mithril', quantity: 3 },
      { materialId: 'rime_flint', quantity: 2 },
      { materialId: 'glacial_heart', quantity: 1 },
      { materialId: 'cryo_silver', quantity: 1 },
    ],
    look: { shape: 'sabatons', blend: 'frostglass' },
    lore: 'Boots shod for the ice at the bottom of the shaft, the plates frosted where the water never stops. Their smith left three notes in the margin, the last two in a hand that takes some reading.',
  },
];

const GENERATOR = { name: 'named-pieces', version: 1 };

/** A named piece by its id. */
export const namedPiece = (id: string): NamedPiece | undefined => NAMED_PIECES.find((p) => p.id === id);

/** The named pieces a path's hidden way holds (none yet for a way still on its old chest). */
export const namedPiecesOf = (area: string): NamedPiece[] => NAMED_PIECES.filter((p) => p.area === area);

/** The id its pattern always has. */
export const namedBlueprintId = (id: string): string => `gbp_${hashHex(stableStringify({ g: GENERATOR, id })).slice(0, 16)}`;

/** A named piece's pattern, the same for everyone who finds it. */
export function namedBlueprint(id: string): GeneratedBlueprint | null {
  const n = namedPiece(id);
  const base = n ? BLUEPRINTS[n.base] : undefined;
  if (!n || !base) return null;
  const bpId = namedBlueprintId(n.id);
  const tier = Math.max(0, RARITY_ORDER.indexOf(n.rarity));
  const label = `${n.rarity[0].toUpperCase()}${n.rarity.slice(1)}`;
  const armor = base.baseDefense !== undefined;
  const up = 1 + 0.05 * tier;
  const context: BlueprintContext = { area: n.area, source: 'chest', sourceId: n.pocket, level: n.level, depth: 3 };
  // Made stronger by its rarity exactly as a found pattern is (convertDesign in found.ts).
  const piece: BlueprintDefinition = {
    ...base,
    id: bpId,
    name: n.name,
    itemBranch: n.branch,
    tier: `${label} pattern`,
    description: n.lore,
    baseDamage: armor ? base.baseDamage : Math.round(base.baseDamage * up),
    baseStagger: armor ? base.baseStagger : Math.round(base.baseStagger * up),
    ...(armor ? { baseDefense: Math.round((base.baseDefense ?? 0) * (1 + 0.06 * tier)) } : {}),
    materials: n.materials.map((m) => ({ ...m })),
    buffer: { ...base.buffer, min: base.buffer.min + Math.floor(tier / 2), standardBatch: base.buffer.standardBatch + Math.floor(tier / 2) },
    masteryRequirement: base.masteryRequirement + 3 * tier,
    craftable: true,
    masteryXp: { quick: base.masteryXp.quick + 5 * tier, masterwork: base.masteryXp.masterwork + 10 * tier },
    // Its own ability, and only that: the Storm Arc stays with the ironglass patterns.
    potentialImbuements: [n.ability],
    ...(base.look ? { look: { ...base.look, shape: n.look.shape, blend: n.look.blend } } : {}),
  };
  return sealBlueprint({
    id: bpId,
    generator: GENERATOR,
    seed: n.id,
    context,
    rarity: n.rarity,
    name: n.name,
    lore: n.lore,
    piece,
    requirement: { branch: 'smithing', level: piece.masteryRequirement },
    worth: blueprintWorth(n.rarity, Math.min(20, n.level)),
  });
}
