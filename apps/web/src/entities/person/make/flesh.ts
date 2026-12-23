/** The mannequin's own body, read once: where every point of it is at rest, the bones it hangs from, and its faces. */
import * as THREE from 'three';
import { restPlacer, type BodySkin } from '../../ArmourSkin';
import type { CharacterBody } from '../../models/Characters';
import type { Weights } from './cloth';

const plain = (name: string): string => name.replace(/^mixamorig:?/, '');

export interface Flesh {
  at: Float32Array;
  tris: Uint32Array;
  weights: Weights;
  /** The bone each point follows most, by its place in `weights.bones`. */
  main: Uint8Array;
}

export function fleshOf(body: CharacterBody, skin: BodySkin): Flesh {
  const bones = skin.target.skeleton.bones.map((b) => plain(b.name));
  const at: number[] = [];
  const tris: number[] = [];
  const main: number[] = [];
  const rows: Float32Array[] = [];
  const v = new THREE.Vector3();
  body.root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || mesh.userData.worn) return;
    const place = restPlacer(skin.target, mesh, skin.f);
    const index = mesh.geometry.index;
    if (!place || !index) return;
    const from = at.length / 3;
    const slot = mesh.skeleton.bones.map((b) => bones.indexOf(plain(b.name)));
    const n = mesh.geometry.attributes.position.count;
    const I = mesh.geometry.getAttribute('skinIndex');
    const W = mesh.geometry.getAttribute('skinWeight');
    const w = new Float32Array(n * bones.length);
    for (let i = 0; i < n; i++) {
      place(i, v);
      at.push(v.x, v.y, v.z);
      let best = 0;
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        sum += W.getComponent(i, k);
        if (W.getComponent(i, k) > W.getComponent(i, best)) best = k;
      }
      for (let k = 0; k < 4; k++) w[i * bones.length + slot[I.getComponent(i, k)]] += W.getComponent(i, k) / (sum || 1);
      main.push(slot[I.getComponent(i, best)]);
    }
    rows.push(w);
    for (let i = 0; i < index.count; i++) tris.push(from + index.getX(i));
  });
  const w = new Float32Array(rows.reduce((s, r) => s + r.length, 0));
  let o = 0;
  for (const r of rows) (w.set(r, o), (o += r.length));
  return { at: Float32Array.from(at), tris: Uint32Array.from(tris), weights: { bones, w }, main: Uint8Array.from(main) };
}

/** Faces as nine numbers each (solid.ts), only those whose first corner passes. */
export function facesOf(at: Float32Array, tris: ArrayLike<number>, keep: (corner: number) => boolean = () => true): Float32Array {
  const out: number[] = [];
  for (let t = 0; t < tris.length; t += 3) {
    if (!keep(tris[t])) continue;
    for (let k = 0; k < 3; k++) out.push(at[tris[t + k] * 3], at[tris[t + k] * 3 + 1], at[tris[t + k] * 3 + 2]);
  }
  return Float32Array.from(out);
}
/** A net's faces, two to a square. */
export function halves(quads: ArrayLike<number>): number[] {
  const out: number[] = [];
  for (let q = 0; q < quads.length; q += 4) out.push(quads[q], quads[q + 1], quads[q + 2], quads[q], quads[q + 2], quads[q + 3]);
  return out;
}
export function joinFaces(...all: Float32Array[]): Float32Array {
  const out = new Float32Array(all.reduce((s, a) => s + a.length, 0));
  let o = 0;
  for (const a of all) (out.set(a, o), (o += a.length));
  return out;
}
