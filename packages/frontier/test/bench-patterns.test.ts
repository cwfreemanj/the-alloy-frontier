/** The rings, necklaces and capes found on the paths have their parts read from their recipes (slots.ts). */
import { describe, expect, it } from 'vitest';
import { checkSlot, fillSlots, patternNote, patternOf, pieceKind, type GeneratedBlueprint } from '@alloy/item-gen';
import { foundBlueprint } from '../src';

describe('found workbench patterns', () => {
  const found: GeneratedBlueprint[] = [];
  for (const area of ['ashfall', 'rimeglass', 'thornveil'] as const)
    for (let i = 0; i < 400; i++) {
      const bp = foundBlueprint(`bench-${area}-${i}`, { source: i % 2 ? 'chest' : 'enemy', sourceId: 'test', area, level: 5 + (i % 25), depth: 1 + (i % 3) });
      if (!bp.brew && pieceKind(bp.piece.family) !== 'forged') found.push(bp);
    }

  it('are there, of every kind', () => {
    expect(new Set(found.map((b) => b.piece.family))).toEqual(new Set(['ring', 'necklace', 'cape']));
  });

  it('can all be made as written at the level they ask for, with every material in a part', () => {
    for (const bp of found) {
      const pattern = patternOf(bp.piece);
      expect(pattern, bp.name).not.toBeNull();
      expect(pattern!.slots[0].slot, bp.name).toBe('core');
      expect(pattern!.extras, `${bp.name}: ${JSON.stringify(bp.piece.materials)}`).toEqual([]);
      expect(fillSlots(pattern!, undefined, bp.requirement.level, bp.rarity).ok, bp.name).toBe(true);
      for (const s of pattern!.slots) if (s.recipe) expect(checkSlot(s, s.recipe, 0).ok, bp.name).toBe(true);
      expect(patternNote(bp.piece, bp.rarity).affixes.length, bp.name).toBe(bp.rarity === 'common' ? 0 : 1);
    }
  });
});
