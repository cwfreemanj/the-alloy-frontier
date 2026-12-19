/**
 * The first quest's "Quest complete" screen (18 Dec 2026): its weapon mastery is that of the weapon shown to Orla, so a
 * player who finished with a bow or a staff sees that, not always the longsword's.
 */
import { describe, expect, it } from 'vitest';
import { createProgression, weaponXpToNext } from '@alloy/game-rules';
import type { ItemInstance } from '@alloy/item-gen';
import { summaryMastery } from '../src/ui/Panels';

/** Only the family matters here. */
const piece = (family: string) => ({ family }) as unknown as ItemInstance;

describe('the quest summary’s weapon mastery', () => {
  it('is the recorded weapon’s, even with another in hand', () => {
    const p = createProgression();
    p.weaponMastery.longsword = { level: 2, xp: 30 };
    p.weaponMastery.bow = { level: 3, xp: 12.6 };
    expect(summaryMastery(piece('bow'), 'longsword', p)).toEqual({ label: 'Bow mastery', level: 3, xp: 13, toNext: weaponXpToNext(3) });
  });

  it('counts a family never used as level 1, and names each family plainly', () => {
    const p = createProgression();
    expect(summaryMastery(piece('staff'), null, p)).toEqual({ label: 'Staff mastery', level: 1, xp: 0, toNext: weaponXpToNext(1) });
    expect(summaryMastery(piece('shortsword'), null, p).label).toBe('Short sword mastery');
  });

  it('falls back to the weapon in hand when the record isn’t a weapon, then to the longsword', () => {
    const p = createProgression();
    p.weaponMastery.axe = { level: 4, xp: 5 };
    expect(summaryMastery(piece('tool'), 'axe', p).label).toBe('Axe mastery');
    expect(summaryMastery(null, 'axe', p).level).toBe(4);
    expect(summaryMastery(null, null, p)).toEqual({ label: 'Longsword mastery', level: 1, xp: 0, toNext: weaponXpToNext(1) });
  });
});
