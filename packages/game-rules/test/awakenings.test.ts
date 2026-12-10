/**
 * Awakened abilities in a fight (docs/awakenings.md): Hildegicel's melt and hilt, Herenet's turned blow, and which
 * abilities a character carries and wears.
 */
import { describe, expect, it } from 'vitest';
import type { ItemInstance } from '@alloy/item-gen';
import {
  ATTACKS,
  HERENET,
  HILDEGICEL,
  PlayerCombat,
  STAMINA_CONFIG,
  awakeningIgnoresDefense,
  herenetTurns,
  hiltMultiplier,
  isKeyAwakening,
  keyAwakeningOf,
  meltsInto,
  pairJoined,
  targetMultiplier,
  wornAwakenings,
} from '../src';

const item = (...imbuements: string[]) => ({ result: { imbuements } }) as unknown as ItemInstance;
const enemy = (health: number, max = 100, state = 'idle') => ({ health, def: { maxHealth: max }, state });
const weapon = { damage: 20, attackSpeed: 1, stagger: 10, staminaCostMultiplier: 1, critChance: 0 };

describe('Hildegicel', () => {
  it('is a heavy overhead blow with a long wait', () => {
    expect(ATTACKS.hildegicel).toMatchObject({ damageMult: 1.4, heavy: true, cooldown: 40 });
    expect(STAMINA_CONFIG.costs.hildegicel).toBe(6);
    expect(isKeyAwakening('hildegicel')).toBe(true);
    expect(isKeyAwakening('storm_arc')).toBe(true);
    expect(isKeyAwakening('heavy')).toBe(false);
  });

  it('melts into an enemy below 30% health: four times the weapon’s damage, through all its armour', () => {
    expect(meltsInto('hildegicel', enemy(29))).toBe(true);
    expect(meltsInto('hildegicel', enemy(30))).toBe(false);
    expect(meltsInto('heavy', enemy(5))).toBe(false);
    expect(ATTACKS.hildegicel.damageMult * targetMultiplier('hildegicel', enemy(10))).toBeCloseTo(HILDEGICEL.meltMultiplier);
    expect(targetMultiplier('hildegicel', enemy(80))).toBe(1);
    expect(awakeningIgnoresDefense('hildegicel', enemy(10))).toBe(1);
    expect(awakeningIgnoresDefense('hildegicel', enemy(80))).toBe(0);
  });

  it('leaves a hilt that halves every other blow', () => {
    expect(hiltMultiplier('light1', true)).toBe(HILDEGICEL.hiltMultiplier);
    expect(hiltMultiplier('light1', false)).toBe(1);
    expect(hiltMultiplier('hildegicel', true)).toBe(1);
  });

  it('can be used only when the fight’s context grants it, and then waits its cooldown', () => {
    const c = new PlayerCombat();
    expect(c.request('hildegicel', { weapon, abilities: [] })).toBe('unavailable');
    expect(c.request('hildegicel', { weapon, abilities: ['hildegicel'] })).toBe('started');
    expect(c.cooldowns.hildegicel).toBe(40);
  });
});

describe('Herenet', () => {
  it('turns aside a blow that would leave the wearer under a quarter of their health', () => {
    expect(herenetTurns(100, 200, 60)).toBe(true);
    expect(herenetTurns(100, 200, 50)).toBe(false);
    expect(herenetTurns(30, 200, 1)).toBe(true);
    expect(herenetTurns(100, 200, 0)).toBe(false);
    expect(HERENET.restSeconds).toBe(90);
  });

  it('is asked after dodge and guard, and a turned blow does nothing at all', () => {
    const c = new PlayerCombat(200);
    c.health = 60;
    const ward = (dmg: number, hp: number, max: number) => herenetTurns(hp, max, dmg);
    const turned = c.receiveHit({ rawDamage: 30, facingDot: 0, heavy: true, ward });
    expect(turned).toMatchObject({ turned: true, damage: 0, staggered: false, killed: false });
    expect(c.health).toBe(60);
    expect(c.phase).toBe('idle');
    // A blow that leaves a quarter or more lands as ever.
    c.health = 200;
    expect(c.receiveHit({ rawDamage: 30, facingDot: 0, heavy: false, ward })).toMatchObject({ damage: 30 });
    expect(c.health).toBe(170);
    // Without the ward, the same heavy blow lands and staggers.
    c.health = 60;
    expect(c.receiveHit({ rawDamage: 30, facingDot: 0, heavy: true })).toMatchObject({ damage: 30, staggered: true });
  });
});

describe('what a character carries and wears', () => {
  it('reads the weapon’s pressed ability and the worn ones from what is on', () => {
    expect(keyAwakeningOf(item('hildegicel'))).toBe('hildegicel');
    expect(keyAwakeningOf(item('storm_arc'))).toBe('storm_arc');
    expect(keyAwakeningOf(item())).toBeNull();
    expect(keyAwakeningOf(null)).toBeNull();
    expect(wornAwakenings([item('hildegicel'), item('herenet'), null, item('herenet')])).toEqual(['herenet']);
  });

  it('joins a pair only when both of a way’s abilities are awake', () => {
    expect(pairJoined('herenet', ['herenet', 'hildegicel'])).toBe(true);
    expect(pairJoined('herenet', ['herenet'])).toBe(false);
    expect(pairJoined('storm_arc', ['storm_arc'])).toBe(false);
  });
});
