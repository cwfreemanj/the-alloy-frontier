/**
 * Awakenings (docs/awakenings.md): the registry, the signs and the forge's answer, the notes, and what generation does
 * with them. The Storm Arc keeps its old rule and words.
 */
import { describe, expect, it } from 'vitest';
import {
  AWAKENINGS,
  BLUEPRINTS,
  IMBUEMENTS,
  IMBUEMENT_RATING,
  KEY_AWAKENINGS,
  WORN_AWAKENINGS,
  checkAwakening,
  fillSlots,
  generateItem,
  patternOf,
  readNotes,
  resonanceOf,
  type BlueprintDefinition,
  type FilledSlot,
  type GenerationInput,
  type HandSign,
} from '../src';

const HILDE = AWAKENINGS.hildegicel;
const HERENET = AWAKENINGS.herenet;

describe('the registry', () => {
  it('keeps the Storm Arc exactly as it was', () => {
    expect(IMBUEMENTS.storm_arc).toEqual({
      id: 'storm_arc',
      name: 'Storm Arc',
      description: 'Material-born ability: discharge the ironglass edge in a ring of lightning around you.',
      active: true,
      staminaCost: 5,
      cooldown: 12,
      radius: 4.5,
      damageMultiplier: 1.3,
      staggerMultiplier: 2.2,
    });
    expect(IMBUEMENT_RATING.storm_arc).toBe(80);
    expect(AWAKENINGS.storm_arc.signs).toBeNull();
  });

  it('gives every named ability three signs, a note for each, a bar and its pair', () => {
    for (const a of Object.values(AWAKENINGS).filter((x) => x.signs)) {
      expect(a.signs, a.id).toHaveLength(3);
      expect(a.notes, a.id).toHaveLength(3);
      expect(new Set(a.signs!.map((s) => s.kind)).size, `${a.id}: one sign of each kind it asks`).toBe(3);
      expect([0.65, 0.75], a.id).toContain(a.bar);
      expect(AWAKENINGS[a.pair!]?.pair, a.id).toBe(a.id);
    }
    expect(KEY_AWAKENINGS).toEqual(['storm_arc', 'hildegicel', 'debacle']);
    expect(WORN_AWAKENINGS).toEqual(['herenet', 'embacle']);
  });

  it('wakes the Moulin’s pair only as their notes tell: Débâcle on grain, water and spread only; Embâcle on dull heat, cold and stopping short', () => {
    const debacle = AWAKENINGS.debacle;
    const embacle = AWAKENINGS.embacle;
    expect(debacle.bar).toBe(0.65);
    expect(embacle.bar).toBe(0.65);
    const deb = { shard: 'grain', quench: 'water' as const, heat: 'cherry' as const, hand: ['spread_only', 'every_strike'] as HandSign[] };
    expect(checkAwakening(debacle, 0.66, deb).awakened).toBe(true);
    expect(checkAwakening(debacle, 0.66, { ...deb, shard: 'cold' }).detail).toBe('Débâcle stayed dormant. The quench and the hand answered; the shard did not (resonance 66%, needs 65%).');
    const emb = { shard: 'cold', quench: 'air' as const, heat: 'dull' as const, hand: ['stop_short', 'clean'] as HandSign[] };
    expect(checkAwakening(embacle, 0.7, emb).awakened).toBe(true);
    expect(checkAwakening(embacle, 0.7, { ...emb, heat: 'bright' }).detail).toBe('Embâcle stayed dormant. The shard and the hand answered; the heat did not (resonance 70%, needs 65%).');
    // The note any smith can read first is the heat's: "Stay away from the heat."
    expect(readNotes(embacle, 16, 16).map((n) => n.text)).toEqual(['Stay away from the heat.', null, null]);
  });
});

describe('the signs and the forge’s answer', () => {
  const right = { shard: 'cold', quench: 'oil' as const, heat: 'bright' as const, hand: ['clean', 'every_strike'] as HandSign[] };

  it('wakes only with every sign answered and the bar reached', () => {
    expect(checkAwakening(HILDE, 0.8, right)).toMatchObject({ awakened: true, answered: [true, true, true], detail: 'Hildegicel awakened: every sign answered (resonance 80%).' });
    expect(checkAwakening(HILDE, 0.74, right)).toMatchObject({ awakened: false, detail: 'Hildegicel stayed dormant. Every sign answered, but it didn’t ring true enough (resonance 74%, needs 75%).' });
  });

  it('names the signs that answered and the ones that didn’t, never what they should have been', () => {
    const noHand = checkAwakening(HILDE, 0.8, { ...right, hand: ['stop_short'] });
    expect(noHand).toMatchObject({ awakened: false, answered: [true, true, false] });
    expect(noHand.detail).toBe('Hildegicel stayed dormant. The shard and the quench answered; the hand did not (resonance 80%, needs 75%).');
    expect(checkAwakening(HILDE, 0.8, { shard: 'heat', quench: 'water', hand: [] }).detail).toBe('Hildegicel stayed dormant. No sign answered (resonance 80%, needs 75%).');
    expect(checkAwakening(HERENET, 0.9, { shard: 'organic', quench: 'air', hand: ['heart_first'] }).detail).toBe('Herenet stayed dormant. The shard and the hand answered; the quench did not (resonance 90%, needs 75%).');
    // An empty shard slot answers no shard sign.
    expect(checkAwakening(HILDE, 0.9, { quench: 'oil', hand: ['clean'] }).answered).toEqual([false, true, true]);
  });

  it('works out resonance from structure and catalysts, as the Storm Arc always has', () => {
    expect(resonanceOf(1, 0)).toBeCloseTo(0.7);
    expect(resonanceOf(0.8, 0.6)).toBeCloseTo(0.74);
    expect(resonanceOf(Number.NaN, 2)).toBeCloseTo(0.3);
  });
});

describe('the notes', () => {
  it('shows the first note at the piece’s own level, the second at 5 more and the third at 10 more', () => {
    const at = (smithing: number) => readNotes(HILDE, 20, smithing).map((n) => n.text);
    expect(at(19)).toEqual([null, null, null]);
    expect(at(20)).toEqual([HILDE.notes[0], null, null]);
    expect(at(25)).toEqual([HILDE.notes[0], HILDE.notes[1], null]);
    expect(at(30)).toEqual(HILDE.notes);
    expect(readNotes(HILDE, 20, 0).map((n) => n.level)).toEqual([20, 25, 30]);
  });
});

describe('generation', () => {
  /** A found pattern that can wake this ability, on a standard piece. */
  const pattern = (base: string, ability: string): BlueprintDefinition => ({ ...BLUEPRINTS[base], id: `gbp_test_${ability}`, potentialImbuements: [ability] });
  const filled = (bp: BlueprintDefinition, shards?: string): FilledSlot[] => {
    const f = fillSlots(patternOf(bp)!, shards ? { shards: shards as never } : {}, 40, 'legendary');
    if (!f.ok) throw new Error(f.message);
    return f.filled;
  };
  const make = (bp: BlueprintDefinition, over: Partial<GenerationInput> = {}) =>
    generateItem({
      itemId: 'i1',
      seed: 's1',
      blueprintId: bp.id,
      blueprint: bp,
      source: 'masterwork_forge',
      mode: 'masterwork',
      materials: bp.materials.map((m) => ({ ...m, lotId: `lot-${m.materialId}`, quality: 0.8 })),
      bufferQuantity: bp.buffer.standardBatch,
      maker: { id: 'p', name: 'Smith', mastery: 40 },
      forgeScore: 0.9,
      temper: 'oil',
      createdAt: 1,
      ...over,
    });

  it('keeps the Storm Arc’s rule and words', () => {
    const bp = BLUEPRINTS.ironglass_longsword;
    const woke = make(bp, { forgeScore: 0.9 });
    expect(woke.result.imbuements).toEqual(['storm_arc']);
    expect(woke.forge.stages.at(-1)?.detail).toMatch(/^Storm Arc awakened \(\d+% resonance, needs 60%\)\.$/);
    const asleep = make(bp, { forgeScore: 0.2 });
    expect(asleep.result.imbuements).toEqual([]);
    expect(asleep.forge.stages.at(-1)?.detail).toMatch(/^Storm Arc stayed dormant \(\d+% resonance, needs 60%\)\.$/);
    expect(make(bp, { mode: 'quick', source: 'quick_forge' }).result.imbuements).toEqual([]);
  });

  it('wakes a named weapon’s ability from its signs: the shard in its slot, the quench, and the hand', () => {
    const bp = pattern('ironglass_greatsword', 'hildegicel');
    const signs = { heat: 'bright' as const, hand: ['clean'] as HandSign[] };
    const woke = make(bp, { slots: filled(bp, 'frost_glass'), signs });
    expect(woke.result.imbuements).toEqual(['hildegicel']);
    expect(woke.forge.stages.at(-1)?.detail).toMatch(/^Hildegicel awakened: every sign answered/);
    // The wrong shard, the wrong quench, the wrong hand: each keeps it asleep, and the forge says which.
    expect(make(bp, { slots: filled(bp, 'amber_thorns'), signs }).forge.stages.at(-1)?.detail).toMatch(/The quench and the hand answered; the shard did not/);
    expect(make(bp, { slots: filled(bp, 'frost_glass'), signs, temper: 'water' }).result.imbuements).toEqual([]);
    expect(make(bp, { slots: filled(bp, 'frost_glass'), signs: { heat: 'bright', hand: ['stop_short'] } }).result.imbuements).toEqual([]);
    // No evidence (a preview): no hand to read.
    expect(make(bp, { slots: filled(bp, 'frost_glass') }).result.imbuements).toEqual([]);
    // Signs are worth nothing below the bar.
    expect(make(bp, { slots: filled(bp, 'frost_glass'), signs, forgeScore: 0.5 }).result.imbuements).toEqual([]);
  });

  it('lets a named piece of armour wake its ability, and counts it in the rating', () => {
    const bp = pattern('ironglass_chestplate', 'herenet');
    const signs = { heat: 'cherry' as const, hand: ['heart_first'] as HandSign[] };
    const woke = make(bp, { slots: filled(bp, 'amber_thorns'), signs });
    const asleep = make(bp, { slots: filled(bp, 'amber_thorns'), signs: { heat: 'cherry', hand: [] } });
    expect(woke.result.imbuements).toEqual(['herenet']);
    expect(asleep.result.imbuements).toEqual([]);
    expect(woke.result.rating - asleep.result.rating).toBe(IMBUEMENT_RATING.herenet);
    expect(asleep.forge.stages.at(-1)?.detail).toMatch(/^Herenet stayed dormant\. The shard and the quench answered; the hand did not/);
  });

  it('leaves armour that names no ability as it was', () => {
    const plate = make(BLUEPRINTS.ironglass_chestplate);
    expect(plate.result.imbuements).toEqual([]);
    expect(plate.forge.stages.some((s) => s.label === 'Awakening')).toBe(false);
  });
});
