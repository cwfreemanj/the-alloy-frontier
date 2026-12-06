/** Ignoring a player (docs/chat.md): their chat, emotes, invites and requests don't reach you; the list is kept. */
import { describe, expect, it } from 'vitest';
import { parseWorldClientMsg, type AvatarState, type WorldServerMsg } from '@alloy/protocol';
import { terrainHeight } from '@alloy/world';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { IgnoreBook } from '../src/ignores';
import { WorldRoom } from '../src/worldRoom';

const avatar = (x: number, z: number): AvatarState => ({ x, y: terrainHeight(x, z), z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

function world() {
  let t = 1_000_000;
  const now = () => t;
  const host = new CharacterHost(new MemoryCharacterStore(), now);
  const room = new WorldRoom(now, host, () => 0.5, true);
  const wire = (id: string, inbox: WorldServerMsg[]) => {
    const send = (m: unknown) => {
      t += 2100; // past the chat flood limit (one message every 2 s after a burst)
      room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
    };
    send({ t: 'state', s: avatar(0, 4) });
    const said = () => inbox.filter((m) => m.t === 'chat').map((m) => (m as { text: string }).text);
    return { id, inbox, send, said, got: (t: string) => inbox.filter((m) => m.t === t) };
  };
  const guest = (name: string) => {
    const inbox: WorldServerMsg[] = [];
    return wire(room.join(`${name} (guest)`, (m) => inbox.push(m), null, () => {})!, inbox);
  };
  const signed = async (account: string, name: string) => {
    const inbox: WorldServerMsg[] = [];
    const char = await host.open(account);
    return wire(room.join(name, (m) => inbox.push(m), account, () => {}, char)!, inbox);
  };
  return { room, guest, signed };
}

describe('ignoring a player', () => {
  it('stops their chat, emotes, whispers and invites reaching you, and nobody else is affected', async () => {
    const { signed } = world();
    const a = await signed('acct-a', 'Ada');
    const b = await signed('acct-b', 'Bea');
    const c = await signed('acct-c', 'Cy');
    a.send({ t: 'ignore', op: 'add', name: 'Bea' });
    expect(a.got('ignores').at(-1)).toMatchObject({ list: [{ key: 'acct-b', name: 'Bea' }] });
    for (const ch of ['say', 'world'] as const) b.send({ t: 'chat', ch, text: `hello ${ch}` });
    b.send({ t: 'emote', e: 'wave' });
    expect(a.said().filter((x) => x.startsWith('hello'))).toEqual([]);
    expect(a.got('emote')).toEqual([]);
    expect(c.said().filter((x) => x.startsWith('hello'))).toEqual(['hello say', 'hello world']);
    b.send({ t: 'chat', ch: 'whisper', to: 'Ada', text: 'psst' });
    expect(b.said().at(-1)).toBe('Ada isn’t taking whispers from you.');
    expect(a.said()).not.toContain('psst');
    b.send({ t: 'party', op: 'invite', name: 'Ada' });
    b.send({ t: 'friend', op: 'add', name: 'Ada' });
    b.send({ t: 'trade', op: 'request', name: 'Ada' });
    expect(a.got('partyInvite').length + a.got('friendRequest').length + a.got('tradeRequest').length).toBe(0);
    expect(b.said().slice(-3)).toEqual(['Ada isn’t taking invites from you.', 'Ada isn’t taking friend requests from you.', 'Ada isn’t taking trade requests from you.']);
    // Ada can still talk to Bea: it's one way.
    a.send({ t: 'chat', ch: 'say', text: 'still here' });
    expect(b.said()).toContain('still here');
    // And stop ignoring.
    a.send({ t: 'ignore', op: 'remove', key: 'acct-b' });
    b.send({ t: 'chat', ch: 'say', text: 'back' });
    expect(a.said()).toContain('back');
  });

  it('works for guests, for the session, and a guest who leaves comes off others’ lists', async () => {
    const { room, guest, signed } = world();
    const a = guest('Ann');
    const b = guest('Ben');
    const c = await signed('acct-c', 'Cy');
    a.send({ t: 'ignore', op: 'add', name: 'Ben' });
    c.send({ t: 'ignore', op: 'add', name: 'Ben' });
    b.send({ t: 'chat', ch: 'say', text: 'hi' });
    expect(a.said()).not.toContain('hi');
    expect(c.said()).not.toContain('hi');
    room.leave(a.id);
    room.leave(b.id);
    // Ben's entry would stand for no one now (coming back makes a new guest): it goes, and Cy is told.
    expect(c.got('ignores').at(-1)).toMatchObject({ list: [] });
    expect(room.ignores.save().lists).toEqual({});
  });

  it('is saved for signed-in characters, without guests, and goes with a deleted character', async () => {
    let now = 0;
    const book = new IgnoreBook();
    const saved: unknown[] = [];
    book.persist = async (d) => void saved.push(d);
    expect(book.add('acct-a', 'acct-b', 'Bea', now++)).toBeNull();
    expect(book.add('acct-a', 'guest:p9', 'Gus (guest)', now++)).toBeNull();
    expect(book.add('acct-a', 'acct-a', 'Ada', now)).toBe('You can’t ignore yourself.');
    expect(book.add('acct-a', 'acct-b', 'Bea', now)).toMatch(/already/);
    const copy = new IgnoreBook();
    expect(copy.restore(book.save())).toBe(true);
    expect(copy.view('acct-a').list).toEqual([{ key: 'acct-b', name: 'Bea' }]);
    book.dropCharacter('acct-b');
    expect(book.has('acct-a', 'acct-b')).toBe(false);
    await book.flush();
    expect(saved.length).toBeGreaterThan(0);
  });

  it('shows a signed-in player’s guild under their name, set by the server', async () => {
    const { signed, guest, room } = world();
    const a = await signed('acct-g', 'Gilda');
    const b = await signed('acct-h', 'Hal');
    a.send({ t: 'guild', op: 'create', name: 'Ember Wrights' });
    a.send({ t: 'state', s: { ...avatar(0, 4), gt: 'Forged Tag' } });
    b.send({ t: 'state', s: avatar(1, 4) });
    room.publish();
    const players = b.got('players').at(-1) as Extract<WorldServerMsg, { t: 'players' }>;
    expect(players.list.find((p) => p.id === a.id)?.s.gt).toBe('Ember Wrights');
    // A guest can't claim one.
    const g = guest('Gus');
    g.send({ t: 'state', s: { ...avatar(2, 4), gt: 'Forged Tag' } });
    room.publish();
    expect((b.got('players').at(-1) as Extract<WorldServerMsg, { t: 'players' }>).list.find((p) => p.id === g.id)?.s.gt).toBeUndefined();
    expect(parseWorldClientMsg(JSON.stringify({ t: 'ignore', op: 'add', name: 'x'.repeat(65) }))).toBeNull();
  });
});
