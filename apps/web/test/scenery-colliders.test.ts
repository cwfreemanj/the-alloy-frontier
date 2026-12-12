/**
 * Scenery blocks where it's drawn (11 Dec 2026: players walked into rocks at the Cinder Steps). The rocks' and crystal
 * clusters' collider shapes (@alloy/world itemColliders) must cover the drawn models' footprints between ankle and head
 * height, every path's rocks must block, and the first slice's rocks must block as the authored rock they're drawn as.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FRONTIER_SCENERY, buildGameColliders } from '@alloy/frontier';
import { ROCK_LOOKS, ROCK_LOOK_SHAPES, emberholdItems, itemColliders, rockLook, type WorldItem } from '@alloy/world';
import { gameModel } from '../src/world/WorkshopModels';
import { SWAPS, variantFor } from '../src/world/AuthoredScenery';

/** Points on a model's surface between `lo` and `hi` (model units), evenly by area, from a fixed seed. */
function surfacePoints(id: string, lo: number, hi: number): THREE.Vector3[] {
  const m = gameModel(id)!;
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const out: THREE.Vector3[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (const part of m.parts) {
    const P = part.geometry.getAttribute('position');
    const I = part.geometry.index;
    const n = I ? I.count / 3 : P.count / 3;
    for (let t = 0; t < n; t++) {
      a.fromBufferAttribute(P, I ? I.getX(3 * t) : 3 * t);
      b.fromBufferAttribute(P, I ? I.getX(3 * t + 1) : 3 * t + 1);
      c.fromBufferAttribute(P, I ? I.getX(3 * t + 2) : 3 * t + 2);
      const area = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).length() / 2;
      for (let k = 0; k < Math.ceil(area / 0.004); k++) {
        let u = rnd();
        let v = rnd();
        if (u + v > 1) [u, v] = [1 - u, 1 - v];
        const p = a.clone().addScaledVector(b.clone().sub(a), u).addScaledVector(c.clone().sub(a), v);
        if (p.y >= lo && p.y <= hi) out.push(p);
      }
    }
  }
  return out;
}

/** The share of points (model-local) inside an item's colliders, at its place, turn and scale, with a body's slack. */
function covered(it: WorldItem, pts: THREE.Vector3[], slack = 0.12, shapes?: Parameters<typeof itemColliders>[1]): number {
  const cs = itemColliders(it, shapes);
  const a = (it.yaw * Math.PI) / 180;
  let inside = 0;
  for (const p of pts) {
    // Model to world as three.js turns it (world = Ry(yaw) * local).
    const x = it.x + (Math.cos(a) * p.x + Math.sin(a) * p.z) * it.scale;
    const z = it.z + (-Math.sin(a) * p.x + Math.cos(a) * p.z) * it.scale;
    if (cs.some((c) => c.type === 'circle' && Math.hypot(x - c.x, z - c.z) < c.r + slack)) inside++;
  }
  return inside / pts.length;
}

describe('scenery colliders', () => {
  it('cover the rocks, crystal clusters and ore as drawn, at any turn and size', () => {
    for (const id of ['rock_cluster', 'ironglass_cluster', 'iron_ore_node'] as const) {
      const pts = surfacePoints(id, 0.15, 1.6);
      expect(pts.length, id).toBeGreaterThan(200);
      for (const [yaw, scale] of [[0, 1], [73, 1.6], [211, 0.7]])
        expect(covered({ model: id, x: 40, z: 40, y: 0, yaw, scale }, pts, 0.12 * scale), `${id} turned ${yaw}, x${scale}`).toBeGreaterThan(0.93);
    }
  });

  it("block every path's rock and crystal cluster with those shapes, at its size (not one small circle)", () => {
    const world = buildGameColliders();
    const pts = surfacePoints('rock_cluster', 0.15, 1.6).filter((_, i) => i % 4 === 0);
    const rocks = FRONTIER_SCENERY.filter((it) => it.model === 'rock_cluster');
    expect(rocks.length).toBeGreaterThan(100);
    for (const it of rocks) {
      expect(it.solid, `rock at ${it.x},${it.z}`).toBeGreaterThan(0);
      // Its outer stones block in the built world too (where it stands above the ground).
      const a = (it.yaw * Math.PI) / 180;
      const y = itemColliders(it)[0].top - 0.05;
      let inside = 0;
      for (const p of pts) {
        const x = it.x + (Math.cos(a) * p.x + Math.sin(a) * p.z) * it.scale;
        const z = it.z + (-Math.sin(a) * p.x + Math.cos(a) * p.z) * it.scale;
        if (world.blocksPoint(x, y, z, 0.12 * it.scale)) inside++;
      }
      expect(inside / pts.length, `rock at ${it.x},${it.z} x${it.scale}`).toBeGreaterThan(0.9);
    }
  });

  it("block the first slice's rocks as the authored rock each is drawn as", () => {
    const rocks = emberholdItems().filter((it) => it.model === 'rock_cluster');
    expect(rocks.length).toBeGreaterThan(50);
    const seen = new Set<string>();
    for (const it of rocks) {
      // The browser draws the look its swap picks; the colliders use the world's pick: the same one.
      const look = rockLook(it);
      expect(variantFor(SWAPS.rock_cluster, it), `${it.x},${it.z}`).toBe(look);
      seen.add(look);
      const cs = itemColliders(it, ROCK_LOOK_SHAPES[look]);
      expect(cs.length).toBe(ROCK_LOOK_SHAPES[look].length);
    }
    expect([...seen].sort()).toEqual([...ROCK_LOOKS].sort());
  });
});
