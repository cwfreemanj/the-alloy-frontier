/**
 * Looking at another player (playtest 3 Dec: "when a player looks directly at another player, that player can press
 * 'e' to view that players information box, which should contain a visual of the player along with all of their
 * equipment details that they currently have equipped, stat information, and the ability to socially interact").
 *
 * The world server builds this from a signed-in character it owns (it never trusts what a browser says it wears); a
 * guest's things live in their browser, so for them the inspector shows only what their avatar shows.
 */
import { ATTRIBUTE_IDS, BRANCH_INFO, branchLevel, shownTitle, type CraftBranch } from '@alloy/game-rules';
import { blueprintOf, itemDisplayName, type ItemInstance } from '@alloy/item-gen';
import { isBroken } from '@alloy/crafting';
import { characterStats } from './actions';
import type { Session } from './session';

/** One worn piece, as much as the inspector shows. */
export interface InspectPiece {
  slot: string;
  /** Blueprint id, rarity and found look ("type:shape:blend"), for its picture. */
  bp: string;
  rar: string;
  lk?: string;
  name: string;
  rating: number;
  dmg?: number;
  def?: number;
  /** Affix names. */
  fx: string[];
  broken?: boolean;
}

export interface InspectView {
  id: string;
  name: string;
  title?: string;
  rank: number;
  maxHealth: number;
  maxStamina: number;
  defense: number;
  /** The weapon's damage (unarmed when none), and the rating of everything worn. */
  damage: number;
  rating: number;
  attrs: Record<string, number>;
  branches: Array<{ id: CraftBranch; name: string; level: number }>;
  gear: InspectPiece[];
}

const lookOf = (item: ItemInstance): string | undefined => {
  const l = blueprintOf(item)?.look;
  return l ? [l.type, l.shape ?? '', l.blend ?? ''].join(':') : undefined;
};

/** What another player sees of this character. */
export function inspectView(s: Session, id: string, name: string): InspectView {
  const st = characterStats(s);
  const totals = s.attributeTotals();
  const gear: InspectPiece[] = s.gear().map(({ slot, item }) => ({
    slot,
    bp: item.blueprintId,
    rar: item.result.rarity,
    ...(lookOf(item) ? { lk: lookOf(item) } : {}),
    name: itemDisplayName(item).slice(0, 64),
    rating: Math.round(item.result.rating),
    ...(item.result.defense !== undefined ? { def: Math.round(item.result.defense * 10) / 10 } : { dmg: Math.round(item.result.damage) }),
    fx: item.result.affixes.map((a) => a.name).slice(0, 10),
    ...(isBroken(s.data.inventory, item.itemId) ? { broken: true } : {}),
  }));
  const title = shownTitle(s.data.progression);
  return {
    id,
    name,
    ...(title ? { title: title.name } : {}),
    rank: s.data.progression.adventurer.rank,
    maxHealth: st.maxHealth,
    maxStamina: st.maxStamina,
    defense: st.defense,
    damage: Math.round(st.weapon.damage),
    rating: gear.reduce((n, g) => n + g.rating, 0),
    attrs: Object.fromEntries(ATTRIBUTE_IDS.map((a) => [a, totals[a]])),
    branches: (Object.keys(BRANCH_INFO) as CraftBranch[]).map((b) => ({ id: b, name: BRANCH_INFO[b].name, level: b === 'smithing' ? s.smithMastery : branchLevel(s.data.progression, b) })),
    gear,
  };
}
