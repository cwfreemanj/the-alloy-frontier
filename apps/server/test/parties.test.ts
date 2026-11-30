/**
 * Parties on the server (docs/parties.md): invites, joining, leaving, the leader's powers,
 * party chat, and kill credit shared with party members nearby.
 */
import { describe, expect, it } from 'vitest';
import { PARTY_LIMITS, type AvatarState, type PartyInfo, type WorldServerMsg } from '@alloy/protocol';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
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
  const char = await ctx.host.open(`acct-${name}`);
  const id = ctx.room.join(name, (m) => inbox.push(m), `acct-${name}`, () => {}, char)!;
  const send = (m: unknown) => ctx.room.handle(id, JSON.stringify(m), (x2) => inbox.push(x2));
  send({ t: 'state', s: avatar(x, z) });
  return {
    id,
    name,
    inbox,
    send,
    at: (x2: number, z2: number) => send({ t: 'state', s: avatar(x2, z2) }),
    party: (op: Record<string, unknown>) => send({ t: 'party', ...op }),
    /** The latest party this player was sent (undefined: never sent one). */
    current: (): PartyInfo | null | undefined => {
      const all = inbox.filter((m): m is Extract<WorldServerMsg, { t: 'party' }> => m.t === 'party');
      return all.length ? all[all.length - 1].party : undefined;
    },
    invites: () => inbox.filter((m): m is Extract<WorldServerMsg, { t: 'partyInvite' }> => m.t === 'partyInvite'),
    system: () => inbox.filter((m) => m.t === 'chat' && m.ch === 'system').map((m) => (m as { text: string }).text),
    lines: (ch: string) => inbox.filter((m) => m.t === 'chat' && m.ch === ch).map((m) => (m as { text: string }).text),
  };
}
type P = Awaited<ReturnType<typeof player>>;

/** a invites b, b accepts. */
function join(a: P, b: P) {
  a.party({ op: 'invite', name: b.name });
  b.party({ op: 'accept', from: a.id });
}

describe('parties on the server', () => {
  it('invites by name, joins on accept, and sends every member the party', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman', 300, 300);
    a.party({ op: 'invite', name: 'freeman' });
    expect(b.invites()).toEqual([{ t: 'partyInvite', from: a.id, name: 'Neal' }]);
    expect(a.system().at(-1)).toBe('You invited Freeman to your party.');
    expect(a.current()).toBeUndefined(); // no party until someone accepts

    b.party({ op: 'accept', from: a.id });
    const want = { leader: a.id, members: [{ id: a.id, name: 'Neal' }, { id: b.id, name: 'Freeman' }] };
    expect(a.current()).toMatchObject(want);
    expect(b.current()).toMatchObject(want);
    expect(b.system().at(-1)).toBe('Freeman joined the party.');
  });

  it('party chat reaches every member anywhere, and nobody else', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman', 500, 500);
    const c = await player(ctx, 'Other', 1, 0);
    join(a, b);
    a.send({ t: 'chat', ch: 'party', text: 'to the quarry' });
    expect(b.lines('party')).toEqual(['to the quarry']);
    expect(a.lines('party')).toEqual(['to the quarry']);
    expect(c.lines('party')).toEqual([]);
  });

  it('refuses bad invites: self, unknown, already in a party, not the leader, expired', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    const c = await player(ctx, 'Third');
    const d = await player(ctx, 'Fourth');
    a.party({ op: 'invite', name: 'Neal' });
    expect(a.system().at(-1)).toBe('You can’t invite yourself.');
    a.party({ op: 'invite', name: 'Ghost' });
    expect(a.system().at(-1)).toBe('No one called Ghost is in the world.');
    join(a, b);
    c.party({ op: 'invite', name: 'Freeman' });
    expect(c.system().at(-1)).toBe('Freeman is already in a party.');
    b.party({ op: 'invite', name: 'Third' });
    expect(b.system().at(-1)).toBe('Only the party leader can invite.');

    a.party({ op: 'invite', name: 'Fourth' });
    ctx.clock.advance(PARTY_LIMITS.inviteMs + 1);
    d.party({ op: 'accept', from: a.id });
    expect(d.system().at(-1)).toBe('That invite has expired.');
    expect(d.current()).toBeUndefined();
    // Accepting an invite that was never made.
    c.party({ op: 'accept', from: a.id });
    expect(c.system().at(-1)).toBe('That invite has expired.');
  });

  it(`holds at most ${PARTY_LIMITS.maxSize} players`, async () => {
    const ctx = setup();
    const lead = await player(ctx, 'Lead');
    for (let i = 1; i < PARTY_LIMITS.maxSize; i++) join(lead, await player(ctx, `Member${i}`));
    expect(lead.current()?.members).toHaveLength(PARTY_LIMITS.maxSize);
    await player(ctx, 'OneTooMany');
    lead.party({ op: 'invite', name: 'OneTooMany' });
    expect(lead.system().at(-1)).toBe(`Your party is full (${PARTY_LIMITS.maxSize} players).`);
  });

  it('a declined invite tells the inviter', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    a.party({ op: 'invite', name: 'Freeman' });
    b.party({ op: 'decline', from: a.id });
    expect(a.system().at(-1)).toBe('Freeman declined your party invite.');
    b.party({ op: 'accept', from: a.id });
    expect(b.system().at(-1)).toBe('That invite has expired.');
  });

  it('leaving passes the lead on; the last two parting disbands the party', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    const c = await player(ctx, 'Third');
    join(a, b);
    join(a, c);
    a.party({ op: 'leave' });
    expect(a.current()).toBeNull();
    expect(b.current()).toMatchObject({ leader: b.id, members: [{ id: b.id }, { id: c.id }] });
    expect(c.system().at(-1)).toBe('Neal left the party. Freeman leads the party now.');
    b.party({ op: 'leave' });
    expect(b.current()).toBeNull();
    expect(c.current()).toBeNull();
    expect(c.system().at(-1)).toBe('Freeman left the party. The party disbanded.');
    c.party({ op: 'leave' });
    expect(c.system().at(-1)).toBe('You are not in a party.');
  });

  it('the leader can remove a member and pass the lead; others cannot', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    const c = await player(ctx, 'Third');
    join(a, b);
    join(a, c);
    b.party({ op: 'kick', id: c.id });
    expect(b.system().at(-1)).toBe('Only the party leader can remove players.');
    a.party({ op: 'kick', id: c.id });
    expect(c.current()).toBeNull();
    expect(c.system().at(-1)).toBe('Third was removed from the party.');
    join(a, c);
    a.party({ op: 'lead', id: b.id });
    expect(c.current()?.leader).toBe(b.id);
    a.party({ op: 'invite', name: 'Fourth' });
    expect(a.system().at(-1)).toBe('No one called Fourth is in the world.');
    a.party({ op: 'lead', id: c.id });
    expect(a.system().at(-1)).toBe('Only the party leader can pass the lead.');
  });

  it('leaving the world leaves the party', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    const c = await player(ctx, 'Third');
    join(a, b);
    join(a, c);
    ctx.room.leave(a.id);
    expect(b.current()).toMatchObject({ leader: b.id, members: [{ id: b.id }, { id: c.id }] });
    expect(b.system().at(-1)).toBe('Neal left the party. Freeman leads the party now.');
  });

  it('refuses malformed party messages', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const before = ctx.room.stats.malformed;
    a.party({ op: 'invite' });
    a.party({ op: 'kick', id: 42 });
    a.party({ op: 'disband' });
    expect(ctx.room.stats.malformed).toBe(before + 3);
  });

  it('party members near a kill share the credit; one far away does not', async () => {
    const ctx = setup();
    const scav = ctx.room.enemies.find((e) => e.spawn.type === 'scavenger')!;
    const a = await player(ctx, 'Neal', scav.x, scav.z + 1);
    const near = await player(ctx, 'Freeman', scav.x + 10, scav.z);
    const far = await player(ctx, 'Faraway', scav.x, scav.z + PARTY_LIMITS.shareRange + 20);
    const stranger = await player(ctx, 'Stranger', scav.x + 2, scav.z);
    join(a, near);
    join(a, far);
    scav.brain.health = 1;
    ctx.clock.advance(1100);
    a.send({ t: 'hit', enemyId: scav.id, attackId: 'light1', damage: 50, stagger: 0, guardBreak: false, crit: false });
    const kill = a.inbox.find((m) => m.t === 'kill') as Extract<WorldServerMsg, { t: 'kill' }>;
    expect(kill.contributors.sort()).toEqual([a.id, near.id].sort());
    expect(kill.contributors).not.toContain(far.id);
    expect(kill.contributors).not.toContain(stranger.id);
    // The nearby party member was rewarded by the server too.
    expect(near.inbox.some((m) => m.t === 'char' && m.events.some((e) => e.type === 'toast' && (e as { text: string }).text.includes('defeated')))).toBe(true);
  });
});
