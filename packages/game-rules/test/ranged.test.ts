/** Bows shoot arrows and staves cast bolts (playtest 3 Dec). */
import { describe, expect, it } from 'vitest';
import { ATTACKS, PlayerCombat, rangedAttackFor, rangedOf } from '../src';

const weapon = { damage: 20, attackSpeed: 1, stagger: 12, staminaCostMultiplier: 1, critChance: 0.05 };

describe('ranged attacks', () => {
  it('turns light and heavy into a shot and a drawn shot with a bow, a bolt and a blast with a staff', () => {
    expect(rangedOf('bow')).toBe('bow');
    expect(rangedOf('staff')).toBe('staff');
    expect(rangedOf('longsword')).toBeNull();
    expect(rangedAttackFor('light', 'bow')).toBe('shot');
    expect(rangedAttackFor('heavy', 'bow')).toBe('power_shot');
    expect(rangedAttackFor('light', 'staff')).toBe('bolt');
    expect(rangedAttackFor('heavy', 'staff')).toBe('blast');
    expect(rangedAttackFor('dodge', 'bow')).toBeNull();
    for (const id of ['shot', 'power_shot', 'bolt', 'blast'] as const) {
      expect(ATTACKS[id].projectile, id).toBeTruthy();
      expect(ATTACKS[id].range, id).toBeGreaterThan(ATTACKS.heavy.range * 5);
    }
  });

  it('shoots instead of swinging, with no combo, and swings as before without a ranged weapon', () => {
    const c = new PlayerCombat();
    expect(c.request('light', { weapon, ranged: 'bow' })).toBe('started');
    expect(c.attack?.id).toBe('shot');
    expect(c.attack?.comboNext).toBeUndefined();
    const m = new PlayerCombat();
    m.request('light', { weapon });
    expect(m.attack?.id).toBe('light1');
    const s = new PlayerCombat();
    s.request('heavy', { weapon, ranged: 'staff' });
    expect(s.attack?.id).toBe('blast');
  });
});
