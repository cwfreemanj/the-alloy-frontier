import { describe, expect, it } from 'vitest';
import { GRINDS, brewScore, brewStart, brewStep, foundBlueprint, replayBrew, type BrewBoard, type BrewEvidence } from '@alloy/frontier';
import { BREW_PUZZLE_BONUS, Session, applyAction, brewBoardFor, brewQualityBonus, newSessionData } from '../src';

const fresh = () => new Session(newSessionData(1000));
const quality = (s: Session, id: string) => s.data.inventory.lots.filter((l) => l.materialId === id).map((l) => l.quality);

/** The best brew on a board (brute force over every grind and move sequence). */
function solve(board: BrewBoard): { evidence: BrewEvidence; score: number } {
  let best = { evidence: { grind: 'fine', moves: ['dilute'] } as BrewEvidence, score: -1 };
  const opts = [...board.ingredients, 'dilute'];
  for (const grind of Object.keys(GRINDS)) {
    const walk = (state: ReturnType<typeof brewStart>, moves: string[]) => {
      if (moves.length) {
        const score = brewScore(board, state);
        if (score > best.score) best = { evidence: { grind, moves: [...moves] }, score };
      }
      if (moves.length >= board.actions) return;
      for (const m of opts) walk(brewStep(state, board, m, grind)!, [...moves, m]);
    };
    walk(brewStart(), []);
  }
  return best;
}

describe('the Brew puzzle (frontier stage 6)', () => {
  it('replays only legal moves on the board', () => {
    const board = brewBoardFor(fresh().data.inventory, 'healing_salve')!;
    expect(board.ingredients).toEqual(['emberleaf']);
    expect(replayBrew(board, { grind: 'fine', moves: ['emberleaf', 'dilute'] }).ok).toBe(true);
    expect(replayBrew(board, { grind: 'blended', moves: ['emberleaf'] }).ok).toBe(false);
    expect(replayBrew(board, { grind: 'toString', moves: ['emberleaf'] }).ok).toBe(false);
    expect(replayBrew(board, { grind: 'fine', moves: ['iron_ore'] }).ok).toBe(false);
    expect(replayBrew(board, { grind: 'fine', moves: [] }).ok).toBe(false);
    expect(replayBrew(board, { grind: 'fine', moves: ['dilute', 'dilute'] }).ok).toBe(false);
    expect(replayBrew(board, { grind: 'fine', moves: Array(board.actions + 1).fill('dilute') }).ok).toBe(false);
    expect(replayBrew(board, { grind: 'fine', moves: 'emberleaf' }).ok).toBe(false);
    expect(replayBrew(board, null).ok).toBe(false);
  });

  it('a careful brew adds quality for the score its moves earn, never one the client claims', () => {
    const s = fresh();
    s.gather('test', 'emberleaf', 10, 0.5, {});
    const { evidence, score } = solve(brewBoardFor(s.data.inventory, 'healing_salve')!);
    expect(score).toBeGreaterThan(0.9);
    expect(applyAction(s, { k: 'brew', recipe: 'healing_salve', qty: 1, evidence: { ...evidence, score: 0 } as BrewEvidence }, { pos: null }).ok).toBe(true);
    expect(quality(s, 'healing_salve')).toEqual([Math.round((0.5 + brewQualityBonus(score)) * 1000) / 1000]);
  });

  it('a missed brew adds nothing, and moves that do not replay brew nothing', () => {
    const s = fresh();
    s.gather('test', 'emberleaf', 10, 0.5, {});
    const before = JSON.stringify(s.data.inventory);
    const r = applyAction(s, { k: 'brew', recipe: 'healing_salve', qty: 1, evidence: { grind: 'fine', moves: ['iron_ore'] } }, { pos: null });
    expect(r).toMatchObject({ ok: false, error: 'invalid_evidence' });
    expect(JSON.stringify(s.data.inventory)).toBe(before);
    // One coarse step: short of the target, worth less than the best brew.
    const board = brewBoardFor(s.data.inventory, 'healing_salve')!;
    const short = replayBrew(board, { grind: 'coarse', moves: ['emberleaf'] });
    expect(short.ok && short.score).toBeLessThan(solve(board).score);
    expect(applyAction(s, { k: 'brew', recipe: 'healing_salve', qty: 1, evidence: { grind: 'coarse', moves: ['emberleaf'] } }, { pos: null }).ok).toBe(true);
    expect(quality(s, 'healing_salve')).toEqual([Math.round((0.5 + brewQualityBonus(short.ok ? short.score : 0)) * 1000) / 1000]);
  });

  it('only landing in the target adds much: the centre adds it all, a miss or a curdle nothing', () => {
    expect(brewQualityBonus(1)).toBe(BREW_PUZZLE_BONUS);
    expect(brewQualityBonus(0.75)).toBeCloseTo(BREW_PUZZLE_BONUS / 2);
    expect(brewQualityBonus(0.5)).toBe(0);
    expect(brewQualityBonus(0)).toBe(0);
  });

  it('a found recipe brews on a board of its own herbs and can be steered into the target', () => {
    const s = fresh();
    const seen = new Set<string>();
    for (let i = 0; seen.size < 4 && i < 3000; i++) {
      const bp = foundBlueprint(`brewpuz-${i}`, { area: 'thornveil', source: 'enemy', sourceId: 'thorn_scavenger', level: 12, depth: 3 });
      if (!bp.brew || seen.has(bp.rarity)) continue;
      seen.add(bp.rarity);
      s.addBlueprint(bp);
      const board = brewBoardFor(s.data.inventory, bp.id)!;
      expect(board.ingredients.sort()).toEqual([...new Set(bp.brew.inputs.map((m) => m.materialId))].sort());
      // Inside the target with nothing curdled: at least half the bonus.
      expect(solve(board).score).toBeGreaterThanOrEqual(0.75);
    }
    expect(seen.size).toBeGreaterThanOrEqual(2);
  }, 60_000);

  it('every brew gets a new board', () => {
    const s = fresh();
    s.gather('test', 'emberleaf', 10, 0.5, {});
    const a = brewBoardFor(s.data.inventory, 'healing_salve');
    expect(brewBoardFor(s.data.inventory, 'healing_salve')).toEqual(a);
    expect(applyAction(s, { k: 'brew', recipe: 'healing_salve', qty: 1 }, { pos: null }).ok).toBe(true);
    expect(brewBoardFor(s.data.inventory, 'healing_salve')).not.toEqual(a);
    expect(brewBoardFor(s.data.inventory, 'no_such_recipe')).toBeNull();
    expect(brewBoardFor(s.data.inventory, 'toString')).toBeNull();
  });
});
