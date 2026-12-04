/** A shot's line to its target: walls stop it; going over, under or past them doesn't. */
import { describe, expect, it } from 'vitest';
import { ColliderWorld } from '../src';

const at = (x: number, y: number, z: number) => ({ x, y, z });

describe('clearLine', () => {
  it('is stopped by a thin wall, and passes over, beside and short of it', () => {
    const w = new ColliderWorld();
    w.add({ type: 'box', minX: 4.95, maxX: 5.05, minZ: -2, maxZ: 2, top: 3 });
    expect(w.clearLine(at(0, 1.4, 0), at(20, 1.1, 0))).toBe(false);
    expect(w.clearLine(at(20, 1.1, 0), at(0, 1.4, 0))).toBe(false);
    expect(w.clearLine(at(0, 4, 0), at(20, 4, 0))).toBe(true);
    expect(w.clearLine(at(0, 1.4, 3), at(20, 1.1, 3))).toBe(true);
    expect(w.clearLine(at(0, 1.4, 0), at(4, 1.1, 0))).toBe(true);
    expect(w.clearLine(at(5.5, 1.4, -5), at(5.5, 1.4, 5))).toBe(true);
  });

  it('is stopped by a turned wall, and passes under something overhead', () => {
    const w = new ColliderWorld();
    const yaw = Math.PI / 4;
    w.add({ type: 'obb', x: 5, z: 0, hw: 3, hd: 0.1, cos: Math.cos(yaw), sin: Math.sin(yaw), top: 3 });
    w.add({ type: 'box', minX: 4, maxX: 6, minZ: 10, maxZ: 14, bottom: 2.5, top: 3 });
    expect(w.clearLine(at(0, 1.4, 0), at(12, 1.1, 0))).toBe(false);
    expect(w.clearLine(at(0, 1.4, 5), at(12, 1.1, 5))).toBe(true);
    expect(w.clearLine(at(0, 1.4, 12), at(12, 1.1, 12))).toBe(true);
  });

  it('is stopped by a boulder, not by a trunk', () => {
    const w = new ColliderWorld();
    w.add({ type: 'circle', x: 5, z: 0, r: 1.5, top: 3 });
    w.add({ type: 'circle', x: 5, z: 10, r: 0.35, top: 8 });
    expect(w.clearLine(at(0, 1.4, 0), at(12, 1.1, 0))).toBe(false);
    expect(w.clearLine(at(0, 1.4, 2), at(12, 1.1, 2))).toBe(true);
    expect(w.clearLine(at(0, 1.4, 10), at(12, 1.1, 10))).toBe(true);
  });
});
