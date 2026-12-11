/**
 * Loosing a skill that hits several (combat.ts `spread`, Neal's combat pass of 10 Dec 2026):
 * - a volley (Double Shot) looses its arrows at the aimed enemy and the ones nearest it, a moment apart;
 * - Rain of Arrows comes down around the aimed enemy after a moment, on everyone there;
 * - a Fireball bursts where it lands, on everyone close by;
 * - Thunder Arrow and Chain Lightning jump from the enemy struck to the next, and on.
 * Each enemy struck is a hit like any other (Game.landHit): shown, sent, and checked by the world server.
 */
import * as THREE from 'three';
import { dist2, spreadExtent, targetsOf, type AttackDefinition, type Vec2 } from '@alloy/game-rules';
import type { Enemy } from '../entities/Enemy';
import { boltStyle, type Effects } from '../fx/Effects';
import { SKILL_COLOURS } from '../fx/skillEffects';
import { rainOfArrows } from '../fx/shotEffects';
import { burstTargets, chainTargets, volleyTargets } from './spread';
import type { Projectiles } from './Projectiles';

export interface SpreadDeps {
  enemies: () => readonly Enemy[];
  /** May this enemy be shot at from where the player stands (alive, in reach, nothing solid in the way)? */
  inRange: (e: Enemy) => boolean;
  playerPos: () => Vec2;
  projectiles: Projectiles;
  effects: Effects;
  /** One enemy struck: the game's own hit (damage, looks, the server). */
  land: (e: Enemy, a: AttackDefinition) => void;
  /** One more arrow and one more jump, from the bow's Triple Shot. */
  extraTarget: () => number;
}

/** Seconds between a volley's arrows, and between a chain's jumps. */
export const VOLLEY_GAP = 0.06;
export const CHAIN_GAP = 0.08;

const chest = (e: Enemy): THREE.Vector3 => e.position.clone().setY(e.position.y + 1.1 * e.def.scale);
const foe = (e: Enemy) => ({ pos2: e.pos2, alive: e.brain.alive, radius: e.def.radius, e });

export function looseSpread(d: SpreadDeps, a: AttackDefinition, target: Enemy, from: THREE.Vector3, colour: string): void {
  const s = a.spread!;
  const p = a.projectile!;
  const extra = d.extraTarget();
  const n = targetsOf(a, extra);
  const reach = a.range + spreadExtent(a, extra);
  // Still within the rules' reach when it lands, as the server checks it.
  const inReach = (e: Enemy) => e.brain.alive && dist2(e.pos2, d.playerPos()) <= reach + e.def.radius + 1;
  const all = () => d.enemies().map(foe);
  const homing = (t: Enemy) => () => (t.brain.alive ? chest(t) : null);
  const fly = (t: Enemy, onArrive: () => void) => d.projectiles.launch(p.kind, from, chest(t).sub(from), p.speed, a.range + 4, homing(t), onArrive, colour, a.id);

  if (s.kind === 'volley') {
    const others = d.enemies().filter((e) => e !== target && d.inRange(e));
    volleyTargets(foe(target), others.map(foe), n).forEach((t, i) => d.effects.after(i * VOLLEY_GAP, () => fly(t.e, () => inReach(t.e) && d.land(t.e, a))));
    return;
  }

  if (s.kind === 'burst' && a.falls) {
    // Rain of Arrows: up into the air, then down around where the enemy stood.
    const at = { ...target.pos2 };
    rainOfArrows(d.effects, new THREE.Vector3(at.x, target.position.y, at.z), s.reach, a.falls);
    d.effects.after(a.falls, () => {
      for (const t of burstTargets(at, all(), n, s.reach)) if (inReach(t.e)) d.land(t.e, a);
    });
    return;
  }

  if (s.kind === 'burst') {
    // Fireball: everyone close to where it lands.
    fly(target, () => {
      if (!target.brain.alive) return;
      for (const t of burstTargets(target.pos2, all(), n, s.reach)) if (inReach(t.e)) d.land(t.e, a);
    });
    return;
  }

  // A chain: the shot strikes one, then it jumps.
  fly(target, () => {
    if (!target.brain.alive) return;
    // The first from the same list it searches, so the chain knows it has struck it (chainTargets goes by identity).
    const list = all();
    const hits = chainTargets(list.find((f) => f.e === target) ?? foe(target), list, n, s.reach);
    d.land(target, a);
    const style = boltStyle(SKILL_COLOURS.thunder, 0.07, 0.025, 0.2, 2.6);
    hits.slice(1).forEach((t, i) =>
      d.effects.after((i + 1) * CHAIN_GAP, () => {
        if (!inReach(t.e)) return;
        d.effects.bolt(chest(hits[i].e), chest(t.e), style, { points: 10, jag: 0.2, forks: 1 });
        d.effects.sparks(chest(t.e), SKILL_COLOURS.thunder, 10, 4);
        d.land(t.e, a);
      }),
    );
  });
}
