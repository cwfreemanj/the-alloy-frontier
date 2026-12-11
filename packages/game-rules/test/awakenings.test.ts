/**
 * Awakened abilities in a fight (docs/awakenings.md): Hildegicel's melt and hilt, Herenet's turned blow, and which
 * abilities a character carries and wears.
 */
import { describe, expect, it } from 'vitest';
import type { ItemInstance } from '@alloy/item-gen';
import {
  ATTACKS,
  CHILL,
  DEBACLE,
  EMBACLE,
  ENEMIES,
  EnemyBrain,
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
  shatters,
  targetMultiplier,
  wornAwakenings,
  type EnemyPerception,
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

describe('the chill (the Moulin’s pair)', () => {
  const near: EnemyPerception = { distToPlayer: 2, angleToPlayer: 0, playerAlive: true, distFromHome: 3, atWaypoint: false, hasPatrol: false };
  const far: EnemyPerception = { ...near, distToPlayer: 10 };
  const fixed = () => 0.1;
  const run = (b: EnemyBrain, p: EnemyPerception, seconds: number) => {
    for (let t = 0; t < seconds - 1e-9; t += 1 / 60) b.update(1 / 60, p);
  };
  const telegraphing = (chill: number) => {
    const b = new EnemyBrain(ENEMIES.scavenger, fixed);
    b.state = 'chase';
    b.update(1 / 60, near);
    expect(b.state).toBe('telegraph');
    b.chill(chill);
    return b;
  };

  it('slows a wind-up by 40%: still telegraphing where an unchilled one has struck', () => {
    const b = telegraphing(5);
    const windup = b.windupFor(b.attack!);
    run(b, near, windup + 0.05);
    expect(b.state).toBe('telegraph');
    run(b, near, windup * (CHILL.timeMult - 1) + 0.05);
    expect(b.state).toBe('attack');
    const plain = telegraphing(0);
    run(plain, near, windup + 0.05);
    expect(plain.state).toBe('attack');
  });

  it('slows its feet by 30%, and wears off', () => {
    const b = new EnemyBrain(ENEMIES.scavenger, fixed);
    b.state = 'chase';
    b.cooldown = 10;
    const free = b.update(1 / 60, far).speed;
    b.chill(EMBACLE.chillSeconds);
    expect(b.update(1 / 60, far).speed).toBeCloseTo(free * CHILL.moveMult);
    run(b, far, EMBACLE.chillSeconds);
    expect(b.chilled).toBe(false);
    expect(b.update(1 / 60, far).speed).toBeCloseTo(free);
  });

  it('refreshes rather than stacks, and an elite or boss shakes it off in half the time', () => {
    const b = new EnemyBrain(ENEMIES.scavenger, fixed);
    b.chill(5);
    b.chill(5);
    expect(b.chilledFor).toBe(5);
    b.chill(2);
    expect(b.chilledFor).toBe(5);
    const boss = new EnemyBrain(ENEMIES.warden, fixed);
    expect(boss.chill(5)).toBe(5 * CHILL.eliteShare);
    const dead = new EnemyBrain(ENEMIES.scavenger, fixed);
    dead.receiveHit({ damage: 9999, stagger: 0, guardBreak: false });
    expect(dead.chill(5)).toBe(0);
  });
});

describe('Débâcle', () => {
  it('is a lane of breaking ice 9 m ahead, at 1.3 times the weapon’s damage, every 12 s', () => {
    expect(ATTACKS.debacle).toMatchObject({ damageMult: DEBACLE.blow, range: 9, cooldown: 12, heavy: true });
    expect(isKeyAwakening('debacle')).toBe(true);
    expect(STAMINA_CONFIG.costs.debacle).toBe(5);
  });

  it('shatters a chilled enemy: 2.5 times the weapon’s damage, staggered, and the chill spent', () => {
    const b = new EnemyBrain(ENEMIES.scavenger, () => 0.1);
    b.state = 'chase';
    expect(shatters('debacle', b)).toBe(false);
    expect(targetMultiplier('debacle', b)).toBe(1);
    b.chill(5);
    expect(shatters('debacle', b)).toBe(true);
    expect(shatters('heavy', b)).toBe(false);
    expect(ATTACKS.debacle.damageMult * targetMultiplier('debacle', b)).toBeCloseTo(DEBACLE.shatterMultiplier);
    const res = b.receiveHit({ damage: 5, stagger: 0, guardBreak: false, shatter: true });
    expect(res.staggered).toBe(true);
    expect(b.chilled).toBe(false);
    // Without a chill, the same hit is a plain one.
    const c = new EnemyBrain(ENEMIES.scavenger, () => 0.1);
    c.state = 'chase';
    expect(c.receiveHit({ damage: 5, stagger: 0, guardBreak: false, shatter: true }).staggered).toBe(false);
  });

  it('joins Embâcle: the Moulin’s pair', () => {
    expect(pairJoined('debacle', ['debacle', 'embacle'])).toBe(true);
    expect(pairJoined('embacle', ['embacle'])).toBe(false);
    expect(wornAwakenings([item('debacle'), item('embacle')])).toEqual(['embacle']);
    expect(keyAwakeningOf(item('debacle'))).toBe('debacle');
  });
});
