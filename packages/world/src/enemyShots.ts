/**
 * Enemies' thrown and cast attacks in flight (docs/ranged-enemies.md). The world server flies them and decides what they
 * hit; offline, the browser flies its own enemies' the same way, and online it flies the server's for show.
 *
 * A shot leaves the enemy at chest height along the line it committed to (enemies stop turning 70% of the way through a
 * windup, so the lane drawn on the ground is where it goes), aimed up or down at the chest of whom it went for. It flies
 * straight, without homing, and stops at the first player whose body its path crosses, at a wall or a rock, at the
 * ground, or at the end of its range.
 *
 * What it does there depends on its kind (shotKind): a single target's shot, and each of a volley's (several hits), hits
 * the player it reached; an area's bursts, and hits everyone within its radius (burstHits).
 */
import { AIM_HEIGHT, areaDamage, type EnemyAttackDef } from '@alloy/game-rules';
import type { ColliderWorld } from './Colliders';
import type { EnemySim } from './enemySim';
import { terrainHeight } from './Terrain';

/** A player as a shot sees them: an id, and where their feet are. */
export interface ShotTarget {
  id: string;
  x: number;
  y: number;
  z: number;
}

/** A player's body to a shot: how wide it is, and how high it reaches above their feet. */
export const SHOT_BODY = { radius: 0.4, height: 1.9 } as const;
/** Where a shot leaves an enemy: this high up its body (times its size), just in front of it. */
export const SHOT_RELEASE = { height: 1.25, out: 0.1 } as const;
/** The steepest a shot is aimed up or down (rise over run). */
const MAX_SLOPE = 0.6;
/** Round things thinner than this (posts, poles) a shot flies past; trunks, rocks and walls stop it. */
const SLIM = 0.25;
/** Halvings when finding where along a step a shot met a wall or the ground. */
const SEARCH = 8;

export interface EnemyShot {
  id: number;
  enemyId: string;
  /** The enemy's kind, for its look. */
  type: string;
  /** The attack that loosed it: how it flies, and what it does (its damage at the enemy's level). */
  attack: EnemyAttackDef;
  /** Shots loosed together (a volley): each lands on its own. */
  volley: number;
  /** Where it is, and which way it's going (a unit vector). */
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  /** How far it may still fly (m). */
  left: number;
  /** Where it belongs: the world (null), or a copy's id. It hits only players there. */
  space: string | null;
}

export type ShotEndReason = 'player' | 'wall' | 'ground' | 'range';

/** A shot that ended this step: where, why, and whom it hit. */
export interface ShotEnd {
  shot: EnemyShot;
  x: number;
  y: number;
  z: number;
  reason: ShotEndReason;
  hit: string | null;
}

/** Where a shot starts and which way it goes. */
export interface ShotLine {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
}

/** The yaws of a volley: `count` shots spread evenly over `spreadDeg` around `yaw` (one shot: straight on). */
export function volleyYaws(yaw: number, count = 1, spreadDeg = 0): number[] {
  const n = Math.max(1, Math.floor(count));
  if (n === 1) return [yaw];
  const spread = (spreadDeg * Math.PI) / 180;
  return Array.from({ length: n }, (_, i) => yaw + (i / (n - 1) - 0.5) * spread);
}

/** Where an enemy's shots aim: the chest of whom it went for (null when nobody). */
export function aimOf(e: EnemySim): { x: number; y: number; z: number } | null {
  const t = e.target;
  if (!t) return null;
  return { x: t.pos.x, y: (t.y ?? terrainHeight(t.pos.x, t.pos.z)) + AIM_HEIGHT, z: t.pos.z };
}

/** An attack's shots as they leave an enemy: along its facing (fanned for a volley), up or down at `aim`'s height. */
export function aimShots(e: EnemySim, a: EnemyAttackDef, aim: { x: number; y: number; z: number } | null): ShotLine[] {
  const out = e.def.radius + SHOT_RELEASE.out;
  const x = e.x + Math.sin(e.yaw) * out;
  const z = e.z + Math.cos(e.yaw) * out;
  const y = e.y + SHOT_RELEASE.height * e.def.scale;
  const run = aim ? Math.max(2, Math.hypot(aim.x - x, aim.z - z)) : 1;
  const slope = aim ? Math.max(-MAX_SLOPE, Math.min(MAX_SLOPE, (aim.y - y) / run)) : 0;
  const len = Math.hypot(1, slope);
  return volleyYaws(e.yaw, a.projectile?.count, a.projectile?.spreadDeg).map((yaw) => ({ x, y, z, dx: Math.sin(yaw) / len, dy: slope / len, dz: Math.cos(yaw) / len }));
}

/**
 * Where along a step (0 to 1 of `len` metres) a shot first touches a player's body, or null if it doesn't. Side on, it
 * touches when it comes within its own radius and the player's of their middle; and it must be at a height between their
 * feet and the top of their head.
 */
export function shotCrossing(s: ShotLine, len: number, radius: number, p: ShotTarget): number | null {
  const R = radius + SHOT_BODY.radius;
  const Dx = s.dx * len;
  const Dz = s.dz * len;
  const fx = s.x - p.x;
  const fz = s.z - p.z;
  const A = Dx * Dx + Dz * Dz;
  const C = fx * fx + fz * fz - R * R;
  let enter: number;
  if (C <= 0) enter = 0;
  else {
    if (A < 1e-12) return null;
    const B = 2 * (fx * Dx + fz * Dz);
    const disc = B * B - 4 * A * C;
    if (disc < 0) return null;
    enter = (-B - Math.sqrt(disc)) / (2 * A);
    if (enter < 0 || enter > 1) return null;
  }
  // Its height where it comes in, and where it's closest to their middle: either within their body counts.
  const close = A < 1e-12 ? enter : Math.max(enter, Math.min(1, -(fx * Dx + fz * Dz) / A));
  const within = (k: number) => {
    const y = s.y + s.dy * len * k;
    return y >= p.y - radius && y <= p.y + SHOT_BODY.height + radius;
  };
  return within(enter) || within(close) ? enter : null;
}

/**
 * How far a point is from a player's body (0 inside it): their body is a column SHOT_BODY.radius wide, from their feet to
 * SHOT_BODY.height above them. What an area's burst measures to.
 */
export function bodyDistance(at: { x: number; y: number; z: number }, p: ShotTarget): number {
  const across = Math.hypot(at.x - p.x, at.z - p.z);
  const up = Math.max(0, p.y - at.y, at.y - (p.y + SHOT_BODY.height));
  return Math.max(0, Math.hypot(across, up) - SHOT_BODY.radius);
}

/** Someone an area's burst reached: how far from it (to their body), and the damage at that distance. */
export interface BurstHit {
  id: string;
  distance: number;
  damage: number;
}

/**
 * Whom an area shot's burst reaches, and how hard (areaDamage: full at the burst, half at its rim). The player it burst on
 * takes it full; everyone else of its place within its radius of the burst takes it by their distance, unless a wall or
 * a rock stands between them and the burst (with `colliders`). Nobody for a shot that isn't an area's.
 */
export function burstHits(end: ShotEnd, players: readonly ShotTarget[], colliders: ColliderWorld | null = null): BurstHit[] {
  const area = end.shot.attack.projectile?.area;
  if (!area) return [];
  const out: BurstHit[] = [];
  for (const p of players) {
    const struck = p.id === end.hit;
    const distance = struck ? 0 : bodyDistance(end, p);
    if (distance > area.radius) continue;
    if (!struck && colliders && !colliders.clearLine(end, { x: p.x, y: p.y + AIM_HEIGHT, z: p.z }, SLIM)) continue;
    out.push({ id: p.id, distance, damage: areaDamage(end.shot.attack.damage, area.radius, distance) });
  }
  return out;
}

/**
 * Where a hit came from, for the guard (it holds only facing it): back along the shot's path for the player a shot
 * reached (an area's included), and the burst itself for the others an area's burst caught.
 */
export function hitFrom(end: ShotEnd, playerId: string): { x: number; z: number } {
  if (playerId !== end.hit && end.shot.attack.projectile?.area) return { x: end.x, z: end.z };
  const h = Math.hypot(end.shot.dx, end.shot.dz) || 1;
  return { x: end.x - (end.shot.dx / h) * 3, z: end.z - (end.shot.dz / h) * 3 };
}

export class EnemyShots {
  readonly flying: EnemyShot[] = [];
  private nextId = 1;
  private nextVolley = 1;

  constructor(private readonly colliders: ColliderWorld | null) {}

  /** An enemy's thrown or cast attack goes off: its shots, aimed at whom it went for. */
  loose(e: EnemySim, a: EnemyAttackDef, space: string | null = null): EnemyShot[] {
    if (!a.projectile) return [];
    const volley = this.nextVolley++;
    const made = aimShots(e, a, aimOf(e)).map((l): EnemyShot => ({ id: this.nextId++, enemyId: e.id, type: e.spawn.type, attack: a, volley, ...l, left: a.range, space }));
    this.flying.push(...made);
    return made;
  }

  /** Shots loosed elsewhere (the server's, as a browser hears of them): one volley, flown here from where they left. */
  add(list: ReadonlyArray<ShotLine & { id: number; enemyId: string; type: string; attack: EnemyAttackDef }>, space: string | null = null): EnemyShot[] {
    const volley = this.nextVolley++;
    const made = list.filter((s) => s.attack.projectile).map((s): EnemyShot => ({ ...s, volley, left: s.attack.range, space }));
    this.flying.push(...made);
    return made;
  }

  /** Fly every shot `dt` seconds. Returns those that ended. `targets(space)`: the players a shot there may hit. */
  step(dt: number, targets: (space: string | null) => readonly ShotTarget[]): ShotEnd[] {
    const ends: ShotEnd[] = [];
    if (!(dt > 0) || !this.flying.length) return ends;
    for (const s of this.flying) {
      const end = this.fly(s, dt, targets(s.space));
      if (end) ends.push(end);
    }
    if (ends.length) {
      const gone = new Set(ends.map((e) => e.shot));
      for (let i = this.flying.length - 1; i >= 0; i--) if (gone.has(this.flying[i])) this.flying.splice(i, 1);
    }
    return ends;
  }

  /**
   * Where a shot will end if nobody moves (where an area's will burst): flown ahead on a copy, among `players`. The
   * browser marks it on the ground at the area's size while the shot is in the air.
   */
  predictEnd(s: EnemyShot, players: readonly ShotTarget[], dt = 0.05): ShotEnd {
    const copy: EnemyShot = { ...s };
    for (let i = 0; i < 400; i++) {
      const end = this.fly(copy, dt, players);
      if (end) return { ...end, shot: s };
    }
    return { shot: s, x: copy.x, y: copy.y, z: copy.z, reason: 'range', hit: null };
  }

  /** One shot's step: how far it gets, and whether it ends (and on what). */
  private fly(s: EnemyShot, dt: number, players: readonly ShotTarget[]): ShotEnd | null {
    const p = s.attack.projectile!;
    const len = Math.min(s.left, p.speed * dt);
    const at = (k: number) => ({ x: s.x + s.dx * len * k, y: s.y + s.dy * len * k, z: s.z + s.dz * len * k });
    let t = 1;
    let reason: ShotEndReason | null = null;
    let hit: string | null = null;
    // The ground (or a place's floor): where along the step it goes under.
    const under = (k: number) => {
      const q = at(k);
      return q.y < terrainHeight(q.x, q.z);
    };
    if (under(1)) {
      t = this.search(0, 1, (k) => !under(k));
      reason = 'ground';
    }
    // A wall or a rock before that.
    if (this.colliders && !this.colliders.clearLine(s, at(t), SLIM)) {
      t = this.search(0, t, (k) => this.colliders!.clearLine(s, at(k), SLIM));
      reason = 'wall';
    }
    // The first player it crosses before that.
    for (const target of players) {
      const k = shotCrossing(s, len, p.radius, target);
      if (k !== null && k <= t) {
        t = k;
        hit = target.id;
        reason = 'player';
      }
    }
    if (!reason && s.left - len <= 1e-6) reason = 'range';
    const q = at(t);
    s.x = q.x;
    s.y = q.y;
    s.z = q.z;
    s.left = Math.max(0, s.left - len * t);
    if (!reason) return null;
    return { shot: s, ...q, reason, hit };
  }

  /** The furthest point in [lo, hi] where `ok` still holds (ok(lo) assumed), found by halving. */
  private search(lo: number, hi: number, ok: (k: number) => boolean): number {
    let a = lo;
    let b = hi;
    for (let i = 0; i < SEARCH; i++) {
      const m = (a + b) / 2;
      if (ok(m)) a = m;
      else b = m;
    }
    return a;
  }
}
