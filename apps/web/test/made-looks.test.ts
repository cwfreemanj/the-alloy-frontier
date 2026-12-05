/** A piece made of other materials than its recipe's is drawn from them (docs/forge-rules.md). */
import { describe, expect, it } from 'vitest';
import { BLUEPRINTS, CLOTH_BLEND, MATERIAL_IDS, forgeMaterial } from '@alloy/item-gen';
import { lookMaterials, remember } from '../src/entities/Gear';
import { EQUIPMENT_TYPES, generateEquipment } from '../src/world/workshop/equipment.js';

const look = BLUEPRINTS.iron_longsword.look!;
const draw = (made?: Record<string, string>, l = look) => generateEquipment(l.type, { seed: 'iron_longsword', rarity: 'rare', ...lookMaterials({ ...l, ...(made ? { made } : {}) }) });

describe('drawing a piece from its materials', () => {
  it('as written, exactly as before: from the blueprint’s shape and blend', () => {
    expect(lookMaterials(look)).toEqual({ shape: look.shape, blend: look.blend });
    const same = generateEquipment(look.type, { seed: 'iron_longsword', rarity: 'rare', blend: look.blend, shape: look.shape });
    expect(JSON.stringify(draw())).toBe(JSON.stringify(same));
  });

  it('swaps in what the smith chose, and keeps the rest of the blend', () => {
    const was = draw().meta.ingredients;
    const now = draw({ metal: 'starsteel', crystal: 'ember_opal' }).meta.ingredients;
    expect(now).toEqual({ ...was, metal: 'starsteel', crystal: 'ember_opal' });
  });

  it('knows every material a slot takes by the workshop’s name, the game’s own iron included', () => {
    let seen = 0;
    for (const id of MATERIAL_IDS) {
      const m = forgeMaterial(id);
      if (!m) continue;
      expect(draw({ [m.role]: id }).meta.ingredients[m.role], id).toBe(id === 'iron_ore' ? 'emberhold_iron' : id);
      seen++;
    }
    expect(seen).toBe(82);
  });

  it('has a blend for every cloth a cape can be made of, and each is a different cape', () => {
    const cape = BLUEPRINTS.emberleaf_cloak.look!;
    const drawn = Object.entries(CLOTH_BLEND).map(([cloth, blend]) => {
      // An unknown blend is drawn as Orla's, so a name that isn't one would be the same cape as hers.
      expect(blend, cloth).toBeTruthy();
      return JSON.stringify(generateEquipment(cape.type, { seed: 'emberleaf_cloak', rarity: 'uncommon', ...lookMaterials({ ...cape, blend }) }).parts);
    });
    expect(new Set(drawn).size).toBe(drawn.length);
  });

  it('draws nonsense from another browser as the blend’s defaults, not a crash', () => {
    for (const type of ['long_sword', 'chest', 'shield']) expect(EQUIPMENT_TYPES.some((t) => t.id === type)).toBe(true);
    expect(draw({ metal: 'nonsense', crystal: 'starsteel' }).parts.length).toBeGreaterThan(0);
  });
});

describe('the cache of looks', () => {
  it('keeps the ones used last', () => {
    const cache = new Map<string, number>();
    for (const [i, k] of ['a', 'b', 'c'].entries()) remember(cache, k, i, 3);
    remember(cache, 'a', 0, 3); // used again
    remember(cache, 'd', 3, 3);
    expect([...cache.keys()]).toEqual(['c', 'a', 'd']);
  });
});
