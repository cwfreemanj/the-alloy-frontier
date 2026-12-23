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
import { BodySkin, restPlacer } from './ArmourSkin';

/** How far (m) the body is pulled in under armour. */
export const TUCK_DEPTH = 0.025;
/** Over how far (m) outside a piece the tuck fades out. */
export const TUCK_FEATHER = 0.015;
/**
 * The most skin is pulled in, as a share of how far it is from its bone (the line from the bone to its child). A
 * finger is about 1 cm thick: pulled in the full depth, its top went through the bone and out of the underside,
 * between a glove's finger pieces.
 */
export const TUCK_ROOM = 0.5;

const originals = new WeakMap<THREE.BufferGeometry, Float32Array>();
/** Each body mesh's vertices in the rest pose, in metres (where the covers are measured). */
const restPositions = new WeakMap<THREE.BufferGeometry, Float32Array>();
/** How far (m) each vertex is from its main bone's line: it is never pulled in further than a share of that. */
const rooms = new WeakMap<THREE.BufferGeometry, Float32Array>();

/** Each vertex's distance (m, rest pose) from the line of the bone with the most weight on it. */
function roomOf(skin: BodySkin, mesh: THREE.SkinnedMesh, rest: Float32Array): Float32Array {
  const sk = skin.target.skeleton;
  const restOf = (i: number): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[i].clone().invert()).divideScalar(skin.f);
  const lines = sk.bones.map((b, i) => {
    const child = b.children.find((c) => (c as THREE.Bone).isBone) as THREE.Bone | undefined;
    const ci = child ? sk.bones.indexOf(child) : -1;
    const a = restOf(i);
    return new THREE.Line3(a, ci >= 0 ? restOf(ci) : a.clone());
  });
  const toTarget = mesh.skeleton.bones.map((b) => skin.boneIndex(b.name.replace(/^mixamorig:?/, '')));
  const I = mesh.geometry.getAttribute('skinIndex');
  const W = mesh.geometry.getAttribute('skinWeight');
  const out = new Float32Array(rest.length / 3).fill(Infinity);
  if (!I || !W) return out;
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < out.length; i++) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (W.getComponent(i, k) > W.getComponent(i, best)) best = k;
    const t = toTarget[I.getComponent(i, best)];
    if (t === undefined || t < 0) continue;
    lines[t].closestPointToPoint(v.set(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]), true, c);
    out[i] = v.distanceTo(c);
  }
  return out;
}

/** The spaces worn pieces cover (rest pose, metres), from what WornArmour.wearPiece returned. */
export function coversOf(pieces: Iterable<THREE.Object3D>): THREE.Box3[] {
  const out: THREE.Box3[] = [];
  for (const p of pieces) for (const c of [p.userData.covers].flat()) if (c instanceof THREE.Box3) out.push(c);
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
    // back into the body it was meant to cover. A smith's mannequin isn't drawn, and their clothes are drawn in by their
    // own rule (person/index.ts).
    if (!mesh.isSkinnedMesh || mesh.userData.worn || !mesh.visible) return;
    // This character's own copy of the shape, with the original kept.
    // The models store positions compressed (normalised integers, sometimes interleaved): read them through the
    // attribute (which decodes them) into plain floats, or the tuck moves raw integers by metres, i.e. not at all.
    if (!originals.has(mesh.geometry)) {
      // Where each vertex is in the rest pose, in metres: through its own bind pose (the joint pieces were bound in
      // a slightly different pose from the surface; see ArmourSkin.restPlacer).
      const place = restPlacer(skin.target, mesh, skin.f);
      const n = mesh.geometry.getAttribute('position').count;
      const rest = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        if (place) place(i, v);
        else v.fromBufferAttribute(mesh.geometry.getAttribute('position'), i).applyMatrix4(mesh.bindMatrix).divideScalar(skin.f);
        rest.set([v.x, v.y, v.z], i * 3);
      }
      mesh.geometry = mesh.geometry.clone();
      const src = mesh.geometry.getAttribute('position');
      const pos = new Float32Array(src.count * 3);
      for (let i = 0; i < src.count; i++) pos.set([src.getX(i), src.getY(i), src.getZ(i)], i * 3);
      mesh.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      originals.set(mesh.geometry, Float32Array.from(pos));
      restPositions.set(mesh.geometry, rest);
      rooms.set(mesh.geometry, roomOf(skin, mesh, rest));
    }
    const g = mesh.geometry;
    const orig = originals.get(g)!;
    const rest = restPositions.get(g)!;
    const room = rooms.get(g)!;
    const P = g.getAttribute('position') as THREE.BufferAttribute;
    const N = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
    if (!N) return;
    // Metres -> this mesh's geometry units (bind space is f units per metre; the bind matrix may scale).
    const bindScale = new THREE.Vector3().setFromMatrixColumn(mesh.bindMatrix, 0).length() || 1;
    const units = skin.f / bindScale;
    const arr = P.array as Float32Array;
    for (let i = 0; i < P.count; i++) {
      let k = 0;
      if (covers.length) {
        // Where this vertex is in the rest pose, in metres (the space the covers were measured in).
        v.set(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]);
        for (const c of covers) {
          k = Math.max(k, 1 - c.distanceToPoint(v) / TUCK_FEATHER);
          if (k >= 1) break;
        }
      }
      // Never further than a share of the way to the bone (a finger is thinner than the depth).
      const d = Math.min(depth, room[i] * TUCK_ROOM) * units;
      arr[i * 3] = orig[i * 3] - N.getX(i) * d * k;
      arr[i * 3 + 1] = orig[i * 3 + 1] - N.getY(i) * d * k;
      arr[i * 3 + 2] = orig[i * 3 + 2] - N.getZ(i) * d * k;
      if (k > 0) moved++;
    }
    P.needsUpdate = true;
  });
  return moved;
}
