/**
 * Each family has its own four-step process (the creative director's ask, 29 Nov): the same
 * skeleton, but the steps are named for what is done to that piece and the two choices change the
 * attribute that matters for it. Weapons keep their handling choices; protective pieces now get
 * plate layouts and hardenings that change defense, max health and max stamina.
 */
import { describe, expect, it } from 'vitest';
import {
  ARMOR_FINISH_MODS,
  ARMOR_PATTERN_MODS,
  BLUEPRINTS,
  CRAFTABLE_BLUEPRINTS,
  PROCESSES,
  generateItem,
  processFor,
  validateItem,
  type GenerationInput,
  type Specialization,
  type TemperStrategy,
} from '@alloy/item-gen';
import { addMaterial, applyStrike, boardFor, createInventory, executeForge, startHammering, suggestStrike, type InventoryState, type Strike } from '../src';

const SPECS: Specialization[] = ['balanced', 'keen', 'heavy', 'agile'];
const FINISHES = ['oil', 'water', 'air'] as const;
const PROTECTIVE = ['shield', 'helmet', 'cuirass', 'greaves'] as const;

function stocked(): InventoryState {
  let inv = createInventory('p1', 100);
  for (const [m, q] of [['iron_ore', 80], ['ironwood', 30], ['ironglass', 40], ['binding_flux', 120]] as const) {
    const r = addMaterial(inv, { materialId: m, quantity: q, quality: 0.6, origin: 'test' });
    if (!r.ok) throw new Error(r.message);
    inv = r.inventory;
  }
  return inv;
}

function solve(inv: InventoryState, blueprintId: string): Strike[] {
  const board = boardFor(inv, blueprintId);
  let st = startHammering(board, 'cherry', 20);
  for (;;) {
    const s = suggestStrike(st, board.size, 'cherry');
    if (!s) break;
    st = applyStrike(st, board.size, s)!.state;
  }
  return st.log;
}

/** A Masterwork piece with a fixed seed and score, so only the two choices differ. */
const mw = (blueprintId: string, specialization: Specialization, temper: TemperStrategy) =>
  generateItem({
    itemId: `itm-${blueprintId}`,
    seed: `seed-${blueprintId}`,
    blueprintId,
    source: 'masterwork_forge',
    mode: 'masterwork',
    specialization,
    temper,
    forgeScore: 0.8,
    materials: BLUEPRINTS[blueprintId].materials.map((m, i) => ({ lotId: `l${i}`, materialId: m.materialId, quantity: m.quantity, quality: 0.6 })),
    bufferQuantity: BLUEPRINTS[blueprintId].buffer.standardBatch,
    maker: { id: 'p1', name: 'Tester', mastery: 20 },
    createdAt: 1000,
  } satisfies GenerationInput);

describe('per-family forge processes', () => {
  it('gives every smithing blueprint a process with four distinct steps and its own choices', () => {
    for (const bp of CRAFTABLE_BLUEPRINTS.filter((b) => (b.branch ?? 'smithing') === 'smithing')) {
      const p = processFor(bp.family);
      expect(new Set(p.steps).size, bp.id).toBe(4);
      for (const s of SPECS) expect(p.patterns[s].name, `${bp.id} ${s}`).toBeTruthy();
      for (const t of FINISHES) expect(p.finishes[t].name, `${bp.id} ${t}`).toBeTruthy();
    }
    expect(processFor('longsword').id).toBe('blade');
    expect(processFor('mace').id).toBe('mace');
    expect(processFor('shield').id).toBe('shield');
    expect(processFor('helmet').id).toBe('helmet');
    expect(processFor('chest').id).toBe('cuirass');
    expect(processFor('legs').id).toBe('greaves');
  });

  it('never sharpens, hones or grinds an edge on armour', () => {
    for (const id of PROTECTIVE) {
      const p = PROCESSES[id];
      const words = [...p.steps, p.workVerb, p.finishVerb, p.patternLabel, ...Object.values(p.guide), ...Object.values(p.patterns).flatMap((c) => [c.name, c.description]), ...Object.values(p.finishes).flatMap((c) => [c.name, c.description])].join(' ').toLowerCase();
      expect(words, id).not.toMatch(/sharpen|\bhone|grind|\bedge\b|blade/);
    }
    // A mace has no edge either.
    expect(PROCESSES.mace.steps.join(' ').toLowerCase()).not.toMatch(/sharpen|hone|edge/);
  });

  it('names the steps differently for every family', () => {
    const work = Object.values(PROCESSES).map((p) => p.steps[2]);
    const finish = Object.values(PROCESSES).map((p) => p.steps[3]);
    expect(new Set(work).size).toBe(work.length);
    expect(new Set(finish).size).toBe(finish.length);
  });

  it('makes the plate layout change how armour protects', () => {
    for (const id of ['iron_shield', 'iron_helmet', 'iron_chestplate', 'iron_platelegs', 'ironglass_shield']) {
      const [balanced, keen, heavy, agile] = SPECS.map((s) => mw(id, s, 'oil'));
      for (const it of [balanced, keen, heavy, agile]) expect(validateItem(it), id).toBe(true);
      expect(heavy.result.defense!, id).toBeGreaterThan(keen.result.defense!);
      expect(keen.result.defense!, id).toBeGreaterThanOrEqual(balanced.result.defense!);
      expect(agile.result.defense!, id).toBeLessThan(balanced.result.defense!);
      expect((keen.result.bonuses?.maxHealth ?? 0) - (balanced.result.bonuses?.maxHealth ?? 0), id).toBe(ARMOR_PATTERN_MODS.keen.maxHealth);
      expect((agile.result.bonuses?.maxStamina ?? 0) - (balanced.result.bonuses?.maxStamina ?? 0), id).toBe(ARMOR_PATTERN_MODS.agile.maxStamina);
      // The record says which layout was chosen.
      expect(heavy.forge.specialization).toBe('heavy');
    }
  });

  it('makes the hardening change how armour protects', () => {
    const [oil, water, air] = FINISHES.map((t) => mw('iron_chestplate', 'balanced', t));
    expect(water.result.defense!).toBeGreaterThan(oil.result.defense!);
    expect(oil.result.defense!).toBeGreaterThan(air.result.defense!);
    expect((oil.result.bonuses?.maxHealth ?? 0) - (water.result.bonuses?.maxHealth ?? 0)).toBe(ARMOR_FINISH_MODS.oil.maxHealth);
    expect((air.result.bonuses?.maxStamina ?? 0) - (water.result.bonuses?.maxStamina ?? 0)).toBe(ARMOR_FINISH_MODS.air.maxStamina);
  });

  it('keeps weapon choices as they were (the mace is still a weapon, renamed for a head, not an edge)', () => {
    const [balanced, keen, heavy, agile] = SPECS.map((s) => mw('iron_mace', s, 'oil'));
    expect(keen.result.damage).toBeGreaterThan(balanced.result.damage);
    expect(heavy.result.stagger).toBeGreaterThan(balanced.result.stagger);
    expect(agile.result.attackSpeed).toBeGreaterThan(balanced.result.attackSpeed);
    expect(PROCESSES.mace.patterns.keen.name).toBe('Flanged head');
  });

  it('leaves Quick Forge armour unchanged (balanced layout, no hardening)', () => {
    expect(ARMOR_PATTERN_MODS.balanced).toEqual({});
    expect(ARMOR_FINISH_MODS.none).toEqual({});
  });

  it('forges a Masterwork shield, helmet and chest plate with every layout through the real transaction', () => {
    let inv = stocked();
    let n = 0;
    for (const id of ['iron_shield', 'iron_helmet', 'iron_chestplate']) {
      for (const [spec, temper] of [['heavy', 'water'], ['agile', 'air'], ['keen', 'oil']] as const) {
        const r = executeForge(inv, {
          txId: `tx-${n}`,
          blueprintId: id,
          mode: 'masterwork',
          bufferQuantity: BLUEPRINTS[id].buffer.min,
          specialization: spec,
          temper,
          evidence: { heat: 'cherry', strikes: solve(inv, id) },
          maker: { id: 'p1', name: 'Smith', mastery: 20 },
          createdAt: ++n,
        });
        if (!r.ok) throw new Error(`${id} ${spec}/${temper}: ${r.message}`);
        inv = r.inventory;
        expect(r.item.forge.specialization).toBe(spec);
        // The finish is recorded in this family's words.
        expect(r.item.forge.stages.find((s) => s.stage === 'tempering')?.label).toBe(processFor(BLUEPRINTS[id].family).finishes[temper].name);
      }
    }
  });
});
