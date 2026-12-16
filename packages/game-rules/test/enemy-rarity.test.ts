import { describe, expect, it } from 'vitest';
import { ENEMIES, ENEMY_RARITIES, ENEMY_RARITY, canBeRare, rarityFromIndex, rarityIndex, rollEnemyRarity, scaledArchetype, withRarity } from '../src';

describe('rare enemies (enemyRarity.ts, 15 Dec 2026)', () => {
  it('rolls uncommon to mythic now and then, rarer ones less often, and mostly common', () => {
    const n = 200_000;
    const count = Object.fromEntries(ENEMY_RARITIES.map((r) => [r, 0])) as Record<string, number>;
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) count[rollEnemyRarity(rnd())]++;
    for (const r of ENEMY_RARITIES.slice(1)) expect(Math.abs(count[r] / n - ENEMY_RARITY[r].chance)).toBeLessThan(ENEMY_RARITY[r].chance * 0.25 + 0.0006);
    for (let i = 1; i < ENEMY_RARITIES.length - 1; i++) expect(count[ENEMY_RARITIES[i]]).toBeGreaterThan(count[ENEMY_RARITIES[i + 1]]);
    expect(count.common / n).toBeGreaterThan(0.8);
  });

  it('makes a rarer one stronger, bigger, rated higher and worth more, each step more than the last', () => {
    const base = scaledArchetype(ENEMIES.scavenger, 3);
    let prev = base;
    for (const r of ENEMY_RARITIES.slice(1)) {
      const d = withRarity(base, r);
      expect(d.rarity).toBe(r);
      expect(d.maxHealth).toBeGreaterThan(prev.maxHealth);
      expect(d.level).toBeGreaterThan(prev.level);
      expect(d.scale).toBeGreaterThan(prev.scale);
      expect(d.xp).toBeGreaterThan(prev.xp);
      expect(d.attacks[0].damage).toBeGreaterThanOrEqual(prev.attacks[0].damage);
      expect(d.attacks[0].range).toBeGreaterThan(prev.attacks[0].range);
      prev = d;
    }
    expect(withRarity(base, 'common')).toBe(base);
  });

  it('leaves the training post and the bosses that grow with the party as they are', () => {
    const bosses = Object.values(ENEMIES).filter((d) => d.growsWithParty || d.kind === 'dummy');
    expect(bosses.length).toBeGreaterThan(0);
    for (const d of bosses) {
      expect(canBeRare(d)).toBe(false);
      expect(rollEnemyRarity(0, d)).toBe('common');
      expect(withRarity(d, 'mythic')).toBe(d);
    }
  });

  it('goes on the wire as a number', () => {
    for (const r of ENEMY_RARITIES) expect(rarityFromIndex(rarityIndex(r))).toBe(r);
    expect(rarityFromIndex(undefined)).toBe('common');
    expect(rarityFromIndex(42)).toBe('common');
  });
});
