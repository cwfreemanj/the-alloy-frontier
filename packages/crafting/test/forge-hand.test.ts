/**
 * The forge's hand (docs/forge-hand.md): boards that grow with the piece, and a new strike every 10 levels of
 * blacksmithing mastery, checked by the same replay the server runs.
 */
import { describe, expect, it } from 'vitest';
import { Rng, type HeatLevel } from '@alloy/item-gen';
import {
  BOARD_TIERS,
  STRIKES,
  STRIKE_KINDS,
  addMaterial,
  applyStrike,
  boardFor,
  createHammerBoard,
  createInventory,
  evaluateHammerEvidence,
  executeForge,
  forgeTier,
  scoreState,
  startHammering,
  strikesAllowed,
  strikesKnown,
  suggestStrike,
  tierFor,
  type ForgeTier,
  type HammerBoard,
  type InventoryState,
  type Strike,
} from '../src';

/** The board every piece had before tiers, as it was made then. */
function legacyBoard(seed: string): number[] {
  const rng = new Rng(`hammer:${seed}`);
  const cells: number[] = [];
  for (let i = 0; i < 25; i++) {
    const r = rng.next();
    cells.push(r < 0.3 ? 0 : r < 0.65 ? 1 : r < 0.9 ? 2 : 3);
  }
  let total = cells.reduce((a, b) => a + b, 0);
  let i = 0;
  while (total < 18 && i < 200) {
    const idx = rng.int(0, cells.length - 1);
    if (cells[idx] < 3) {
      cells[idx]++;
      total++;
    }
    i++;
  }
  return cells;
}

const sum = (cells: readonly number[]): number => cells.reduce((a, b) => a + b, 0);

describe('boards by tier', () => {
  it('each tier has its size, its most stress in a square, and at least its least stress', () => {
    for (const tier of [1, 2, 3, 4, 5] as ForgeTier[]) {
      const t = BOARD_TIERS[tier];
      for (let i = 0; i < 60; i++) {
        const b = createHammerBoard(`t${tier}-${i}`, tier);
        expect(b.size, `tier ${tier}`).toBe(t.size);
        expect(b.cells).toHaveLength(t.size * t.size);
        expect(b.tier).toBe(tier);
        expect(Math.max(...b.cells)).toBeLessThanOrEqual(t.cap);
        expect(sum(b.cells)).toBeGreaterThanOrEqual(t.least);
      }
    }
  });

  it('the finer the piece, the bigger the billet and the stronger its impurities', () => {
    const most = (tier: ForgeTier) => Math.max(...Array.from({ length: 40 }, (_, i) => Math.max(...createHammerBoard(`m${i}`, tier).cells)));
    expect([1, 2, 3, 4, 5].map((t) => most(t as ForgeTier))).toEqual([2, 3, 4, 5, 5]);
    expect([1, 2, 3, 4, 5].map((t) => BOARD_TIERS[t as ForgeTier].size)).toEqual([5, 5, 6, 6, 7]);
  });

  it('tier 2 is the board every piece had before, square for square', () => {
    for (let i = 0; i < 100; i++) expect(createHammerBoard(`legacy-${i}`).cells).toEqual(legacyBoard(`legacy-${i}`));
  });

  it("a piece's tier comes from its level, raised by a found pattern's rarity", () => {
    expect([0, 3, 4, 9, 10, 14, 15, 19, 20, 40].map((l) => forgeTier(l))).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
    expect(forgeTier(2, 'common')).toBe(1);
    expect(forgeTier(2, 'uncommon')).toBe(2);
    expect(forgeTier(2, 'rare')).toBe(3);
    expect(forgeTier(14, 'epic')).toBe(4);
    expect(forgeTier(17, 'legendary')).toBe(5);
    expect(forgeTier(25, 'uncommon')).toBe(5);
  });

  it("the forge builds the piece's own tier: an iron sword is a light billet, an ironglass one as before", () => {
    const inv = createInventory('p1', 0);
    expect(tierFor(inv, 'iron_longsword')).toBe(1);
    const iron = boardFor(inv, 'iron_longsword');
    expect(iron.size).toBe(5);
    expect(Math.max(...iron.cells)).toBeLessThanOrEqual(2);
    expect(tierFor(inv, 'ironglass_longsword')).toBe(2);
    expect(boardFor(inv, 'ironglass_longsword').tier).toBe(2);
  });

  it('strikes grow with the board, and mastery still adds one per 25 levels', () => {
    expect(strikesAllowed('cherry', 0)).toBe(8);
    expect(strikesAllowed('cherry', 0, 6)).toBe(12);
    expect(strikesAllowed('bright', 0, 7)).toBe(20);
    expect(strikesAllowed('dull', 50, 7)).toBe(14);
    expect(startHammering(createHammerBoard('x', 5), 'dull', 0).strikesAllowed).toBe(12);
  });
});

describe('the strikes', () => {
  const board = (cells: number[]): HammerBoard => ({ seed: 't', size: 5, cells, tier: 2 });
  const flat = (v: number): number[] => Array(25).fill(v);
  const at = (cells: number[], s: Strike, mastery = 50) => {
    const r = applyStrike(startHammering(board(cells), 'cherry', mastery), 5, s);
    if (!r) throw new Error('refused');
    const took: Record<number, number> = {};
    r.state.cells.forEach((v, i) => {
      if (v !== cells[i]) took[i] = cells[i] - v;
    });
    return { ...r, took };
  };

  it('a smith learns one every 10 levels of blacksmithing mastery', () => {
    expect(strikesKnown(0)).toEqual(['spread', 'focused']);
    expect(strikesKnown(9)).toEqual(['spread', 'focused']);
    expect(strikesKnown(10)).toEqual(['spread', 'focused', 'set']);
    expect(strikesKnown(20)).toEqual(['spread', 'focused', 'set', 'sledge']);
    expect(strikesKnown(30)).toContain('draw');
    expect(strikesKnown(40)).toContain('flatter');
    expect(strikesKnown(50)).toEqual(STRIKE_KINDS);
    for (const k of STRIKE_KINDS) expect(STRIKES[k].level % 10, k).toBe(0);
  });

  it('spread and focused are as they were', () => {
    expect(at(flat(1), { x: 2, y: 2, kind: 'spread' }).took).toEqual({ 7: 1, 11: 1, 12: 1, 13: 1, 17: 1 });
    expect(at(flat(1), { x: 2, y: 2, kind: 'focused' }).overworked).toBe(1);
    expect(at(flat(3), { x: 0, y: 0, kind: 'focused' }).took).toEqual({ 0: 2 });
  });

  it('the set hammer takes 1 and never wastes, even on eased metal', () => {
    const eased = at(flat(0), { x: 2, y: 2, kind: 'set' });
    expect([eased.relieved, eased.overworked]).toEqual([0, 0]);
    expect(at(flat(2), { x: 2, y: 2, kind: 'set' }).took).toEqual({ 12: 1 });
  });

  it('the sledge takes 3 from one square, and wastes on a square holding less', () => {
    const full = at(flat(3), { x: 0, y: 0, kind: 'sledge' });
    expect([full.relieved, full.overworked]).toEqual([3, 0]);
    const short = at(flat(2), { x: 0, y: 0, kind: 'sledge' });
    expect([short.relieved, short.overworked]).toEqual([2, 1]);
  });

  it('drawing out takes 1 from three in a row, or down a column when turned, and is kept with its way', () => {
    const row = at(flat(1), { x: 2, y: 2, kind: 'draw' });
    expect(row.took).toEqual({ 11: 1, 12: 1, 13: 1 });
    expect(row.state.log[0]).toEqual({ x: 2, y: 2, kind: 'draw', dir: 'h' });
    expect(at(flat(1), { x: 2, y: 2, kind: 'draw', dir: 'v' }).took).toEqual({ 7: 1, 12: 1, 17: 1 });
  });

  it('the flatter takes 1 from a 3×3 block, wastes each eased square in it, and stops at the edge', () => {
    expect(at(flat(1), { x: 2, y: 2, kind: 'flatter' }).relieved).toBe(9);
    const holed = flat(1);
    holed[12] = 0;
    expect(at(holed, { x: 2, y: 2, kind: 'flatter' }).overworked).toBe(1);
    expect(at(flat(1), { x: 0, y: 0, kind: 'flatter' }).took).toEqual({ 0: 1, 1: 1, 5: 1, 6: 1 });
  });

  it('the fuller takes 2 from two squares side by side, or one above the other', () => {
    expect(at(flat(2), { x: 1, y: 1, kind: 'fuller' }).took).toEqual({ 6: 2, 7: 2 });
    expect(at(flat(2), { x: 1, y: 1, kind: 'fuller', dir: 'v' }).took).toEqual({ 6: 2, 11: 2 });
    const thin = at(flat(1), { x: 1, y: 1, kind: 'fuller' });
    expect([thin.relieved, thin.overworked]).toEqual([2, 2]);
  });

  it("a strike the smith hasn't learned is refused, in play and in the server's replay", () => {
    const b = board(flat(3));
    const sledge: Strike[] = [{ x: 0, y: 0, kind: 'sledge' }];
    expect(applyStrike(startHammering(b, 'cherry', 19), 5, sledge[0])).toBeNull();
    expect(evaluateHammerEvidence(b, 'cherry', sledge, 19).ok).toBe(false);
    expect(evaluateHammerEvidence(b, 'cherry', sledge, 20).ok).toBe(true);
    expect(evaluateHammerEvidence(b, 'cherry', [{ x: 0, y: 0, kind: 'hammer-of-the-gods' }], 99).ok).toBe(false);
    expect(evaluateHammerEvidence(b, 'cherry', [{ x: 0, y: 0, kind: 'draw', dir: 'slantwise' }], 99).ok).toBe(false);
  });

  it('the hint knows every strike the smith does, each way it can lie', () => {
    const cells = flat(0);
    cells[2] = cells[7] = cells[12] = 1;
    expect(suggestStrike(startHammering(board(cells), 'bright', 30), 5, 'bright')).toEqual({ x: 2, y: 1, kind: 'draw', dir: 'v' });
    // A smith who hasn't learned drawing out is never told to use it.
    expect(suggestStrike(startHammering(board(cells), 'bright', 29), 5, 'bright')?.kind).not.toBe('draw');
  });
});

describe("the forge refuses a masterwork struck with a strike the maker hasn't learned", () => {
  function stocked(): InventoryState {
    let inv = createInventory('p1', 100);
    for (const [materialId, quantity] of [['iron_ore', 10], ['ironwood', 4], ['binding_flux', 40]] as const) {
      const r = addMaterial(inv, { materialId, quantity, quality: 0.6, origin: 'test' });
      if (!r.ok) throw new Error(r.message);
      inv = r.inventory;
    }
    return inv;
  }
  const forge = (inv: InventoryState, mastery: number, strikes: Strike[]) =>
    executeForge(inv, { txId: `tx-${mastery}`, blueprintId: 'iron_longsword', mode: 'masterwork', temper: 'oil', bufferQuantity: 2, evidence: { heat: 'cherry', strikes }, maker: { id: 'p1', name: 'Smith', mastery }, createdAt: 1 });

  it('a sledge blow at mastery 15 is refused and takes nothing; at 20 it forges', () => {
    const inv = stocked();
    const board = boardFor(inv, 'iron_longsword');
    const i = board.cells.findIndex((v) => v > 0);
    const strikes: Strike[] = [{ x: i % board.size, y: Math.floor(i / board.size), kind: 'sledge' }];
    const before = JSON.stringify(inv);
    const low = forge(inv, 15, strikes);
    expect(low.ok).toBe(false);
    if (!low.ok) expect(low.error).toBe('invalid_evidence');
    expect(JSON.stringify(inv)).toBe(before);
    expect(forge(inv, 20, strikes).ok).toBe(true);
  });
});

describe('the balance, measured with the hint as the smith', () => {
  function mean(tier: ForgeTier, heat: HeatLevel, mastery: number, n = 40): number {
    let total = 0;
    for (let i = 0; i < n; i++) {
      const b = createHammerBoard(`bal-${i}`, tier);
      let st = startHammering(b, heat, mastery);
      for (let s = suggestStrike(st, b.size, heat); s; s = suggestStrike(st, b.size, heat)) st = applyStrike(st, b.size, s)!.state;
      total += scoreState(b, heat, st);
    }
    return total / n;
  }

  it('a first piece is gentler than an ironglass one', () => {
    expect(mean(1, 'dull', 0)).toBeGreaterThan(mean(2, 'dull', 0) + 0.05);
  });

  it('at the same mastery, a finer piece is never easier, and every tier is fair (above 0.6)', () => {
    const scores = ([2, 3, 4, 5] as ForgeTier[]).map((t) => mean(t, 'cherry', 0));
    for (let k = 1; k < scores.length; k++) expect(scores[k]).toBeLessThan(scores[k - 1] + 0.02);
    for (const s of scores) expect(s).toBeGreaterThan(0.6);
  });

  it("mastery pays: the new strikes lift a master's work on every tier", () => {
    for (const t of [2, 3, 4, 5] as ForgeTier[]) expect(mean(t, 'bright', 40), `tier ${t}`).toBeGreaterThan(mean(t, 'bright', 0) + 0.1);
  });
});
