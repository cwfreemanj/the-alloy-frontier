/** What both loaders of skinned models (Characters.ts, Creatures.ts) do to a model once, as it's loaded. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Bone numbers as floats. Files keep them as bytes, and then Windows' graphics layer builds a second shader at the
 * first draw, to turn them into numbers: a twentieth of a second each, in the middle of the first frame
 * (docs/perf/2026-12-13-loading-and-frame-rate.md).
 */
function floatBoneNumbers(g: THREE.BufferGeometry): void {
  const I = g.getAttribute('skinIndex');
  if (!I || I.array instanceof Float32Array) return;
  const out = new Float32Array(I.count * 4);
  for (let i = 0; i < I.count; i++) {
    out[i * 4] = I.getX(i);
    out[i * 4 + 1] = I.getY(i);
    out[i * 4 + 2] = I.getZ(i);
    out[i * 4 + 3] = I.getW(i);
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(out, 4));
}

/**
 * The pieces of a body that share a material and a skeleton, as one mesh: each is drawn on its own otherwise, and again
 * for its shadow (the Scavenger came in nine).
 */
function joinPieces(scene: THREE.Object3D): void {
  const kin = new Map<string, THREE.SkinnedMesh[]>();
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh || m.children.length || Array.isArray(m.material) || m.material.transparent) return;
    const k = `${m.material.uuid}|${m.skeleton.bones.map((b) => b.id)}|${Object.keys(m.geometry.attributes).sort()}`;
    kin.set(k, [...(kin.get(k) ?? []), m]);
  });
  for (const [first, ...rest] of kin.values()) {
    if (!rest.length) continue;
    const joined = mergeGeometries([first, ...rest].map((m) => inBindSpaceOf(first, m)));
    if (!joined) continue;
    first.geometry = joined;
    for (const m of rest) m.removeFromParent();
  }
}

/**
 * A piece's shape in the units of another's. Each file's piece was packed into its own box, and its skeleton's rest
 * matrices unpack it: the difference between two pieces' is the same at every bone.
 */
function inBindSpaceOf(first: THREE.SkinnedMesh, m: THREE.SkinnedMesh): THREE.BufferGeometry {
  const g = m.geometry.clone();
  for (const name of ['position', 'normal']) {
    const a = g.getAttribute(name);
    const out = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) out.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3);
    g.setAttribute(name, new THREE.BufferAttribute(out, 3));
  }
  return g.applyMatrix4(first.skeleton.boneInverses[0].clone().invert().multiply(m.skeleton.boneInverses[0]));
}

/** The handles an animator moved the model by, left in the file quite see-through (the Puckfist's): nothing to draw. */
function dropHandles(scene: THREE.Object3D): void {
  const handles: THREE.Object3D[] = [];
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (m && !Array.isArray(m) && m.transparent && m.opacity === 0) handles.push(o);
  });
  for (const h of handles) h.removeFromParent();
}

/**
 * Ready a loaded model: it casts shadows, and it isn't drawn when it's out of view. The bounds of a skinned mesh don't
 * follow its animation, so it's given a ball that holds the body in any pose: `centre` and `radius` in the scene's own
 * units. (Without one, every enemy of the first areas was drawn twice a frame, wherever one looked.) Copies of the
 * model share it. `whole`: keep its pieces apart (the base bodies, whose joints have a colour of their own).
 */
export function readySkins(scene: THREE.Object3D, centre: THREE.Vector3, radius: number, whole = false): void {
  dropHandles(scene);
  if (!whole) joinPieces(scene);
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    m.castShadow = true;
    if (!m.isSkinnedMesh) return;
    floatBoneNumbers(m.geometry);
    m.boundingSphere = new THREE.Sphere(centre.clone(), radius).applyMatrix4(m.matrixWorld.clone().invert());
  });
}
