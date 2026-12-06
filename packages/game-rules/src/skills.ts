/**
 * Weapon disciplines (docs/weapon-skills.md): using a weapon family raises its mastery, and the mastery teaches three
 * skills, used from that weapon's own skill bar (keys 1-4), and two small habits that always work with it in hand.
 *
 * What a skill is worth (tested in skills.test.ts): for the time it takes, one for a single enemy does clearly more damage
 * than plain attacks, one that waits for its moment about the same until that moment, and one that hits several about
 * the same to each.
 *
 * A skill is one row here: who may use it, what it costs, the attack itself (ATTACKS in combat.ts takes it from here) and
 * its extra rules. Nothing in this file may import a value from combat.ts or stamina.ts, which both read it.
 */
import type { DamageType, WeaponFamily } from '@alloy/item-gen';
import type { AttackDefinition } from './combat';

/** Every skill. The names are stand-ins for the creative director; what each word means is in docs/weapon-skills.md. */
export const SKILL_IDS = [
  // Longsword
  'lunging_thrust',
  'final_slash',
  'moulinet',
  // Short sword
  'beat',
  'slip_under',
  'riposte',
  // Greatsword
  'murder_stroke',
  'clear_the_ground',
  'felling_cut',
  // Axe
  'beard_hook',
  'hew',
  'kindling',
  // Mace
  'stave_in',
  'knell',
  'pestle',
  // Dagger
  'cutpurse',
  'in_the_gap',
  'misericorde',
  // Staff
  'besom',
  'linstock',
  'slow_match',
  // Bow
  'parting_shot',
  'bodkin',
  'clout',
] as const;
export type SkillAttackId = (typeof SKILL_IDS)[number];

/** Weapon mastery levels that teach a family's three skills, and its two habits. */
export const SKILL_LEVELS = [3, 6, 12] as const;
export const HABIT_LEVELS = [9, 18] as const;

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

/** Each family's three, in the order they're learned. */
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

export const SKILLS: Record<string, SkillDef> = Object.fromEntries(
  (Object.keys(ROWS) as WeaponFamily[]).flatMap((family) =>
    ROWS[family].map(([id, r], i): [string, SkillDef] => [id, { ...r, id, family, unlockLevel: SKILL_LEVELS[i], attack: { active: 0.12, lunge: 0, guardBreak: false, heavy: false, ...r.attack } }]),
  ),
);

export const SKILL_BAR_SIZE = 4;
export const isSkill = (id: string): id is SkillAttackId => Object.prototype.hasOwnProperty.call(SKILLS, id);
/** A family's skills, in the order they're learned. */
export const skillsOf = (family: WeaponFamily): SkillDef[] => ROWS[family].map(([id]) => SKILLS[id]);

/** The skills' part of ATTACKS (combat.ts) and of the stamina costs (stamina.ts). */
export const SKILL_ATTACKS = Object.fromEntries(Object.values(SKILLS).map((s) => [s.id, { ...s.attack, id: s.id, name: s.name, stamina: s.id }])) as Record<SkillAttackId, AttackDefinition>;
export const SKILL_COSTS = Object.fromEntries(Object.values(SKILLS).map((s) => [s.id, s.cost])) as Record<SkillAttackId, number>;

type Masteries = Partial<Record<WeaponFamily, { level: number }>>;

/** Skills a character has learned, from their weapon masteries. */
export function learnedSkills(mastery: Masteries): SkillDef[] {
  return Object.values(SKILLS).filter((s) => (mastery[s.family]?.level ?? 1) >= s.unlockLevel);
}

// ---------------------------------------------------------------- what a skill does to the one it hits

/** An enemy's brain, as far as the rules below look at it. */
export interface SkillTarget {
  state: string;
  health: number;
  def: { maxHealth: number };
}
/** In an attack, or just out of one: from its first tell until it has recovered. */
const ATTACKING = ['telegraph', 'attack', 'recover'];

/** How much harder an attack hits this target for the state it's in (1 for anything but a skill that cares). */
export function targetMultiplier(attackId: string, target: SkillTarget): number {
  const s = SKILLS[attackId];
  let m = 1;
  if (s?.finisher && (target.state === 'stagger' || target.health / target.def.maxHealth < s.finisher.belowHealth)) m *= s.finisher.multiplier;
  if (s?.opening && ATTACKING.includes(target.state)) m *= s.opening;
  return m;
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

/** Two a family, at HABIT_LEVELS: one effect each. Stand-in numbers for the creative director. */
export const HABITS: Record<WeaponFamily, [Partial<HabitEffects>, Partial<HabitEffects>]> = {
  longsword: [{ staminaCost: 0.1 }, { cooldown: 0.12 }],
  shortsword: [{ attackSpeed: 0.06 }, { critChance: 0.04 }],
  greatsword: [{ stagger: 0.2 }, { damage: 0.05 }],
  axe: [{ damage: 0.05 }, { stagger: 0.2 }],
  mace: [{ ignoreDefense: 0.12 }, { stagger: 0.2 }],
  dagger: [{ critChance: 0.05 }, { ignoreDefense: 0.12 }],
  staff: [{ cooldown: 0.12 }, { damage: 0.05 }],
  bow: [{ critChance: 0.04 }, { attackSpeed: 0.06 }],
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

/** What a family's habits give at this mastery. */
export function habitsAt(family: WeaponFamily | null, level: number): HabitEffects {
  const out = { ...NO_HABITS };
  if (!family) return out;
  HABITS[family].forEach((e, i) => {
    if (level < HABIT_LEVELS[i]) return;
    for (const k of Object.keys(e) as Array<keyof HabitEffects>) out[k] += e[k]!;
  });
  return out;
}

/** An attack's wait with a weapon's habits at this mastery: a skill's is shorter (seconds, to a tenth). */
export function cooldownAt(attackId: string, cooldown: number, family: WeaponFamily | null, level: number): number {
  return isSkill(attackId) ? Math.round(cooldown * (1 - habitsAt(family, level).cooldown) * 10) / 10 : cooldown;
}

/** What mastery of a family teaches next after `level` (null when there's nothing left). */
export function nextLesson(family: WeaponFamily, level: number): { level: number; name: string } | null {
  const all = [...skillsOf(family).map((s) => ({ level: s.unlockLevel, name: s.name })), ...HABITS[family].map((e, i) => ({ level: HABIT_LEVELS[i] as number, name: habitText(e) }))];
  return all.filter((x) => x.level > level).sort((a, b) => a.level - b.level)[0] ?? null;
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
