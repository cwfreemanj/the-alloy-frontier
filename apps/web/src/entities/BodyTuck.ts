/**
 * Tucking the body in under worn armour (docs/armour-lab.md). Thin armour over bare skin lets the skin show through
 * wherever the two nearly touch (and they move a little differently). Games solve this by hiding or shrinking the
 * body under each worn piece. This shrinks: skin under a worn piece is pulled inward along its normals, so the
 * armour always sits outside it, and where a piece doesn't fully cover, the body is still there (cutting holes
 * would show through).
 *
 * "Under a piece" is the space the piece's parts take up in the rest pose (their boxes, which WornArmour records),
 * not a list of bones: skin often belongs to a neighbouring bone (the chest's top to the collarbones, the ankle to
 * the shin), and a piece may cover only part of a bone (a boot's shaft). The tuck fades out over a short distance
 * outside each box, so there's no step in the skin at a piece's edge.
 *
 * Each character gets its own copy of its body mesh the first time (the loaded model is shared), and the original
 * shape is kept, so tucking again with fewer pieces puts the rest back.
 */
import * as THREE from 'three';
import type { CharacterBody } from './models/Characters';
import { BodySkin } from './ArmourSkin';

/** How far (m) the body is pulled in under armour. */
export const TUCK_DEPTH = 0.025;
/** Over how far (m) outside a piece the tuck fades out. */
export const TUCK_FEATHER = 0.015;

const originals = new WeakMap<THREE.BufferGeometry, Float32Array>();

/** The spaces worn pieces cover (rest pose, metres), from what WornArmour.wearPiece returned. */
export function coversOf(pieces: Iterable<THREE.Object3D>): THREE.Box3[] {
  const out: THREE.Box3[] = [];
  for (const p of pieces) if (p.userData.covers instanceof THREE.Box3) out.push(p.userData.covers);
  return out;
}

/** Pull the body in under these spaces (an empty list puts it back as it was). Returns how many vertices moved. */
export function tuckBody(body: CharacterBody, covers: THREE.Box3[], depth = TUCK_DEPTH): number {
  const skin = BodySkin.of(body);
  if (!skin) return 0;
  let moved = 0;
  const v = new THREE.Vector3();
  body.root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    // The body's own skin only: worn armour is skinned to the same skeleton, and tucking it too pulled each piece
    // back into the body it was meant to cover.
    if (!mesh.isSkinnedMesh || mesh.userData.worn) return;
    // This character's own copy of the shape, with the original kept.
    // The models store positions compressed (normalised integers, sometimes interleaved): read them through the
    // attribute (which decodes them) into plain floats, or the tuck moves raw integers by metres, i.e. not at all.
    if (!originals.has(mesh.geometry)) {
      mesh.geometry = mesh.geometry.clone();
      const src = mesh.geometry.getAttribute('position');
      const pos = new Float32Array(src.count * 3);
      for (let i = 0; i < src.count; i++) pos.set([src.getX(i), src.getY(i), src.getZ(i)], i * 3);
      mesh.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      originals.set(mesh.geometry, Float32Array.from(pos));
    }
    const g = mesh.geometry;
    const orig = originals.get(g)!;
    const P = g.getAttribute('position') as THREE.BufferAttribute;
    const N = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
    if (!N) return;
    // Metres -> this mesh's geometry units (bind space is f units per metre; the bind matrix may scale).
    const bindScale = new THREE.Vector3().setFromMatrixColumn(mesh.bindMatrix, 0).length() || 1;
    const d = (depth * skin.f) / bindScale;
    const arr = P.array as Float32Array;
    for (let i = 0; i < P.count; i++) {
      let k = 0;
      if (covers.length) {
        // Where this vertex is in the rest pose, in metres (the space the covers were measured in).
        v.set(orig[i * 3], orig[i * 3 + 1], orig[i * 3 + 2]).applyMatrix4(mesh.bindMatrix).divideScalar(skin.f);
        for (const c of covers) {
          k = Math.max(k, 1 - c.distanceToPoint(v) / TUCK_FEATHER);
          if (k >= 1) break;
        }
      }
      arr[i * 3] = orig[i * 3] - N.getX(i) * d * k;
      arr[i * 3 + 1] = orig[i * 3 + 1] - N.getY(i) * d * k;
      arr[i * 3 + 2] = orig[i * 3 + 2] - N.getZ(i) * d * k;
      if (k > 0) moved++;
    }
    P.needsUpdate = true;
  });
  return moved;
}
