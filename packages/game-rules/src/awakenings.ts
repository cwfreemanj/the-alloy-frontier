/**
 * Awakened abilities in a fight (docs/awakenings.md). Which ability a piece can wake, and how, is in @alloy/item-gen
 * (AWAKENINGS); this is what each does once it's awake. Pure rules, shared by the world server and offline play.
 *
 * - Pressed abilities (G) are attacks in ATTACKS, with the weapon that carries them in hand.
 * - Worn abilities work by themselves while the piece is on: armour, a shield, or the weapon in hand.
 */
import { AWAKENINGS, KEY_AWAKENINGS, WORN_AWAKENINGS, type ItemInstance } from '@alloy/item-gen';

/**
 * Hildegicel (the Hrofsele Greatsword): an overhead blow. Below 30% health the blade melts into the enemy: four times
 * the weapon's damage, through its armour. Then the blade is a hilt for 12 seconds and every other blow deals half.
 * Against a healthier enemy it's a heavy blow at the attack's own multiplier.
 */
export const HILDEGICEL = { blow: 1.4, meltBelow: 0.3, meltMultiplier: 4, hiltSeconds: 12, hiltMultiplier: 0.5 } as const;

/** Herenet (the Hrofsele Mail): a blow that would leave you under a quarter of your health is turned aside; then it rests. */
export const HERENET = { below: 0.25, restSeconds: 90 } as const;

/**
 * Débâcle (the Moulin Staff): a lane of breaking ice 9 m ahead, at 1.3 times the weapon's damage. A chilled enemy in it
 * shatters: 2.5 times the weapon's damage, staggered, and the chill spent (CHILL in enemy.ts). With Embâcle worn too, it
 * chills what it doesn't shatter, so the next one does.
 */
export const DEBACLE = { blow: 1.3, shatterMultiplier: 2.5, pairChillSeconds: 5 } as const;

/**
 * Embâcle (the Moulin Sabatons): when your dodge carries you through an enemy's blow, that enemy is chilled for 5 s
 * (CHILL). Then it rests 8 s.
 */
export const EMBACLE = { chillSeconds: 5, restSeconds: 8 } as const;

/** Is this attack an ability a weapon carries, pressed with G (the Storm Arc, Hildegicel)? */
export const isKeyAwakening = (id: string): boolean => KEY_AWAKENINGS.includes(id);

type Worn = Pick<ItemInstance, 'result'> | null | undefined;

/** The ability a weapon carries into a fight, if it has woken one: what G does with it in hand. */
export function keyAwakeningOf(weapon: Worn): string | null {
  return weapon?.result.imbuements.find((id) => isKeyAwakening(id)) ?? null;
}

/** The worn abilities awake on what a character has on (armour, a shield, the weapon in hand), each once. */
export function wornAwakenings(items: readonly Worn[]): string[] {
  const out = new Set<string>();
  for (const it of items) for (const id of it?.result.imbuements ?? []) if (WORN_AWAKENINGS.includes(id)) out.add(id);
  return [...out];
}

/** Are both of a way's abilities awake on what's worn and in hand (Hildegicel with Herenet)? */
export function pairJoined(id: string, awake: readonly string[]): boolean {
  const pair = AWAKENINGS[id]?.pair;
  return !!pair && awake.includes(id) && awake.includes(pair);
}

/** An enemy as these rules look at it. */
export interface AwakeningTarget {
  health: number;
  def: { maxHealth: number };
  /** Chilled now (EnemyBrain's): Débâcle shatters it. Missing: not chilled. */
  chilled?: boolean;
}

/** Does Hildegicel melt into this enemy (below 30% of its health)? */
export function meltsInto(attackId: string, target: AwakeningTarget): boolean {
  return attackId === 'hildegicel' && target.def.maxHealth > 0 && target.health / target.def.maxHealth < HILDEGICEL.meltBelow;
}

/** Does Débâcle shatter this enemy (a chilled one)? */
export function shatters(attackId: string, target: AwakeningTarget): boolean {
  return attackId === 'debacle' && !!target.chilled;
}

/**
 * How much harder an awakened ability hits this enemy for its state, on top of the attack's own multiplier: Hildegicel's
 * melt takes the blow from its 1.4 to 4 times the weapon's damage, and Débâcle shattering a chilled enemy from its 1.3
 * to 2.5. 1 for anything else.
 */
export function awakeningMultiplier(attackId: string, target: AwakeningTarget): number {
  if (meltsInto(attackId, target)) return HILDEGICEL.meltMultiplier / HILDEGICEL.blow;
  if (shatters(attackId, target)) return DEBACLE.shatterMultiplier / DEBACLE.blow;
  return 1;
}

/** The share of an enemy's defense an awakened ability ignores (Hildegicel's melt: all of it). */
export function awakeningIgnoresDefense(attackId: string, target: AwakeningTarget): number {
  return meltsInto(attackId, target) ? 1 : 0;
}

/** While the blade is a hilt, every blow but Hildegicel's own deals half. */
export function hiltMultiplier(attackId: string, hilted: boolean): number {
  return hilted && attackId !== 'hildegicel' ? HILDEGICEL.hiltMultiplier : 1;
}

/** Would Herenet turn this blow aside: one that would leave the wearer under a quarter of their health? */
export function herenetTurns(health: number, maxHealth: number, damage: number): boolean {
  return damage > 0 && maxHealth > 0 && health - damage < HERENET.below * maxHealth;
}
