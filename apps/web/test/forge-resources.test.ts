/**
 * The forge's generator knows every resource in the game (docs/forge-ingredients.md, phase 1). It used to have an
 * older table without 20 of them, and quietly drew those as its default (Emberhold iron and so on).
 */
import { describe, expect, it } from 'vitest';
import { RESOURCES } from '@alloy/frontier';
import { EQUIPMENT_TYPES, generateEquipment, type EquipmentIngredients } from '../src/world/workshop/equipment.js';

const base: EquipmentIngredients = { metal: 'emberhold_iron', shards: 'quench_slate', crystal: 'ironglass', infusion: 'binding_flux' };
const shape = (r: ReturnType<typeof generateEquipment>) => JSON.stringify(r.parts);

describe('the forge draws every resource', () => {
  it('as itself, not as a stand-in', () => {
    const wrong: string[] = [];
    for (const [id, r] of Object.entries(RESOURCES)) {
      const made = generateEquipment('long_sword', { seed: 'T', ingredients: { ...base, [r.role]: id } });
      if (made.meta.ingredients[r.role] !== id) wrong.push(`${id} -> ${made.meta.ingredients[r.role]}`);
    }
    expect(wrong).toEqual([]);
    expect(Object.keys(RESOURCES)).toHaveLength(82);
  });

  it('so a different metal looks different', () => {
    const metals = Object.entries(RESOURCES).filter(([, r]) => r.role === 'metal').map(([id]) => id);
    const looks = new Set(metals.map((metal) => shape(generateEquipment('long_sword', { seed: 'T', ingredients: { ...base, metal } }))));
    expect(looks.size).toBe(metals.length);
  });

  it('and every kind of piece can be made of the relic resources', () => {
    for (const t of EQUIPMENT_TYPES) {
      const r = generateEquipment(t.id, { seed: 'T', ingredients: { metal: 'chronium', shards: 'resonant_quartz', crystal: 'aether_tube', infusion: 'arc_oil' } });
      expect(r.parts.length, t.id).toBeGreaterThan(0);
      expect(shape(r), t.id).not.toMatch(/NaN|null,null/);
    }
  });
});
