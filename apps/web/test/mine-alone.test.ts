/**
 * Down under the world when the shared one goes (docs/mine.md): Wheal Orla goes on without a connection, on every level.
 * A hidden way doesn't: its copy is the server's.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MINE_LEVELS, POCKET_PLACES, surfaceExit } from '@alloy/world';
import { MineClient } from '../src/game/Mine';

describe('the mine without a connection', () => {
  const mine = new MineClient(new THREE.Scene(), 'low');

  it('goes on at every level of Wheal Orla, and at none of the hidden ways', () => {
    for (const pl of MINE_LEVELS) {
      mine.moved(pl.id);
      expect(mine.inCopy, pl.id).toBe(false);
    }
    for (const pl of POCKET_PLACES) {
      mine.moved(pl.id);
      expect(mine.inCopy, pl.id).toBe(true);
      expect(mine.way, pl.id).toEqual(surfaceExit(pl));
    }
  });

  it('has nobody to bring up from the world above', () => {
    mine.moved(null);
    expect(mine.inCopy).toBe(false);
    expect(mine.way).toBeNull();
  });
});
