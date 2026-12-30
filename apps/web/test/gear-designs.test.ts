/**
 * The finish (entities/finish, docs/gear-finish.md) over every design a found blueprint can roll, not only the game's own
 * blueprints: each comes out whole, close to the size the Workshop drew it, and light enough to wear.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BLEND_FAMILY, DESIGNS } from '@alloy/item-gen';
import { lookMaterials } from '../src/entities/Gear';
import { buildGear, mergeGear } from '../src/entities/GearBuild';
import { finishRecipe } from '../src/entities/finish';
import { weld } from '../src/entities/finish/Billet';
import { gearBank } from '../src/world/WorkshopModels';
import { generateEquipment } from '../src/world/workshop/equipment.js';
import type { Recipe } from '../src/world/workshop/core.js';

const BLENDS = Object.keys(BLEND_FAMILY);
const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];
type Type = Parameters<typeof generateEquipment>[0];
const recipeOf = (type: string, shape: string, blend: string, rarity: string): Recipe =>
  generateEquipment(type as Type, { seed: `${type} ${shape} ${blend}`, rarity, shape, blend, ...lookMaterials({ type, shape, blend } as never) } as never) as Recipe;
const meshes = (g: THREE.Object3D): THREE.Mesh[] => {
  const out: THREE.Mesh[] = [];
  g.updateMatrixWorld(true);
  g.traverse((o) => (o as THREE.Mesh).isMesh && out.push(o as THREE.Mesh));
  return out;
};
const boxOf = (g: THREE.Object3D): THREE.Box3 => {
  g.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(g, true);
};

/** How far a finished piece may reach past the drawn one, or stop short of it (metres): held, and worn (cut to go on a body). */
const HELD = 0.045;
const WORN = 0.075;

describe('every design, finished', () => {
  // (A cape stays as the Workshop builds it.)
  for (const [t, type] of Object.keys(DESIGNS).filter((x) => x !== 'cape').entries())
    it(`${type}: ${DESIGNS[type].length} designs`, () => {
      for (const [i, shape] of DESIGNS[type].entries())
        for (const turn of [0, 7]) {
          // Two blends each, a different two for every design, over all the rarities.
          const blend = BLENDS[(i * 3 + t + turn) % BLENDS.length];
          const rarity = RARITIES[(i + t + turn) % RARITIES.length];
          const name = `${type} ${shape} ${blend} ${rarity}`;
          const recipe = recipeOf(type, shape, blend, rarity);
          const made = mergeGear(buildGear(recipe, true));
          let faces = 0;
          for (const m of meshes(made)) {
            const P = m.geometry.getAttribute('position');
            const index = m.geometry.index;
            faces += (index ? index.count : P.count) / 3;
            for (const [key, a] of Object.entries(m.geometry.attributes)) expect((a.array as Float32Array).every(Number.isFinite), `${name}: ${m.name} ${key}`).toBe(true);
            if (index) expect(Array.from(index.array).every((v) => v < P.count), name).toBe(true);
          }
          expect(faces, name).toBeGreaterThan(400);
          expect(faces, name).toBeLessThan(40_000);
          const [own, drawn] = [boxOf(made), boxOf(buildGear(recipe, false))];
          const most = ['chest', 'legs', 'pauldrons', 'gloves', 'boots'].includes(type) ? WORN : HELD;
          for (const k of ['x', 'y', 'z'] as const) {
            expect(Math.abs(own.min[k] - drawn.min[k]), `${name}: least ${k}`).toBeLessThan(most);
            expect(Math.abs(own.max[k] - drawn.max[k]), `${name}: most ${k}`).toBeLessThan(most);
          }
        }
    }, 60_000);

  // 30 Dec 2026: a kettle hat's brim had no underside, so from below it was only a hoop, and over a crown's near side its far
  // side was missing. Gear is drawn from its front only: a shell that can be seen into needs an inside of its own.
  it('a helmet has all of its inside, so nothing shows the world through it', () => {
    /** How long the edges are that only one triangle has (metres): the rim of a hole. */
    const rim = (g: THREE.BufferGeometry): number => {
      const P = g.getAttribute('position');
      const id = weld(P.array);
      const index = g.index!.array;
      const ways = new Map<string, [number, number]>();
      for (let t = 0; t < index.length; t += 3)
        for (let k = 0; k < 3; k++) {
          const [a, b] = [index[t + k], index[t + ((k + 1) % 3)]];
          if (id[a] === id[b]) continue;
          if (!ways.delete(`${id[b]} ${id[a]}`)) ways.set(`${id[a]} ${id[b]}`, [a, b]);
        }
      const [p, q] = [new THREE.Vector3(), new THREE.Vector3()];
      return [...ways.values()].reduce((sum, [a, b]) => sum + p.fromBufferAttribute(P, a).distanceTo(q.fromBufferAttribute(P, b)), 0);
    };
    const shells = new Set<string>();
    for (const [i, shape] of DESIGNS.helmet.entries())
      for (const m of meshes(buildGear(recipeOf('helmet', shape, BLENDS[(i * 3) % BLENDS.length], RARITIES[i % RARITIES.length]), true))) {
        if (!/^(Brim|Crown|Cone|Kettle dome|Helm|Great helm|Hood|Cap|Circlet)$/.test(m.name)) continue;
        shells.add(m.name);
        // (Where a shell is drawn shut, a ring a fraction of a millimetre wide is left.)
        expect(rim(m.geometry), `${shape}: ${m.name}`).toBeLessThan(0.005);
      }
    expect(shells.size).toBeGreaterThan(8);
  });

  // 22 Dec 2026: a crescent guard hung by its horns, and the blade began 1 to 5 cm above its hollow.
  it('a sword is one piece from pommel to point: grip, guard and blade touch', () => {
    const bank = gearBank() as never;
    let crescents = 0;
    for (const type of ['dagger', 'short_sword', 'long_sword', 'greatsword'])
      for (const shape of DESIGNS[type])
        for (const blend of ['voidwake', 'frostglass', 'emberhold_smithy', 'solar_aurorium']) {
          const recipe = recipeOf(type, shape, blend, 'rare');
          const parts = meshes(finishRecipe(recipe, bank));
          crescents += parts.some((m) => m.name === 'Crescent guard') ? 1 : 0;
          // From where to where each part stands within 6 mm of the sword's own middle line.
          const spans: Array<[number, number, string]> = [];
          for (const m of parts) {
            if (/gem|bezel|clamp|rune|halo/i.test(m.name)) continue; // set on it, not part of its length
            const P = m.geometry.getAttribute('position');
            const index = m.geometry.index!.array;
            const at = [0, 1, 2].map(() => new THREE.Vector3());
            const span: [number, number, string] = [Infinity, -Infinity, m.name];
            for (let t = 0; t < index.length; t += 3) {
              at.forEach((v, k) => v.fromBufferAttribute(P, index[t + k]).applyMatrix4(m.matrixWorld));
              if (Math.min(...at.map((v) => v.x)) > 0.006 || Math.max(...at.map((v) => v.x)) < -0.006) continue;
              for (const v of at) [span[0], span[1]] = [Math.min(span[0], v.y), Math.max(span[1], v.y)];
            }
            if (span[1] > span[0]) spans.push(span);
          }
          spans.sort((a, b) => a[0] - b[0]);
          let top = spans[0][1];
          for (const [from, to, name] of spans) {
            expect(from - top, `${type} ${shape} ${blend}: the gap under its ${name} (m)`).toBeLessThan(0.0005);
            top = Math.max(top, to);
          }
        }
    expect(crescents).toBeGreaterThan(5);
  }, 60_000);

  // 22 Dec 2026: a tower's sharp corners folded its web, which fell back to flat triangles: the middle sank 5 cm behind its
  // own boss and straps.
  it('a shield’s face lies on its own curve, middle and all, in every blend', () => {
    const bank = gearBank() as never;
    const ray = new THREE.Raycaster();
    let looked = 0;
    for (const shape of DESIGNS.shield)
      for (const blend of BLENDS) {
        const recipe = recipeOf('shield', shape, blend, 'rare');
        const drawn = recipe.parts.find((p) => p.name === 'Shield face') as unknown as { shape: string; pos: number[]; params: { curve?: number; depth?: number; bevel?: number } };
        const face = finishRecipe(recipe, bank).children.find((c) => c.name === 'Shield face') as THREE.Mesh | undefined;
        if (!face || drawn?.shape !== 'extrude') continue;
        face.updateMatrixWorld(true);
        const { curve = 0, depth = 0.03, bevel = 0 } = drawn.params;
        for (const x of [0.001, 0.06, -0.12])
          for (const y of [0.002, 0.1, -0.12]) {
            ray.set(new THREE.Vector3(drawn.pos[0] + x, drawn.pos[1] + y, 1), new THREE.Vector3(0, 0, -1));
            // (On one of ironglass, the glass itself, not the lead that stands up between its panes.)
            const wear = face.geometry.getAttribute('gearWear');
            const hits = ray.intersectObject(face, false);
            const hit = hits.find((h) => Math.abs(wear.getZ(h.face!.a) - 0.5) < 0.1) ?? hits[0];
            if (!hit) continue; // (past the edge of a small or an open one)
            looked++;
            const want = drawn.pos[2] - curve * (x * x + 0.35 * y * y) + depth / 2 + bevel;
            expect(Math.abs(hit.point.z - want), `${shape} ${blend} at ${x}, ${y}`).toBeLessThan(0.004);
          }
      }
    expect(looked).toBeGreaterThan(600);
  }, 60_000);
});
