/**
 * The creative director's blueprint generator (docs/blueprint-contract.md section 1): rarity from resources,
 * item level and potential; looks from the area's resources; consistent set designs; worth fixed by rarity.
 */
import { describe, expect, it } from 'vitest';
import { BLUEPRINT_WORTH, RARITY_ORDER, RESOURCE_RARITY, blueprintWorth, generateBlueprint, validateBlueprint, type BlueprintArea, type BlueprintContext } from '@alloy/item-gen';

const AREAS: BlueprintArea[] = ['village', 'trail', 'quarry', 'foundry'];
const LOOK = /^[a-z0-9_]+(:[a-z0-9_]*){0,2}$/;
const BLENDS = ['emberhold_smithy', 'ironwood_ranger', 'quarry_glass', 'foundry_core', 'prism_ember', 'coalward', 'briarheart', 'ion_assembly', 'solar_aurorium', 'voidwake', 'frostglass', 'moonwire'];

describe('found blueprint generator', () => {
  it('is deterministic, sealed and versioned', () => {
    const ctx: BlueprintContext = { area: 'trail', source: 'enemy', sourceId: 'scavenger', level: 3 };
    const a = generateBlueprint('g-1', ctx);
    expect(generateBlueprint('g-1', ctx)).toEqual(a);
    expect(validateBlueprint(a)).toBe(true);
    expect(a.generator).toEqual({ name: 'frontier', version: 1 });
  });

  it('classifies every game material', () => {
    for (const r of Object.values(RESOURCE_RARITY)) expect(RARITY_ORDER).toContain(r);
    expect(RESOURCE_RARITY.ironglass).toBe('uncommon');
  });

  it('prices blueprints by rarity alone (stepped by level)', () => {
    for (const area of AREAS)
      for (let i = 0; i < 40; i++) {
        const bp = generateBlueprint(`w-${i}`, { area, source: 'chest', sourceId: 'c', level: 1 + (i % 10) });
        expect(bp.worth).toBe(blueprintWorth(bp.rarity, bp.context.level));
      }
    const order = RARITY_ORDER.map((r) => BLUEPRINT_WORTH[r]);
    expect([...order].sort((x, y) => x - y)).toEqual(order);
  });

  it('gives looks the protocol and the game’s look generator accept, themed by area', () => {
    for (const area of AREAS)
      for (let i = 0; i < 30; i++) {
        const bp = generateBlueprint(`l-${i}`, { area, source: 'enemy', sourceId: 'x', level: 5 });
        const look = bp.piece.look;
        if (!look) continue;
        expect(LOOK.test([look.type, look.shape ?? '', look.blend ?? ''].join(':'))).toBe(true);
        expect(BLENDS).toContain(look.blend);
      }
  });

  it('keeps one design across every piece of a set', () => {
    const seen = new Map<string, Set<string>>();
    for (const area of AREAS)
      for (let i = 0; i < 600; i++) {
        const bp = generateBlueprint(`s-${i}`, { area, source: 'chest', sourceId: 'c', level: 6 });
        if (!bp.set || !bp.piece.look) continue;
        const key = `${bp.set.id}:${bp.piece.look.type}`;
        if (!seen.has(key)) seen.set(key, new Set());
        seen.get(key)!.add(`${bp.piece.look.shape}:${bp.piece.look.blend}`);
        expect(RARITY_ORDER.indexOf(bp.rarity)).toBeGreaterThanOrEqual(2);
      }
    expect(seen.size).toBeGreaterThan(0);
    for (const designs of seen.values()) expect(designs.size).toBe(1);
  });

  it('makes rarer blueprints at higher item levels', () => {
    const avg = (level: number) => {
      let t = 0;
      for (let i = 0; i < 300; i++) t += RARITY_ORDER.indexOf(generateBlueprint(`a-${i}`, { area: 'quarry', source: 'enemy', sourceId: 'x', level }).rarity);
      return t / 300;
    };
    expect(avg(10)).toBeGreaterThan(avg(1) + 0.5);
  });
});
