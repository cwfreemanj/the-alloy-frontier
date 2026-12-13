/**
 * Still things made of many small meshes, drawn as a few (docs/perf/2026-12-13-loading-and-frame-rate.md).
 *
 * A mesh costs the processor about the same whatever its size, and twice over, since it's drawn again for its shadow: the
 * forge's hundred boxes took as long to hand to the graphics card as a hundred trees. So meshes that stand still and share
 * a material become one, and their shadows are cast by one more, which only the sun sees. The picture is the same: the
 * same triangles, in the same places, with the same materials.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** The layer of what only casts a shadow: the sun's shadow camera looks at it (EmberholdWorld), the player's doesn't. */
export const SHADOW_LAYER = 1;

/** One mesh to bake: where it stands is in the space of what it's baked into. */
export interface Piece {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  matrix: THREE.Matrix4;
  cast: boolean;
  receive: boolean;
}

const LOOK = ['position', 'normal', 'uv', 'color'];

/** A copy of a piece's geometry in its place, with only these attributes. */
function inPlace(p: Piece, names: string[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const n of names) g.setAttribute(n, p.geometry.getAttribute(n).clone() as THREE.BufferAttribute);
  g.setIndex(p.geometry.index ? p.geometry.index.clone() : Array.from({ length: g.getAttribute('position').count }, (_, i) => i));
  return g.applyMatrix4(p.matrix);
}

/** Its shadow has holes cut by its picture (leaves), so it has to cast its own. */
const cutOut = (m: THREE.Material): boolean => m.alphaTest > 0 || !!(m as THREE.MeshStandardMaterial).alphaMap;

const shades = new Map<THREE.Side, THREE.Material>();
/** A mesh that only casts the shadows of these shapes. Which side of a wall casts matters, so each kind has its own. */
function shadowMesh(side: THREE.Side, shapes: THREE.BufferGeometry[]): THREE.Mesh {
  let m = shades.get(side);
  if (!m) shades.set(side, (m = new THREE.MeshBasicMaterial({ side })));
  const mesh = new THREE.Mesh(mergeGeometries(shapes), m);
  mesh.name = 'shadows';
  mesh.castShadow = true;
  mesh.layers.set(SHADOW_LAYER);
  return mesh;
}

const push = <K, V>(map: Map<K, V[]>, k: K, v: V): void => void (map.get(k)?.push(v) ?? map.set(k, [v]));

/** The meshes that draw these pieces: one for each material, and one for the shadows. */
export function bake(pieces: Piece[]): THREE.Mesh[] {
  const looks = new Map<string, Piece[]>();
  const shadows = new Map<THREE.Side, THREE.BufferGeometry[]>();
  for (const p of pieces) {
    const own = p.cast && cutOut(p.material);
    push(looks, `${p.material.uuid}|${p.receive}|${own}|${LOOK.filter((n) => p.geometry.hasAttribute(n))}`, p);
    if (p.cast && !own) push(shadows, p.material.side, inPlace(p, ['position']));
  }
  const out: THREE.Mesh[] = [];
  for (const list of looks.values()) {
    const { material, receive, cast, geometry } = list[0];
    const names = LOOK.filter((n) => geometry.hasAttribute(n));
    const mesh = new THREE.Mesh(mergeGeometries(list.map((p) => inPlace(p, names))), material);
    mesh.name = material.name;
    mesh.receiveShadow = receive;
    mesh.castShadow = cast && cutOut(material);
    out.push(mesh);
  }
  for (const [side, shapes] of shadows) out.push(shadowMesh(side, shapes));
  return out;
}

/** Can it be baked? Not what's see-through (drawn farthest first, one by one), or has something of its own hung on it. */
function bakeable(o: THREE.Object3D): o is THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
  const m = o as THREE.Mesh;
  if (!m.isMesh || !m.visible || (m as THREE.InstancedMesh).isInstancedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh) return false;
  return m.children.length === 0 && !Array.isArray(m.material) && !m.material.transparent && m.renderOrder === 0 && m.layers.mask === 1;
}

/** Bake the still meshes under `root`, where they stand. `skip`: what moves, or comes and goes on its own, and all under it. */
export function bakeGroup(root: THREE.Object3D, skip: ReadonlySet<THREE.Object3D> = new Set()): void {
  root.updateWorldMatrix(true, true);
  const back = root.matrixWorld.clone().invert();
  const pieces: Piece[] = [];
  const gone: THREE.Object3D[] = [];
  const walk = (o: THREE.Object3D): void => {
    if (skip.has(o)) return;
    if (bakeable(o)) {
      pieces.push({ geometry: o.geometry, material: o.material, matrix: back.clone().multiply(o.matrixWorld), cast: o.castShadow, receive: o.receiveShadow });
      gone.push(o);
    }
    for (const c of o.children) walk(c);
  };
  for (const c of root.children) walk(c);
  for (const o of gone) o.removeFromParent();
  root.add(...bake(pieces));
}

/** Let one mesh cast the shadows of all the meshes right under `group`, for something already baked by material. */
export function oneShadow(group: THREE.Object3D): void {
  const shadows = new Map<THREE.Side, THREE.BufferGeometry[]>();
  for (const o of group.children) {
    if (!bakeable(o) || !o.castShadow || cutOut(o.material)) continue;
    o.updateMatrix();
    push(shadows, o.material.side, inPlace({ geometry: o.geometry, material: o.material, matrix: o.matrix, cast: true, receive: false }, ['position']));
    o.castShadow = false;
  }
  for (const [side, shapes] of shadows) group.add(shadowMesh(side, shapes));
}
