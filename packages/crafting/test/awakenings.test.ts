/**
 * Awakenings at the anvil (docs/awakenings.md): the hand read from the strikes the authority replayed, and the forge
 * handing the heat and the hand to generation so a named piece can wake.
 */
import { describe, expect, it } from 'vitest';
import { BLUEPRINTS, generateBlueprint, sealBlueprint, type HeatLevel, type MaterialId } from '@alloy/item-gen';
import {
  STRIKES,
  addMaterial,
  addScroll,
  applyStrike,
  boardFor,
  createInventory,
  evaluateHammerEvidence,
  executeForge,
  handSigns,
  heartOf,
  startHammering,
  type ForgeRequest,
  type HammerState,
  type InventoryState,
  type Strike,
} from '../src';

const ev = (used: number, allowed: number, overworks = 0) => ({ ok: true, strikesUsed: used, strikesAllowed: allowed, overworks });
const at = (x: number, y: number, kind: Strike['kind'] = 'spread'): Strike => ({ x, y, kind });

describe('the hand', () => {
  it('finds the heart of every board', () => {
    expect(heartOf(5)).toEqual([[2, 2]]);
    expect(heartOf(7)).toEqual([[3, 3]]);
    expect(heartOf(6)).toEqual([
      [2, 2],
      [3, 2],
      [2, 3],
      [3, 3],
    ]);
  });

  it('reads each sign from the strikes and their replay', () => {
    const b = { size: 5 };
    expect(handSigns(b, [at(2, 2), at(0, 0)], ev(2, 8))).toEqual(['stop_short', 'clean', 'spread_only', 'heart_first']);
    expect(handSigns(b, [at(0, 0, 'focused'), at(2, 2, 'sledge')], ev(2, 2, 1))).toEqual(['every_strike', 'final_sledge']);
    expect(handSigns(b, [at(1, 2, 'focused')], ev(1, 6))).toEqual(['stop_short', 'clean']);
    // Nothing struck, or evidence that didn't replay: no hand.
    expect(handSigns(b, [], ev(0, 6))).toEqual([]);
    expect(handSigns(b, [at(2, 2)], { ...ev(1, 6), ok: false })).toEqual([]);
  });
});

describe('the forge hands the signs over', () => {
  /** A legendary found greatsword that can wake Hildegicel, as a scroll in a bag with what it takes. */
  function stocked(shards: MaterialId): { inv: InventoryState; id: string } {
    let inv = createInventory('p1', 0);
    for (const [materialId, quantity] of [['iron_ore', 6], ['ironwood', 4], ['ironglass', 8], ['binding_flux', 20], [shards, 4]] as Array<[MaterialId, number]>) {
      const r = addMaterial(inv, { materialId, quantity, quality: 0.9, origin: 'test' });
      if (!r.ok) throw new Error(r.message);
      inv = r.inventory;
    }
    const g = generateBlueprint('named', { area: 'trail', source: 'chest', sourceId: 'x', level: 3 });
    const { integrity: _i, ...rest } = g;
    const bp = sealBlueprint({ ...rest, rarity: 'legendary', piece: { ...BLUEPRINTS.ironglass_greatsword, id: g.id, name: 'Test Greatsword', potentialImbuements: ['hildegicel'] } });
    const s = addScroll(inv, bp);
    if (!s.ok) throw new Error(s.message);
    return { inv: s.inventory, id: bp.id };
  }

  /** Greedy, but never a blow on eased metal: how a smith who read "not one blow on eased iron" strikes. */
  function cleanStrikes(inv: InventoryState, id: string, heat: HeatLevel, mastery: number): Strike[] {
    const board = boardFor(inv, id);
    let st: HammerState = startHammering(board, heat, mastery);
    const out: Strike[] = [];
    for (;;) {
      let best: Strike | null = null;
      let most = 0;
      for (let y = 0; y < board.size; y++)
        for (let x = 0; x < board.size; x++)
          for (const kind of st.known)
            for (const dir of STRIKES[kind].turns ? (['h', 'v'] as const) : [undefined]) {
              const s: Strike = dir ? { x, y, kind, dir } : { x, y, kind };
              const r = applyStrike(st, board.size, s);
              if (r && !r.overworked && r.relieved > most) (most = r.relieved), (best = s);
            }
      if (!best) return out;
      st = applyStrike(st, board.size, best)!.state;
      out.push(best);
    }
  }

  const forge = (inv: InventoryState, id: string, over: Partial<ForgeRequest>) =>
    executeForge(inv, { txId: 'tx1', blueprintId: id, mode: 'masterwork', temper: 'oil', bufferQuantity: 5, slots: { shards: 'frost_glass' }, maker: { id: 'p1', name: 'Smith', mastery: 40 }, createdAt: 1, ...over });

  it('wakes the ability when the shard, the quench and the hand all answer', () => {
    const { inv, id } = stocked('frost_glass');
    const strikes = cleanStrikes(inv, id, 'bright', 40);
    expect(handSigns(boardFor(inv, id), strikes, evaluateHammerEvidence(boardFor(inv, id), 'bright', strikes, 40))).toContain('clean');
    const r = forge(inv, id, { evidence: { heat: 'bright', strikes } });
    if (!r.ok) throw new Error(r.message);
    expect(r.item.result.imbuements).toEqual(['hildegicel']);
    expect(r.item.forge.stages.at(-1)?.detail).toMatch(/^Hildegicel awakened: every sign answered/);
  });

  it('keeps it asleep for a quench the notes don’t ask for, and says so', () => {
    const { inv, id } = stocked('frost_glass');
    const strikes = cleanStrikes(inv, id, 'bright', 40);
    const r = forge(inv, id, { temper: 'water', evidence: { heat: 'bright', strikes } });
    if (!r.ok) throw new Error(r.message);
    expect(r.item.result.imbuements).toEqual([]);
    expect(r.item.forge.stages.at(-1)?.detail).toMatch(/The shard and the hand answered; the quench did not/);
  });

  it('reads the hand from the replay: a blow on eased metal spoils it', () => {
    const { inv, id } = stocked('frost_glass');
    // The same clean strikes, but the last one is spent on a square already eased to nothing.
    const strikes = cleanStrikes(inv, id, 'bright', 40).slice(0, -1);
    const board = boardFor(inv, id);
    let st = startHammering(board, 'bright', 40);
    for (const s of strikes) st = applyStrike(st, board.size, s)!.state;
    const eased = st.cells.findIndex((c) => c === 0);
    const spoiled = [...strikes, { x: eased % board.size, y: Math.floor(eased / board.size), kind: 'focused' as const }];
    const r = forge(inv, id, { evidence: { heat: 'bright', strikes: spoiled } });
    if (!r.ok) throw new Error(r.message);
    expect(r.item.result.imbuements).toEqual([]);
    expect(r.item.forge.stages.at(-1)?.detail).toMatch(/the hand did not/);
  });
});
