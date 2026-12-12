/**
 * An enemy that gives up the chase heads home in a straight line, can't be hurt on the way, and heals. Held by a wall,
 * it's put at home rather than left standing there, unhurt, for good (a raider outside Emberhold's gate was).
 */
import { describe, expect, it } from 'vitest';
import { ColliderWorld, EnemySim, HOME_STUCK_SECONDS, type EnemySpawn } from '../src';

const spawn: EnemySpawn = { id: 'home-test', type: 'raider', pos: { x: 0, z: 0 }, yaw: 0 };
/** Whoever it was chasing has fallen. */
const fallen = { pos: { x: 0, z: 24 }, alive: false };

/** Chasing at (0, 18) when its target falls; its path over the seconds after. */
function turnedBack(world: ColliderWorld, seconds: number) {
  const e = new EnemySim(spawn, world);
  e.x = 0;
  e.z = 18;
  e.brain.health -= 30;
  e.brain.state = 'chase';
  let jump = 0;
  for (let t = 0; t < seconds; t += 0.05) {
    const was = e.pos2;
    e.step(0.05, fallen);
    jump = Math.max(jump, Math.hypot(e.x - was.x, e.z - was.z));
  }
  return { e, jump };
}
const atHome = (e: EnemySim) => Math.hypot(e.x - spawn.pos.x, e.z - spawn.pos.z) < 2;

describe('an enemy that turns back', () => {
  it('walks home over open ground', () => {
    const { e, jump } = turnedBack(new ColliderWorld(), 12);
    expect(atHome(e)).toBe(true);
    expect(jump).toBeLessThan(0.5); // every step of the way
    expect(e.brain.state).toBe('idle');
  });

  it('is put at home when a wall holds it, whole and able to be hurt again', () => {
    const w = new ColliderWorld();
    w.add({ type: 'box', minX: -12, maxX: 12, minZ: 7.9, maxZ: 8.1, top: 3 });
    const held = turnedBack(w, 3).e;
    expect(held.z).toBeGreaterThan(8);
    expect(held.brain.receiveHit({ damage: 10, stagger: 0, guardBreak: false }).ignored).toBe(true);

    const { e } = turnedBack(w, 3 + HOME_STUCK_SECONDS + 1);
    expect(atHome(e)).toBe(true);
    expect(e.brain.state).not.toBe('return');
    expect(e.brain.health).toBe(e.def.maxHealth);
    expect(e.brain.receiveHit({ damage: 10, stagger: 0, guardBreak: false }).ignored).toBe(false);
  });
});
