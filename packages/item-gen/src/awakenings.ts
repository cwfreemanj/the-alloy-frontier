/**
 * Awakenings (docs/awakenings.md): the abilities a masterwork can wake in a piece.
 *
 * - The Storm Arc wakes in any strong ironglass masterwork of four weapons, at 60% resonance, as it always has.
 * - Each named piece of the hidden ways has an ability of its own. It wakes only when the piece is forged as its
 *   pattern's notes tell: three signs answered, and a resonance bar (65% for an epic piece, 75% for a legendary one).
 *
 * This is the item side: what wakes an ability, its notes, and what the forge says after a masterwork. What an ability
 * does in a fight is in @alloy/game-rules (its awakenings.ts), which this package can't import.
 *
 * The names are proposals for Neal, and the notes' words placeholders for the creative director: both live only here.
 */
import type { HeatLevel, TemperStrategy } from './types';

/**
 * How a piece was struck, read from its strike list by the authority's replay (@alloy/crafting `handSigns`):
 * - `stop_short`: a strike left over;
 * - `every_strike`: every strike the heat gave was used;
 * - `final_sledge`: the last blow was a sledge;
 * - `clean`: no blow fell on eased metal (no overwork);
 * - `spread_only`: every blow was a spread;
 * - `heart_first`: the first blow fell on the centre of the billet.
 */
export type HandSign = 'stop_short' | 'every_strike' | 'final_sledge' | 'clean' | 'spread_only' | 'heart_first';
export const HAND_SIGNS: readonly HandSign[] = ['stop_short', 'every_strike', 'final_sledge', 'clean', 'spread_only', 'heart_first'];

/** One of an ability's signs: the shard's leading trait, the heat, the quench, or the hand. */
export type AwakeningSign =
  | { kind: 'shard'; lead: string }
  | { kind: 'heat'; heat: HeatLevel }
  | { kind: 'quench'; temper: TemperStrategy }
  | { kind: 'hand'; hand: HandSign };
export type SignKind = AwakeningSign['kind'];

/** A masterwork as the signs read it. The authority works these out from what it was given and its own replay. */
export interface ForgeSigns {
  /** The leading trait of what's in the shard slot (missing: the slot is empty). */
  shard?: string;
  heat?: HeatLevel;
  quench?: TemperStrategy;
  hand?: readonly HandSign[];
}

export interface AwakeningDef {
  id: string;
  name: string;
  /** Pressed (G, with the piece in hand) or worn (it works by itself while the piece is on). */
  kind: 'key' | 'worn';
  /** What it does, in a line or two. */
  description: string;
  /** Its element, for its look and sound: storm, frost, fire. */
  element: string;
  /** The picture the menus show for it (an icon name in the browser's set). */
  icon: string;
  /** What it adds to the piece's rating. */
  rating: number;
  /** The resonance it needs, 0..1: structure × 0.7 + catalyst quality × 0.3 (`resonanceOf`). */
  bar: number;
  /** Its three signs, one for each note. Null: the Storm Arc's rule, resonance alone. */
  signs: readonly AwakeningSign[] | null;
  /** The pattern's notes, one for each sign, in the same order. */
  notes: readonly string[];
  /** The hidden way it comes from, and the other ability of that way: worn together, they join. */
  way?: string;
  pair?: string;
  /** For the menus: stamina, cooldown or rest (s), reach (m), damage and stagger multipliers. */
  staminaCost: number;
  cooldown: number;
  radius: number;
  damageMultiplier: number;
  staggerMultiplier: number;
}

/** The Storm Arc's description, kept word for word. */
const STORM_ARC = 'Material-born ability: discharge the ironglass edge in a ring of lightning around you.';

/**
 * Every ability a piece can wake: the Storm Arc, the Hrofsele's pair and the Moulin's. Part 4 of the plan adds the
 * Hornito's. Hrofsele: Old English "roofed hall", Grendel's mother's hall in Beowulf, where both of its pair come from.
 */
export const AWAKENINGS: Readonly<Record<string, AwakeningDef>> = {
  storm_arc: {
    id: 'storm_arc',
    name: 'Storm Arc',
    kind: 'key',
    description: STORM_ARC,
    element: 'storm',
    icon: 'storm',
    rating: 80,
    bar: 0.6,
    signs: null,
    notes: [],
    staminaCost: 5,
    cooldown: 12,
    radius: 4.5,
    damageMultiplier: 1.3,
    staggerMultiplier: 2.2,
  },
  // Beowulf 1606: the giants' sword wastes away "in battle-icicles" after the fight in the hall.
  hildegicel: {
    id: 'hildegicel',
    name: 'Hildegicel',
    kind: 'key',
    description: 'An overhead blow. Against an enemy below 30% health the blade melts into it: four times the damage, through its armour. Then it is a bare hilt for 12 seconds, and your other blows deal half. Against a healthier enemy, a heavy blow.',
    element: 'frost',
    icon: 'overhead',
    rating: 120,
    bar: 0.75,
    signs: [
      { kind: 'shard', lead: 'cold' },
      { kind: 'quench', temper: 'oil' },
      { kind: 'hand', hand: 'clean' },
    ],
    notes: ['Ice in the edge.', 'Quench it in what runs thick.', 'Giants’ work: not one blow on eased iron.'],
    way: 'hrofsele',
    pair: 'herenet',
    staminaCost: 6,
    cooldown: 40,
    radius: 3,
    damageMultiplier: 1.4,
    staggerMultiplier: 3,
  },
  // Beowulf 1553: the war-net, the mail that turned the hag's blade and kept him alive.
  herenet: {
    id: 'herenet',
    name: 'Herenet',
    kind: 'worn',
    description: 'The first blow that would take you below a quarter of your health is turned aside: you take none of it. It rests 90 seconds before it can again.',
    element: 'ward',
    icon: 'guard',
    rating: 100,
    bar: 0.75,
    signs: [
      { kind: 'shard', lead: 'organic' },
      { kind: 'quench', temper: 'oil' },
      { kind: 'hand', hand: 'heart_first' },
    ],
    notes: ['Woven, as living things grow.', 'Kept in oil, as old mail is.', 'Begin at the heart.'],
    way: 'hrofsele',
    pair: 'hildegicel',
    staminaCost: 0,
    cooldown: 90,
    radius: 0,
    damageMultiplier: 0,
    staggerMultiplier: 0,
  },
  // The Moulin (the shaft meltwater bores down through a glacier), the Rimeglass path's hidden way. French river words,
  // as Quebec's rivers have them (OQLF): a débâcle is the ice breaking up in the thaw, an embâcle the ice jamming.
  debacle: {
    id: 'debacle',
    name: 'Débâcle',
    kind: 'key',
    description: 'A lane of breaking ice, 9 metres ahead. A chilled enemy in it shatters: two and a half times the damage, staggered, and the chill spent.',
    element: 'frost',
    icon: 'floes',
    rating: 100,
    bar: 0.65,
    signs: [
      { kind: 'shard', lead: 'grain' },
      { kind: 'quench', temper: 'water' },
      { kind: 'hand', hand: 'spread_only' },
    ],
    notes: ['Slabs, not needles.', 'Back to the water it came from.', 'Never the hammer’s point.'],
    way: 'moulin',
    pair: 'embacle',
    staminaCost: 5,
    cooldown: 12,
    radius: 9,
    damageMultiplier: 1.3,
    staggerMultiplier: 1.5,
  },
  embacle: {
    id: 'embacle',
    name: 'Embâcle',
    kind: 'worn',
    description: 'When your dodge carries you through an enemy’s blow, that enemy is chilled for 5 seconds: slower to strike and to move. It rests 8 seconds before it can again.',
    element: 'frost',
    icon: 'snowflake',
    rating: 90,
    bar: 0.65,
    // The heat first: the note any smith can read is the one the forge's own fire works against.
    signs: [
      { kind: 'heat', heat: 'dull' },
      { kind: 'shard', lead: 'cold' },
      { kind: 'hand', hand: 'stop_short' },
    ],
    notes: ['Stay away from the heat.', 'Cold in the shard.', 'Stop before the iron asks you to.'],
    way: 'moulin',
    pair: 'debacle',
    staminaCost: 0,
    cooldown: 8,
    radius: 0,
    damageMultiplier: 0,
    staggerMultiplier: 0,
  },
};

/** An ability by id, or undefined (never a prototype's property). */
export const awakeningOf = (id: string): AwakeningDef | undefined => (Object.prototype.hasOwnProperty.call(AWAKENINGS, id) ? AWAKENINGS[id] : undefined);

/** The abilities pressed with G: what a weapon may carry into a fight. */
export const KEY_AWAKENINGS: readonly string[] = Object.values(AWAKENINGS)
  .filter((a) => a.kind === 'key')
  .map((a) => a.id);
/** The abilities that work while worn. */
export const WORN_AWAKENINGS: readonly string[] = Object.values(AWAKENINGS)
  .filter((a) => a.kind === 'worn')
  .map((a) => a.id);

/** How strongly a masterwork resonates, 0..1: its structure (the hammering's score) and its catalysts' quality. */
export function resonanceOf(score: number, catalystQuality: number): number {
  const c = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);
  return c(score) * 0.7 + c(catalystQuality) * 0.3;
}

/** Whether a masterwork answered one sign. */
export function signAnswered(sign: AwakeningSign, f: ForgeSigns): boolean {
  switch (sign.kind) {
    case 'shard':
      return f.shard === sign.lead;
    case 'heat':
      return f.heat === sign.heat;
    case 'quench':
      return f.quench === sign.temper;
    case 'hand':
      return !!f.hand?.includes(sign.hand);
  }
}

/** What each kind of sign is called when the forge answers: "the shard and the heat answered". */
export const SIGN_WORD: Record<SignKind, string> = { shard: 'the shard', heat: 'the heat', quench: 'the quench', hand: 'the hand' };

const listed = (words: string[]): string => (words.length <= 1 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);
const capital = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s);
const pct = (x: number): number => Math.round(x * 100);

export interface AwakeningCheck {
  awakened: boolean;
  resonance: number;
  /** For each sign, in order: did the masterwork answer it? */
  answered: boolean[];
  /** What the forge says, for the piece's record and the result screen. */
  detail: string;
}

/**
 * Does a named piece's ability wake? Every sign answered and the resonance at its bar. The forge's answer names the
 * signs that answered and the ones that didn't, never which way they should have gone:
 * "Herenet stayed dormant. The shard and the quench answered; the hand did not (resonance 71%, needs 75%)."
 */
export function checkAwakening(def: AwakeningDef, resonance: number, signs: ForgeSigns): AwakeningCheck {
  const answered = (def.signs ?? []).map((s) => signAnswered(s, signs));
  const all = answered.every(Boolean);
  const awakened = all && resonance >= def.bar;
  const res = `resonance ${pct(resonance)}%`;
  if (awakened) return { awakened, resonance, answered, detail: `${def.name} awakened: every sign answered (${res}).` };
  const yes = (def.signs ?? []).filter((_, i) => answered[i]).map((s) => SIGN_WORD[s.kind]);
  const no = (def.signs ?? []).filter((_, i) => !answered[i]).map((s) => SIGN_WORD[s.kind]);
  const told = all ? 'Every sign answered, but it didn’t ring true enough' : !yes.length ? 'No sign answered' : `${capital(listed(yes))} answered; ${listed(no)} did not`;
  return { awakened, resonance, answered, detail: `${def.name} stayed dormant. ${told} (${res}, needs ${pct(def.bar)}%).` };
}

/** The Smithing each note asks above the piece's own level: the first is plain to read, the others take more skill. */
export const NOTE_STEPS: readonly number[] = [0, 5, 10];

/** The Smithing needed to read a pattern's note `i`, for a piece of this level. */
export const noteLevel = (pieceLevel: number, i: number): number => Math.max(0, Math.round(pieceLevel)) + (NOTE_STEPS[i] ?? NOTE_STEPS[NOTE_STEPS.length - 1]);

/** A pattern's notes as this smith reads them: the words, or null where the hand is still too old to read. */
export function readNotes(def: AwakeningDef, pieceLevel: number, smithing: number): Array<{ text: string | null; level: number }> {
  return def.notes.map((text, i) => {
    const level = noteLevel(pieceLevel, i);
    return { text: smithing >= level ? text : null, level };
  });
}
