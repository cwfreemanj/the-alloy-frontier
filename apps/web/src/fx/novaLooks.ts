/**
 * Where the Nova VFX flipbooks play (fx/Nova.ts; 14 Dec 2026, the creative director): a crit's crown of light, a heavy
 * blade's cross, a guard broken shattering, an elite's slam and a heavy blow's fault line, the strikes of lightning,
 * fire and frost, the mere's geyser, spores, the casting circles under a staff skill, a potion's renewal, a level's
 * ascension, the dodge's warp and an elite's fall in its element's colours.
 */
import type * as THREE from 'three';
import type { Effects } from './Effects';
import type { NovaId } from './Nova';

/** A blow landing on an enemy: a crit's crown, a heavy blade's cross (none for an ordinary blow: the VFX hit does that). */
export function novaStrike(fx: Effects, at: THREE.Vector3, o: { crit?: boolean; heavy?: boolean; ranged?: boolean; guardBroken?: boolean }): void {
  if (fx.far(at)) return;
  if (o.guardBroken) fx.nova.play('shatter', at, { size: 2.4 });
  // A crit: Nova Orbit's Crown Break comes with every heavy blow and crit (Effects.impact); a heavy blade adds its cross.
  if (o.heavy && !o.ranged && !o.crit) fx.nova.play('cross', at, { size: 1.9, spin: Math.random() * 0.8 - 0.4 });
}

/** An elite's fall, in its element. */
export function novaFall(fx: Effects, at: THREE.Vector3, element: string, scale: number): void {
  const id = `bloom_${element}` as NovaId;
  fx.nova.play(['fire', 'ice', 'glass', 'grove', 'stone', 'mere'].includes(element) ? id : 'bloom_stone', at, { size: 3.4 * scale });
}

/** The sheets wanted soonest in a fight, fetched as the game starts (the rest when first wanted). */
export const NOVA_WARM: NovaId[] = ['cross', 'shatter', 'renew', 'ascend', 'sky', 'chain'];
