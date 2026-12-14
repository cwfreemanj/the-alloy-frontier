/** The Emberleaf's plant (Emberleaf.ts), made from the ground's kit: checked on the real model, with no GPU. */
import { beforeAll, describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import { emberUv, emberleafClump } from '../src/entities/Emberleaf';
import { serveModels } from './realModels';

beforeAll(serveModels);

describe('the Emberleaf', () => {
  it('moves a green leaf to the same place on the red-orange one, and nothing else', () => {
    const [u, v] = emberUv(0.118, 0.2385); // the middle of the first green leaf
    expect(u).toBeCloseTo(0.6385, 2);
    expect(v).toBeCloseTo(0.284, 2);
    expect(emberUv(0.84, 0.15)).toEqual([0.84, 0.15]);
  });

  it('is a clump of ember-coloured plants, knee-high and standing on the ground', async () => {
    const clump = await emberleafClump();
    expect(clump).not.toBeNull();
    const g = clump!.geometry;
    g.computeBoundingBox();
    const box = g.boundingBox!;
    expect(box.max.y).toBeGreaterThan(0.6);
    expect(box.max.y).toBeLessThan(0.95);
    expect(Math.abs(box.min.y)).toBeLessThan(0.12);
    // Every leaf is the sheet's red-orange one.
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBeGreaterThanOrEqual(0.57 - 1e-6);
      expect(uv.getX(i)).toBeLessThanOrEqual(0.707 + 1e-6);
    }
    expect(g.getIndex()!.count / 3).toBeLessThan(800);
  });

  it('shares its shape between clumps, and gives each its own glow', async () => {
    const [a, b] = [await emberleafClump(), await emberleafClump()];
    expect(a!.geometry).toBe(b!.geometry);
    expect(a!.material).not.toBe(b!.material);
    expect(a!.material.userData.baseGlow).toBeGreaterThan(0);
  });
});
