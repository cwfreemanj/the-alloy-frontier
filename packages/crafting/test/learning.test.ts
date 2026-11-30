/** Learning a found blueprint by making it from its scroll: LEARN_FORGES by rarity, then the scroll is used up. */
import { describe, expect, it } from 'vitest';
import { generateBlueprint, type GeneratedBlueprint, type Rarity } from '@alloy/item-gen';
import { LEARN_FORGES, addScroll, createInventory, forgeableFound, knownBlueprint, learningProgress, recordLearning, resolveBlueprint, validateInventory, type InventoryState } from '../src';

/** A real (sealed) blueprint of this rarity: the generator decides rarity from the seed. */
const ofRarity = (rarity: Rarity): GeneratedBlueprint => {
  for (let i = 0; i < 4000; i++) {
    const bp = generateBlueprint(`learn-r-${i}`, { area: 'foundry', source: 'enemy', sourceId: 'scavenger', level: 10 });
    if (bp.rarity === rarity) return bp;
  }
  throw new Error(`no ${rarity} blueprint`);
};
const carrying = (bp: GeneratedBlueprint): { inv: InventoryState; scrollId: string } => {
  const r = addScroll(createInventory('p1'), bp);
  if (!r.ok) throw new Error(r.message);
  return { inv: r.inventory, scrollId: r.scrollId };
};

describe('learning by making', () => {
  it('takes more makes for rarer blueprints: Common 1 … Mythic 12', () => {
    expect(LEARN_FORGES).toEqual({ common: 1, uncommon: 2, rare: 3, epic: 5, legendary: 8, mythic: 12 });
  });

  it('counts each make, then learns it and uses the scroll up', () => {
    const bp = generateBlueprint('learn-1', { area: 'trail', source: 'enemy', sourceId: 'scavenger', level: 3 });
    let { inv, scrollId } = carrying(bp);
    const need = LEARN_FORGES[bp.rarity];
    expect(learningProgress(inv, bp)).toEqual({ made: 0, need, learned: false });
    expect(resolveBlueprint(inv, bp.id)).toEqual(bp.piece); // makeable from the scroll
    for (let i = 1; i < need; i++) {
      const r = recordLearning(inv, bp.id)!;
      expect(r).toMatchObject({ made: i, need, learned: false });
      inv = r.inventory;
      expect(inv.scrolls?.[scrollId]).toBeTruthy();
    }
    const done = recordLearning(inv, bp.id)!;
    expect(done).toMatchObject({ made: need, learned: true });
    inv = done.inventory;
    expect(inv.learned?.[bp.id]).toEqual(bp);
    expect(inv.scrolls?.[scrollId]).toBeUndefined();
    expect(inv.learning?.[bp.id]).toBeUndefined();
    expect(resolveBlueprint(inv, bp.id)).toEqual(bp.piece); // and still makeable without it
    expect(recordLearning(inv, bp.id)).toBeNull(); // learned: nothing more to count
    expect(validateInventory(inv)).toEqual({ ok: true });
  });

  it('keeps progress if the scroll leaves the bag, and needs a scroll to go on', () => {
    const bp = ofRarity('rare');
    const { inv, scrollId } = carrying(bp);
    const once = recordLearning(inv, bp.id)!.inventory;
    const gone = { ...once, scrolls: {} };
    expect(knownBlueprint(gone, bp.id)).toBeUndefined();
    expect(resolveBlueprint(gone, bp.id)).toBeUndefined(); // can't make it without the scroll or having learned it
    expect(recordLearning(gone, bp.id)).toBeNull();
    expect(gone.learning?.[bp.id]).toBe(1);
    // A copy of the same blueprint later picks up where it left off.
    const back = { ...gone, scrolls: { [scrollId]: bp } };
    expect(learningProgress(back, bp)).toMatchObject({ made: 1, need: 3 });
  });

  it('lists a blueprint once, learned or carried, and only standard ids otherwise', () => {
    const bp = generateBlueprint('learn-3', { area: 'trail', source: 'enemy', sourceId: 'scavenger', level: 3 });
    let { inv } = carrying(bp);
    const twice = addScroll(inv, bp);
    if (!twice.ok) throw new Error(twice.message);
    inv = twice.inventory;
    expect(forgeableFound(inv).map((b) => b.id)).toEqual([bp.id]);
    expect(forgeableFound(createInventory('p1'))).toEqual([]);
  });

  it('refuses tampered progress on load', () => {
    const inv = createInventory('p1');
    expect(validateInventory({ ...inv, learning: { gbp_1: 2 } })).toEqual({ ok: true });
    expect(validateInventory({ ...inv, learning: { gbp_1: -1 } })).toMatchObject({ ok: false });
    expect(validateInventory({ ...inv, learning: { gbp_1: 1.5 } })).toMatchObject({ ok: false });
    expect(validateInventory({ ...inv, learning: [] as unknown as Record<string, number> })).toMatchObject({ ok: false });
  });
});
