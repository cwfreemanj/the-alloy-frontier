/**
 * How the finish lays armour (entities/finish, docs/gear-finish.md): what a plate's shading keeps to, and the parts that
 * have to hold together when the body under them bends.
 */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { BLUEPRINTS } from '@alloy/item-gen';
import { ARMOUR_TYPES, wearPiece } from '../src/entities/WornArmour';
import { lookMaterials } from '../src/entities/Gear';
import { createBody, loadCharacters, type CharacterBody } from '../src/entities/models/Characters';
import { playerAnims } from '../src/entities/models/animSets';
import { Billet, weld } from '../src/entities/finish/Billet';
import { Trunk } from '../src/entities/finish/harness';
import { makePart, Smith } from '../src/entities/finish/parts';
import { boneOf } from '../src/entities/finish/read';
import { sheet } from '../src/entities/finish/sheet';
import { generateEquipment } from '../src/world/workshop/equipment.js';
import type { Recipe, RecipePart } from '../src/world/workshop/core.js';
import { serveModels } from './realModels';

const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];
const recipeOf = (id: string, rarity: string): Recipe => {
  const look = BLUEPRINTS[id].look!;
  return generateEquipment(look.type as (typeof ARMOUR_TYPES)[number], { seed: id, rarity, ...lookMaterials(look) });
};

/** How many ways each place on a surface faces, for the places asked for. */
function facings(g: THREE.BufferGeometry, which: (p: THREE.Vector3) => boolean): number[] {
  const P = g.getAttribute('position');
  const N = g.getAttribute('normal');
  const id = weld(P.array);
  const ways = new Map<number, THREE.Vector3[]>();
  for (let i = 0; i < P.count; i++) {
    if (!which(new THREE.Vector3().fromBufferAttribute(P, i))) continue;
    const list = ways.get(id[i]) ?? ways.set(id[i], []).get(id[i])!;
    const n = new THREE.Vector3().fromBufferAttribute(N, i);
    if (!list.some((o) => o.dot(n) > 0.999)) list.push(n);
  }
  return [...ways.values()].map((l) => l.length);
}

describe('a plate', () => {
  // 22 Dec 2026: left to its angle, a ridge that grows along a plate was smooth at one end and a crease at the other, and
  // broke off half way; the foot of a rolled edge showed a row of teeth.
  it('is one smooth surface, ridges and all, with a crease all along the foot of its rolled edge', () => {
    const b = new Billet();
    const r = 0.003;
    // A ridge that rises from nothing to more than 40 degrees a side.
    sheet(b, (u, v) => new THREE.Vector3((u - 0.5) * 0.3, 0.06 * Math.cos((u - 0.5) * 2.4), v * 0.2), { thick: 0.003, bead: [r, r, r, r], cols: 12, rows: 8, creases: [{ u: 0.5, w: 0.03, h: (v) => 0.01 * v, soft: 1 }], inner: new THREE.Vector3(0, -1, 0.1) });
    const g = b.done();
    const foot = r * 2.2;
    const inside = (p: THREE.Vector3, by: number): boolean => Math.abs(p.x) < 0.15 - by && p.z > by && p.z < 0.2 - by;
    const plate = facings(g, (p) => inside(p, foot + 0.001));
    expect(plate.length).toBeGreaterThan(80);
    expect(Math.max(...plate)).toBe(1);
    // (Its outside, along the end where the ridge has not risen yet; not its corners, where two rolled edges meet.)
    const face = (p: THREE.Vector3): boolean => p.y > 0.06 * Math.cos((p.x / 0.3) * 2.4) + 0.0015;
    const edge = facings(g, (p) => Math.abs(p.z - foot) < 0.0012 && Math.abs(p.x) < 0.13 && face(p));
    expect(edge.length).toBeGreaterThan(12);
    expect(edge.filter((n) => n !== 2)).toEqual([]);
  });

  it('is creased by its angle where its maker asks for sharp ridges', () => {
    const b = new Billet();
    sheet(b, (u, v) => new THREE.Vector3((u - 0.5) * 0.03, 0, v * 0.03), { thick: 0.001, cols: 6, rows: 1, creases: [{ u: 0.5, w: 0.3, h: () => 0.004, soft: 1 }], sharp: true, inner: new THREE.Vector3(0, -1, 0) });
    expect(Math.max(...facings(b.done(24), (p) => Math.abs(p.x) < 1e-6 && p.z > 0.002 && p.z < 0.028).concat(facings(b.done(24), (p) => Math.abs(p.x) < 1e-6)))).toBeGreaterThan(1);
  });
});

describe('a sleeve', () => {
  // 22 Dec 2026: its two halves only just met at the elbow, and a bent arm showed the world through the gap.
  it('goes on up inside the upper arm’s from the elbow, on both arms of every chest piece that has one', () => {
    let seen = 0;
    for (const id of ['iron_chestplate', 'ironglass_chestplate'])
      for (const rarity of RARITIES) {
        const recipe = recipeOf(id, rarity);
        const smith = new Smith(recipe, RARITIES.indexOf(rarity));
        for (const part of recipe.parts.filter((p) => p.name === 'Forearm sleeve')) {
          const over = recipe.parts.find((p) => p.name === 'Sleeve' && boneOf(p).slice(0, 4) === boneOf(part).slice(0, 4)) as RecipePart;
          const upper = Trunk.of(over);
          const at = makePart(part, smith)!.billet.at;
          let top = Infinity;
          for (let i = 0; i < at.length; i += 3) {
            const [x, y, z] = [at[i], at[i + 1], at[i + 2]];
            top = Math.min(top, y);
            // Well inside the upper sleeve it's within it, all round.
            if (y > upper.hi - 0.03) continue;
            const g = upper.girth(y);
            expect(Math.hypot((x - g[1]) / g[3], (z - g[2]) / Math.max(g[4], g[5])), `${id} ${rarity} at ${y.toFixed(3)}`).toBeLessThan(1);
          }
          expect(upper.hi - top).toBeGreaterThan(0.07);
          seen++;
        }
      }
    expect(seen).toBeGreaterThanOrEqual(12);
  });
});

describe('a gauntlet', () => {
  const bodies: CharacterBody[] = [];
  beforeAll(async () => {
    serveModels();
    expect(await loadCharacters()).toBe(true);
    for (const id of ['ybot', 'xbot'] as const) bodies.push(createBody(id, 1.8, playerAnims(id).loco) as CharacterBody);
  }, 120_000);

  // 22 Dec 2026: the stone took its weight from the finger under it, and a fist swung it round to the front.
  it('keeps the stone on its knuckles on the back of the hand, whatever the fingers do', () => {
    for (const body of bodies)
      for (const id of ['iron_gauntlets', 'ironglass_gauntlets']) {
        const look = BLUEPRINTS[id].look!;
        const stones = new Set<string>();
        for (const m of wearPiece(body, 'gloves', { seed: id, rarity: 'rare', ...lookMaterials(look) }) as THREE.SkinnedMesh[]) {
          const [wear, B, W] = ['gearWear', 'skinIndex', 'skinWeight'].map((n) => m.geometry.getAttribute(n));
          for (let i = 0; i < wear.count; i++) {
            if (wear.getZ(i) < 0.75) continue; // not a stone (a half is mirror glass)
            for (let k = 0; k < 4; k++) if (W.getComponent(i, k) > 0) stones.add(m.skeleton.bones[B.getComponent(i, k)].name.replace(/^mixamorig:?/, ''));
          }
        }
        expect([...stones].sort(), id).toEqual(['LeftHand', 'RightHand']);
      }
  });
});
