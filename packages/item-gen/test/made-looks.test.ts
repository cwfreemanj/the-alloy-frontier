/** What a piece made of other materials looks like, is called, and sends to other players (looks.ts, slots.ts). */
import { describe, expect, it } from 'vitest';
import { BLUEPRINTS, fillSlots, generateItem, lookCode, lookFromCode, lookOfPiece, madeOf, patternOf, pieceName, sentLook, type ItemInstance, type SlotChoice } from '../src';

function make(id: string, choice?: SlotChoice): ItemInstance {
  const bp = BLUEPRINTS[id];
  const f = fillSlots(patternOf(bp)!, choice, 100, 'mythic');
  if (!f.ok) throw new Error(f.message);
  return generateItem({ itemId: 'i', seed: 's', blueprintId: id, source: 'quick_forge', mode: 'quick', materials: [], bufferQuantity: 2, maker: { id: 'p', name: 'P', mastery: 30 }, createdAt: 1, slots: f.filled });
}

describe('the look of a piece', () => {
  it('is the designer’s when it is made as written, and needs no sending', () => {
    for (const item of [make('iron_longsword'), make('ironglass_chestplate'), make('iron_longsword', { core: 'iron_ore' })]) {
      expect(madeOf(item)).toBeUndefined();
      expect(lookOfPiece(item)).toEqual(BLUEPRINTS[item.blueprintId].look);
      expect(sentLook(item)).toBeUndefined();
    }
    // Pieces from before the slot rules, and starter gear, too.
    const old = generateItem({ itemId: 'i', seed: 's', blueprintId: 'worn_longsword', source: 'quest', mode: 'quest', materials: [], bufferQuantity: 0, maker: { id: 'p', name: 'P', mastery: 0 }, createdAt: 1 });
    expect(lookOfPiece(old)).toEqual(BLUEPRINTS.worn_longsword.look);
  });

  it('has the materials the smith changed or added, and only those', () => {
    const item = make('iron_longsword', { core: 'starsteel', frame: 'cobalt_steel', crystal: 'ember_opal' });
    expect(madeOf(item)).toEqual({ metal: 'starsteel', crystal: 'ember_opal' });
    expect(madeOf(make('ironglass_longsword', { crystal: 'glacial_heart' }))).toEqual({ crystal: 'glacial_heart' });
    const look = BLUEPRINTS.iron_longsword.look!;
    expect(sentLook(item)).toBe(`${look.type}:${look.shape ?? ''}:${look.blend ?? ''}:starsteel,,ember_opal,`);
  });

  it('survives the trip to another browser; older ones read the look without the materials', () => {
    const item = make('iron_chestplate', { core: 'orichalcum', shards: 'void_flake', crystal: 'aether_diamond', infusion: 'chrono_dust' });
    expect(lookFromCode(sentLook(item))).toEqual(lookOfPiece(item));
    expect(lookFromCode(lookCode({ type: 'mace' }))).toEqual({ type: 'mace' });
    const [type, shape, blend] = sentLook(item)!.split(':'); // how a browser from before reads it
    expect({ type, shape, blend }).toMatchObject({ type: 'chest', blend: BLUEPRINTS.iron_chestplate.look!.blend });
    expect(lookFromCode('')).toBeUndefined();
    expect(lookFromCode('chest:::,,,')).toEqual({ type: 'chest' });
  });
});

describe('the name of a piece', () => {
  it('says what its core is when that isn’t what the pattern’s name says', () => {
    const name = (id: string, choice?: SlotChoice) => make(id, choice).displayName;
    expect(name('iron_longsword')).toBe('Iron Longsword');
    expect(name('iron_longsword', { core: 'starsteel' })).toBe('Starsteel Longsword');
    expect(name('iron_longsword', { crystal: 'ember_opal' })).toBe('Iron Longsword');
    expect(name('iron_chestplate', { core: 'cobalt_steel' })).toBe('Cobalt Steel Breastplate');
    expect(name('tempered_longsword', { core: 'cobalt_steel' })).toBe('Tempered Cobalt Steel Longsword');
    expect(name('ironwood_bow', { core: 'briarwood' })).toBe('Living Briarwood Longbow');
    expect(name('ironglass_mace', { core: 'starsteel' })).toBe(BLUEPRINTS.ironglass_mace.name);
  });

  it('keeps a found pattern’s', () => {
    const bp = { ...BLUEPRINTS.iron_longsword, id: 'gbp_x', name: 'Thornveil Long Sword' };
    expect(pieceName(bp, [{ slot: 'core', materialId: 'starsteel', quantity: 3, recipe: true }])).toBe('Thornveil Long Sword');
  });
});
