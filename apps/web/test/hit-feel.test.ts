/** How hits feel (apps/web/src/fx/hitFeel.ts): heavier and bigger hits stop and shake more, within limits. */
import { describe, expect, it } from 'vitest';
import { MAX_STOP, REDUCED_SHAKE, WEAPON_WEIGHT, shakeFor, strikeFeel, struckFeel } from '../src/fx/hitFeel';

const hit = (o: Partial<Parameters<typeof strikeFeel>[0]> = {}) => strikeFeel({ family: 'longsword', heavy: false, ...o });

describe('hit feel', () => {
  it('a skill lands harder than a plain blow of the same weapon (Neal’s combat pass, 10 Dec 2026)', () => {
    for (const ranged of [false, true]) {
      const plain = strikeFeel({ family: 'mace', heavy: false, ranged });
      const skill = strikeFeel({ family: 'mace', heavy: false, ranged, skill: true });
      expect(skill.stop).toBeGreaterThan(plain.stop);
      expect(skill.shake).toBeGreaterThan(plain.shake);
      expect(skill.stop).toBeLessThanOrEqual(MAX_STOP);
    }
  });

  it('heavier weapons land harder: a longer freeze and more shake', () => {
    const dagger = hit({ family: 'dagger' });
    const sword = hit({ family: 'longsword' });
    const great = hit({ family: 'greatsword' });
    expect(dagger.stop).toBeLessThan(sword.stop);
    expect(sword.stop).toBeLessThan(great.stop);
    expect(dagger.shake).toBeLessThan(sword.shake);
    expect(sword.shake).toBeLessThan(great.shake);
    for (const w of Object.values(WEAPON_WEIGHT)) expect(w).toBeGreaterThan(0);
    // A weapon the table doesn't know lands like a longsword (never NaN, which would stop hit-stop for good).
    expect(hit({ family: 'spear' as never })).toEqual(sword);
  });

  it('a heavy attack, a crit and a stagger each add; a kill lingers; a guarded hit or a shot is softer', () => {
    const base = hit();
    expect(hit({ heavy: true }).stop).toBeGreaterThan(base.stop);
    expect(hit({ heavy: true }).shake).toBeGreaterThan(base.shake);
    expect(hit({ crit: true }).stop).toBeGreaterThan(base.stop);
    expect(hit({ staggered: true }).stop).toBeGreaterThan(base.stop);
    expect(hit({ family: 'dagger', killed: true }).stop).toBeGreaterThanOrEqual(0.1);
    expect(hit({ guarded: true }).stop).toBeLessThan(base.stop);
    expect(hit({ guarded: true }).shake).toBeLessThan(base.shake);
    expect(hit({ family: 'bow', ranged: true }).stop).toBeLessThan(hit({ family: 'bow' }).stop);
  });

  it('stays within limits: never a stutter-length freeze, never nothing', () => {
    const most = hit({ family: 'greatsword', heavy: true, crit: true, staggered: true, killed: true });
    expect(most.stop).toBeLessThanOrEqual(MAX_STOP);
    expect(most.shake).toBeLessThanOrEqual(0.45);
    const least = hit({ family: 'bow', ranged: true, guarded: true });
    expect(least.stop).toBeGreaterThanOrEqual(0.02);
  });

  it('being hit: a dodge is nothing, a block is soft, a heavy hit freezes a moment, a killing blow most', () => {
    expect(struckFeel({ heavy: true, blocked: false, dodged: true })).toEqual({ stop: 0, shake: 0 });
    const light = struckFeel({ heavy: false, blocked: false, dodged: false });
    const heavy = struckFeel({ heavy: true, blocked: false, dodged: false });
    const blocked = struckFeel({ heavy: true, blocked: true, dodged: false });
    expect(light.stop).toBe(0);
    expect(heavy.stop).toBeGreaterThan(0);
    expect(heavy.shake).toBeGreaterThan(light.shake);
    expect(blocked.shake).toBeLessThan(heavy.shake);
    const killed = struckFeel({ heavy: true, blocked: false, dodged: false, killed: true });
    expect(killed.stop).toBeGreaterThan(heavy.stop);
    expect(killed.stop).toBeLessThanOrEqual(MAX_STOP);
  });

  it('"Reduce camera shake" keeps a quarter of it', () => {
    expect(shakeFor(0.4, false)).toBe(0.4);
    expect(shakeFor(0.4, true)).toBeCloseTo(0.4 * REDUCED_SHAKE);
  });
});
