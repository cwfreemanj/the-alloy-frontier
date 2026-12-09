/**
 * The forge's new strikes over the wire (docs/forge-hand.md). Whether a smith has learned a strike is the server's
 * replay to decide (@alloy/crafting, forge-hand.test.ts); the protocol only reads what was sent.
 */
import { describe, expect, it } from 'vitest';
import { STRIKE_KINDS } from '@alloy/crafting';
import { FORGE_STRIKE_KINDS, parseWorldClientMsg } from '@alloy/protocol';

const forge = (strikes: unknown) =>
  parseWorldClientMsg(JSON.stringify({ t: 'act', id: 1, a: { k: 'forge', req: { txId: 'tx-1', blueprintId: 'iron_longsword', mode: 'masterwork', bufferQuantity: 2, temper: 'oil', evidence: { heat: 'cherry', strikes } } } }));

describe('the forge over the wire', () => {
  it('the protocol knows the same strikes as the anvil', () => {
    expect([...FORGE_STRIKE_KINDS]).toEqual(STRIKE_KINDS);
  });

  it('a forge with the new strikes, and which way a turning one lay, is read whole', () => {
    const strikes = [
      { x: 1, y: 2, kind: 'sledge' },
      { x: 3, y: 3, kind: 'draw', dir: 'v' },
      { x: 0, y: 6, kind: 'fuller' },
      { x: 2, y: 2, kind: 'flatter' },
      { x: 4, y: 1, kind: 'set' },
    ];
    expect(forge(strikes)).toMatchObject({ t: 'act', a: { k: 'forge', req: { evidence: { heat: 'cherry', strikes } } } });
  });

  it("an unknown strike, or a way that isn't a row or a column, is refused", () => {
    expect(forge([{ x: 1, y: 2, kind: 'anvil-drop' }])).toBeNull();
    expect(forge([{ x: 1, y: 2, kind: 'draw', dir: 'slantwise' }])).toBeNull();
  });

  it("an older browser's two strikes read as before", () => {
    const strikes = [
      { x: 1, y: 2, kind: 'spread' },
      { x: 0, y: 0, kind: 'focused' },
    ];
    expect(forge(strikes)).toMatchObject({ a: { req: { evidence: { strikes } } } });
  });
});
