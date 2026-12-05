/**
 * The Crafting branch (AF-021): rings, necklaces and capes made at the workbench, with bonuses scaled by
 * craftsmanship, gated on Crafting level, and the Jeweler and Tailor perks.
 */
import { describe, expect, it } from 'vitest';
import { BLUEPRINTS, validateItem, type MaterialId } from '@alloy/item-gen';
import { addMaterial, createInventory, equipItem, executeForge, materialTotal, validateInventory, type ForgeRequest, type InventoryState } from '../src';

function stocked(): InventoryState {
  let inv = createInventory('p1', 100);
  for (const [m, q] of [['iron_ore', 40], ['ironwood', 10], ['ironglass', 20], ['binding_flux', 40], ['emberleaf', 20]] as const) {
    const r = addMaterial(inv, { materialId: m, quantity: q, quality: 0.6, origin: 'test' });
    if (!r.ok) throw new Error(r.message);
    inv = r.inventory;
  }
  return inv;
}
const craft = (blueprintId: string, level = 20, perks: string[] = [], over: Partial<ForgeRequest> = {}) =>
  executeForge(stocked(), { txId: `tx-${blueprintId}`, blueprintId, mode: 'quick', bufferQuantity: BLUEPRINTS[blueprintId].buffer.min, maker: { id: 'p1', name: 'Crafter', mastery: level, perks }, createdAt: 1, ...over });

describe('the Crafting branch: accessories', () => {
  it('has four workbench accessory recipes (rings, a necklace, a cape), Quick or Masterwork (the cut, stage 6b)', () => {
    // Sickles and lashed tools are workbench recipes too (stage 3; tools.test.ts).
    const ids = Object.values(BLUEPRINTS).filter((b) => b.branch === 'crafting' && b.family !== 'tool').map((b) => b.id);
    expect(ids).toEqual(['iron_band', 'ironglass_ring', 'ember_pendant', 'emberleaf_cloak']);
    for (const id of ids) expect(BLUEPRINTS[id].modes).toEqual(['quick', 'masterwork']);
  });

  it('makes a ring with its bonuses (no defense) that goes in a ring slot, and a cape with a little defense', () => {
    const ring = craft('iron_band');
    if (!ring.ok) throw new Error(ring.message);
    expect(ring.item.result.bonuses?.attributes?.strength).toBeGreaterThanOrEqual(1);
    expect(ring.item.result.defense).toBeUndefined();
    expect(validateItem(ring.item)).toBe(true);
    const eq = equipItem(ring.inventory, ring.item.itemId, 2);
    if (!eq.ok) throw new Error(eq.message);
    expect(eq.slot).toBe('ring1');
    const cape = craft('emberleaf_cloak');
    if (!cape.ok) throw new Error(cape.message);
    expect(cape.item.result.defense).toBeGreaterThan(0);
    expect(cape.item.result.bonuses?.maxStamina).toBeGreaterThanOrEqual(8);
  });

  it('needs the Crafting level, and higher Crafting makes stronger bonuses', () => {
    expect(craft('ironglass_ring', 4)).toMatchObject({ ok: false, error: 'mastery_too_low', message: expect.stringContaining('Crafting 5') });
    const low = craft('ember_pendant', 3);
    const high = craft('ember_pendant', 90);
    if (!low.ok || !high.ok) throw new Error('craft failed');
    // Same materials and roll: Crafting 90 makes a pendant of about +22 health where Crafting 3 makes +12.
    expect(high.item.result.bonuses!.maxHealth!).toBeGreaterThan(low.item.result.bonuses!.maxHealth! + 5);
    expect(high.item.result.rating).toBeGreaterThan(low.item.result.rating);
  });

  it('Jeweler adds an affix to rings and necklaces; Tailor adds stamina to capes; neither touches the other', () => {
    const plain = craft('iron_band');
    const jeweler = craft('iron_band', 20, ['jeweler']);
    if (!plain.ok || !jeweler.ok) throw new Error('craft failed');
    expect(jeweler.item.result.affixes.length).toBe(plain.item.result.affixes.length + 1);
    expect(jeweler.item.forge.perks).toEqual(['jeweler']);
    const cape = craft('emberleaf_cloak');
    const tailored = craft('emberleaf_cloak', 20, ['tailor', 'jeweler']);
    if (!cape.ok || !tailored.ok) throw new Error('craft failed');
    expect(tailored.item.result.bonuses!.maxStamina!).toBe(cape.item.result.bonuses!.maxStamina! + 5);
    expect(tailored.item.forge.perks).toEqual(['tailor']);
    // Smithing perks don't apply at the workbench.
    const smith = craft('iron_band', 20, ['weaponsmith', 'masterwork_eye']);
    if (!smith.ok) throw new Error(smith.message);
    expect(smith.item.forge.perks).toBeUndefined();
  });
  it('Masterwork at the workbench needs the cut, and takes its score from the authority, not the request (stage 6b)', () => {
    const cut = { pattern: 'fitted', placed: [{ key: 'L3', rot: 0, x: 0, y: 0 }] };
    const none = craft('iron_band', 20, [], { mode: 'masterwork' });
    expect(none.ok ? null : none.error).toBe('missing_evidence');
    const unreplayed = craft('iron_band', 20, [], { mode: 'masterwork', cut });
    expect(unreplayed.ok ? null : unreplayed.error).toBe('invalid_evidence');
    const good = craft('iron_band', 20, [], { mode: 'masterwork', cut, cutScore: 0.95 });
    if (!good.ok) throw new Error(good.message);
    expect(good.item.forge.forgeScore).toBeCloseTo(0.95);
    expect(good.item.source).toBe('masterwork_forge');
    expect(good.item.forge.stages.map((x) => x.stage)).toEqual(['finishing']);
    const quick = craft('iron_band');
    if (!quick.ok) throw new Error(quick.message);
    expect(good.item.result.bonuses?.attributes?.strength ?? 0).toBeGreaterThanOrEqual(quick.item.result.bonuses?.attributes?.strength ?? 0);
    // The replayed score isn't part of the request: the same transaction with another score is the same request.
    const again = executeForge(good.inventory, { txId: 'tx-iron_band', blueprintId: 'iron_band', mode: 'masterwork', bufferQuantity: BLUEPRINTS.iron_band.buffer.min, cut, cutScore: 0.1, maker: { id: 'p1', name: 'Crafter', mastery: 20 }, createdAt: 1 });
    expect(again.ok && again.duplicate).toBe(true);
  });
});

describe('the Crafting branch: chosen materials', () => {
  const bag = (mats: Array<[MaterialId, number]>): InventoryState => {
    let inv = stocked();
    for (const [materialId, quantity] of mats) {
      const r = addMaterial(inv, { materialId, quantity, quality: 0.6, origin: 'test' });
      if (!r.ok) throw new Error(r.message);
      inv = r.inventory;
    }
    return inv;
  };
  const req = (blueprintId: string, level: number, slots: ForgeRequest['slots'], over: Partial<ForgeRequest> = {}): ForgeRequest => ({ txId: 'tx', blueprintId, mode: 'quick', bufferQuantity: 1, maker: { id: 'p1', name: 'Crafter', mastery: level }, createdAt: 1, slots, ...over });

  it('uses the stone, the cloth and the lining that were chosen, and records them', () => {
    const inv = bag([['rime_down', 5], ['scav_leather', 3], ['ember_opal', 2]]);
    const r = executeForge(inv, req('emberleaf_cloak', 20, { core: 'rime_down', lining: 'scav_leather', crystal: 'ember_opal' }));
    if (!r.ok) throw new Error(r.message);
    expect((['rime_down', 'scav_leather', 'ember_opal', 'ironwood', 'emberleaf'] as const).map((m) => materialTotal(r.inventory, m))).toEqual([1, 1, 1, 9, 20]);
    expect(r.item.forge.slots).toEqual({ core: 'rime_down', lining: 'scav_leather', frame: 'ironwood', crystal: 'ember_opal' });
    expect(validateItem(r.item)).toBe(true);
    expect(validateInventory(r.inventory)).toEqual({ ok: true });
  });

  it('works with a careful cut too, and refuses what Crafting can’t use yet', () => {
    const inv = bag([['ember_opal', 2]]);
    const cut = { pattern: 'fitted', placed: [{ key: 'L3', rot: 0, x: 0, y: 0 }] };
    const r = executeForge(inv, req('iron_band', 15, { crystal: 'ember_opal' }, { mode: 'masterwork', cut, cutScore: 0.9 }));
    if (!r.ok) throw new Error(r.message);
    expect(r.item.result.affixes.some((a) => a.slot === 'crystal' && a.description === '+2 Strength')).toBe(true);
    expect(executeForge(inv, req('iron_band', 14, { crystal: 'ember_opal' }))).toMatchObject({ ok: false, error: 'material_level', message: expect.stringContaining('Crafting 15') });
    expect(executeForge(inv, req('iron_band', 99, { lining: 'scav_leather' }))).toMatchObject({ ok: false, error: 'wrong_slot' });
    expect(executeForge(inv, req('emberleaf_cloak', 99, { core: 'iron_ore' }))).toMatchObject({ ok: false, error: 'wrong_slot' });
  });
});
