/**
 * The elements a player's attack can carry (docs/elements.md, Neal's combat pass of 10 Dec 2026), and what each does to an
 * enemy it lands on. The server applies them, from its own attack table, never from what a browser says; offline, the
 * browser runs the same rules. Enemies' own elements (what their blows look like) are a browser matter and separate.
 */
export type SkillElement = 'fire' | 'ice' | 'thunder' | 'earth' | 'wind';

export const SKILL_ELEMENTS: readonly SkillElement[] = ['fire', 'ice', 'thunder', 'earth', 'wind'];

export const ELEMENT = {
  /** Burns: the blow's damage again, times `share`, spread over `seconds`. A fresh burn restarts the clock and keeps the hotter of the two. */
  fire: { seconds: 3, share: 0.4 },
  /** Chills: it moves, turns and acts at `tempo` of its speed for `seconds`. */
  ice: { seconds: 3, tempo: 0.6 },
  /** Shocks: stunned for `stun` seconds (as a short stagger), then not again for `immunity` seconds. */
  thunder: { stun: 0.5, immunity: 2.5 },
  /** Earth hits hard and staggers: the blow's own stagger does that, so it leaves nothing behind. */
  earth: {},
  /** Knocks back `distance` metres away from whoever struck, at `speed` m/s, stopping at walls. An elite goes half as far. */
  wind: { distance: 3, speed: 12, eliteShare: 0.5 },
} as const;

export const ELEMENT_NAMES: Record<SkillElement, string> = { fire: 'Fire', ice: 'Ice', thunder: 'Thunder', earth: 'Earth', wind: 'Wind' };

/** What an element does, in the Skills screen's words. */
export const ELEMENT_WORDS: Record<SkillElement, string> = {
  fire: `Burns: ${Math.round(ELEMENT.fire.share * 100)}% more damage over ${ELEMENT.fire.seconds} s`,
  ice: `Chills: ${Math.round((1 - ELEMENT.ice.tempo) * 100)}% slower for ${ELEMENT.ice.seconds} s`,
  thunder: `Shocks: stunned for ${ELEMENT.thunder.stun} s`,
  earth: 'Earth: staggers hard',
  wind: `Knocks back ${ELEMENT.wind.distance} m`,
};

/**
 * What's on an enemy, as the server sends it (EnemyNetState.fx): "b" burning, "c" chilled, "s" shocked. Empty: nothing.
 * A knock-back isn't sent: the enemy's position shows it.
 */
export function statusFlags(s: { burn: number; chill: number; shock: number }): string {
  return `${s.burn > 0 ? 'b' : ''}${s.chill > 0 ? 'c' : ''}${s.shock > 0 ? 's' : ''}`;
}
