/**
 * The slot rules (docs/forge-rules.md): how strong a core makes a piece, what may go where, and what the other
 * materials add. The promise that matters most to players is that nothing got weaker.
 */
import { describe, expect, it } from 'vitest';
import {
  BLUEPRINTS,
  CRAFTABLE_BLUEPRINTS,
  FAMILY_SHARE,
  ITEM_LEVEL_CAP,
  NOTE_NAME,
  TO_THE_LETTER_NAME,
  MATERIAL_IDS,
  RARITY_ORDER,
  checkSlot,
  fillSlots,
  forgeMaterial,
  generateItem,
  itemLevel,
  patternNote,
  patternOf,
  pieceEffects,
  powerBudget,
  powerOf,
  slotEffects,
  smithFactor,
  validateItem,
  type BlueprintDefinition,
  type FilledSlot,
  type GenerationInput,
  type MaterialId,
  type SlotChoice,
} from '../src';

/** What the anvil makes (the workbench's pieces: bench-slots.test.ts). */
const patterns = CRAFTABLE_BLUEPRINTS.filter((b) => patternOf(b)?.kind === 'forged');
const fill = (bp: BlueprintDefinition, choice?: SlotChoice, skill = 100, rarity: Parameters<typeof fillSlots>[3] = 'mythic'): FilledSlot[] => {
  const r = fillSlots(patternOf(bp)!, choice, skill, rarity);
  if (!r.ok) throw new Error(r.message);
  return r.filled;
};
const make = (bp: BlueprintDefinition, choice: SlotChoice | undefined, skill: number, over: Partial<GenerationInput> = {}) => {
  const slots = fill(bp, choice, 100);
  return generateItem({
    itemId: 'i',
    seed: 'seed',
    blueprintId: bp.id,
    blueprint: bp,
    source: 'quick_forge',
    mode: 'quick',
    materials: slots.map((s) => ({ lotId: s.slot, materialId: s.materialId, quantity: s.quantity, quality: 0.5 })),
    bufferQuantity: bp.buffer.min,
    maker: { id: 'p', name: 'P', mastery: skill },
    createdAt: 1,
    slots,
    forecast: true,
    ...over,
  });
};
const main = (i: ReturnType<typeof make>) => i.result.defense ?? i.result.damage;

describe('patterns: which pieces have slots', () => {
  it('reads the slots from the recipe, and leaves tools and starter gear alone', () => {
    const slots = (id: string) => patternOf(BLUEPRINTS[id])!.slots.map((s) => `${s.slot}:${s.recipe ?? '-'}x${s.quantity}`);
    expect(slots('iron_longsword')).toEqual(['core:iron_orex3', 'frame:ironwoodx1', 'shards:-x1', 'crystal:-x1', 'infusion:-x1']);
    expect(slots('ironglass_longsword')).toEqual(['core:iron_orex2', 'frame:ironwoodx1', 'shards:-x1', 'crystal:ironglassx3', 'infusion:-x1']);
    // A bow's body is timber. A helmet has no frame. Big pieces take two of an added material.
    expect(slots('ironwood_bow').slice(0, 2)).toEqual(['core:ironwoodx4', 'frame:iron_orex1']);
    expect(slots('iron_helmet')[0]).toBe('core:iron_orex2');
    expect(slots('iron_helmet').some((s) => s.startsWith('frame'))).toBe(false);
    expect(slots('iron_chestplate')).toContain('crystal:-x2');
    for (const id of ['iron_pickaxe', 'iron_sickle', 'lashed_axe', 'worn_longsword']) expect(patternOf(BLUEPRINTS[id]), id).toBeNull();
    // Every weapon and piece of armor the anvil makes has slots, a share of the budget, and all its materials in slots.
    for (const b of CRAFTABLE_BLUEPRINTS.filter((x) => x.branch !== 'crafting' && x.family !== 'tool')) {
      expect(patternOf(b), b.id).not.toBeNull();
      expect(patternOf(b)!.extras, b.id).toEqual([]);
      expect(FAMILY_SHARE[b.family], b.id).toBeGreaterThan(0);
    }
  });

  it('keeps a hide grip as it is written', () => {
    const bp = { ...BLUEPRINTS.iron_longsword, materials: [{ materialId: 'starsteel' as const, quantity: 4 }, { materialId: 'scav_leather' as const, quantity: 1 }] };
    expect(patternOf(bp)!.extras).toEqual([{ materialId: 'scav_leather', quantity: 1 }]);
  });
});

describe('what may go where', () => {
  const sword = patternOf(BLUEPRINTS.iron_longsword)!;
  const core = sword.slots[0];
  const crystal = sword.slots[3];

  it('takes only materials of the slot’s kind', () => {
    expect(checkSlot(core, 'frost_glass', 100)).toMatchObject({ ok: false, error: 'wrong_slot' });
    expect(checkSlot(crystal, 'starsteel', 100)).toMatchObject({ ok: false, error: 'wrong_slot' });
    for (const id of ['scav_leather', 'emberleaf', 'healing_salve', 'nonsense', '__proto__', 'constructor']) expect(checkSlot(core, id as MaterialId, 100), id).toMatchObject({ ok: false, error: 'wrong_slot' });
    expect(fillSlots(sword, { blade: 'starsteel' } as SlotChoice, 100)).toMatchObject({ ok: false, error: 'wrong_slot' });
  });

  it('asks for the smith’s level by the material’s rarity', () => {
    expect(checkSlot(core, 'moon_silver', 4)).toMatchObject({ ok: false, error: 'material_level', message: 'Moon silver needs Smithing 5.' });
    expect(checkSlot(core, 'moon_silver', 5).ok).toBe(true);
    expect(checkSlot(core, 'starsteel', 14)).toMatchObject({ ok: false, error: 'material_level' });
    expect(checkSlot(core, 'starsteel', 15).ok).toBe(true);
    expect(checkSlot(core, 'starsteel', NaN)).toMatchObject({ ok: false });
  });

  it('a pattern takes materials up to two rarities above its own, in every slot: mythic ones need an epic pattern', () => {
    const order = RARITY_ORDER;
    for (const id of MATERIAL_IDS) {
      const m = forgeMaterial(id);
      if (!m) continue;
      const slot = m.role === 'metal' ? core : sword.slots.find((s) => s.slot === m.role)!;
      for (const [i, r] of order.entries()) expect(checkSlot(slot, id, 100, r).ok, `${id} in a ${r} pattern`).toBe(id === slot.recipe || m.tier <= i + 2);
    }
    expect(checkSlot(crystal, 'aether_diamond', 100, 'rare')).toMatchObject({ ok: false, error: 'pattern_rarity', message: 'Aether diamond is mythic: it needs an epic pattern or better.' });
    expect(checkSlot(crystal, 'aether_diamond', 100, 'epic').ok).toBe(true);
  });

  it('always takes the recipe as written, whatever its rarity and the smith’s level', () => {
    const bp = { ...BLUEPRINTS.iron_longsword, materials: [{ materialId: 'orichalcum' as const, quantity: 4 }, { materialId: 'chrono_dust' as const, quantity: 2 }] };
    expect(fillSlots(patternOf(bp)!, undefined, 0, 'common').ok).toBe(true);
    expect(fillSlots(patternOf(bp)!, { core: 'orichalcum' }, 0, 'common').ok).toBe(true);
    expect(fillSlots(patternOf(bp)!, { core: 'aurorium_gold' }, 0, 'common').ok).toBe(false);
  });
});

describe('power', () => {
  it('follows the agreed curve, with shares that leave the iron pieces where they were', () => {
    expect([1, 10, 25, 50, 75, 100].map((l) => Math.round(powerBudget(l)))).toEqual([22, 37, 67, 133, 217, 320]);
    for (const b of patterns.filter((x) => x.id.startsWith('iron_') || x.id === 'ironwood_bow' || x.id === 'ironwood_staff')) {
      const base = b.baseDefense ?? b.baseDamage;
      expect(Math.abs(FAMILY_SHARE[b.family]! * powerBudget(Math.max(1, b.masteryRequirement)) - base), b.id).toBeLessThan(0.5);
    }
  });

  it('takes the level from the smith, within what the core reaches, and stops at 30 for now', () => {
    expect([0, 3, 5, 40].map((s) => itemLevel(0, s))).toEqual([1, 3, 5, 5]);
    expect([5, 12, 15, 40].map((s) => itemLevel(1, s))).toEqual([5, 12, 15, 15]);
    expect([15, 22, 30, 100].map((s) => itemLevel(2, s))).toEqual([15, 22, 30, 30]);
    for (const tier of [3, 4, 5]) for (const skill of [30, 70, 100]) expect(itemLevel(tier, skill)).toBe(ITEM_LEVEL_CAP);
    expect(itemLevel(NaN, NaN)).toBe(1);
  });

  it('makes nothing weaker than the old skill formula did: every pattern, every level, every core', () => {
    const cores = MATERIAL_IDS.filter((id) => forgeMaterial(id)?.role === 'metal');
    for (const bp of patterns) {
      for (let skill = 0; skill <= 100; skill += 4) {
        const asWritten = powerOf(bp, fill(bp), skill).power;
        expect(asWritten, `${bp.id} at ${skill}`).toBeGreaterThanOrEqual(smithFactor(skill));
        // A rarer core is never worse than a plainer one.
        const by = RARITY_ORDER.map((_, t) => cores.find((c) => forgeMaterial(c)!.tier === t)).filter((c): c is MaterialId => !!c).map((core) => powerOf(bp, fill(bp, { core }), skill).power);
        for (let i = 1; i < by.length; i++) expect(by[i]).toBeGreaterThanOrEqual(by[i - 1]);
      }
    }
  });

  it('keeps ironglass armour ahead of iron, as it was', () => {
    for (const skill of [8, 20, 60]) {
      const glass = main(make(BLUEPRINTS.ironglass_chestplate, undefined, skill));
      expect(glass).toBeGreaterThan(main(make(BLUEPRINTS.iron_chestplate, undefined, skill)));
      expect(glass).toBeGreaterThanOrEqual(Math.round(26 * smithFactor(skill)));
    }
  });

  it('gives the design’s numbers: a chestplate from iron at Smithing 3 to starsteel at 30, and no more at 100', () => {
    const chest = (core: MaterialId, skill: number) => main(make({ ...BLUEPRINTS.iron_chestplate, buffer: { ...BLUEPRINTS.iron_chestplate.buffer, min: 0 } }, { core }, skill));
    expect(chest('iron_ore', 3)).toBeLessThanOrEqual(20);
    expect(chest('bone_ash', 15)).toBe(36);
    expect(chest('starsteel', 30)).toBe(61);
    expect(chest('aurorium_gold', 70)).toBe(61);
    expect(chest('starsteel', 15)).toBeLessThan(chest('starsteel', 30));
  });

  it('makes a better found pattern stronger', () => {
    const bp = BLUEPRINTS.iron_longsword;
    const f = fill(bp, { core: 'starsteel' });
    expect(powerOf(bp, f, 30, 'mythic').power / powerOf(bp, f, 30, 'common').power).toBeCloseTo(1.25, 5);
  });
});

describe('what the other materials add', () => {
  it('lists each one on the piece, with its slot, and applies just what it says', () => {
    const bp = BLUEPRINTS.iron_longsword;
    const plain = make(bp, undefined, 30);
    expect(plain.result.affixes).toEqual([]);
    const crit = make(bp, { shards: 'storm_quartz' }, 30);
    expect(crit.result.affixes).toEqual([{ id: 'shards_shard_edge', name: 'Shard edge', description: '+2.5% critical chance', slot: 'shards' }]);
    expect(crit.result.critChance - plain.result.critChance).toBeCloseTo(0.025, 5);
    const speed = make(bp, { crystal: 'glacial_heart', infusion: 'arc_oil' }, 30);
    expect(speed.result.affixes.map((a) => [a.name, a.description, a.slot])).toEqual([['Frostward', '+9.3% stagger', 'crystal'], ['Storm infusion', '+2.5% attack speed', 'infusion']]);
    expect(speed.result.attackSpeed).toBeCloseTo(plain.result.attackSpeed * 1.025, 3);
    expect(speed.result.stagger).toBeCloseTo(plain.result.stagger * 1.093, 0);
    expect(validateItem(speed)).toBe(true);
  });

  it('a common material adds 1, and flux in the infusion slot adds nothing', () => {
    const sword = BLUEPRINTS.iron_longsword;
    expect(main(make(sword, { shards: 'rime_flint' }, 30))).toBe(main(make(sword, undefined, 30)) + 1);
    const chest = BLUEPRINTS.iron_chestplate;
    expect(main(make(chest, { infusion: 'copper' }, 30))).toBe(main(make(chest, undefined, 30)) + 1);
    const fluxed = make(chest, { infusion: 'binding_flux' }, 30);
    expect(fluxed.result).toEqual(make(chest, undefined, 30).result);
  });

  it('a metal frame in place of timber is heavier; a rarer one costs less stamina', () => {
    const bp = BLUEPRINTS.iron_longsword;
    const plain = make(bp, undefined, 30);
    const metal = make(bp, { frame: 'starsteel' }, 30);
    expect(metal.result.affixes).toEqual([{ id: 'frame_starsteel_frame', name: 'Starsteel frame', description: '+4% stagger, -2% attack speed, -2% stamina cost', slot: 'frame' }]);
    expect(metal.result.attackSpeed).toBeLessThan(plain.result.attackSpeed);
    expect(metal.result.stagger).toBeGreaterThan(plain.result.stagger);
    expect(metal.result.staminaCostMultiplier).toBeLessThan(plain.result.staminaCostMultiplier);
    expect(make(bp, { frame: 'frostpine' }, 30).result).toEqual(plain.result);
  });

  it('every material a slot takes adds something stated, on weapons and armor, and more the rarer it is', () => {
    const pattern = patternOf(BLUEPRINTS.iron_longsword)!;
    const size = (id: MaterialId, slot: 'shards' | 'crystal' | 'infusion', armor: boolean) => {
      const e = slotEffects(pattern, [{ slot, materialId: id, quantity: 1, recipe: false }], armor);
      expect(e.affixes, id).toHaveLength(id === 'binding_flux' ? 0 : 1);
      if (e.affixes[0]) expect(e.affixes[0].description, id).toMatch(/^[+-]\d+(\.\d+)?%? (damage|defense|attack speed|stagger|stamina cost|critical chance|max health|max stamina)$/);
      return e;
    };
    let seen = 0;
    for (const id of MATERIAL_IDS) {
      const m = forgeMaterial(id);
      if (!m || m.role === 'metal') continue;
      size(id, m.role, false);
      size(id, m.role, true);
      seen++;
    }
    expect(seen).toBe(59); // the 82 forge resources but the 23 metals and timbers
    expect(size('void_flake', 'shards', true).defense).toBeGreaterThan(size('storm_quartz', 'shards', true).defense);
  });

  it('an added shard’s quality doesn’t change the piece’s own', () => {
    const bp = BLUEPRINTS.iron_longsword;
    const slots = fill(bp, { shards: 'storm_quartz' });
    const at = (q: number) => make(bp, { shards: 'storm_quartz' }, 30, { materials: slots.map((s) => ({ lotId: s.slot, materialId: s.materialId, quantity: s.quantity, quality: s.slot === 'shards' ? q : 0.5 })) });
    expect(at(0).result).toEqual(at(1).result);
    expect(at(0).materialQuality).toBe(0.5);
  });
});

describe('what a found pattern adds', () => {
  const found = (id: string, base = 'iron_longsword'): BlueprintDefinition => ({ ...BLUEPRINTS[base], id, name: 'Found' });
  const effects = (bp: BlueprintDefinition, choice?: SlotChoice, rarity: Parameters<typeof fillSlots>[3] = 'rare') => pieceEffects(bp, patternOf(bp)!, fill(bp, choice), rarity);

  it('a note its smith left: always the same for a pattern, stronger the rarer it is, none on a common one', () => {
    const bp = found('gbp_a');
    expect(patternNote(bp, 'rare')).toEqual(patternNote(bp, 'rare'));
    expect(patternNote(bp, 'common').affixes).toEqual([]);
    const size = (r: 'uncommon' | 'mythic') => Number(/[\d.]+/.exec(patternNote(bp, r).affixes[0].description)![0]);
    expect(size('mythic')).toBeGreaterThan(size('uncommon'));
    // Every kind of note turns up, and each says one of the game's own stats.
    for (const base of ['iron_longsword', 'iron_chestplate']) {
      const kinds = new Set(Array.from({ length: 200 }, (_, i) => patternNote(found(`gbp_${i}`, base), 'rare').affixes[0].description));
      expect(kinds.size, base).toBe(base === 'iron_longsword' ? 5 : 3);
      for (const k of kinds) expect(k).toMatch(/^[+-]\d+(\.\d+)?%? (damage|defense|attack speed|stagger|stamina cost|critical chance|max health|max stamina)$/);
    }
    // Standard patterns, tools and workbench recipes have none.
    expect(patternNote(BLUEPRINTS.iron_longsword, 'mythic').affixes).toEqual([]);
    expect(patternNote({ ...BLUEPRINTS.iron_pickaxe, id: 'gbp_x' }, 'mythic').affixes).toEqual([]);
  });

  it('a little more when it is made to the letter, and not when anything is changed or added', () => {
    const names = (choice?: SlotChoice) => effects(found('gbp_a'), choice).affixes.map((a) => a.name);
    expect(names()).toEqual([NOTE_NAME, TO_THE_LETTER_NAME]);
    expect(names({ core: 'iron_ore' })).toContain(TO_THE_LETTER_NAME);
    expect(names({ core: 'starsteel' })).toEqual([NOTE_NAME]);
    expect(names({ shards: 'storm_quartz' })).toEqual([NOTE_NAME, 'Shard edge']);
    expect(effects(BLUEPRINTS.iron_longsword).affixes).toEqual([]);
  });

  it('both are on the piece, and do what they say', () => {
    const bp = { ...found('gbp_shield', 'iron_shield') };
    const item = make(bp, undefined, 30, { patternRarity: 'rare', blueprint: bp });
    const notes = item.result.affixes.filter((a) => a.slot === 'pattern').map((a) => a.name);
    expect(notes).toEqual([NOTE_NAME, TO_THE_LETTER_NAME]);
    const swapped = make(bp, { frame: 'frostpine' }, 30, { patternRarity: 'rare', blueprint: bp });
    expect(item.result.defense! / swapped.result.defense!).toBeCloseTo(1.05, 1);
    expect(validateItem(item)).toBe(true);
  });
});

describe('the record on the piece', () => {
  it('says what filled each slot, its level and its power; pieces made without slots don’t', () => {
    const it1 = make(BLUEPRINTS.iron_longsword, { core: 'starsteel', crystal: 'ember_opal' }, 22);
    expect(it1.forge.slots).toEqual({ core: 'starsteel', frame: 'ironwood', crystal: 'ember_opal' });
    expect(it1.forge.level).toBe(22);
    expect(it1.forge.power).toBeGreaterThan(it1.forge.smithFactor);
    const old = make(BLUEPRINTS.iron_longsword, undefined, 22, { slots: undefined });
    expect(old.forge).not.toHaveProperty('slots');
    expect(old.result.damage).toBe(Math.round(20 * smithFactor(22) * (1 + 0.04 * Math.log1p(old.buffer.quantity / old.buffer.standardBatch))));
  });

  it('a forecast has a middling roll and none of the rolled affixes; the real piece keeps the slots’ own', () => {
    const real = Array.from({ length: 40 }, (_, i) => make(BLUEPRINTS.iron_longsword, { shards: 'storm_quartz' }, 60, { forecast: false, seed: `s${i}` }));
    for (const r of real) expect(r.result.affixes[0].slot).toBe('shards');
    expect(real.some((r) => r.result.affixes.length > 1)).toBe(true);
    expect(make(BLUEPRINTS.iron_longsword, { shards: 'storm_quartz' }, 60).result.affixes).toHaveLength(1);
  });
});
