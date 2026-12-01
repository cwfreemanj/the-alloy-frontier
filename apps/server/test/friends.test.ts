/**
 * Friends on the server (docs/friends.md): a request answered Y or N puts each on the other's list, friends see each
 * other come online, removing takes both off, and the lists are saved and survive a restart.
 */
import { describe, expect, it } from 'vitest';
import { FRIEND_LIMITS, parseWorldClientMsg, type AvatarState, type FriendsView, type WorldServerMsg } from '@alloy/protocol';
import { MemoryKV } from '../src/accounts/kv';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { FRIENDS_KEY, FriendBook } from '../src/friends';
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
    friend: (op: Record<string, unknown>) => send({ t: 'friend', ...op }),
    list: (): FriendsView['friends'] | undefined => {
      const all = inbox.filter((m): m is Extract<WorldServerMsg, { t: 'friends' }> => m.t === 'friends');
      return all.length ? all[all.length - 1].friends : undefined;
    },
    system: () => inbox.filter((m) => m.t === 'chat' && m.ch === 'system').map((m) => (m as { text: string }).text),
  };
}
type P = Awaited<ReturnType<typeof player>>;

function befriend(a: P, b: P) {
  a.friend({ op: 'add', name: b.name });
  b.friend({ op: 'accept', from: a.id });
}

describe('friends on the server', () => {
  it('asks by name; accepting puts each on the other’s list', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman', 500, 500);
    expect(a.list()).toEqual([]);
    a.friend({ op: 'add', name: 'freeman' });
    expect(b.inbox.find((m) => m.t === 'friendRequest')).toEqual({ t: 'friendRequest', from: a.id, name: 'Neal' });
    expect(a.system().at(-1)).toBe('You asked Freeman to be your friend.');
    b.friend({ op: 'accept', from: a.id });
    expect(a.list()).toEqual([{ key: b.key, name: 'Freeman', online: true }]);
    expect(b.list()).toEqual([{ key: a.key, name: 'Neal', online: true }]);
    expect(a.system().at(-1)).toBe('You and Freeman are now friends.');
    a.friend({ op: 'add', name: 'Freeman' });
    expect(a.system().at(-1)).toBe('Freeman is already your friend.');
  });

  it('asking someone who already asked you makes you friends', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    a.friend({ op: 'add', name: 'Freeman' });
    b.friend({ op: 'add', name: 'Neal' });
    expect(a.list()!.map((f) => f.name)).toEqual(['Freeman']);
    expect(b.list()!.map((f) => f.name)).toEqual(['Neal']);
  });

  it('declines, expired requests, yourself, guests and unknown names are handled', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    a.friend({ op: 'add', name: 'Freeman' });
    b.friend({ op: 'decline', from: a.id });
    expect(a.system().at(-1)).toBe('Freeman declined your friend request.');
    b.friend({ op: 'accept', from: a.id });
    expect(b.system().at(-1)).toBe('That friend request has expired.');
    a.friend({ op: 'add', name: 'Freeman' });
    ctx.clock.advance(FRIEND_LIMITS.requestMs + 1);
    b.friend({ op: 'accept', from: a.id });
    expect(b.system().at(-1)).toBe('That friend request has expired.');
    expect(a.list()).toEqual([]);
    a.friend({ op: 'add', name: 'Neal' });
    expect(a.system().at(-1)).toBe('You can’t add yourself.');
    a.friend({ op: 'add', name: 'Nobody' });
    expect(a.system().at(-1)).toBe('No one called Nobody is in the world.');

    const inbox: WorldServerMsg[] = [];
    const gid = ctx.room.handle(null, JSON.stringify({ t: 'hello', name: 'Visitor', protocol: 3 }), (m) => inbox.push(m))!;
    ctx.room.handle(gid, JSON.stringify({ t: 'state', s: avatar(0, 0) }), (m) => inbox.push(m));
    ctx.room.handle(gid, JSON.stringify({ t: 'friend', op: 'add', name: 'Neal' }), (m) => inbox.push(m));
    expect(inbox.filter((m) => m.t === 'chat').map((m) => (m as { text: string }).text)).toContain('Sign in to add friends: friends are kept with your character.');
    a.friend({ op: 'add', name: 'Visitor' });
    expect(a.system().at(-1)).toBe('Visitor (guest) is playing as a guest and can’t have friends saved.');
  });

  it('friends see each other go offline and come back online', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    befriend(a, b);
    ctx.room.leave(b.id);
    expect(a.list()).toEqual([{ key: b.key, name: 'Freeman', online: false }]);
    const back = await player(ctx, 'Freeman');
    expect(back.list()).toEqual([{ key: a.key, name: 'Neal', online: true }]);
    expect(a.list()![0].online).toBe(true);
    expect(a.system().at(-1)).toBe('Your friend Freeman is online.');
  });

  it('removing a friend takes both off', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    befriend(a, b);
    a.friend({ op: 'remove', key: b.key });
    expect(a.list()).toEqual([]);
    expect(b.list()).toEqual([]);
    expect(a.system().at(-1)).toBe('Freeman is no longer your friend.');
    a.friend({ op: 'remove', key: b.key });
    expect(a.system().at(-1)).toBe('They aren’t on your friends list.');
  });

  it('is saved and survives a restart; a deleted character comes off every list', async () => {
    const kv = new MemoryKV();
    const ctx = setup();
    ctx.room.friends.persist = (d) => kv.put(FRIENDS_KEY, d);
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    const c = await player(ctx, 'Third');
    befriend(a, b);
    befriend(c, a);
    await ctx.room.friends.flush();
    const restarted = new FriendBook();
    expect(restarted.restore(await kv.get(FRIENDS_KEY))).toBe(true);
    expect(restarted.view(a.key, () => false).friends.map((f) => f.name)).toEqual(['Freeman', 'Third']);
    expect(restarted.isFriend(b.key, a.key)).toBe(true);
    expect(new FriendBook().restore({ v: 2 })).toBe(false);

    ctx.room.leave(a.id);
    ctx.room.characterDeleted(a.key);
    expect(b.list()).toEqual([]);
    expect(c.list()).toEqual([]);
    await ctx.room.friends.flush();
    const after = new FriendBook();
    after.restore(await kv.get(FRIENDS_KEY));
    expect(after.keys(a.key)).toEqual([]);
    expect(after.isFriend(b.key, a.key)).toBe(false);
  });

  it('parses friend messages and refuses malformed ones', () => {
    expect(parseWorldClientMsg(JSON.stringify({ t: 'friend', op: 'add', name: 'Neal' }))).toEqual({ t: 'friend', op: 'add', name: 'Neal' });
    expect(parseWorldClientMsg(JSON.stringify({ t: 'friend', op: 'remove', key: 'acct-1' }))).toEqual({ t: 'friend', op: 'remove', key: 'acct-1' });
    expect(parseWorldClientMsg(JSON.stringify({ t: 'friend', op: 'add', name: 5 }))).toBeNull();
    expect(parseWorldClientMsg(JSON.stringify({ t: 'friend', op: 'nope' }))).toBeNull();
  });
});
