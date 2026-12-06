/** Looking for a group (docs/parties.md): listings, who sees them, asking to join, and when a listing goes. */
import { describe, expect, it } from 'vitest';
import { LFG_LIMITS, PARTY_LIMITS, parseWorldClientMsg, type AvatarState, type WorldServerMsg } from '@alloy/protocol';
import { terrainHeight } from '@alloy/world';
import { WorldRoom } from '../src/worldRoom';

const avatar = (x: number, z: number): AvatarState => ({ x, y: terrainHeight(x, z), z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

function world() {
  let t = 1_000_000;
  const room = new WorldRoom(() => t, null, () => 0.5, true);
  const join = (name: string, x = 0, z = 4) => {
    const inbox: WorldServerMsg[] = [];
    const id = room.join(`${name} (guest)`, (m) => inbox.push(m), null, () => {})!;
    const send = (m: unknown) => room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
    send({ t: 'state', s: avatar(x, z) });
    const lfg = () => ([...inbox].reverse().find((m) => m.t === 'lfg') as Extract<WorldServerMsg, { t: 'lfg' }> | undefined)?.list ?? [];
    const said = () => inbox.filter((m) => m.t === 'chat' && m.ch === 'system').map((m) => (m as { text: string }).text);
    return { id, inbox, send, lfg, said };
  };
  const tick = (ms = 100) => {
    t += ms;
    room.publish();
  };
  return { room, join, tick, pass: (ms: number) => (t += ms) };
}

describe('looking for a group', () => {
  it('lists a player for everyone, wherever they are, until they stop', () => {
    const { join, tick } = world();
    const a = join('Alpha');
    const far = join('Faraway', 2, 248);
    a.send({ t: 'lfg', op: 'list', what: 'depths' });
    tick();
    expect(far.lfg()).toEqual([{ id: a.id, name: 'Alpha (guest)', what: 'depths', rank: null, size: 1 }]);
    expect(a.said().at(-1)).toMatch(/listed/);
    // Someone joining later is sent the list straight away.
    const late = join('Late');
    expect(late.lfg().map((e) => e.id)).toEqual([a.id]);
    a.send({ t: 'lfg', op: 'clear' });
    tick();
    expect(far.lfg()).toEqual([]);
  });

  it('a party lists through its leader, shows its size, and goes from the list when it fills', () => {
    const { join, tick } = world();
    const lead = join('Leader');
    const others = Array.from({ length: PARTY_LIMITS.maxSize - 1 }, (_, i) => join(`Mate${i}`));
    lead.send({ t: 'party', op: 'invite', name: 'Mate0 (guest)' });
    others[0].send({ t: 'party', op: 'accept', from: lead.id });
    others[0].send({ t: 'lfg', op: 'list', what: 'boss' });
    expect(others[0].said().at(-1)).toMatch(/Only your party’s leader/);
    lead.send({ t: 'lfg', op: 'list', what: 'boss' });
    tick();
    expect(lead.lfg()).toMatchObject([{ id: lead.id, size: 2 }]);
    others.slice(1).forEach((m, i) => {
      lead.send({ t: 'party', op: 'invite', name: `Mate${i + 1} (guest)` });
      m.send({ t: 'party', op: 'accept', from: lead.id });
    });
    tick();
    expect(lead.lfg()).toEqual([]); // full
  });

  it("goes when its player joins someone else's party, and after a while", () => {
    const { join, tick, pass } = world();
    const a = join('Alpha');
    const b = join('Bravo');
    const c = join('Charlie');
    a.send({ t: 'lfg', op: 'list', what: 'any' });
    c.send({ t: 'lfg', op: 'list', what: 'contracts' });
    tick();
    expect(b.lfg().map((e) => e.id).sort()).toEqual([a.id, c.id].sort());
    b.send({ t: 'party', op: 'invite', name: 'Alpha (guest)' });
    a.send({ t: 'party', op: 'accept', from: b.id });
    tick();
    expect(b.lfg().map((e) => e.id)).toEqual([c.id]);
    pass(LFG_LIMITS.listMs);
    tick();
    expect(b.lfg()).toEqual([]);
  });

  it('asking to join tells the listed player who it is, and how to invite them', () => {
    const { join, tick } = world();
    const a = join('Alpha');
    const b = join('Bravo');
    b.send({ t: 'lfg', op: 'ask', id: a.id });
    expect(b.said().at(-1)).toMatch(/aren’t looking/);
    a.send({ t: 'lfg', op: 'list', what: 'depths' });
    tick();
    b.send({ t: 'lfg', op: 'ask', id: a.id });
    expect(a.inbox.find((m) => m.t === 'lfgAsk')).toEqual({ t: 'lfgAsk', from: b.id, name: 'Bravo (guest)' });
    expect(a.said().at(-1)).toMatch(/\/invite Bravo/);
    // Accepting is the usual invite.
    a.send({ t: 'party', op: 'invite', name: 'Bravo (guest)' });
    b.send({ t: 'party', op: 'accept', from: a.id });
    tick();
    expect(a.lfg()).toMatchObject([{ id: a.id, size: 2 }]);
  });

  it('accepts only what it knows', () => {
    expect(parseWorldClientMsg(JSON.stringify({ t: 'lfg', op: 'list', what: 'depths' }))).toEqual({ t: 'lfg', op: 'list', what: 'depths' });
    expect(parseWorldClientMsg(JSON.stringify({ t: 'lfg', op: 'list', what: 'anything goes' }))).toBeNull();
    expect(parseWorldClientMsg(JSON.stringify({ t: 'lfg', op: 'shout' }))).toBeNull();
  });
});
