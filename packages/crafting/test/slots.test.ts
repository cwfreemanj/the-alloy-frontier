/** Forging with chosen materials (docs/forge-rules.md): what is used up, what is refused, and who rolls the piece. */
import { describe, expect, it } from 'vitest';
import { BLUEPRINTS, estimateStats, sealBlueprint, generateBlueprint, validateItem, type GeneratedBlueprint, type MaterialId, type Rarity } from '@alloy/item-gen';
import { addMaterial, addScroll, createInventory, executeForge, itemSeedFor, materialTotal, planForge, requestHash, validateInventory, type ForgeRequest, type InventoryState } from '../src';

function stocked(mats: Array<[MaterialId, number, number?]>): InventoryState {
  let inv = createInventory('p1', 100);
  for (const [materialId, quantity, quality] of mats) {
    const r = addMaterial(inv, { materialId, quantity, quality: quality ?? 0.6, origin: 'test' });
    if (!r.ok) throw new Error(r.message);
    inv = r.inventory;
  }
  return inv;
}
const basics: Array<[MaterialId, number, number?]> = [['iron_ore', 12], ['ironwood', 6], ['ironglass', 6], ['binding_flux', 10]];
const req = (over: Partial<ForgeRequest> = {}): ForgeRequest => ({ txId: 'tx', blueprintId: 'iron_longsword', mode: 'quick', bufferQuantity: 2, maker: { id: 'p1', name: 'Smith', mastery: 30 }, createdAt: 1, ...over });

/** A found pattern of a rarity, learned from its scroll by carrying it. */
function withPattern(inv: InventoryState, rarity: Rarity, over: Partial<GeneratedBlueprint['piece']> = {}): { inv: InventoryState; id: string } {
  const g = generateBlueprint('pattern', { area: 'trail', source: 'chest', sourceId: 'x', level: 3 });
  const { integrity: _i, ...rest } = g;
  const bp = sealBlueprint({ ...rest, rarity, piece: { ...BLUEPRINTS.iron_longsword, id: g.id, name: 'Found Longsword', ...over } });
  const r = addScroll(inv, bp);
  if (!r.ok) throw new Error(r.message);
  return { inv: r.inventory, id: bp.id };
}

describe('forging with chosen materials', () => {
  it('uses what was chosen, not the recipe’s, and records it', () => {
    const inv = stocked([...basics, ['starsteel', 5], ['storm_quartz', 2]]);
    const r = executeForge(inv, req({ slots: { core: 'starsteel', shards: 'storm_quartz' } }));
    if (!r.ok) throw new Error(r.message);
    expect(['starsteel', 'storm_quartz', 'iron_ore', 'ironwood', 'binding_flux'].map((m) => materialTotal(r.inventory, m as MaterialId))).toEqual([2, 1, 12, 5, 8]);
    expect(r.item.forge.slots).toEqual({ core: 'starsteel', frame: 'ironwood', shards: 'storm_quartz' });
    expect(r.item.materials.map((m) => [m.materialId, m.quantity])).toEqual([['starsteel', 3], ['ironwood', 1], ['storm_quartz', 1]]);
    expect(validateItem(r.item)).toBe(true);
    expect(validateInventory(r.inventory)).toEqual({ ok: true });
    const iron = executeForge(inv, req());
    if (!iron.ok) throw new Error(iron.message);
    expect(r.item.result.damage).toBeGreaterThan(2 * iron.item.result.damage * 0.9);
  });

  it('asking for the recipe’s own materials is the same as not choosing', () => {
    const inv = stocked(basics);
    const a = executeForge(inv, req());
    const b = executeForge(inv, req({ slots: { core: 'iron_ore', frame: 'ironwood' } }));
    if (!a.ok || !b.ok) throw new Error('refused');
    expect(b.item).toEqual(a.item);
  });

  it('refuses the wrong material, level, pattern or piece, and takes nothing', () => {
    const inv = stocked([...basics, ['starsteel', 9], ['obsidian_alloy', 9], ['storm_quartz', 2], ['scav_leather', 4]]);
    const no = (over: Partial<ForgeRequest>, error: string) => expect(executeForge(inv, req(over)), JSON.stringify(over.slots)).toMatchObject({ ok: false, error });
    no({ slots: { core: 'storm_quartz' } }, 'wrong_slot');
    no({ slots: { core: 'scav_leather' } }, 'wrong_slot');
    no({ slots: { core: 'starsteel' }, maker: { id: 'p1', name: 'S', mastery: 14 } }, 'material_level');
    no({ slots: { core: 'obsidian_alloy' } }, 'pattern_rarity');
    no({ slots: { core: 'moon_silver' } }, 'insufficient_materials');
    no({ blueprintId: 'iron_pickaxe', slots: { core: 'starsteel' } }, 'no_slots');
    no({ blueprintId: 'iron_sickle', slots: {} }, 'no_slots');
    no({ slots: { lining: 'scav_leather' } }, 'wrong_slot');
    no({ slots: 'starsteel' as never }, 'no_slots');
    no({ slots: null as never }, 'no_slots');
  });

  it('an uncommon found pattern takes an epic core', () => {
    const p = withPattern(stocked([...basics, ['obsidian_alloy', 9]]), 'uncommon');
    expect(executeForge(p.inv, req({ blueprintId: p.id, slots: { core: 'obsidian_alloy' } }))).toMatchObject({ ok: true });
    const plain = withPattern(stocked([...basics, ['obsidian_alloy', 9]]), 'common');
    expect(executeForge(plain.inv, req({ blueprintId: plain.id, slots: { core: 'obsidian_alloy' } }))).toMatchObject({ ok: false, error: 'pattern_rarity' });
  });

  it('a found recipe with rare materials still works for anyone its level lets make it', () => {
    const p = withPattern(stocked([['orichalcum', 4], ['chrono_dust', 2], ['scav_leather', 1], ['binding_flux', 10]]), 'common', {
      materials: [{ materialId: 'orichalcum', quantity: 4 }, { materialId: 'chrono_dust', quantity: 2 }, { materialId: 'scav_leather', quantity: 1 }],
      masteryRequirement: 2,
    });
    const r = executeForge(p.inv, req({ blueprintId: p.id, maker: { id: 'p1', name: 'S', mastery: 2 } }));
    if (!r.ok) throw new Error(r.message);
    expect(r.item.forge).toMatchObject({ level: 2, slots: { core: 'orichalcum', infusion: 'chrono_dust' } });
    expect(materialTotal(r.inventory, 'scav_leather')).toBe(0);
  });

  it('takes the same material twice from what is left, and refuses when there isn’t enough for both', () => {
    const both = { core: 'iron_ore', frame: 'iron_ore' } as const;
    const ok = executeForge(stocked([['iron_ore', 2, 0.9], ['iron_ore', 2, 0.4], ['binding_flux', 2]]), req({ slots: both }));
    if (!ok.ok) throw new Error(ok.message);
    expect(materialTotal(ok.inventory, 'iron_ore')).toBe(0);
    expect(executeForge(stocked([['iron_ore', 3], ['binding_flux', 2]]), req({ slots: both }))).toMatchObject({ ok: false, error: 'insufficient_materials' });
    // Flux as the infusion is on top of the buffer.
    const flux = { slots: { infusion: 'binding_flux' } } as const;
    expect(executeForge(stocked([['iron_ore', 3], ['ironwood', 1], ['binding_flux', 2]]), req(flux))).toMatchObject({ ok: false, error: 'insufficient_buffer' });
    expect(executeForge(stocked([['iron_ore', 3], ['ironwood', 1], ['binding_flux', 3]]), req(flux))).toMatchObject({ ok: true });
  });

  it('repeating a request returns the same piece; changing its materials under the same id is refused', () => {
    const inv = stocked([...basics, ['moon_silver', 9]]);
    const first = executeForge(inv, req({ slots: { core: 'moon_silver' }, rollSeed: 'aaaa' }));
    if (!first.ok) throw new Error(first.message);
    const again = executeForge(first.inventory, req({ slots: { core: 'moon_silver' }, rollSeed: 'bbbb' }));
    expect(again).toMatchObject({ ok: true, duplicate: true, item: { itemId: first.item.itemId, seed: 'aaaa' } });
    expect(executeForge(first.inventory, req())).toMatchObject({ ok: false, error: 'tx_conflict' });
  });
});

describe('who rolls the piece', () => {
  it('the authority’s seed decides the roll; the one a browser can work out doesn’t', () => {
    const inv = stocked(basics);
    const roll = (rollSeed?: string) => {
      const r = executeForge(inv, req({ ...(rollSeed ? { rollSeed } : {}), maker: { id: 'p1', name: 'S', mastery: 90 } }));
      if (!r.ok) throw new Error(r.message);
      return r.item;
    };
    expect(roll().seed).toBe(itemSeedFor(inv, 'iron_longsword'));
    const affixes = new Set(Array.from({ length: 30 }, (_, i) => roll(`seed-${i}`).result.affixes.map((a) => a.id).join()));
    expect(affixes.size).toBeGreaterThan(1);
    expect(requestHash(req({ rollSeed: 'x' }))).toBe(requestHash(req()));
  });

  it('a forecast says the same whatever the seed', () => {
    const inv = stocked(basics);
    const at = (rollSeed: string) => {
      const r = planForge(inv, req({ rollSeed }), { forecast: true });
      if (!r.ok) throw new Error(r.message);
      return r.plan.item.result;
    };
    expect(at('a')).toEqual(at('b'));
  });
});

describe('estimates', () => {
  it('contain what a found recipe with good materials makes, effects included', () => {
    const mats: GeneratedBlueprint['piece']['materials'] = [{ materialId: 'starsteel', quantity: 3 }, { materialId: 'ember_opal', quantity: 1 }, { materialId: 'phoenix_mercury', quantity: 1 }];
    for (const quality of [0, 0.5, 1]) {
      const p = withPattern(stocked([['starsteel', 3, quality], ['ember_opal', 1, quality], ['phoenix_mercury', 1, quality], ['binding_flux', 10]]), 'rare', { materials: mats });
      for (const mastery of [0, 10, 25, 60]) {
        const est = estimateStats({ ...BLUEPRINTS.iron_longsword, materials: mats }, mastery, 'rare')!;
        const r = planForge(p.inv, req({ blueprintId: p.id, maker: { id: 'p1', name: 'S', mastery } }), { forecast: true });
        if (!r.ok) throw new Error(r.message);
        expect(r.plan.item.result.damage).toBeGreaterThanOrEqual(est.low);
        expect(r.plan.item.result.damage).toBeLessThanOrEqual(est.high);
      }
    }
  });
});
