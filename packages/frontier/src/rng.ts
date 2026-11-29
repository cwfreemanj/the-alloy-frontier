/**
 * The workshop's seeded hash and generator, ported exactly so the same seed gives the same plan and blueprints
 * in the workshop preview and in the game.
 */
export function hashSeed(s: string): number {
  let h = 2166136261;
  for (const c of String(s)) {
    h ^= c.codePointAt(0) ?? 0;
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export type Rand = () => number;
export function rng(seed: string): Rand {
  let a = hashSeed(seed);
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export function pickW<T>(R: Rand, entries: [T, number][]): T {
  let t = R() * entries.reduce((s, [, w]) => s + w, 0);
  for (const [k, w] of entries) if ((t -= w) <= 0) return k;
  return entries[entries.length - 1][0];
}
export const pick = <T>(R: Rand, a: readonly T[]): T => a[Math.floor(R() * a.length) % a.length];
export const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
