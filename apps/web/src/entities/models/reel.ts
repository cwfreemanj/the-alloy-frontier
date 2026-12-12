/**
 * How long a swing of it takes, there and back. Chosen so that the staggers there are (half a second from thunder, 1.3 s
 * from blows, 1.6 s for an elite, 2.3 s after a broken guard) all end near upright, and the next clip has little to blend.
 */
const SWAY_SECONDS = 0.85;

/**
 * Where in its stagger clip an enemy is, `t` seconds into the stagger. The rules decide how long it's stunned, and that's
 * often longer than the clip: played once, the clip left the enemy standing still, as if it had come round, while it was
 * still open to every blow (Neal, 12 Dec 2026). So it plays to where it's most rocked back (`most`), then sways between
 * there and where it's half of that (`half`, on either side of it in the clip), less each time, until the rules end it and
 * the next clip brings it upright.
 */
export function reelTime(t: number, [most, half]: readonly [number, number]): number {
  if (!(t > most)) return Math.max(0, t || 0);
  const s = t - most;
  const back = (0.5 + 0.5 * Math.cos((s / SWAY_SECONDS) * Math.PI * 2)) * Math.max(0.45, 1 - 0.35 * s);
  return half + (most - half) * back;
}
