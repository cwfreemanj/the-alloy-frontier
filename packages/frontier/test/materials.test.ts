/**
 * Stage 1 (docs/frontier-systems.md): the frontier's resources and gatherables are materials the game
 * accepts. item-gen's generated list must match this package's data, and old inventories still load.
 */
import { describe, expect, it } from 'vitest';
import { FRONTIER_MATERIALS, MATERIALS, MATERIAL_LEVEL, RESOURCE_RARITY, forgeMaterial, isMaterialId, type MaterialId } from '@alloy/item-gen';
import { addMaterial, createInventory, validateInventory } from '@alloy/crafting';
import { ALL_MATERIALS, GATHERABLES, RESOURCES, RARITY, RIDX, RESOURCE_RARITY as FRONTIER_RARITY } from '../src';

describe('frontier materials in the game (stage 1)', () => {
  it('knows every frontier resource and gatherable, by its own id or the game id it maps onto', () => {
    for (const id of ALL_MATERIALS) {
      const game = RESOURCES[id]?.game ?? id;
      expect(isMaterialId(game), id).toBe(true);
    }
    // No frontier material shadows one of the first slice's.
    for (const id of Object.keys(FRONTIER_MATERIALS)) expect(RESOURCES[id]?.game, id).toBeUndefined();
  });

  it('matches the frontier data (re-run `npx tsx tools/frontier-materials.ts` if this fails)', () => {
    for (const [id, m] of Object.entries(FRONTIER_MATERIALS)) {
      const r = RESOURCES[id];
      const g = GATHERABLES[id];
      expect(m.name, id).toBe(r?.name ?? g?.name);
      expect(m.description, id).toBe(r?.description ?? g?.description);
      expect(m.rarity, id).toBe(r ? FRONTIER_RARITY[id] : g?.rarity);
      expect(RESOURCE_RARITY[id as keyof typeof RESOURCE_RARITY], id).toBe(m.rarity);
      expect(MATERIALS[id as keyof typeof MATERIALS].kind, id).toBe(m.kind);
    }
    const expected = ALL_MATERIALS.filter((id) => !RESOURCES[id]?.game && !['emberleaf'].includes(id));
    expect(Object.keys(FRONTIER_MATERIALS).sort()).toEqual(expected.sort());
  });

  it('gives the forge each resource’s role, rarity and leading trait, and the same smith levels', () => {
    for (const [id, r] of Object.entries(RESOURCES)) {
      const m = forgeMaterial((r.game ?? id) as MaterialId);
      expect(m, id).toMatchObject({ role: r.role, tier: RIDX[FRONTIER_RARITY[id]] });
      expect(r.traits[m!.lead], id).toBe(Math.max(...Object.values(r.traits).map((v) => v ?? 0)));
    }
    for (const id of Object.keys(GATHERABLES)) expect(forgeMaterial(id as MaterialId), id).toBeNull();
    for (const r of RARITY) expect(MATERIAL_LEVEL[r.id]).toBe(r.treeLevel);
  });

  it('keeps the first slice unchanged', () => {
    expect(MATERIALS.iron_ore).toMatchObject({ kind: 'primary', traitNames: ['purity', 'density'] });
    expect(MATERIALS.ironwood.kind).toBe('secondary');
    expect(MATERIALS.binding_flux.kind).toBe('buffer');
    expect(RESOURCE_RARITY.ironglass).toBe('uncommon');
  });

  it('lets an inventory hold frontier materials, and validates it (old ones still validate)', () => {
    const old = createInventory('p1', 100);
    expect(validateInventory(old).ok).toBe(true);
    let inv = old;
    for (const id of ['starsteel', 'frostpine', 'flax_fibre', 'mossbell', 'chrono_dust']) {
      const r = addMaterial(inv, { materialId: id as never, quantity: 3, quality: 0.6, origin: 'test' });
      if (!r.ok) throw new Error(`${id}: ${r.message}`);
      inv = r.inventory;
    }
    expect(validateInventory(inv).ok).toBe(true);
    expect(addMaterial(inv, { materialId: 'not_a_material' as never, quantity: 1, quality: 0.5, origin: 'test' }).ok).toBe(false);
  });
});
