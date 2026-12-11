/**
 * The hidden ways (docs/pockets.md): what opens each one for a character, and its chest, which holds a powerful blueprint
 * and what it takes to make one, once for each character. Nothing announces them: a portal shows only to a character who
 * has earned it (the browser asks `pocketOpen` too), and the server checks again before letting anyone through.
 */
import { FRONTIER_PLAN, RIDX, chestBlueprint } from '@alloy/frontier';
import { pocketPortal, type PocketId } from '@alloy/world';
import type { Session } from './session';

/** What opens a hidden way. */
export type PocketCondition =
  /** This many of the path's enemies defeated at its zones of `minDepth` and deeper. */
  | { kind: 'kills'; biome: string; minDepth: number; count: number }
  /** One named foe defeated (by its spawn id). */
  | { kind: 'felled'; spawn: string; foe: string };

export interface PocketDef {
  id: PocketId;
  condition: PocketCondition;
  /** How rare the chest's blueprint is. */
  rarity: 'epic' | 'legendary';
  /** The blueprint's level. */
  level: number;
}

/** The guard of a trail's ledge (the planned enemy standing there). */
const guardOf = (trail: string): string => FRONTIER_PLAN.enemies.find((e) => e.trail === trail && !e.elite)!.id;
/** A path's elite (the planned one). */
const eliteOf = (biome: string): string => FRONTIER_PLAN.enemies.find((e) => e.biome === biome && e.elite)!.id;

export const POCKETS: readonly PocketDef[] = [
  // Ashfall: 25 of the Rift's enemies, in the Slagfall Gorge, the Ember Caldera and their ledges.
  { id: 'pocket_ashfall', condition: { kind: 'kills', biome: 'ashfall', minDepth: 2, count: 25 }, rarity: 'epic', level: 20 },
  // Rimeglass: the guard of the Icefall Shelf, the path's middle ledge.
  { id: 'pocket_rimeglass', condition: { kind: 'felled', spawn: guardOf('icefall_shelf'), foe: 'the Icefall Shelf’s guard' }, rarity: 'epic', level: 22 },
  // Thornveil: the Grove Matriarch, the path's elite. Its hidden way is kept by a secret boss (POCKET_KEEPERS), and its
  // chest, which opens once that falls (the server checks), holds a legendary.
  { id: 'pocket_thornveil', condition: { kind: 'felled', spawn: eliteOf('thornveil'), foe: 'the Grove Matriarch' }, rarity: 'legendary', level: 30 },
];

export const pocketDef = (id: PocketId): PocketDef | undefined => POCKETS.find((p) => p.id === id);

/** The named foes some hidden way asks for: their defeat is remembered. */
export const POCKET_FOES: ReadonlySet<string> = new Set(POCKETS.flatMap((p) => (p.condition.kind === 'felled' ? [p.condition.spawn] : [])));

/** The frontier paths whose kills are counted, by depth. */
const PATHS = new Set(['ashfall', 'rimeglass', 'thornveil']);

/** Count a kill towards the hidden ways: on a path, by its depth; a named foe, by name. */
export function recordExploreKill(s: Session, where: { area?: string; depth?: number; spawn?: string }): void {
  const depth = where.depth !== undefined ? Math.round(where.depth) : 0;
  const counts = where.area !== undefined && PATHS.has(where.area) && depth >= 1 && depth <= 3;
  const named = where.spawn !== undefined && POCKET_FOES.has(where.spawn);
  if (!counts && !named) return;
  const ex = (s.data.explore ??= {});
  if (counts) {
    const kills = (ex.kills ??= {});
    const key = `${where.area}:${depth}`;
    kills[key] = Math.min(1e9, (kills[key] ?? 0) + 1);
  }
  if (named) {
    const felled = (ex.felled ??= []);
    if (!felled.includes(where.spawn!) && felled.length < 64) felled.push(where.spawn!);
  }
}

/** How far a character is towards a hidden way: [done, needed]. */
export function pocketProgress(s: Session, def: PocketDef): [number, number] {
  const ex = s.data.explore;
  const c = def.condition;
  if (c.kind === 'felled') return [ex?.felled?.includes(c.spawn) ? 1 : 0, 1];
  let n = 0;
  for (let d = c.minDepth; d <= 3; d++) n += ex?.kills?.[`${c.biome}:${d}`] ?? 0;
  return [Math.min(n, c.count), c.count];
}

/** Has this character earned the hidden way (its portal shows, and the server lets them through)? */
export function pocketOpen(s: Session, id: PocketId): boolean {
  const def = pocketDef(id);
  if (!def) return false;
  const [done, needed] = pocketProgress(s, def);
  return done >= needed;
}

/**
 * What each way's chest holds now, by version (docs/awakenings.md). When a chest's contents change, a character who
 * emptied it before may open it once more: the Hrofsele's and the Moulin's chests hold their named pieces from version 2.
 */
export const POCKET_VERSION: Readonly<Partial<Record<PocketId, number>>> = { pocket_thornveil: 2, pocket_rimeglass: 2 };

/** The mark a character's save keeps once this way's chest, as it is now, has been emptied ("pocket_thornveil@2"). */
export const lootMark = (id: PocketId): string => {
  const v = POCKET_VERSION[id] ?? 1;
  return v > 1 ? `${id}@${v}` : id;
};

/** Has this character taken what the hidden way's chest holds now? */
export const pocketLooted = (s: Session, id: PocketId): boolean => !!s.data.explore?.looted?.includes(lootMark(id));

/**
 * Open a hidden way's chest: a blueprint of its rarity, for a piece picked for this character (one of the way's named
 * pieces where it has them, else a weapon, armour, legs or an accessory), and the materials to make one of it. Once for
 * each character and each version of the chest; a full bag leaves it closed. A kept way's chest is shut while its keeper
 * stands: the server, which runs the party's copy, checks that before this.
 */
export function lootPocket(s: Session, id: PocketId, chestId: string): { ok: true } | { ok: false; error: string; message: string } {
  const def = pocketDef(id);
  if (!def) return { ok: false, error: 'unknown_container', message: 'Nothing to open here.' };
  if (pocketLooted(s, id)) return { ok: false, error: 'searched', message: 'Empty: you’ve taken what it held.' };
  const seed = `pocket:${String(s.data.createdAt)}:${id}`;
  const bp = chestBlueprint(seed, { area: pocketPortal(id).biome, rarity: RIDX[def.rarity], level: def.level, sourceId: chestId });
  if (!s.addBlueprint(bp)) return { ok: false, error: 'bag_full', message: 'Make room in your bag for what the chest holds.' };
  for (const m of bp.piece.materials) s.gather(`search:${chestId}`, m.materialId, m.quantity, 0.8, {});
  const ex = (s.data.explore ??= {});
  (ex.looted ??= []).push(lootMark(id));
  s.notify({ type: 'searched', id: chestId, found: true });
  s.notify({ type: 'toast', text: `Inside: the ${bp.name} pattern, and all it takes to make one.`, tone: 'good', rarity: bp.rarity });
  return { ok: true };
}
