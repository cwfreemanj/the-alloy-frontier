/**
 * What a player's element left on an enemy (@alloy/game-rules elements.ts), drawn each frame it lasts: a burning enemy
 * sheds embers and smoke, a shocked one crackles with small arcs. A chill, from ice or the Moulin's pair, is the enemy's
 * rime (Enemy.ts, fx/moulin.ts). Presentation only: the rules (and the server) decide what an element does.
 */
import * as THREE from 'three';
import { boltStyle, type Effects } from './Effects';
import { CELL } from './fxTextures';

/** The looks' colours, for the creative director to restyle. */
export const STATUS_LOOK = {
  burn: { main: '#ff6a1a', hot: '#ffd27a', smoke: '#2e2824' },
  shock: { main: '#8fd8ff', hot: '#ffffff' },
} as const;

/** How many a second each look sheds, at high quality (the effects' quality scales them down). */
export const STATUS_RATE = { embers: 28, smoke: 6, arcs: 9 } as const;

export interface StatusFoe {
  position: THREE.Vector3;
  scale: number;
  radius: number;
  burn: boolean;
  shock: boolean;
}

/** A whole count for this frame from a rate a second: the fraction left over is a chance of one more. */
export function perFrame(perSecond: number, dt: number, scale: number, roll = Math.random()): number {
  const n = Math.max(0, perSecond * dt * scale);
  return Math.floor(n) + (roll < n % 1 ? 1 : 0);
}

export function statusFx(fx: Effects, f: StatusFoe, dt: number): void {
  if (!(dt > 0) || fx.far(f.position)) return;
  const at = f.position.clone().setY(f.position.y + 1.1 * f.scale);
  const spread = Math.max(0.3, f.radius * 0.8);
  if (f.burn) {
    const embers = perFrame(STATUS_RATE.embers, dt, fx.scale);
    if (embers) fx.spray({ count: embers, at, spread, speed: [0.2, 0.7], up: 1.6, life: [0.4, 0.8], size: [0.03, 0.07], color: STATUS_LOOK.burn.main, color2: STATUS_LOOK.burn.hot, intensity: 1.8, drag: 1, gravity: -1.2, cell: CELL.streak, stretch: 0.02, fadeIn: 0.1 });
    const smoke = perFrame(STATUS_RATE.smoke, dt, fx.scale);
    if (smoke) fx.spray({ count: smoke, at: at.clone().setY(at.y + 0.5 * f.scale), spread: spread * 0.6, speed: [0.1, 0.3], up: 0.8, life: [0.8, 1.4], size: [0.18, 0.3], grow: 2, color: STATUS_LOOK.burn.smoke, alpha: 0.35, drag: 0.5, cell: CELL.smoke, spin: 1 });
  }
  if (f.shock) {
    const arcs = perFrame(STATUS_RATE.arcs, dt, fx.scale);
    const style = boltStyle(STATUS_LOOK.shock.main, 0.035, 0.012, 0.12, 2.6);
    for (let i = 0; i < arcs; i++) {
      const a = at.clone().add(new THREE.Vector3((Math.random() - 0.5) * spread * 2, (Math.random() - 0.3) * f.scale, (Math.random() - 0.5) * spread * 2));
      const b = a.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.7));
      fx.bolt(a, b, style, { points: 5, jag: 0.3 });
    }
    if (arcs) fx.sparks(at, STATUS_LOOK.shock.hot, Math.max(1, Math.round(arcs * 1.5)), 3);
  }
}
