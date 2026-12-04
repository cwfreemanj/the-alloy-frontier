/** Pictures of found blueprints use the blueprint itself: they aren't in the standard table. */
import { describe, expect, it } from 'vitest';
import { getBlueprint } from '@alloy/item-gen';
import { foundBlueprint } from '@alloy/frontier';
import { gearOf } from '../src/ui/ItemThumbs';

describe('what a blueprint is pictured as', () => {
  it('a found one as its own look, a standard one from the table', () => {
    const found = Array.from({ length: 40 }, (_, i) => foundBlueprint(`thumb-${i}`, { source: 'enemy', sourceId: 'test', area: 'trail', level: 5 })).find((b) => b.piece.look)!;
    expect(getBlueprint(found.piece.id)).toBeUndefined();
    expect(gearOf({ blueprint: found.piece.id, rarity: found.rarity, def: found.piece })).toEqual({ id: found.piece.id, rarity: found.rarity, look: found.piece.look });
    expect(gearOf({ blueprint: 'iron_longsword' })!.look).toEqual(getBlueprint('iron_longsword')!.look);
  });
});
