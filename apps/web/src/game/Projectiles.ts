/**
 * Arrows and bolts in flight (playtest 3 Dec: bows shoot arrows, staves cast bolts).
 *
 * A shot picks its target when it's let go (see Game.loose): it flies to that target and lands when it arrives, or
 * flies straight on and fades when there was none. Landing is the game's ordinary hit (the server decides it for
 * signed-in players, and checks the range and the weapon in hand).
 *
 * Each shot has a look from the attack that made it (fx/shotEffects.ts): what trails behind it and what it does where it
 * lands. That's only for show.
 */
import * as THREE from 'three';
import { terrainHeight } from '@alloy/world';
import type { Effects } from '../fx/Effects';
import { shotImpact, shotLook, shotRelease, shotTrail, type ShotLook } from '../fx/shotEffects';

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
}

// Built once and cloned (clones share geometry and materials), so shooting leaves nothing behind on the GPU.
let arrowModel: THREE.Group | null = null;
const boltModels = new Map<string, THREE.Group>();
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
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.7, 5), new THREE.MeshStandardMaterial({ color: '#8a6a44', roughness: 0.8 }));
  shaft.rotation.x = Math.PI / 2;
  g.add(shaft);
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.07, 6), new THREE.MeshStandardMaterial({ color: '#c9ccd0', metalness: 0.7, roughness: 0.3 }));
  head.rotation.x = Math.PI / 2;
  head.position.z = 0.38;
  g.add(head);
  for (const a of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 0.12), new THREE.MeshStandardMaterial({ color: '#e8e2d4', side: THREE.DoubleSide }));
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
  constructor(
    private scene: THREE.Scene,
    private fx: Effects | null = null,
  ) {}

  /**
   * Let one go from `from`. With a target it homes on it and calls `onArrive` when it gets there; without one it
   * flies `range` along `dir` and fades. `attack`: the attack that loosed it, for its look.
   */
  launch(kind: 'arrow' | 'bolt', from: THREE.Vector3, dir: THREE.Vector3, speed: number, range: number, target: (() => THREE.Vector3 | null) | null, onArrive: (() => void) | null, colour = '#7fdcff', attack?: string): void {
    const look = shotLook(attack, kind, colour);
    const mesh = model(kind, look.trail === 'fire' || look.trail === 'spark' ? look.colour : colour);
    // A big shot (Slow Match's fireball) is drawn bigger.
    if (look.scale > 1.2 && kind === 'bolt') mesh.scale.setScalar(look.scale);
    mesh.position.copy(from);
    const f: Flying = { mesh, target, dir: dir.clone().normalize(), speed, left: range, onArrive, kind, look };
    mesh.lookAt(from.clone().add(f.dir));
    this.scene.add(mesh);
    this.flying.push(f);
    if (this.fx) shotRelease(this.fx, look, from, f.dir);
  }

  update(dt: number): void {
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const f = this.flying[i];
      const step = f.speed * dt;
      const aim = f.target?.() ?? null;
      let done = false;
      let arrived = false;
      if (aim) {
        const to = aim.clone().sub(f.mesh.position);
        const d = to.length();
        if (d <= step) {
          f.mesh.position.copy(aim);
          done = true;
          arrived = true;
          f.onArrive?.();
        } else {
          f.dir.copy(to.divideScalar(d));
        }
      } else if (f.target) {
        // The target went (died, left): the shot flies on and fades.
        f.target = null;
        f.onArrive = null;
      }
      if (!done) {
        f.mesh.position.addScaledVector(f.dir, step);
        f.left -= step;
        // An arrow with nothing to hit arcs down a little as it goes.
        if (!aim && f.kind === 'arrow') f.dir.y -= dt * 0.35;
        f.mesh.lookAt(f.mesh.position.clone().add(f.dir));
        if (f.left <= 0) done = true;
        // A shot into the open ends where it meets the ground, and goes off there, not out of sight under it. (Only
        // for show: a shot hits only the target it was loosed at.)
        const ground = terrainHeight(f.mesh.position.x, f.mesh.position.z);
        if (!aim && f.mesh.position.y < ground) {
          f.mesh.position.y = ground + 0.05;
          done = true;
          arrived = true;
        }
      }
      if (this.fx) {
        if (!done) shotTrail(this.fx, f.look, f.mesh.position, f.dir, f.speed, dt);
        // Where it struck; a bolt that ran out of reach still goes off (an arrow just drops away).
        else if (arrived || f.kind === 'bolt') shotImpact(this.fx, f.look, f.mesh.position, f.dir);
      }
      if (done) {
        this.scene.remove(f.mesh);
        this.flying.splice(i, 1);
      }
    }
  }
}
