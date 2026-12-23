/**
 * The game's finish on the forge's gear (docs/gear-finish.md). The Model Workshop's generator designs every piece: what
 * parts it has, where, how big and in what colours. This gives those parts their real form and stuff: ground blades,
 * carved fullers, rolled edges, hammered plate, wound leather, contact shadow, wear, all drawn with one material.
 *
 * finishRecipe() makes a group with one mesh per part, exactly as the generator's own buildModel() does (names, places,
 * bones), so everything that fits, hangs or hides gear works on it unchanged; mergeFinished() makes it one draw call.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildModel, optimizeForGame, type MaterialBank, type Recipe, type RecipePart } from '../../world/workshop/core.js';
import { weld } from './Billet';
import { GearMaterial } from './GearMaterial';
import { GRAIN, GRAIN_TILE, type Grain } from './grain';
import { proudOf } from './harness';
import { makePart, Smith, type Made } from './parts';
import { joinBands } from './read';
import { gearRoom } from './room';
import { shadeContacts, type Shaded } from './shade';
import { glowByte, stuffOf, tintOf, type Stuff } from './stuff';

const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];
/** How strongly gear reflects its room. */
const ROOM_LIGHT = 0.6;

let material: GearMaterial | null = null;
let twoSided: GearMaterial | null = null;
/** The material every finished piece shares; `both`: drawn from both sides, for plate that has no back of its own (pauldrons). */
export function gearMaterial(both = false): GearMaterial {
  if (!material) {
    material = new GearMaterial();
    material.envMap = gearRoom();
    material.envMapIntensity = ROOM_LIGHT;
  }
  if (!both) return material;
  if (!twoSided) {
    twoSided = material.clone();
    twoSided.side = THREE.DoubleSide;
  }
  return twoSided;
}

/** Turned on a lathe: its polish runs round it, not along it. */
const TURNED = new Set(['cylinder', 'cone', 'sphere', 'tube', 'lathe']);
const byte = (x: number): number => Math.max(0, Math.min(255, Math.round(x * 255)));

type Look = Pick<RecipePart, 'mat' | 'tint' | 'name'>;
/** One stuff, ready to write into a shape's points. */
function readied(p: Look, s: Stuff, made: Made, shape: string): { tile: readonly [number, number]; lathe: boolean; tint: number[]; glow: number; stone: number; layer: number; metal: number; rough: number; deep: number; welded: number } {
  const grain: Grain = made.grain ?? s.grain;
  return {
    tile: GRAIN_TILE[grain],
    lathe: made.across ?? (grain === 'steel' && TURNED.has(shape)),
    tint: tintOf(p as RecipePart, s).map((x) => Math.min(255, Math.round(x * (made.tone ?? 1)))),
    glow: made.glow ?? s.glow,
    stone: s.stone ? 255 : 0,
    layer: GRAIN[grain],
    metal: byte(made.metal ?? s.metal),
    rough: byte(made.rough ?? s.rough),
    deep: byte(made.deep ?? s.deep),
    welded: byte(made.welded ?? s.welded),
  };
}

/** Give a part's shape its stuff (and its straps and studs theirs): the attributes GearMaterial reads. */
function dress(g: THREE.BufferGeometry, p: RecipePart, s: Stuff, made: Made, rarity: number): void {
  const n = g.attributes.position.count;
  const looks = [readied(p, s, made, p.shape)];
  if (made.second) looks.push(readied({ ...p, tint: made.second }, s, made, p.shape));
  for (const o of made.also ?? []) {
    const os = stuffOf(o as RecipePart, rarity);
    looks.push(os ? readied(o, os, {}, '') : looks[0]);
  }
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const of = g.attributes.kind as THREE.BufferAttribute;
  const edge = g.attributes.edge as THREE.BufferAttribute;
  const lit = g.attributes.glow as THREE.BufferAttribute;
  const tint = new Uint8Array(n * 4);
  const kind = new Uint8Array(n * 4);
  const wear = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const o = looks[of.getX(i)] ?? looks[0];
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(i, (o.lathe ? v : u) / o.tile[0], (o.lathe ? u : v) / o.tile[1]);
    const k = i * 4;
    const e = edge.getX(i);
    tint[k] = o.tint[0];
    tint[k + 1] = o.tint[1];
    tint[k + 2] = o.tint[2];
    tint[k + 3] = glowByte(o.glow + lit.getX(i) * 2.4);
    kind[k] = o.layer;
    kind[k + 1] = o.metal;
    kind[k + 2] = o.rough;
    kind[k + 3] = o.deep;
    wear[k] = byte(Math.max(0, e));
    wear[k + 1] = byte(e < 0 ? 1 + e * 0.7 : 1);
    wear[k + 2] = o.stone;
    wear[k + 3] = o.welded;
  }
  g.deleteAttribute('kind');
  g.deleteAttribute('edge');
  g.deleteAttribute('glow');
  g.setAttribute('gearTint', new THREE.BufferAttribute(tint, 4, true));
  g.setAttribute('gearKind', new THREE.BufferAttribute(kind, 4, true));
  g.setAttribute('gearWear', new THREE.BufferAttribute(wear, 4, true));
}

/** Turn each flat facet's shading a little its own way: struck glass is never as even as its shape. */
function tiltFacets(g: THREE.BufferGeometry, by: number, rnd: () => number): void {
  const N = g.attributes.normal;
  const index = g.index!;
  const done = new Set<number>();
  const n = new THREE.Vector3();
  const tilt = new THREE.Vector3();
  for (let t = 0; t < index.count; t += 3) {
    tilt.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(by * 2);
    for (let k = 0; k < 3; k++) {
      const i = index.getX(t + k);
      if (done.has(i)) continue;
      done.add(i);
      n.fromBufferAttribute(N, i).add(tilt).normalize();
      N.setXYZ(i, n.x, n.y, n.z);
    }
  }
}

/** Is a mesh one of ours (its stuff in its vertices)? */
export const isFinished = (o: THREE.Object3D): o is THREE.Mesh => Boolean((o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.attributes.gearKind);

/** A recipe, finished: one mesh per part, named, placed and boned as the generator's own build has them. */
export function finishRecipe(designed: Recipe, bank: MaterialBank): THREE.Group {
  const recipe = { ...designed, parts: joinBands(designed.parts) };
  const rarity = Math.max(0, RARITIES.indexOf(String((recipe as { meta?: { rarity?: unknown } }).meta?.rarity ?? 'common')));
  const smith = new Smith(recipe, rarity);
  const group = new THREE.Group();
  group.name = recipe.name;
  const shaded: Shaded[] = [];
  for (const p of recipe.parts) {
    const own = stuffOf(p, rarity);
    const made = own ? makePart(p, smith) : null;
    let mesh: THREE.Mesh;
    if (!own || !made) {
      // Glass, a cape's cloth, a printed face: the workshop's own.
      mesh = buildModel({ ...recipe, parts: [p] }, bank).children[0] as THREE.Mesh;
    } else {
      if (made.made.none || !made.billet.faces.length) continue;
      const g = made.billet.done(made.made.crease);
      if (made.made.facet) tiltFacets(g, made.made.facet, smith.rnd);
      const as = { ...p, mat: made.made.mat ?? p.mat, tint: made.made.tint ?? p.tint };
      dress(g, as, stuffOf(as, rarity) ?? own, made.made, rarity);
      mesh = new THREE.Mesh(g, gearMaterial());
      mesh.name = p.name;
      if (!made.made.world) {
        mesh.position.fromArray(p.pos);
        mesh.rotation.set(...(p.rot.map((x) => THREE.MathUtils.degToRad(x)) as [number, number, number]));
        mesh.scale.fromArray(p.scale);
      }
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.partId = p.id;
      // Steel plate hangs from the bones, not from the skin (WornArmour.ts, hangOf).
      if (own.metal > 0.5 && as.mat !== 'mail' && as.mat !== 'leather') mesh.userData.plate = true;
      const bone = (p as RecipePart & { bone?: string }).bone;
      if (bone) mesh.userData.bone = bone;
    }
    if (!made?.made.world) {
      const out = proudOf(p, smith);
      if (out) mesh.position.add(out);
    }
    mesh.updateMatrix();
    shaded.push({ geometry: mesh.geometry, matrix: mesh.matrix, wear: mesh.geometry.attributes.gearWear as THREE.BufferAttribute | undefined });
    group.add(mesh);
  }
  shadeContacts(shaded);
  return group;
}

/** The finished parts under a group as one mesh, and anything the workshop built as it merges its own. */
export function mergeFinished(group: THREE.Group): THREE.Group {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert();
  const mine: THREE.BufferGeometry[] = [];
  const rest = new THREE.Group();
  const m = new THREE.Matrix4();
  for (const o of [...group.children]) {
    if (isFinished(o)) {
      const g = o.geometry.clone();
      g.applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld));
      mine.push(g);
    } else rest.add(o.clone());
  }
  const out = rest.children.length ? optimizeForGame(rest) : new THREE.Group();
  out.name = group.name;
  if (mine.length) {
    const mesh = new THREE.Mesh(mergeGeometries(mine)!, gearMaterial());
    mesh.name = 'gear';
    mesh.castShadow = mesh.receiveShadow = true;
    out.add(mesh);
    out.children.unshift(out.children.pop()!);
  }
  return out;
}

/** Which of a shape's points shade as one: the same place, facing the same way (a seam in the grain, not a crease). */
export function shadeGroups(g: THREE.BufferGeometry): Uint32Array {
  const P = g.attributes.position;
  const N = g.attributes.normal;
  const at = weld(P.array, P.count, 1e-5);
  const first = new Map<number, number[]>();
  const id = new Uint32Array(P.count);
  for (let i = 0; i < P.count; i++) {
    const list = first.get(at[i]);
    let k = i;
    if (list) {
      for (const j of list)
        if (N.getX(i) * N.getX(j) + N.getY(i) * N.getY(j) + N.getZ(i) * N.getZ(j) > 0.985) {
          k = j;
          break;
        }
      if (k === i) list.push(i);
    } else first.set(at[i], [i]);
    id[i] = k;
  }
  return id;
}

/** Work out a reshaped piece's shading again, its creases and its smooth runs as they were (shadeGroups, from before). */
export function reshade(g: THREE.BufferGeometry, groups: Uint32Array): void {
  const P = g.attributes.position;
  const index = g.index!;
  const sum = new Float32Array(P.count * 3);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let t = 0; t < index.count; t += 3) {
    const i = index.getX(t);
    const j = index.getX(t + 1);
    const k = index.getX(t + 2);
    a.fromBufferAttribute(P, i);
    b.fromBufferAttribute(P, j).sub(a);
    c.fromBufferAttribute(P, k).sub(a);
    b.cross(c);
    for (const v of [groups[i], groups[j], groups[k]]) {
      sum[v * 3] += b.x;
      sum[v * 3 + 1] += b.y;
      sum[v * 3 + 2] += b.z;
    }
  }
  const N = g.attributes.normal;
  for (let i = 0; i < P.count; i++) {
    const v = groups[i] * 3;
    const l = Math.hypot(sum[v], sum[v + 1], sum[v + 2]);
    if (l > 1e-20) N.setXYZ(i, sum[v] / l, sum[v + 1] / l, sum[v + 2] / l);
  }
  N.needsUpdate = true;
}
