/** Elements on enemies (elements.ts, Neal's combat pass of 10 Dec 2026): fire burns, ice chills, thunder stuns, wind pushes. */
import { describe, expect, it } from 'vitest';
import { CHILL, ELEMENT, ENEMIES, EnemyBrain, statusFlags, type EnemyPerception } from '../src';

const sees = (d: number): EnemyPerception => ({ distToPlayer: d, angleToPlayer: 0, playerAlive: true, distFromHome: 0, atWaypoint: false, hasPatrol: false });
const nobody: EnemyPerception = { ...sees(99), playerAlive: false };
const brain = (type = 'scavenger') => new EnemyBrain(ENEMIES[type], () => 0.5);
const run = (b: EnemyBrain, seconds: number, p = nobody, step = 0.05): void => {
  for (let t = 0; t < seconds - 1e-9; t += step) b.update(step, p);
};

describe('elements on enemies', () => {
  it('fire burns for 40% of the blow over 3 s, then ends', () => {
    const b = brain();
    const before = b.health;
    b.applyElement('fire', 50, null, null);
    expect(statusFlags(b)).toBe('b');
    run(b, ELEMENT.fire.seconds + 0.5);
    expect(before - b.health).toBeCloseTo(50 * ELEMENT.fire.share, 1);
    expect(b.burn).toBe(0);
    expect(statusFlags(b)).toBe('');
  });

  it('a fresh burn restarts the clock and keeps the hotter of the two', () => {
    const b = brain();
    b.applyElement('fire', 60, null, null);
    run(b, 1);
    b.applyElement('fire', 6, null, null);
    expect(b.burn).toBe(ELEMENT.fire.seconds);
    expect(b.burnDps).toBeCloseTo((60 * ELEMENT.fire.share) / ELEMENT.fire.seconds, 5);
  });

  it('a burn can kill, and says so for the step it happened in; the training post never dies of it', () => {
    const b = brain();
    b.health = 3;
    b.applyElement('fire', 100, null, null);
    let died = -1;
    for (let i = 0; i < 40 && died < 0; i++) {
      b.update(0.05, nobody);
      if (b.burnedOut) died = i;
    }
    expect(died).toBeGreaterThanOrEqual(0);
    expect(b.alive).toBe(false);
    expect(b.burn).toBe(0);
    b.update(0.05, nobody);
    expect(b.burnedOut).toBe(false); // only on the step it died

    const post = brain('dummy');
    post.health = 1;
    post.applyElement('fire', 1000, null, null);
    run(post, ELEMENT.fire.seconds);
    expect(post.alive).toBe(true);
    expect(post.health).toBeGreaterThan(0);
  });

  it('ice is the Moulin’s chill: slower to strike and to walk for 3 s, half as long on an elite, never on the training post', () => {
    const fast = brain();
    const slow = brain();
    slow.applyElement('ice', 10, null, null);
    expect(slow.chilled).toBe(true);
    expect(slow.chilledFor).toBe(ELEMENT.ice.seconds);
    const p = sees(8); // seen, but out of its reach: it chases
    run(fast, 0.6, p);
    run(slow, 0.6, p);
    expect(slow.state).toBe('chase');
    const a = fast.update(0.05, p);
    const b = slow.update(0.05, p);
    expect(b.speed).toBeCloseTo(a.speed * CHILL.moveMult, 5);
    run(slow, ELEMENT.ice.seconds, p);
    expect(slow.chilled).toBe(false);
    const elite = brain('warden');
    elite.applyElement('ice', 10, null, null);
    expect(elite.chilledFor).toBeCloseTo(ELEMENT.ice.seconds * CHILL.eliteShare, 5);
    const post = brain('dummy');
    post.applyElement('ice', 10, null, null);
    expect(post.chilled).toBe(false);
  });

  it('thunder stuns for half a second, then not again for a while; the training post only shows it', () => {
    const b = brain();
    run(b, 1, sees(8));
    b.applyElement('thunder', 10, null, null);
    expect(b.state).toBe('stagger');
    expect(statusFlags(b)).toContain('s');
    run(b, ELEMENT.thunder.stun + 0.1, sees(8));
    expect(b.state).not.toBe('stagger');
    b.applyElement('thunder', 10, null, null);
    expect(b.state).not.toBe('stagger'); // still immune

    const post = brain('dummy');
    post.applyElement('thunder', 10, null, null);
    expect(post.state).not.toBe('stagger');
    expect(post.shock).toBeGreaterThan(0);
  });

  it('wind pushes it away from whoever struck, an elite half as far, never the training post', () => {
    const b = brain();
    b.applyElement('wind', 10, { x: 0, z: 0 }, { x: 3, z: 4 });
    expect(b.push).toEqual({ x: 0.6, z: 0.8, left: ELEMENT.wind.distance });
    const elite = brain('warden');
    expect(elite.def.kind).toBe('elite');
    elite.applyElement('wind', 10, { x: 0, z: 0 }, { x: 0, z: 2 });
    expect(elite.push?.left).toBeCloseTo(ELEMENT.wind.distance * ELEMENT.wind.eliteShare, 5);
    const post = brain('dummy');
    post.applyElement('wind', 10, { x: 0, z: 0 }, { x: 0, z: 2 });
    expect(post.push).toBeNull();
  });

  it('death and a reset clear whatever was on it', () => {
    const b = brain();
    b.applyElement('fire', 50, null, null);
    b.applyElement('ice', 50, null, null);
    expect(statusFlags(b)).toBe('b'); // the chill goes as cd, not a flag
    expect(b.chilled).toBe(true);
    b.reset();
    expect(statusFlags(b)).toBe('');
    expect(b.chilled).toBe(false);
    b.applyElement('fire', 50, null, null);
    b.applyElement('ice', 50, null, null);
    b.receiveHit({ damage: 1e9, stagger: 0, guardBreak: false });
    expect(statusFlags(b)).toBe('');
    expect(b.chilled).toBe(false);
  });
});
