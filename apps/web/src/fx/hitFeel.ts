/**
 * How a hit feels (roadmap section 7, combat feel): how long the game freezes on impact (hit-stop) and how hard the
 * camera shakes, from the weapon's weight and what the hit did. One place to tune it, and tested
 * (apps/web/test/hit-feel.test.ts). Presentation only: nothing here changes damage or what the server decides.
 */
import type { WeaponFamily } from '@alloy/item-gen';

/** How heavy each weapon feels when it lands (a longsword is 1). Bows and staves shoot: their hits land far away. */
export const WEAPON_WEIGHT: Record<WeaponFamily | 'unarmed', number> = {
  unarmed: 0.6,
  dagger: 0.65,
  shortsword: 0.85,
  staff: 0.7,
  bow: 0.6,
  longsword: 1,
  axe: 1.1,
  mace: 1.2,
  greatsword: 1.45,
};

/** Hit-stop never runs longer than this (a freeze that long reads as a stutter, not a hit). */
export const MAX_STOP = 0.14;
/** "Reduce camera shake" keeps this much of it. */
export const REDUCED_SHAKE = 0.25;

export interface Feel {
  /** Seconds of hit-stop (the game runs slowed right down for this long). */
  stop: number;
  /** Camera shake added (CameraRig.addShake). */
  shake: number;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** The player's hit landing on an enemy. */
export function strikeFeel(o: { family: WeaponFamily | null; heavy: boolean; ranged?: boolean; skill?: boolean; crit?: boolean; staggered?: boolean; killed?: boolean; guarded?: boolean }): Feel {
  // A weapon this table doesn't know (an old save's) lands like a longsword.
  const w = WEAPON_WEIGHT[o.family ?? 'unarmed'] ?? 1;
  let stop = 0.045 * w + (o.heavy ? 0.03 : 0) + (o.crit ? 0.015 : 0) + (o.staggered ? 0.015 : 0);
  let shake = 0.07 * w + (o.heavy ? 0.1 : 0) + (o.crit ? 0.04 : 0);
  // A skill lands harder than a plain blow (Neal's combat pass, 10 Dec 2026: give special skills some oomph).
  if (o.skill) {
    stop += 0.025;
    shake += 0.06;
  }
  // A shot hits far from the camera: a touch of it, not a jolt.
  if (o.ranged) {
    stop *= 0.5;
    shake *= 0.4;
  }
  // The blow that ends it lingers.
  if (o.killed) {
    stop = Math.max(stop, 0.1);
    shake += 0.06;
  }
  // A guarded hit is a dull clank: shorter, softer.
  if (o.guarded) {
    stop *= 0.6;
    shake *= 0.5;
  }
  return { stop: clamp(stop, 0.02, MAX_STOP), shake: clamp(shake, 0, 0.45) };
}

/** An enemy's hit reaching the player. Heavy hits stop the game a moment too, so they read as heavy. */
export function struckFeel(o: { heavy: boolean; blocked: boolean; dodged: boolean; guardBroken?: boolean; killed?: boolean }): Feel {
  if (o.dodged) return { stop: 0, shake: 0 };
  if (o.killed) return { stop: 0.12, shake: 0.4 };
  if (o.guardBroken) return { stop: 0.07, shake: 0.3 };
  if (o.blocked) return { stop: o.heavy ? 0.04 : 0, shake: o.heavy ? 0.12 : 0.06 };
  return { stop: o.heavy ? 0.06 : 0, shake: o.heavy ? 0.32 : 0.18 };
}

/** The shake to add, with the player's "Reduce camera shake" setting. */
export const shakeFor = (amount: number, reduced: boolean): number => (reduced ? amount * REDUCED_SHAKE : amount);
