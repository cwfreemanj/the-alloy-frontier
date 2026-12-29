/** An awakened weapon has lightning in it, and what it's made of still shows: an ironglass blade stays a mirror. */
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { AWAKENINGS, BLUEPRINTS } from '@alloy/item-gen';
import { gearScraps } from '../src/entities/GearBuild';
import { gentleStorms, StormBlade } from '../src/entities/StormBlade';
import { buildWorkshopWeapon } from '../src/entities/Weapons';

const meshes = (g: THREE.Object3D): THREE.Mesh[] => {
  const all: THREE.Mesh[] = [];
  g.traverse((o) => void ((o as THREE.Mesh).isMesh && all.push(o as THREE.Mesh)));
  return all;
};
const uniforms = (m: THREE.Mesh) => (m.material as THREE.ShaderMaterial).uniforms;
const awakens = Object.values(BLUEPRINTS).filter((b) => b.potentialImbuements.includes(AWAKENINGS.storm_arc.id));

describe('a weapon whose Storm Arc has awakened', () => {
  it('is always of ironglass, which is a mirror', () => {
    expect(awakens.length).toBeGreaterThan(0);
    for (const b of awakens) expect(b.id).toMatch(/^ironglass_/);
  });

  it.each(awakens.map((b) => [b.id, b] as const))('%s: its own shape drawn once more, and nothing laid over it', async (id, b) => {
    const plain = buildWorkshopWeapon(id, 'legendary', b.look);
    const lit = buildWorkshopWeapon(id, 'legendary', b.look, true);
    await vi.waitFor(() => expect(meshes(plain.group).length * meshes(lit.group).length).toBeGreaterThan(0), { timeout: 20000 });
    expect(plain.glow).toBeUndefined();
    const storm = meshes(lit.group).filter((m) => m.name === 'storm-arc');
    expect(storm.length).toBe(meshes(plain.group).length);
    expect(meshes(lit.group).length).toBe(storm.length * 2);
    for (const m of storm) {
      expect(m.geometry).toBe((m.parent as THREE.Mesh).geometry);
      const look = m.material as THREE.ShaderMaterial;
      expect([look.blending, look.transparent, look.depthWrite]).toEqual([THREE.AdditiveBlending, true, false]);
      // Its light is found by how far along the weapon a spot is, from the hand (0) to the head (1).
      const at = m.geometry.attributes.position;
      let far = 0;
      const p = new THREE.Vector3();
      for (let i = 0; i < at.count; i++) far = Math.max(far, -p.fromBufferAttribute(at, i).applyMatrix4(uniforms(m).inHand.value).y);
      expect(far / uniforms(m).reach.value).toBeGreaterThan(0.95);
      expect(far / uniforms(m).reach.value).toBeLessThan(1.1);
    }
  });

  it('blazes in all its parts as the Storm Arc winds up', () => {
    const hand = new THREE.Group();
    const weapon = new THREE.Group();
    weapon.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 1, 0.01)), new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, 0.03)));
    hand.add(weapon);
    const storm = new StormBlade();
    storm.over(weapon, hand, 1);
    storm.emissiveIntensity = 3.4;
    const laid = meshes(hand).filter((m) => m.name === 'storm-arc');
    expect(laid.length).toBe(2);
    for (const m of laid) expect(uniforms(m).strength.value).toBe(3.4);
    // And softly, for a player who asked for fewer flashes: every weapon in sight, at once.
    gentleStorms(true);
    for (const m of laid) expect(uniforms(m).gentle.value).toBe(1);
    gentleStorms(false);
    for (const m of laid) expect(uniforms(m).gentle.value).toBe(0);
  });

  it("has its shader ready before anyone holds one, with gear's others", () => {
    expect(gearScraps().filter((m) => (m.material as THREE.Material).name === 'storm-arc-weapon').length).toBe(1);
  });
});
