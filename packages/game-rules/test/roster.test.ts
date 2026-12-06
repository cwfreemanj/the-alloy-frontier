import { describe, expect, it } from 'vitest';
import { ENEMIES, EnemyBrain, scaledArchetype, type EnemyPerception } from '../src';

/** The second roster's behaviours (docs/enemies.md): keeping away, an ambush, and a burst on death. */
const at = (distToPlayer: number): EnemyPerception => ({ distToPlayer, angleToPlayer: 0, playerAlive: true, distFromHome: 2, atWaypoint: false, hasPatrol: false });
const run = (b: EnemyBrain, p: EnemyPerception, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) b.update(1 / 60, p);
};
const fixed = () => 0.5;

describe('the Tuyère keeps its distance', () => {
  it('backs away from someone too close while it waits, facing them, and holds further out', () => {
    const b = new EnemyBrain(ENEMIES.tuyere, fixed);
    b.state = 'chase';
    b.cooldown = 1;
    const back = b.update(1 / 60, at(4));
    expect(back.move).toBe('away');
    expect(back.facePlayer).toBe(true);
    expect(back.speed).toBeGreaterThan(0);
    // Beyond its keep-away distance but within its hold, it stands and faces.
    expect(b.update(1 / 60, at(6.8)).move).toBe('none');
    // Further out, it closes in, to its hold distance only.
    expect(b.update(1 / 60, at(12)).move).toBe('toPlayer');
  });

  it('blasts from range, and answers with its gust when cornered', () => {
    const b = new EnemyBrain(ENEMIES.tuyere, fixed);
    b.state = 'chase';
    b.update(1 / 60, at(7.5));
    expect(b.state).toBe('telegraph');
    expect(b.attack?.id).toBe('blast');
    const c = new EnemyBrain(ENEMIES.tuyere, fixed);
    c.state = 'chase';
    c.update(1 / 60, at(1.8));
    expect(c.attack?.id).toBe('gust');
  });
});

describe('the Penitent springs an ambush', () => {
  it('stands still until someone is within reach, then opens with Shatter at once, without an alert', () => {
    const b = new EnemyBrain(ENEMIES.penitent, fixed);
    run(b, at(30), 3);
    expect(b.state).toBe('idle');
    b.update(1 / 60, at(4.5));
    expect(b.state).toBe('telegraph');
    expect(b.attack?.id).toBe('shatter');
    expect(b.attack?.heavy).toBe(true);
  });

  it('opens only once a fight, never picks Shatter in the fight itself, and can ambush again after going home', () => {
    const b = new EnemyBrain(ENEMIES.penitent, fixed);
    b.update(1 / 60, at(4));
    run(b, at(4), 3);
    const used = new Set<string>();
    for (let i = 0; i < 600; i++) {
      b.update(1 / 60, at(2));
      if (b.state === 'telegraph' && b.attack) used.add(b.attack.id);
    }
    expect(used.has('shatter')).toBe(false);
    expect(used.size).toBeGreaterThan(0);
    // Home again, it can spring once more.
    b.state = 'return';
    b.update(1 / 60, { ...at(40), distFromHome: 0.5 });
    expect(b.state).toBe('idle');
    b.update(1 / 60, at(4));
    expect(b.attack?.id).toBe('shatter');
  });
});

describe('the Puckfist bursts as it dies', () => {
  it('marks the ground around its body, then hits once in the burst window, then is done', () => {
    const b = new EnemyBrain(ENEMIES.puckfist, fixed);
    b.state = 'chase';
    const res = b.receiveHit({ damage: 999, stagger: 0, guardBreak: false });
    expect(res.killed).toBe(true);
    expect(b.alive).toBe(false);
    expect(b.bursting()).toBe(true);
    expect(b.attack?.id).toBe('burst');
    // Its windup: marked, no hit yet.
    expect(b.hitWindowOpen()).toBe(false);
    run(b, at(1), 0.5);
    expect(b.telegraphProgress()).toBeGreaterThan(0.3);
    expect(b.telegraphProgress()).toBeLessThan(1);
    expect(b.tryHitPlayer()).toBe(false);
    run(b, at(1), 0.65);
    expect(b.hitWindowOpen()).toBe(true);
    expect(b.tryHitPlayer()).toBe(true);
    expect(b.tryHitPlayer()).toBe(false);
    run(b, at(1), 0.4);
    expect(b.bursting()).toBe(false);
    expect(b.hitWindowOpen()).toBe(false);
    expect(b.attack).toBeNull();
  });

  it('names its burst for the server state, and scales it with level like any attack', () => {
    const b = new EnemyBrain(ENEMIES.puckfist, fixed);
    expect(b.attackById('burst')).toBe(ENEMIES.puckfist.deathBurst);
    expect(b.attackById('puff')?.name).toBe('Spore Puff');
    expect(b.attackById('nothing')).toBeNull();
    const high = scaledArchetype(ENEMIES.puckfist, 20);
    expect(high.deathBurst!.damage).toBeGreaterThan(ENEMIES.puckfist.deathBurst!.damage);
    // A respawn clears it.
    b.receiveHit({ damage: 999, stagger: 0, guardBreak: false });
    b.reset();
    expect(b.attack).toBeNull();
    expect(b.alive).toBe(true);
  });

  it('an enemy without a burst just dies', () => {
    const b = new EnemyBrain(ENEMIES.frazil, fixed);
    b.state = 'chase';
    b.receiveHit({ damage: 999, stagger: 0, guardBreak: false });
    expect(b.attack).toBeNull();
    expect(b.bursting()).toBe(false);
  });
});

describe('the Clinker and the Woodwose use what the brain already had', () => {
  it('the Clinker guards often and takes a tenth while guarding; a guard-breaker breaks it', () => {
    const def = ENEMIES.clinker;
    expect(def.guard!.chance).toBeGreaterThanOrEqual(0.5);
    const b = new EnemyBrain(def, fixed);
    b.state = 'guard';
    expect(b.receiveHit({ damage: 100, stagger: 0, guardBreak: false }).damage).toBeCloseTo(10);
    b.state = 'guard';
    const broken = b.receiveHit({ damage: 10, stagger: 0, guardBreak: true });
    expect(broken.guardBroken).toBe(true);
    expect(b.state).toBe('stagger');
  });

  it('the Woodwose is roused below 40% of its health', () => {
    const b = new EnemyBrain(ENEMIES.woodwose, fixed);
    b.state = 'chase';
    b.receiveHit({ damage: ENEMIES.woodwose.maxHealth * 0.5, stagger: 0, guardBreak: false });
    expect(b.phase2).toBe(false);
    b.receiveHit({ damage: ENEMIES.woodwose.maxHealth * 0.15, stagger: 0, guardBreak: false });
    expect(b.phase2).toBe(true);
    const rush = ENEMIES.woodwose.attacks.find((a) => a.id === 'lunge')!;
    expect(b.windupFor(rush)).toBeLessThan(rush.windup);
  });
});
