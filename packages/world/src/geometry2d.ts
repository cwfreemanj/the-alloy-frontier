import type { Vec2 } from '@alloy/game-rules';

/**
 * How far (dx, dz) reaches. `Math.hypot` guards against numbers far bigger than any map, and is fifteen times slower for
 * it: the world is laid out from millions of these, and that was over a second of every start.
 */
export const distXZ = (dx: number, dz: number): number => Math.sqrt(dx * dx + dz * dz);

/** Distance from a point to a segment on the ground plane. */
export function distToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  let t = len2 > 0 ? ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return distXZ(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
}
