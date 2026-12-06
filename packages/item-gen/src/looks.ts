/**
 * What a piece looks like: its blueprint's look (a workshop type, shape and blend), with the materials the smith put in
 * instead of the recipe's. A piece made as written keeps the designer's look. Looks only: never stats.
 *
 * The network carries a look as a short code, "type:shape:blend", with the swapped materials as a fourth part when there
 * are any: "long_sword:leaf:emberhold_smithy:starsteel,,ember_opal," (metal, shards, crystal, infusion). Browsers from
 * before that part ignore it and draw the blend.
 */
import { blueprintOf } from './generate';
import type { BlueprintDefinition } from './blueprints';
import { patternOf } from './slots';
import type { ItemInstance, MaterialId, MaterialRole, SlotId } from './types';

export type MadeOf = Partial<Record<MaterialRole, string>>;
export interface PieceLook extends NonNullable<BlueprintDefinition['look']> {
  /** The game material in each role the smith changed. The blend keeps the rest. */
  made?: MadeOf;
}

const ROLES: readonly MaterialRole[] = ['metal', 'shards', 'crystal', 'infusion'];
/** The slot each role's look comes from. A frame has no role of its own in the workshop's generator. */
const SLOT_OF: Record<MaterialRole, SlotId> = { metal: 'core', shards: 'shards', crystal: 'crystal', infusion: 'infusion' };

/** The materials a smith put in a piece instead of its recipe's, or undefined if it was made as written. */
export function madeOf(item: Pick<ItemInstance, 'blueprintId' | 'blueprint' | 'forge'>): MadeOf | undefined {
  const used = item.forge?.slots;
  const bp = used ? blueprintOf(item) : undefined;
  const pattern = bp ? patternOf(bp) : null;
  if (!used || !pattern) return undefined;
  const made: MadeOf = {};
  for (const role of ROLES) {
    const s = pattern.slots.find((x) => x.slot === SLOT_OF[role]);
    const id = used[SLOT_OF[role]];
    // A cape's core is cloth, which the generator has no role for (see CLOTH_BLEND).
    if (id && s?.takes === role && id !== s.recipe) made[role] = id;
  }
  return Object.keys(made).length ? made : undefined;
}

/**
 * The generator weaves a cape from a blend, not from a hide or a fibre. One made of another cloth than its recipe's takes
 * the blend nearest that cloth's own colours. STAND-INS for the creative director to set.
 */
export const CLOTH_BLEND: Partial<Record<MaterialId, string>> = {
  flax_fibre: 'ironwood_ranger',
  ashgoat_wool: 'coalward',
  rime_down: 'frostglass',
  veil_silk: 'briarheart',
  scav_leather: 'emberhold_smithy',
  slag_hide: 'foundry_core',
  stalker_pelt: 'moonwire',
  colossus_hide: 'quarry_glass',
  magma_scale: 'prism_ember',
  heartbark: 'solar_aurorium',
};

/** The blend of the cloth a cape was made of instead of its recipe's, or undefined. */
function clothBlend(item: Pick<ItemInstance, 'blueprintId' | 'blueprint' | 'forge'>): string | undefined {
  const cloth = item.forge?.slots?.core;
  const bp = cloth ? blueprintOf(item) : undefined;
  const core = bp ? patternOf(bp)?.slots.find((s) => s.slot === 'core') : undefined;
  return cloth && core?.takes === 'cloth' && cloth !== core.recipe ? CLOTH_BLEND[cloth] : undefined;
}

/** A ring that had no stone needs somewhere to set one: the workshop's prong setting. */
function stoneShape(item: Pick<ItemInstance, 'blueprintId' | 'blueprint' | 'forge'>): string | undefined {
  const bp = item.forge?.slots?.crystal ? blueprintOf(item) : undefined;
  return bp?.family === 'ring' && !patternOf(bp)?.slots.find((s) => s.slot === 'crystal')?.recipe ? 'setting' : undefined;
}

/** A piece's look, or undefined if its blueprint has none. */
export function lookOfPiece(item: Pick<ItemInstance, 'blueprintId' | 'blueprint' | 'forge'>): PieceLook | undefined {
  const look = blueprintOf(item)?.look;
  if (!look) return undefined;
  const made = madeOf(item);
  const blend = clothBlend(item);
  const shape = stoneShape(item);
  return made || blend || shape ? { ...look, ...(shape ? { shape } : {}), ...(blend ? { blend } : {}), ...(made ? { made } : {}) } : look;
}

/** A look as the network carries it. */
export function lookCode(l: PieceLook | undefined): string | undefined {
  if (!l) return undefined;
  const base = [l.type, l.shape ?? '', l.blend ?? ''].join(':');
  return l.made && ROLES.some((r) => l.made![r]) ? `${base}:${ROLES.map((r) => l.made![r] ?? '').join(',')}` : base;
}

/** What `lookCode` wrote (or an older browser did). */
export function lookFromCode(s: string | undefined): PieceLook | undefined {
  if (!s) return undefined;
  const [type, shape, blend, swapped] = s.split(':');
  if (!type) return undefined;
  const ids = swapped ? swapped.split(',') : [];
  const made = Object.fromEntries(ROLES.map((r, i) => [r, ids[i]] as const).filter(([, id]) => id)) as MadeOf;
  return { type, ...(shape ? { shape } : {}), ...(blend ? { blend } : {}), ...(Object.keys(made).length ? { made } : {}) };
}

/**
 * The look to send with a piece others can't work out for themselves: a found one (they don't have its blueprint), or
 * one made of other materials than its recipe's. Undefined for a standard piece made as written.
 */
export function sentLook(item: Pick<ItemInstance, 'blueprintId' | 'blueprint' | 'forge'>): string | undefined {
  const l = lookOfPiece(item);
  return item.blueprint?.look || l !== blueprintOf(item)?.look ? lookCode(l) : undefined;
}
