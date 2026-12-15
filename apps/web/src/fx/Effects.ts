/**
 * Combat effects (docs/combat-effects.md): the one entry point for everything flashy in a fight.
 *
 * Underneath are pooled parts made once:
 * - particles that glow (sparks, embers, flares) and particles that don't (dust, smoke, shards): `Particles`;
 * - weapon trails and thick lightning: `Ribbons`;
 * - marks on the ground: `GroundMarks`;
 * - short flashes of real light, through the world's light pool (so the number of lights never changes).
 * Each is one draw call, compiled while the game loads (Game.prewarm). Quality scales them: low has 40% of the
 * particles, no light flashes and no marks; medium 75%. Telegraphs (below) stay as they were: readability first.
 */
import * as THREE from 'three';
import { Vfx, VFX_CAP } from './Vfx';
import { Nova } from './Nova';
import { hitBurst } from './vfxLooks';
import { volleyYaws } from '@alloy/world';
import type { Sfx } from '../audio/GameAudio';
import { freeze, thaw } from '../core/still';
import { GroundMarks, type MarkSpec } from './Decals';
import { CELL, markAtlas, particleAtlas } from './fxTextures';
import { Particles, type ParticleSpec } from './Particles';
import { Ribbons, type BoltStyle, type TrailStyle } from './Ribbons';
import { forkedBolt } from './shapes';

interface Transient {
  obj: THREE.Object3D;
  t: number;
  life: number;
  update: (k: number, dt: number) => void;
}

export type FxQuality = 'low' | 'medium' | 'high';

/** Where flashes of light go: the world's light pool (world/LightPool.ts). */
export interface FlashLights {
  flash(at: THREE.Vector3, color: THREE.ColorRepresentation, intensity: number, distance: number, seconds: number): void;
}

export interface FxOptions {
  camera?: THREE.Camera;
  lights?: FlashLights;
}

/** A spray of particles: how many, from where, which way, how fast, and what they look like. */
export interface Spray {
  count: number;
  at: THREE.Vector3;
  /** Spawned this far (m) around `at`. */
  spread?: number;
  /** The way they go, and how far from it (radians; π, the default, is all round). */
  dir?: THREE.Vector3;
  cone?: number;
  /** Squash the directions towards the ground plane: 0 is flat, 1 as they were. */
  flat?: number;
  speed: [number, number];
  /** Added upward speed. */
  up?: number;
  life: [number, number];
  size: [number, number];
  /** Size at the end, as a multiple of the start. */
  grow?: number;
  color: THREE.ColorRepresentation;
  /** A second colour: each particle is somewhere between the two. */
  color2?: THREE.ColorRepresentation;
  /** Brightness (above 1 glows with bloom). */
  intensity?: number;
  alpha?: number;
  gravity?: number;
  drag?: number;
  cell: number;
  stretch?: number;
  spin?: number;
  fadeIn?: number;
  /** Bounce off the ground at this height. */
  floor?: number;
  /** False: drawn over, not added (dust, smoke, shards). */
  glow?: boolean;
}

/** Particles kept per kind: generous for one big fight, fixed for ever. */
export const POOL = { glow: 1400, dust: 500, marks: 12 } as const;
/** How much of each effect each quality draws. */
export const QUALITY_SCALE: Record<FxQuality, number> = { low: 0.4, medium: 0.75, high: 1 };
/** Effects farther than this from the camera aren't drawn at all. */
export const FAR = 45;
/** Effects' sounds are at full volume within `near` metres of the camera, fade out with distance, and are gone past `far`. */
export const HEARING = { near: 8, far: 40 } as const;

const colours = new Map<string, THREE.Color>();
/** A colour parsed once and kept (effects ask for the same few every frame). */
export function colourOf(c: THREE.ColorRepresentation): THREE.Color {
  if (c instanceof THREE.Color) return c;
  const key = String(c);
  let v = colours.get(key);
  if (!v) colours.set(key, (v = new THREE.Color(c)));
  return v;
}

const scratch = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), cam: new THREE.Vector3(), col: new THREE.Color() };

export class Effects {
  private items: Transient[] = [];
  readonly glow: Particles;
  readonly dust: Particles;
  readonly ribbons: Ribbons;
  readonly marks: GroundMarks;
  /** The Portable VFX effects (hits, impacts, shots' heads, flames): fx/Vfx.ts. */
  readonly vfx: Vfx;
  /** The Nova VFX flipbooks (crits, slams, strikes, sigils, heals): fx/Nova.ts. */
  readonly nova: Nova;
  private quality: FxQuality = 'medium';
  /** "Reduce flashes" (settings): light flashes and the brightest flares are dimmed. */
  reduceFlashes = false;
  /** Where the effects' sounds go, already faded by distance (Game connects the game's audio). Null: silent. */
  sounds: ((name: Sfx, volume: number) => void) | null = null;
  private timers: Array<{ at: number; fn: () => void }> = [];
  private clock = 0;
  private readonly spec: ParticleSpec = { x: 0, y: 0, z: 0, life: 1, size: 1, r: 1, g: 1, b: 1, cell: 0 };

  constructor(
    private scene: THREE.Scene,
    private opts: FxOptions = {},
  ) {
    this.glow = new Particles(POOL.glow, true, particleAtlas());
    this.dust = new Particles(POOL.dust, false, particleAtlas());
    this.ribbons = new Ribbons();
    this.marks = new GroundMarks(POOL.marks, markAtlas());
    scene.add(this.glow.mesh, this.dust.mesh, this.ribbons.mesh, this.marks.group);
    this.vfx = new Vfx(scene);
    this.nova = new Nova(scene, opts.camera ?? null);
  }

  setQuality(q: FxQuality): void {
    this.quality = q;
    this.vfx.cap = VFX_CAP[q];
    this.nova.cap = q === 'low' ? 6 : q === 'medium' ? 12 : 20;
    if (q === 'low') this.marks.clear();
  }

  /** How much of an effect to draw at this quality (a count multiplier). */
  get scale(): number {
    return QUALITY_SCALE[this.quality];
  }

  /** A count at this quality, never below `min`. */
  n(count: number, min = 1): number {
    return Math.max(min, Math.round(count * this.scale));
  }

  /** The camera's position (effects face it and skip what's far from it). */
  get eye(): THREE.Vector3 {
    return this.opts.camera ? this.opts.camera.getWorldPosition(scratch.cam) : scratch.cam.set(0, 10, 0);
  }

  /** Too far from the camera to be worth drawing. */
  far(at: THREE.Vector3): boolean {
    return !!this.opts.camera && at.distanceToSquared(this.eye) > FAR * FAR;
  }

  /** Run `fn` in `seconds` (effects with beats: a bolt striking again). */
  after(seconds: number, fn: () => void): void {
    this.timers.push({ at: this.clock + seconds, fn });
  }

  /** A sound made at `at` (null: right here), quieter the farther it is from the camera (HEARING). */
  sound(name: Sfx, at: THREE.Vector3 | null, volume = 1): void {
    if (!this.sounds || !(volume > 0)) return;
    let k = 1;
    if (at && this.opts.camera) {
      const t = Math.min(1, Math.max(0, (HEARING.far - at.distanceTo(this.eye)) / (HEARING.far - HEARING.near)));
      k = t * t;
    }
    if (volume * k > 0.01) this.sounds(name, volume * k);
  }

  // ---------------------------------------------------------------- the building blocks

  /** A spray of particles (see Spray). */
  spray(s: Spray): void {
    if (this.far(s.at)) return;
    const pool = s.glow === false ? this.dust : this.glow;
    const c1 = colourOf(s.color);
    const c2 = s.color2 !== undefined ? colourOf(s.color2) : c1;
    const I = s.intensity ?? 1;
    const p = this.spec;
    const dir = scratch.a;
    const u = scratch.b;
    const v = scratch.c;
    const cone = s.cone ?? Math.PI;
    for (let i = 0; i < s.count; i++) {
      // A direction in the cone around `dir` (or anywhere).
      const cosT = 1 - Math.random() * (1 - Math.cos(cone));
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const phi = Math.random() * Math.PI * 2;
      if (s.dir) {
        const d = s.dir;
        u.set(Math.abs(d.y) < 0.9 ? 0 : 1, Math.abs(d.y) < 0.9 ? 1 : 0, 0).cross(d).normalize();
        v.crossVectors(d, u);
        dir.copy(d).multiplyScalar(cosT).addScaledVector(u, sinT * Math.cos(phi)).addScaledVector(v, sinT * Math.sin(phi));
      } else dir.set(sinT * Math.cos(phi), cosT, sinT * Math.sin(phi));
      if (s.flat !== undefined) {
        dir.y *= s.flat;
        dir.normalize();
      }
      const speed = s.speed[0] + Math.random() * (s.speed[1] - s.speed[0]);
      const sp = s.spread ?? 0;
      const m = Math.random();
      p.x = s.at.x + (Math.random() - 0.5) * 2 * sp;
      p.y = s.at.y + (Math.random() - 0.5) * 2 * sp * 0.5;
      p.z = s.at.z + (Math.random() - 0.5) * 2 * sp;
      p.vx = dir.x * speed;
      p.vy = dir.y * speed + (s.up ?? 0);
      p.vz = dir.z * speed;
      p.life = s.life[0] + Math.random() * (s.life[1] - s.life[0]);
      p.size = s.size[0] + Math.random() * (s.size[1] - s.size[0]);
      p.sizeEnd = p.size * (s.grow ?? 1);
      p.r = (c1.r + (c2.r - c1.r) * m) * I;
      p.g = (c1.g + (c2.g - c1.g) * m) * I;
      p.b = (c1.b + (c2.b - c1.b) * m) * I;
      p.alpha = s.alpha ?? 1;
      p.fadeIn = s.fadeIn ?? 0;
      p.drag = s.drag ?? 0;
      p.gravity = s.gravity ?? 0;
      p.cell = s.cell;
      p.rot = Math.random() * Math.PI * 2;
      p.spin = s.spin ? (Math.random() - 0.5) * 2 * s.spin : 0;
      p.stretch = s.stretch ?? 0;
      p.floor = s.floor;
      if (!pool.spawn(p)) return;
    }
  }

  /** One still glow (a flash at an impact, a muzzle, a hit). */
  flare(at: THREE.Vector3, color: THREE.ColorRepresentation, size: number, life: number, intensity = 2, cell: number = CELL.flare): void {
    if (this.far(at)) return;
    const c = colourOf(color);
    const k = this.reduceFlashes ? 0.55 : 1;
    const p = this.spec;
    p.x = at.x;
    p.y = at.y;
    p.z = at.z;
    p.vx = p.vy = p.vz = 0;
    p.life = life;
    p.size = size * k;
    p.sizeEnd = size * k * 1.35;
    p.r = c.r * intensity * k;
    p.g = c.g * intensity * k;
    p.b = c.b * intensity * k;
    p.alpha = 1;
    p.fadeIn = 0;
    p.drag = 0;
    p.gravity = 0;
    p.cell = cell;
    p.rot = Math.random() * Math.PI;
    p.spin = 0;
    p.stretch = 0;
    p.floor = undefined;
    this.glow.spawn(p);
  }

  /** A flash of real light that lights the ground and everything near (not on low quality). */
  flash(at: THREE.Vector3, color: THREE.ColorRepresentation, intensity: number, distance: number, seconds: number): void {
    if (this.quality === 'low' || !this.opts.lights || this.far(at)) return;
    this.opts.lights.flash(at, color, intensity * (this.reduceFlashes ? 0.3 : 1), distance, seconds);
  }

  /** A mark on the ground (not on low quality). */
  mark(spec: MarkSpec): void {
    if (this.quality === 'low' || this.far(spec.at)) return;
    this.marks.add(spec);
  }

  /** A ring rolling out across the ground from `at` to `radius`. */
  shockwave(at: THREE.Vector3, color: THREE.ColorRepresentation, radius: number, life = 0.4, intensity = 1.6): void {
    if (this.quality === 'low') {
      this.ring(at, typeof color === 'string' ? color : `#${colourOf(color).getHexString()}`, radius, life);
      return;
    }
    const c = scratch.col.copy(colourOf(color)).multiplyScalar(intensity);
    this.mark({ kind: 'ring', at, radius: 0.3, radiusEnd: radius, color: c.clone(), life, glow: true, fadeIn: 0.02 });
  }

  /** A weapon trail: call each frame while the blade swings (see Ribbons.trail). */
  trail(key: string, base: THREE.Vector3, tip: THREE.Vector3, style: TrailStyle, strength = 1): void {
    if (this.far(tip)) return;
    this.ribbons.trail(key, base, tip, style, strength);
  }

  /** A forked bolt of lightning from a to b. */
  bolt(a: THREE.Vector3, b: THREE.Vector3, style: BoltStyle, opts: { points?: number; jag?: number; forks?: number; forkStyle?: BoltStyle } = {}): void {
    if (this.far(a) && this.far(b)) return;
    const paths = forkedBolt(a.x, a.y, a.z, b.x, b.y, b.z, { points: opts.points ?? 12, jag: opts.jag ?? 0.16, forks: opts.forks ?? 0 });
    paths.forEach((path, i) => this.ribbons.bolt(path, i === 0 ? style : (opts.forkStyle ?? style)));
  }

  /** One of each part, out of sight, whatever the distance or quality: compiled while the game loads (Game.prewarm). */
  prewarm(at: THREE.Vector3): void {
    const p = this.spec;
    Object.assign(p, { x: at.x, y: at.y, z: at.z, vx: 0, vy: 0, vz: 0, life: 0.05, size: 0.1, sizeEnd: 0.1, r: 1, g: 1, b: 1, alpha: 1, fadeIn: 0, drag: 0, gravity: 0, cell: CELL.glow, rot: 0, spin: 0, stretch: 0, floor: undefined });
    this.glow.spawn(p);
    this.dust.spawn(p);
    this.ribbons.bolt([at.x, at.y, at.z, at.x + 1, at.y, at.z], boltStyle('#ffffff', 0.1, 0.02, 0.05));
    this.marks.add({ kind: 'glow', at, radius: 1, color: new THREE.Color(1, 1, 1), life: 0.05, glow: true });
  }

  // ---------------------------------------------------------------- what the game asks for

  /** A blow landing: hot streaks off the point of impact and a flash where it struck. */
  impact(at: THREE.Vector3, color: THREE.ColorRepresentation, count = 12, big = false): void {
    this.spray({ count: this.n(count, 3), at, speed: [2.5, big ? 7.5 : 5.5], up: 1.2, life: [0.18, 0.42], size: [0.03, 0.05], color, intensity: 1.6, gravity: 11, drag: 1.5, cell: CELL.streak, stretch: 0.045 });
    this.flare(at, color, big ? 0.8 : 0.5, big ? 0.12 : 0.08, 1.4);
    // The Portable VFX hit (a bigger impact for a heavy blow), in the blow's colour (14 Dec 2026).
    // A heavy blow: Nova Orbit's Crown Break in its colours (14 Dec 2026: in place of the crossed rings).
    const id = hitBurst(big, typeof color === 'string' ? color : undefined);
    if (!this.far(at)) this.vfx.burst(id, at, id.startsWith('crown') ? { scale: 0.3, speed: 1.2 } : { colour: color, scale: 0.55, speed: 1.4 });
  }

  sparks(pos: THREE.Vector3, color: string, count = 14, speed = 4): void {
    this.spray({ count: this.n(count, 2), at: pos, speed: [speed * 0.2, speed], up: 1, life: [0.35, 0.65], size: [0.035, 0.06], color, intensity: 1.25, gravity: 14, cell: CELL.streak, stretch: 0.03 });
  }

  /** A short readable slash arc in front of the attacker. `inner`: where its inside edge is, as a share of the radius. */
  slash(origin: THREE.Vector3, yaw: number, opts: { radius: number; arcDeg: number; tilt: number; color: string; reverse?: boolean; y?: number; inner?: number }): void {
    const theta = (opts.arcDeg * Math.PI) / 180;
    const geo = new THREE.RingGeometry(opts.radius * (opts.inner ?? 0.45), opts.radius, opts.arcDeg > 180 ? 64 : 28, 1, -theta / 2, theta);
    const mat = new THREE.MeshBasicMaterial({ color: opts.color, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const mesh = new THREE.Mesh(geo, mat);
    const holder = new THREE.Group();
    holder.position.copy(origin);
    holder.position.y += opts.y ?? 1.1;
    holder.rotation.y = yaw;
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = -Math.PI / 2; // ring centre angle 0 (+X) -> +Z (forward) after the X rotation
    const tiltGroup = new THREE.Group();
    tiltGroup.rotation.z = opts.tilt;
    tiltGroup.add(mesh);
    holder.add(tiltGroup);
    this.scene.add(holder);
    this.items.push({
      obj: holder,
      t: 0,
      life: 0.18,
      update: (k) => {
        mat.opacity = 0.55 * (1 - k);
        mesh.scale.setScalar(0.85 + k * 0.25);
      },
    });
  }

  ring(pos: THREE.Vector3, color: string, maxRadius: number, life = 0.45): void {
    const geo = new THREE.RingGeometry(0.85, 1, 48);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.copy(pos);
    m.position.y += 0.08;
    this.scene.add(m);
    this.items.push({
      obj: m,
      t: 0,
      life,
      update: (k) => {
        m.scale.setScalar(0.5 + k * maxRadius);
        mat.opacity = 0.8 * (1 - k);
      },
    });
  }

  /** Lightning out from `center` all round to `radius` (a discharge; the Storm Arc has its own, fx/stormArc.ts). */
  lightning(center: THREE.Vector3, radius: number, color = '#7ff0ff'): void {
    const style = boltStyle(color, 0.22, 0.03, 0.2);
    const from = scratch.a;
    const to = scratch.b;
    const n = this.n(8, 4);
    for (let b = 0; b < n; b++) {
      const a = (b / n) * Math.PI * 2 + Math.random() * 0.4;
      from.set(center.x, center.y + 1, center.z);
      to.set(center.x + Math.sin(a) * radius * 0.9, center.y + 0.05, center.z + Math.cos(a) * radius * 0.9);
      this.bolt(from, to, style, { points: 10, jag: 0.15 });
    }
    this.shockwave(center, color, radius, 0.4);
  }

  update(dt: number): void {
    this.clock += dt;
    for (let i = this.timers.length - 1; i >= 0; i--) {
      if (this.timers[i].at > this.clock) continue;
      const t = this.timers[i];
      this.timers.splice(i, 1);
      t.fn();
    }
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.t += dt;
      const k = Math.min(1, it.t / it.life);
      it.update(k, dt);
      if (k >= 1) {
        this.scene.remove(it.obj);
        it.obj.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.geometry) m.geometry.dispose();
          const mat = m.material as THREE.Material | undefined;
          if (mat && 'dispose' in mat) mat.dispose();
        });
        this.items.splice(i, 1);
      }
    }
    this.glow.update(dt);
    this.dust.update(dt);
    this.ribbons.update(dt, this.eye);
    this.marks.update(dt);
    this.vfx.update(dt);
    this.nova.update(dt);
  }
}

const bolts = new Map<string, BoltStyle>();
/** A bolt's look, made once per colour and size (the ribbons keep a reference, so these never change). */
export function boltStyle(color: THREE.ColorRepresentation, width: number, coreWidth: number, life: number, intensity = 2.4): BoltStyle {
  const key = `${String(color)}|${width}|${coreWidth}|${life}|${intensity}`;
  let s = bolts.get(key);
  if (!s) {
    s = { glow: colourOf(color).clone().multiplyScalar(intensity), core: new THREE.Color(1, 1, 1).lerp(colourOf(color), 0.15).multiplyScalar(intensity * 1.7), width, coreWidth, life };
    bolts.set(key, s);
  }
  return s;
}

const trails = new Map<string, TrailStyle>();
/** A trail's look, made once per colour (the ribbons keep a reference). */
export function trailStyle(color: THREE.ColorRepresentation, life: number, intensity = 1.6, electric = false, body = 0.45): TrailStyle {
  const key = `${String(color)}|${life}|${intensity}|${electric}|${body}`;
  let s = trails.get(key);
  if (!s) {
    s = { color: colourOf(color).clone().multiplyScalar(intensity * 0.45), edge: new THREE.Color(1, 1, 1).lerp(colourOf(color), 0.55).multiplyScalar(intensity), life, electric, body };
    trails.set(key, s);
  }
  return s;
}

/** Flat rectangles on the ground (y = 0), one along each yaw from the origin out to `length`, `width` wide. */
function laneGeometry(yaws: readonly number[], length: number, width: number, start = 0): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const yaw of yaws) {
    const dx = Math.sin(yaw);
    const dz = Math.cos(yaw);
    // Across the lane: its right-hand side as it points away.
    const nx = Math.cos(yaw) * (width / 2);
    const nz = -Math.sin(yaw) * (width / 2);
    const a = [dx * start - nx, 0, dz * start - nz];
    const b = [dx * start + nx, 0, dz * start + nz];
    const c = [dx * length + nx, 0, dz * length + nz];
    const d = [dx * length - nx, 0, dz * length - nz];
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/** A lane's edges: a thin strip down each side and across its far end (where a shot stops). */
function laneEdges(yaws: readonly number[], length: number, width: number, rim: number): THREE.BufferGeometry {
  const parts: number[] = [];
  for (const yaw of yaws) {
    for (const side of [-1, 1]) {
      // A strip `rim` wide just inside each side.
      const off = side * (width / 2 - rim / 2);
      const g = laneGeometry([yaw], length, rim);
      const arr = g.getAttribute('position').array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) parts.push(arr[i] + Math.cos(yaw) * off, 0, arr[i + 2] - Math.sin(yaw) * off);
      g.dispose();
    }
    // Across the far end.
    const end = laneGeometry([yaw], length, width, length - rim);
    parts.push(...(end.getAttribute('position').array as Float32Array));
    end.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(parts, 3));
  return g;
}

/**
 * Ground telegraph decal: sector or circle, with an inner fill that grows with windup progress. Heavy attacks (the
 * ones to dodge rather than block) are red with a bright edge that pulses faster as the blow nears; light ones are
 * amber, so the two read apart at a glance (roadmap section 7). A thrown or cast attack's are lanes, one for each shot,
 * as wide as what flies and as long as it goes (docs/ranged-enemies.md).
 */
export class Telegraph {
  readonly group = new THREE.Group();
  private outline: THREE.Mesh;
  private fill: THREE.Mesh;
  private edge: THREE.Mesh;
  /** A narrow cone's two sides (a long blast reads as a lane, not a faint wedge). */
  private sides: THREE.Mesh[] = [];
  private outlineMat: THREE.MeshBasicMaterial;
  private fillMat: THREE.MeshBasicMaterial;
  private edgeMat: THREE.MeshBasicMaterial;
  private pulse = 0;
  private lastShown = 0;

  constructor(
    shape: 'arc' | 'circle' | 'lanes',
    radius: number,
    arcDeg = 360,
    readonly heavy = false,
    lanes: { count: number; width: number } = { count: 1, width: 0.5 },
  ) {
    const colour = heavy ? '#ff3a1a' : '#ffa23a';
    this.outlineMat = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
    this.fillMat = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide });
    this.edgeMat = new THREE.MeshBasicMaterial({ color: heavy ? '#ff6a3a' : '#ffc070', transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
    if (shape === 'lanes') {
      // Built flat on the ground pointing +Z (the enemy's facing): the group turns with it. Its arc is the volley's spread.
      const yaws = volleyYaws(0, lanes.count, arcDeg);
      this.outline = new THREE.Mesh(laneGeometry(yaws, radius, lanes.width), this.outlineMat);
      this.fill = new THREE.Mesh(laneGeometry(yaws, radius, lanes.width), this.fillMat);
      this.edge = new THREE.Mesh(laneEdges(yaws, radius, lanes.width, heavy ? 0.1 : 0.06), this.edgeMat);
      for (const m of [this.outline, this.fill, this.edge]) m.renderOrder = 2;
      this.group.add(this.outline, this.fill, this.edge);
      this.group.visible = false;
      freeze(this.group);
      return;
    }
    const theta = Math.min(Math.PI * 2, (arcDeg * Math.PI) / 180);
    const start = shape === 'circle' ? 0 : Math.PI / 2 - theta / 2;
    const sweep = shape === 'circle' ? Math.PI * 2 : theta;
    const mk = (r: number) => new THREE.CircleGeometry(r, shape === 'circle' ? 40 : 32, start, sweep);
    this.outline = new THREE.Mesh(mk(radius), this.outlineMat);
    this.fill = new THREE.Mesh(mk(radius), this.fillMat);
    // Where the blow reaches: a rim at full radius (thicker for heavy attacks).
    const rim = heavy ? 0.16 : 0.08;
    this.edge = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.05, radius - rim), radius, shape === 'circle' ? 48 : 32, 1, start, sweep), this.edgeMat);
    for (const m of [this.outline, this.fill, this.edge]) {
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = 2;
    }
    // Sector geometry is built around +Y in XY; after rotation that becomes -Z, so flip to +Z.
    if (shape === 'arc') for (const m of [this.outline, this.fill, this.edge]) m.rotation.z = Math.PI;
    this.group.add(this.outline, this.fill, this.edge);
    // A long, narrow cone (the Tuyère's blast) also gets its sides drawn, from the enemy out to the rim.
    if (shape === 'arc' && arcDeg <= 40) {
      for (const sign of [-1, 1]) {
        const strip = new THREE.PlaneGeometry(rim, radius);
        strip.translate(0, radius / 2, 0);
        const side = new THREE.Mesh(strip, this.edgeMat);
        // Lay it flat pointing +Z, then turn it to the cone's edge.
        side.rotation.x = Math.PI / 2;
        side.renderOrder = 2;
        const pivot = new THREE.Group();
        pivot.rotation.y = (sign * theta) / 2;
        pivot.add(side);
        this.group.add(pivot);
        this.sides.push(side);
      }
    }
    this.group.visible = false;
    freeze(this.group); // hidden, it stays put (every enemy has one for each of its attacks)
  }

  show(progress: number, active: boolean): void {
    this.group.visible = true;
    thaw(this.group);
    const p = Math.max(0.02, Math.min(1, progress));
    this.fill.scale.setScalar(p);
    this.fillMat.opacity = active ? 0.6 : 0.22 + p * 0.25;
    this.outlineMat.opacity = active ? 0.35 : 0.16;
    if (active) this.edgeMat.opacity = 0.9;
    else if (this.heavy) {
      // Faster as the blow nears: about 2 beats a second at the start, 7 at the end (in real time, at any frame rate).
      const now = performance.now() / 1000;
      const dt = this.lastShown ? Math.min(0.1, now - this.lastShown) : 0;
      this.lastShown = now;
      this.pulse += dt * (2 + p * 5) * Math.PI * 2;
      this.edgeMat.opacity = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(this.pulse)) * (0.4 + 0.6 * p);
    } else this.edgeMat.opacity = 0.25 + p * 0.3;
  }

  hide(): void {
    if (this.group.visible) {
      this.group.visible = false;
      freeze(this.group);
    }
    this.pulse = 0;
    this.lastShown = 0;
  }

  dispose(): void {
    this.outline.geometry.dispose();
    this.fill.geometry.dispose();
    this.edge.geometry.dispose();
    for (const s of this.sides) s.geometry.dispose();
    this.outlineMat.dispose();
    this.fillMat.dispose();
    this.edgeMat.dispose();
  }
}
