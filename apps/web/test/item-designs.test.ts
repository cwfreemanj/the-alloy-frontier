/** Found blueprints roll every Workshop design for their type (packages/item-gen/src/designs.ts), and each one draws. */
import { describe, expect, it } from 'vitest';
import { BLEND_FAMILY, DESIGNS, DESIGN_PREFS, generateBlueprint, pickDesign } from '@alloy/item-gen';
import { foundBlueprint } from '@alloy/frontier';
import { EQUIPMENT_TYPES, generateEquipment } from '../src/world/workshop/equipment.js';
// @ts-expect-error: its .d.ts declares only what the game uses.
import { BLENDS } from '../src/world/workshop/frontierResources.js';

type WorkshopType = { id: string; shapes: Record<string, string>; prefs: Record<string, string[]> };
const TYPE = Object.fromEntries((EQUIPMENT_TYPES as unknown as WorkshopType[]).map((t) => [t.id, t]));

describe('item designs', () => {
  it('the design lists are the Workshop’s own, with its family signatures and blend families', () => {
    for (const [type, list] of Object.entries(DESIGNS)) {
      expect(list, type).toEqual(Object.keys(TYPE[type].shapes));
      expect(DESIGN_PREFS[type], type).toEqual(TYPE[type].prefs);
    }
    for (const [blend, b] of Object.entries(BLENDS as Record<string, { family: string }>)) expect(BLEND_FAMILY[blend], blend).toBe(b.family);
  });

  it('rolls every design of a type, leans to its family’s signatures, and is stable', () => {
    const seen = new Set<string>();
    let signature = 0;
    for (let i = 0; i < 600; i++) {
      const d = pickDesign('long_sword', 'quarry_glass', `k${i}`)!;
      seen.add(d);
      if (['shard', 'forked', 'leaf'].includes(d)) signature++;
    }
    expect([...seen].sort()).toEqual([...DESIGNS.long_sword].sort());
    expect(signature / 600).toBeGreaterThan(0.6);
    expect(pickDesign('long_sword', 'quarry_glass', 'same')).toBe(pickDesign('long_sword', 'quarry_glass', 'same'));
    expect(pickDesign('helmet', 'quarry_glass', 'x')).toBeUndefined();
  });

  it('found long swords on the first paths come in many designs, and each draws as that design', () => {
    const designs = new Set<string>();
    for (let i = 0; i < 120; i++) {
      const bp = generateBlueprint(`seed${i}`, { area: 'foundry', source: 'enemy', sourceId: 'x', level: 6 });
      if (bp.piece.look?.type !== 'long_sword') continue;
      designs.add(bp.piece.look.shape!);
    }
    expect(designs.size).toBeGreaterThanOrEqual(6);
    for (const shape of designs) expect(generateEquipment('long_sword', { seed: 's', rarity: 'rare', shape }).meta.shape).toBe(shape);
  });

  it('found weapons on the new paths come in many designs', () => {
    const byType: Record<string, Set<string>> = {};
    for (let i = 0; i < 400; i++) {
      const bp = foundBlueprint(`seed${i}`, { area: 'ashfall', source: 'enemy', sourceId: 'x', level: 20, depth: 2 });
      const l = bp.piece.look;
      if (!l?.shape || !DESIGNS[l.type]) continue;
      (byType[l.type] ??= new Set()).add(l.shape);
    }
    const weapons = Object.entries(byType).filter(([t]) => ['long_sword', 'greatsword', 'dagger', 'staff', 'bow', 'axe', 'mace'].includes(t));
    expect(weapons.length).toBeGreaterThan(3);
    for (const [t, s] of weapons) expect(s.size, t).toBeGreaterThan(1);
  });
});
