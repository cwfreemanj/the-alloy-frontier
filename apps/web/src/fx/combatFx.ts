/**
 * What a blade does in the air, every frame (docs/combat-effects.md): the trail of a swing, the crackle of an imbued edge,
 * the Storm Arc's wind-up. One call per swinger in view (the player, other players near), after they've moved and
 * been posed.
 */
import * as THREE from 'three';
import { poolOf } from './vfxLooks';
import { SKILLS, type AttackDefinition } from '@alloy/game-rules';
import type { SwordVisual } from '../entities/Weapons';
import { trailStyle, type Effects } from './Effects';
import type { TrailStyle } from './Ribbons';
import { fireGather, skillCharge, skillLook, skillTrail } from './skillEffects';
import { EdgeCrackle, STORM_TRAIL, stormWindup, windupStart } from './stormArc';

/** The trails of plain swings. Colours: steel; the ironglass blue on an imbued weapon; Guardbreaker's orange. */
export const SWING = {
  steel: trailStyle('#ffe6c8', 0.14, 1.25),
  steelHeavy: trailStyle('#ffe6c8', 0.2, 1.45),
  imbued: trailStyle('#7ff0ff', 0.16, 1.8),
  imbuedHeavy: trailStyle('#7ff0ff', 0.22, 2),
  guard: trailStyle('#ff9a4a', 0.18, 1.9),
} as const;

/** The trail an attack leaves: none for a shot (the arrow or bolt is the effect). A skill's is its own (skillEffects). */
export function swingStyle(a: AttackDefinition, imbued: boolean): TrailStyle | null {
  if (a.projectile) return null;
  if (a.id === 'storm_arc') return STORM_TRAIL;
  if (SKILLS[a.id]) return skillTrail(a);
  if (a.guardBreak) return SWING.guard;
  if (imbued) return a.heavy ? SWING.imbuedHeavy : SWING.imbued;
  return a.heavy ? SWING.steelHeavy : SWING.steel;
}

/** Someone with a blade, as this frame finds them. */
export interface Swinger {
  /** Theirs alone: 'me', or a player's id. */
  key: string;
  sword: SwordVisual;
  attack: AttackDefinition | null;
  phase: string;
  /** How far through the phase, 0..1. */
  k: number;
  /** The weapon carries the Storm Arc. */
  imbued: boolean;
  /** Where they stand. */
  at: THREE.Vector3;
  /** Seconds the Storm Arc's wind-up lasts for them. */
  windup: number;
}

interface Owner {
  crackle: EdgeCrackle;
  lastTip: THREE.Vector3;
  hasLast: boolean;
  winding: boolean;
  /** In a long wind-up that gathers on the weapon (its sound plays once, as it starts). */
  charging: boolean;
  /** The last frame they were stepped (players who left are forgotten). */
  seen: number;
}

const smooth = (lo: number, hi: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

/** A blade's ends in the world: a quarter of the way out from the hilt, and the tip. */
export function bladeEnds(sword: SwordVisual, base: THREE.Vector3, tip: THREE.Vector3): void {
  sword.group.updateWorldMatrix(true, false);
  tip.copy(sword.tip.position).applyMatrix4(sword.group.matrixWorld);
  base.copy(sword.tip.position).multiplyScalar(0.25).applyMatrix4(sword.group.matrixWorld);
}

export class CombatFx {
  private readonly owners = new Map<string, Owner>();
  private readonly base = new THREE.Vector3();
  private readonly tip = new THREE.Vector3();
  private frame = 0;

  constructor(private readonly fx: Effects) {}

  /** Call once a frame, after stepping everyone: those not seen for a while (they left) are forgotten. */
  endFrame(): void {
    if (++this.frame % 300) return;
    for (const [key, o] of this.owners) if (this.frame - o.seen > 300) this.forget(key);
  }

  /** One frame of one swinger. */
  step(dt: number, s: Swinger): void {
    let o = this.owners.get(s.key);
    if (!o) this.owners.set(s.key, (o = { crackle: new EdgeCrackle(), lastTip: new THREE.Vector3(), hasLast: false, winding: false, charging: false, seen: 0 }));
    o.seen = this.frame;
    if (!s.sword.group.visible || this.fx.far(s.at)) {
      o.hasLast = false;
      o.winding = false;
      o.charging = false;
      return;
    }
    bladeEnds(s.sword, this.base, this.tip);
    const speed = o.hasLast && dt > 0 ? this.tip.distanceTo(o.lastTip) / dt : 0;
    o.lastTip.copy(this.tip);
    o.hasLast = true;
    const a = s.attack;
    const storm = a?.id === 'storm_arc';
    if (s.imbued) {
      // The edge crackles; winding up the Storm Arc, it blazes and crackles all the time.
      const winding = storm && s.phase === 'windup';
      if (winding && !o.winding) windupStart(this.fx, s.at, s.windup);
      o.winding = winding;
      if (winding) stormWindup(this.fx, this.base, this.tip, s.k, dt);
      o.crackle.update(this.fx, dt, this.base, this.tip, winding ? 14 : 1);
      if (s.sword.glow && storm && (s.phase === 'windup' || s.phase === 'active')) s.sword.glow.emissiveIntensity = s.phase === 'windup' ? 1.6 + s.k * 2.2 : 3.4;
    }
    if (!a) {
      o.charging = false;
      return;
    }
    // A skill's wind-up gathers on the weapon: a fire skill's flames, or motes of the skill's colour (every skill, since
    // Neal's combat pass of 10 Dec 2026: a special skill should look special from the start).
    const fire = a.element === 'fire';
    const charging = s.phase === 'windup' && (fire || !!SKILLS[a.id]);
    if (charging && !o.charging) {
      this.fx.sound(fire ? 'fireGather' : 'skillCharge', s.at, 0.8);
      // A cast skill draws its circle on the ground under the caster (Nova VFX: fire's sun, frost and storm's moon dial).
      // (Nova Orbit's Summoning Pool, 14 Dec 2026, in the element's colours: a 3D circle rising off the ground.)
      if (a.projectile) {
        const pool = this.fx.vfx.loop(poolOf(fire ? 'fire' : a.element), s.at.clone().setY(s.at.y + 1.03 * 0.7), { scale: 0.7 });
        this.fx.after(s.windup + 0.4, () => pool.stop());
      }
    }
    o.charging = charging;
    if (charging) {
      if (fire) fireGather(this.fx, this.tip, s.k, dt);
      else skillCharge(this.fx, this.base, this.tip, s.k, skillLook(a.id)!.colour, dt);
    }
    const style = swingStyle(a, s.imbued);
    if (!style) return;
    // From late in the wind-up to early in the recovery, as fast as the blade moves.
    const swinging = (s.phase === 'windup' && s.k > 0.55) || s.phase === 'active' || (s.phase === 'recovery' && s.k < 0.3);
    if (!swinging) return;
    const strength = Math.max(smooth(2, 7, speed), s.phase === 'active' ? 0.35 : 0);
    if (strength > 0.01) this.fx.trail(s.key, this.base, this.tip, style, strength);
  }

  /** Someone gone: their trail and crackle with them. */
  forget(key: string): void {
    this.owners.delete(key);
    this.fx.ribbons.dropTrail(key);
  }
}
