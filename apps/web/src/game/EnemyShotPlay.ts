/**
 * Enemies' thrown and cast attacks in the browser (docs/ranged-enemies.md). Offline it looses its own enemies' shots and
 * decides what they hit, with the world server's own flight (@alloy/world's EnemyShots). Online it flies the server's
 * shots for show: they stop at whoever they reach, but only the server's word (`playerHit`) hurts. Each is drawn as it
 * flies and goes off in its element where it ends.
 */
import * as THREE from 'three';
import type { EnemyAttackDef } from '@alloy/game-rules';
import type { EnemyShotInfo } from '@alloy/protocol';
import { EnemyShots, type ColliderWorld, type EnemyShot, type ShotTarget } from '@alloy/world';
import type { Enemy } from '../entities/Enemy';
import type { Effects } from '../fx/Effects';
import { enemyShotLook, type EnemyShotLook } from '../fx/enemyEffects';
import { shotImpact, shotTrail } from '../fx/shotEffects';
import { shotModel } from './Projectiles';

export interface EnemyShotHooks {
  /** An enemy by id (a shot names the one that loosed it). */
  enemy(id: string): Enemy | undefined;
  /** Whom a shot may reach: the player (id 'me') and, online, the others nearby. */
  targets(): ShotTarget[];
  /** Offline: a shot reached the player. */
  hit(e: Enemy, a: EnemyAttackDef): void;
}

interface View {
  mesh: THREE.Object3D;
  look: EnemyShotLook;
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
    colliders: ColliderWorld,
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
      if (v) {
        this.scene.remove(v.mesh);
        if (this.fx) shotImpact(this.fx, v.look, new THREE.Vector3(end.x, end.y, end.z), new THREE.Vector3(end.shot.dx, end.shot.dy, end.shot.dz));
      }
      // Offline, this browser decides: a shot that reached the player hits them (their dodge and guard still count).
      if (!online && end.hit === 'me') {
        const e = this.hooks.enemy(end.shot.enemyId);
        if (e) this.hooks.hit(e, end.shot.attack);
      }
    }
    for (const [s, v] of this.views) {
      v.mesh.position.set(s.x, s.y, s.z);
      dir.set(s.dx, s.dy, s.dz);
      v.mesh.lookAt(v.mesh.position.clone().add(dir));
      // Thrown things tumble as they go.
      if (v.look.model !== 'bolt') v.mesh.rotateX(dt * 9);
      if (this.fx) shotTrail(this.fx, v.look, v.mesh.position, dir, s.attack.projectile!.speed, dt);
    }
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
    this.views.set(s, { mesh, look });
  }
}
