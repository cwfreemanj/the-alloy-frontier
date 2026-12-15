/**
 * What a weapon skill looks like (docs/combat-effects.md, part 2; docs/weapon-skills.md), for the player and for others
 * who see it.
 *
 * - Each of the 11 motions has its own look: a thrust's lance of light, a spin's swirl, an overhead driven into the
 *   ground, a slam's shockwave.
 * - A skill's traits, read from its rules, add accents: gold for a finisher, an orange star and shards for breaking a
 *   guard, shards of armour for ignoring defense, a silver parry star for answering an attack, dust for a charge.
 * - The ones learned later look grander: mastery 3 is modest, 6 bigger, 12 the biggest.
 *
 * Presentation only: what a skill does is the rules' (and the server's).
 */
import * as THREE from 'three';
import { SKILLS, type AttackDefinition, type SkillAttackId, type SkillDef } from '@alloy/game-rules';
import { SKILL_MOVES, type SkillMove } from '../entities/models/skillMoves';
import { boltStyle, colourOf, trailStyle, type Effects } from './Effects';
import { CELL } from './fxTextures';
import { groundNear } from './Decals';
import type { TrailStyle } from './Ribbons';

/** The skills' colours, by what they're for (restyle here). */
export const SKILL_COLOURS = {
  steel: '#ffe6c8',
  /** Ignores armour: a cold glint. */
  point: '#9fe8ff',
  /** Finishers: gold. */
  finish: '#ffb03a',
  /** Breaks a guard: orange. */
  guard: '#ff8a3a',
  /** Answers an attack: silver-blue. */
  counter: '#c8e4ff',
  /** Blunt: warm. */
  blunt: '#ffd8a0',
  /** The staff's bolts. */
  spell: '#c9a2ff',
  /** The elements (elements.ts): what a fire, ice, thunder, earth or wind skill is drawn in. */
  fire: '#ff7a2a',
  ice: '#9fe8ff',
  thunder: '#8fd8ff',
  earth: '#c8a070',
  wind: '#d8f4e8',
  dust: '#b49a78',
  stone: '#6e6258',
  metal: '#c9d2da',
} as const;

export type Trait = 'finisher' | 'guardBreak' | 'armour' | 'counter' | 'charge' | 'leapBack' | 'blunt';
/** 1 for a skill learned at mastery 3, 2 at 6, 3 at 12. */
export type Tier = 1 | 2 | 3;

export interface SkillLook {
  move: SkillMove;
  tier: Tier;
  colour: string;
  traits: Trait[];
}

export const tierOf = (s: SkillDef): Tier => (s.unlockLevel >= 12 ? 3 : s.unlockLevel >= 6 ? 2 : 1);

export function traitsOf(s: SkillDef): Trait[] {
  const t: Trait[] = [];
  if (s.finisher) t.push('finisher');
  if (s.attack.guardBreak) t.push('guardBreak');
  if ((s.ignoreDefense ?? 0) >= 0.25) t.push('armour');
  if (s.opening) t.push('counter');
  if ((s.attack.lunge ?? 0) >= 2.5) t.push('charge');
  if ((s.attack.lunge ?? 0) < 0) t.push('leapBack');
  if (s.damageType === 'blunt') t.push('blunt');
  return t;
}

/** The one colour a skill is drawn in: its most telling trait's. */
export function skillColour(s: SkillDef): string {
  if (s.attack.element) return SKILL_COLOURS[s.attack.element];
  if (s.finisher) return SKILL_COLOURS.finish;
  if (s.attack.guardBreak) return SKILL_COLOURS.guard;
  if (s.opening) return SKILL_COLOURS.counter;
  if ((s.ignoreDefense ?? 0) >= 0.25) return SKILL_COLOURS.point;
  if (s.damageType === 'blunt') return SKILL_COLOURS.blunt;
  if (s.family === 'staff' && s.attack.projectile) return SKILL_COLOURS.spell;
  return SKILL_COLOURS.steel;
}

const looks = new Map<string, SkillLook>();
/** A skill's look (null for anything that isn't a skill). */
export function skillLook(id: string): SkillLook | null {
  const s = SKILLS[id];
  if (!s) return null;
  let l = looks.get(id);
  if (!l) looks.set(id, (l = { move: SKILL_MOVES[id as SkillAttackId], tier: tierOf(s), colour: skillColour(s), traits: traitsOf(s) }));
  return l;
}

/** A skill's trail: its colour, longer and brighter the later it's learned; a full turn shows its edge more than its body. */
export function skillTrail(a: AttackDefinition): TrailStyle | null {
  const l = skillLook(a.id);
  if (!l || a.projectile) return null;
  // Wider and brighter than a plain swing's, so a skill reads as one (Neal's combat pass, 10 Dec 2026); thunder crackles.
  return trailStyle(l.colour, 0.2 + l.tier * 0.05, 1.6 + l.tier * 0.35, a.element === 'thunder', a.arcDeg >= 300 ? 0.22 : 0.55);
}

// ---------------------------------------------------------------- the pieces the looks are made of

const fwd = (yaw: number): THREE.Vector3 => new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
/** `d` metres ahead of `at` along `yaw`, `up` metres above it. */
const ahead = (at: THREE.Vector3, yaw: number, d: number, up = 0): THREE.Vector3 => new THREE.Vector3(at.x + Math.sin(yaw) * d, at.y + up, at.z + Math.cos(yaw) * d);
/** On the ground under `p` (near the height `y0`), `lift` metres up. */
const onGround = (p: THREE.Vector3, y0: number, lift = 0): THREE.Vector3 => p.setY(groundNear(p.x, p.z, y0) + lift);

/** Dust kicked up: dull, drawn over rather than added, rising and spreading. */
export function dust(fx: Effects, at: THREE.Vector3, n: number, o: { dir?: THREE.Vector3; cone?: number; speed?: [number, number]; size?: [number, number]; colour?: string; flat?: number } = {}): void {
  fx.spray({ count: fx.n(n, 2), at, dir: o.dir, cone: o.cone, flat: o.flat ?? 0.35, speed: o.speed ?? [0.8, 2.6], up: 0.5, life: [0.5, 0.95], size: o.size ?? [0.25, 0.45], grow: 2.4, color: o.colour ?? SKILL_COLOURS.dust, color2: '#cdbb9c', alpha: 0.5, drag: 2.2, gravity: -0.15, cell: CELL.smoke, spin: 1.2, glow: false });
}

/** Chips of stone (or shards of something) thrown up, bouncing where they land. */
export function debris(fx: Effects, at: THREE.Vector3, n: number, colour: string = SKILL_COLOURS.stone, speed: [number, number] = [2, 5]): void {
  fx.spray({ count: fx.n(n, 2), at, speed, up: 2.5, life: [0.6, 1.1], size: [0.05, 0.11], color: colour, gravity: 15, cell: CELL.shard, spin: 12, glow: false, floor: at.y + 0.02 });
}

/** Embers rising: a finisher's gold. */
export function embers(fx: Effects, at: THREE.Vector3, n: number, colour: string = SKILL_COLOURS.finish): void {
  fx.spray({ count: fx.n(n, 3), at, spread: 0.6, speed: [0.3, 1.4], up: 1.2, life: [0.6, 1.3], size: [0.03, 0.06], color: colour, color2: '#ffe3a0', intensity: 1.8, drag: 1, gravity: -0.6, cell: CELL.glow, fadeIn: 0.1 });
}

/**
 * Where a blow meets the ground: cracks, dust, debris, a ring rolling out, sparks; light when it's big. The ring goes no
 * farther than `reach` (the blow's own), so the look never promises more than the blow does.
 */
export function groundBlow(fx: Effects, at: THREE.Vector3, size: number, colour: string, light = false, reach = Infinity): void {
  fx.mark({ kind: 'cracks', at, radius: Math.min(0.9 * size, reach * 0.6), color: colourOf('#1a1410'), opacity: 0.8, life: 3.2, fadeIn: 0.02, rotation: Math.random() * Math.PI * 2 });
  // Nova Orbit's Fault Line: the ground splitting outward and rock thrown up (14 Dec 2026, in place of the flat ring).
  fx.vfx.burst('fault', at.clone().setY(at.y + 0.02), { scale: Math.min(1.8 * size, reach) / 2.1, speed: 1.1 });
  dust(fx, at.clone().setY(at.y + 0.1), 10 * size, { flat: 0.25, speed: [1.5, 3.5 * size] });
  debris(fx, at, 7 * size);
  fx.spray({ count: fx.n(12 * size, 4), at: at.clone().setY(at.y + 0.15), flat: 0.5, speed: [2.5, 6], up: 2, life: [0.25, 0.5], size: [0.03, 0.05], color: colour, intensity: 1.7, gravity: 12, drag: 1, cell: CELL.streak, stretch: 0.04 });
  fx.flare(at.clone().setY(at.y + 0.3), colour, 0.9 * size, 0.1, 1.3);
  if (light) fx.flash(at.clone().setY(at.y + 1.5), colour, 12 * size, 8, 0.3);
}

/** A lance of light along a thrust, tapering to its point, with a flare at the point. */
export function lance(fx: Effects, from: THREE.Vector3, to: THREE.Vector3, colour: string, width: number): void {
  fx.bolt(from, to, boltStyle(colour, width, width * 0.22, 0.14, 1.3), { points: 2, jag: 0 });
  fx.flare(to, colour, width * 4, 0.1, 1.4);
}

/** Rings in the air along a thrust: the air pushed aside. */
export function airRings(fx: Effects, from: THREE.Vector3, to: THREE.Vector3, n: number, colour: string): void {
  const c = colourOf(colour);
  for (let i = 0; i < n; i++) {
    const p = from.clone().lerp(to, (i + 1) / (n + 1));
    fx.glow.spawn({ x: p.x, y: p.y, z: p.z, life: 0.2 + i * 0.03, size: 0.25, sizeEnd: 0.9, r: c.r * 0.9, g: c.g * 0.9, b: c.b * 0.9, alpha: 0.7, cell: CELL.ring });
  }
}

/** A parry star: steel meeting steel as an attack is answered. */
export function parryStar(fx: Effects, at: THREE.Vector3, colour: string = SKILL_COLOURS.counter): void {
  fx.flare(at, colour, 1.1, 0.12, 1.8);
  fx.spray({ count: fx.n(10, 4), at, speed: [2, 5], life: [0.15, 0.3], size: [0.025, 0.04], color: colour, color2: '#ffffff', intensity: 1.8, drag: 2, cell: CELL.streak, stretch: 0.04 });
}

/** Shards of armour or shield knocked off: metal, with a glint. */
export function shatter(fx: Effects, at: THREE.Vector3, colour: string, n: number): void {
  fx.spray({ count: fx.n(n, 3), at, speed: [2, 5], up: 1.5, life: [0.4, 0.8], size: [0.05, 0.1], color: colour, color2: '#ffffff', gravity: 12, cell: CELL.shard, spin: 14, glow: false, floor: groundNear(at.x, at.z, at.y - 1.1) + 0.02 });
  fx.spray({ count: fx.n(n, 3), at, speed: [2, 6], up: 1, life: [0.15, 0.35], size: [0.025, 0.04], color: colour, intensity: 1.8, gravity: 8, cell: CELL.streak, stretch: 0.04 });
}

/** A charge: dust kicked up behind, and streaks of speed along the way. */
export function charge(fx: Effects, at: THREE.Vector3, yaw: number, dist: number, colour: string): void {
  const back = fwd(yaw).negate();
  dust(fx, onGround(at.clone(), at.y, 0.1), 6 + dist * 2, { dir: back.clone().setY(0.4).normalize(), cone: 0.6, speed: [1.5, 3.5] });
  const c = colourOf(colour);
  const f = fwd(yaw);
  for (let i = 0; i < 5; i++) {
    const side = (Math.random() - 0.5) * 0.9;
    const p = ahead(at, yaw, Math.random() * dist * 0.6, 0.5 + Math.random() * 1.1);
    p.x += Math.cos(yaw) * side;
    p.z -= Math.sin(yaw) * side;
    fx.glow.spawn({ x: p.x, y: p.y, z: p.z, vx: f.x * 6, vy: 0, vz: f.z * 6, life: 0.18, size: 0.03, r: c.r, g: c.g, b: c.b, alpha: 0.6, drag: 8, cell: CELL.streak, stretch: 0.12 });
  }
}

/** A spin's swirl: dust, and leaves or sparks, carried round. */
export function swirl(fx: Effects, at: THREE.Vector3, radius: number, colour: string, n: number): void {
  const c = colourOf(colour);
  for (let i = 0; i < fx.n(n, 4); i++) {
    const a = Math.random() * Math.PI * 2;
    const r = radius * (0.6 + Math.random() * 0.35);
    const x = at.x + Math.sin(a) * r;
    const z = at.z + Math.cos(a) * r;
    // Round the way the blade went, and outward.
    const t = 4 + Math.random() * 3;
    const vx = Math.cos(a) * t + Math.sin(a) * 1.5;
    const vz = -Math.sin(a) * t + Math.cos(a) * 1.5;
    if (i % 3 === 0) fx.glow.spawn({ x, y: at.y + 0.9 + Math.random() * 0.5, z, vx, vy: 0.5, vz, life: 0.3, size: 0.035, r: c.r * 1.6, g: c.g * 1.6, b: c.b * 1.6, alpha: 1, drag: 2, cell: CELL.streak, stretch: 0.05 });
    else fx.dust.spawn({ x, y: groundNear(x, z, at.y) + 0.2, z, vx: vx * 0.6, vy: 0.8, vz: vz * 0.6, life: 0.7, size: 0.3, sizeEnd: 0.9, r: 0.71, g: 0.6, b: 0.47, alpha: 0.4, drag: 2, rot: Math.random() * 6, spin: 2, cell: CELL.smoke });
  }
}

/** Knell: the ground rings like a struck bell, three rings rolling out one after another. */
export function bellRings(fx: Effects, at: THREE.Vector3, radius: number): void {
  for (let i = 0; i < 3; i++) fx.after(i * 0.13, () => fx.shockwave(at, SKILL_COLOURS.finish, radius * (1 - i * 0.12), 0.45, 1.3 - i * 0.3));
  const c = colourOf(SKILL_COLOURS.finish);
  for (let i = 0; i < 3; i++) fx.glow.spawn({ x: at.x, y: at.y + 0.6, z: at.z, life: 0.35 + i * 0.12, size: 0.6, sizeEnd: radius * 1.6, r: c.r * 1.2, g: c.g * 1.2, b: c.b * 1.2, alpha: 0.6, cell: CELL.ring });
}

/** A charge building on the blade over a long wind-up: motes of the skill's colour drawn in, faster as it comes. */
export function skillCharge(fx: Effects, base: THREE.Vector3, tip: THREE.Vector3, k: number, colour: string, dt: number): void {
  const c = colourOf(colour);
  const mid = base.clone().lerp(tip, 0.7);
  const n = fx.n(40 * dt * (0.3 + k * 1.5), 0);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 0.8 + Math.random() * 0.6;
    const x = mid.x + Math.sin(a) * r;
    const y = mid.y + (Math.random() - 0.5) * 1.2;
    const z = mid.z + Math.cos(a) * r;
    const life = 0.22;
    fx.glow.spawn({ x, y, z, vx: (mid.x - x) / life, vy: (mid.y - y) / life, vz: (mid.z - z) / life, life, size: 0.04, sizeEnd: 0.015, r: c.r * 1.3, g: c.g * 1.3, b: c.b * 1.3, alpha: 1, fadeIn: 0.5, cell: CELL.streak, stretch: 0.02 });
  }
  if (k > 0.6 && Math.random() < dt * 20) fx.flare(tip, colour, 0.25 + k * 0.3, 0.08, 1.2);
}

/** Slow Match's second of wind-up: fire gathering at the staff's end. */
export function fireGather(fx: Effects, tip: THREE.Vector3, k: number, dt: number): void {
  fx.flare(tip, SKILL_COLOURS.fire, 0.25 + k * 0.6, 0.05, 1 + k * 0.8, CELL.glow);
  const n = fx.n(50 * dt * (0.4 + k), 0);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 0.6 + Math.random() * 0.5;
    const x = tip.x + Math.sin(a) * r;
    const y = tip.y + (Math.random() - 0.4) * 0.8;
    const z = tip.z + Math.cos(a) * r;
    const life = 0.3;
    fx.glow.spawn({ x, y, z, vx: (tip.x - x) / life, vy: (tip.y - y) / life, vz: (tip.z - z) / life, life, size: 0.05, sizeEnd: 0.02, r: 2, g: 0.8, b: 0.2, alpha: 1, fadeIn: 0.4, cell: CELL.streak, stretch: 0.025 });
  }
  if (Math.random() < dt * 6) fx.spray({ count: 1, at: tip, speed: [0.1, 0.3], up: 0.6, life: [0.7, 1.1], size: [0.12, 0.2], grow: 2.5, color: '#3a3430', alpha: 0.35, drag: 1, gravity: -0.3, cell: CELL.smoke, spin: 1, glow: false });
}

// ---------------------------------------------------------------- the skills

/** Draw a skill as it lands (its active moment). Returns how much to shake the camera of whoever made it. */
export function skillEffect(fx: Effects, a: AttackDefinition, at: THREE.Vector3, yaw: number): number {
  const l = skillLook(a.id);
  if (!l || fx.far(at)) return 0;
  const T = l.tier;
  const col = l.colour;
  const has = (t: Trait): boolean => l.traits.includes(t);
  /** 1, 1.25, 1.5 by tier. */
  const big = 0.75 + T * 0.25;
  /** Its sound: louder the later it's learned. */
  const vol = 0.7 + 0.1 * T;
  if (has('counter')) parryStar(fx, ahead(at, yaw, 0.7, 1.25));
  if (has('charge')) charge(fx, at, yaw, a.lunge, col);
  if (has('leapBack')) dust(fx, onGround(ahead(at, yaw, 0.4), at.y, 0.1), 8, { dir: fwd(yaw).setY(0.3).normalize(), cone: 0.7 });
  let shake = 0;
  switch (l.move) {
    case 'thrust': {
      const from = ahead(at, yaw, 0.6, 1.15);
      const to = ahead(at, yaw, a.range + 0.6, 1.15);
      lance(fx, from, to, col, 0.12 * big);
      airRings(fx, from, to, T + 1, col);
      fx.sound('skillThrust', at, vol);
      if (T >= 3 || has('finisher')) fx.flash(to, col, 8 * big, 6, 0.22);
      shake = has('finisher') ? 0.15 : 0.04 * T;
      break;
    }
    case 'cut': {
      const p = ahead(at, yaw, a.range * 0.6, 1.1);
      fx.flare(p, col, 0.6 * big, 0.09, 1.3);
      fx.spray({ count: fx.n(6 * T, 3), at: p, dir: fwd(yaw), cone: 0.9, speed: [2, 5], life: [0.15, 0.3], size: [0.025, 0.04], color: col, intensity: 1.6, drag: 2, cell: CELL.streak, stretch: 0.04 });
      fx.sound('skillCut', at, vol);
      shake = 0.04 * T;
      break;
    }
    case 'sweep': {
      // A wave of dust rolling out in front, as wide as the cut.
      const p = onGround(ahead(at, yaw, 0.8), at.y, 0.1);
      dust(fx, p, 14 * big, { dir: fwd(yaw), cone: ((a.arcDeg / 2) * Math.PI) / 180, flat: 0.12, speed: [3, 6] });
      fx.spray({ count: fx.n(10 * T, 4), at: ahead(at, yaw, 1, 1.1), dir: fwd(yaw), cone: ((a.arcDeg / 2) * Math.PI) / 180, flat: 0.2, speed: [4, 8], life: [0.15, 0.35], size: [0.025, 0.04], color: col, intensity: 1.5, drag: 2, cell: CELL.streak, stretch: 0.045 });
      fx.sound('skillSweep', at, vol);
      shake = 0.15;
      break;
    }
    case 'knock': {
      // Breaking a guard: a star where it struck, shards of shield, and a ring.
      const p = ahead(at, yaw, a.range * 0.65, 1.1);
      fx.flare(p, col, 1.1 * big, 0.12, 1.6);
      shatter(fx, p, SKILL_COLOURS.metal, 5 + 3 * T);
      fx.shockwave(onGround(ahead(at, yaw, a.range * 0.65), at.y), col, 1.4 * big, 0.3, 1.1);
      if (a.heavy) fx.flash(p, col, 8, 6, 0.2);
      fx.sound('skillKnock', p, a.heavy ? 1 : vol);
      shake = a.heavy ? 0.22 : 0.1;
      break;
    }
    case 'overhead': {
      // Driven into the ground in front: the hardest blows (Felling Cut) the biggest, finishers in gold.
      const p = onGround(ahead(at, yaw, a.range * 0.75), at.y);
      const huge = a.damageMult >= 5;
      const size = (a.heavy ? 1.15 : 1) * big * (huge ? 1.4 : 1);
      fx.after(a.active * 0.7, () => {
        groundBlow(fx, p, size, col, T >= 2 || has('finisher') || huge, a.range);
        fx.sound(huge ? 'skillQuake' : 'skillSlam', p, huge ? 1 : vol);
        if (has('finisher')) embers(fx, p, 10 + 6 * T);
        if (huge) fx.after(0.08, () => fx.shockwave(p, col, a.range + 0.8, 0.55, 0.8));
      });
      shake = huge ? 0.42 : 0.3;
      break;
    }
    case 'spin': {
      swirl(fx, at, a.range, col, 10 + 6 * T);
      fx.shockwave(at, col, a.range + 0.3, 0.35, 0.9 + 0.15 * T);
      fx.sound('skillSpin', at, vol);
      if (T >= 3) fx.flash(at.clone().setY(at.y + 1.6), col, 8, 7, 0.22);
      shake = 0.15;
      break;
    }
    case 'slam': {
      if (a.id === 'knell') {
        const p = onGround(at.clone(), at.y);
        bellRings(fx, p, a.range);
        groundBlow(fx, p, 1.1 * big, SKILL_COLOURS.finish, true, a.range);
        fx.sound('skillBell', p, 1);
        fx.sound('skillSlam', p, 0.45);
      } else {
        // The axe brought down at the end of a rush (Rushing Chop): the landing.
        const p = onGround(ahead(at, yaw, 1.2), at.y);
        fx.after(a.active * 0.8, () => {
          groundBlow(fx, p, 1.2 * big, col, true, a.range);
          fx.sound('skillSlam', p, vol);
        });
      }
      shake = 0.35;
      break;
    }
    case 'leap':
      // Parting Shot: the dust of the leap back (above); the arrow is its own effect.
      break;
    case 'burn':
      shake = 0.25;
      break;
    default:
      // A shot or a cast: the arrow or bolt is the effect (fx/shotEffects.ts).
      break;
  }
  // The accents' sounds, after the motion's (the same sound twice at once plays once).
  if (has('counter')) fx.sound('skillParry', at, 0.9);
  if (has('charge') && l.move !== 'sweep') fx.sound('skillSweep', at, 0.55);
  return shake;
}

/** A skill's blow landing on an enemy: what its traits add where it struck. */
export function skillHit(fx: Effects, a: AttackDefinition, at: THREE.Vector3, r: { guardBroken?: boolean; killed?: boolean } = {}): void {
  const l = skillLook(a.id);
  if (!l || fx.far(at)) return;
  const has = (t: Trait): boolean => l.traits.includes(t);
  // Every skill lands in its own colour, bigger the later it's learned: a flare and a ring (Neal's combat pass, 10 Dec 2026).
  fx.flare(at, l.colour, 0.9 + 0.25 * l.tier, 0.12, 2);
  fx.shockwave(at, l.colour, 0.8 + 0.4 * l.tier, 0.35, 1.4);
  // And in its element's way: embers, ice, sparks, stone and dust, or a ring of wind.
  if (a.element === 'fire') embers(fx, at, 10 + 4 * l.tier);
  else if (a.element === 'ice') shatter(fx, at, SKILL_COLOURS.ice, 6 + 2 * l.tier);
  else if (a.element === 'thunder') fx.sparks(at, SKILL_COLOURS.thunder, 10 + 3 * l.tier, 5);
  else if (a.element === 'earth') {
    shatter(fx, at, SKILL_COLOURS.stone, 6 + 2 * l.tier);
    dust(fx, at, 6, { speed: [0.6, 2], size: [0.25, 0.4] });
  } else if (a.element === 'wind') fx.ring(at, SKILL_COLOURS.wind, 2.5, 0.4);
  if (has('armour')) {
    shatter(fx, at, SKILL_COLOURS.metal, 4 + 2 * l.tier);
    fx.flare(at, SKILL_COLOURS.point, 0.7, 0.08, 1.6);
  }
  if (r.guardBroken) {
    shatter(fx, at, '#ff9a4a', 10);
    fx.flare(at, SKILL_COLOURS.guard, 1.3, 0.12, 1.6);
  }
  if (has('blunt')) dust(fx, at, 5, { speed: [0.5, 1.8], size: [0.2, 0.35] });
  if (has('finisher') && r.killed) {
    embers(fx, at, 18);
    fx.flash(at, SKILL_COLOURS.finish, 10, 7, 0.3);
    fx.sound('skillShine', at, 1);
  }
  // A guard broken cracks loudly; armour pierced, more quietly.
  if (r.guardBroken || has('armour')) fx.sound('skillBreak', at, r.guardBroken ? 1 : 0.4);
}
