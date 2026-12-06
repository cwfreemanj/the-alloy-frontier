/** What a weapon skill looks like in the air, for the player and for others they see (docs/weapon-skills.md). */
import { SKILLS, type AttackDefinition, type SkillAttackId } from '@alloy/game-rules';
import type * as THREE from 'three';
import { SKILL_MOVES } from '../entities/models/skillMoves';
import type { Effects } from './Effects';

const STEEL = '#ffe6c8';
const POINT = '#9fe8ff';
const FINISH = '#ffb03a';
const GUARD = '#ff9a4a';
const SPELL = '#c9a2ff';

/** Draw a skill as it lands. Returns how much to shake the camera of whoever made it. */
export function skillEffect(fx: Effects, a: AttackDefinition, at: THREE.Vector3, yaw: number): number {
  const finisher = !!SKILLS[a.id]?.finisher;
  switch (SKILL_MOVES[a.id as SkillAttackId]) {
    case 'thrust':
      fx.slash(at, yaw, { radius: a.range + 0.6, arcDeg: 24, tilt: 0, color: finisher ? FINISH : POINT });
      fx.ring(at, finisher ? FINISH : POINT, 1.6, 0.3);
      return finisher ? 0.15 : 0;
    case 'cut':
      fx.slash(at, yaw, { radius: a.range + 0.2, arcDeg: 100, tilt: 0.35, color: STEEL });
      fx.slash(at, yaw, { radius: a.range + 0.5, arcDeg: 40, tilt: -0.5, color: POINT });
      return 0;
    case 'sweep':
      fx.slash(at, yaw, { radius: a.range + 0.4, arcDeg: a.arcDeg, tilt: 0.08, color: STEEL, inner: 0.72 });
      return 0.15;
    case 'knock':
      fx.slash(at, yaw, { radius: a.range + 0.2, arcDeg: 120, tilt: -0.35, color: GUARD });
      fx.ring(at, GUARD, 1.8, 0.3);
      return 0.1;
    case 'overhead':
      fx.slash(at, yaw, { radius: a.range + 0.4, arcDeg: 110, tilt: 1.35, color: finisher ? FINISH : STEEL });
      fx.ring(at, finisher ? '#ff8a3d' : STEEL, a.range + 1, 0.5);
      return 0.3;
    case 'spin':
      fx.slash(at, yaw, { radius: a.range, arcDeg: 359, tilt: 0.06, color: STEEL, inner: 0.9 });
      fx.slash(at, yaw, { radius: a.range, arcDeg: 130, tilt: 0.06, color: POINT, inner: 0.7 });
      return 0.15;
    case 'slam':
      fx.ring(at, FINISH, a.range, 0.45);
      fx.ring(at, STEEL, a.range * 0.6, 0.6);
      fx.sparks(at, FINISH, 18, 5);
      return 0.35;
    case 'leap':
      fx.ring(at, STEEL, 1.4, 0.35);
      return 0;
    case 'burn':
      fx.ring(at, SPELL, 2.2, 0.5);
      return 0.25;
    default:
      return 0; // a shot: the arrow or bolt is the effect
  }
}
