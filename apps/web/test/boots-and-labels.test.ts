/**
 * 30 Dec 2026, the creative director: a boot's leg stood off the middle of its foot and met it in a step, the boots looked
 * bland, and some enemies' names and health bars sat off their heads.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { lookMaterials } from '../src/entities/Gear';
import { buildGear } from '../src/entities/GearBuild';
import { findHead } from '../src/entities/Enemy';
import { MANNEQUIN, footCx, generateEquipment } from '../src/world/workshop/equipment.js';
import { boneOf, ptsOf } from '../src/entities/finish/read';
import type { Recipe } from '../src/world/workshop/core.js';

type Type = Parameters<typeof generateEquipment>[0];
const boots = (shape: string, blend = 'emberhold_smithy'): Recipe =>
  generateEquipment('boots' as Type, { seed: `boots ${shape}`, rarity: 'rare', shape, blend, ...lookMaterials({ type: 'boots', shape, blend } as never) } as never) as Recipe;
const ankle = MANNEQUIN.bones.LeftFoot;

describe('boots', () => {
  it("run under the ankle at the heel, and out to the toes", () => {
    const [mn, mx] = MANNEQUIN.foot;
    expect(Math.abs(footCx(mn[2]) - ankle[0])).toBeLessThan(0.004);
    expect(Math.abs(footCx(mx[2]) - (mn[0] + mx[0]) / 2)).toBeLessThan(0.001);
  });

  it("stand their leg on the middle of the foot, on both feet", () => {
    for (const shape of ['sabatons', 'leather', 'trail', 'pointed', 'crystal', 'field']) {
      const r = boots(shape);
      for (const side of ['Left', 'Right']) {
        const foot = r.parts.find((p) => p.name === 'Foot' && boneOf(p) === `${side}Foot`)!;
        const shaft = r.parts.find((p) => p.name === 'Shaft' && boneOf(p) === `${side}Foot`)!;
        const rings = ptsOf(foot);
        // The foot's ring nearest the ankle, and the leg's at the ankle (below it the mannequin's leg takes in the foot, and the
        // finish starts the leg there).
        const heel = rings.reduce((a, b) => (Math.abs(b[0] - ankle[2]) < Math.abs(a[0] - ankle[2]) ? b : a));
        const leg = ptsOf(shaft).reduce((a, b) => (Math.abs(b[0] - 0.1) < Math.abs(a[0] - 0.1) ? b : a));
        expect(Math.abs(heel[1] - leg[1]), `${shape} ${side}`).toBeLessThan(0.006);
      }
    }
  });

  it('crystal-heel boots show their crystal: it grows out past the heel', () => {
    const r = boots('crystal', 'quarry_glass');
    const heel = r.parts.filter((p) => p.name === 'Crystal heel');
    expect(heel.length).toBeGreaterThanOrEqual(8);
    const back = Math.min(...r.parts.filter((p) => p.name === 'Foot').flatMap((p) => ptsOf(p).map((q) => q[0])));
    for (const p of heel) expect(p.pos[2]).toBeLessThan(back + 0.004);
  });

  it('a finished leather boot is sewn: more to it than the upper, leg and sole it was', () => {
    const plain = new THREE.Box3();
    let tris = 0;
    const g = buildGear(boots('leather'));
    g.updateMatrixWorld(true);
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      plain.expandByObject(m);
      tris += (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3;
    });
    expect(tris).toBeGreaterThan(8000);
    // And still a pair of boots' size.
    const size = plain.getSize(new THREE.Vector3());
    expect(size.y).toBeLessThan(0.42);
    expect(size.z).toBeLessThan(0.36);
  });
});

describe("an enemy's head, for its name and bar", () => {
  const rig = (...names: string[]): THREE.Object3D => {
    const root = new THREE.Group();
    let at: THREE.Object3D = root;
    for (const n of names) {
      const b = n.startsWith('~') ? new THREE.Group() : new THREE.Bone();
      b.name = n.replace('~', '');
      at.add(b);
      at = b;
    }
    return root;
  };
  it('finds it as rigs name it', () => {
    for (const name of ['Head', 'mixamorig:Head', 'mixamorigHead', 'head_01', 'Bip01 Head', 'CC_Base_Head'])
      expect(findHead(rig('Hips', 'Spine', 'Neck', name, 'HeadTop_End'))?.name, name).toBe(name);
  });
  it('not its end, a neck, a forehead or a helmet', () => {
    expect(findHead(rig('Hips', 'Neck', 'HeadTop_End'))).toBeNull();
    expect(findHead(rig('Hips', 'Forehead', '~helmet_head'))).toBeNull();
  });
  it('a bone before a part of the same name', () => {
    const root = rig('Hips', 'Head');
    const part = new THREE.Group();
    part.name = 'head';
    root.add(part);
    expect((findHead(root) as THREE.Bone).isBone).toBe(true);
  });
});
