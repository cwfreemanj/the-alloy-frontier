/** Choosing between two weapon lessons (docs/weapon-skills.md, section 2), in the character and in its save. */
import { describe, expect, it } from 'vitest';
import { CHOICE_FEE } from '@alloy/game-rules';
import { deserialize, serialize } from '@alloy/save';
import { Session, applyAction, characterStats, newSessionData, playerHit, type SessionEvent } from '../src';

/** A new character with Orla's training sword in hand, at this longsword mastery. */
function swordsman(level: number, coins = 0): Session {
  const s = new Session(newSessionData(1000));
  s.grantStarterWeapon();
  s.data.progression.weaponMastery.longsword = { level, xp: 0 };
  s.data.inventory = { ...s.data.inventory, coins };
  return s;
}
const choose = (s: Session, level: number, pick: string, family = 'longsword') => applyAction(s, { k: 'weaponChoice', family, level, pick }, { pos: null });
const toasts = (events: SessionEvent[]) => events.flatMap((e) => (e.type === 'toast' ? [e.text] : []));

describe('weapon choices in the session', () => {
  it('a character who hasn’t chosen keeps the line everyone had before choices', () => {
    const s = swordsman(18);
    expect(s.learnedSkills().map((x) => x.id)).toEqual(['lunging_thrust', 'final_slash', 'moulinet']);
    expect(s.skillBar).toEqual(['lunging_thrust', 'final_slash', 'moulinet', null]);
    expect(s.habits()).toMatchObject({ staminaCost: 0.1, cooldown: 0.12, attackSpeed: 0, damage: 0 });
  });

  it('reaching a choice says what the other one is', () => {
    const s = swordsman(5);
    const events: SessionEvent[] = [];
    s.on((e) => events.push(e));
    while (s.weaponLevel < 6) s.gainWeaponXp(50);
    expect(events).toContainEqual({ type: 'skill_learned', skill: 'final_slash' });
    expect(toasts(events).join('\n')).toContain('Longsword 6: Final Slash. Or Thwart instead');
    events.length = 0;
    while (s.weaponLevel < 9) s.gainWeaponXp(50);
    expect(toasts(events).join('\n')).toContain('Longsword 9, a new passive: attacks cost 10% less stamina. Or attacks are 6% faster instead');
  });

  it('the first choice is free, takes the other one’s key, and the server’s hit check follows it', () => {
    const s = swordsman(6);
    expect(playerHit(s, 'thwart', () => 0.5)).toBeNull(); // not chosen
    expect(playerHit(s, 'final_slash', () => 0.5)).not.toBeNull();
    const r = choose(s, 6, 'thwart');
    expect(r.ok).toBe(true);
    expect(toasts(r.events)).toEqual(['Longsword 6: Thwart, in place of Final Slash (key 2).']);
    expect(s.data.inventory.coins).toBe(0);
    expect(s.data.progression.weaponChoices).toEqual({ longsword: { 6: 'thwart' } });
    expect(s.skillBar).toEqual(['lunging_thrust', 'thwart', null, null]);
    expect(s.usableSkills()).toEqual(['lunging_thrust', 'thwart']);
    expect(playerHit(s, 'final_slash', () => 0.5)).toBeNull();
    expect(playerHit(s, 'thwart', () => 0.5)).not.toBeNull();
    expect(applyAction(s, { k: 'skillbar', slot: 3, skill: 'final_slash' }, { pos: null })).toMatchObject({ ok: false, error: 'not_learned' });
  });

  it('changing a choice costs coins, and needs them', () => {
    const s = swordsman(6);
    expect(choose(s, 6, 'thwart').ok).toBe(true);
    expect(choose(s, 6, 'thwart')).toMatchObject({ ok: false, error: 'already_chosen' });
    expect(choose(s, 6, 'final_slash')).toMatchObject({ ok: false, error: 'coins' });
    s.data.inventory = { ...s.data.inventory, coins: CHOICE_FEE + 5 };
    const r = choose(s, 6, 'final_slash');
    expect(r.ok).toBe(true);
    expect(r.events.map((e) => e.type)).toEqual(expect.arrayContaining(['skillbar', 'inventory', 'stats', 'toast']));
    expect(toasts(r.events)).toEqual([`Longsword 6: Final Slash, in place of Thwart (key 2) · ${CHOICE_FEE} coins.`]);
    expect(s.data.inventory.coins).toBe(5);
    expect(s.skillBar).toEqual(['lunging_thrust', 'final_slash', null, null]);
  });

  it('a skill that was off the bar comes back on the first free key', () => {
    const s = swordsman(12);
    s.setSkillBar(1, null); // Final Slash off
    s.setSkillBar(0, 'moulinet');
    expect(s.skillBar).toEqual(['moulinet', null, null, null]); // Lunging Thrust went where Full Circle was, then off with it
    expect(choose(s, 6, 'thwart').ok).toBe(true);
    expect(s.skillBar).toEqual(['moulinet', 'thwart', null, null]);
    expect(choose(s, 12, 'half_sword').ok).toBe(true);
    expect(s.skillBar).toEqual(['half_sword', 'thwart', null, null]);
  });

  it('is refused below its level, for another weapon’s option, and where there is nothing to choose', () => {
    const s = swordsman(8);
    expect(choose(s, 12, 'half_sword')).toMatchObject({ ok: false, error: 'level_too_low' });
    expect(choose(s, 6, 'mortar')).toMatchObject({ ok: false, error: 'unknown_choice' });
    expect(choose(s, 3, 'lunging_thrust')).toMatchObject({ ok: false, error: 'no_choice' });
    expect(choose(s, 6, 'thwart', 'mace')).toMatchObject({ ok: false, error: 'unknown_choice' });
    expect(choose(s, 6, 'bowl_over', 'mace')).toMatchObject({ ok: false, error: 'level_too_low' });
    expect(s.data.progression.weaponChoices).toBeUndefined();
  });

  it('a habit chosen shows in the character’s stats, with that weapon in hand', () => {
    const s = swordsman(18);
    const before = characterStats(s).weapon;
    expect(choose(s, 9, 'longsword.attackSpeed').ok).toBe(true);
    const after = characterStats(s).weapon;
    expect(after.attackSpeed).toBeCloseTo(before.attackSpeed * 1.06, 9);
    expect(after.staminaCostMultiplier).toBeCloseTo(before.staminaCostMultiplier / 0.9, 9);
    expect(s.cooldownOf('final_slash')).toBeCloseTo(13.2, 9);
    expect(choose(s, 18, 'longsword.damage').ok).toBe(true);
    expect(s.cooldownOf('final_slash')).toBe(15);
    expect(characterStats(s).damageBonus).toBeCloseTo(0.17 + 0.05 + s.bonuses().damageBonus, 9);
    // Another weapon's choices are its own: none of this with a mace.
    expect(s.data.progression.weaponChoices).toEqual({ longsword: { 9: 'longsword.attackSpeed', 18: 'longsword.damage' } });
  });
});

describe('weapon choices in the save', () => {
  it('a save from before choices loads, and keeps its line', () => {
    const s = swordsman(18);
    s.data.progression.skillBar = [null, 'final_slash', null, 'lunging_thrust']; // the one bar of even older saves
    const old = JSON.parse(serialize(s.data, 1000)) as { data: { progression: Record<string, unknown> } };
    expect('weaponChoices' in old.data.progression).toBe(false);
    const back = deserialize(serialize(s.data, 1000));
    expect(back.ok).toBe(true);
    const again = new Session(back.ok ? back.data : newSessionData(0));
    expect(again.learnedSkills().map((x) => x.id)).toEqual(['lunging_thrust', 'final_slash', 'moulinet']);
    expect(again.skillBar).toEqual(['moulinet', 'final_slash', null, 'lunging_thrust']);
    expect(again.habits()).toMatchObject({ staminaCost: 0.1, cooldown: 0.12 });
  });

  it('keeps the choices made, and refuses ones that aren’t well formed', () => {
    const s = swordsman(12);
    expect(choose(s, 12, 'half_sword').ok).toBe(true);
    const back = deserialize(serialize(s.data, 1000));
    expect(back.ok && new Session(back.data).learnedSkills().map((x) => x.id)).toEqual(['lunging_thrust', 'final_slash', 'half_sword']);
    (s.data.progression as { weaponChoices: unknown }).weaponChoices = { longsword: ['half_sword'] };
    expect(deserialize(serialize(s.data, 1000))).toMatchObject({ ok: false, reason: 'Weapon choices invalid' });
    // A choice the game doesn't know (a renamed skill) is kept in the save but counts as none.
    s.data.progression.weaponChoices = { longsword: { 12: 'gone' } };
    const odd = deserialize(serialize(s.data, 1000));
    expect(odd.ok && new Session(odd.data).learnedSkills().map((x) => x.id)).toEqual(['lunging_thrust', 'final_slash', 'moulinet']);
  });
});
