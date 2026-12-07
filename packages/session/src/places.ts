/**
 * Going down into a place under the world (docs/mine.md): the gate at each of Wheal Orla's ways down asks for a pickaxe
 * of a tier and a mining level. The tier alone isn't enough, as a lucky masterwork can roll a high-tier pickaxe from
 * iron. The server checks a signed-in character; the browser checks a guest's, whose character it keeps.
 */
import { RARITY_LABEL } from '@alloy/item-gen';
import { proficiencyLevel } from '@alloy/game-rules';
import type { Place } from '@alloy/world';
import type { Session } from './session';

/** A pickaxe tier in words: tier 2 is an uncommon pickaxe's (a tool's tier is its rarity's rank, plus one). */
const tierWords = (tier: number): string => {
  const rarity = (['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'] as const)[tier - 1];
  return rarity ? `${RARITY_LABEL[rarity].toLowerCase()} (tier ${tier})` : `tier ${tier}`;
};

export type PlaceGate = { ok: true } | { ok: false; message: string };

/** Can this character go down into a place? */
export function placeGate(s: Session, place: Place): PlaceGate {
  const g = place.gate;
  if (!g) return { ok: true };
  const pick = s.tool('mining');
  const mining = proficiencyLevel(s.data.progression, 'mining');
  const lacks: string[] = [];
  if (pick.tier < g.toolTier) lacks.push(`a pickaxe that's ${tierWords(g.toolTier)} or better${pick.broken ? ' (yours is broken)' : pick.tier ? ` (yours is ${tierWords(pick.tier)})` : ''}`);
  if (mining < g.mining) lacks.push(`Mining ${g.mining} (you have ${mining})`);
  if (!lacks.length) return { ok: true };
  // "The 10-Fathom Level needs ...": the level's own name, without the mine's.
  const name = place.name.includes(': ') ? place.name.slice(place.name.indexOf(': ') + 2) : place.name;
  return { ok: false, message: `${name[0].toUpperCase()}${name.slice(1)} needs ${lacks.join(' and ')}.` };
}
