/**
 * What arrows and bolts look like in flight and where they land (docs/combat-effects.md, part 2): a faint streak behind
 * a plain arrow, a bright tracer behind the bow's skills, sparkles shed by the staff's bolts, and the Fireball
 * trailing smoke that bursts where it strikes. Presentation only: where a shot goes and what it hits is the game's.
 */
import * as THREE from 'three';
import type { Sfx } from '../audio/GameAudio';
import { colourOf, type Effects } from './Effects';
import { CELL } from './fxTextures';
import { groundNear } from './Decals';
import type { NovaId } from './Nova';
import type { BurstVfx } from './Vfx';

export interface ShotLook {
  /** Behind it in flight: a faint streak, a bright tracer, sparkles, or fire and smoke. */
  trail: 'arrow' | 'tracer' | 'spark' | 'fire';
  colour: string;
  /** How big its trail and its landing are. */
  scale: number;
  /** Where it lands: a few chips, a piercing glint, a cut, a thump of dust, a burst, a small blast, an explosion. */
  impact: 'arrow' | 'pierce' | 'cut' | 'thump' | 'burst' | 'blast' | 'explosion';
  /** A flash where it's let go. */
  release: boolean;
  /** A Nova VFX flipbook where it lands (fx/Nova.ts), and how big. */
  nova?: NovaId;
  novaSize?: number;
  /** A Nova Orbit burst where it lands (fx/Vfx.ts), and its size. */
  orbit?: BurstVfx;
  orbitScale?: number;
}

/** Each shot's look, from the attack that made it (`colour`: the weapon's, for plain shots). */
export function shotLook(attackId: string | undefined, kind: 'arrow' | 'bolt', colour: string): ShotLook {
  switch (attackId) {
    // The bow's arrows and the staff's spells (Neal's combat pass, 10 Dec 2026), each in its element's colour.
    case 'rain_of_arrows':
      return { trail: 'tracer', colour: '#cfe8ff', scale: 0.9, impact: 'arrow', release: true };
    case 'fire_arrow':
      return { trail: 'fire', colour: '#ff7a2a', scale: 1, impact: 'burst', release: true, orbit: 'crown_fire', orbitScale: 0.28 };
    case 'ice_arrow':
      return { trail: 'tracer', colour: '#9fe8ff', scale: 1.1, impact: 'pierce', release: true, orbit: 'winter', orbitScale: 0.4 };
    case 'thunder_arrow':
      return { trail: 'spark', colour: '#8fd8ff', scale: 1.2, impact: 'burst', release: true, nova: 'sky', novaSize: 2.4, orbit: 'crown_storm', orbitScale: 0.3 };
    case 'double_shot':
      return { trail: 'tracer', colour: '#e8f6ff', scale: 0.9, impact: 'arrow', release: true };
    case 'chain_lightning':
      return { trail: 'spark', colour: '#8fd8ff', scale: 1.3, impact: 'burst', release: true, nova: 'chain', novaSize: 2.6, orbit: 'crown_storm', orbitScale: 0.34 };
    case 'fireball':
      return { trail: 'fire', colour: '#ff7a2a', scale: 2, impact: 'explosion', release: true, orbit: 'crown_fire', orbitScale: 0.7 };
    default:
      return kind === 'bolt' ? { trail: 'spark', colour, scale: 0.8, impact: 'burst', release: false } : { trail: 'arrow', colour, scale: 1, impact: 'arrow', release: false };
  }
}

const v = new THREE.Vector3();

/**
 * Rain of Arrows (Neal's combat pass, 10 Dec 2026): the volley comes down around where the enemy stood, in waves over
 * `seconds`, and lands with a ring of dust and glints at the end, when it hits (the rules decide whom).
 */
export function rainOfArrows(fx: Effects, at: THREE.Vector3, reach: number, seconds: number): void {
  const waves = 6;
  const down = new THREE.Vector3(0, -1, 0);
  for (let i = 0; i < waves; i++) {
    fx.after((i * seconds) / waves, () =>
      fx.spray({ count: fx.n(9, 3), at: at.clone().setY(at.y + 9), spread: reach, flat: 0.1, dir: down, cone: 0.12, speed: [18, 22], life: [0.42, 0.5], size: [0.025, 0.035], color: '#e8f6ff', intensity: 1.4, cell: CELL.streak, stretch: 0.09 }),
    );
  }
  fx.after(seconds, () => {
    fx.ring(at.clone().setY(at.y + 0.08), '#e8f6ff', reach, 0.4);
    fx.spray({ count: fx.n(10, 3), at: at.clone().setY(at.y + 0.15), spread: reach * 0.8, flat: 0.2, speed: [0.5, 1.5], up: 0.4, life: [0.5, 0.9], size: [0.25, 0.4], grow: 2, color: '#a8957a', alpha: 0.45, drag: 2, cell: CELL.smoke, glow: false });
    fx.sound('arrowHit', at, 1);
  });
}

/** One frame of a shot in flight at `pos`, going `dir` (unit) at `speed`. */
export function shotTrail(fx: Effects, look: ShotLook, pos: THREE.Vector3, dir: THREE.Vector3, speed: number, dt: number): void {
  if (fx.far(pos)) return;
  const c = colourOf(look.colour);
  const s = look.scale;
  const back = speed * 0.3;
  if (look.trail === 'arrow' || look.trail === 'tracer') {
    const tracer = look.trail === 'tracer';
    fx.glow.spawn({ x: pos.x, y: pos.y, z: pos.z, vx: dir.x * back, vy: dir.y * back, vz: dir.z * back, life: tracer ? 0.22 : 0.12, size: (tracer ? 0.06 : 0.035) * s, sizeEnd: 0.01, r: c.r * (tracer ? 1.6 : 0.7), g: c.g * (tracer ? 1.6 : 0.7), b: c.b * (tracer ? 1.6 : 0.7), alpha: tracer ? 1 : 0.5, drag: 6, cell: CELL.streak, stretch: tracer ? 0.09 : 0.07 });
    return;
  }
  if (look.trail === 'spark') {
    fx.spray({ count: fx.n(Math.max(1, Math.round(90 * dt)), 1), at: pos, spread: 0.08 * s, speed: [0.2, 1.2], life: [0.2, 0.45], size: [0.03, 0.06], grow: 0.3, color: look.colour, color2: '#ffffff', intensity: 1.6, gravity: 1.5, drag: 2, cell: CELL.glow });
    return;
  }
  // Fire: flames, embers and smoke left hanging behind it.
  fx.spray({ count: fx.n(Math.max(1, Math.round(120 * dt)), 1), at: pos, spread: 0.1 * s, speed: [0.2, 1], up: 0.6, life: [0.25, 0.45], size: [0.14 * s, 0.24 * s], grow: 1.6, color: '#ff4a0a', color2: '#ffb03a', intensity: 1, drag: 2, gravity: -1, cell: CELL.glow });
  fx.spray({ count: fx.n(Math.max(1, Math.round(60 * dt)), 1), at: pos, spread: 0.12 * s, speed: [0.1, 0.5], up: 0.5, life: [0.9, 1.4], size: [0.25 * s, 0.4 * s], grow: 3, color: '#2a2520', color2: '#4a423a', alpha: 0.7, drag: 1, gravity: -0.4, cell: CELL.smoke, spin: 1, glow: false, fadeIn: 0.15 });
  if (Math.random() < 50 * dt) fx.spray({ count: 1, at: pos, speed: [1, 3], life: [0.3, 0.6], size: [0.03, 0.05], color: '#ffb03a', intensity: 2, gravity: 6, cell: CELL.streak, stretch: 0.05 });
}

/** What each kind of landing sounds like. */
const IMPACT_SOUND: Record<ShotLook['impact'], Sfx> = { arrow: 'arrowHit', pierce: 'arrowHit', cut: 'arrowHit', thump: 'skillKnock', burst: 'castBurst', blast: 'blast', explosion: 'explosion' };

/** A shot let go at `at`, going `dir` (`own`: its own sound, if it has one). */
export function shotRelease(fx: Effects, look: ShotLook, at: THREE.Vector3, dir: THREE.Vector3, own?: Sfx): void {
  // Its own sound (each staff's, the arrow's whistle: fx/vfxLooks.ts), and a fire shot's whoosh under it.
  if (own) fx.sound(own, at, look.release ? 0.9 : 0.75);
  if (!own || look.trail === 'fire') fx.sound(look.trail === 'fire' ? 'fireWhoosh' : look.trail === 'spark' ? 'castRelease' : 'bowRelease', at, look.release ? 0.9 : 0.7);
  if (!look.release) return;
  fx.flare(at, look.colour, 0.5 * look.scale, 0.09, 1.4);
  fx.spray({ count: fx.n(5, 2), at, dir, cone: 0.5, speed: [2, 5], life: [0.12, 0.25], size: [0.025, 0.04], color: look.colour, intensity: 1.6, drag: 3, cell: CELL.streak, stretch: 0.04 });
  if (look.impact === 'explosion') fx.flash(at, look.colour, 12, 6, 0.25);
}

/** Where a shot strikes (or, a bolt, where it fizzles out): `dir` is the way it was going. */
export function shotImpact(fx: Effects, look: ShotLook, at: THREE.Vector3, dir: THREE.Vector3): void {
  const s = look.scale;
  const col = look.colour;
  fx.sound(IMPACT_SOUND[look.impact], at, look.impact === 'arrow' ? 0.7 : 1);
  if (look.orbit && !fx.far(at)) fx.vfx.burst(look.orbit, look.orbit === 'winter' ? at.clone().setY(groundNear(at.x, at.z, at.y - 1) + 1.03 * (look.orbitScale ?? 0.3)) : at, { scale: look.orbitScale ?? 0.3 });
  if (look.nova && !fx.far(at)) fx.nova.play(look.nova, at.clone().setY(at.y + (look.nova === 'inferno' || look.nova === 'frost' || look.nova === 'fault' ? 0.6 : 0.2)), { size: look.novaSize ?? 2 });
  switch (look.impact) {
    case 'arrow':
      fx.spray({ count: fx.n(4, 2), at, dir: v.copy(dir).negate(), cone: 1, speed: [1, 3], up: 0.8, life: [0.15, 0.3], size: [0.02, 0.035], color: col, intensity: 1.2, gravity: 10, cell: CELL.streak, stretch: 0.03 });
      return;
    case 'pierce':
      // A sharp glint, and sparks carried on through.
      fx.flare(at, '#ffffff', 0.8 * s, 0.08, 1.6);
      fx.spray({ count: fx.n(8, 3), at, dir, cone: 0.35, speed: [4, 9], life: [0.15, 0.3], size: [0.025, 0.04], color: col, intensity: 1.8, drag: 2, cell: CELL.streak, stretch: 0.04 });
      return;
    case 'cut':
      fx.flare(at, col, 0.9 * s, 0.1, 1.5, CELL.streak);
      fx.spray({ count: fx.n(10, 3), at, speed: [2, 5], up: 1, life: [0.2, 0.4], size: [0.025, 0.04], color: col, intensity: 1.6, gravity: 9, cell: CELL.streak, stretch: 0.04 });
      return;
    case 'thump':
      fx.flare(at, col, 0.7, 0.08, 1.1, CELL.ring);
      fx.spray({ count: fx.n(8, 3), at, speed: [0.6, 2], up: 0.4, life: [0.4, 0.8], size: [0.2, 0.35], grow: 2.2, color: '#a8957a', color2: '#c8b89a', alpha: 0.55, drag: 2.5, cell: CELL.smoke, glow: false, spin: 1 });
      return;
    case 'burst':
      fx.flare(at, col, 1 * s, 0.12, 1.6);
      fx.spray({ count: fx.n(12, 4), at, speed: [1.5, 4.5], life: [0.2, 0.45], size: [0.03, 0.05], color: col, color2: '#ffffff', intensity: 1.8, gravity: 4, drag: 1.5, cell: CELL.streak, stretch: 0.035 });
      return;
    case 'blast':
      fx.flare(at, col, 1.5 * s, 0.14, 1.8);
      fx.flash(at, col, 10, 7, 0.25);
      fx.spray({ count: fx.n(18, 6), at, speed: [3, 7], up: 1, life: [0.25, 0.5], size: [0.03, 0.05], color: col, color2: '#ffffff', intensity: 1.8, gravity: 9, drag: 1.2, cell: CELL.streak, stretch: 0.04 });
      fx.spray({ count: fx.n(6, 2), at, speed: [0.5, 1.5], up: 0.6, life: [0.6, 1], size: [0.3, 0.5], grow: 2.4, color: '#3a3430', alpha: 0.5, drag: 1.5, gravity: -0.4, cell: CELL.smoke, glow: false, spin: 1 });
      fx.spray({ count: fx.n(6, 2), at, speed: [2, 5], up: 2, life: [0.5, 0.9], size: [0.06, 0.1], color: '#6e6258', gravity: 14, cell: CELL.shard, spin: 10, glow: false, floor: groundNear(at.x, at.z, at.y - 1) + 0.03 });
      return;
    case 'explosion': {
      const g = v.set(at.x, groundNear(at.x, at.z, at.y - 1), at.z);
      fx.flash(at, '#ff8a3a', 30, 11, 0.55);
      fx.flare(at, '#ffd27a', 1.4, 0.12, 1.3);
      // The fireball itself, swelling: a dome of fire over where it struck.
      fx.spray({ count: 3, at: at.clone().setY(at.y + 0.6), spread: 0.3, speed: [0.2, 0.6], up: 0.8, life: [0.3, 0.45], size: [1.6, 2.2], grow: 1.7, color: '#ff5a10', color2: '#ffa030', intensity: 0.9, drag: 2, cell: CELL.glow });
      // Fire thrown out and rising, then smoke over it.
      fx.spray({ count: fx.n(28, 8), at, speed: [2, 6], up: 1.8, life: [0.4, 0.8], size: [0.5, 0.9], grow: 2.4, color: '#ff4a0a', color2: '#ffb03a', intensity: 1.2, drag: 3, gravity: -1.5, cell: CELL.glow });
      fx.spray({ count: fx.n(14, 5), at, speed: [0.5, 2], up: 1.6, life: [1.6, 2.6], size: [0.7, 1.1], grow: 3.2, color: '#26221e', color2: '#423c36', alpha: 0.75, drag: 1.2, gravity: -0.6, cell: CELL.smoke, glow: false, spin: 0.6, fadeIn: 0.12 });
      fx.spray({ count: fx.n(22, 6), at, speed: [4, 9], up: 3, life: [0.5, 1.1], size: [0.03, 0.05], color: '#ffb03a', intensity: 2, gravity: 10, drag: 0.6, cell: CELL.streak, stretch: 0.04 });
      fx.spray({ count: fx.n(10, 3), at, speed: [3, 7], up: 3, life: [0.7, 1.2], size: [0.07, 0.13], color: '#4a403a', gravity: 14, cell: CELL.shard, spin: 12, glow: false, floor: g.y + 0.03 });
      fx.vfx.burst('fault', g.clone().setY(g.y + 0.02), { scale: 3.6 / 2.1, speed: 1.1 });
      fx.mark({ kind: 'scorch', at: g.clone(), radius: 2.2, color: colourOf('#120c08'), opacity: 0.75, life: 5, fadeIn: 0.02, rotation: Math.random() * Math.PI * 2 });
      fx.mark({ kind: 'glow', at: g.clone(), radius: 1.8, color: colourOf('#ff6a1a').clone().multiplyScalar(0.8), life: 1.2, fadeIn: 0.02, glow: true });
      return;
    }
  }
}
