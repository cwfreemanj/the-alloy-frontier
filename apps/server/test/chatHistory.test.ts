/**
 * Chat history (docs/chat.md, "History"): coming into the world, a player is sent the recent world chat, their guild's
 * chat since they joined it and their whispers; never say or party chat, never lines from players they ignore.
 */
import { describe, expect, it } from 'vitest';
import { CHAT_HISTORY, type AvatarState, type ChatLineMsg, type WorldServerMsg } from '@alloy/protocol';
import { terrainHeight } from '@alloy/world';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { WorldRoom } from '../src/worldRoom';

const avatar = (x: number, z: number): AvatarState => ({ x, y: terrainHeight(x, z), z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

function world() {
  let t = 1_000_000;
  const now = () => t;
  const host = new CharacterHost(new MemoryCharacterStore(), now);
  const room = new WorldRoom(now, host, () => 0.5, true);
  const enter = async (name: string, account: string | null) => {
    const inbox: WorldServerMsg[] = [];
    const char = account ? await host.open(account) : undefined;
    const id = room.join(account ? name : `${name} (guest)`, (m) => inbox.push(m), account, () => {}, char)!;
    const send = (m: unknown) => {
      t += 2100; // past the chat flood limit
      room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
    };
    send({ t: 'state', s: avatar(0, 4) });
    return {
      id,
      inbox,
      send,
      say: (ch: string, text: string, to?: string) => send({ t: 'chat', ch, text, ...(to ? { to } : {}) }),
      history: () => (inbox.find((m) => m.t === 'chatHistory') as { lines: ChatLineMsg[] } | undefined)?.lines ?? [],
      leave: () => room.leave(id),
    };
  };
  return { room, enter, advance: (ms: number) => (t += ms) };
}

describe('chat history', () => {
  it('sends world chat said while a player was away, oldest first, marking their own lines', async () => {
    const w = world();
    const a = await w.enter('Ada', 'acct-a');
    const b = await w.enter('Bea', 'acct-b');
    a.say('world', 'one');
    b.say('world', 'two');
    a.leave();
    b.say('world', 'three');
    b.say('say', 'only for those standing here');
    const back = await w.enter('Ada', 'acct-a');
    const lines = back.history();
    expect(lines.map((l) => [l.name, l.text, l.self ?? false])).toEqual([
      ['Ada', 'one', true],
      ['Bea', 'two', false],
      ['Bea', 'three', false],
    ]);
    // Ids and times; no connection ids (they mean nothing after a reconnect).
    expect(lines.every((l) => typeof l.lid === 'string' && typeof l.at === 'number' && l.from === undefined)).toBe(true);
    expect(new Set(lines.map((l) => l.lid)).size).toBe(3);
    // The live lines carried the same ids, so a browser that saw them can skip them.
    const live = b.inbox.filter((m): m is ChatLineMsg => m.t === 'chat' && m.ch === 'world');
    expect(live.map((l) => l.lid)).toEqual(lines.map((l) => l.lid));
  });

  it('a guest gets world chat; guild chat goes to members, from when they joined', async () => {
    const w = world();
    const a = await w.enter('Ada', 'acct-a');
    const b = await w.enter('Bea', 'acct-b');
    a.send({ t: 'guild', op: 'create', name: 'Bellows' });
    a.say('guild', 'before Bea');
    a.send({ t: 'guild', op: 'invite', name: 'Bea' });
    b.send({ t: 'guild', op: 'accept', from: a.id });
    a.say('guild', 'welcome Bea');
    a.say('world', 'hello all');
    b.leave();
    const bBack = await w.enter('Bea', 'acct-b');
    expect(bBack.history().map((l) => `${l.ch}: ${l.text}`)).toEqual(['guild: welcome Bea', 'world: hello all']);
    const aBack = (a.leave(), await w.enter('Ada', 'acct-a'));
    expect(aBack.history().map((l) => l.text)).toEqual(['before Bea', 'welcome Bea', 'hello all']);
    const guest = await w.enter('Gus', null);
    expect(guest.history().map((l) => l.text)).toEqual(['hello all']);
  });

  it('keeps whispers for both characters, and hides lines from players now ignored', async () => {
    const w = world();
    const a = await w.enter('Ada', 'acct-a');
    const b = await w.enter('Bea', 'acct-b');
    const c = await w.enter('Cy', 'acct-c');
    a.say('whisper', 'psst', 'Bea');
    b.say('whisper', 'yes?', 'Ada');
    c.say('world', 'loud');
    a.send({ t: 'ignore', op: 'add', name: 'Cy' });
    a.leave();
    const back = await w.enter('Ada', 'acct-a');
    expect(back.history().map((l) => [l.text, l.to, l.self ?? false])).toEqual([
      ['psst', 'Bea', true],
      ['yes?', 'Ada', false],
    ]);
    b.leave();
    expect((await w.enter('Bea', 'acct-b')).history().map((l) => l.text)).toEqual(['psst', 'yes?', 'loud']);
    // A deleted character's whispers go with it.
    w.room.characterDeleted('acct-a');
    back.leave();
    expect((await w.enter('Ada', 'acct-a')).history().map((l) => l.text)).toEqual(['loud']);
  });

  it('keeps the last 50 world lines, and party chat not at all', async () => {
    const w = world();
    const a = await w.enter('Ada', 'acct-a');
    const b = await w.enter('Bea', 'acct-b');
    a.send({ t: 'party', op: 'invite', name: 'Bea' });
    b.send({ t: 'party', op: 'accept', from: a.id });
    a.say('party', 'party line');
    for (let i = 0; i < CHAT_HISTORY.world + 5; i++) a.say('world', `line ${i}`);
    const c = await w.enter('Cy', 'acct-c');
    const lines = c.history();
    expect(lines).toHaveLength(CHAT_HISTORY.world);
    expect(lines[0].text).toBe('line 5');
    expect(lines.some((l) => l.ch === 'party')).toBe(false);
  });
});
