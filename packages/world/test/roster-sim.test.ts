import { describe, expect, it } from 'vitest';
import { dist2 } from '@alloy/game-rules';
import { ColliderWorld, EnemySim } from '../src';

/** The second roster's movement and death burst in the shared sim (the server and offline play both run it). */
const open = new ColliderWorld();
/** It backs off inside its keep-away distance (6 m) and holds 1.5 m beyond it. */
const ENEMY_KEEP = 6 + 1.5;
const steps = (e: EnemySim, target: { pos: { x: number; z: number }; alive: boolean }, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 30) e.step(1 / 30, target);
};

describe('the second roster in the enemy sim (docs/enemies.md)', () => {
  it('a Tuyère backs away from someone too close, still facing them', () => {
    const e = new EnemySim({ id: 't', type: 'tuyere', pos: { x: 0, z: 0 }, yaw: 0 }, open);
    const target = { pos: { x: 0, z: 2.8 }, alive: true };
    for (let i = 0; i < 60 && e.brain.state !== 'chase'; i++) e.step(1 / 30, target);
    expect(e.brain.state).toBe('chase');
    // Waiting between attacks: it gives ground.
    e.brain.cooldown = 99;
    const before = dist2(e.pos2, target.pos);
    steps(e, target, 1.5);
    expect(dist2(e.pos2, target.pos)).toBeGreaterThan(before + 1.5);
    expect(dist2(e.pos2, target.pos)).toBeLessThan(ENEMY_KEEP + 0.5);
    // Facing them all the while (toward +z, where the target is).
    expect(Math.abs(e.yaw)).toBeLessThan(0.2);
  });

  it("a Puckfist's burst is centred where it fell, and it doesn't move once dead", () => {
    const e = new EnemySim({ id: 'p', type: 'puckfist', pos: { x: 5, z: 5 }, yaw: 0 }, open);
    const target = { pos: { x: 5, z: 7 }, alive: true };
    steps(e, target, 0.6);
    const fell = { ...e.pos2 };
    e.brain.receiveHit({ damage: 9999, stagger: 0, guardBreak: false });
    steps(e, target, 0.5);
    expect(e.brain.hitWindowOpen()).toBe(false);
    steps(e, target, 0.7);
    expect(e.brain.hitWindowOpen()).toBe(true);
    // No committed centre: the server and the browser both fall back to the body (circle offset 0).
    expect(e.attackCenter).toBeNull();
    expect(e.def.deathBurst!.circleOffset).toBe(0);
    expect(dist2(e.pos2, fell)).toBeLessThan(0.01);
    steps(e, target, 0.5);
    expect(e.brain.hitWindowOpen()).toBe(false);
  });
});
