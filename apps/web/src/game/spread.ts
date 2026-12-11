/**
 * Skills that hit several (combat.ts `spread`, Neal's combat pass of 10 Dec 2026): whom a volley's arrows go at, whom a
 * burst catches, and where a chain jumps. Pure picks: the game looses the shots and lands the hits, and the world server
 * checks each hit against the same count and reach (worldRoom.ts spreadAllows).
 */
import { dist2, type Vec2 } from '@alloy/game-rules';

export interface SpreadFoe {
  pos2: Vec2;
  alive: boolean;
  radius: number;
}

/** A volley's targets: the aimed one first, then the others nearest it; arrows left over go at the first again. */
export function volleyTargets<T extends SpreadFoe>(first: T, others: readonly T[], n: number): T[] {
  const rest = others.filter((e) => e !== first && e.alive).sort((a, b) => dist2(a.pos2, first.pos2) - dist2(b.pos2, first.pos2));
  const out = [first, ...rest.slice(0, Math.max(0, n - 1))];
  while (out.length < n) out.push(first);
  return out;
}

/** Whom a burst catches: everyone alive within `reach` of where it came down, nearest first, `n` at most. */
export function burstTargets<T extends SpreadFoe>(at: Vec2, all: readonly T[], n: number, reach: number): T[] {
  return all
    .filter((e) => e.alive && dist2(e.pos2, at) <= reach + e.radius)
    .sort((a, b) => dist2(a.pos2, at) - dist2(b.pos2, at))
    .slice(0, Math.max(0, n));
}

/** Where a chain jumps: from the one it struck to the nearest not yet struck within `reach` of it, and on, `n` in all. */
export function chainTargets<T extends SpreadFoe>(first: T, all: readonly T[], n: number, reach: number): T[] {
  const out = [first];
  while (out.length < n) {
    const from = out[out.length - 1];
    let best: T | null = null;
    let bestD = Infinity;
    for (const e of all) {
      if (!e.alive || out.includes(e)) continue;
      const d = dist2(e.pos2, from.pos2);
      if (d <= reach + e.radius && d < bestD) {
        bestD = d;
        best = e;
      }
    }
    if (!best) break;
    out.push(best);
  }
  return out;
}
