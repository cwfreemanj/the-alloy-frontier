/**
 * What enemies' attacks look like (docs/combat-effects.md, part 3). Each enemy has an element, from what it's made of,
 * and its blows land in it: lava and embers, ice shards and frost, glass glints, spores and leaves, rocks and dust, the
 * mere's water. Swings sweep a trail across exactly the arc they hit, bites rake claw marks, blasts and lances throw a
 * jet or a spike down their line, and elites smoulder as they wind up.
 *
 * The ground warnings (Telegraph) are unchanged and come first: these effects only start when a blow lands, and a ground
 * blow's ring goes no farther than the circle it hits. Presentation only: what a blow does is the rules' (and the
 * server's).
 */
import { crownOf, enemyShotVfx, faultOf, type ShotVfxLook } from './vfxLooks';
import * as THREE from 'three';
import type { EnemyAttackDef } from '@alloy/game-rules';
import type { Sfx } from '../audio/GameAudio';
import type { Enemy, EnemyFxHooks } from '../entities/Enemy';
import { boltStyle, colourOf, trailStyle, type Effects } from './Effects';
import { CELL, type MarkKind } from './fxTextures';
import { groundNear } from './Decals';
import type { TrailStyle } from './Ribbons';
import type { ShotLook } from './shotEffects';
import { statusFx } from './statusEffects';

export type Element = 'fire' | 'ice' | 'glass' | 'grove' | 'stone' | 'mere';

/** Each enemy's element, from what it's made of. */
export const ENEMY_ELEMENT: Record<string, Element> = {
  scavenger: 'stone',
  raider: 'stone',
  raider_captain: 'fire',
  sentinel: 'glass',
  warden: 'fire',
  dummy: 'stone',
  cinder_scavenger: 'fire',
  slaghound: 'fire',
  magma_warden: 'fire',
  rime_stalker: 'ice',
  glass_wisp: 'glass',
  frost_colossus: 'ice',
  thorn_scavenger: 'grove',
  bramble_beast: 'grove',
  grove_matriarch: 'grove',
  knocker: 'stone',
  mere_keeper: 'mere',
  tuyere: 'fire',
  clinker: 'fire',
  frazil: 'ice',
  penitent: 'ice',
  woodwose: 'grove',
  puckfist: 'grove',
  sow: 'fire',
  pig: 'fire',
};

export interface Palette {
  /** The element's main colour: trails, rings, sparks. */
  main: string;
  /** Its hot or bright second colour. */
  hot: string;
  /** What hangs in the air after: smoke, mist, spores, dust (drawn over, not added). */
  haze: string;
  /** What's thrown about: slag, ice, glass, splinters, stones, water. */
  bits: string;
  /** Whether its bits glow (glass, ice catch the light; slag is hot). */
  bitsGlow: boolean;
  /** The mark a ground blow leaves. */
  mark: MarkKind;
  markColour: string;
  /** Leaves in its haze (the grove). */
  leaves?: boolean;
  /** The sound of a blow landing in it (audio/fxSounds.ts). */
  burst: Sfx;
}

/** The elements' colours and sounds (restyle here). */
export const PALETTES: Record<Element, Palette> = {
  fire: { main: '#ff6a1a', hot: '#ffd27a', haze: '#2e2824', bits: '#ff8a3a', bitsGlow: true, mark: 'scorch', markColour: '#120c08', burst: 'fireBurst' },
  ice: { main: '#9fe8ff', hot: '#f0fcff', haze: '#dff4ff', bits: '#c8ecff', bitsGlow: true, mark: 'frost', markColour: '#d8f4ff', burst: 'iceCrack' },
  glass: { main: '#7fe8ff', hot: '#ffffff', haze: '#cfeff8', bits: '#bff4ff', bitsGlow: true, mark: 'cracks', markColour: '#14181c', burst: 'glassShatter' },
  grove: { main: '#9fe06a', hot: '#e4ffb0', haze: '#7a9a4a', bits: '#5a4630', bitsGlow: false, mark: 'cracks', markColour: '#1a1410', leaves: true, burst: 'groveBurst' },
  stone: { main: '#ffd8a8', hot: '#fff0d0', haze: '#b49a78', bits: '#6e6258', bitsGlow: false, mark: 'cracks', markColour: '#1a1410', burst: 'stoneBurst' },
  mere: { main: '#4fd8b0', hot: '#d8fff0', haze: '#9fd8c8', bits: '#8fd8e8', bitsGlow: true, mark: 'glow', markColour: '#2f7a5a', burst: 'mereSplash' },
};

export const elementOf = (type: string): Element => ENEMY_ELEMENT[type] ?? 'stone';
/** A palette's element (the one it's the palette of). */
const elementOf2 = (p: Palette): Element => (Object.keys(PALETTES) as Element[]).find((e) => PALETTES[e] === p) ?? 'stone';
export const paletteOf = (type: string): Palette => PALETTES[elementOf(type)];

/** How an attack looks, from its shape and id. */
export type AttackLook = 'swipe' | 'chop' | 'claw' | 'pounce' | 'charge' | 'spike' | 'jet' | 'gust' | 'ground' | 'cloud' | 'pour' | 'cast';

/** Each enemy attack's look. Ids are shared across enemies (each draws it in its own element). */
export function attackLook(a: EnemyAttackDef, type: string): AttackLook {
  // Thrown or cast (docs/ranged-enemies.md): what it lets go is drawn as it flies (EnemyShotPlay).
  if (a.projectile) return 'cast';
  if (a.id === 'puff' || a.id === 'burst') return 'cloud';
  if (a.id === 'pour' || a.id === 'slagfall') return 'pour';
  if (a.shape === 'circle') return 'ground';
  if (a.id === 'blast') return 'jet';
  if (a.id === 'gust') return 'gust';
  if (a.id === 'piston' || a.id === 'lance') return 'spike';
  if (a.id === 'lunge') return 'charge';
  // The hounds: a bite, and a pounce from afar.
  if (HOUNDS.has(type)) return a.id === 'overhead' ? 'pounce' : 'claw';
  if (a.id === 'overhead') return 'chop';
  return 'swipe';
}
const HOUNDS = new Set(['slaghound', 'rime_stalker', 'bramble_beast']);

/** An enemy, as the effects see it. */
export interface Foe {
  /** Its own id: its trail's key. */
  id: string;
  type: string;
  position: THREE.Vector3;
  yaw: number;
  scale: number;
  /** Where a circle attack is centred, if it's placed apart from the enemy. */
  center?: { x: number; z: number } | null;
  elite: boolean;
}

const trails = new Map<string, TrailStyle>();
const trailOf = (p: Palette, heavy: boolean): TrailStyle => {
  const k = `${p.main}|${heavy}`;
  let t = trails.get(k);
  if (!t) trails.set(k, (t = trailStyle(p.main, heavy ? 0.22 : 0.16, heavy ? 1.6 : 1.3, false, 0.35)));
  return t;
};

const fwd = (yaw: number): THREE.Vector3 => new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
const dirAt = (yaw: number, off: number): THREE.Vector3 => new THREE.Vector3(Math.sin(yaw + off), 0, Math.cos(yaw + off));

/**
 * A trail swept across exactly the arc the blow hits, over its active time: what the player sees is where it reached.
 * `vertical`: a chop, from above down to the ground in front, not across.
 */
function sweep(fx: Effects, f: Foe, a: EnemyAttackDef, style: TrailStyle, vertical: boolean): void {
  const steps = 9;
  const h = 1.05 * f.scale;
  const arc = ((a.arcDeg ?? 90) * Math.PI) / 180;
  const inner = a.range * 0.35;
  const outer = a.range * 0.95;
  const side = Math.random() < 0.5 ? -1 : 1;
  const key = `enemy:${f.id}`;
  // Where it stands as the blow starts (it won't move far in a swing).
  const o = f.position.clone();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    fx.after(t * a.active, () => {
      let base: THREE.Vector3;
      let tip: THREE.Vector3;
      if (vertical) {
        // From high overhead down to the ground in front.
        const phi = (1 - t) * 1.6 - 0.15;
        const d = fwd(f.yaw);
        const at = (r: number) => new THREE.Vector3(o.x + d.x * Math.cos(phi) * r, o.y + h * 0.9 + Math.sin(phi) * r, o.z + d.z * Math.cos(phi) * r);
        base = at(inner * 0.6);
        tip = at(outer * 0.8);
      } else {
        const off = side * (t - 0.5) * arc;
        const d = dirAt(f.yaw, off);
        base = new THREE.Vector3(o.x + d.x * inner, o.y + h, o.z + d.z * inner);
        tip = new THREE.Vector3(o.x + d.x * outer, o.y + h - 0.15, o.z + d.z * outer);
      }
      fx.trail(key, base, tip, style, 1);
    });
  }
}

/** A blow landing on the ground at `at` across `radius`, in its element. */
function eruption(fx: Effects, at: THREE.Vector3, radius: number, p: Palette, heavy: boolean, elite: boolean): void {
  const big = elite ? 1.4 : 1;
  // A heavy blow splits the ground (Nova Orbit's Fault Line, out to its radius); a lighter one bursts (its Crown Break).
  if (heavy) fx.vfx.burst(faultOf(elementOf2(p), elite), at.clone().setY(at.y + 0.02), { scale: radius / 2.1, speed: 1.1 });
  else fx.shockwave(at, p.main, radius, 0.4, 0.9);
  fx.mark({ kind: p.mark, at, radius: radius * 0.6, color: colourOf(p.markColour), opacity: p.mark === 'frost' ? 0.6 : 0.75, life: 3, fadeIn: 0.03, rotation: Math.random() * Math.PI * 2 });
  // Its bits thrown up and falling back.
  fx.spray({ count: fx.n(10 * big, 3), at: at.clone().setY(at.y + 0.1), spread: radius * 0.25, speed: [2, 5 * big], up: 3, life: [0.6, 1.1], size: [0.06, 0.13], color: p.bits, color2: p.hot, intensity: p.bitsGlow ? 1.4 : 1, gravity: 14, cell: CELL.shard, spin: 12, glow: p.bitsGlow, floor: at.y + 0.03 });
  // Sparks of its colour flat across the ground.
  fx.spray({ count: fx.n(14 * big, 4), at: at.clone().setY(at.y + 0.2), flat: 0.3, speed: [3, 7], up: 1.5, life: [0.25, 0.55], size: [0.03, 0.05], color: p.main, color2: p.hot, intensity: 1.6, gravity: 10, drag: 1, cell: CELL.streak, stretch: 0.04 });
  // Its haze, rolling out low and rising.
  fx.spray({ count: fx.n(10 * big, 3), at: at.clone().setY(at.y + 0.15), spread: radius * 0.3, flat: 0.2, speed: [1, 2.5 * big], up: 0.6, life: [0.7, 1.3], size: [0.4, 0.7], grow: 2.4, color: p.haze, alpha: 0.45, drag: 2, gravity: -0.3, cell: CELL.smoke, spin: 1, glow: false });
  if (p.leaves) fx.spray({ count: fx.n(8 * big, 2), at: at.clone().setY(at.y + 0.3), spread: radius * 0.3, speed: [1.5, 4], up: 2.5, life: [0.9, 1.5], size: [0.08, 0.13], color: '#6f8f3a', color2: '#a8b84a', gravity: 3, drag: 1.5, cell: CELL.leaf, spin: 6, glow: false });
  fx.flare(at.clone().setY(at.y + 0.4), p.main, 1.1 * big, 0.12, 1.3);
  // The Portable VFX impact in its colour, sized to the blow (a big impact for a heavy one).
  if (!heavy) fx.vfx.burst(crownOf(elementOf2(p)), at.clone().setY(at.y + 0.4), { scale: Math.min(0.5, 0.15 + radius * 0.08) * big, speed: 1.2 });
  // The mere's water bursts up too (a Nova flipbook).
  if (p === PALETTES.mere) fx.nova.play('geyser', at.clone().setY(at.y + radius * 0.35), { size: Math.min(6, radius * 1.6 + 1) });
  if (heavy && (elite || p.bitsGlow)) fx.flash(at.clone().setY(at.y + 1.5), p.main, 14 * big, 9, 0.3);
  // Its element's sound, and for a heavy blow the ground rumbling under it.
  fx.sound(p.burst, at, heavy ? 1 : 0.8);
  if (heavy) fx.sound('skillQuake', at, elite ? 0.7 : 0.5);
}

/** An enemy's blow becomes active: draw it in its element. */
export function enemyAttackFx(fx: Effects, f: Foe, a: EnemyAttackDef): void {
  if (fx.far(f.position)) return;
  const p = paletteOf(f.type);
  const look = attackLook(a, f.type);
  const d = fwd(f.yaw);
  const ground = (x: number, z: number): THREE.Vector3 => new THREE.Vector3(x, groundNear(x, z, f.position.y), z);
  switch (look) {
    case 'swipe':
      sweep(fx, f, a, trailOf(p, a.heavy), false);
      fx.sound(a.heavy ? 'swingHeavy' : 'swing', f.position, 0.7);
      if (elementOf(f.type) === 'fire') fx.spray({ count: fx.n(8, 3), at: f.position.clone().addScaledVector(d, a.range * 0.6).setY(f.position.y + 1), dir: d, cone: (((a.arcDeg ?? 90) / 2) * Math.PI) / 180, flat: 0.3, speed: [2, 5], life: [0.3, 0.6], size: [0.03, 0.05], color: p.main, color2: p.hot, intensity: 1.6, gravity: 4, drag: 1, cell: CELL.streak, stretch: 0.04 });
      return;
    case 'chop': {
      sweep(fx, f, a, trailOf(p, true), true);
      fx.sound('swingHeavy', f.position, 0.8);
      const at = ground(f.position.x + d.x * a.range * 0.7, f.position.z + d.z * a.range * 0.7);
      fx.after(a.active * 0.85, () => eruption(fx, at, Math.min(1.6, a.range * 0.55), p, a.heavy, f.elite));
      return;
    }
    case 'claw': {
      // Three rakes in front, and a spray of its colour.
      const at = f.position.clone().addScaledVector(d, a.range * 0.6).setY(f.position.y + 0.7 * f.scale);
      fx.flare(at, p.main, 1.2 * f.scale, 0.14, 1.4, CELL.claw);
      fx.vfx.burst('hit_02', at, { colour: p.main, scale: 0.6 * f.scale, dir: d, speed: 1.4 });
      fx.spray({ count: fx.n(8, 3), at, dir: d, cone: 0.7, speed: [2, 5], life: [0.2, 0.4], size: [0.025, 0.04], color: p.main, intensity: 1.5, drag: 2, cell: CELL.streak, stretch: 0.04 });
      fx.sound('claw', at, 0.9);
      return;
    }
    case 'pounce':
    case 'charge': {
      // Dust kicked up behind, streaks along the way, and for a pounce the landing.
      const back = d.clone().negate().setY(0.4).normalize();
      fx.sound('skillSweep', f.position, 0.6);
      fx.spray({ count: fx.n(10, 3), at: ground(f.position.x, f.position.z).setY(f.position.y + 0.15), dir: back, cone: 0.6, speed: [1.5, 3.5], up: 0.4, life: [0.5, 0.9], size: [0.3, 0.5], grow: 2.2, color: p.haze, alpha: 0.45, drag: 2, cell: CELL.smoke, spin: 1, glow: false });
      const c = colourOf(p.main);
      for (let i = 0; i < 6; i++) {
        const s = f.position.clone().addScaledVector(d, Math.random() * a.range * 0.5);
        s.y += (0.4 + Math.random() * 1.2) * f.scale;
        fx.glow.spawn({ x: s.x, y: s.y, z: s.z, vx: d.x * 8, vy: 0, vz: d.z * 8, life: 0.2, size: 0.035, r: c.r, g: c.g, b: c.b, alpha: 0.7, drag: 6, cell: CELL.streak, stretch: 0.12 });
      }
      if (look === 'pounce') {
        const at = ground(f.position.x + d.x * a.range * 0.8, f.position.z + d.z * a.range * 0.8);
        fx.after(a.active * 0.9, () => eruption(fx, at, 1.2, p, false, false));
      }
      return;
    }
    case 'spike': {
      // A spike of glass or ice (or a piston's jab) down its line, shards where it ends.
      const from = f.position.clone().addScaledVector(d, 0.5 * f.scale).setY(f.position.y + 1 * f.scale);
      const to = f.position.clone().addScaledVector(d, a.range).setY(f.position.y + 0.8 * f.scale);
      fx.bolt(from, to, boltStyle(p.main, 0.16, 0.04, 0.16, 1.3), { points: 2, jag: 0 });
      fx.spray({ count: fx.n(8, 3), at: to, dir: d, cone: 0.8, speed: [2, 5], up: 1, life: [0.4, 0.8], size: [0.05, 0.1], color: p.bits, color2: p.hot, intensity: 1.4, gravity: 12, cell: CELL.shard, spin: 12, glow: p.bitsGlow, floor: groundNear(to.x, to.z, f.position.y) + 0.03 });
      fx.flare(to, p.hot, 0.7, 0.1, 1.4);
      fx.vfx.burst('hit_01', to, { colour: p.main, scale: 0.6, dir: d, speed: 1.4 });
      const el = elementOf(f.type);
      fx.sound(el === 'ice' ? 'iceCrack' : el === 'glass' ? 'glassShatter' : 'skillKnock', to, 0.9);
      return;
    }
    case 'jet': {
      // Bellows Blast: fire driven down its lane, smoke after it.
      const mouth = f.position.clone().addScaledVector(d, 0.6 * f.scale).setY(f.position.y + 0.9 * f.scale);
      const cone = ((a.arcDeg ?? 18) / 2) * (Math.PI / 180);
      const speed = a.range / 0.35;
      fx.flare(mouth, p.hot, 1, 0.12, 1.6);
      fx.spray({ count: fx.n(30, 10), at: mouth, dir: d, cone, speed: [speed * 0.6, speed], life: [0.3, 0.45], size: [0.25, 0.45], grow: 2.4, color: p.main, color2: p.hot, intensity: 1.3, drag: 2.5, gravity: -1, cell: CELL.glow });
      fx.spray({ count: fx.n(10, 3), at: mouth, dir: d, cone, speed: [speed * 0.3, speed * 0.6], life: [0.8, 1.3], size: [0.3, 0.5], grow: 3, color: p.haze, alpha: 0.45, drag: 2, gravity: -0.6, cell: CELL.smoke, spin: 1, glow: false });
      fx.flash(mouth, p.main, 12, 10, 0.3);
      fx.sound('fireWhoosh', mouth, 1);
      return;
    }
    case 'gust': {
      const at = f.position.clone().addScaledVector(d, 0.6).setY(f.position.y + 0.8);
      fx.spray({ count: fx.n(16, 5), at, dir: d, cone: (((a.arcDeg ?? 80) / 2) * Math.PI) / 180, flat: 0.25, speed: [6, 10], life: [0.18, 0.3], size: [0.03, 0.05], color: '#ffe8d8', alpha: 0.6, drag: 3, cell: CELL.streak, stretch: 0.06 });
      fx.spray({ count: fx.n(6, 2), at: ground(at.x, at.z).setY(f.position.y + 0.1), dir: d, cone: 0.7, flat: 0.15, speed: [3, 5], life: [0.4, 0.7], size: [0.3, 0.5], grow: 2, color: p.haze, alpha: 0.4, drag: 2.5, cell: CELL.smoke, spin: 1, glow: false });
      fx.sound('gust', at, 1);
      return;
    }
    case 'ground': {
      const c = f.center ?? { x: f.position.x + d.x * (a.circleOffset ?? 0), z: f.position.z + d.z * (a.circleOffset ?? 0) };
      eruption(fx, ground(c.x, c.z), a.circleRadius ?? 3, p, a.heavy, f.elite);
      return;
    }
    case 'pour': {
      // Slag Fall, the Sow's pour: molten drops falling on the circle, then the splash.
      const c = f.center ?? { x: f.position.x + d.x * (a.circleOffset ?? 0), z: f.position.z + d.z * (a.circleOffset ?? 0) };
      const at = ground(c.x, c.z);
      const r = a.circleRadius ?? 2.6;
      fx.sound('fireWhoosh', at, 0.4);
      fx.spray({ count: fx.n(14, 5), at: at.clone().setY(at.y + 4), spread: r * 0.4, speed: [0.2, 1], life: [0.35, 0.5], size: [0.07, 0.12], color: '#ff6a1a', color2: '#ffd27a', intensity: 1.8, gravity: 22, cell: CELL.streak, stretch: 0.05, floor: at.y + 0.05 });
      fx.after(0.12, () => {
        eruption(fx, at, r, PALETTES.fire, true, f.elite);
        fx.mark({ kind: 'glow', at, radius: r * 0.7, color: colourOf('#ff5a10').clone().multiplyScalar(0.7), life: 1.6, fadeIn: 0.03, glow: true });
      });
      return;
    }
    case 'cast': {
      // A shot or a spell let go, at its hand: a spell flares in its element, a thrown thing just leaves a few streaks.
      const at = f.position.clone().addScaledVector(d, 0.6 * f.scale).setY(f.position.y + 1.25 * f.scale);
      const spell = a.projectile?.kind === 'spell';
      fx.flare(at, spell ? p.hot : p.main, (spell ? 0.9 : 0.45) * f.scale, 0.1, spell ? 1.5 : 1.1);
      if (spell) fx.vfx.burst('hit_01', at, { colour: p.hot, scale: 0.4 * f.scale, speed: 1.6 });
      fx.spray({ count: fx.n(spell ? 8 : 4, 2), at, dir: d, cone: 0.5, speed: [2, 5], life: [0.15, 0.3], size: [0.025, 0.045], color: p.main, color2: p.hot, intensity: spell ? 1.6 : 1, drag: 3, cell: CELL.streak, stretch: 0.04 });
      // Heard as a player's are let go: a spell as a staff's bolt (fire as a whoosh), a thrown thing as a swing.
      fx.sound(spell ? (elementOf(f.type) === 'fire' ? 'fireWhoosh' : 'castRelease') : a.heavy ? 'swingHeavy' : 'swing', at, spell ? 0.8 : 0.7);
      return;
    }
    case 'cloud': {
      // Spores: a green cloud swelling over the circle, motes drifting in it.
      const c = f.center ?? { x: f.position.x, z: f.position.z };
      const at = ground(c.x, c.z);
      const r = a.circleRadius ?? 2.2;
      fx.spray({ count: fx.n(16 * (r / 2.2), 6), at: at.clone().setY(at.y + 0.4), spread: r * 0.35, flat: 0.4, speed: [0.6, r * 0.9], up: 0.5, life: [1.1, 1.8], size: [0.5, 0.8], grow: 2.6, color: '#9fbf5a', color2: '#cfe8a0', alpha: 0.5, drag: 1.6, gravity: -0.15, cell: CELL.smoke, spin: 0.8, glow: false, fadeIn: 0.1 });
      fx.spray({ count: fx.n(20, 6), at: at.clone().setY(at.y + 0.6), spread: r * 0.5, speed: [0.2, 0.8], up: 0.4, life: [1.2, 2], size: [0.03, 0.05], color: '#d8ff9a', intensity: 1.3, drag: 1, gravity: -0.2, cell: CELL.glow, fadeIn: 0.2 });
      fx.shockwave(at, '#b4e884', r, 0.5, 0.6);
      fx.nova.play('spores', at.clone().setY(at.y + r * 0.4), { size: r * 2, seconds: 1.8 });
      fx.sound('sporePuff', at, 1);
      return;
    }
  }
}

/**
 * One frame of an elite's (or a heavy blow's) wind-up, progress 0..1: it smoulders, steams or sheds motes of its
 * element, faster as the blow comes. It rises from the body, well above the warning on the ground.
 */
export function enemyWindupFx(fx: Effects, f: Foe, a: EnemyAttackDef, k: number, dt: number): void {
  // Heavy blows smoulder; spells gather their element too, heavy or not.
  if ((!a.heavy && a.projectile?.kind !== 'spell') || fx.far(f.position)) return;
  const p = paletteOf(f.type);
  const n = fx.n((f.elite ? 30 : 12) * dt * (0.3 + k * 1.4), 0);
  if (n < 1 && Math.random() > (f.elite ? 30 : 12) * dt * (0.3 + k * 1.4)) return;
  const at = f.position.clone().setY(f.position.y + 1.3 * f.scale);
  fx.spray({ count: Math.max(1, n), at, spread: 0.45 * f.scale, speed: [0.2, 0.8], up: 0.9, life: [0.5, 0.9], size: [0.03, 0.06], color: p.main, color2: p.hot, intensity: 1.4, drag: 1, gravity: -0.6, cell: p.leaves ? CELL.glow : CELL.streak, stretch: p.leaves ? 0 : 0.02, fadeIn: 0.15 });
}

/** What an enemy's shot looks like in flight and where it lands: drawn from what it is, in the enemy's element. */
export interface EnemyShotLook extends ShotLook {
  /** What flies: a bolt of light (a spell), a stone, or a block of ice. */
  model: 'bolt' | 'stone' | 'ice';
}

/**
 * An enemy's thrown or cast attack, as it flies (docs/ranged-enemies.md): a spell is a bolt of its element, trailing
 * sparkles (fire: flame and smoke) and bursting where it lands; a thrown thing is a stone or a block of ice with a faint
 * streak, landing with a thump. Sized by what flies.
 */
export function enemyShotLook(type: string, a: EnemyAttackDef): EnemyShotLook {
  const p = paletteOf(type);
  const el = elementOf(type);
  const scale = (a.projectile?.radius ?? 0.3) / 0.3;
  if (a.projectile?.kind === 'spell') return { model: 'bolt', trail: el === 'fire' ? 'fire' : 'spark', colour: p.main, scale, impact: el === 'fire' ? 'blast' : 'burst', release: false };
  return { model: el === 'ice' ? 'ice' : 'stone', trail: 'arrow', colour: p.bits, scale, impact: 'thump', release: false };
}

/** The Portable VFX head an enemy's spell flies with (fx/vfxLooks.ts), by its element. */
export function enemySpellVfx(type: string): ShotVfxLook {
  return enemyShotVfx(elementOf(type), paletteOf(type).main);
}

/**
 * An area shot bursts (docs/ranged-enemies.md): its element erupts on the ground under where it burst, its ring out to
 * exactly the radius it hits (the server's), so what's drawn is what hurts.
 */
export function enemyBurstFx(fx: Effects, type: string, at: THREE.Vector3, radius: number, heavy: boolean, elite: boolean): void {
  if (fx.far(at)) return;
  eruption(fx, new THREE.Vector3(at.x, groundNear(at.x, at.z, at.y), at.z), radius, paletteOf(type), heavy, elite);
}

/** An enemy's blow landing on the player: a touch of its element where it struck. */
export function enemyStrikeFx(fx: Effects, type: string, at: THREE.Vector3): void {
  const p = paletteOf(type);
  fx.spray({ count: fx.n(6, 2), at, speed: [1.5, 4], up: 1, life: [0.3, 0.6], size: [0.04, 0.08], color: p.bits, color2: p.hot, intensity: p.bitsGlow ? 1.3 : 1, gravity: 10, cell: CELL.shard, spin: 10, glow: p.bitsGlow });
}

/** The hooks every enemy calls (Enemy.fx): its blows, its wind-ups and its fall, drawn through these effects. */
export function enemyHooks(fx: Effects): EnemyFxHooks {
  const foe = (e: Enemy): Foe => ({ id: e.id, type: e.spawn.type, position: e.position, yaw: e.yaw, scale: e.def.scale, center: e.attackCenter, elite: e.def.kind === 'elite' });
  return {
    attack: (e, a) => enemyAttackFx(fx, foe(e), a),
    windup: (e, a, k, dt) => enemyWindupFx(fx, foe(e), a, k, dt),
    died: (e) => enemyDeathFx(fx, foe(e)),
    status: (e, dt) => statusFx(fx, { position: e.position, scale: e.def.scale, radius: e.def.radius, burn: e.brain.burn > 0, shock: e.brain.shock > 0 }, dt),
    aura: (e, colour, tier, dt) => rarityMotes(fx, e.position, e.def.radius, e.def.scale, colour, tier, dt),
  };
}

/** An enemy falls: a last burst of its element (bigger for an elite). */
export function enemyDeathFx(fx: Effects, f: Foe): void {
  if (fx.far(f.position)) return;
  const p = paletteOf(f.type);
  const big = f.elite ? 2 : 1;
  const at = f.position.clone().setY(f.position.y + 0.9 * f.scale);
  fx.spray({ count: fx.n(10 * big, 3), at, spread: 0.3 * f.scale, speed: [0.5, 2], up: 0.8, life: [0.8, 1.4], size: [0.35 * f.scale, 0.6 * f.scale], grow: 2.2, color: p.haze, alpha: 0.45, drag: 1.5, gravity: -0.4, cell: CELL.smoke, spin: 1, glow: false });
  fx.spray({ count: fx.n(12 * big, 4), at, spread: 0.3 * f.scale, speed: [1, 3.5], up: 1.5, life: [0.6, 1.2], size: [0.03, 0.06], color: p.main, color2: p.hot, intensity: 1.6, drag: 1, gravity: p.bitsGlow ? -0.3 : 4, cell: CELL.glow, fadeIn: 0.1 });
  if (p.leaves) fx.spray({ count: fx.n(8 * big, 2), at, speed: [1, 3], up: 2, life: [1, 1.6], size: [0.08, 0.13], color: '#6f8f3a', color2: '#a8b84a', gravity: 3, drag: 1.5, cell: CELL.leaf, spin: 6, glow: false });
  if (f.elite) fx.flash(at, p.main, 16, 10, 0.5);
  // Nova Orbit's Crown Break in its element's colours (14 Dec 2026: in place of the crossed rings), bigger for an elite.
  fx.vfx.burst(crownOf(elementOf(f.type)), at, { scale: 0.32 * f.scale * big, speed: 1.1 });
  fx.sound(p.burst, at, f.elite ? 0.9 : 0.5);
}

/**
 * A rarer enemy's motes (RarityAura.ts): sparks of its rarity's colour rising round it, more and brighter the rarer it
 * is, and for the rarest a slow swirl of light about it.
 */
export function rarityMotes(fx: Effects, at: THREE.Vector3, radius: number, scale: number, colour: THREE.Color, tier: number, dt: number): void {
  if (fx.far(at)) return;
  const rate = (4 + tier * 6) * dt;
  const n = Math.floor(rate) + (Math.random() < rate % 1 ? 1 : 0);
  if (n <= 0) return;
  const r = Math.max(0.5, radius * 1.4);
  for (let i = 0; i < fx.n(n, 0); i++) {
    const a = Math.random() * Math.PI * 2;
    const d = r * (0.4 + Math.random() * 0.7);
    fx.glow.spawn({ x: at.x + Math.cos(a) * d, y: at.y + 0.1 + Math.random() * 0.6 * scale, z: at.z + Math.sin(a) * d, vx: -Math.sin(a) * tier * 0.15, vy: 0.8 + Math.random() * (0.6 + tier * 0.25), vz: Math.cos(a) * tier * 0.15, life: 0.9 + Math.random() * 0.8, size: 0.04 + tier * 0.012, sizeEnd: 0.01, r: colour.r * 1.6, g: colour.g * 1.6, b: colour.b * 1.6, alpha: 0.9, drag: 0.6, cell: CELL.glow, fadeIn: 0.15 });
  }
}
