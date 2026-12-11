/**
 * The Shield Throw (Neal's combat pass, 10 Dec 2026): the shield leaves the arm and spins to the enemy aimed at, bounces
 * to the nearest one more within reach, and comes back to the hand. Until it's back there's no shield to block with.
 * Each enemy struck is a hit like any other (Game.landHit), checked by the world server (worldRoom.ts spreadAllows).
 */
import * as THREE from 'three';
import { targetsOf, type AttackDefinition } from '@alloy/game-rules';
import type { Enemy } from '../entities/Enemy';
import { WORN_SHIELD } from '../entities/Gear';
import type { Effects } from '../fx/Effects';
import { chainTargets } from './spread';

export interface ThrowDeps {
  scene: THREE.Scene;
  effects: Effects;
  enemies: () => readonly Enemy[];
  /** The player's body: the worn shield is found on it, and the hand is where the shield comes back to. */
  body: () => THREE.Object3D;
  hand: () => THREE.Vector3;
  land: (e: Enemy, a: AttackDefinition) => void;
}

/** It turns this fast in flight (radians a second), and gives up if it hasn't come back in this long. */
export const SPIN = 20;
export const MAX_FLIGHT = 4;
/** Close enough to count as there (m). */
const ARRIVE = 0.5;

const UP = new THREE.Vector3(0, 1, 0);
const chest = (e: Enemy): THREE.Vector3 => e.position.clone().setY(e.position.y + 1.1 * e.def.scale);

interface Leg {
  /** Where it's going now (null: whoever it was going for is gone). */
  to: () => THREE.Vector3 | null;
  /** On getting there. */
  then: () => void;
}

/** A plain round shield, for a body with no worn one to copy (the simple figures). */
function plainShield(): THREE.Object3D {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.05, 18), new THREE.MeshStandardMaterial({ color: '#8a7a60', metalness: 0.5, roughness: 0.5 }));
  m.rotation.x = Math.PI / 2;
  const g = new THREE.Group();
  g.add(m);
  return g;
}

export class ShieldThrow {
  private mesh: THREE.Object3D | null = null;
  private worn: THREE.Object3D | null = null;
  private legs: Leg[] = [];
  private flown = 0;
  private speed = 22;

  constructor(private d: ThrowDeps) {}

  /** The shield is off the arm. */
  get away(): boolean {
    return this.mesh !== null;
  }

  /** Throw it at `target` (or straight ahead `range` metres, to come back, with nothing aimed at). */
  throw(a: AttackDefinition, target: Enemy | null, ahead: THREE.Vector3): void {
    if (this.mesh) return;
    const body = this.d.body();
    body.updateMatrixWorld(true);
    const worn = body.getObjectByName(WORN_SHIELD) ?? null;
    const mesh = worn ? worn.clone() : plainShield();
    const from = this.d.hand();
    if (worn) {
      worn.getWorldPosition(mesh.position);
      worn.getWorldQuaternion(mesh.quaternion);
      worn.getWorldScale(mesh.scale);
      worn.visible = false;
    } else mesh.position.copy(from);
    this.d.scene.add(mesh);
    this.mesh = mesh;
    this.worn = worn;
    this.flown = 0;
    this.speed = a.thrown?.speed ?? 22;
    this.d.effects.sound('swingHeavy', from, 0.9);
    const home: Leg = { to: () => this.d.hand(), then: () => this.catch() };
    if (!target) {
      this.legs = [{ to: () => ahead, then: () => {} }, home];
      return;
    }
    const s = a.spread;
    this.legs = [
      {
        to: () => (target.brain.alive ? chest(target) : null),
        then: () => {
          this.d.land(target, a);
          // The bounce: to the nearest one more within reach of the first, then home.
          // The first from the same list it searches, so the bounce knows it has struck it (chainTargets goes by identity).
          const list = this.d.enemies().map((e) => ({ pos2: e.pos2, alive: e.brain.alive, radius: e.def.radius, e }));
          const first = list.find((f) => f.e === target) ?? { pos2: target.pos2, alive: true, radius: target.def.radius, e: target };
          const next = s ? chainTargets(first, list, targetsOf(a), s.reach)[1]?.e : undefined;
          if (next) this.legs.unshift({ to: () => (next.brain.alive ? chest(next) : null), then: () => this.d.land(next, a) });
        },
      },
      home,
    ];
  }

  update(dt: number): void {
    const mesh = this.mesh;
    if (!mesh) return;
    this.flown += dt;
    if (this.flown > MAX_FLIGHT) return this.catch();
    mesh.rotateOnWorldAxis(UP, SPIN * dt);
    const leg = this.legs[0];
    if (!leg) return this.catch();
    const to = leg.to();
    if (!to) {
      // Whoever it was going for is gone: on to the next leg.
      this.legs.shift();
      return;
    }
    const step = this.speed * dt;
    const gap = to.clone().sub(mesh.position);
    const d = gap.length();
    if (d <= Math.max(ARRIVE, step)) {
      mesh.position.copy(to);
      this.legs.shift();
      leg.then();
      return;
    }
    mesh.position.addScaledVector(gap.divideScalar(d), step);
    if (!this.d.effects.far(mesh.position)) this.d.effects.sparks(mesh.position, '#c9d2da', 1, 1);
  }

  /** Back on the arm (or given up on): the worn one shows again. */
  private catch(): void {
    if (!this.mesh) return;
    this.d.effects.sound('block', this.mesh.position, 0.7);
    this.mesh.removeFromParent();
    this.mesh = null;
    if (this.worn) this.worn.visible = true;
    this.worn = null;
    this.legs = [];
  }
}
