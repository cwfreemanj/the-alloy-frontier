/**
 * Which way a blow goes as its attack starts (Game.aimAttack): at the best enemy near where the player means to strike.
 * Moving, that's the way they move. Standing still, it's the way they look, as it already was for a shot; failing anyone
 * there, the way their body faces. A body can face well away from what its player is looking at (after a roll, say), and
 * a close skill then went off to the side (playtest, 11 Dec 2026).
 */
import { angleDelta, dist2, yawTo, type Vec2 } from '@alloy/game-rules';

/** How far off the way they mean an enemy can be and still be turned to (radians). */
export const AIM_SPREAD = 1.3;

export interface AimMark {
  pos: Vec2;
  radius: number;
}

/** The bearing to strike along. `moving`: the way they're moving, or null standing still. */
export function blowYaw(from: Vec2, moving: number | null, looking: number, facing: number, marks: readonly AimMark[], range: number): number {
  const ways = moving !== null ? [moving] : [looking, facing];
  for (const way of ways) {
    let best: AimMark | null = null;
    let bestScore = Infinity;
    for (const m of marks) {
      const d = dist2(from, m.pos);
      if (d > range + m.radius) continue;
      const off = Math.abs(angleDelta(way, yawTo(from, m.pos)));
      if (off > AIM_SPREAD) continue;
      const score = d + off * 3;
      if (score < bestScore) {
        bestScore = score;
        best = m;
      }
    }
    if (best) return yawTo(from, best.pos);
  }
  return ways[0];
}
