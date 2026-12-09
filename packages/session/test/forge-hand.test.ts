/**
 * The forge's hand through a character (docs/forge-hand.md): the strikes a forge may use are the ones this character's
 * blacksmithing mastery has taught, whatever the request says. This is the path the world server takes.
 */
import { describe, expect, it } from 'vitest';
import { BLUEPRINTS } from '@alloy/item-gen';
import { boardFor, type Strike } from '@alloy/crafting';
import { Session, newSessionData } from '../src';

function smith(mastery: number): Session {
  const s = new Session(newSessionData(1));
  s.data.progression.professions.blacksmithing.mastery = mastery;
  for (const m of ['iron_ore', 'ironwood', 'binding_flux'] as const) s.gather('t', m, 40, 0.6, {});
  return s;
}

/** A masterwork iron sword struck once with a sledge, where the board has stress. */
function sledgeForge(s: Session) {
  const board = boardFor(s.data.inventory, 'iron_longsword');
  const i = board.cells.findIndex((v) => v > 0);
  const strikes: Strike[] = [{ x: i % board.size, y: Math.floor(i / board.size), kind: 'sledge' }];
  return s.forge({ txId: s.nextTxId('mw'), blueprintId: 'iron_longsword', mode: 'masterwork', temper: 'oil', bufferQuantity: BLUEPRINTS.iron_longsword.buffer.min, evidence: { heat: 'cherry', strikes } });
}

describe('the forge through a character', () => {
  it('a smith of mastery 15 cannot strike with the sledge; one of 20 can', () => {
    const novice = smith(15);
    const items = Object.keys(novice.data.inventory.items).length;
    const r = sledgeForge(novice);
    expect(r.ok).toBe(false);
    expect(Object.keys(novice.data.inventory.items)).toHaveLength(items);
    expect(sledgeForge(smith(20)).ok).toBe(true);
  });

  it("an iron sword's billet is the light tier; an ironglass one is the board it always was", () => {
    const s = smith(10);
    expect(boardFor(s.data.inventory, 'iron_longsword').tier).toBe(1);
    expect(boardFor(s.data.inventory, 'ironglass_longsword').tier).toBe(2);
  });
});
