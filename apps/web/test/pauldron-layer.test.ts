/** Pauldrons lie over the chest piece (WornArmour.lieOver): 18 Dec 2026, the two sat in the same space and fought. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { lieOver } from '../src/entities/WornArmour';

describe('a pauldron over the chest piece', () => {
  const joint = new THREE.Vector3(0.2, 1.4, 0);
  /** A cap over the shoulder joint, its radius r. */
  const cap = (r: number) => new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).translate(joint.x, joint.y, joint.z);
  const radii = (g: THREE.BufferGeometry) => {
    const P = g.getAttribute('position');
    const v = new THREE.Vector3();
    return Array.from({ length: P.count }, (_, i) => v.fromBufferAttribute(P, i).distanceTo(joint));
  };

  it('is lifted out over the chest where it lay inside it, keeping its shape', () => {
    const chest = cap(0.12);
    const points = (() => {
      const P = chest.getAttribute('position');
      return Array.from({ length: P.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(P, i));
    })();
    const pauldron = cap(0.1);
    lieOver([pauldron], points, joint);
    const r = radii(pauldron);
    expect(Math.min(...r)).toBeGreaterThan(0.12);
    // All of it moved together: still a round cap, within a few millimetres.
    expect(Math.max(...r) - Math.min(...r)).toBeLessThan(0.006);
  });

  it('is left as it is when it already lies outside', () => {
    const chest = cap(0.08);
    const P = chest.getAttribute('position');
    const points = Array.from({ length: P.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(P, i));
    const pauldron = cap(0.1);
    const before = Array.from(pauldron.getAttribute('position').array);
    lieOver([pauldron], points, joint);
    expect(Array.from(pauldron.getAttribute('position').array)).toEqual(before);
  });
});
