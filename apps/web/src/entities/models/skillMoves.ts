/**
 * How each weapon skill is moved (docs/weapon-skills.md). The skills have no animations of their own yet, so each is one
 * of a few moves, and a move is an existing clip, a pose for the simple figures, a flash in the air and an icon. Giving a
 * skill its own animation means giving it its own move.
 */
import type { SkillAttackId } from '@alloy/game-rules';
import type { AttackAnim } from './animSets';

export type SkillMove = 'thrust' | 'cut' | 'sweep' | 'knock' | 'overhead' | 'spin' | 'slam' | 'shoot' | 'leap' | 'cast' | 'burn';

export const SKILL_MOVES: Record<SkillAttackId, SkillMove> = {
  lunging_thrust: 'thrust',
  final_slash: 'overhead',
  moulinet: 'spin',
  beat: 'knock',
  slip_under: 'thrust',
  riposte: 'cut',
  murder_stroke: 'overhead',
  clear_the_ground: 'spin',
  felling_cut: 'overhead',
  beard_hook: 'knock',
  hew: 'sweep',
  kindling: 'overhead',
  stave_in: 'knock',
  knell: 'slam',
  pestle: 'overhead',
  cutpurse: 'cut',
  in_the_gap: 'thrust',
  misericorde: 'thrust',
  // The staff's spells and the bow's arrows (Neal's combat pass, 10 Dec 2026): a ring of frost and spikes from the ground
  // come from striking the ground; a blast of wind is a sweep.
  fireball: 'burn',
  frost: 'slam',
  chain_lightning: 'cast',
  rain_of_arrows: 'shoot',
  fire_arrow: 'shoot',
  thunder_arrow: 'shoot',
  // The other half of each choice (docs/weapon-skills.md, section 2): borrowed moves too, until they have their own.
  thwart: 'knock',
  half_sword: 'thrust',
  wide_berth: 'sweep',
  home_thrust: 'thrust',
  forlorn_hope: 'thrust',
  forestall: 'overhead',
  kerf: 'overhead',
  springboard: 'slam',
  bowl_over: 'thrust',
  mortar: 'overhead',
  quillon: 'cut',
  rondel: 'spin',
  earth_spike: 'slam',
  gust: 'sweep',
  ice_arrow: 'shoot',
  double_shot: 'shoot',
};

/** The clip of each move, and how much of it plays in each phase (see animSets.ts). */
const MOVE_CLIPS: Record<SkillMove, AttackAnim> = {
  thrust: { clip: 'p_light3', shape: { lead: 0.55, after: 0.12, tail: 0.5 } }, // leaping lunge
  cut: { clip: 'p_light1', shape: { lead: 0.35, after: 0.12, tail: 0.45 } }, // forehand
  sweep: { clip: 'p_heavy', shape: { lead: 0.5, after: 0.12, tail: 0.5 } }, // two-handed great-sword slash
  knock: { clip: 'p_light2', shape: { lead: 0.4, after: 0.12, tail: 0.45 } }, // backhand
  overhead: { clip: 'p_heavy', shape: { lead: 0.65, after: 0.12, tail: 0.55 } },
  spin: { clip: 'p_storm_arc', shape: { lead: 0.6, before: 0.1, after: 0.2, tail: 0.5 } }, // 360° spin
  slam: { clip: 'p_light3', shape: { lead: 0.7, after: 0.12, tail: 0.55 } }, // leaping overhead
  shoot: { clip: 'p_block', shape: { lead: 0.75, after: 0.1, tail: 0.45 } }, // arms raised forward
  leap: { clip: 'p_block', shape: { lead: 0.5, after: 0.1, tail: 0.4 } },
  cast: { clip: 'p_light1', shape: { lead: 0.5, after: 0.12, tail: 0.4 } },
  burn: { clip: 'p_light3', shape: { lead: 0.75, after: 0.12, tail: 0.5 } },
};

/** The player's clip for each skill. */
export const SKILL_CLIPS = Object.fromEntries((Object.keys(SKILL_MOVES) as SkillAttackId[]).map((id) => [id, MOVE_CLIPS[SKILL_MOVES[id]]])) as Record<SkillAttackId, AttackAnim>;

/** Which attack's pose a move borrows on the simple figures (Rig.ts). */
export const MOVE_POSE: Record<SkillMove, string> = { thrust: 'light3', cut: 'light1', sweep: 'light1', knock: 'guardbreaker', overhead: 'heavy', spin: 'storm_arc', slam: 'heavy', shoot: 'light1', leap: 'light1', cast: 'light1', burn: 'light3' };

/** Its picture on the Skills screen (icons.ts). */
export const skillIcon = (id: string): string => SKILL_MOVES[id as SkillAttackId] ?? 'slash';
