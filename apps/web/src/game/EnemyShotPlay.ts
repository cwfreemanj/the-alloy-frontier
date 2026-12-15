/**
 * Enemies' thrown and cast attacks in the browser (docs/ranged-enemies.md). Offline it looses its own enemies' shots and
 * decides what they hit, with the world server's own flight (@alloy/world's EnemyShots). Online it flies the server's
 * shots for show: they stop at whoever they reach, but only the server's word (`playerHit`) hurts. Each is drawn as it
 * flies and goes off in its element where it ends. An area's is marked on the ground where it will burst, at the size it
 * hits (the server's radius), and erupts over exactly that circle.
 */
import * as THREE from 'three';
import type { EnemyAttackDef } from '@alloy/game-rules';
import type { EnemyShotInfo } from '@alloy/protocol';
import { EnemyShots, burstHits, hitFrom, terrainHeight, type ColliderWorld, type EnemyShot, type ShotEnd, type ShotTarget } from '@alloy/world';
import type { Enemy } from '../entities/Enemy';
import { Telegraph, type Effects } from '../fx/Effects';
import { enemyBurstFx, enemyShotLook, enemySpellVfx, type EnemyShotLook } from '../fx/enemyEffects';
import type { VfxHandle } from '../fx/Vfx';
import { shotImpact, shotTrail } from '../fx/shotEffects';
import { shotModel } from './Projectiles';

export interface EnemyShotHooks {
  /** An enemy by id (a shot names the one that loosed it). */
  enemy(id: string): Enemy | undefined;
  /** Whom a shot may reach: the player (id 'me') and, online, the others nearby. */
  targets(): ShotTarget[];
  /** Offline: a shot (or an area's burst) reached the player: its damage there, and where it came from for the guard. */
  hit(e: Enemy, a: EnemyAttackDef, damage: number, from: { x: number; z: number }): void;
}

interface View {
  mesh: THREE.Object3D;
  look: EnemyShotLook;
  /** A spell's Portable VFX head and trail. */
  head?: VfxHandle;
  /** An area's: the circle where it will burst, its radius, and how far it had to go when first marked. */
  mark?: { t: Telegraph; radius: number; from: number; x: number; z: number };
}

// Stones and blocks of ice, built once and cloned (clones share geometry and materials).
let stone: THREE.Mesh | null = null;
let ice: THREE.Mesh | null = null;
function thrown(kind: 'stone' | 'ice'): THREE.Object3D {
  if (kind === 'stone') return (stone ??= new THREE.Mesh(new THREE.DodecahedronGeometry(0.5), new THREE.MeshStandardMaterial({ color: '#6e6258', roughness: 0.95 }))).clone();
  return (ice ??= new THREE.Mesh(new THREE.IcosahedronGeometry(0.5), new THREE.MeshStandardMaterial({ color: '#cfefff', emissive: '#4a8aa8', emissiveIntensity: 0.35, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.85 }))).clone();
}

const dir = new THREE.Vector3();

export class EnemyShotPlay {
  private readonly shots: EnemyShots;
  private readonly views = new Map<EnemyShot, View>();
  /** Shots let go so far, offline and heard of (for tests). */
  loosed = 0;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly fx: Effects | null,
    private readonly colliders: ColliderWorld,
    private readonly hooks: EnemyShotHooks,
  ) {
    this.shots = new EnemyShots(colliders);
  }

  /** Shots in the air. */
  get flying(): number {
    return this.shots.flying.length;
  }

  /** Offline: an enemy's thrown or cast attack goes off. */
  loose(e: Enemy, a: EnemyAttackDef): void {
    for (const s of this.shots.loose(e.sim, a)) this.show(s);
  }

  /** Online: shots the server loosed (those of enemies this browser doesn't know are left out). */
  heard(list: readonly EnemyShotInfo[]): void {
    const known = [];
    for (const i of list) {
      const e = this.hooks.enemy(i.e);
      const a = e?.brain.attackById(i.a);
      if (!e || !a?.projectile) continue;
      known.push({ id: i.id, enemyId: i.e, type: e.spawn.type, attack: a, x: i.x, y: i.y, z: i.z, dx: i.dx, dy: i.dy, dz: i.dz });
    }
    for (const s of this.shots.add(known)) this.show(s);
  }

  /** Fly them all `dt` seconds (0 while the game is paused), drawing each, and going off where they end. */
  update(dt: number, online: boolean): void {
    if (!(dt > 0) || !this.shots.flying.length) return;
    const targets = this.hooks.targets();
    for (const end of this.shots.step(dt, () => targets)) {
      const v = this.views.get(end.shot);
      this.views.delete(end.shot);
      if (v) this.landed(v, end);
      // Offline, this browser decides, as the server does online: the player it reached, or everyone an area's burst
      // reaches, by their distance (their roll and guard still count).
      if (online) continue;
      const e = this.hooks.enemy(end.shot.enemyId);
      if (!e) continue;
      const a = end.shot.attack;
      const hits = a.projectile?.area ? burstHits(end, targets, this.colliders) : end.hit ? [{ id: end.hit, damage: a.damage }] : [];
      for (const h of hits) if (h.id === 'me' && h.damage > 0) this.hooks.hit(e, a, h.damage, hitFrom(end, 'me'));
    }
    for (const [s, v] of this.views) {
      v.mesh.position.set(s.x, s.y, s.z);
      dir.set(s.dx, s.dy, s.dz);
      v.mesh.lookAt(v.mesh.position.clone().add(dir));
      // Thrown things tumble as they go.
      if (v.look.model !== 'bolt') v.mesh.rotateX(dt * 9);
      if (this.fx) shotTrail(this.fx, v.look, v.mesh.position, dir, s.attack.projectile!.speed, dt);
      if (v.mark) this.mark(s, v, targets);
    }
  }

  /** The circles on the ground where area shots will burst, each at its radius (for tests). */
  areaMarks(): Array<{ x: number; z: number; radius: number }> {
    return [...this.views.values()].flatMap((v) => (v.mark && v.mark.t.group.visible ? [{ x: v.mark.x, z: v.mark.z, radius: v.mark.radius }] : []));
  }

  /** Where an area's shot will burst, if nobody moves: its circle on the ground, filling as it comes. */
  private mark(s: EnemyShot, v: View, targets: readonly ShotTarget[]): void {
    const m = v.mark!;
    const end = this.shots.predictEnd(s, targets);
    const left = Math.hypot(end.x - s.x, end.y - s.y, end.z - s.z);
    if (!(m.from > 0)) m.from = Math.max(left, 0.01);
    m.x = end.x;
    m.z = end.z;
    m.t.group.position.set(end.x, terrainHeight(end.x, end.z) + 0.06, end.z);
    m.t.show(1 - Math.min(1, left / m.from), false);
  }

  /** A shot ends: its burst over its area (exactly its radius), or what it does where it lands. */
  private landed(v: View, end: ShotEnd): void {
    v.head?.stop();
    this.scene.remove(v.mesh);
    if (v.mark) {
      this.scene.remove(v.mark.t.group);
      v.mark.t.dispose();
    }
    if (!this.fx) return;
    const at = new THREE.Vector3(end.x, end.y, end.z);
    const area = end.shot.attack.projectile?.area;
    const e = this.hooks.enemy(end.shot.enemyId);
    if (area) enemyBurstFx(this.fx, end.shot.type, at, area.radius, end.shot.attack.heavy, e?.def.kind === 'elite');
    else shotImpact(this.fx, v.look, at, new THREE.Vector3(end.shot.dx, end.shot.dy, end.shot.dz));
  }

  /** A shot's look, drawn where it is. */
  private show(s: EnemyShot): void {
    this.loosed++;
    const look = enemyShotLook(s.type, s.attack);
    const r = s.attack.projectile!.radius;
    const mesh = look.model === 'bolt' ? shotModel('bolt', look.colour) : thrown(look.model);
    // The bolt's glow is 0.2 m across its middle, a stone or block 0.5 m: each drawn its own size.
    mesh.scale.setScalar(look.model === 'bolt' ? Math.max(0.6, r / 0.2) : r * 2);
    mesh.position.set(s.x, s.y, s.z);
    mesh.lookAt(mesh.position.clone().add(dir.set(s.dx, s.dy, s.dz)));
    this.scene.add(mesh);
    const area = s.attack.projectile!.area;
    const view: View = { mesh, look };
    if (look.model === 'bolt' && this.fx) {
      // A spell flies as its element's Portable VFX shot, the bolt's own glow kept as its core.
      const vl = enemySpellVfx(s.type);
      view.head = this.fx.vfx.attach(vl.id, mesh, { colour: vl.colour, scale: (vl.scale * Math.max(1, r / 0.3)) / mesh.scale.x });
      if (this.fx.vfx.has(vl.id)) mesh.children.forEach((c, i) => i > 0 && c !== view.head!.obj && (c.visible = false));
    }
    if (area) {
      // Where it will burst, at the size it hits: the same radius the server measures.
      const t = new Telegraph('circle', area.radius, 360, s.attack.heavy);
      this.scene.add(t.group);
      view.mark = { t, radius: area.radius, from: 0, x: s.x, z: s.z };
    }
    this.views.set(s, view);
    if (view.mark) this.mark(s, view, this.hooks.targets());
  }
}
