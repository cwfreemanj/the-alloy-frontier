/** A wind blow's knock-back (elements.ts): the enemy travels away from the striker, and a wall stops it. */
import { describe, expect, it } from 'vitest';
import { ELEMENT } from '@alloy/game-rules';
import { ColliderWorld, EnemySim, type EnemySpawn } from '../src';

const spawn: EnemySpawn = { id: 'push-test', type: 'scavenger', pos: { x: 0, z: 0 }, yaw: 0 };
const away = { pos: { x: 200, z: 200 }, alive: false };

function pushed(world: ColliderWorld): EnemySim {
  const e = new EnemySim(spawn, world);
  e.brain.health -= 5; // it was hit: a hurt enemy isn't left dormant
  e.brain.applyElement('wind', 5, { x: 0, z: -5 }, e.pos2);
  for (let i = 0; i < 20; i++) e.step(0.05, away);
  return e;
}

describe('a knock-back', () => {
  it('carries it its distance away from the striker on open ground', () => {
    const e = pushed(new ColliderWorld());
    expect(e.z).toBeCloseTo(ELEMENT.wind.distance, 1);
    expect(Math.abs(e.x)).toBeLessThan(0.01);
    expect(e.brain.push).toBeNull();
  });

  it('stops at a wall', () => {
    const w = new ColliderWorld();
    w.add({ type: 'box', minX: -5, maxX: 5, minZ: 1.4, maxZ: 1.6, top: 3 });
    const e = pushed(w);
    expect(e.z).toBeLessThan(1.4);
    expect(e.z).toBeGreaterThan(0.3);
    expect(e.brain.push).toBeNull();
  });
});
