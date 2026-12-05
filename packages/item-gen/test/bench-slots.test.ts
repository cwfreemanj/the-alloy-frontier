/**
 * Choosing materials at the workbench (docs/forge-rules.md): rings, necklaces and capes. As at the anvil, nothing may get
 * weaker, and what a part says it adds is what the piece gives.
 */
import { describe, expect, it } from 'vitest';
import {
  BLUEPRINTS,
  CLOTH_BLEND,
  MATERIALS,
  MATERIAL_IDS,
  NOTE_NAME_BENCH,
  RARITY_ORDER,
  TO_THE_LETTER_NAME,
  checkSlot,
  fillSlots,
  forgeMaterial,
  generateItem,
  letterText,
  lookFromCode,
  lookOfPiece,
  materialFactor,
  patternNote,
  patternOf,
  powerOf,
  sentLook,
  slotMaterial,
  slotName,
  smithFactor,
  validateItem,
  type BlueprintDefinition,
  type MaterialId,
  type Rarity,
  type SlotChoice,
} from '../src';

const BENCH = ['iron_band', 'ironglass_ring', 'ember_pendant', 'emberleaf_cloak'];
const make = (bp: BlueprintDefinition, skill: number, choice?: SlotChoice, rarity: Rarity = 'common') => {
  const f = fillSlots(patternOf(bp)!, choice, 100, 'mythic');
  if (!f.ok) throw new Error(f.message);
  return generateItem({
    itemId: 'i',
    seed: 's',
    blueprintId: bp.id,
    blueprint: bp,
    source: 'quick_forge',
    mode: 'quick',
    materials: f.filled.map((x) => ({ lotId: x.slot, materialId: x.materialId, quantity: x.quantity, quality: 0.5 })),
    bufferQuantity: bp.buffer.min,
    maker: { id: 'p', name: 'P', mastery: skill },
    createdAt: 1,
    slots: f.filled,
    patternRarity: rarity,
    forecast: true,
  });
};
const before = (bp: BlueprintDefinition, skill: number) =>
  generateItem({ itemId: 'i', seed: 's', blueprintId: bp.id, source: 'quick_forge', mode: 'quick', materials: [], bufferQuantity: bp.buffer.min, maker: { id: 'p', name: 'P', mastery: skill }, createdAt: 1, forecast: true });
const slots = (id: string) => patternOf(BLUEPRINTS[id])!.slots.map((s) => `${slotName(s.slot, s.of)}:${s.recipe ?? '-'}x${s.quantity}`);

describe('the parts of a workbench piece', () => {
  it('a ring and a necklace: a metal, a stone, an infusion. A cape: cloth, lining, clasp, brooch, infusion', () => {
    expect(slots('iron_band')).toEqual(['Metal:iron_orex2', 'Stone:-x1', 'Infusion:-x1']);
    expect(slots('ironglass_ring')).toEqual(['Metal:iron_orex1', 'Stone:ironglassx2', 'Infusion:-x1']);
    expect(slots('ember_pendant')).toEqual(['Metal:iron_orex2', 'Stone:ironglassx1', 'Infusion:-x1']);
    expect(slots('emberleaf_cloak')).toEqual(['Cloth:emberleafx4', 'Lining:-x2', 'Clasp:ironwoodx1', 'Brooch:-x1', 'Infusion:-x1']);
    for (const id of BENCH) expect(patternOf(BLUEPRINTS[id])!.extras, id).toEqual([]);
  });

  it('takes hides and fibres as cloth, and nothing else', () => {
    const cloth = MATERIAL_IDS.filter((id) => slotMaterial(id)?.takes === 'cloth');
    expect(cloth.length).toBe(10);
    for (const id of cloth) expect(['hide', 'fibre'], id).toContain(MATERIALS[id].kind);
    // What the forge knows is the same to a slot; herbs, food and potions are neither.
    for (const id of MATERIAL_IDS) if (forgeMaterial(id)) expect(slotMaterial(id), id).toEqual({ takes: forgeMaterial(id)!.role, lead: forgeMaterial(id)!.lead, tier: forgeMaterial(id)!.tier });
    expect(slotMaterial('emberleaf')).toBeNull();
    const [core, lining] = patternOf(BLUEPRINTS.emberleaf_cloak)!.slots;
    expect(checkSlot(core, 'emberleaf', 1).ok).toBe(true); // the recipe's own
    expect(checkSlot(lining, 'emberleaf', 100)).toMatchObject({ ok: false, error: 'wrong_slot', message: 'Emberleaf can’t go there: the lining takes a hide or a fibre.' });
    expect(checkSlot(core, 'starsteel', 100)).toMatchObject({ ok: false, error: 'wrong_slot' });
  });

  it('asks for Crafting, not Smithing, and keeps the pattern’s reach', () => {
    const stone = patternOf(BLUEPRINTS.iron_band)!.slots[1];
    expect(checkSlot(stone, 'ember_opal', 14)).toMatchObject({ ok: false, error: 'material_level', message: 'Ember opal needs Crafting 15.' });
    expect(checkSlot(stone, 'ember_opal', 15).ok).toBe(true);
    expect(checkSlot(stone, 'dawn_topaz', 99)).toMatchObject({ ok: false, error: 'pattern_rarity' });
    expect(checkSlot(stone, 'dawn_topaz', 99, 'uncommon').ok).toBe(true);
  });
});

describe('how strong it is', () => {
  it('makes nothing weaker than before: every piece, every level', () => {
    for (const id of BENCH)
      for (let skill = 0; skill <= 100; skill += 5) {
        const bp = BLUEPRINTS[id];
        const was = before(bp, skill).result;
        const now = make(bp, skill).result;
        expect(now.defense ?? 0, `${id} at ${skill}`).toBeGreaterThanOrEqual(was.defense ?? 0);
        for (const k of ['maxHealth', 'maxStamina'] as const) expect(now.bonuses?.[k] ?? 0, `${id} at ${skill}`).toBeGreaterThanOrEqual(was.bonuses?.[k] ?? 0);
        for (const [a, v] of Object.entries(was.bonuses?.attributes ?? {})) expect(now.bonuses?.attributes?.[a] ?? 0, `${id} at ${skill}`).toBeGreaterThanOrEqual(v);
      }
  });

  it('grows with the core as armor does: a rare one at Crafting 30 is about three times a plain one', () => {
    const cape = (core: MaterialId, skill: number) => make(BLUEPRINTS.emberleaf_cloak, skill, { core }).result;
    expect(cape('flax_fibre', 1)).toMatchObject({ defense: 3, bonuses: { maxStamina: 8 } });
    expect(cape('rime_down', 30)).toMatchObject({ defense: 11, bonuses: { maxStamina: 30 } });
    const strength = (core: MaterialId, skill: number) => make(BLUEPRINTS.iron_band, skill, { core }).result.bonuses!.attributes!.strength;
    expect([strength('iron_ore', 1), strength('starsteel', 15), strength('starsteel', 30), strength('aurorium_gold', 100)]).toEqual([1, 2, 3, 3]);
    // Never worse for a rarer core.
    for (const id of BENCH) {
      const bp = BLUEPRINTS[id];
      const takes = patternOf(bp)!.slots[0].takes;
      const by = RARITY_ORDER.map((_, t) => MATERIAL_IDS.find((m) => slotMaterial(m)?.takes === takes && slotMaterial(m)!.tier === t)).filter((m): m is MaterialId => !!m);
      for (const skill of [1, 20, 60]) {
        const p = by.map((core) => {
          const f = fillSlots(patternOf(bp)!, { core }, 100, 'mythic');
          return f.ok ? powerOf(bp, f.filled, skill).power : NaN;
        });
        for (const [i, v] of p.entries()) expect(v, `${id} ${by[i]}`).toBeGreaterThanOrEqual(i ? p[i - 1] : smithFactor(skill));
      }
    }
  });

  it('a found pattern is better by its rarity', () => {
    const bp = { ...BLUEPRINTS.ember_pendant, id: 'gbp_pendant', name: 'Rimeglass Necklace' };
    const f = fillSlots(patternOf(bp)!, { core: 'starsteel' }, 100, 'rare');
    if (!f.ok) throw new Error(f.message);
    expect(powerOf(bp, f.filled, 30, 'rare').power).toBeCloseTo(powerOf(bp, f.filled, 30).power * 1.1, 6);
    expect(materialFactor(0.5)).toBe(1); // (the table above is at this quality)
  });
});

describe('what the other parts add', () => {
  const fx = (id: string, choice: SlotChoice) => make(BLUEPRINTS[id], 30, choice).result.affixes.map((a) => `${a.slot} ${a.name}: ${a.description}`);

  it('a stone gives an attribute, a point for each rarity', () => {
    expect(fx('iron_band', { crystal: 'ember_opal' })).toEqual(['crystal Emberblood: +2 Strength']);
    expect(fx('iron_band', { crystal: 'ironglass' })).toEqual(['crystal Clarity: +1 Dexterity']);
    expect(fx('ember_pendant', { crystal: 'verdant_emerald' })).toEqual(['crystal Regrowth: +5 Vitality']);
    // Every stone there is gives something, and it's added to the ring.
    const plain = make(BLUEPRINTS.iron_band, 30).result.bonuses!.attributes!;
    for (const id of MATERIAL_IDS.filter((m) => slotMaterial(m)?.takes === 'crystal')) {
      const it = make(BLUEPRINTS.iron_band, 30, { crystal: id });
      const [, n, name] = /^\+(\d) (\w+)$/.exec(it.result.affixes[0].description)!;
      const key = name.toLowerCase();
      expect(it.result.bonuses!.attributes![key] - (plain[key] ?? 0), id).toBe(Number(n));
      expect(Number(n), id).toBe(Math.max(1, slotMaterial(id)!.tier));
    }
  });

  it('a cape’s lining is warm or light, and its clasp and brooch add what they say', () => {
    expect(fx('emberleaf_cloak', { lining: 'scav_leather' })).toEqual(['lining Scavenger leather lining: +5 max health']);
    expect(fx('emberleaf_cloak', { lining: 'veil_silk' })).toEqual(['lining Thornveil silk lining: +11 max stamina']);
    expect(fx('emberleaf_cloak', { frame: 'starsteel', crystal: 'glacial_heart' })).toEqual(['frame Starsteel clasp: +4 max stamina', 'crystal Frostward: +12 max health']);
  });

  it('every effect is one a ring or a cape really gives: nothing raises a defense that isn’t there', () => {
    for (const id of ['iron_band', 'emberleaf_cloak'])
      for (const s of patternOf(BLUEPRINTS[id])!.slots.slice(1))
        for (const m of MATERIAL_IDS.filter((x) => slotMaterial(x)?.takes === s.takes)) {
          const plain = make(BLUEPRINTS[id], 30).result;
          const it = make(BLUEPRINTS[id], 30, { [s.slot]: m });
          expect(validateItem(it), `${id} ${m}`).toBe(true);
          for (const a of it.result.affixes) {
            expect(a.description, `${id} ${m}`).toMatch(/^\+\d+ (max health|max stamina|Strength|Dexterity|Vitality|Endurance)$/);
            expect(it.result.rating, `${id} ${m}`).toBeGreaterThan(plain.rating);
          }
        }
  });

  it('a found one has its maker’s note, and something for being made as written', () => {
    const bp = { ...BLUEPRINTS.iron_band, id: 'gbp_ring', name: 'Ashfall Ring' };
    const written = make(bp, 10, undefined, 'rare').result.affixes;
    expect(written.map((a) => a.name)).toEqual([NOTE_NAME_BENCH, TO_THE_LETTER_NAME]);
    expect(written[0].description).toBe(patternNote(bp, 'rare').affixes[0].description);
    expect(letterText(bp)).toBe('+6 max health');
    expect(written[1].description).toBe(letterText(bp));
    expect(letterText(BLUEPRINTS.iron_longsword)).toBe('+5%');
    expect(make(bp, 10, { crystal: 'ironglass' }, 'rare').result.affixes.map((a) => a.name)).toEqual([NOTE_NAME_BENCH, 'Clarity']);
  });
});

describe('what it’s called and looks like', () => {
  it('is named for what was swapped', () => {
    const name = (id: string, choice?: SlotChoice) => make(BLUEPRINTS[id], 30, choice).displayName;
    for (const id of BENCH) expect(name(id)).toBe(BLUEPRINTS[id].name);
    expect(name('iron_band', { core: 'starsteel' })).toBe('Starsteel Signet Band');
    expect(name('ironglass_ring', { crystal: 'ember_opal' })).toBe('Ember Opal Focus Ring');
    expect(name('ironglass_ring', { core: 'starsteel' })).toBe('Ironglass Focus Ring');
    expect(name('ember_pendant', { crystal: 'dusk_ruby' })).toBe('Dusk Ruby Pendant');
    expect(name('emberleaf_cloak', { core: 'rime_down' })).toBe('Rime Down Weave Cloak');
    expect(name('emberleaf_cloak', { core: 'scav_leather', lining: 'flax_fibre' })).toBe('Scavenger Leather Cloak');
  });

  it('is drawn from its metal and stone, or for a cape in the blend nearest its cloth, and others see it', () => {
    const ring = make(BLUEPRINTS.ironglass_ring, 30, { core: 'starsteel', crystal: 'ember_opal' });
    expect(lookOfPiece(ring)).toEqual({ ...BLUEPRINTS.ironglass_ring.look, made: { metal: 'starsteel', crystal: 'ember_opal' } });
    // A signet with a stone in it is drawn with a setting to hold it.
    expect(lookOfPiece(make(BLUEPRINTS.iron_band, 30, { crystal: 'ember_opal' }))).toEqual({ ...BLUEPRINTS.iron_band.look, shape: 'setting', made: { crystal: 'ember_opal' } });
    expect(lookOfPiece(make(BLUEPRINTS.iron_band, 30, { core: 'starsteel' }))!.shape).toBe(BLUEPRINTS.iron_band.look!.shape);
    const cape = make(BLUEPRINTS.emberleaf_cloak, 30, { core: 'rime_down', crystal: 'ember_opal' });
    expect(lookOfPiece(cape)).toEqual({ ...BLUEPRINTS.emberleaf_cloak.look, blend: 'frostglass', made: { crystal: 'ember_opal' } });
    expect(lookFromCode(sentLook(cape))).toEqual(lookOfPiece(cape));
    expect(sentLook(make(BLUEPRINTS.emberleaf_cloak, 30, { core: 'rime_down' }))).toBe('cape:cloak:frostglass');
    // As written (or with only a lining, which doesn't show), it's the designer's look and needs no sending.
    expect(sentLook(make(BLUEPRINTS.emberleaf_cloak, 30))).toBeUndefined();
    expect(sentLook(make(BLUEPRINTS.emberleaf_cloak, 30, { lining: 'rime_down' }))).toBeUndefined();
    for (const id of MATERIAL_IDS.filter((m) => slotMaterial(m)?.takes === 'cloth')) expect(CLOTH_BLEND[id], id).toBeTruthy();
  });
});
