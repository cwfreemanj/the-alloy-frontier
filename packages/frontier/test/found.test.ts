/** Stage 5: found blueprints on the new paths come from the frontier generator, converted for the game. */
import { describe, expect, it } from 'vitest';
import { BLUEPRINTS, generateBlueprint, patternOf, sealBlueprint, validateBlueprint, type BlueprintContext, type GeneratedBlueprint } from '@alloy/item-gen';
import { blueprintAreaOf, blueprintWhereOf } from '@alloy/world';
import { BRANCHES, GAME_BRANCHES, PATH_BLENDS, designFor, foundBlueprint } from '../src';

const AREAS = ['ashfall', 'rimeglass', 'thornveil'] as const;
const ctx = (area: (typeof AREAS)[number], depth = 1, level = 12, source: BlueprintContext['source'] = 'enemy', sourceId = 'x'): BlueprintContext => ({ area, source, sourceId, level, depth });
function first(pred: (b: GeneratedBlueprint) => boolean, c: BlueprintContext): GeneratedBlueprint {
  for (let i = 0; i < 2000; i++) {
    const b = foundBlueprint(`find-${i}`, c);
    if (pred(b)) return b;
  }
  throw new Error('none found');
}

describe('foundBlueprint', () => {
  it('leaves the first slice\'s areas to item-gen\'s generator, unchanged', () => {
    for (const area of ['village', 'trail', 'quarry', 'foundry'] as const) {
      const c: BlueprintContext = { area, source: 'enemy', sourceId: 'scavenger', level: 4 };
      expect(foundBlueprint('same-seed', c)).toEqual(generateBlueprint('same-seed', c));
    }
  });

  it('every find on the new paths is a valid, sealed blueprint of an item the game can make', () => {
    const makeable = new Set(Object.values(GAME_BRANCHES).flat());
    for (const area of AREAS)
      for (let depth = 1; depth <= 3; depth++)
        for (let i = 0; i < 120; i++) {
          const b = foundBlueprint(`sweep-${i}`, ctx(area, depth, 6 + 10 * depth));
          expect(validateBlueprint(b), b.id).toBe(true);
          expect(makeable.has(b.piece.itemBranch!), b.piece.itemBranch).toBe(true);
          expect(BRANCHES[b.piece.itemBranch!].tree).toBe(b.requirement.branch);
          expect(b.context).toMatchObject({ area, depth });
          expect(b.generator.name).toBe('frontier-paths');
          if (b.requirement.branch === 'alchemy') {
            expect(b.piece.branch).toBe('alchemy');
            expect(b.brew).toBeDefined();
          } else {
            expect(b.brew).toBeUndefined();
            expect(b.piece.branch ?? 'smithing').toBe(b.requirement.branch);
            expect(b.piece.craftable).toBe(true);
            if (b.piece.look?.blend) expect(PATH_BLENDS[area]).toContain(b.piece.look.blend);
          }
        }
  });

  it('every weapon and piece of armor found on the paths has a metal or timber core (Emberhold iron used to be dropped)', () => {
    let iron = 0;
    for (const area of AREAS)
      for (let depth = 1; depth <= 3; depth++)
        for (let i = 0; i < 300; i++) {
          const b = foundBlueprint(`core-${i}`, ctx(area, depth, 6 + 10 * depth));
          if (b.requirement.branch !== 'smithing' || b.piece.family === 'tool') continue;
          const core = patternOf(b.piece)?.slots[0];
          expect(core, `${b.name}: ${JSON.stringify(b.piece.materials)}`).toMatchObject({ slot: 'core' });
          if (core!.recipe === 'iron_ore') iron++;
        }
    expect(iron).toBeGreaterThan(0);
  });

  it('finds the newer weapons too: short swords, greatswords, daggers, axes, staves and bows', () => {
    for (const [branch, family, word] of [['short_sword', 'shortsword', 'Short Sword'], ['greatsword', 'greatsword', 'Greatsword'], ['dagger', 'dagger', 'Dagger'], ['axe', 'axe', 'Axe'], ['staff', 'staff', 'Staff'], ['bow', 'bow', 'Bow']] as const) {
      for (const depth of [1, 3]) {
        const b = first((x) => x.piece.itemBranch === branch, ctx('rimeglass', depth, 10 + 5 * depth));
        expect(validateBlueprint(b), branch).toBe(true);
        expect(b.piece.family, branch).toBe(family);
        expect(b.name, branch).toContain(word);
        expect(b.piece.baseDamage, branch).toBeGreaterThanOrEqual(BLUEPRINTS[`iron${['staff', 'bow'].includes(branch) ? 'wood' : ''}_${family}`].baseDamage);
      }
    }
  });

  it('finds the rest of a suit too: pauldrons, gauntlets and sabatons, on their own slots and looks (playtest 2026-11-29)', () => {
    for (const [branch, slot, look] of [['pauldrons', 'shoulders', 'pauldrons'], ['gauntlets', 'hands', 'gloves'], ['sabatons', 'feet', 'boots']] as const) {
      const b = first((x) => x.piece.itemBranch === branch, ctx('ashfall', 2, 16));
      expect(validateBlueprint(b), branch).toBe(true);
      expect(b.piece.equip?.slot, branch).toBe(slot);
      expect(b.piece.look?.type, branch).toBe(look);
      expect(b.piece.baseDefense, branch).toBeGreaterThan(0);
    }
  });

  it('is deterministic, and differs by path', () => {
    expect(foundBlueprint('s1', ctx('ashfall'))).toEqual(foundBlueprint('s1', ctx('ashfall')));
    expect(foundBlueprint('s1', ctx('ashfall')).id).not.toBe(foundBlueprint('s1', ctx('rimeglass')).id);
  });

  it('asks for the path\'s own materials and keeps the design\'s lore', () => {
    const b = first((x) => x.requirement.branch === 'smithing', ctx('rimeglass', 2, 20));
    const design = designFor(b.seed, b.context);
    for (const m of b.piece.materials) expect(design.materials.map((d) => d.id)).toContain(m.materialId);
    expect(b.lore).toContain(b.name);
    expect(b.piece.description).toMatch(/pattern from/);
  });

  it('builds on the game\'s own pattern: the same family, slot and steps, stronger by rarity', () => {
    const b = first((x) => x.piece.itemBranch === 'long_sword' && x.rarity === 'rare', ctx('ashfall', 1, 14));
    const base = BLUEPRINTS.iron_longsword;
    expect(b.piece.family).toBe(base.family);
    expect(b.piece.equip).toEqual(base.equip);
    expect(b.piece.baseDamage).toBeGreaterThan(base.baseDamage);
    expect(b.piece.masteryRequirement).toBe(base.masteryRequirement + 3 * 2);
  });

  it('an elite on its own path drops elite designs (its lore names it)', () => {
    const b = foundBlueprint('elite-1', ctx('ashfall', 3, 30, 'enemy', 'magma_warden'));
    expect(b.lore).toContain('Magma Warden');
  });

  it('names a plain design by its path and the item, not the branch label', () => {
    for (let i = 0; i < 200; i++) {
      const b = foundBlueprint(`name-${i}`, ctx('thornveil', 1, 6));
      expect(b.name).not.toMatch(/Lashed tools|Pickaxes|Wood axes|Sickles/);
      expect(b.name.length).toBeLessThanOrEqual(48);
    }
    const plain = first((x) => x.rarity === 'uncommon' && !x.set, ctx('thornveil', 1, 6));
    expect(plain.name.startsWith('Thornveil ')).toBe(true);
  });

  it('an Alchemy find teaches a better potion from the path\'s herbs', () => {
    const b = first((x) => !!x.brew, ctx('thornveil', 1, 10));
    expect(['healing_salve', 'stamina_tonic']).toContain(b.brew!.output);
    expect(b.brew!.quality).toBeGreaterThan(0);
    expect(b.brew!.inputs.length).toBeGreaterThan(0);
  });
});

describe('sealing and validation', () => {
  it('a changed recipe breaks the seal; a recipe without an Alchemy piece is refused', () => {
    const b = first((x) => !!x.brew, ctx('rimeglass', 1, 10));
    expect(validateBlueprint({ ...b, brew: { ...b.brew!, quality: 0.3 } })).toBe(false);
    const { integrity: _i, ...rest } = b;
    expect(validateBlueprint(sealBlueprint({ ...rest, brew: { ...b.brew!, extra: 9 } }))).toBe(false);
    const sword = first((x) => x.requirement.branch === 'smithing', ctx('rimeglass'));
    const { integrity: _j, ...swordRest } = sword;
    expect(validateBlueprint(sealBlueprint({ ...swordRest, brew: b.brew }))).toBe(false);
    const { brew: _w, integrity: _k, ...noRecipe } = b;
    expect(validateBlueprint(sealBlueprint(noRecipe))).toBe(false);
    expect(validateBlueprint(sealBlueprint({ ...swordRest, context: { ...sword.context, depth: 7 } }))).toBe(false);
  });
});

describe('where finds come from', () => {
  it('a zone on a new path is its path, with the zone\'s depth', () => {
    expect(blueprintWhereOf('cinder_steps')).toEqual({ area: 'ashfall', depth: 1 });
    expect(blueprintWhereOf('ember_caldera')).toEqual({ area: 'ashfall', depth: 3 });
    expect(blueprintAreaOf('quarry')).toBe('quarry');
    expect(blueprintWhereOf('trail')).toEqual({ area: 'trail' });
  });
});
