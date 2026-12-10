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
  'besom',
  'linstock',
  'slow_match',
  'rammer',
  'petard',
  // Bow
  'parting_shot',
  'bodkin',
  'clout',
  'blunt',
  'broadhead',
] as const;
export type SkillAttackId = (typeof SKILL_IDS)[number];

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
    ['lunging_thrust', { name: 'Lunging Thrust', cost: 3.5, damageType: 'pierce', description: 'Dash forward with a piercing thrust that closes the distance.', attack: { windup: 0.22, active: 0.14, recovery: 0.4, damageMult: 2.2, staggerMult: 1.8, range: 3.0, arcDeg: 50, lunge: 4.0, cooldown: 6 } }],
    ['final_slash', { name: 'Final Slash', cost: 5.5, finisher: { multiplier: 1.7, belowHealth: 0.3 }, description: 'A slow, crushing finisher. Deals extra damage to staggered or badly wounded enemies.', attack: { windup: 0.6, active: 0.18, recovery: 0.65, damageMult: 3.6, staggerMult: 3.5, range: 3.0, arcDeg: 110, lunge: 1.2, cooldown: 15, heavy: true } }],
    ['moulinet', { name: 'Moulinet', cost: 4, description: 'Swing the sword in a full circle, like a mill’s sails, and cut everything around you.', attack: { windup: 0.3, active: 0.2, recovery: 0.45, damageMult: 2.1, staggerMult: 2.0, range: 3.2, arcDeg: 360, cooldown: 10, heavy: true } }],
  ],
  shortsword: [
    ['beat', { name: 'Beat', cost: 2.5, description: 'Knock their guard aside with the flat and step in behind it. Breaks a guard.', attack: { windup: 0.16, active: 0.12, recovery: 0.3, damageMult: 1.4, staggerMult: 3.0, range: 2.6, arcDeg: 80, lunge: 0.8, guardBreak: true, cooldown: 7 } }],
    ['slip_under', { name: 'Slip Under', cost: 3, damageType: 'pierce', ignoreDefense: 0.4, description: 'Duck in low and thrust up under the armor.', attack: { windup: 0.18, recovery: 0.35, damageMult: 2.0, staggerMult: 1.2, range: 2.7, arcDeg: 50, lunge: 2.6, cooldown: 8 } }],
    ['riposte', { name: 'Riposte', cost: 3, opening: 1.8, description: 'Answer an attack with one of your own, while they’re still in theirs.', attack: { windup: 0.14, recovery: 0.4, damageMult: 1.6, staggerMult: 1.8, range: 2.8, arcDeg: 70, lunge: 1.2, cooldown: 9 } }],
  ],
  greatsword: [
    ['murder_stroke', { name: 'Murder Stroke', cost: 5, damageType: 'blunt', description: 'Take the sword by the blade and bring the hilt down like a hammer. Blunt, and staggers hard.', attack: { windup: 0.45, active: 0.16, recovery: 0.5, damageMult: 3.2, staggerMult: 4.0, range: 2.8, arcDeg: 80, lunge: 1.0, cooldown: 9, heavy: true } }],
    ['clear_the_ground', { name: 'Clear the Ground', cost: 5, description: 'A full turn at the end of your reach. Everything near you is in the way of it.', attack: { windup: 0.5, active: 0.22, recovery: 0.55, damageMult: 2.8, staggerMult: 2.6, range: 3.8, arcDeg: 360, cooldown: 12, heavy: true } }],
    ['felling_cut', { name: 'Felling Cut', cost: 8, description: 'The slowest, hardest blow there is. Make room for it first.', attack: { windup: 0.85, active: 0.18, recovery: 0.7, damageMult: 6, staggerMult: 4.5, range: 3.3, arcDeg: 60, lunge: 1.0, cooldown: 18, heavy: true } }],
  ],
  axe: [
    ['beard_hook', { name: 'Beard Hook', cost: 3.5, description: 'Hook their guard with the axe’s beard and drag it down. Breaks a guard.', attack: { windup: 0.28, active: 0.14, recovery: 0.4, damageMult: 1.9, staggerMult: 3.2, range: 2.8, arcDeg: 70, lunge: 0.6, guardBreak: true, cooldown: 8 } }],
    ['hew', { name: 'Hew', cost: 4, description: 'One wide cut that goes through whoever is standing in front of you.', attack: { windup: 0.35, active: 0.16, recovery: 0.45, damageMult: 2.3, staggerMult: 2.2, range: 3.0, arcDeg: 200, lunge: 0.8, cooldown: 9, heavy: true } }],
    ['kindling', { name: 'Kindling', cost: 5, finisher: { multiplier: 1.8, belowHealth: 0.35 }, description: 'Straight down, the way you’d split a log.', attack: { windup: 0.5, active: 0.16, recovery: 0.55, damageMult: 3.0, staggerMult: 3.0, range: 2.9, arcDeg: 70, lunge: 1.2, cooldown: 14, heavy: true } }],
  ],
  mace: [
    ['stave_in', { name: 'Stave In', cost: 4.5, ignoreDefense: 0.25, description: 'Break their guard in like the side of a barrel, armor and all. Breaks a guard.', attack: { windup: 0.4, active: 0.16, recovery: 0.5, damageMult: 2.4, staggerMult: 4.0, range: 2.8, arcDeg: 80, lunge: 1.4, guardBreak: true, cooldown: 9, heavy: true } }],
    ['knell', { name: 'Knell', cost: 5, description: 'Bring the mace down so the ground rings, and everyone standing on it feels it.', attack: { windup: 0.55, active: 0.2, recovery: 0.55, damageMult: 2.6, staggerMult: 3.6, range: 4.0, arcDeg: 360, cooldown: 12, heavy: true } }],
    ['pestle', { name: 'Pestle', cost: 5, finisher: { multiplier: 2, belowHealth: 0.2 }, description: 'They’re down. The ground is the mortar.', attack: { windup: 0.5, active: 0.16, recovery: 0.55, damageMult: 3.0, staggerMult: 2.0, range: 2.7, arcDeg: 60, lunge: 1.0, cooldown: 14, heavy: true } }],
  ],
  dagger: [
    ['cutpurse', { name: 'Cutpurse', cost: 2.5, description: 'In, one quick cut, and gone before they feel it.', attack: { windup: 0.12, recovery: 0.28, damageMult: 1.8, staggerMult: 1.0, range: 2.5, arcDeg: 60, lunge: 4.5, cooldown: 6 } }],
    ['in_the_gap', { name: 'In the Gap', cost: 3, ignoreDefense: 0.75, description: 'Put the point where the armor isn’t.', attack: { windup: 0.18, active: 0.1, recovery: 0.35, damageMult: 1.9, staggerMult: 1.0, range: 2.4, arcDeg: 45, lunge: 0.8, cooldown: 8 } }],
    ['misericorde', { name: 'Misericorde', cost: 4, finisher: { multiplier: 2.1, belowHealth: 0.3 }, ignoreDefense: 0.4, description: 'The mercy stroke, for someone who won’t be getting up.', attack: { windup: 0.35, recovery: 0.45, damageMult: 2.3, staggerMult: 1.5, range: 2.4, arcDeg: 45, lunge: 1.2, cooldown: 14, heavy: true } }],
  ],
  staff: [
    ['besom', { name: 'Besom', cost: 3, damageType: 'blunt', description: 'Sweep the staff right round, like a broom, when they get too close. Blunt, and not a spell.', attack: { windup: 0.25, active: 0.2, recovery: 0.4, damageMult: 1.4, staggerMult: 3.0, range: 3.0, arcDeg: 360, cooldown: 8, heavy: true } }],
    ['linstock', { name: 'Linstock', cost: 3, description: 'Touch it off: a bolt that’s there almost as soon as you let it go.', attack: { windup: 0.2, active: 0.06, recovery: 0.34, damageMult: 1.6, staggerMult: 1.4, range: 22, arcDeg: 14, cooldown: 8, projectile: { kind: 'bolt', speed: 48, weapon: 'staff' } } }],
    ['slow_match', { name: 'Slow Match', cost: 7, description: 'Stand, hold it and let it burn down. The bolt that follows is slow, and hits like a wall.', attack: { windup: 1.1, active: 0.06, recovery: 0.6, damageMult: 4.2, staggerMult: 5.0, range: 18, arcDeg: 14, cooldown: 18, heavy: true, projectile: { kind: 'bolt', speed: 14, weapon: 'staff' } } }],
  ],
  bow: [
    ['parting_shot', { name: 'Parting Shot', cost: 3, description: 'Leap back and loose an arrow at whoever made you.', attack: { windup: 0.24, active: 0.06, recovery: 0.3, damageMult: 1.2, staggerMult: 1.2, range: 20, arcDeg: 30, lunge: -3.6, cooldown: 8, projectile: { kind: 'arrow', speed: 42, weapon: 'bow' } } }],
    ['bodkin', { name: 'Bodkin', cost: 3, ignoreDefense: 0.75, description: 'A narrow point, made for going through mail.', attack: { windup: 0.5, active: 0.06, recovery: 0.36, damageMult: 2.0, staggerMult: 1.0, range: 26, arcDeg: 12, cooldown: 9, projectile: { kind: 'arrow', speed: 52, weapon: 'bow' } } }],
    ['clout', { name: 'Clout', cost: 5, description: 'The long shot, at something other archers would leave alone.', attack: { windup: 0.95, active: 0.06, recovery: 0.45, damageMult: 3.4, staggerMult: 2.2, range: 36, arcDeg: 10, cooldown: 14, heavy: true, projectile: { kind: 'arrow', speed: 60, weapon: 'bow' } } }],
  ],
};

/**
 * The other half of each choice (docs/weapon-skills.md, section 2): the skill a family offers at mastery 6 instead of its
 * second, and at 12 instead of its third. Each does a different job from the one it stands against, and from the rest of
 * the family, so whichever is taken no two of a character's skills do the same thing.
 */
const OTHERS: Record<WeaponFamily, [[SkillAttackId, Row], [SkillAttackId, Row]]> = {
  longsword: [
    ['thwart', { name: 'Thwart', cost: 3, description: 'Cut across, under their guard, and take it away from them. Breaks a guard.', attack: { windup: 0.2, recovery: 0.4, damageMult: 1.8, staggerMult: 3.2, range: 2.9, arcDeg: 70, lunge: 1.0, guardBreak: true, cooldown: 8 } }],
    ['half_sword', { name: 'Half-Sword', cost: 4, damageType: 'pierce', ignoreDefense: 0.6, description: 'One hand on the blade, and the point into the gaps in their armor.', attack: { windup: 0.26, recovery: 0.4, damageMult: 2.4, staggerMult: 1.6, range: 2.4, arcDeg: 40, lunge: 0.6, cooldown: 10 } }],
  ],
  shortsword: [
    ['wide_berth', { name: 'Wide Berth', cost: 3, description: 'A wide, fast cut that tells everyone in front of you to keep their distance.', attack: { windup: 0.18, active: 0.16, recovery: 0.36, damageMult: 1.7, staggerMult: 1.8, range: 2.8, arcDeg: 200, lunge: 0.4, cooldown: 8 } }],
    ['home_thrust', { name: 'Home Thrust', cost: 3.5, damageType: 'pierce', finisher: { multiplier: 1.8, belowHealth: 0.3 }, description: 'The thrust that goes home, into someone who can’t stop it any more.', attack: { windup: 0.2, recovery: 0.4, damageMult: 2.0, staggerMult: 1.6, range: 2.7, arcDeg: 45, lunge: 1.0, cooldown: 12 } }],
  ],
  greatsword: [
    ['forlorn_hope', { name: 'Forlorn Hope', cost: 4.5, description: 'Run at them with the sword before you, as the first ones through the breach did.', attack: { windup: 0.34, active: 0.16, recovery: 0.45, damageMult: 2.7, staggerMult: 2.8, range: 3.2, arcDeg: 60, lunge: 4.5, cooldown: 9, heavy: true } }],
    ['forestall', { name: 'Forestall', cost: 5, opening: 1.7, description: 'Waylay their attack: meet it on its way in, and the longer blade gets there first.', attack: { windup: 0.3, active: 0.16, recovery: 0.5, damageMult: 2.8, staggerMult: 3.0, range: 3.4, arcDeg: 90, lunge: 0.8, cooldown: 12, heavy: true } }],
  ],
  axe: [
    ['kerf', { name: 'Kerf', cost: 4, ignoreDefense: 0.5, description: 'Cut a notch in their armor as you would in a trunk, and go on through it.', attack: { windup: 0.3, active: 0.14, recovery: 0.42, damageMult: 2.4, staggerMult: 2.4, range: 2.8, arcDeg: 60, lunge: 0.8, cooldown: 9, heavy: true } }],
    ['springboard', { name: 'Springboard', cost: 5, description: 'Up off one foot and down on them, axe first.', attack: { windup: 0.4, active: 0.14, recovery: 0.5, damageMult: 2.9, staggerMult: 2.8, range: 2.9, arcDeg: 70, lunge: 3.6, cooldown: 11, heavy: true } }],
  ],
  mace: [
    ['bowl_over', { name: 'Bowl Over', cost: 4.5, description: 'Run in behind the mace and knock them down like a pin. Staggers hard.', attack: { windup: 0.36, active: 0.16, recovery: 0.48, damageMult: 2.8, staggerMult: 3.6, range: 2.8, arcDeg: 80, lunge: 3.5, cooldown: 10, heavy: true } }],
    ['mortar', { name: 'Mortar', cost: 5.5, ignoreDefense: 0.4, description: 'High, slow and heavy, and it comes down through whatever they’re wearing.', attack: { windup: 0.6, active: 0.16, recovery: 0.55, damageMult: 3.8, staggerMult: 3.8, range: 2.8, arcDeg: 60, lunge: 1.0, cooldown: 15, heavy: true } }],
  ],
  dagger: [
    ['quillon', { name: 'Quillon', cost: 2.5, opening: 1.9, description: 'Catch their blow on the dagger’s cross, and answer it with the point before they’ve finished.', attack: { windup: 0.12, active: 0.1, recovery: 0.3, damageMult: 1.4, staggerMult: 1.4, range: 2.4, arcDeg: 60, lunge: 0.6, cooldown: 8 } }],
    ['rondel', { name: 'Rondel', cost: 2.5, description: 'Turn on your heel and put the point into everyone round you.', attack: { windup: 0.14, active: 0.16, recovery: 0.3, damageMult: 1.4, staggerMult: 1.2, range: 2.4, arcDeg: 360, cooldown: 9 } }],
  ],
  staff: [
    ['rammer', { name: 'Rammer', cost: 2.5, damageType: 'blunt', description: 'Drive the end of the staff home, as a gunner rams the charge. Breaks a guard. Blunt, and not a spell.', attack: { windup: 0.2, recovery: 0.36, damageMult: 1.1, staggerMult: 3.4, range: 2.8, arcDeg: 50, lunge: 1.0, guardBreak: true, cooldown: 8 } }],
    ['petard', { name: 'Petard', cost: 3.5, ignoreDefense: 0.6, description: 'A bolt that fastens where it strikes and goes off, as a petard blew a gate in: armor is no great matter to it.', attack: { windup: 0.4, active: 0.06, recovery: 0.36, damageMult: 1.8, staggerMult: 1.6, range: 20, arcDeg: 14, cooldown: 11, projectile: { kind: 'bolt', speed: 30, weapon: 'staff' } } }],
  ],
  bow: [
    ['blunt', { name: 'Blunt', cost: 3, damageType: 'blunt', description: 'An arrow with no point, for birds: it knocks the wind out of whatever it hits. Staggers hard.', attack: { windup: 0.36, active: 0.06, recovery: 0.34, damageMult: 1.6, staggerMult: 3.6, range: 22, arcDeg: 14, cooldown: 8, heavy: true, projectile: { kind: 'arrow', speed: 40, weapon: 'bow' } } }],
    ['broadhead', { name: 'Broadhead', cost: 4.5, damageType: 'slash', description: 'A wide, sharp head that cuts rather than pierces, for what wears no mail.', attack: { windup: 0.7, active: 0.06, recovery: 0.42, damageMult: 3.0, staggerMult: 1.8, range: 26, arcDeg: 10, cooldown: 12, heavy: true, projectile: { kind: 'arrow', speed: 50, weapon: 'bow' } } }],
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
}
export const NO_HABITS: HabitEffects = { staminaCost: 0, attackSpeed: 0, stagger: 0, damage: 0, critChance: 0, ignoreDefense: 0, cooldown: 0 };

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
  bow: [[{ critChance: 0.04 }, CHEAPER], [{ attackSpeed: 0.06 }, SOONER]],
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
  const id = choices?.[lesson.family]?.[String(lesson.level)];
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
    bar.slice(0, SKILL_BAR_SIZE).forEach((v, i) => {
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
