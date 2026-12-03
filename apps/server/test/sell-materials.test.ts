/** The shape of selling materials to Bram (playtest 3 Dec): the server parses it; the rules decide the rest. */
import { describe, expect, it } from 'vitest';
import { parseWorldClientMsg } from '@alloy/protocol';

describe('sellMat messages', () => {
  it('is a well-formed message for the server, and older shapes are refused', () => {
    expect(parseWorldClientMsg(JSON.stringify({ t: 'act', id: 1, a: { k: 'sellMat', mat: 'iron_ore', qty: 3 } }))).toMatchObject({ t: 'act', a: { k: 'sellMat', mat: 'iron_ore', qty: 3 } });
    expect(parseWorldClientMsg(JSON.stringify({ t: 'act', id: 1, a: { k: 'sellMat', mat: 'iron_ore', qty: 0 } }))).toBeNull();
    expect(parseWorldClientMsg(JSON.stringify({ t: 'act', id: 1, a: { k: 'sellMat', qty: 3 } }))).toBeNull();
  });
});
