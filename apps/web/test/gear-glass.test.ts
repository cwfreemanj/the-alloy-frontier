/**
 * Ironglass (docs/gear-finish.md, "Mirror glass"): blades cut as crystals are, shields of leaded panes, and which gear has
 * it at all.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BLUEPRINTS, DESIGNS } from '@alloy/item-gen';
import { lookMaterials } from '../src/entities/Gear';
import { finishRecipe } from '../src/entities/finish';
import { Billet } from '../src/entities/finish/Billet';
import { prism, type BladeSpec } from '../src/entities/finish/blade';
import { lattice } from '../src/entities/finish/panes';
import { smoothed, type Flat } from '../src/entities/finish/shapes';
import { gearBank } from '../src/world/WorkshopModels';
import { generateEquipment } from '../src/world/workshop/equipment.js';
import type { Recipe, RecipePart } from '../src/world/workshop/core.js';

type Type = Parameters<typeof generateEquipment>[0];
const recipeOf = (type: string, shape: string, blend: string, rarity = 'rare'): Recipe =>
  generateEquipment(type as Type, { seed: `${type} ${shape} ${blend}`, rarity, shape, blend, ...lookMaterials({ type, shape, blend } as never) } as never) as Recipe;
const finished = (recipe: Recipe): THREE.Mesh[] => finishRecipe(recipe, gearBank() as never).children.filter((c): c is THREE.Mesh => Boolean((c as THREE.Mesh).isMesh));
/** Which of a mesh's points are mirror glass. */
const glassy = (m: THREE.Mesh): number[] => {
  const wear = m.geometry.getAttribute('gearWear');
  return wear ? Array.from({ length: wear.count }, (_, i) => i).filter((i) => Math.abs(wear.getZ(i) - 0.5) < 0.1) : [];
};
/** A shape's facets, each as its points: the triangles that share corners. */
function facets(g: THREE.BufferGeometry): number[][] {
  const index = g.index!;
  const of = Array.from({ length: g.attributes.position.count }, (_, i) => i);
  const find = (i: number): number => (of[i] === i ? i : (of[i] = find(of[i])));
  for (let t = 0; t < index.count; t += 3) for (const k of [1, 2]) of[find(index.getX(t + k))] = find(index.getX(t));
  const out = new Map<number, number[]>();
  for (const i of new Set(Array.from(index.array))) out.set(find(i), [...(out.get(find(i)) ?? []), i]);
  return [...out.values()];
}
const point = (g: THREE.BufferGeometry, name: string, i: number): THREE.Vector3 => new THREE.Vector3().fromBufferAttribute(g.getAttribute(name), i);
/** A triangle's own way of facing, as long as twice its area. */
const facing = (g: THREE.BufferGeometry, t: number): THREE.Vector3 => {
  const [a, b, c] = [0, 1, 2].map((k) => point(g, 'position', g.index!.getX(t + k)));
  return b.sub(a).cross(c.sub(a));
};
const area = (line: Flat): number => line.reduce((s, [x, y], i) => s + (x * line[(i + 1) % line.length][1] - line[(i + 1) % line.length][0] * y) / 2, 0);
const inside = ([x, y]: readonly [number, number], line: Flat): boolean => {
  let odd = false;
  line.forEach(([ax, ay], i) => {
    const [bx, by] = line[(i + 1) % line.length];
    if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) odd = !odd;
  });
  return odd;
};

/** A plain sword's blade (metres). */
const PLAIN: BladeSpec = { len: 0.85, w: 0.055, thick: 0.0115, bevel: 0.48, tip: 0.1, taper: 0.25, curve: 0 };
const WEAPONS = ['dagger', 'short_sword', 'long_sword', 'greatsword', 'axe', 'mace'].filter((t) => DESIGNS[t]);

describe('ironglass', () => {
  it('is what a held thing cuts with, in every design made of it, and in none that only has a crumb of it', () => {
    let seen = 0;
    for (const type of [...WEAPONS, 'shield'])
      for (const shape of DESIGNS[type]) {
        const glass = finished(recipeOf(type, shape, 'quarry_glass')).reduce((n, m) => n + glassy(m).length, 0);
        // (A mace's head may be cut stones, or a lump: neither is an edge.)
        if (type !== 'mace') expect(glass, `${type} ${shape}`).toBeGreaterThan(20);
        seen += glass ? 1 : 0;
        // Emberhold's own iron has some in its crystals, 14 parts in 100.
        expect(finished(recipeOf(type, shape, 'emberhold_smithy')).reduce((n, m) => n + (m.name === 'Knapped head' || /[Bb]lade/.test(m.name) ? 0 : glassy(m).length), 0), `${type} ${shape} of iron`).toBe(0);
      }
    expect(seen).toBeGreaterThan(30);
  }, 60_000);

  it('is in every one of the game’s own ironglass weapons, tools and armour, whatever its rarity', () => {
    const ids = Object.keys(BLUEPRINTS).filter((id) => id.startsWith('ironglass_') && BLUEPRINTS[id].look);
    expect(ids.length).toBeGreaterThan(8);
    for (const id of ids)
      for (const rarity of ['common', 'epic']) {
        const look = BLUEPRINTS[id].look!;
        const recipe = generateEquipment(look.type as Type, { seed: id, rarity, ...lookMaterials(look) } as never) as Recipe;
        const clear = finished(recipe).some((m) => {
          const wear = m.geometry.getAttribute('gearWear');
          return wear && Array.from({ length: wear.count }, (_, i) => wear.getZ(i)).some((z) => z > 0.4);
        });
        expect(clear, `${id} ${rarity}`).toBe(true);
      }
  }, 60_000);

  it('grown as a crystal is closed all round, but for its root in the guard, with every face dead flat', () => {
    // As wide, as thick and as bent as the recipes draw them, and thinner and stubbier.
    const forms: Array<Partial<BladeSpec>> = [
      {},
      { len: 0.24, w: 0.03, thick: 0.008 },
      { len: 1.2, w: 0.11, thick: 0.02, bevel: 0.3 },
      { curve: 0.12 },
      { pts: [[0, 0.44], [0.3, 0.6], [0.7, 1], [0.86, 0.96], [1, 0]] },
    ];
    for (const [k, change] of forms.entries())
      for (const roll of [0.1, 0.5, 0.9]) {
        const b = new Billet();
        prism(b, { ...PLAIN, ...change }, () => roll);
        const name = `form ${k}, ${roll}`;
        const at = Array.from({ length: b.at.length / 3 }, (_, i) => new THREE.Vector3().fromArray(b.at, i * 3));
        const id = at.map((p) => at.findIndex((q) => q.distanceTo(p) < 1e-6));
        const edges = new Map<string, number>();
        let sum = 0;
        for (let t = 0; t < b.faces.length; t += 3) {
          const v = [b.faces[t], b.faces[t + 1], b.faces[t + 2]];
          sum += at[v[0]].dot(new THREE.Vector3().crossVectors(at[v[1]], at[v[2]])) / 6;
          for (let i = 0; i < 3; i++) {
            const [p, q] = [id[v[i]], id[v[(i + 1) % 3]]];
            if (p !== q) edges.set(`${Math.min(p, q)} ${Math.max(p, q)}`, (edges.get(`${Math.min(p, q)} ${Math.max(p, q)}`) ?? 0) + 1);
          }
        }
        // Turned outward, with something in it.
        expect(sum, `${name}: inside out`).toBeGreaterThan(1e-6);
        const open = [...edges].filter(([e, n]) => n % 2 && e.split(' ').some((w) => at[+w].y > 0.001));
        expect(open, `${name}: open`).toEqual([]);
      }
  });
});

describe('what a blade mirrors', () => {
  // Dead flat, a facet as narrow as a blade's shows one spot of the world. Bowed a little, it shows sky, roofs and ground.
  it('runs along each of its facets, glass or steel, and none is shaded far from the way it lies', () => {
    for (const [shape, blend] of [['straight', 'quarry_glass'], ['shard', 'quarry_glass'], ['leaf', 'quarry_glass'], ['straight', 'emberhold_smithy']]) {
      const name = `${shape} ${blend}`;
      const blade = finished(recipeOf('long_sword', shape, blend)).find((m) => m.name === 'Blade')!.geometry;
      const face = new Map<number, THREE.Vector3>();
      for (let t = 0; t < blade.index!.count; t += 3) for (const k of [0, 1, 2]) {
        const i = blade.index!.getX(t + k);
        face.set(i, (face.get(i) ?? new THREE.Vector3()).add(facing(blade, t)));
      }
      let long = 0;
      for (const f of facets(blade)) {
        const y = f.map((i) => point(blade, 'position', i).y);
        const [low, high] = [f[y.indexOf(Math.min(...y))], f[y.indexOf(Math.max(...y))]];
        for (const i of f) expect(point(blade, 'normal', i).length(), name).toBeCloseTo(1, 4);
        if (Math.max(...y) - Math.min(...y) < 0.3) continue;
        long++;
        const turn = THREE.MathUtils.radToDeg(point(blade, 'normal', low).angleTo(point(blade, 'normal', high)));
        expect(turn, `${name}: from end to end`).toBeGreaterThan(8);
        for (const i of f) expect(THREE.MathUtils.radToDeg(point(blade, 'normal', i).angleTo(face.get(i)!)), `${name}: off its face`).toBeLessThan(60);
      }
      expect(long, name).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('a cut stone', () => {
  it('says how thick it is, and what’s seen in it is laid out on each facet by itself', () => {
    let stones = 0;
    for (const [type, shape, blend] of [['staff', 'cage', 'quarry_glass'], ['staff', 'monolith', 'emberhold_smithy'], ['mace', 'cluster', 'quarry_glass'], ['ring', 'setting', 'quarry_glass']])
      for (const m of finished(recipeOf(type, shape, blend))) {
        const g = m.geometry;
        const wear = g.getAttribute('gearWear');
        if (!wear || Array.from({ length: wear.count }, (_, i) => wear.getZ(i)).some((z) => z < 0.9)) continue;
        stones++;
        const kind = g.getAttribute('gearKind');
        for (let i = 0; i < kind.count; i++) expect(kind.getW(i), `${type} ${m.name}: thickness`).toBeGreaterThan(0);
        // As big on the facet as in the pattern, whichever way it faces: nothing stretched, nothing mirrored.
        const uv = g.getAttribute('uv');
        const sizes: number[] = [];
        for (let t = 0; t < g.index!.count; t += 3) {
          const [a, b, c] = [0, 1, 2].map((k) => g.index!.getX(t + k));
          const real = facing(g, t).length();
          const drawn = (uv.getX(b) - uv.getX(a)) * (uv.getY(c) - uv.getY(a)) - (uv.getX(c) - uv.getX(a)) * (uv.getY(b) - uv.getY(a));
          if (real > 1e-7) sizes.push(drawn / real);
        }
        sizes.sort((x, y) => x - y);
        expect(sizes[0], `${type} ${m.name}: least`).toBeGreaterThan(0);
        expect(sizes[sizes.length - 1] / sizes[0], `${type} ${m.name}: most against least`).toBeLessThan(1.5);
      }
    expect(stones).toBeGreaterThan(4);
  });
});

describe('the panes of a shield', () => {
  it('fill every shape of it, with no gap and no overlap, and never cross a crescent’s hollow', () => {
    for (const shape of DESIGNS.shield) {
      const face = recipeOf('shield', shape, 'quarry_glass').parts.find((p) => p.name === 'Shield face') as RecipePart;
      const line: Flat =
        face.shape === 'extrude'
          ? smoothed((face.params as unknown as { pts: number[][] }).pts.map(([x, y]): [number, number] => [x, y]), 40, 0.02)
          : Array.from({ length: 48 }, (_, i): [number, number] => [Math.cos((i / 24) * Math.PI) * 0.3, Math.sin((i / 24) * Math.PI) * 0.3]);
      if (area(line) < 0) line.reverse();
      const { panes, bars } = lattice(line, 0.1);
      expect(panes.length, shape).toBeGreaterThanOrEqual(3);
      expect(bars.length, shape).toBeGreaterThanOrEqual(2);
      // Each runs the same way round, so each faces out; and together they're the shield.
      for (const p of panes) expect(area(p), `${shape}: a pane`).toBeGreaterThan(0);
      expect(panes.reduce((s, p) => s + area(p), 0) / area(line), `${shape}: the whole`).toBeCloseTo(1, 1);
      for (const [p, q] of bars)
        for (const k of [0.2, 0.4, 0.6, 0.8]) expect(inside([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k], line), `${shape}: a bar`).toBe(true);
    }
  });
});
