/** Reading a forge recipe's parts (docs/gear-finish.md): sizes, outlines, and where a part stands. */
import * as THREE from 'three';
import type { RecipePart } from '../../world/workshop/core.js';
import { MANNEQUIN } from '../../world/workshop/equipment.js';

export const num = (p: RecipePart, k: string, d = 0): number => (typeof p.params[k] === 'number' ? p.params[k] : d);
/** A part's outline or path (its params hold numbers, and `pts`). */
export const ptsOf = (p: RecipePart): number[][] => (Array.isArray((p.params as unknown as { pts?: unknown }).pts) ? (p.params as unknown as { pts: number[][] }).pts : []);
export const boneOf = (p: RecipePart): string => (p as RecipePart & { bone?: string }).bone ?? '';

/** Where a part stands in its recipe. */
export function placeOf(p: RecipePart): THREE.Matrix4 {
  const [x, y, z] = p.rot.map((r) => THREE.MathUtils.degToRad(r));
  return new THREE.Matrix4().compose(new THREE.Vector3().fromArray(p.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)), new THREE.Vector3().fromArray(p.scale));
}

/**
 * The workshop cuts each torso loft into a band per spine bone (equipment.js, splitTorso): each starts 22 mm below its
 * cut, ends 6 mm above the next, and stands a hair prouder than the one below. A breastplate in four hoops: this joins
 * them into the one loft they were.
 */
export function joinBands(parts: RecipePart[]): RecipePart[] {
  const bones = MANNEQUIN.bones as Record<string, [number, number, number]>;
  const cuts = ['Spine', 'Spine1', 'Spine2'].map((b) => bones[b][1]);
  const near = (a: number, b: number): boolean => Math.abs(a - b) < 2e-4;
  const out: RecipePart[] = [];
  let open: { part: RecipePart; bands: number } | null = null;
  for (const p of parts) {
    const pts = p.shape === 'loft' ? ptsOf(p) : [];
    const last = open && ptsOf(open.part);
    if (open && last && pts.length && p.name === open.part.name && p.mat === open.part.mat && cuts.some((c) => near(last[last.length - 1][0], c + 0.006) && near(pts[0][0], c - 0.022))) {
      const proud = open.bands++ * 0.0008;
      const all = [...last, ...pts.map((r) => r.map((x, k) => (k > 2 ? x - proud : x)))].sort((a, b) => a[0] - b[0]);
      (open.part.params as unknown as { pts: number[][] }).pts = all.filter((r, i) => i === 0 || r[0] - all[i - 1][0] > 0.004 || i === all.length - 1);
      continue;
    }
    open = pts.length ? { part: { ...p, params: { ...p.params, pts: pts.map((r) => [...r]) } } as unknown as RecipePart, bands: 1 } : null;
    out.push(open ? open.part : p);
  }
  return out;
}
