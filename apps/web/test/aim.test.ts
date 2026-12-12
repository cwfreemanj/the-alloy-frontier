/** Which way a blow goes (game/aim.ts): toward what you're doing, then what you look at, then what you face. */
import { describe, expect, it } from 'vitest';
import { yawTo } from '@alloy/game-rules';
import { blowYaw } from '../src/game/aim';

const me = { x: 0, z: 0 };
const at = (x: number, z: number) => ({ pos: { x, z }, radius: 0.5 });
const NORTH = 0;
const EAST = -Math.PI / 2;
const SOUTH = Math.PI;

describe('which way a blow goes', () => {
  it('standing still after a roll, at the enemy looked at and not off to the side the body faces', () => {
    expect(blowYaw(me, null, NORTH, EAST, [at(0, 4)], 8)).toBeCloseTo(NORTH);
    // Looking past one at the side: the one in view is the one meant.
    expect(blowYaw(me, null, NORTH, EAST, [at(0.5, 3), at(-2, 0)], 8)).toBeCloseTo(yawTo(me, { x: 0.5, z: 3 }));
  });

  it('at the one beside the body when nobody is where they look', () => {
    expect(blowYaw(me, null, SOUTH, NORTH, [at(0, 1.5)], 3)).toBeCloseTo(NORTH);
  });

  it('moving, at whoever is the way they move', () => {
    expect(blowYaw(me, EAST, NORTH, NORTH, [at(0, 3), at(-2.5, 0)], 5)).toBeCloseTo(EAST);
  });

  it('where they look when there is nobody in reach, and where they move when they move', () => {
    expect(blowYaw(me, null, NORTH, EAST, [at(0, 20)], 8)).toBe(NORTH);
    expect(blowYaw(me, EAST, NORTH, NORTH, [], 8)).toBe(EAST);
  });

  it('never turns right round for one behind them', () => {
    expect(blowYaw(me, null, NORTH, NORTH, [at(0, -2)], 8)).toBe(NORTH);
  });
});
