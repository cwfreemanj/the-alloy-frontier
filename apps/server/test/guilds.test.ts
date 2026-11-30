/**
 * Guilds on the server (docs/guilds.md): founding, invites, ranks, guild chat, online status, and
 * membership that is saved and survives a restart.
 */
import { describe, expect, it } from 'vitest';
import { GUILD_LIMITS, type AvatarState, type GuildView, type WorldServerMsg } from '@alloy/protocol';
import { MemoryKV } from '../src/accounts/kv';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { GUILDS_KEY, GuildBook } from '../src/guilds';
import { WorldRoom } from '../src/worldRoom';

const avatar = (x: number, z: number): AvatarState => ({ x, y: 0, z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

function setup() {
  let t = 1_000_000;
  const clock = { now: () => t, advance: (ms: number) => (t += ms) };
  const host = new CharacterHost(new MemoryCharacterStore(), clock.now);
  const room = new WorldRoom(clock.now, host, () => 0.99, true);
  return { clock, host, room };
}
type Ctx = ReturnType<typeof setup>;

async function player(ctx: Ctx, name: string, x = 0, z = 0) {
  const inbox: WorldServerMsg[] = [];
  const key = `acct-${name}`;
  const char = await ctx.host.open(key);
  const id = ctx.room.join(name, (m) => inbox.push(m), key, () => {}, char)!;
  const send = (m: unknown) => ctx.room.handle(id, JSON.stringify(m), (x2) => inbox.push(x2));
  send({ t: 'state', s: avatar(x, z) });
  return {
    id,
    key,
    name,
    inbox,
    send,
    guild: (op: Record<string, unknown>) => send({ t: 'guild', ...op }),
    current: (): GuildView | null | undefined => {
      const all = inbox.filter((m): m is Extract<WorldServerMsg, { t: 'guild' }> => m.t === 'guild');
      return all.length ? all[all.length - 1].guild : undefined;
    },
    system: () => inbox.filter((m) => m.t === 'chat' && m.ch === 'system').map((m) => (m as { text: string }).text),
    lines: (ch: string) => inbox.filter((m) => m.t === 'chat' && m.ch === ch).map((m) => (m as { text: string }).text),
  };
}
type P = Awaited<ReturnType<typeof player>>;

function join(by: P, who: P) {
  by.guild({ op: 'invite', name: who.name });
  who.guild({ op: 'accept', from: by.id });
}

describe('guilds on the server', () => {
  it('founds a guild, invites by name, and the new member joins as a member', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman', 400, 400);
    a.guild({ op: 'create', name: '  The   Iron Compact ' });
    expect(a.current()).toMatchObject({ name: 'The Iron Compact', rank: 'leader', members: [{ name: 'Neal', rank: 'leader', online: true }] });
    a.guild({ op: 'invite', name: 'freeman' });
    expect(b.inbox.find((m) => m.t === 'guildInvite')).toEqual({ t: 'guildInvite', from: a.id, name: 'Neal', guild: 'The Iron Compact' });
    b.guild({ op: 'accept', from: a.id });
    expect(b.current()).toMatchObject({ name: 'The Iron Compact', rank: 'member' });
    expect(a.current()!.members.map((m) => [m.name, m.rank])).toEqual([
      ['Neal', 'leader'],
      ['Freeman', 'member'],
    ]);
    expect(a.system().at(-1)).toBe('Freeman joined The Iron Compact.');
  });

  it('refuses bad names, taken names, and founding while in a guild', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    a.guild({ op: 'create', name: 'ab' });
    expect(a.system().at(-1)).toContain('A guild name is 3-24');
    a.guild({ op: 'create', name: '<script>' });
    expect(a.system().at(-1)).toContain('A guild name is 3-24');
    a.guild({ op: 'create', name: 'Forgeborn' });
    b.guild({ op: 'create', name: 'FORGEBORN' });
    expect(b.system().at(-1)).toBe('There is already a guild called FORGEBORN.');
    a.guild({ op: 'create', name: 'Another' });
    expect(a.system().at(-1)).toBe('Leave your guild first.');
  });

  it('guild chat reaches online members anywhere, and nobody else', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman', 900, 900);
    const c = await player(ctx, 'Other', 1, 0);
    a.guild({ op: 'create', name: 'Forgeborn' });
    join(a, b);
    b.send({ t: 'chat', ch: 'guild', text: 'raid at dusk' });
    expect(a.lines('guild')).toEqual(['raid at dusk']);
    expect(b.lines('guild')).toEqual(['raid at dusk']);
    expect(c.lines('guild')).toEqual([]);
    c.send({ t: 'chat', ch: 'guild', text: 'hello?' });
    expect(c.system().at(-1)).toBe('You are not in a guild.');
  });

  it('ranks: only the leader promotes, demotes and hands over; officers invite and remove members', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    const c = await player(ctx, 'Third');
    const d = await player(ctx, 'Fourth');
    a.guild({ op: 'create', name: 'Forgeborn' });
    join(a, b);
    b.guild({ op: 'invite', name: 'Third' });
    expect(b.system().at(-1)).toBe('Only the leader and officers can invite.');
    a.guild({ op: 'promote', key: b.key });
    expect(b.current()!.rank).toBe('officer');
    join(b, c);
    expect(c.current()!.rank).toBe('member');
    b.guild({ op: 'promote', key: c.key });
    expect(b.system().at(-1)).toBe('Only the guild leader can change ranks.');
    b.guild({ op: 'kick', key: a.key });
    expect(b.system().at(-1)).toBe('You can’t remove them.');
    b.guild({ op: 'kick', key: c.key });
    expect(c.current()).toBeNull();
    expect(c.system().at(-1)).toBe('You were removed from Forgeborn.');
    a.guild({ op: 'lead', key: b.key });
    expect(b.current()!.rank).toBe('leader');
    expect(a.current()!.rank).toBe('officer');
    b.guild({ op: 'demote', key: a.key });
    expect(a.current()!.rank).toBe('member');
    a.guild({ op: 'motd', text: 'hi' });
    expect(a.system().at(-1)).toBe('Only the leader and officers can set the message of the day.');
    b.guild({ op: 'motd', text: 'Meet at the forge on Fridays.' });
    expect(a.current()!.motd).toBe('Meet at the forge on Fridays.');
    d.guild({ op: 'kick', key: a.key });
    expect(d.system().at(-1)).toBe('You are not in a guild.');
  });

  it('a leaving leader hands the guild to the longest-serving officer; the last one out ends it', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    const c = await player(ctx, 'Third');
    a.guild({ op: 'create', name: 'Forgeborn' });
    join(a, b);
    ctx.clock.advance(10);
    join(a, c);
    a.guild({ op: 'promote', key: c.key });
    a.guild({ op: 'leave' });
    expect(a.current()).toBeNull();
    expect(c.current()!.rank).toBe('leader'); // the officer, though Freeman joined first
    expect(b.system().at(-1)).toBe('Neal left the guild. Third leads it now.');
    b.guild({ op: 'leave' });
    c.guild({ op: 'leave' });
    // The name is free again.
    a.guild({ op: 'create', name: 'Forgeborn' });
    expect(a.current()!.name).toBe('Forgeborn');
  });

  it('the leader can disband it; guests and expired invites are refused', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    const c = await player(ctx, 'Third');
    a.guild({ op: 'create', name: 'Forgeborn' });
    join(a, b);
    b.guild({ op: 'disband' });
    expect(b.system().at(-1)).toBe('Only the guild leader can disband the guild.');
    a.guild({ op: 'invite', name: 'Third' });
    ctx.clock.advance(GUILD_LIMITS.inviteMs + 1);
    c.guild({ op: 'accept', from: a.id });
    expect(c.system().at(-1)).toBe('That invite has expired.');
    a.guild({ op: 'disband' });
    expect(a.current()).toBeNull();
    expect(b.current()).toBeNull();
    expect(b.system().at(-1)).toBe('Forgeborn was disbanded.');

    const inbox: WorldServerMsg[] = [];
    const gid = ctx.room.handle(null, JSON.stringify({ t: 'hello', name: 'Visitor', protocol: 3 }), (m) => inbox.push(m))!;
    ctx.room.handle(gid, JSON.stringify({ t: 'state', s: avatar(0, 0) }), (m) => inbox.push(m));
    ctx.room.handle(gid, JSON.stringify({ t: 'guild', op: 'create', name: 'Guests' }), (m) => inbox.push(m));
    expect(inbox.filter((m) => m.t === 'chat').map((m) => (m as { text: string }).text)).toContain('Sign in to join a guild: guilds are kept with your character.');
    a.guild({ op: 'create', name: 'Forgeborn' });
    a.guild({ op: 'invite', name: 'Visitor' });
    expect(a.system().at(-1)).toBe('Visitor (guest) is playing as a guest and can’t join a guild.');
  });

  it('shows who is online, and sends the guild when a member comes back', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    a.guild({ op: 'create', name: 'Forgeborn' });
    join(a, b);
    ctx.room.leave(b.id);
    expect(a.current()!.members.find((m) => m.name === 'Freeman')!.online).toBe(false);
    const back = await player(ctx, 'Freeman');
    expect(back.current()).toMatchObject({ name: 'Forgeborn', rank: 'member' });
    expect(a.current()!.members.find((m) => m.name === 'Freeman')!.online).toBe(true);
  });

  it('is saved and survives a restart', async () => {
    const kv = new MemoryKV();
    const ctx = setup();
    ctx.room.guilds.persist = (d) => kv.put(GUILDS_KEY, d);
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    a.guild({ op: 'create', name: 'Forgeborn' });
    join(a, b);
    a.guild({ op: 'motd', text: 'Welcome' });
    await ctx.room.guilds.flush();

    const restarted = new GuildBook();
    expect(restarted.restore(await kv.get(GUILDS_KEY))).toBe(true);
    const g = restarted.guildOf(b.key)!;
    expect(g.name).toBe('Forgeborn');
    expect(restarted.view(g.id, a.key, () => false)).toMatchObject({ motd: 'Welcome', rank: 'leader', members: [{ name: 'Neal' }, { name: 'Freeman' }] });
    // New guilds get new ids after a restart.
    expect('error' in restarted.create('acct-new', 'New', 'Second Guild', 0)).toBe(false);
    expect(restarted.guildOf('acct-new')!.id).not.toBe(g.id);
    expect(new GuildBook().restore({ v: 2 })).toBe(false);
  });

  it('a deleted character leaves its guild, handing the lead on', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    a.guild({ op: 'create', name: 'Forgeborn' });
    join(a, b);
    ctx.room.leave(a.id);
    ctx.room.characterDeleted(a.key);
    expect(b.current()).toMatchObject({ rank: 'leader', members: [{ name: 'Freeman' }] });
    expect(b.system().at(-1)).toBe("Neal's character was deleted, so it left the guild. Freeman leads it now.");
    ctx.room.characterDeleted('acct-nobody'); // not in a guild: nothing happens
  });

  it('refuses malformed guild messages', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const before = ctx.room.stats.malformed;
    a.guild({ op: 'create' });
    a.guild({ op: 'kick', key: 7 });
    a.guild({ op: 'motd', text: 'x'.repeat(GUILD_LIMITS.motdMax * 2 + 1) });
    a.guild({ op: 'rename', name: 'x' });
    expect(ctx.room.stats.malformed).toBe(before + 4);
  });
});
