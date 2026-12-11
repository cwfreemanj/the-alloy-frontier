/**
 * The ground's grass (apps/web/src/world/GrassField.ts): the MegaKit's grass, clover and flowers in patches. Each preset
 * scatters its own count (low none), the same every time; the patches are clumped with bare ground between them, keep
 * off the trail and the square, and only what's near the camera and in view is drawn.
 */
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ZONES, distToPath } from '@alloy/world';
import type { AuthoredModel, ManifestEntry } from '../src/world/AuthoredModels';
import { GRASS_COUNTS, GRASS_DRAW_DISTANCE, GRASS_MODELS, GRASS_MODEL_IDS, GrassField, scatterGrass, type GrassSpot } from '../src/world/GrassField';

const dir = new URL('../public/models/authored/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8')) as Record<string, ManifestEntry>;
const medium = scatterGrass('medium');
const high = scatterGrass('high');
/** The first slice's clumps (not the Deepwood's). */
const inSlice = (s: GrassSpot) => s.area === 'slice';

describe('the grass', () => {
  it('scatters each preset its own count: none on low, more on high', () => {
    expect(scatterGrass('low')).toEqual([]);
    expect(GRASS_DRAW_DISTANCE.low).toBe(0);
    expect(medium.length).toBe(GRASS_COUNTS.medium.village + GRASS_COUNTS.medium.deepwood);
    expect(high.length).toBe(GRASS_COUNTS.high.village + GRASS_COUNTS.high.deepwood);
    expect(high.length).toBeGreaterThan(medium.length);
    expect(medium.filter(inSlice).length).toBe(GRASS_COUNTS.medium.village);
    // Every model is used.
    for (const id of GRASS_MODEL_IDS) expect(medium.some((s) => s.model === id), id).toBe(true);
  });

  it('is the same every time, and medium is the start of high', () => {
    const again = scatterGrass('medium');
    expect(again).toEqual(medium);
    const v = GRASS_COUNTS.medium.village;
    for (let i = 0; i < v; i++) expect([high[i].x, high[i].z, high[i].model]).toEqual([medium[i].x, medium[i].z, medium[i].model]);
  });

  it('grows in patches, with bare ground between them', () => {
    const patches = new Map<number, number>();
    for (const s of medium) patches.set(s.patch, (patches.get(s.patch) ?? 0) + 1);
    expect(patches.size).toBeGreaterThan(60);
    const sizes = [...patches.values()].sort((a, b) => a - b);
    expect(sizes[sizes.length >> 1]).toBeGreaterThanOrEqual(15);
    // Clumps stand close together: nearly every one has a neighbour within 0.8 m.
    const grid = new Map<string, GrassSpot[]>();
    for (const s of medium) {
      const k = `${Math.floor(s.x)},${Math.floor(s.z)}`;
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k)!.push(s);
    }
    let near = 0;
    for (const s of medium) {
      let best = Infinity;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) for (const o of grid.get(`${Math.floor(s.x) + i},${Math.floor(s.z) + j}`) ?? []) if (o !== s) best = Math.min(best, Math.hypot(o.x - s.x, o.z - s.z));
      if (best < 0.8) near++;
    }
    expect(near / medium.length).toBeGreaterThan(0.9);
    // And uneven: an even carpet would put about the same number in every 8 m square that has any (a spread of about
    // 1 / sqrt(mean)); patches leave some squares full and others nearly bare.
    const cells = new Map<string, number>();
    for (const s of medium.filter(inSlice)) {
      const k = `${Math.floor(s.x / 8)},${Math.floor(s.z / 8)}`;
      cells.set(k, (cells.get(k) ?? 0) + 1);
    }
    const counts = [...cells.values()];
    const mean = counts.reduce((a, b) => a + b, 0) / counts.length;
    const spread = Math.sqrt(counts.reduce((a, b) => a + (b - mean) ** 2, 0) / counts.length) / mean;
    expect(spread).toBeGreaterThan(3 / Math.sqrt(mean));
  });

  it('keeps off the trail and the village square, and stays knee-high', () => {
    const V = ZONES[0];
    for (const s of medium.filter(inSlice)) {
      expect(distToPath(s)).toBeGreaterThanOrEqual(2.3);
      expect(Math.hypot(s.x - V.center.x, s.z - V.center.z)).toBeGreaterThanOrEqual(16);
    }
    for (const s of medium) expect(s.height).toBeLessThanOrEqual(GRASS_MODELS[s.model].height * 1.2 + 1e-9);
  });

  it('has every model in the grass kit', () => {
    expect(existsSync(new URL('megakit_grass.glb', dir))).toBe(true);
    for (const id of GRASS_MODEL_IDS) {
      expect(manifest[id], id).toBeDefined();
      expect(manifest[id].kit).toBe('megakit_grass');
      expect(manifest[id].tris ?? Infinity, id).toBeLessThanOrEqual(250);
    }
  });

  it('draws only cells within the draw distance and in view, refilled as the camera turns', () => {
    // Stand-in models: a triangle each (the field only needs their parts and height).
    const models = new Map<string, AuthoredModel>();
    for (const id of GRASS_MODEL_IDS) {
      const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
      models.set(id, { id, parts: [{ geometry, material: new THREE.MeshStandardMaterial() }], size: new THREE.Vector3(1, 1, 1) });
    }
    const field = new GrassField(medium, models, 'medium');
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
    const look = (x: number, z: number, yaw: number) => {
      camera.position.set(x, 3, z);
      camera.lookAt(x + Math.sin(yaw) * 10, 1, z + Math.cos(yaw) * 10);
      field.update(camera);
      // Where each drawn clump stands (from the instance buffers).
      const at: Array<[number, number]> = [];
      for (const mesh of field.group.children as THREE.InstancedMesh[]) {
        const a = mesh.instanceMatrix.array;
        for (let i = 0; i < mesh.count; i++) at.push([a[i * 16 + 12], a[i * 16 + 14]]);
      }
      return at;
    };
    // On the trail, looking north: some drawn, none beyond the draw distance and a cell (16 m: a cell is drawn when any
    // of it is within reach, and a clump shrinks to nothing at the draw distance).
    const north = look(14, 74, 0);
    expect(north.length).toBeGreaterThan(50);
    expect(field.drawn).toBeLessThan(medium.length / 3);
    const reach = GRASS_DRAW_DISTANCE.medium + 16 * Math.SQRT2;
    for (const [x, z] of north) expect(Math.hypot(x - 14, z - 74)).toBeLessThanOrEqual(reach + 1e-6);
    // Mostly ahead of the camera (whole cells are drawn, with a margin).
    expect(north.filter(([, z]) => z > 74 - 16).length / north.length).toBeGreaterThan(0.9);
    // Turned round, it's refilled with what's behind.
    const south = look(14, 74, Math.PI);
    expect(south.filter(([, z]) => z < 74 + 16).length / south.length).toBeGreaterThan(0.9);
    field.dispose();
  });
});
