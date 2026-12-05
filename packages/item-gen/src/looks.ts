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
import type { ItemInstance, MaterialRole, SlotId } from './types';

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
    const slot = SLOT_OF[role];
    const id = used[slot];
    if (id && id !== pattern.slots.find((s) => s.slot === slot)?.recipe) made[role] = id;
  }
  return Object.keys(made).length ? made : undefined;
}

/** A piece's look, or undefined if its blueprint has none. */
export function lookOfPiece(item: Pick<ItemInstance, 'blueprintId' | 'blueprint' | 'forge'>): PieceLook | undefined {
  const look = blueprintOf(item)?.look;
  const made = look ? madeOf(item) : undefined;
  return look && made ? { ...look, made } : look;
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
  return item.blueprint?.look || l?.made ? lookCode(l) : undefined;
}
