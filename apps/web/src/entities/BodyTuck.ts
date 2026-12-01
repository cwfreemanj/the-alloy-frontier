/**
 * Tucking the body in under worn armour (docs/armour-lab.md). Thin armour over bare skin lets the skin show through
 * wherever the two nearly touch (and they move a little differently). Games solve this by hiding or shrinking the
 * body under each worn piece. This shrinks: the skin under each equipped slot is pulled inward along its normals,
 * so the armour always sits outside it, and where a piece doesn't fully cover, the body is still there (cutting
 * holes would show through).
 *
 * Each character gets its own copy of its body mesh the first time (the loaded model is shared), and the original
 * shape is kept, so tucking again with fewer pieces puts the rest back.
 */
import * as THREE from 'three';
import type { CharacterBody } from './models/Characters';
import { BodySkin } from './ArmourSkin';

/** The body under each armour slot, by bone name (a name ending in * covers every bone that starts with it). */
export const COVERS: Record<string, string[]> = {
  chest: ['Spine', 'Spine1', 'Spine2'],
  pauldrons: ['LeftShoulder', 'RightShoulder'],
  bracers: ['LeftForeArm', 'RightForeArm'],
  gloves: ['LeftHand*', 'RightHand*'],
  legs: ['Hips', 'LeftUpLeg', 'RightUpLeg'],
  greaves: ['LeftLeg', 'RightLeg'],
  boots: ['LeftFoot', 'LeftToe*', 'RightFoot', 'RightToe*'],
};

/** How far (m) the body is pulled in under armour. */
export const TUCK_DEPTH = 0.025;

const originals = new WeakMap<THREE.BufferGeometry, Float32Array>();

/** The bones covered by these worn slots. */
export function coveredBones(slots: Iterable<string>): string[] {
  const out: string[] = [];
  for (const s of slots) out.push(...(COVERS[s] ?? []));
  return out;
}

/** Pull the body in under these bones (an empty list puts it back as it was). Returns how many vertices moved. */
export function tuckBody(body: CharacterBody, bones: string[], depth = TUCK_DEPTH): number {
  const skin = BodySkin.of(body);
  if (!skin) return 0;
  const exact = new Set(bones.filter((b) => !b.endsWith('*')));
  const prefixes = bones.filter((b) => b.endsWith('*')).map((b) => b.slice(0, -1));
  const covered = (name: string) => exact.has(name) || prefixes.some((p) => name.startsWith(p));
  let moved = 0;
  body.root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    // This character's own copy of the shape, with the original kept.
    if (!originals.has(mesh.geometry)) {
      mesh.geometry = mesh.geometry.clone();
      originals.set(mesh.geometry, Float32Array.from(mesh.geometry.getAttribute('position').array as Float32Array));
    }
    const g = mesh.geometry;
    const orig = originals.get(g)!;
    const P = g.getAttribute('position') as THREE.BufferAttribute;
    const N = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
    const I = g.getAttribute('skinIndex');
    const W = g.getAttribute('skinWeight');
    if (!N || !I || !W) return;
    const names = mesh.skeleton.bones.map((b) => b.name.replace(/^mixamorig:?/, ''));
    // Metres -> this mesh's geometry units (bind space is f units per metre; the bind matrix may scale).
    const bindScale = new THREE.Vector3().setFromMatrixColumn(mesh.bindMatrix, 0).length() || 1;
    const d = (depth * skin.f) / bindScale;
    const arr = P.array as Float32Array;
    for (let i = 0; i < P.count; i++) {
      let best = 0;
      for (let k = 1; k < 4; k++) if (W.getComponent(i, k) > W.getComponent(i, best)) best = k;
      const tuck = covered(names[I.getComponent(i, best)] ?? '');
      arr[i * 3] = orig[i * 3] - (tuck ? N.getX(i) * d : 0);
      arr[i * 3 + 1] = orig[i * 3 + 1] - (tuck ? N.getY(i) * d : 0);
      arr[i * 3 + 2] = orig[i * 3 + 2] - (tuck ? N.getZ(i) * d : 0);
      if (tuck) moved++;
    }
    P.needsUpdate = true;
  });
  return moved;
}
