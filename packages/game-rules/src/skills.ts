/**
 * Weapon disciplines (docs/weapon-skills.md): using a weapon family raises its mastery, and the mastery teaches five
 * lessons: three skills, used from that weapon's own skill bar (keys 1-4), and two small habits that always work with it in
 * hand. The first lesson (mastery 3) is everyone's; the other four are each a choice of two (section 2 of the doc), and
 * until a character chooses they have the first of the two, which is what everyone had before there were choices.
 *
 * What a skill is worth (tested in skills.test.ts): for the time it takes, one for a single enemy does clearly more damage
 * than plain attacks, one that waits for its moment about the same until that moment, and one that hits several about
 * the same to each.
 *
 * A skill is one row here: who may use it, what it costs, the attack itself (ATTACKS in combat.ts takes it from here) and
 * its extra rules. Nothing in this file may import a value from combat.ts or stamina.ts, which both read it.
 */
import { awakeningMultiplier } from './awakenings';
import type { DamageType, WeaponFamily } from '@alloy/item-gen';
import type { AttackDefinition } from './combat';

/** Every skill. The names are stand-ins for the creative director; what each word means is in docs/weapon-skills.md. */
export const SKILL_IDS = [
  // Longsword
  'lunging_thrust',
  'final_slash',
  'moulinet',
  'thwart',
  'half_sword',
  // Short sword
  'beat',
  'slip_under',
  'riposte',
  'wide_berth',
  'home_thrust',
  // Greatsword
  'murder_stroke',
  'clear_the_ground',
  'felling_cut',
  'forlorn_hope',
  'forestall',
  // Axe
  'beard_hook',
  'hew',
  'kindling',
  'kerf',
  'springboard',
  // Mace
  'stave_in',
  'knell',
  'pestle',
  'bowl_over',
  'mortar',
  // Dagger
  'cutpurse',
  'in_the_gap',
  'misericorde',
  'quillon',
  'rondel',
  // Staff
  'fireball',
  'frost',
  'chain_lightning',
  'earth_spike',
  'gust',
  // Bow
  'rain_of_arrows',
  'fire_arrow',
  'thunder_arrow',
  'ice_arrow',
  'double_shot',
] as const;
export type SkillAttackId = (typeof SKILL_IDS)[number];

/**
 * The bow's and staff's skills before Neal's combat pass of 10 Dec 2026, and the new one in each's place: a save that
 * names an old one (on a key, or as a choice) is read as the new one, so nobody loses a key or a choice.
 */
export const RENAMED_SKILLS: Readonly<Record<string, SkillAttackId>> = {
  besom: 'fireball',
  linstock: 'frost',
  slow_match: 'chain_lightning',
  rammer: 'earth_spike',
  petard: 'gust',
  parting_shot: 'rain_of_arrows',
  bodkin: 'fire_arrow',
  clout: 'thunder_arrow',
  blunt: 'ice_arrow',
  broadhead: 'double_shot',
};

/** Weapon mastery levels that teach a family's three skills, and its two habits. */
export const SKILL_LEVELS = [3, 6, 12] as const;
export const HABIT_LEVELS = [9, 18] as const;
/** The levels whose lesson is a choice of two: every one after the first. */
export const CHOICE_LEVELS = [6, 9, 12, 18] as const;

export interface SkillDef {
  id: SkillAttackId;
  name: string;
  family: WeaponFamily;
  /** Weapon mastery level that unlocks it. */
  unlockLevel: number;
  description: string;
  /** Stamina, before the weapon's own multiplier. */
  cost: number;
  /** The attack, as in ATTACKS. Every skill has a cooldown. */
  attack: Omit<AttackDefinition, 'id' | 'name' | 'stamina'> & { cooldown: number };
  /** Overrides the weapon's damage type for this skill. */
  damageType?: DamageType;
  /** Extra damage against staggered or badly hurt enemies. */
  finisher?: { multiplier: number; belowHealth: number };
  /** Extra damage against an enemy that is attacking, or has just attacked. */
  opening?: number;
  /** The share of the target's defense it ignores (0..1). */
  ignoreDefense?: number;
}

type Row = Omit<SkillDef, 'id' | 'family' | 'unlockLevel' | 'attack'> & { attack: Partial<SkillDef['attack']> & Pick<SkillDef['attack'], 'windup' | 'recovery' | 'damageMult' | 'staggerMult' | 'range' | 'arcDeg' | 'cooldown'> };

/** Each family's first three, in the order they're learned: what a character has until they choose otherwise. */
const ROWS: Record<WeaponFamily, Array<[SkillAttackId, Row]>> = {
  longsword: [
    ['lunging_thrust', { name: 'Lunging Thrust', cost: 3.5, damageType: 'pierce', description: 'Dash 4 m forward into a piercing thrust.', attack: { windup: 0.22, active: 0.14, recovery: 0.4, damageMult: 2.2, staggerMult: 1.8, range: 3.0, arcDeg: 50, lunge: 4.0, cooldown: 6 } }],
    ['final_slash', { name: 'Final Slash', cost: 5.5, finisher: { multiplier: 1.7, belowHealth: 0.3 }, description: 'A slow, heavy cut. Does extra damage to a staggered or badly hurt enemy.', attack: { windup: 0.6, active: 0.18, recovery: 0.65, damageMult: 3.6, staggerMult: 3.5, range: 3.0, arcDeg: 110, lunge: 1.2, cooldown: 15, heavy: true } }],
    ['moulinet', { name: 'Full Circle', cost: 4, description: 'Spin the sword in a full circle and hit everyone around you.', attack: { windup: 0.3, active: 0.2, recovery: 0.45, damageMult: 2.1, staggerMult: 2.0, range: 3.2, arcDeg: 360, cooldown: 10, heavy: true } }],
  ],
  shortsword: [
    ['beat', { name: 'Beat Aside', cost: 2.5, description: 'Knock the enemy’s weapon aside and break their guard.', attack: { windup: 0.16, active: 0.12, recovery: 0.3, damageMult: 1.4, staggerMult: 3.0, range: 2.6, arcDeg: 80, lunge: 0.8, guardBreak: true, cooldown: 7 } }],
    ['slip_under', { name: 'Slip Under', cost: 3, damageType: 'pierce', ignoreDefense: 0.4, description: 'Dash in low and thrust up under their armor.', attack: { windup: 0.18, recovery: 0.35, damageMult: 2.0, staggerMult: 1.2, range: 2.7, arcDeg: 50, lunge: 2.6, cooldown: 8 } }],
    ['riposte', { name: 'Riposte', cost: 3, opening: 1.8, description: 'A fast counter. Does extra damage to an enemy that’s attacking.', attack: { windup: 0.14, recovery: 0.4, damageMult: 1.6, staggerMult: 1.8, range: 2.8, arcDeg: 70, lunge: 1.2, cooldown: 9 } }],
  ],
  greatsword: [
    ['murder_stroke', { name: 'Murder Stroke', cost: 5, damageType: 'blunt', description: 'Grip the blade and swing the hilt like a hammer. Blunt, and it staggers hard.', attack: { windup: 0.45, active: 0.16, recovery: 0.5, damageMult: 3.2, staggerMult: 4.0, range: 2.8, arcDeg: 80, lunge: 1.0, cooldown: 9, heavy: true } }],
    ['clear_the_ground', { name: 'Clear the Ground', cost: 5, description: 'Swing the sword all the way around you and hit everyone in reach.', attack: { windup: 0.5, active: 0.22, recovery: 0.55, damageMult: 2.8, staggerMult: 2.6, range: 3.8, arcDeg: 360, cooldown: 12, heavy: true } }],
    ['felling_cut', { name: 'Felling Cut', cost: 8, description: 'The hardest blow in the game, after a long wind-up.', attack: { windup: 0.85, active: 0.18, recovery: 0.7, damageMult: 6, staggerMult: 4.5, range: 3.3, arcDeg: 60, lunge: 1.0, cooldown: 18, heavy: true } }],
  ],
  axe: [
    ['beard_hook', { name: 'Beard Hook', cost: 3.5, description: 'Hook the enemy’s guard with the axe head and pull it down.', attack: { windup: 0.28, active: 0.14, recovery: 0.4, damageMult: 1.9, staggerMult: 3.2, range: 2.8, arcDeg: 70, lunge: 0.6, guardBreak: true, cooldown: 8 } }],
    ['hew', { name: 'Hew', cost: 4, description: 'One wide cut that hits everyone in front of you.', attack: { windup: 0.35, active: 0.16, recovery: 0.45, damageMult: 2.3, staggerMult: 2.2, range: 3.0, arcDeg: 200, lunge: 0.8, cooldown: 9, heavy: true } }],
    ['kindling', { name: 'Headsman', cost: 5, finisher: { multiplier: 1.8, belowHealth: 0.35 }, description: 'A heavy chop straight down. Does extra damage to a staggered or badly hurt enemy.', attack: { windup: 0.5, active: 0.16, recovery: 0.55, damageMult: 3.0, staggerMult: 3.0, range: 2.9, arcDeg: 70, lunge: 1.2, cooldown: 14, heavy: true } }],
  ],
  mace: [
    ['stave_in', { name: 'Stave In', cost: 4.5, ignoreDefense: 0.25, description: 'A crushing blow that breaks a guard and goes partly through armor.', attack: { windup: 0.4, active: 0.16, recovery: 0.5, damageMult: 2.4, staggerMult: 4.0, range: 2.8, arcDeg: 80, lunge: 1.4, guardBreak: true, cooldown: 9, heavy: true } }],
    ['knell', { name: 'Knell', cost: 5, description: 'Slam the ground and stagger everyone around you.', attack: { windup: 0.55, active: 0.2, recovery: 0.55, damageMult: 2.6, staggerMult: 3.6, range: 4.0, arcDeg: 360, cooldown: 12, heavy: true } }],
    ['pestle', { name: 'Last Rites', cost: 5, finisher: { multiplier: 2, belowHealth: 0.2 }, description: 'A finishing blow. Double damage to a staggered or badly hurt enemy.', attack: { windup: 0.5, active: 0.16, recovery: 0.55, damageMult: 3.0, staggerMult: 2.0, range: 2.7, arcDeg: 60, lunge: 1.0, cooldown: 14, heavy: true } }],
  ],
  dagger: [
    ['cutpurse', { name: 'Cutpurse', cost: 2.5, description: 'Dash 4.5 m in with a quick cut.', attack: { windup: 0.12, recovery: 0.28, damageMult: 1.8, staggerMult: 1.0, range: 2.5, arcDeg: 60, lunge: 4.5, cooldown: 6 } }],
    ['in_the_gap', { name: 'Find the Gap', cost: 3, ignoreDefense: 0.75, description: 'Stab through a gap in their armor.', attack: { windup: 0.18, active: 0.1, recovery: 0.35, damageMult: 1.9, staggerMult: 1.0, range: 2.4, arcDeg: 45, lunge: 0.8, cooldown: 8 } }],
    ['misericorde', { name: 'Misericorde', cost: 4, finisher: { multiplier: 2.1, belowHealth: 0.3 }, ignoreDefense: 0.4, description: 'A finishing stab that goes partly through armor. Does extra damage to a staggered or badly hurt enemy.', attack: { windup: 0.35, recovery: 0.45, damageMult: 2.3, staggerMult: 1.5, range: 2.4, arcDeg: 45, lunge: 1.2, cooldown: 14, heavy: true } }],
  ],
  staff: [
    ['fireball', { name: 'Fireball', cost: 4, description: 'A ball of fire that bursts where it lands and burns everyone close by.', attack: { windup: 0.45, active: 0.06, recovery: 0.4, damageMult: 1.15, staggerMult: 1.6, range: 18, arcDeg: 14, cooldown: 10, heavy: true, element: 'fire', spread: { kind: 'burst', targets: 8, reach: 2.5 }, projectile: { kind: 'bolt', speed: 18, weapon: 'staff' } } }],
    ['frost', { name: 'Frost', cost: 3.5, description: 'A ring of frost bursts out around you and chills everyone close.', attack: { windup: 0.35, active: 0.2, recovery: 0.4, damageMult: 1.3, staggerMult: 1.4, range: 4, arcDeg: 360, cooldown: 11, element: 'ice' } }],
    ['chain_lightning', { name: 'Chain Lightning', cost: 4.5, description: 'Lightning that leaps from enemy to enemy, up to four, and stuns each.', attack: { windup: 0.4, active: 0.06, recovery: 0.4, damageMult: 1.4, staggerMult: 1.4, range: 20, arcDeg: 14, cooldown: 14, heavy: true, element: 'thunder', spread: { kind: 'chain', targets: 4, reach: 6 }, projectile: { kind: 'bolt', speed: 40, weapon: 'staff' } } }],
  ],
  bow: [
    ['rain_of_arrows', { name: 'Rain of Arrows', cost: 3.5, description: 'Loose a volley high into the air. Arrows come down on everyone around your target.', attack: { windup: 0.4, active: 0.06, recovery: 0.4, damageMult: 1.4, staggerMult: 1.2, range: 20, arcDeg: 14, cooldown: 10, falls: 0.8, spread: { kind: 'burst', targets: 8, reach: 2.5 }, projectile: { kind: 'arrow', speed: 40, weapon: 'bow' } } }],
    ['fire_arrow', { name: 'Fire Arrow', cost: 3, description: 'A burning arrow that sets the enemy on fire.', attack: { windup: 0.45, active: 0.06, recovery: 0.36, damageMult: 1.8, staggerMult: 1.2, range: 26, arcDeg: 12, cooldown: 9, element: 'fire', projectile: { kind: 'arrow', speed: 46, weapon: 'bow' } } }],
    ['thunder_arrow', { name: 'Thunder Arrow', cost: 4, description: 'A charged arrow. Lightning jumps from the enemy to two more nearby and stuns each.', attack: { windup: 0.5, active: 0.06, recovery: 0.4, damageMult: 1.5, staggerMult: 1.4, range: 26, arcDeg: 12, cooldown: 12, heavy: true, element: 'thunder', spread: { kind: 'chain', targets: 3, reach: 6 }, projectile: { kind: 'arrow', speed: 50, weapon: 'bow' } } }],
  ],
};

/**
 * The other half of each choice (docs/weapon-skills.md, section 2): the skill a family offers at mastery 6 instead of its
 * second, and at 12 instead of its third. Each does a different job from the one it stands against, and from the rest of
 * the family, so whichever is taken no two of a character's skills do the same thing.
 */
const OTHERS: Record<WeaponFamily, [[SkillAttackId, Row], [SkillAttackId, Row]]> = {
  longsword: [
    ['thwart', { name: 'Thwart', cost: 3, description: 'A quick cut across that breaks an enemy’s guard.', attack: { windup: 0.2, recovery: 0.4, damageMult: 1.8, staggerMult: 3.2, range: 2.9, arcDeg: 70, lunge: 1.0, guardBreak: true, cooldown: 8 } }],
    ['half_sword', { name: 'Half-Sword', cost: 4, damageType: 'pierce', ignoreDefense: 0.6, description: 'Grip the blade with your other hand and thrust into the gaps in their armor.', attack: { windup: 0.26, recovery: 0.4, damageMult: 2.4, staggerMult: 1.6, range: 2.4, arcDeg: 40, lunge: 0.6, cooldown: 10 } }],
  ],
  shortsword: [
    ['wide_berth', { name: 'Wide Cut', cost: 3, description: 'A wide, fast cut that hits everyone in front of you.', attack: { windup: 0.18, active: 0.16, recovery: 0.36, damageMult: 1.7, staggerMult: 1.8, range: 2.8, arcDeg: 200, lunge: 0.4, cooldown: 8 } }],
    ['home_thrust', { name: 'Home Thrust', cost: 3.5, damageType: 'pierce', finisher: { multiplier: 1.8, belowHealth: 0.3 }, description: 'A finishing thrust. Does extra damage to a staggered or badly hurt enemy.', attack: { windup: 0.2, recovery: 0.4, damageMult: 2.0, staggerMult: 1.6, range: 2.7, arcDeg: 45, lunge: 1.0, cooldown: 12 } }],
  ],
  greatsword: [
    ['forlorn_hope', { name: 'Breakthrough', cost: 4.5, description: 'Charge 4.5 m with the sword out in front of you.', attack: { windup: 0.34, active: 0.16, recovery: 0.45, damageMult: 2.7, staggerMult: 2.8, range: 3.2, arcDeg: 60, lunge: 4.5, cooldown: 9, heavy: true } }],
    ['forestall', { name: 'Forestall', cost: 5, opening: 1.7, description: 'Strike first. Does extra damage to an enemy that’s attacking.', attack: { windup: 0.3, active: 0.16, recovery: 0.5, damageMult: 2.8, staggerMult: 3.0, range: 3.4, arcDeg: 90, lunge: 0.8, cooldown: 12, heavy: true } }],
  ],
  axe: [
    ['kerf', { name: 'Bite', cost: 4, ignoreDefense: 0.5, description: 'A chop that bites through armor.', attack: { windup: 0.3, active: 0.14, recovery: 0.42, damageMult: 2.4, staggerMult: 2.4, range: 2.8, arcDeg: 60, lunge: 0.8, cooldown: 9, heavy: true } }],
    ['springboard', { name: 'Rushing Chop', cost: 5, description: 'Rush 3.6 m at an enemy and bring the axe down on them.', attack: { windup: 0.4, active: 0.14, recovery: 0.5, damageMult: 2.9, staggerMult: 2.8, range: 2.9, arcDeg: 70, lunge: 3.6, cooldown: 11, heavy: true } }],
  ],
  mace: [
    ['bowl_over', { name: 'Bowl Over', cost: 4.5, description: 'Charge 3.5 m and knock the enemy off balance.', attack: { windup: 0.36, active: 0.16, recovery: 0.48, damageMult: 2.8, staggerMult: 3.6, range: 2.8, arcDeg: 80, lunge: 3.5, cooldown: 10, heavy: true } }],
    ['mortar', { name: 'Overhead Smash', cost: 5.5, ignoreDefense: 0.4, description: 'A slow overhead smash that goes through armor and staggers hard.', attack: { windup: 0.6, active: 0.16, recovery: 0.55, damageMult: 3.8, staggerMult: 3.8, range: 2.8, arcDeg: 60, lunge: 1.0, cooldown: 15, heavy: true } }],
  ],
  dagger: [
    ['quillon', { name: 'Parry and Stab', cost: 2.5, opening: 1.9, description: 'Catch their blow on your guard and stab back. Does extra damage to an enemy that’s attacking.', attack: { windup: 0.12, active: 0.1, recovery: 0.3, damageMult: 1.4, staggerMult: 1.4, range: 2.4, arcDeg: 60, lunge: 0.6, cooldown: 8 } }],
    ['rondel', { name: 'Spinning Stab', cost: 2.5, description: 'Turn on the spot and stab everyone around you.', attack: { windup: 0.14, active: 0.16, recovery: 0.3, damageMult: 1.4, staggerMult: 1.2, range: 2.4, arcDeg: 360, cooldown: 9 } }],
  ],
  staff: [
    ['earth_spike', { name: 'Earth Spike', cost: 4, description: 'Stone spikes burst from the ground in a line in front of you and stagger everyone on it.', attack: { windup: 0.4, active: 0.15, recovery: 0.4, damageMult: 1.6, staggerMult: 4, range: 8, arcDeg: 24, cooldown: 11, heavy: true, element: 'earth' } }],
    ['gust', { name: 'Gust', cost: 3, description: 'A blast of wind that knocks back everyone in front of you.', attack: { windup: 0.3, active: 0.15, recovery: 0.35, damageMult: 1.0, staggerMult: 2.0, range: 6, arcDeg: 100, cooldown: 10, element: 'wind' } }],
  ],
  bow: [
    ['ice_arrow', { name: 'Ice Arrow', cost: 3, description: 'A freezing arrow that chills the enemy and slows everything it does.', attack: { windup: 0.4, active: 0.06, recovery: 0.34, damageMult: 1.7, staggerMult: 1.2, range: 26, arcDeg: 12, cooldown: 9, element: 'ice', projectile: { kind: 'arrow', speed: 46, weapon: 'bow' } } }],
    ['double_shot', { name: 'Double Shot', cost: 3, description: 'Two arrows at once, at your target and the next enemy in reach.', attack: { windup: 0.35, active: 0.06, recovery: 0.34, damageMult: 0.9, staggerMult: 0.8, range: 24, arcDeg: 30, cooldown: 8, spread: { kind: 'volley', targets: 2, reach: 0 }, projectile: { kind: 'arrow', speed: 44, weapon: 'bow' } } }],
  ],
};

const skillOf = (family: WeaponFamily, unlockLevel: number, [id, r]: [SkillAttackId, Row]): [string, SkillDef] => [id, { ...r, id, family, unlockLevel, attack: { active: 0.12, lunge: 0, guardBreak: false, heavy: false, ...r.attack } }];
export const SKILLS: Record<string, SkillDef> = Object.fromEntries(
  (Object.keys(ROWS) as WeaponFamily[]).flatMap((family) => [...ROWS[family].map((row, i) => skillOf(family, SKILL_LEVELS[i], row)), ...OTHERS[family].map((row, i) => skillOf(family, SKILL_LEVELS[i + 1], row))]),
);

export const SKILL_BAR_SIZE = 4;
export const isSkill = (id: string): id is SkillAttackId => Object.prototype.hasOwnProperty.call(SKILLS, id);
/** Every skill a family can teach, in the order of its lessons (the first of a choice before the other). */
export const skillsOf = (family: WeaponFamily): SkillDef[] => Object.values(SKILLS).filter((s) => s.family === family).sort((a, b) => a.unlockLevel - b.unlockLevel);

/** The skills' part of ATTACKS (combat.ts) and of the stamina costs (stamina.ts). */
export const SKILL_ATTACKS = Object.fromEntries(Object.values(SKILLS).map((s) => [s.id, { ...s.attack, id: s.id, name: s.name, stamina: s.id }])) as Record<SkillAttackId, AttackDefinition>;
export const SKILL_COSTS = Object.fromEntries(Object.values(SKILLS).map((s) => [s.id, s.cost])) as Record<SkillAttackId, number>;

type Masteries = Partial<Record<WeaponFamily, { level: number }>>;

// ---------------------------------------------------------------- what a skill does to the one it hits

/** An enemy's brain, as far as the rules below look at it. */
export interface SkillTarget {
  state: string;
  health: number;
  def: { maxHealth: number };
  /** Chilled now (Débâcle shatters it). */
  chilled?: boolean;
}
/** In an attack, or just out of one: from its first tell until it has recovered. */
const ATTACKING = ['telegraph', 'attack', 'recover'];

/** How much harder an attack hits this target for the state it's in (1 for anything but a skill or ability that cares). */
export function targetMultiplier(attackId: string, target: SkillTarget): number {
  const s = SKILLS[attackId];
  let m = 1;
  if (s?.finisher && (target.state === 'stagger' || target.health / target.def.maxHealth < s.finisher.belowHealth)) m *= s.finisher.multiplier;
  if (s?.opening && ATTACKING.includes(target.state)) m *= s.opening;
  // An awakened ability's own (Hildegicel melts into a badly hurt enemy, Débâcle shatters a chilled one).
  return m * awakeningMultiplier(attackId, target);
}

// ---------------------------------------------------------------- habits

/** What a weapon's habits give, all of it only with that weapon in hand. Shares: 0.1 is 10%. */
export interface HabitEffects {
  /** Cheaper attacks. */
  staminaCost: number;
  attackSpeed: number;
  stagger: number;
  damage: number;
  /** Added to the chance of a critical hit. */
  critChance: number;
  /** The share of the target's defense ignored. */
  ignoreDefense: number;
  /** Skills ready sooner. */
  cooldown: number;
  /** One more arrow in a volley, and one more jump in a chain (the bow's Triple Shot). */
  extraTarget: number;
}
export const NO_HABITS: HabitEffects = { staminaCost: 0, attackSpeed: 0, stagger: 0, damage: 0, critChance: 0, ignoreDefense: 0, cooldown: 0, extraTarget: 0 };

/** The plain habits a family may take instead of its own: cheaper at mastery 9, skills sooner at 18. */
const CHEAPER: Partial<HabitEffects> = { staminaCost: 0.1 };
const SOONER: Partial<HabitEffects> = { cooldown: 0.12 };

/**
 * Two a family offers at each of HABIT_LEVELS, one effect each: its own first (what everyone had before choices), then a
 * plain one to take instead. A family never has the same effect at both levels. Stand-in numbers for the creative director.
 */
export const HABITS: Record<WeaponFamily, [[Partial<HabitEffects>, Partial<HabitEffects>], [Partial<HabitEffects>, Partial<HabitEffects>]]> = {
  longsword: [[{ staminaCost: 0.1 }, { attackSpeed: 0.06 }], [{ cooldown: 0.12 }, { damage: 0.05 }]],
  shortsword: [[{ attackSpeed: 0.06 }, CHEAPER], [{ critChance: 0.04 }, SOONER]],
  greatsword: [[{ stagger: 0.2 }, CHEAPER], [{ damage: 0.05 }, SOONER]],
  axe: [[{ damage: 0.05 }, CHEAPER], [{ stagger: 0.2 }, SOONER]],
  mace: [[{ ignoreDefense: 0.12 }, CHEAPER], [{ stagger: 0.2 }, SOONER]],
  dagger: [[{ critChance: 0.05 }, CHEAPER], [{ ignoreDefense: 0.12 }, SOONER]],
  staff: [[{ cooldown: 0.12 }, CHEAPER], [{ damage: 0.05 }, { critChance: 0.04 }]],
  bow: [[{ critChance: 0.04 }, CHEAPER], [{ extraTarget: 1 }, SOONER]],
};

const pct = (v: number): string => `${Math.round(v * 100)}%`;
const HABIT_WORDS: Record<keyof HabitEffects, (v: number) => string> = {
  staminaCost: (v) => `Attacks cost ${pct(v)} less stamina`,
  attackSpeed: (v) => `Attacks are ${pct(v)} faster`,
  stagger: (v) => `Hits stagger ${pct(v)} harder`,
  damage: (v) => `+${pct(v)} damage`,
  critChance: (v) => `+${pct(v)} chance of a critical hit`,
  ignoreDefense: (v) => `Hits ignore ${pct(v)} of the target’s defense`,
  cooldown: (v) => `Skills are ready ${pct(v)} sooner`,
  extraTarget: (v) => `Triple Shot: Double Shot looses ${2 + v} arrows, and Thunder Arrow jumps ${v} more`,
};
/** A habit in words. */
export const habitText = (e: Partial<HabitEffects>): string => (Object.keys(e) as Array<keyof HabitEffects>).map((k) => HABIT_WORDS[k](e[k]!)).join(' · ');
/** A habit's id, as a choice is saved: its family and what it changes ("mace.staminaCost"). */
export const habitId = (family: WeaponFamily, e: Partial<HabitEffects>): string => `${family}.${Object.keys(e).sort().join('+')}`;

// ---------------------------------------------------------------- lessons and choices

/** One thing a lesson can teach: a skill, or a habit. */
export interface LessonOption {
  /** The skill's id, or the habit's (habitId). */
  id: string;
  /** The skill's name, or the habit in words. */
  name: string;
  skill?: SkillDef;
  habit?: Partial<HabitEffects>;
}

/** What a weapon's mastery teaches at one level. */
export interface Lesson {
  family: WeaponFamily;
  level: number;
  kind: 'skill' | 'habit';
  /** One, or two to choose between. The first is what a character has until they choose. */
  options: LessonOption[];
}

/** The choices a character has made, by weapon and then level (as a string): the id of the option taken. */
export type WeaponChoices = Partial<Record<WeaponFamily, Record<string, string>>>;

const LESSONS = Object.fromEntries(
  (Object.keys(ROWS) as WeaponFamily[]).map((family): [WeaponFamily, Lesson[]] => {
    const skill = (id: string): LessonOption => ({ id, name: SKILLS[id].name, skill: SKILLS[id] });
    const habit = (e: Partial<HabitEffects>): LessonOption => ({ id: habitId(family, e), name: habitText(e), habit: e });
    const skills = SKILL_LEVELS.map((level, i): Lesson => ({ family, level, kind: 'skill', options: [skill(ROWS[family][i][0]), ...(i > 0 ? [skill(OTHERS[family][i - 1][0])] : [])] }));
    const habits = HABIT_LEVELS.map((level, i): Lesson => ({ family, level, kind: 'habit', options: HABITS[family][i].map(habit) }));
    return [family, [...skills, ...habits].sort((a, b) => a.level - b.level)];
  }),
) as Record<WeaponFamily, Lesson[]>;

/** A family's five lessons, in the order its mastery teaches them. */
export const lessonsOf = (family: WeaponFamily): Lesson[] => LESSONS[family];

/** The option chosen at a lesson with a choice (null: none chosen yet, or an id the game no longer knows). */
export function choiceAt(lesson: Lesson, choices: WeaponChoices | undefined): LessonOption | null {
  if (lesson.options.length < 2) return null;
  const saved = choices?.[lesson.family]?.[String(lesson.level)];
  const id = saved && (RENAMED_SKILLS[saved] ?? saved);
  return lesson.options.find((o) => o.id === id) ?? null;
}

/** The option in effect at a lesson: the one chosen, or the first until a choice is made. */
export const chosenOption = (lesson: Lesson, choices: WeaponChoices | undefined): LessonOption => choiceAt(lesson, choices) ?? lesson.options[0];

/** Skills a character has learned: at each skill lesson their weapon masteries have reached, the one in effect. */
export function learnedSkills(mastery: Masteries, choices?: WeaponChoices): SkillDef[] {
  return (Object.keys(LESSONS) as WeaponFamily[]).flatMap((f) => LESSONS[f].filter((l) => l.kind === 'skill' && (mastery[f]?.level ?? 1) >= l.level).map((l) => chosenOption(l, choices).skill!));
}

/** What a family's habits give at this mastery, with the habits chosen (the first of each until then). */
export function habitsAt(family: WeaponFamily | null, level: number, choices?: WeaponChoices): HabitEffects {
  const out = { ...NO_HABITS };
  if (!family) return out;
  for (const l of LESSONS[family]) {
    if (l.kind !== 'habit' || level < l.level) continue;
    const e = chosenOption(l, choices).habit!;
    for (const k of Object.keys(e) as Array<keyof HabitEffects>) out[k] += e[k]!;
  }
  return out;
}

/** An attack's wait with a weapon's habits at this mastery: a skill's is shorter (seconds, to a tenth). */
export function cooldownAt(attackId: string, cooldown: number, family: WeaponFamily | null, level: number, choices?: WeaponChoices): number {
  return isSkill(attackId) ? Math.round(cooldown * (1 - habitsAt(family, level, choices).cooldown) * 10) / 10 : cooldown;
}

/**
 * The shortest an attack's wait could be with its weapon's habits, however they were chosen: for a guest, whose mastery and
 * choices the server doesn't know.
 */
export function leastCooldown(attackId: string, cooldown: number, family: WeaponFamily | null): number {
  if (!isSkill(attackId) || !family) return cooldown;
  const most = LESSONS[family].filter((l) => l.kind === 'habit').reduce((n, l) => n + Math.max(...l.options.map((o) => o.habit!.cooldown ?? 0)), 0);
  return Math.round(cooldown * (1 - most) * 10) / 10;
}

/** What mastery of a family teaches next after `level` (null when there's nothing left): "A or B" for a choice. */
export function nextLesson(family: WeaponFamily, level: number): { level: number; name: string } | null {
  const l = LESSONS[family].find((x) => x.level > level);
  return l ? { level: l.level, name: l.options.map((o) => o.name).join(' or ') } : null;
}

/** How many one use of an attack may hit: one, or its spread's, a volley's and a chain's one more for each extra target. */
export function targetsOf(a: Pick<AttackDefinition, 'spread'>, extraTarget = 0): number {
  if (!a.spread) return 1;
  return a.spread.targets + (a.spread.kind === 'burst' ? 0 : Math.max(0, Math.floor(extraTarget)));
}

/** How far past its range an attack's last target may be: a burst's reach, or a chain's reach for each jump. */
export function spreadExtent(a: Pick<AttackDefinition, 'spread'>, extraTarget = 0): number {
  if (!a.spread) return 0;
  if (a.spread.kind === 'burst') return a.spread.reach;
  if (a.spread.kind === 'chain') return a.spread.reach * (targetsOf(a, extraTarget) - 1);
  return 0;
}

/** The most extra targets any choice of a family's passives could give: what a guest is allowed, whose choices the server doesn't know. */
export function mostExtraTargets(family: WeaponFamily | null): number {
  if (!family) return 0;
  return LESSONS[family].filter((l) => l.kind === 'habit').reduce((n, l) => n + Math.max(...l.options.map((o) => o.habit!.extraTarget ?? 0)), 0);
}

/** Coins to change a choice made before. The first choice at a level is free (docs/weapon-skills.md, section 2). */
export const CHOICE_FEE = 20;

export type ChoiceCheck = { ok: true; lesson: Lesson; from: LessonOption; to: LessonOption; fee: number } | { ok: false; error: string; message: string };

/**
 * May a character take this option at this level of this weapon? Nothing changes here: the caller records it and takes the
 * fee. `from` is the option in effect before, `fee` what taking `to` costs (0 for a first choice).
 */
export function checkChoice(mastery: Masteries, choices: WeaponChoices | undefined, family: string, level: number, pick: string): ChoiceCheck {
  if (!Object.prototype.hasOwnProperty.call(LESSONS, family)) return { ok: false, error: 'unknown_weapon', message: 'There is no such weapon.' };
  const f = family as WeaponFamily;
  const lesson = LESSONS[f].find((l) => l.level === level);
  if (!lesson || lesson.options.length < 2) return { ok: false, error: 'no_choice', message: 'There’s nothing to choose at that mastery.' };
  const to = lesson.options.find((o) => o.id === pick);
  if (!to) return { ok: false, error: 'unknown_choice', message: 'That isn’t one of the two.' };
  const have = mastery[f]?.level ?? 1;
  if (have < level) return { ok: false, error: 'level_too_low', message: `You choose at mastery ${level} (yours: ${have}).` };
  const chosen = choiceAt(lesson, choices);
  if (chosen?.id === pick) return { ok: false, error: 'already_chosen', message: `${to.name} is already your choice.` };
  return { ok: true, lesson, from: chosen ?? lesson.options[0], to, fee: chosen ? CHOICE_FEE : 0 };
}

/** Choices as saved: by weapon, the id taken at each level. What's in them is checked when they're read (choiceAt). */
export function validWeaponChoices(v: unknown): boolean {
  if (v === undefined) return true;
  const plain = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
  if (!plain(v)) return false;
  const weapons = Object.entries(v);
  return weapons.length <= 16 && weapons.every(([k, c]) => k.length <= 16 && plain(c) && Object.keys(c).length <= 8 && Object.entries(c).every(([level, id]) => /^\d{1,2}$/.test(level) && typeof id === 'string' && id.length > 0 && id.length <= 40));
}

// ---------------------------------------------------------------- the skill bar

export type SkillBar = Array<string | null>;
/** Each weapon family keeps its own bar. */
export type SkillBars = Partial<Record<WeaponFamily, SkillBar>>;

/** A clean skill bar: SKILL_BAR_SIZE slots of a learned skill id or null, no duplicates. */
export function normalizeSkillBar(bar: unknown, learned: readonly string[]): SkillBar {
  const out: SkillBar = Array.from({ length: SKILL_BAR_SIZE }, () => null);
  const seen = new Set<string>();
  if (Array.isArray(bar)) {
    bar.slice(0, SKILL_BAR_SIZE).forEach((saved, i) => {
      const v = typeof saved === 'string' ? (RENAMED_SKILLS[saved] ?? saved) : saved;
      if (typeof v === 'string' && learned.includes(v) && !seen.has(v)) {
        out[i] = v;
        seen.add(v);
      }
    });
  }
  return out;
}

/** The bar with every learned skill that isn't on it put on a free key, in the order they're learned. */
export function fillSkillBar(bar: SkillBar, learned: readonly string[]): SkillBar {
  const out = [...bar];
  for (const id of learned) {
    const free = out.indexOf(null);
    if (free < 0) break;
    if (!out.includes(id)) out[free] = id;
  }
  return out;
}

/** Skill bars as saved: a bar of ids or nulls for each weapon family. What's on them is cleaned when it's read. */
export function validSkillBars(v: unknown): boolean {
  if (v === undefined) return true;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const bars = Object.entries(v as Record<string, unknown>);
  return bars.length <= 16 && bars.every(([k, bar]) => k.length <= 16 && Array.isArray(bar) && bar.length <= SKILL_BAR_SIZE && bar.every((x) => x === null || (typeof x === 'string' && x.length <= 32)));
}
