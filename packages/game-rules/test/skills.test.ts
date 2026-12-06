import { describe, expect, it } from 'vitest';
import {
  ATTACKS,
  HABITS,
  HABIT_LEVELS,
  PlayerCombat,
  SKILLS,
  SKILL_IDS,
  SKILL_LEVELS,
  STAMINA_CONFIG,
  WEAPON_FAMILIES,
  WEAPON_MASTERY_MAX,
  fillSkillBar,
  habitText,
  habitsAt,
  learnedSkills,
  nextLesson,
  normalizeSkillBar,
  skillsOf,
  targetMultiplier,
  validSkillBars,
  type CombatContext,
} from '../src';
import type { WeaponFamily } from '@alloy/item-gen';

const ctx = (abilities: string[] = [], more: Partial<CombatContext> = {}): CombatContext => ({ weapon: { damage: 10, attackSpeed: 1, stagger: 10, staminaCostMultiplier: 1, critChance: 0 }, abilities, ...more });
const FAMILIES = Object.keys(WEAPON_FAMILIES) as WeaponFamily[];
const enemy = (state: string, health = 90) => ({ state, health, def: { maxHealth: 100 } });

describe('skills', () => {
  it('unlock at their weapon mastery milestone', () => {
    expect(learnedSkills({ longsword: { level: 1 } })).toEqual([]);
    expect(learnedSkills({ longsword: { level: 3 } }).map((s) => s.id)).toEqual(['lunging_thrust']);
    expect(learnedSkills({ longsword: { level: 6 } }).map((s) => s.id)).toEqual(['lunging_thrust', 'final_slash']);
    expect(learnedSkills({ mace: { level: 30 } }).map((s) => s.id)).toEqual(['stave_in', 'knell', 'pestle']);
  });

  it('every weapon teaches three, at the same levels, and every one is in the attacks with a cost and a cooldown', () => {
    expect(SKILL_IDS).toHaveLength(FAMILIES.length * 3);
    expect(Object.keys(SKILLS).sort()).toEqual([...SKILL_IDS].sort());
    for (const f of FAMILIES) expect(skillsOf(f).map((s) => s.unlockLevel)).toEqual([...SKILL_LEVELS]);
    for (const s of Object.values(SKILLS)) {
      const a = ATTACKS[s.id];
      expect(a.id).toBe(s.id);
      expect(a.name).toBe(s.name);
      expect(a.cooldown).toBeGreaterThanOrEqual(6);
      expect(STAMINA_CONFIG.costs[a.stamina]).toBe(s.cost);
      expect(s.cost).toBeGreaterThan(STAMINA_CONFIG.costs.light);
      // A skill of a bow or staff that shoots, shoots with it.
      if (a.projectile) expect(a.projectile.weapon).toBe(s.family);
    }
  });

  it('every weapon can do more than one thing: something for a guard, armor, a crowd, distance or a finish', () => {
    for (const f of FAMILIES) {
      const ways = skillsOf(f).map((s) => [s.attack.guardBreak, !!s.finisher, !!s.opening, !!s.ignoreDefense, s.attack.arcDeg >= 180, Math.abs(s.attack.lunge) > 2, !!s.attack.projectile && s.attack.range > 30, s.attack.damageMult >= 3].map(Number).join('') + (s.damageType ?? ''));
      expect(new Set(ways).size, f).toBe(3);
    }
  });

  it('every skill is worth its key: what it does for the time it takes, against the same weapon’s plain attacks', () => {
    // An attack's time up to where a light attack may follow it: half its recovery.
    const time = (a: { windup: number; active: number; recovery: number }) => a.windup + a.active + a.recovery / 2;
    const combo = [ATTACKS.light1, ATTACKS.light2, ATTACKS.light3];
    const plain: Partial<Record<WeaponFamily, number>> = { bow: ATTACKS.shot.damageMult / time(ATTACKS.shot), staff: ATTACKS.bolt.damageMult / time(ATTACKS.bolt) };
    // Light I and II are cut short by the next; Light III isn't.
    const melee = combo.reduce((n, a) => n + a.damageMult, 0) / (combo[0].windup + combo[0].active + combo[1].windup + combo[1].active + time(combo[2]));
    for (const s of Object.values(SKILLS)) {
      const worth = s.attack.damageMult / time(s.attack) / (plain[s.family] ?? melee);
      const moment = s.finisher?.multiplier ?? s.opening;
      const [least, most] = s.attack.arcDeg >= 180 ? [0.7, 1.2] : moment || s.attack.guardBreak ? [0.85, 1.2] : [1.1, 2];
      expect(worth, `${s.id} alone`).toBeGreaterThanOrEqual(least);
      expect(worth, `${s.id} alone`).toBeLessThanOrEqual(most);
      if (moment) {
        expect(worth * moment, `${s.id} at its moment`).toBeGreaterThanOrEqual(1.5);
        expect(worth * moment, `${s.id} at its moment`).toBeLessThanOrEqual(2.4);
      }
      // Stamina has to last a fight: a skill gets well over half of what a plain attack does with it, at its moment or on two enemies.
      const light = plain[s.family] ? (s.family === 'bow' ? ATTACKS.shot : ATTACKS.bolt) : null;
      const perStamina = light ? light.damageMult / STAMINA_CONFIG.costs.light : combo.reduce((n, a) => n + a.damageMult, 0) / (3 * STAMINA_CONFIG.costs.light);
      expect((s.attack.damageMult * (moment ?? (s.attack.arcDeg >= 180 ? 2 : 1))) / s.cost / perStamina, `${s.id} for its stamina`).toBeGreaterThanOrEqual(0.6);
    }
  });

  it('can only be used when granted, and not again during the cooldown', () => {
    const c = new PlayerCombat(200);
    expect(c.request('lunging_thrust', ctx())).toBe('unavailable');
    expect(c.request('pestle', ctx(['lunging_thrust']))).toBe('unavailable');
    expect(c.request('lunging_thrust', ctx(['lunging_thrust']))).toBe('started');
    for (let i = 0; i < 40; i++) c.update(0.05, ctx(['lunging_thrust']), { sprinting: false });
    expect(c.phase).toBe('idle');
    expect(c.request('lunging_thrust', ctx(['lunging_thrust']))).toBe('cooldown');
  });

  it('takes the shorter cooldown of a weapon’s habits', () => {
    const c = new PlayerCombat(200);
    const g = ctx(['besom'], { ranged: 'staff', abilityCooldowns: { besom: 7 } });
    expect(c.request('besom', g)).toBe('started');
    expect(c.attack!.id).toBe('besom'); // a swing, though a staff shoots
    expect(c.cooldowns.besom).toBe(7);
  });

  it('a finisher hits harder on staggered or badly wounded enemies, a riposte on one that is attacking', () => {
    expect(targetMultiplier('final_slash', enemy('chase'))).toBe(1);
    expect(targetMultiplier('final_slash', enemy('stagger'))).toBe(1.7);
    expect(targetMultiplier('final_slash', enemy('chase', 20))).toBe(1.7);
    expect(targetMultiplier('riposte', enemy('chase', 10))).toBe(1);
    for (const state of ['telegraph', 'attack', 'recover']) expect(targetMultiplier('riposte', enemy(state))).toBe(1.8);
    expect(targetMultiplier('light1', enemy('stagger', 10))).toBe(1);
  });
});

describe('habits', () => {
  it('come at mastery 9 and 18, add up, and belong to one weapon', () => {
    expect(habitsAt('greatsword', 8)).toEqual(habitsAt(null, 30));
    expect(habitsAt('greatsword', 9)).toMatchObject({ stagger: 0.2, damage: 0 });
    expect(habitsAt('greatsword', 18)).toMatchObject({ stagger: 0.2, damage: 0.05 });
    for (const f of FAMILIES) for (const e of HABITS[f]) expect(habitText(e)).toMatch(/\d+%/);
    expect(Math.max(...HABIT_LEVELS, ...SKILL_LEVELS)).toBeLessThanOrEqual(WEAPON_MASTERY_MAX);
  });

  it('says what a weapon teaches next', () => {
    expect(nextLesson('bow', 1)).toEqual({ level: 3, name: 'Parting Shot' });
    expect(nextLesson('bow', 6)).toEqual({ level: 9, name: '+4% chance of a critical hit' });
    expect(nextLesson('bow', 18)).toBeNull();
  });
});

describe('the skill bar', () => {
  it('keeps to learned skills, without duplicates', () => {
    expect(normalizeSkillBar(['final_slash', 'lunging_thrust', 'lunging_thrust', 'nope', 'x'], ['lunging_thrust'])).toEqual([null, 'lunging_thrust', null, null]);
    expect(normalizeSkillBar(undefined, [])).toEqual([null, null, null, null]);
  });

  it('puts what is learned on the free keys, once', () => {
    expect(fillSkillBar([null, 'b', null, null], ['a', 'b', 'c'])).toEqual(['a', 'b', 'c', null]);
    expect(fillSkillBar(['a', 'b', 'c', 'd'], ['e'])).toEqual(['a', 'b', 'c', 'd']);
  });

  it('is saved as a bar for each weapon', () => {
    expect(validSkillBars(undefined)).toBe(true);
    expect(validSkillBars({ mace: ['knell', null], bow: [] })).toBe(true);
    for (const bad of [null, [], 'x', { mace: 'knell' }, { mace: [1] }, { mace: ['a', 'b', 'c', 'd', 'e'] }]) expect(validSkillBars(bad)).toBe(false);
  });
});
