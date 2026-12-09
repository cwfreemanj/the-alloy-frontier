/**
 * The Storm Arc (docs/combat-effects.md): what a strong ironglass masterwork's ability looks like.
 * - At rest, the imbued edge crackles: now and then a small arc jumps along it.
 * - Winding up, the blade blazes, arcs crawl over it, and a blue glow gathers on the ground.
 * - The discharge: a flash of light, a dozen thick forked bolts out to the edge of its reach that strike again and again,
 *   an electric trail on the spin, a ring rolling across the ground, a burn mark that cools, sparks and drifting motes.
 * - Whatever it hits crackles for half a second.
 * Presentation only: what it hits, and for how much, is the rules' (and the server's).
 */
import * as THREE from 'three';
import { boltStyle, colourOf, trailStyle, type Effects } from './Effects';
import { CELL } from './fxTextures';
import { groundNear } from './Decals';

/** The storm's colours: the blue-white of the ironglass edge. */
export const STORM = { glow: '#46d8ff', core: '#eafcff', deep: '#2a7bff', light: '#8fe9ff', burn: '#06080c' } as const;

/** The spin's trail. */
export const STORM_TRAIL = trailStyle(STORM.glow, 0.22, 0.9, true, 0.14);
/** The bolts' halo: a deeper blue than the edge, so a dozen together read as lightning, not a white haze. */
const HALO = '#2fb4ff';
const MAIN = [boltStyle(HALO, 0.34, 0.05, 0.12, 1.3), boltStyle(HALO, 0.28, 0.042, 0.1, 1), boltStyle(HALO, 0.24, 0.036, 0.09, 0.75), boltStyle(HALO, 0.2, 0.03, 0.08, 0.55)];
const FORK = boltStyle(HALO, 0.17, 0.024, 0.1, 0.9);
const EDGE = boltStyle(STORM.glow, 0.06, 0.012, 0.09, 1.3);
const CLING = boltStyle(STORM.glow, 0.09, 0.014, 0.08, 1.1);

const v = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3() };

/** Somewhere along the blade: 0 at its base, 1 at the tip. */
function along(base: THREE.Vector3, tip: THREE.Vector3, t: number, out: THREE.Vector3): THREE.Vector3 {
  return out.copy(base).lerp(tip, t);
}

/** A small arc jumping along the edge, sometimes dropping a spark. */
export function edgeArc(fx: Effects, base: THREE.Vector3, tip: THREE.Vector3, big = false): void {
  const t1 = 0.25 + Math.random() * 0.55;
  const t2 = Math.min(1, t1 + (big ? 0.25 : 0.12) + Math.random() * 0.2);
  fx.bolt(along(base, tip, t1, v.a), along(base, tip, t2, v.b), EDGE, { points: 6, jag: big ? 0.4 : 0.3 });
  if (Math.random() < (big ? 0.8 : 0.4)) {
    fx.spray({ count: 1, at: along(base, tip, t2, v.c), speed: [0.4, 1.4], life: [0.25, 0.5], size: [0.025, 0.04], color: STORM.glow, intensity: 3, gravity: 7, cell: CELL.streak, stretch: 0.04 });
  }
}

/** The imbued edge at rest: one per blade, stepped every frame with the blade's ends. */
export class EdgeCrackle {
  private wait = 0.4 + Math.random() * 0.8;
  /** `rate`: how fast it crackles (1 at rest; the wind-up runs it far faster). */
  update(fx: Effects, dt: number, base: THREE.Vector3, tip: THREE.Vector3, rate = 1): void {
    this.wait -= dt * rate;
    if (this.wait > 0) return;
    this.wait = 0.55 + Math.random() * 1.1;
    edgeArc(fx, base, tip, rate > 2);
    // A tick at rest, barely there; louder in the wind-up.
    fx.sound('edgeTick', tip, rate > 2 ? 0.35 : 0.15);
  }
}

/**
 * One frame of the wind-up (progress 0..1): arcs leap from the blade into the air around it, motes of light are drawn
 * in to it. The ground glow is laid when it starts (`windupStart`).
 */
export function stormWindup(fx: Effects, base: THREE.Vector3, tip: THREE.Vector3, k: number, dt: number): void {
  // Motes drawn in to the blade from all round.
  const motes = fx.n(70 * dt * (0.5 + k), 0);
  const mid = along(base, tip, 0.6, v.a);
  for (let i = 0; i < motes; i++) {
    const ang = Math.random() * Math.PI * 2;
    const r = 1.2 + Math.random() * 0.8;
    const from = v.b.set(mid.x + Math.sin(ang) * r, mid.y - 0.6 + Math.random() * 1.4, mid.z + Math.cos(ang) * r);
    const life = 0.18 + Math.random() * 0.1;
    fx.glow.spawn({ x: from.x, y: from.y, z: from.z, vx: (mid.x - from.x) / life, vy: (mid.y - from.y) / life, vz: (mid.z - from.z) / life, life, size: 0.045, sizeEnd: 0.02, r: 0.35, g: 1.3, b: 1.8, alpha: 1, fadeIn: 0.5, cell: CELL.streak, stretch: 0.02 });
  }
  // Arcs off the blade into the air, more as it comes.
  if (Math.random() < dt * (10 + 30 * k)) {
    const from = along(base, tip, 0.3 + Math.random() * 0.7, v.a);
    const ang = Math.random() * Math.PI * 2;
    const reach = 0.25 + Math.random() * 0.45;
    const to = v.b.set(from.x + Math.sin(ang) * reach, from.y + (Math.random() - 0.5) * reach, from.z + Math.cos(ang) * reach);
    fx.bolt(from, to, EDGE, { points: 6, jag: 0.35 });
  }
}

/** The wind-up has begun: a blue glow gathers on the ground under the player. */
export function windupStart(fx: Effects, at: THREE.Vector3, windup: number): void {
  fx.sound('stormCharge', at);
  fx.mark({ kind: 'glow', at, radius: 1.6, color: colourOf(STORM.glow).clone().multiplyScalar(0.7), life: windup + 0.25, fadeIn: 0.75, glow: true });
}

/**
 * The discharge, from the blade (`origin`) over `range` metres all round `center`. `lite`: someone else's, far off
 * or with others about, drawn lighter.
 */
export function stormDischarge(fx: Effects, center: THREE.Vector3, origin: THREE.Vector3, range: number, lite = false): void {
  if (fx.far(center)) return;
  const s = lite ? 0.6 : 1;
  const o = origin.clone();
  const c = center.clone();
  // Light, and the flash at the blade.
  // High over the player, so it lights the ground and all around more than their own back.
  fx.flash(v.a.set(c.x, c.y + 3.4, c.z), STORM.light, 24 * s, 13, 0.4);
  fx.flare(o, STORM.core, 0.9 * s, 0.12, 1.3);
  fx.flare(o, STORM.glow, 1.6 * s, 0.2, 0.45, CELL.glow);
  // Thunder, and the bolts' zap as they strike again.
  fx.sound('stormCrack', c, lite ? 0.8 : 1);
  fx.after(0.15, () => fx.sound('stormZap', c, 0.45 * s));
  // The bolts: out all round to the edge, each striking again three times as it fades.
  const n = Math.max(5, Math.round(fx.n(11) * s));
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
    const d = range * (0.72 + Math.random() * 0.24);
    const ex = c.x + Math.sin(ang) * d;
    const ez = c.z + Math.cos(ang) * d;
    const end = new THREE.Vector3(ex, groundNear(ex, ez, c.y) + 0.05, ez);
    // Each leaps off a little way out from the blade, so a dozen cores don't pile up into one white blot on the player.
    const off = 0.55 + Math.random() * 0.4;
    const start = new THREE.Vector3(o.x + Math.sin(ang) * off, o.y + (Math.random() - 0.4) * 0.5, o.z + Math.cos(ang) * off);
    const strike = (beat: number): void => {
      fx.bolt(start, end, MAIN[beat], { points: 18, jag: 0.2, forks: beat === 0 ? 2 : Math.random() < 0.5 ? 1 : 0, forkStyle: FORK });
    };
    strike(0);
    for (const [beat, at] of [
      [1, 0.07],
      [2, 0.15],
      [3, 0.24],
    ] as const)
      fx.after(at + Math.random() * 0.02, () => strike(beat));
    // Where it grounds: a burst of sparks and a flash.
    fx.spray({ count: fx.n(6 * s, 2), at: end, speed: [2, 6], up: 2.5, life: [0.25, 0.55], size: [0.03, 0.05], color: STORM.glow, color2: STORM.core, intensity: 1.6, gravity: 12, drag: 1, cell: CELL.streak, stretch: 0.04 });
    fx.flare(end, STORM.glow, 0.55, 0.1, 1.3);
  }
  // Across the ground: a ring rolling out, a fainter one after it, and the burn the lightning leaves.
  fx.shockwave(c, STORM.glow, range + 0.4, 0.38, 1.1);
  fx.after(0.06, () => fx.shockwave(c, STORM.deep, range * 0.75, 0.5, 0.7));
  const rot = Math.random() * Math.PI * 2;
  fx.mark({ kind: 'burn', at: c, radius: range * 0.95, color: colourOf(STORM.burn), opacity: 0.7, life: 3.2, fadeIn: 0.02, rotation: rot });
  // The burn glows up just after the bolts strike (they lead), then cools.
  fx.mark({ kind: 'burn', at: c, radius: range * 0.95, color: colourOf(STORM.glow).clone().multiplyScalar(0.6), life: 1.4, fadeIn: 0.1, glow: true, rotation: rot });
  // Sparks thrown out flat from the blade, and motes left drifting up.
  fx.spray({ count: fx.n(40 * s, 6), at: o, flat: 0.35, speed: [6, 12], up: 1.5, life: [0.3, 0.7], size: [0.03, 0.055], color: STORM.glow, color2: STORM.core, intensity: 1.5, gravity: 9, drag: 1.4, cell: CELL.streak, stretch: 0.035 });
  fx.spray({ count: fx.n(16 * s, 3), at: c.clone().setY(c.y + 0.9), spread: range * 0.5, speed: [0.1, 0.4], up: 0.5, life: [0.8, 1.6], size: [0.04, 0.08], grow: 0.4, color: STORM.glow, intensity: 1, drag: 0.8, gravity: -0.25, cell: CELL.glow, fadeIn: 0.15 });
}

/** Something the Storm Arc hit crackles for half a second. `where` follows it (null once it's gone). */
export function stormStruck(fx: Effects, where: () => THREE.Vector3 | null, height: number, radius: number): void {
  const beats = 8;
  for (let b = 0; b < beats; b++) {
    fx.after(b * 0.065, () => {
      const p = where();
      if (!p) return;
      if (b % 3 === 0) fx.sound('stormZap', p, 0.35);
      for (let k = 0; k < 2; k++) {
        const ang = Math.random() * Math.PI * 2;
        const y = p.y + height * (0.2 + Math.random() * 0.7);
        const from = v.a.set(p.x + Math.sin(ang) * radius, y, p.z + Math.cos(ang) * radius);
        const ang2 = ang + (Math.random() - 0.5) * 1.6;
        const to = v.b.set(p.x + Math.sin(ang2) * radius, y + (Math.random() - 0.5) * height * 0.5, p.z + Math.cos(ang2) * radius);
        fx.bolt(from, to, CLING, { points: 6, jag: 0.35 });
      }
      if (b % 2 === 0) fx.spray({ count: 2, at: v.c.set(p.x, p.y + height * 0.6, p.z), spread: radius * 0.6, speed: [1, 3], up: 1, life: [0.2, 0.4], size: [0.03, 0.05], color: STORM.glow, intensity: 1.6, gravity: 10, cell: CELL.streak, stretch: 0.04 });
    });
  }
  const p = where();
  if (p) fx.flare(v.c.set(p.x, p.y + height * 0.55, p.z), STORM.core, 0.8, 0.12, 1.6);
}
