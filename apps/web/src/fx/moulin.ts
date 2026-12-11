/**
 * The Moulin's pair (docs/awakenings.md): what Débâcle, Embâcle and the chill look like.
 * - Débâcle: the ice breaks up along a lane ahead of the staff, slab after slab outward, with a crack and a cold flash.
 * - A shatter: a chilled enemy breaks out of its ice in a spray of shards, with a ring and the sound of glass.
 * - Embâcle: a puff of frost on the enemy whose blow you rolled through, as the chill takes it.
 * - The chill: rime drifting off a chilled enemy while it lasts.
 * Presentation only: what's hit, chilled or shattered, and for how much, is the rules' (and the server's). The looks are
 * a first pass for the creative director (NEEDED).
 */
import * as THREE from 'three';
import { colourOf, type Effects } from './Effects';
import { CELL } from './fxTextures';
import { groundNear } from './Decals';

/** Meltwater ice: pale blue-white, deeper in the cracks. */
export const FROST = { glow: '#9fe8ff', core: '#f2fdff', deep: '#3f9fe0', slab: '#cfefff' } as const;

/** Débâcle: the ice breaks up along a lane `range` metres ahead of `at`, facing `yaw`. `lite`: someone else's, drawn lighter. */
export function debacleLane(fx: Effects, at: THREE.Vector3, yaw: number, range: number, lite = false): void {
  if (fx.far(at)) return;
  const s = lite ? 0.6 : 1;
  const fx0 = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const mid = new THREE.Vector3(at.x + fx0 * range * 0.5, at.y + 2.4, at.z + fz * range * 0.5);
  fx.sound('iceCrack', at, lite ? 0.7 : 1);
  fx.flash(mid, FROST.glow, 10 * s, 12, 0.35);
  // Slab after slab from the staff outward, each heaved up and dropped, leaving frost on the ground.
  const steps = Math.max(4, Math.round(range / 1.1));
  for (let i = 1; i <= steps; i++) {
    const d = (i / steps) * range;
    fx.after(i * 0.028, () => {
      const side = (Math.random() - 0.5) * 1.1;
      // Forward (sin, cos), and to the side across it.
      const x = at.x + fx0 * d + fz * side;
      const z = at.z + fz * d - fx0 * side;
      const p = new THREE.Vector3(x, groundNear(x, z, at.y) + 0.05, z);
      fx.spray({ count: fx.n(6 * s, 2), at: p, spread: 0.45, speed: [1.2, 3.4], up: 3.2, life: [0.4, 0.85], size: [0.06, 0.12], color: FROST.slab, color2: FROST.core, intensity: 1.1, gravity: 15, drag: 0.6, cell: CELL.shard });
      fx.mark({ kind: 'frost', at: p, radius: 0.85 + Math.random() * 0.3, color: colourOf(FROST.glow), opacity: 0.75, life: 2.4, fadeIn: 0.03, rotation: Math.random() * Math.PI * 2 });
      if (i % 2 === 0) fx.flare(p.clone().setY(p.y + 0.3), FROST.glow, 0.7 * s, 0.18, 0.9);
    });
  }
  // Mist rolling off the broken ice.
  fx.after(steps * 0.028, () => fx.spray({ count: fx.n(14 * s, 3), at: mid.clone().setY(at.y + 0.4), spread: range * 0.35, speed: [0.1, 0.5], up: 0.3, life: [0.8, 1.5], size: [0.25, 0.45], grow: 1.6, color: FROST.core, intensity: 0.5, drag: 0.8, gravity: -0.1, cell: CELL.smoke, fadeIn: 0.1 }));
}

/** A chilled enemy shatters: its ice bursts off it in shards, with a ring and the sound of breaking glass. */
export function shatterBurst(fx: Effects, at: THREE.Vector3, scale = 1): void {
  if (fx.far(at)) return;
  fx.sound('glassShatter', at);
  fx.flare(at, FROST.core, 1.2 * scale, 0.14, 1.6);
  fx.flare(at, FROST.glow, 2 * scale, 0.24, 0.6, CELL.glow);
  fx.spray({ count: fx.n(28, 6), at, spread: 0.3 * scale, speed: [4, 9], up: 2.5, life: [0.35, 0.8], size: [0.05, 0.11], color: FROST.slab, color2: FROST.core, intensity: 1.3, gravity: 13, drag: 0.9, cell: CELL.shard });
  const ground = at.clone().setY(groundNear(at.x, at.z, at.y) + 0.05);
  fx.shockwave(ground, FROST.glow, 2.2 * scale, 0.32, 1.2);
  fx.mark({ kind: 'cracks', at: ground, radius: 1.3 * scale, color: colourOf(FROST.deep), opacity: 0.7, life: 2.2, fadeIn: 0.02, rotation: Math.random() * Math.PI * 2 });
}

/** Embâcle takes an enemy: a puff of frost on it as the chill sets in. */
export function chillPuff(fx: Effects, at: THREE.Vector3, scale = 1): void {
  if (fx.far(at)) return;
  fx.sound('iceCrack', at, 0.55);
  fx.flare(at, FROST.glow, 1.4 * scale, 0.2, 0.8, CELL.glow);
  fx.spray({ count: fx.n(18, 4), at, spread: 0.35 * scale, speed: [0.6, 2.2], up: 0.6, life: [0.5, 1], size: [0.05, 0.09], grow: 0.6, color: FROST.core, color2: FROST.glow, intensity: 0.9, drag: 1.2, gravity: 1.5, cell: CELL.glow });
}

/** Rime drifting off a chilled enemy: a few motes, called now and then while the chill lasts. */
export function rimeMotes(fx: Effects, at: THREE.Vector3, scale = 1): void {
  if (fx.far(at)) return;
  fx.spray({ count: fx.n(3, 1), at, spread: 0.45 * scale, speed: [0.05, 0.3], up: 0.25, life: [0.6, 1.1], size: [0.03, 0.06], color: FROST.core, color2: FROST.glow, intensity: 0.8, drag: 1, gravity: -0.2, cell: CELL.glow, fadeIn: 0.1 });
}
