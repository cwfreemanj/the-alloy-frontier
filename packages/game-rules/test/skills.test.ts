import { describe, expect, it } from 'vitest';
import {
  ATTACKS,
  CHOICE_FEE,
  CHOICE_LEVELS,
  HABITS,
  HABIT_LEVELS,
  PlayerCombat,
  SKILLS,
  SKILL_IDS,
  SKILL_LEVELS,
  STAMINA_CONFIG,
  WEAPON_FAMILIES,
  WEAPON_MASTERY_MAX,
  ELEMENT,
  RENAMED_SKILLS,
  mostExtraTargets,
  spreadExtent,
  targetsOf,
  checkChoice,
  chosenOption,
  cooldownAt,
  fillSkillBar,
  habitText,
  habitsAt,
  learnedSkills,
  leastCooldown,
  lessonsOf,
  nextLesson,
  normalizeSkillBar,
  skillsOf,
  targetMultiplier,
  validSkillBars,
  validWeaponChoices,
  type CombatContext,
  type SkillDef,
  type WeaponChoices,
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

  it('every weapon teaches three of its five, at the same levels, and every one is in the attacks with a cost and a cooldown', () => {
    expect(SKILL_IDS).toHaveLength(FAMILIES.length * 5);
    expect(Object.keys(SKILLS).sort()).toEqual([...SKILL_IDS].sort());
    for (const f of FAMILIES) expect(skillsOf(f).map((s) => s.unlockLevel)).toEqual([3, 6, 6, 12, 12]);
    for (const f of FAMILIES) expect(learnedSkills({ [f]: { level: 30 } }).map((s) => s.unlockLevel)).toEqual([...SKILL_LEVELS]);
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

  it('every weapon can do more than one thing, however its skills are chosen: something for a guard, armor, a crowd, distance or a finish', () => {
    const way = (s: SkillDef) => [s.attack.guardBreak, !!s.finisher, !!s.opening, !!s.ignoreDefense, s.attack.arcDeg >= 180, Math.abs(s.attack.lunge) > 2, !!s.attack.projectile && s.attack.range > 30, s.attack.damageMult >= 3].map(Number).join('') + (s.damageType ?? '') + (s.attack.element ?? '') + (s.attack.spread?.kind ?? '');
    for (const f of FAMILIES) {
      const [, at6, at12] = lessonsOf(f).filter((l) => l.kind === 'skill');
      // The two of a choice do different jobs...
      for (const l of [at6, at12]) expect(way(l.options[0].skill!), `${f} ${l.level}`).not.toBe(way(l.options[1].skill!));
      // ...and each of the four sets a character can have does three.
      for (const a of at6.options)
        for (const b of at12.options) {
          const set = learnedSkills({ [f]: { level: 12 } }, { [f]: { 6: a.id, 12: b.id } });
          expect(set.map((s) => s.id)).toEqual([lessonsOf(f)[0].options[0].id, a.id, b.id]);
          expect(new Set(set.map(way)).size, `${f}: ${a.id} and ${b.id}`).toBe(3);
        }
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
      // Several: wide, a burst or a chain, or a reach far past a swing's without shooting (Earth Spike, Gust). A volley's arrows
      // may all land on one, so it's worth its arrows together, as for one enemy. Fire burns for its share again.
      const several = s.attack.arcDeg >= 180 || s.attack.spread?.kind === 'burst' || s.attack.spread?.kind === 'chain' || (!s.attack.projectile && s.attack.range >= 6);
      const dealt = s.attack.damageMult * (s.attack.spread?.kind === 'volley' ? s.attack.spread.targets : 1) * (s.attack.element === 'fire' ? 1 + ELEMENT.fire.share : 1);
      const worth = dealt / time(s.attack) / (plain[s.family] ?? melee);
      const moment = s.finisher?.multiplier ?? s.opening;
      const [least, most] = several ? [0.7, 1.2] : moment || s.attack.guardBreak ? [0.85, 1.2] : [1.1, 2];
      expect(worth, `${s.id} alone`).toBeGreaterThanOrEqual(least);
      expect(worth, `${s.id} alone`).toBeLessThanOrEqual(most);
      if (moment) {
        expect(worth * moment, `${s.id} at its moment`).toBeGreaterThanOrEqual(1.5);
        expect(worth * moment, `${s.id} at its moment`).toBeLessThanOrEqual(2.4);
      }
      // Stamina has to last a fight: a skill gets well over half of what a plain attack does with it, at its moment or on two enemies.
      const light = plain[s.family] ? (s.family === 'bow' ? ATTACKS.shot : ATTACKS.bolt) : null;
      const perStamina = light ? light.damageMult / STAMINA_CONFIG.costs.light : combo.reduce((n, a) => n + a.damageMult, 0) / (3 * STAMINA_CONFIG.costs.light);
      expect((dealt * (moment ?? (several ? 2 : 1))) / s.cost / perStamina, `${s.id} for its stamina`).toBeGreaterThanOrEqual(0.6);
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
    const g = ctx(['frost'], { ranged: 'staff', abilityCooldowns: { frost: 7 } });
    expect(c.request('frost', g)).toBe('started');
    expect(c.attack!.id).toBe('frost'); // a ring around you, though a staff shoots
    expect(c.cooldowns.frost).toBe(7);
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
    // Each says how much, in a share or a count (Triple Shot's arrows).
    for (const f of FAMILIES) for (const pair of HABITS[f]) for (const e of pair) expect(habitText(e)).toMatch(/\d/);
    expect(Math.max(...HABIT_LEVELS, ...SKILL_LEVELS)).toBeLessThanOrEqual(WEAPON_MASTERY_MAX);
  });

  it('are one of two at each level, the weapon’s own first, and never the same thing twice for one weapon', () => {
    for (const f of FAMILIES) {
      const ids = HABITS[f].flat().map((e) => Object.keys(e).join());
      expect(new Set(ids).size, f).toBe(4);
      // Taking the other at 9 swaps one effect for the other.
      const [own, other] = HABITS[f][0];
      const took = habitsAt(f, 9, { [f]: { 9: lessonsOf(f).find((l) => l.level === 9)!.options[1].id } });
      for (const [k, v] of Object.entries(other)) expect(took[k as keyof typeof took], `${f} ${k}`).toBe(v);
      for (const k of Object.keys(own)) expect(took[k as keyof typeof took], `${f} ${k}`).toBe(0);
    }
  });

  it('says what a weapon teaches next, both halves of a choice', () => {
    expect(nextLesson('bow', 1)).toEqual({ level: 3, name: 'Rain of Arrows' });
    expect(nextLesson('bow', 3)).toEqual({ level: 6, name: 'Fire Arrow or Ice Arrow' });
    expect(nextLesson('bow', 12)).toEqual({ level: 18, name: 'Triple Shot: Double Shot looses 3 arrows, and Thunder Arrow jumps 1 more or Skills are ready 12% sooner' });
    expect(nextLesson('bow', 6)).toEqual({ level: 9, name: '+4% chance of a critical hit or Attacks cost 10% less stamina' });
    expect(nextLesson('bow', 18)).toBeNull();
  });
});

describe('choices', () => {
  const longsword12: WeaponChoices = { longsword: { 6: 'thwart', 12: 'half_sword' } };

  it('every lesson after the first is one of two, at the same levels for every weapon', () => {
    for (const f of FAMILIES) {
      const ls = lessonsOf(f);
      expect(ls.map((l) => l.level)).toEqual([3, 6, 9, 12, 18]);
      expect(ls.map((l) => l.kind)).toEqual(['skill', 'skill', 'habit', 'skill', 'habit']);
      expect(ls.filter((l) => l.options.length === 2).map((l) => l.level)).toEqual([...CHOICE_LEVELS]);
      expect(new Set(ls.flatMap((l) => l.options.map((o) => o.id))).size).toBe(9);
    }
  });

  it('until a character chooses, they have the first of each two: the line everyone had before choices', () => {
    expect(learnedSkills({ longsword: { level: 12 } }).map((s) => s.id)).toEqual(['lunging_thrust', 'final_slash', 'moulinet']);
    expect(learnedSkills({ longsword: { level: 12 } }, {})).toEqual(learnedSkills({ longsword: { level: 12 } }));
    expect(habitsAt('longsword', 18, {})).toEqual(habitsAt('longsword', 18));
    // An id the game doesn't know (a renamed skill, an edited save) counts as no choice.
    expect(learnedSkills({ longsword: { level: 12 } }, { longsword: { 6: 'nope', 12: 'pestle' } }).map((s) => s.id)).toEqual(['lunging_thrust', 'final_slash', 'moulinet']);
  });

  it('a choice changes what is learned, and only once the mastery has reached it', () => {
    expect(learnedSkills({ longsword: { level: 12 } }, longsword12).map((s) => s.id)).toEqual(['lunging_thrust', 'thwart', 'half_sword']);
    expect(learnedSkills({ longsword: { level: 6 } }, longsword12).map((s) => s.id)).toEqual(['lunging_thrust', 'thwart']);
    expect(learnedSkills({ longsword: { level: 5 } }, longsword12).map((s) => s.id)).toEqual(['lunging_thrust']);
    // The longsword's own 18 is skills sooner; its other is harder.
    expect(cooldownAt('final_slash', 15, 'longsword', 18)).toBe(13.2);
    expect(cooldownAt('final_slash', 15, 'longsword', 18, { longsword: { 18: 'longsword.damage' } })).toBe(15);
    expect(habitsAt('longsword', 18, { longsword: { 18: 'longsword.damage' } }).damage).toBe(0.05);
  });

  it('is checked: a weapon, a level with two, mastery that has reached it, one of the two, and not the one taken', () => {
    const m = { longsword: { level: 6 } };
    expect(checkChoice(m, undefined, 'spoon', 6, 'thwart')).toMatchObject({ ok: false, error: 'unknown_weapon' });
    expect(checkChoice(m, undefined, 'constructor', 6, 'thwart')).toMatchObject({ ok: false, error: 'unknown_weapon' });
    expect(checkChoice(m, undefined, 'longsword', 3, 'lunging_thrust')).toMatchObject({ ok: false, error: 'no_choice' });
    expect(checkChoice(m, undefined, 'longsword', 7, 'thwart')).toMatchObject({ ok: false, error: 'no_choice' });
    expect(checkChoice(m, undefined, 'longsword', 6, 'pestle')).toMatchObject({ ok: false, error: 'unknown_choice' });
    expect(checkChoice(m, undefined, 'longsword', 12, 'half_sword')).toMatchObject({ ok: false, error: 'level_too_low' });
    // The first choice is free, whichever is taken; a change after costs the fee.
    expect(checkChoice(m, undefined, 'longsword', 6, 'thwart')).toMatchObject({ ok: true, fee: 0, from: { id: 'final_slash' }, to: { id: 'thwart' } });
    expect(checkChoice(m, undefined, 'longsword', 6, 'final_slash')).toMatchObject({ ok: true, fee: 0, from: { id: 'final_slash' }, to: { id: 'final_slash' } });
    expect(checkChoice(m, { longsword: { 6: 'thwart' } }, 'longsword', 6, 'thwart')).toMatchObject({ ok: false, error: 'already_chosen' });
    expect(checkChoice(m, { longsword: { 6: 'thwart' } }, 'longsword', 6, 'final_slash')).toMatchObject({ ok: true, fee: CHOICE_FEE, from: { id: 'thwart' } });
    expect(CHOICE_FEE).toBeGreaterThan(0);
  });

  it('a guest may have chosen any habits: their skills wait the least any choice could give', () => {
    for (const f of FAMILIES) {
      const best = Math.min(...[0, 1].flatMap((a) => [0, 1].map((b) => {
        const [h9, h18] = lessonsOf(f).filter((l) => l.kind === 'habit');
        return cooldownAt(skillsOf(f)[0].id, 10, f, 30, { [f]: { 9: h9.options[a].id, 18: h18.options[b].id } });
      })));
      expect(leastCooldown(skillsOf(f)[0].id, 10, f), f).toBe(best);
      expect(best, f).toBe(8.8); // every weapon has "skills ready 12% sooner" at 9 or 18
    }
    expect(leastCooldown('guardbreaker', 8, 'longsword')).toBe(8);
  });

  it('the one in effect is the first until a choice is made', () => {
    const l = lessonsOf('mace').find((x) => x.level === 12)!;
    expect(chosenOption(l, undefined).id).toBe('pestle');
    expect(chosenOption(l, { mace: { 12: 'mortar' } }).id).toBe('mortar');
    expect(l.options.map((o) => o.name)).toEqual(['Last Rites', 'Overhead Smash']);
  });

  it('are saved by weapon and level', () => {
    expect(validWeaponChoices(undefined)).toBe(true);
    expect(validWeaponChoices({})).toBe(true);
    expect(validWeaponChoices({ mace: { 12: 'mortar', 9: 'mace.staminaCost' }, spear: { 6: 'x' } })).toBe(true);
    const many = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [String(i + 1), 'x']));
    for (const bad of [null, [], 'x', { mace: 'mortar' }, { mace: [] }, { mace: { twelve: 'mortar' } }, { mace: { 12: 5 } }, { mace: { 12: '' } }, { mace: { 12: 'x'.repeat(41) } }, { mace: many }, { ['x'.repeat(17)]: {} }])
      expect(validWeaponChoices(bad), JSON.stringify(bad)).toBe(false);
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

describe('skills that hit several, and the bow and staff before 10 Dec (Neal’s combat pass)', () => {
  it('hit as many as they say: a volley and a chain one more with Triple Shot, a burst not', () => {
    expect(targetsOf(ATTACKS.fire_arrow)).toBe(1);
    expect(targetsOf(ATTACKS.double_shot)).toBe(2);
    expect(targetsOf(ATTACKS.double_shot, 1)).toBe(3);
    expect(targetsOf(ATTACKS.thunder_arrow, 1)).toBe(4);
    expect(targetsOf(ATTACKS.rain_of_arrows, 1)).toBe(8);
    expect(spreadExtent(ATTACKS.fireball)).toBe(2.5);
    expect(spreadExtent(ATTACKS.chain_lightning)).toBe(18); // three jumps of 6 m
    expect(spreadExtent(ATTACKS.double_shot)).toBe(0);
    expect(mostExtraTargets('bow')).toBe(1);
    expect(mostExtraTargets('mace')).toBe(0);
  });

  it('reads a save that names an old bow or staff skill, on a key or as a choice, as the new one in its place', () => {
    expect(RENAMED_SKILLS.bodkin).toBe('fire_arrow');
    expect(learnedSkills({ bow: { level: 12 } }, { bow: { 6: 'blunt', 12: 'broadhead' } }).map((s) => s.id)).toEqual(['rain_of_arrows', 'ice_arrow', 'double_shot']);
    expect(normalizeSkillBar(['parting_shot', 'blunt', null, 'clout'], ['rain_of_arrows', 'ice_arrow', 'thunder_arrow'])).toEqual(['rain_of_arrows', 'ice_arrow', null, 'thunder_arrow']);
    expect(learnedSkills({ staff: { level: 12 } }, { staff: { 6: 'rammer', 12: 'petard' } }).map((s) => s.id)).toEqual(['fireball', 'earth_spike', 'gust']);
  });
});
