import { describe, expect, it } from 'vitest';
import { PATTERNS, canPlace, cutScore, pieceCells, replayCut, type CutBoard, type CutEvidence, type Placed } from '@alloy/frontier';
import { BLUEPRINTS } from '@alloy/item-gen';
import { Session, cutBoardFor, newSessionData } from '../src';

/** A crafter with materials for the workbench's rings. */
function crafter(): Session {
  const s = new Session(newSessionData(1000));
  for (const m of ['iron_ore', 'ironwood', 'ironglass', 'binding_flux'] as const) s.gather('test', m, 40, 0.6, {});
  return s;
}
const req = (s: Session, extra: Partial<Parameters<Session['forge']>[0]> = {}) => ({ txId: s.nextTxId('craft'), blueprintId: 'iron_band', mode: 'masterwork' as const, bufferQuantity: BLUEPRINTS.iron_band.buffer.min, ...extra });

/** Some legal layout of every piece (first fit), worse than or equal to the best. */
function firstFit(board: CutBoard): Placed[] | null {
  const out: Placed[] = [];
  const go = (i: number): boolean => {
    if (i === board.pieces.length) return true;
    for (let rot = 0; rot < 4; rot++)
      for (let y = 0; y < board.size; y++)
        for (let x = 0; x < board.size; x++)
          if (canPlace(board, out, board.pieces[i], rot, x, y)) {
            out.push({ key: board.pieces[i], rot, x, y });
            if (go(i + 1)) return true;
            out.pop();
          }
    return false;
  };
  return go(0) ? out : null;
}

describe('the Cut puzzle (frontier stage 6b)', () => {
  it('builds the same hide for the browser and the authority, a new one for each piece, only for Crafting recipes', () => {
    const s = crafter();
    const a = cutBoardFor(s.data.inventory, 'iron_band', 'fitted')!;
    expect(cutBoardFor(s.data.inventory, 'iron_band', 'fitted')).toEqual(a);
    expect(a.pieces).toEqual(PATTERNS.fitted.pieces);
    expect(a.best.layout).toBeTruthy();
    expect(cutBoardFor(s.data.inventory, 'iron_longsword', 'fitted')).toBeNull();
    expect(cutBoardFor(s.data.inventory, 'iron_band', 'toString')).toBeNull();
    expect(s.forge({ txId: s.nextTxId('craft'), blueprintId: 'iron_band', mode: 'quick', bufferQuantity: BLUEPRINTS.iron_band.buffer.min }).ok).toBe(true);
    expect(cutBoardFor(s.data.inventory, 'iron_band', 'fitted')).not.toEqual(a);
  });

  it('replays only legal layouts: every piece once, on the hide, off the flaws, not overlapping', () => {
    const board = cutBoardFor(crafter().data.inventory, 'iron_band', 'fitted')!;
    const best = board.best.layout!;
    const ok = (e: unknown) => replayCut(board, e as CutEvidence).ok;
    expect(ok({ pattern: 'fitted', placed: best })).toBe(true);
    expect(ok({ pattern: 'ornate', placed: best })).toBe(false);
    expect(ok({ pattern: 'toString', placed: best })).toBe(false);
    expect(ok({ pattern: 'fitted', placed: best.slice(1) })).toBe(false);
    expect(ok({ pattern: 'fitted', placed: [best[0], best[0], best[1]] })).toBe(false);
    expect(ok({ pattern: 'fitted', placed: [...best.slice(1), { ...best[0], x: 99 }] })).toBe(false);
    expect(ok({ pattern: 'fitted', placed: best.map((p) => ({ ...p, rot: 4 })) })).toBe(false);
    expect(ok({ pattern: 'fitted', placed: best.map((p) => ({ ...p, x: 0.5 })) })).toBe(false);
    // Onto a flaw.
    const flaw = board.cells.indexOf(-1);
    if (flaw >= 0) {
      const [cx, cy] = pieceCells(best[0].key, best[0].rot)[0];
      const moved = { ...best[0], x: (flaw % board.size) - cx, y: Math.floor(flaw / board.size) - cy };
      expect(ok({ pattern: 'fitted', placed: [moved, ...best.slice(1)] })).toBe(false);
    }
    expect(ok(null)).toBe(false);
    expect(ok({ pattern: 'fitted', placed: 'all of them' })).toBe(false);
  });

  it('the best layout scores the most; any full layout scores over a Quick craft (0.5)', () => {
    const board = cutBoardFor(crafter().data.inventory, 'iron_band', 'fitted')!;
    const best = replayCut(board, { pattern: 'fitted', placed: board.best.layout! });
    const some = replayCut(board, { pattern: 'fitted', placed: firstFit(board)! });
    expect(best.ok && some.ok).toBe(true);
    if (!best.ok || !some.ok) return;
    expect(best.score).toBeCloseTo(1);
    expect(some.score).toBeGreaterThanOrEqual(0.55);
    expect(some.score).toBeLessThanOrEqual(best.score);
    expect(cutScore(board, board.best.layout!.slice(1))).toBeLessThanOrEqual(0.35);
  });

  it('a careful cut makes a Masterwork piece at the score its layout earns, never one the client claims', () => {
    const s = crafter();
    const board = cutBoardFor(s.data.inventory, 'iron_band', 'fitted')!;
    const layout = firstFit(board)!;
    const expected = replayCut(board, { pattern: 'fitted', placed: layout });
    if (!expected.ok) throw new Error('layout did not replay');
    const r = s.forge(req(s, { cut: { pattern: 'fitted', placed: layout }, cutScore: 1 }));
    if (!r.ok) throw new Error(r.message);
    expect(r.item.source).toBe('masterwork_forge');
    expect(r.item.forge.forgeScore).toBeCloseTo(expected.score);
  });

  it('refuses a layout that does not replay (nothing is used), and Masterwork without a cut', () => {
    const s = crafter();
    const before = JSON.stringify(s.data.inventory);
    const bad = s.forge(req(s, { cut: { pattern: 'fitted', placed: [{ key: 'L3', rot: 0, x: 0, y: 0 }] } }));
    expect(bad).toMatchObject({ ok: false, error: 'invalid_evidence' });
    expect(JSON.stringify(s.data.inventory)).toBe(before);
    const none = s.forge(req(s));
    expect(none).toMatchObject({ ok: false, error: 'missing_evidence' });
  });

  it('a repeated transaction returns the first piece, not a replay on the next hide', () => {
    const s = crafter();
    const board = cutBoardFor(s.data.inventory, 'iron_band', 'fitted')!;
    const r = req(s, { cut: { pattern: 'fitted', placed: board.best.layout! } });
    const first = s.forge(r);
    if (!first.ok) throw new Error(first.message);
    const again = s.forge(r);
    expect(again.ok && again.duplicate && again.item.itemId).toBe(first.item.itemId);
  });
});
