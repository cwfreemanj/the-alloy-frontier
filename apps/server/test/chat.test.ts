/**
 * Chat and emotes on the server (docs/chat.md): the server decides who hears a line, cleans it,
 * and limits how fast anyone can send.
 */
import { describe, expect, it } from 'vitest';
import { CHAT_LIMITS, cleanChatText, findByName, type AvatarState, type WorldServerMsg } from '@alloy/protocol';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { WorldRoom } from '../src/worldRoom';

const avatar = (x: number, z: number): AvatarState => ({ x, y: 0, z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

function setup() {
  let t = 1_000_000;
  const clock = { now: () => t, advance: (ms: number) => (t += ms) };
  const host = new CharacterHost(new MemoryCharacterStore(), clock.now);
  const room = new WorldRoom(clock.now, host, () => 0.5, true);
  return { clock, host, room };
}

type Ctx = ReturnType<typeof setup>;

function wire(ctx: Ctx, id: string, inbox: WorldServerMsg[]) {
  const send = (m: unknown) => ctx.room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
  return {
    id,
    inbox,
    send,
    at: (x: number, z: number) => send({ t: 'state', s: avatar(x, z) }),
    say: (ch: string, text: string, to?: string) => send({ t: 'chat', ch, text, ...(to ? { to } : {}) }),
    lines: () => inbox.filter((m): m is Extract<WorldServerMsg, { t: 'chat' }> => m.t === 'chat'),
    system: () => inbox.filter((m) => m.t === 'chat' && m.ch === 'system').map((m) => (m as { text: string }).text),
    emotes: () => inbox.filter((m): m is Extract<WorldServerMsg, { t: 'emote' }> => m.t === 'emote'),
  };
}

async function signedIn(ctx: Ctx, name: string, x = 0, z = 0) {
  const inbox: WorldServerMsg[] = [];
  const char = await ctx.host.open(`acct-${name}`);
  const id = ctx.room.join(name, (m) => inbox.push(m), `acct-${name}`, () => {}, char)!;
  const p = wire(ctx, id, inbox);
  p.at(x, z);
  return p;
}

function guest(ctx: Ctx, name: string, x = 0, z = 0) {
  const inbox: WorldServerMsg[] = [];
  const id = ctx.room.handle(null, JSON.stringify({ t: 'hello', name, protocol: 3 }), (m) => inbox.push(m))!;
  const p = wire(ctx, id, inbox);
  p.at(x, z);
  return p;
}

describe('chat on the server', () => {
  it('world chat reaches everyone in the world; say only reaches players nearby, with the speaker', async () => {
    const ctx = setup();
    const a = await signedIn(ctx, 'Neal', 0, 0);
    const b = await signedIn(ctx, 'Bram', 10, 0);
    const far = await signedIn(ctx, 'Faraway', 0, CHAT_LIMITS.sayRange + 20);
    const g = guest(ctx, 'Visitor', 5, 5);
    a.say('world', 'Hello, frontier!');
    for (const p of [a, b, far, g]) expect(p.lines().at(-1)).toMatchObject({ ch: 'world', text: 'Hello, frontier!', from: a.id, name: 'Neal' });

    a.say('say', 'Anyone near the forge?');
    expect(b.lines().at(-1)).toMatchObject({ ch: 'say', text: 'Anyone near the forge?', name: 'Neal' });
    expect(a.lines().at(-1)).toMatchObject({ ch: 'say', from: a.id });
    expect(g.lines().at(-1)?.ch).toBe('say');
    expect(far.lines().at(-1)?.ch).toBe('world'); // didn't hear the say
  });

  it('whispers reach only the named player (any case) and echo to the sender', async () => {
    const ctx = setup();
    const a = await signedIn(ctx, 'Neal', 0, 0);
    const b = await signedIn(ctx, 'Freeman', 500, 500);
    const c = await signedIn(ctx, 'Other', 0, 1);
    a.say('whisper', 'meet at the quarry', 'freeman');
    expect(b.lines().at(-1)).toMatchObject({ ch: 'whisper', text: 'meet at the quarry', name: 'Neal', to: 'Freeman' });
    expect(a.lines().at(-1)).toMatchObject({ ch: 'whisper', to: 'Freeman', from: a.id });
    expect(c.lines()).toHaveLength(0);

    a.say('whisper', 'hi', 'Nobody');
    expect(a.system().at(-1)).toBe('No one called Nobody is in the world.');
    a.say('whisper', 'hi', 'neal');
    expect(a.system().at(-1)).toBe('You can’t whisper to yourself.');
  });

  it('whispers find a guest by their name without the guest mark', async () => {
    const ctx = setup();
    const a = await signedIn(ctx, 'Neal');
    const g = guest(ctx, 'Visitor', 50, 50);
    a.say('whisper', 'welcome', 'visitor');
    expect(g.lines().at(-1)).toMatchObject({ ch: 'whisper', text: 'welcome', to: 'Visitor (guest)' });
  });

  it('guests can talk nearby but not in world chat or whispers; party and guild wait for those features', async () => {
    const ctx = setup();
    const a = await signedIn(ctx, 'Neal');
    const g = guest(ctx, 'Visitor', 1, 1);
    g.say('world', 'hello all');
    g.say('whisper', 'psst', 'Neal');
    expect(g.system()).toEqual(['Sign in to use world chat and whispers. Guests can talk to players nearby.', 'Sign in to use world chat and whispers. Guests can talk to players nearby.']);
    expect(a.lines()).toHaveLength(0);
    g.say('say', 'hello there');
    expect(a.lines().at(-1)).toMatchObject({ ch: 'say', name: 'Visitor (guest)', text: 'hello there' });

    a.say('party', 'ready?');
    a.say('guild', 'ready?');
    expect(a.system()).toEqual(['You are not in a party. Invite someone with /invite Name.', 'You are not in a guild.']);
  });

  it('players still on the title screen cannot chat', async () => {
    const ctx = setup();
    const inbox: WorldServerMsg[] = [];
    const char = await ctx.host.open('acct-title');
    const id = ctx.room.join('Title', (m) => inbox.push(m), 'acct-title', () => {}, char)!;
    const p = wire(ctx, id, inbox);
    p.say('world', 'hello');
    expect(p.system()).toEqual(['Enter the world to chat.']);
  });

  it('limits how fast a player can send, then lets them speak again', async () => {
    const ctx = setup();
    const a = await signedIn(ctx, 'Neal');
    const b = await signedIn(ctx, 'Bram', 1, 0);
    for (let i = 0; i < CHAT_LIMITS.burst + 2; i++) a.say('say', `line ${i}`);
    expect(b.lines()).toHaveLength(CHAT_LIMITS.burst);
    expect(a.system()).toContain('You are sending messages too quickly.');
    ctx.clock.advance(CHAT_LIMITS.refillMs);
    a.say('say', 'again');
    expect(b.lines().at(-1)?.text).toBe('again');
  });

  it('cleans text and refuses malformed chat', async () => {
    const ctx = setup();
    const a = await signedIn(ctx, 'Neal');
    const b = await signedIn(ctx, 'Bram', 1, 0);
    const ch = (n: number) => String.fromCharCode(n);
    a.say('say', `  two${ch(0)} ${ch(10)} lines${ch(0x202e)} here  `);
    expect(b.lines().at(-1)?.text).toBe('two lines here');
    a.say('say', 'x'.repeat(400));
    expect(b.lines().at(-1)?.text).toHaveLength(CHAT_LIMITS.maxLength);

    const before = ctx.room.stats.malformed;
    a.say('say', '   ');
    a.say('shout', 'hello');
    a.say('whisper', 'no name');
    a.send({ t: 'chat', ch: 'say', text: 'hi', to: 'Bram' });
    a.send({ t: 'chat', ch: 'say', text: 42 });
    a.send({ t: 'emote', e: 'moonwalk' });
    expect(ctx.room.stats.malformed).toBe(before + 6);
  });

  it('sends an emote to players nearby and the player themselves', async () => {
    const ctx = setup();
    const a = await signedIn(ctx, 'Neal');
    const b = await signedIn(ctx, 'Bram', 5, 0);
    const far = await signedIn(ctx, 'Faraway', 0, CHAT_LIMITS.emoteRange + 10);
    a.send({ t: 'emote', e: 'wave' });
    expect(a.emotes().at(-1)).toEqual({ t: 'emote', from: a.id, name: 'Neal', e: 'wave' });
    expect(b.emotes().at(-1)).toEqual({ t: 'emote', from: a.id, name: 'Neal', e: 'wave' });
    expect(far.emotes()).toHaveLength(0);
  });
});

describe('chat rules', () => {
  it('cleanChatText strips control and formatting characters', () => {
    expect(cleanChatText(`a${String.fromCharCode(9)}b${String.fromCharCode(0x200b)}c`)).toBe('a b c');
    expect(cleanChatText('<b>bold</b>')).toBe('<b>bold</b>'); // shown as text, never as HTML
  });

  it('findByName matches any case, the name without the guest mark, and spots duplicates', () => {
    const list = [{ name: 'Neal' }, { name: 'Sam (guest)' }, { name: 'Twin' }, { name: 'twin' }];
    expect(findByName(list, 'NEAL')).toEqual({ name: 'Neal' });
    expect(findByName(list, 'sam')).toEqual({ name: 'Sam (guest)' });
    expect(findByName(list, 'twin')).toBe('ambiguous');
    expect(findByName(list, 'nobody')).toBeNull();
  });
});
