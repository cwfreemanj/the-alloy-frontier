/**
 * Set bonuses (docs/forge-rules.md): wearing 2, 4 or 6 different pieces of one set gives a little more each time. The
 * sets and their names are the creative director's (found.ts in @alloy/item-gen for the first slice, setsOf in
 * @alloy/frontier for the paths); which pieces count, the server and the character screen both work out here.
 *
 * The bonuses are STAND-INS for the creative director to set.
 */
import { BRANCHES, FRONTIER_SETS, RIDX, type RarityId } from '@alloy/frontier';
import { isBroken, knownBlueprint, type InventoryState } from '@alloy/crafting';
import { SETS, blueprintOf, type ItemInstance } from '@alloy/item-gen';
import { branchOf } from './branches';

/** What a step of a set gives while it's worn: flat health and stamina, the rest as shares (0.05 = +5%). */
export interface SetBonus {
  defense?: number;
  maxHealth?: number;
  maxStamina?: number;
  damage?: number;
  critChance?: number;
}
export const SET_STEPS = [2, 4, 6] as const;

/** How each kind of set grows over its steps. */
const THEMES: Record<'guard' | 'vigor' | 'drive' | 'edge', readonly [SetBonus, SetBonus, SetBonus]> = {
  guard: [{ defense: 0.05 }, { maxHealth: 20 }, { defense: 0.07 }],
  vigor: [{ maxHealth: 15 }, { defense: 0.05 }, { maxHealth: 25 }],
  drive: [{ maxStamina: 12 }, { damage: 0.04 }, { maxStamina: 18 }],
  edge: [{ damage: 0.03 }, { critChance: 0.02 }, { damage: 0.05 }],
};
const THEME_OF: Record<string, keyof typeof THEMES> = {
  set_emberhold_watch: 'guard',
  set_ironwood_ranger: 'drive',
  set_quarry_warden: 'vigor',
  set_foundry_core: 'edge',
  set_ashfall_0: 'vigor',
  set_ashfall_1: 'edge',
  set_ashfall_2: 'edge',
  set_rimeglass_0: 'guard',
  set_rimeglass_1: 'drive',
  set_rimeglass_2: 'guard',
  set_thornveil_0: 'vigor',
  set_thornveil_1: 'vigor',
  set_thornveil_2: 'drive',
};
/** The rarer a set, the more it gives. */
const RARITY_SCALE = [1, 1, 1, 1.25, 1.5, 1.75];

export interface SetDef {
  id: string;
  name: string;
  /** The item branches its pieces are (the ones the game can make). */
  pieces: readonly string[];
  steps: ReadonlyArray<{ at: number; bonus: SetBonus }>;
}

const scaled = (b: SetBonus, k: number): SetBonus => Object.fromEntries(Object.entries(b).map(([s, v]) => [s, s === 'maxHealth' || s === 'maxStamina' ? Math.round(v * k) : Math.round(v * k * 1000) / 1000]));
function def(id: string, name: string, pieces: readonly string[], rarity: RarityId): SetDef {
  const theme = THEMES[THEME_OF[id] ?? 'vigor'];
  return { id, name, pieces, steps: SET_STEPS.flatMap((at, i) => (at <= pieces.length ? [{ at, bonus: scaled(theme[i], RARITY_SCALE[RIDX[rarity]]) }] : [])) };
}

/** Every set in the game, by id. */
export const SET_DEFS: ReadonlyMap<string, SetDef> = new Map(
  [
    ...Object.values(SETS).map((s) => def(s.id, s.name, ['shield', 'helm', 'plate', 'platelegs'], 'rare')),
    ...FRONTIER_SETS.map((s) => def(s.id, s.name, s.pieces, s.rarity)),
  ].map((s) => [s.id, s]),
);

/**
 * The set an item belongs to: recorded on it when it was made. One made before that was recorded still counts for a
 * character who has its blueprint.
 */
export function setOfItem(inv: InventoryState, item: ItemInstance): SetDef | undefined {
  const id = item.forge.set?.id ?? knownBlueprint(inv, item.blueprintId)?.set?.id;
  return id ? SET_DEFS.get(id) : undefined;
}

export interface WornSet {
  set: SetDef;
  /** The branches worn (two rings of a set are one piece). */
  worn: readonly string[];
}

/** The sets a character wears pieces of, fullest first. Broken pieces don't count. */
export function wornSets(inv: InventoryState, gear: ReadonlyArray<{ item: ItemInstance }>): WornSet[] {
  const by = new Map<SetDef, Set<string>>();
  for (const { item } of gear) {
    if (isBroken(inv, item.itemId)) continue;
    const set = setOfItem(inv, item);
    const bp = set && blueprintOf(item);
    const piece = bp ? branchOf(bp) : null;
    if (!set || !piece || !set.pieces.includes(piece)) continue;
    const have = by.get(set) ?? new Set<string>();
    by.set(set, have.add(piece));
  }
  return [...by].map(([set, worn]) => ({ set, worn: [...worn] })).sort((a, b) => b.worn.length - a.worn.length);
}

/** Every step reached, added up. */
export function setBonus(sets: readonly WornSet[]): Required<SetBonus> {
  const out: Required<SetBonus> = { defense: 0, maxHealth: 0, maxStamina: 0, damage: 0, critChance: 0 };
  for (const { set, worn } of sets) for (const s of set.steps) if (worn.length >= s.at) for (const [k, v] of Object.entries(s.bonus)) out[k as keyof SetBonus] += v;
  return out;
}

const LABEL: Record<keyof SetBonus, string> = { defense: 'defense', maxHealth: 'max health', maxStamina: 'max stamina', damage: 'damage', critChance: 'critical chance' };
/** "+5% defense". */
export function setBonusText(b: SetBonus): string {
  return Object.entries(b)
    .map(([k, v]) => `+${k === 'maxHealth' || k === 'maxStamina' ? v : `${Math.round(v * 1000) / 10}%`} ${LABEL[k as keyof SetBonus]}`)
    .join(', ');
}
/** What a set's piece is called ("Helm"). */
export const setPieceName = (branch: string): string => BRANCHES[branch]?.label ?? branch;
