/**
 * The ground's polish (11 Dec 2026): surfaces read from the painted colour (TerrainLook.surfaceOf), and the short
 * blades, pebbles and twigs near the camera (GroundCover) on the right ground, the same every time.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { distToPath, terrainHeight } from '@alloy/world';
import { surfaceOf } from '../src/world/TerrainLook';
import { COVER, fillCell } from '../src/world/GroundCover';

const lin = (hex: string) => new THREE.Color(hex);

describe('ground surfaces', () => {
  it('reads grass, dirt, snow and rock-grey from the painted colour', () => {
    expect(surfaceOf(lin('#4e6133'))[0]).toBeGreaterThan(0.8); // grass
    expect(surfaceOf(lin('#2e3f22'))[0]).toBeGreaterThan(0.8); // dark grass
    expect(surfaceOf(lin('#75593b'))[0]).toBeLessThan(0.1); // dirt
    expect(surfaceOf(lin('#75593b'))[1]).toBeLessThan(0.1);
    expect(surfaceOf(lin('#e8eef2'))[1]).toBeGreaterThan(0.8); // snow
    expect(surfaceOf(lin('#e8eef2'))[0]).toBeLessThan(0.1);
    expect(surfaceOf(lin('#2e2c30'))).toEqual([0, 0]); // dark basalt: bare
  });
});

describe('ground cover', () => {
  it('puts blades on grass and stones on the trail, the same every time', () => {
    // Cells along the trail north of the village: its dirt, and the grass beside it.
    let blades = 0;
    let stones = 0;
    let bladesOnTrail = 0;
    for (let ix = -3; ix <= 2; ix++)
      for (let iz = 6; iz <= 12; iz++) {
        const f = fillCell(ix, iz, 'medium');
        const again = fillCell(ix, iz, 'medium');
        expect(Array.from(again.blades)).toEqual(Array.from(f.blades));
        for (let i = 0; i < f.blades.length; i += 16) {
          blades++;
          const [x, y, z] = [f.blades[i + 12], f.blades[i + 13], f.blades[i + 14]];
          expect(Math.abs(y - (terrainHeight(x, z) - 0.01))).toBeLessThan(1e-3);
          if (distToPath({ x, z }) < 1) bladesOnTrail++;
        }
        stones += f.stones.length / 16;
      }
    expect(blades).toBeGreaterThan(300);
    expect(stones).toBeGreaterThan(20);
    expect(bladesOnTrail / blades).toBeLessThan(0.02);
  });

  it('keeps off whatever stands there, and has none on low', () => {
    const open = fillCell(0, 8, 'high');
    const shut = fillCell(0, 8, 'high', () => true);
    expect(open.blades.length + open.stones.length).toBeGreaterThan(0);
    expect(shut.blades.length + shut.stones.length).toBe(0);
    expect(COVER.low.far).toBe(0);
    expect(fillCell(0, 8, 'low').blades.length).toBe(0);
  });
});
