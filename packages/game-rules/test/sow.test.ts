import { describe, expect, it } from 'vitest';
import { ENEMIES, PIG, SOW, SOW_FIGHT, sowFor, sowHealthScale } from '../src';

describe('the Sow', () => {
  it('is in the enemy list with its pigs, and neither comes back on its own', () => {
    expect(ENEMIES.sow).toBe(SOW);
    expect(ENEMIES.pig).toBe(PIG);
    expect(SOW.respawnSeconds).toBeNull();
    expect(PIG.respawnSeconds).toBeNull();
    // It comes after you (since 14 Dec 2026) and leaps from afar like the hounds; its pigs don't fight or give anything.
    expect(SOW.chaseSpeed).toBeGreaterThan(SOW.walkSpeed);
    expect(SOW.walkSpeed).toBeGreaterThan(0);
    const leap = SOW.attacks.find((a) => a.id === 'leap')!;
    expect(leap.minRange).toBeGreaterThanOrEqual(4);
    expect(leap.lunge).toBeGreaterThan(5);
    expect(PIG.attacks).toEqual([]);
    expect(PIG.xp).toBe(0);
  });

  it('grows with the party: alone the plain one, five nearly three times it', () => {
    expect(sowHealthScale(1)).toBe(1);
    expect(sowHealthScale(5)).toBeCloseTo(2.8, 6);
    expect(sowHealthScale(9)).toBe(sowHealthScale(5));
    expect(sowFor(SOW, 3, 0).maxHealth).toBe(Math.round(SOW.maxHealth * 1.9));
  });

  it('hardens for each pig in it, to a limit', () => {
    expect(sowFor(SOW, 1, 1).defense).toBeCloseTo(SOW.defense * (1 + SOW_FIGHT.hardenPerPig), 6);
    expect(sowFor(SOW, 1, 99).defense).toBe(sowFor(SOW, 1, SOW_FIGHT.hardenMax).defense);
  });

  it('casts more pigs than one player can catch while also fighting it', () => {
    // Each pig takes a few seconds to break; a cast's worth, crawling from the walls, comes faster than one player can.
    for (let n = 1; n <= 5; n++) expect(SOW_FIGHT.pigs(n)).toBeGreaterThan(n);
    const crawl = 14 / SOW_FIGHT.pigSpeed;
    expect(crawl).toBeLessThan(SOW_FIGHT.castEvery);
  });
});
