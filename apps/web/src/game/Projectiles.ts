/**
 * Arrows and bolts in flight (playtest 3 Dec: bows shoot arrows, staves cast bolts).
 *
 * A shot picks its target when it's let go (see Game.loose): it flies to that target and lands when it arrives, or
 * flies straight on and fades when there was none. Landing is the game's ordinary hit (the server decides it for
 * signed-in players, and checks the range and the weapon in hand).
 *
 * Each shot has a look from the attack that made it (fx/shotEffects.ts): what trails behind it and what it does where it
 * lands. That's only for show.
 *
 * 14 Dec 2026 (the creative director): each shot carries a Portable VFX head and trail (fx/vfxLooks.ts): the arrow a
 * bright streak, each staff its own bolt, each skill its own, with its own sound. Arrows fly under gravity: one loosed at
 * a target lofts and drops onto it (on a curve worked out so it still lands when the rules say), spinning on its shaft;
 * one loosed into the open falls as it goes and sticks where it lands for a few seconds.
 */
import * as THREE from 'three';
import { terrainHeight } from '@alloy/world';
import type { Effects } from '../fx/Effects';
import { shotImpact, shotLook, shotRelease, shotTrail, type ShotLook } from '../fx/shotEffects';
import { playerShotVfx } from '../fx/vfxLooks';
import type { VfxHandle } from '../fx/Vfx';

/** Arrows fall at this (m/s², a little under the real thing so a shot reads as a lob, not a drop). */
export const ARROW_GRAVITY = 7;
/** A homing arrow's loft: the peak of its curve, as a share of how far it has to go (capped). */
const LOFT = 0.07;
const LOFT_MAX = 1.6;
/** How long an arrow that missed stays stuck where it landed. */
const STUCK_SECONDS = 4;

interface Flying {
  mesh: THREE.Object3D;
  /** The target's aim point now (it moves), or null for a shot into the open. */
  target: (() => THREE.Vector3 | null) | null;
  dir: THREE.Vector3;
  speed: number;
  left: number;
  onArrive: (() => void) | null;
  kind: 'arrow' | 'bolt';
  look: ShotLook;
  /** Its VFX head and trail. */
  head: VfxHandle | null;
  /** Where it would be without its arc (a homing shot flies this straight, then rises and drops about it). */
  line: THREE.Vector3;
  /** How far it had to go when let go (a homing arrow's arc), and how far it has come. */
  span: number;
  gone: number;
  spin: number;
  /** The way it faces (along its arc). */
  face: THREE.Vector3;
}

// Built once and cloned (clones share geometry and materials), so shooting leaves nothing behind on the GPU.
let arrowModel: THREE.Group | null = null;
const boltModels = new Map<string, THREE.Group>();
const _was = new THREE.Vector3();
const _moved = new THREE.Vector3();
/** An arrow, or a bolt of light in a colour: a clone of one built once (enemies' spells use the bolt too). */
export function shotModel(kind: 'arrow' | 'bolt', colour: string): THREE.Group {
  return model(kind, colour);
}
function model(kind: 'arrow' | 'bolt', colour: string): THREE.Group {
  if (kind === 'arrow') return (arrowModel ??= arrow()).clone();
  let b = boltModels.get(colour);
  if (!b) boltModels.set(colour, (b = bolt(colour)));
  return b.clone();
}

function arrow(): THREE.Group {
  const g = new THREE.Group();
  // A little thicker than real and lit from within, so it's seen in flight (14 Dec 2026).
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.72, 6), new THREE.MeshStandardMaterial({ color: '#a8824f', emissive: '#5a3a18', emissiveIntensity: 0.5, roughness: 0.7 }));
  shaft.rotation.x = Math.PI / 2;
  g.add(shaft);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.09, 6), new THREE.MeshStandardMaterial({ color: '#e6eef4', emissive: '#fff0c4', emissiveIntensity: 1.2, metalness: 0.6, roughness: 0.3 }));
  head.rotation.x = Math.PI / 2;
  head.position.z = 0.4;
  g.add(head);
  for (const a of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.14), new THREE.MeshStandardMaterial({ color: '#fff4dc', emissive: '#ffcf7a', emissiveIntensity: 0.6, side: THREE.DoubleSide }));
    f.position.set(Math.cos(a) * 0.018, Math.sin(a) * 0.018, -0.3);
    f.rotation.set(0, Math.PI / 2, a);
    g.add(f);
  }
  return g;
}

function bolt(colour: string): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' })));
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }));
  g.add(halo);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.7, 10, 1, true), new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
  tail.rotation.x = -Math.PI / 2;
  tail.position.z = -0.4;
  g.add(tail);
  return g;
}

export class Projectiles {
  private flying: Flying[] = [];
  /** The weapon in this player's hands (Game sets it): their shots' look when a launch doesn't name one. */
  localWeapon: () => string | undefined = () => undefined;
  /** Arrows stuck where they landed, and the seconds they have left. */
  private stuck: Array<{ mesh: THREE.Object3D; left: number }> = [];
  constructor(
    private scene: THREE.Scene,
    private fx: Effects | null = null,
  ) {}

  /**
   * Let one go from `from`. With a target it homes on it and calls `onArrive` when it gets there; without one it
   * flies `range` along `dir` and fades. `attack`: the attack that loosed it, for its look.
   */
  launch(kind: 'arrow' | 'bolt', from: THREE.Vector3, dir: THREE.Vector3, speed: number, range: number, target: (() => THREE.Vector3 | null) | null, onArrive: (() => void) | null, colour = '#7fdcff', attack?: string, o: { weapon?: string; imbued?: boolean } = {}): void {
    const look = shotLook(attack, kind, colour);
    const mesh = model(kind, look.trail === 'fire' || look.trail === 'spark' ? look.colour : colour);
    // A big shot (Slow Match's fireball) is drawn bigger.
    if (look.scale > 1.2 && kind === 'bolt') mesh.scale.setScalar(look.scale);
    mesh.position.copy(from);
    const d = dir.clone().normalize();
    // An arrow into the open is loosed a little upward, as an archer would, and falls from there.
    if (kind === 'arrow' && !target) d.y += 0.05;
    const aim = target?.();
    const f: Flying = { mesh, target, dir: d.normalize(), speed, left: range, onArrive, kind, look, head: null, line: from.clone(), span: aim ? aim.distanceTo(from) : 0, gone: 0, spin: Math.random() * Math.PI * 2, face: d.clone() };
    mesh.lookAt(from.clone().add(f.dir));
    this.scene.add(mesh);
    this.flying.push(f);
    const vl = playerShotVfx(kind, attack, 'weapon' in o ? o.weapon : this.localWeapon(), o.imbued ?? colour === '#7ff0ff');
    if (this.fx) {
      // Its head and trail; the bolt's own glow is kept small inside it.
      f.head = this.fx.vfx.attach(vl.id, mesh, { colour: vl.colour, bright: vl.bright, scale: vl.scale / (mesh.scale.x || 1) });
      if (kind === 'bolt' && this.fx.vfx.has(vl.id)) mesh.children.forEach((c, i) => i > 0 && c !== f.head!.obj && (c.visible = false));
      shotRelease(this.fx, look, from, f.dir, vl.sound);
    }
  }

  /** How many arrows are stuck in the ground (for tests). */
  get stuckCount(): number {
    return this.stuck.length;
  }

  update(dt: number): void {
    for (let i = this.stuck.length - 1; i >= 0; i--) {
      const s = this.stuck[i];
      s.left -= dt;
      if (s.left <= 0) {
        this.scene.remove(s.mesh);
        this.stuck.splice(i, 1);
      }
    }
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i];
      const step = f.speed * dt;
      const aim = f.target?.() ?? null;
      let done = false;
      let arrived = false;
      let stuck = false;
      const was = _was.copy(f.mesh.position);
      if (aim) {
        // Homing: straight along its line to the target (so it lands when the rules expect), with an arrow's arc over it.
        const to = aim.clone().sub(f.line);
        const d = to.length();
        if (d <= step) {
          f.mesh.position.copy(aim);
          done = true;
          arrived = true;
          f.onArrive?.();
        } else {
          f.dir.copy(to.divideScalar(d));
          f.line.addScaledVector(f.dir, step);
          f.gone += step;
          f.left -= step;
          f.mesh.position.copy(f.line);
          if (f.kind === 'arrow' && f.span > 0) {
            // Up and down over the whole way: 4·h·s·(1 − s), s how far along it is now.
            const sNow = Math.min(1, f.gone / f.span);
            f.mesh.position.y += 4 * Math.min(LOFT_MAX, f.span * LOFT) * sNow * (1 - sNow);
          }
        }
      } else {
        if (f.target) {
          // The target went (died, left): the shot flies on and fades.
          f.target = null;
          f.onArrive = null;
        }
        // Into the open: an arrow falls as it flies; a bolt goes straight.
        if (f.kind === 'arrow') {
          // Its velocity, pulled down by gravity this step (the bug of 14 Dec: the fall was scaled by the speed twice, so an
          // arrow into the open went straight up or down).
          const vy = f.dir.y * f.speed - ARROW_GRAVITY * dt;
          f.dir.set(f.dir.x * f.speed, vy, f.dir.z * f.speed).normalize();
        }
        f.mesh.position.addScaledVector(f.dir, step);
        f.line.copy(f.mesh.position);
        f.left -= step;
        if (f.left <= 0) done = true;
        // A shot into the open ends where it meets the ground, and goes off there, not out of sight under it; an arrow
        // sticks in it. (Only for show: a shot hits only the target it was loosed at.)
        const ground = terrainHeight(f.mesh.position.x, f.mesh.position.z);
        if (f.mesh.position.y < ground + 0.02) {
          f.mesh.position.y = ground + (f.kind === 'arrow' ? 0.18 : 0.05);
          done = true;
          arrived = true;
          stuck = f.kind === 'arrow';
        }
      }
      if (!done) {
        // Faces the way it's going now (along its arc), an arrow turning on its shaft.
        // (Not on a step too short to tell: rounding would point it anywhere.)
        const moved = _moved.copy(f.mesh.position).sub(was);
        if (moved.lengthSq() > 1e-6) f.face.copy(moved).normalize();
        f.mesh.lookAt(f.mesh.position.clone().add(f.face));
        if (f.kind === 'arrow') f.mesh.rotateZ((f.spin += dt * 14));
      }
      if (this.fx) {
        if (!done) shotTrail(this.fx, f.look, f.mesh.position, f.dir, f.speed, dt);
        // Where it struck; a bolt that ran out of reach still goes off (an arrow just drops away).
        else if (arrived || f.kind === 'bolt') shotImpact(this.fx, f.look, f.mesh.position, f.dir);
      }
      if (done) {
        f.head?.stop();
        this.flying.splice(i, 1);
        if (stuck) {
          // Stays in the ground, a little way in, tilted as it came down.
          this.stuck.push({ mesh: f.mesh, left: STUCK_SECONDS });
          if (this.stuck.length > 24) this.scene.remove(this.stuck.shift()!.mesh);
        } else this.scene.remove(f.mesh);
      }
    }
  }
}
