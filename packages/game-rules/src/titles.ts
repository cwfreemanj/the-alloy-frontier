/**
 * Titles (AF-027, docs/proficiency-tree.md): earned at a branch's levels, one shown above the name to
 * other players. STARTER names and levels for the creative director to change.
 */
import { branchLevel, type CraftBranch, type ProgressionState } from './progression';

export interface TitleDef {
  id: string;
  name: string;
  branch: CraftBranch;
  level: number;
}

/**
 * Honours (quest tiers, Dec 2026, docs/contracts.md): titles earned by doing something, once, rather than by a branch
 * level. Legendary and mythic contracts give them, and so does finishing an epic story quest. STARTER names for the
 * creative director to change; ids stay.
 */
export interface HonourDef {
  id: string;
  name: string;
  /** How it's earned, in words. */
  how: string;
  /** The tier of what earns it (its colour). */
  tier: 'rare' | 'epic' | 'legendary' | 'mythic';
}

export const HONOURS: HonourDef[] = [
  { id: 'surveyor', name: 'Surveyor of the Three Paths', how: 'Finish “Bench Marks”.', tier: 'epic' },
  { id: 'knockers_bane', name: 'Knocker’s Bane', how: 'Finish a legendary contract on The Knocker.', tier: 'legendary' },
  { id: 'mere_breaker', name: 'Mere-Breaker', how: 'Finish a legendary contract on the Merewife.', tier: 'legendary' },
  { id: 'lodefinder', name: 'Lodefinder', how: 'Deliver legendary ore from Wheal Orla for a contract.', tier: 'legendary' },
  { id: 'masterhand', name: 'Masterhand', how: 'Forge a legendary piece to order.', tier: 'legendary' },
  { id: 'deepfinder', name: 'Deepfinder', how: 'Deliver mythic ore from the bottom of Wheal Orla for a contract.', tier: 'mythic' },
  { id: 'mythwright', name: 'Mythwright', how: 'Forge a mythic piece to order.', tier: 'mythic' },
];

export const honourById = (id: string | null | undefined): HonourDef | undefined => (id ? HONOURS.find((h) => h.id === id) : undefined);

/** Honours as saved: a list of known-looking ids. Unknown ids are kept (newer builds). */
export function validHonours(v: unknown): boolean {
  if (v === undefined) return true;
  return Array.isArray(v) && v.length <= 64 && v.every((x) => typeof x === 'string' && x.length > 0 && x.length <= 32);
}

/** Earn an honour (in place). False if it was already earned or doesn't exist. */
export function earnHonour(p: ProgressionState, id: string): HonourDef | null {
  const h = honourById(id);
  if (!h) return null;
  const list = (p.honours ??= []);
  if (list.includes(id)) return null;
  list.push(id);
  return h;
}

export const TITLES: TitleDef[] = [
  { id: 'journeyman_smith', name: 'Journeyman Smith', branch: 'smithing', level: 25 },
  { id: 'forgewright', name: 'Forgewright', branch: 'smithing', level: 50 },
  { id: 'master_smith', name: 'Master Smith', branch: 'smithing', level: 100 },
  { id: 'artisan', name: 'Artisan', branch: 'crafting', level: 25 },
  { id: 'artificer', name: 'Artificer', branch: 'crafting', level: 50 },
  { id: 'master_crafter', name: 'Master Crafter', branch: 'crafting', level: 100 },
  { id: 'apothecary', name: 'Apothecary', branch: 'alchemy', level: 25 },
  { id: 'alchemist', name: 'Alchemist', branch: 'alchemy', level: 50 },
  { id: 'master_alchemist', name: 'Master Alchemist', branch: 'alchemy', level: 100 },
];

export const titleById = (id: string | null | undefined): TitleDef | undefined => (id ? TITLES.find((t) => t.id === id) : undefined);

/** Titles this character has earned (the branch level reached). Honours are separate: earnedHonours. */
export function earnedTitles(p: ProgressionState): TitleDef[] {
  return TITLES.filter((t) => branchLevel(p, t.branch) >= t.level);
}

/** Honours this character has earned. */
export function earnedHonours(p: ProgressionState): HonourDef[] {
  return HONOURS.filter((h) => p.honours?.includes(h.id));
}

/** The title shown above the name: the chosen one, if still earned (a branch title or an honour). */
export function shownTitle(p: ProgressionState): { id: string; name: string } | undefined {
  const t = titleById(p.title);
  if (t) return branchLevel(p, t.branch) >= t.level ? t : undefined;
  const h = honourById(p.title);
  return h && p.honours?.includes(h.id) ? h : undefined;
}

/** Show a title (null: none). In place. */
export function chooseTitle(p: ProgressionState, id: string | null): { ok: true; title: { id: string; name: string } | null } | { ok: false; error: string; message: string } {
  if (id === null) {
    p.title = null;
    return { ok: true, title: null };
  }
  const h = honourById(id);
  if (h) {
    if (!p.honours?.includes(h.id)) return { ok: false, error: 'not_earned', message: `${h.name}: ${h.how}` };
    p.title = h.id;
    return { ok: true, title: h };
  }
  const t = titleById(id);
  if (!t) return { ok: false, error: 'unknown_title', message: 'There is no such title.' };
  if (branchLevel(p, t.branch) < t.level) return { ok: false, error: 'not_earned', message: `${t.name} is earned at ${t.branch[0].toUpperCase()}${t.branch.slice(1)} ${t.level}.` };
  p.title = t.id;
  return { ok: true, title: t };
}

/** A title's name by id: a branch title or an honour (what other players see above a name). */
export const titleName = (id: string | null | undefined): string | undefined => titleById(id)?.name ?? honourById(id)?.name;
