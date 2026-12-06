/** The item path tells players what a branch's rarities really need (the rules' own numbers). */
import { describe, expect, it } from 'vitest';
import { BLUEPRINTS, patternAtTier } from '@alloy/item-gen';
import { foundBlueprint } from '@alloy/frontier';
import { pathSteps, pieceText } from '../src/ui/ItemPath';

const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];

describe('the item path', () => {
  it('starts at the plainest pattern a player can make, and needs 3 more levels a rarity', () => {
    const steps = pathSteps('long_sword');
    const iron = BLUEPRINTS.iron_longsword;
    expect(steps.map((s) => s.piece!.id)).toEqual(Array(6).fill('iron_longsword'));
    expect(steps.map((s) => s.need)).toEqual([0, 3, 6, 9, 12, 15].map((n) => iron.masteryRequirement + n));
    for (let i = 1; i < 6; i++) expect(steps[i].est!.high).toBeGreaterThan(steps[i - 1].est!.high);
  });

  it('matches what the found-blueprint generators make', () => {
    let checked = 0;
    for (const area of ['trail', 'foundry', 'ashfall', 'thornveil'] as const)
      for (let i = 0; i < 40; i++) {
        const g = foundBlueprint(`path-${area}-${i}`, { source: 'enemy', sourceId: 'test', area, level: 12, depth: 3 });
        const tier = RARITIES.indexOf(g.rarity);
        const p = g.piece;
        const same = Object.values(BLUEPRINTS).some((b) => {
          const t = patternAtTier(b, tier);
          return b.craftable && b.family === p.family && t.baseDamage === p.baseDamage && t.baseDefense === p.baseDefense && t.masteryRequirement === p.masteryRequirement && t.buffer.min === p.buffer.min;
        });
        if ('brew' in g && g.brew) continue;
        expect(same, `${g.name} (${g.rarity})`).toBe(true);
        checked++;
      }
    expect(checked).toBeGreaterThan(50);
  });

  it('says what rings and necklaces do, not their placeholder damage', () => {
    for (const id of ['iron_band', 'ironglass_ring', 'ember_pendant']) {
      expect(pieceText(BLUEPRINTS[id])).toBe(BLUEPRINTS[id].description);
      expect(pieceText(BLUEPRINTS[id])).not.toContain('base damage');
    }
    expect(pieceText(BLUEPRINTS.iron_longsword)).toContain('base damage');
  });
});
