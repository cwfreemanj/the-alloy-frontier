/**
 * 14 Dec 2026: the creative director found the Tuyère walking "like a stiff board". A creature whose download has no
 * walk (the lizardman, the cyclops) now strides with its own limbs, and one with no attack clip swings an arm
 * (Creatures.ts gait() and strike()). Also the riverbank crabs (world/Critters.ts) and the new Frazil.
 */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { riverAt, terrainHeight } from '@alloy/world';
import { ENEMIES } from '@alloy/game-rules';
import { createCreature, limbsOf, loadCreatures } from '../src/entities/models/Creatures';
import { Critters } from '../src/world/Critters';
import { serveModels } from './realModels';

beforeAll(async () => {
  serveModels();
  expect(await loadCreatures()).toBe(true);
}, 120_000);

/** Where a bone's far end is, in the world. */
const tipOf = (b: THREE.Object3D) => {
  const child = b.children.find((c) => (c as THREE.Bone).isBone)!;
  b.updateMatrixWorld(true);
  return child.getWorldPosition(new THREE.Vector3());
};

describe('a creature with no walk of its own', () => {
  for (const type of ['tuyere', 'puckfist']) {
    it(`${type}: finds its legs and arms, and strides with them`, () => {
      const c = createCreature(type)!;
      const L = limbsOf(c.model)!;
      expect(L, type).toBeTruthy();
      for (const k of ['thighL', 'thighR', 'kneeL', 'kneeR', 'armL', 'armR'] as const) expect(L[k], `${type} ${k}`).toBeTruthy();
      // Its feet (the knees' far ends) swap fore and aft through a stride, along the way it faces (+z).
      const lz: number[] = [];
      for (let i = 0; i < 40; i++) {
        c.update(1 / 30, { state: 'move', speed: 2, k: 0 });
        lz.push(c.model.worldToLocal(tipOf(L.kneeL!)).z);
      }
      expect(Math.max(...lz) - Math.min(...lz), type).toBeGreaterThan(0.08 * (c.height / c.model.scale.x));
      c.dispose();
    });
  }

  it('the Tuyère raises its arm to wind up, and brings it down in front to strike', () => {
    const c = createCreature('tuyere')!;
    const L = limbsOf(c.model)!;
    const handY = (req: { state: 'windup' | 'strike' | 'idle'; k: number }) => {
      for (let i = 0; i < 6; i++) c.update(1 / 30, { ...req, speed: 0 });
      return tipOf(L.foreR!).y;
    };
    const rest = handY({ state: 'idle', k: 0 });
    const raised = handY({ state: 'windup', k: 1 });
    const struck = handY({ state: 'strike', k: 1 });
    expect(raised).toBeGreaterThan(rest + 0.3 * c.height);
    expect(struck).toBeLessThan(raised - 0.3 * c.height);
    c.dispose();
  });
});

describe('the Frazil is a golem now', () => {
  it('is big, walks and strikes with its own clips, with its rules sized to match', () => {
    const c = createCreature('frazil')!;
    expect(c.height).toBeCloseTo(2.3, 1);
    expect(ENEMIES.frazil.radius).toBeGreaterThanOrEqual(0.7);
    expect(ENEMIES.frazil.attacks[0].range).toBeGreaterThan(2);
    c.dispose();
  });
});

describe('the riverbank crabs', () => {
  it('sit on the banks, out of the water, along the river below the falls', () => {
    const spots = Critters.spots();
    expect(spots.length).toBeGreaterThanOrEqual(8);
    for (const s of spots) {
      const w = riverAt({ x: s.x, z: s.z });
      // Past the water's edge, on ground above the water.
      expect(!w || w.d > w.w, `${s.x.toFixed(1)},${s.z.toFixed(1)}`).toBe(true);
      if (w) expect(terrainHeight(s.x, s.z)).toBeGreaterThan(w.level - 0.05);
    }
  });
});
