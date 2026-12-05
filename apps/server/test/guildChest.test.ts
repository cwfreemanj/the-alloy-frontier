/**
 * The guild chest on the server (docs/guilds.md): members put things in at Bram's stall, the leader and officers take
 * what they like and members a few things a day, the log, a guild that can't end while its chest holds anything, a
 * failed save undone, one change at a time, and a restart.
 */
import { describe, expect, it } from 'vitest';
import { NPCS } from '@alloy/world';
import { GUILD_CHEST_LIMITS, type AvatarState, type GuildChestQuery, type GuildChestReply, type WorldServerMsg } from '@alloy/protocol';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { GuildChests } from '../src/guildChest';
import { WorldRoom } from '../src/worldRoom';

const BRAM = NPCS.bram.pos;
const DAY = 24 * 60 * 60 * 1000;
const avatar = (x: number, z: number): AvatarState => ({ x, y: 0, z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

function setup() {
  let t = Date.UTC(2026, 11, 5, 12);
  const clock = { now: () => t, advance: (ms: number) => (t += ms) };
  const store = new MemoryCharacterStore();
  const host = new CharacterHost(store, clock.now);
  const room = new WorldRoom(clock.now, host, () => 0.99, true);
  return { clock, store, host, room };
}
type Ctx = ReturnType<typeof setup>;

const tick = () => new Promise((r) => setTimeout(r, 0));

async function player(ctx: Ctx, name: string, signedIn = true) {
  const inbox: WorldServerMsg[] = [];
  const key = `acct-${name}`;
  const char = signedIn ? await ctx.host.open(key) : undefined;
  const id = ctx.room.join(signedIn ? name : `${name} (guest)`, (m) => inbox.push(m), signedIn ? key : null, () => {}, char)!;
  const send = (m: unknown) => {
    ctx.clock.advance(2100); // past the chat limit (guild commands count toward it)
    ctx.room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
  };
  send({ t: 'state', s: avatar(BRAM.x, BRAM.z) });
  let n = 0;
  return {
    id,
    key,
    name,
    char: char!,
    inbox,
    send,
    inv: () => char!.session.data.inventory,
    /** A chest request without waiting for its save. */
    ask: (q: GuildChestQuery): number => {
      const rid = ++n;
      ctx.room.handle(id, JSON.stringify({ t: 'guildChest', id: rid, q }), (x) => inbox.push(x));
      return rid;
    },
    answer: (rid: number) => inbox.find((m) => m.t === 'guildChestResult' && m.id === rid) as unknown as GuildChestReply | undefined,
    /** A chest request; resolves with the answer once its save has finished. */
    chest: async (q: GuildChestQuery): Promise<GuildChestReply> => {
      const rid = ++n;
      ctx.room.handle(id, JSON.stringify({ t: 'guildChest', id: rid, q }), (x) => inbox.push(x));
      await ctx.room.chests.flush();
      await tick();
      return inbox.find((m) => m.t === 'guildChestResult' && m.id === rid) as unknown as GuildChestReply;
    },
    system: () => inbox.filter((m) => m.t === 'chat' && m.ch === 'system').map((m) => (m as { text: string }).text),
  };
}
type P = Awaited<ReturnType<typeof player>>;

/** A guild of these players, the first leading it. Returns its id. */
function guild(ctx: Ctx, leader: P, ...members: P[]): string {
  leader.send({ t: 'guild', op: 'create', name: 'Bellows' });
  for (const m of members) {
    leader.send({ t: 'guild', op: 'invite', name: m.name });
    m.send({ t: 'guild', op: 'accept', from: leader.id });
  }
  return ctx.room.guilds.guildOf(leader.key)!.id;
}

/** Iron ore gathered into the player's bag; returns the lot it went into. */
function ore(p: P, qty = 20, quality = 0.7): string {
  const had = new Map(p.inv().lots.map((l) => [l.lotId, l.quantity]));
  p.char.session.gather('test', 'iron_ore', qty, quality, {});
  return p.inv().lots.find((l) => l.quantity !== had.get(l.lotId))!.lotId;
}

const iron = (p: P) => p.inv().lots.filter((l) => l.materialId === 'iron_ore').reduce((s, l) => s + l.quantity, 0);

describe('the guild chest', () => {
  it('members put things in, matching materials stack, the leader takes them out, and the log says who did what', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Ada');
    const b = await player(ctx, 'Bea');
    const gid = guild(ctx, a, b);
    const lot = ore(b);
    expect(await b.chest({ op: 'put', pick: { kind: 'material', lotId: lot, quantity: 10 } })).toMatchObject({ ok: true, message: 'You put Iron Ore ×10 in the guild chest.' });
    const r = await b.chest({ op: 'put', pick: { kind: 'material', lotId: lot, quantity: 5 } });
    expect(r.chest!.entries).toMatchObject([{ name: 'Iron Ore ×15', by: 'Bea' }]);
    expect(iron(b)).toBe(5);
    const coins = b.inv().coins;
    expect(await b.chest({ op: 'putCoins', amount: 30 })).toMatchObject({ ok: true, chest: { coins: 30 } });
    expect(b.inv().coins).toBe(coins - 30);
    // Saved with the character, in one write.
    expect(ctx.store.rows.get(`guildchest:${gid}`)).toMatchObject({ coins: 30, entries: [{ goods: { kind: 'material', quantity: 15 } }] });

    // The leader takes some of the ore, then the rest, then the coins.
    const e = r.chest!.entries[0].id;
    expect(await a.chest({ op: 'take', entry: e, quantity: 4 })).toMatchObject({ ok: true, message: 'You took Iron Ore ×4 out of the guild chest.', chest: { entries: [{ name: 'Iron Ore ×11' }] } });
    expect(await a.chest({ op: 'take', entry: e })).toMatchObject({ ok: true, chest: { entries: [] } });
    expect(iron(a)).toBe(15);
    expect(a.inv().lots.find((l) => l.materialId === 'iron_ore')!.origin).toBe('guild-chest');
    const last = await a.chest({ op: 'takeCoins', amount: 30 });
    expect(last.chest!.log.map((l) => l.text)).toEqual(['Ada took out 30 coins.', 'Ada took out Iron Ore ×11.', 'Ada took out Iron Ore ×4.', 'Bea put in 30 coins.', 'Bea put in Iron Ore ×5.', 'Bea put in Iron Ore ×10.']);
    expect(await a.chest({ op: 'take', entry: e })).toMatchObject({ ok: false, message: 'That has already been taken.' });
  });

  it('members take a few things and coins a day; the leader and officers have no limit', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Ada');
    const b = await player(ctx, 'Bea');
    guild(ctx, a, b);
    a.inv().coins = 2000;
    // Six stacks of different quality: six places.
    for (let i = 0; i < 6; i++) await a.chest({ op: 'put', pick: { kind: 'material', lotId: ore(a, 1, 0.5 + i / 100), quantity: 1 } });
    await a.chest({ op: 'putCoins', amount: 300 });
    const view = await b.chest({ op: 'view' });
    expect(view.chest).toMatchObject({ left: { things: GUILD_CHEST_LIMITS.memberThings, coins: GUILD_CHEST_LIMITS.memberCoins } });
    expect((await a.chest({ op: 'view' })).chest!.left).toBeNull();
    const ids = view.chest!.entries.map((x) => x.id);
    for (const id of ids.slice(0, 5)) expect(await b.chest({ op: 'take', entry: id })).toMatchObject({ ok: true });
    expect(await b.chest({ op: 'take', entry: ids[5] })).toMatchObject({ ok: false, message: 'Members can take 5 things a day. Ask an officer.', chest: { left: { things: 0 } } });
    const took = await b.chest({ op: 'takeCoins', amount: 60 });
    expect(took.message).toBe('You took 60 coins out of the guild chest.');
    expect(await b.chest({ op: 'takeCoins', amount: 50 })).toMatchObject({ ok: false, message: 'Members can take 100 coins a day (40 coins left today).' });
    // A new day (UTC).
    ctx.clock.advance(DAY);
    expect(await b.chest({ op: 'take', entry: ids[5] })).toMatchObject({ ok: true, chest: { left: { things: 4 } } });
    // An officer has no limit.
    await a.chest({ op: 'putCoins', amount: 500 });
    a.send({ t: 'guild', op: 'promote', key: b.key });
    expect(await b.chest({ op: 'takeCoins', amount: 400 })).toMatchObject({ ok: true, chest: { left: null } });
  });

  it('is used at Bram’s stall, by signed-in guild members, and keeps what is worn', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Ada');
    const loner = await player(ctx, 'Lone');
    const guest = await player(ctx, 'Gus', false);
    guild(ctx, a);
    expect(await loner.chest({ op: 'view' })).toMatchObject({ ok: false, message: 'You are not in a guild.', chest: null });
    expect(await guest.chest({ op: 'view' })).toMatchObject({ ok: false, message: 'Sign in to use a guild chest: guilds are kept with your character.' });
    expect(await a.chest({ op: 'put', pick: { kind: 'item', id: a.inv().equipped.tool! } })).toMatchObject({ ok: false, message: 'Unequip it before putting it in the chest.' });
    expect(await a.chest({ op: 'putCoins', amount: a.inv().coins + 1 })).toMatchObject({ ok: false });
    a.send({ t: 'state', s: avatar(BRAM.x + 12, BRAM.z) });
    expect(await a.chest({ op: 'view' })).toMatchObject({ ok: false, message: 'The guild chests are at Bram’s stall.' });
    // Nonsense is refused before it reaches the chest.
    const before = ctx.room.stats.malformed;
    a.send({ t: 'guildChest', id: 1, q: { op: 'takeCoins', amount: -5 } });
    a.send({ t: 'guildChest', id: 2, q: { op: 'take', entry: 'e1', quantity: 0 } });
    expect(ctx.room.stats.malformed).toBe(before + 2);
  });

  it('has room for 50 places', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Ada');
    guild(ctx, a);
    for (let i = 0; i < GUILD_CHEST_LIMITS.places; i++) expect((await a.chest({ op: 'put', pick: { kind: 'material', lotId: ore(a, 1, 0.3 + i / 100), quantity: 1 } })).ok).toBe(true);
    expect(await a.chest({ op: 'put', pick: { kind: 'material', lotId: ore(a, 1, 0.99), quantity: 1 } })).toMatchObject({ ok: false, message: 'The chest is full (50 places).' });
    // A matching stack still fits.
    expect(await a.chest({ op: 'put', pick: { kind: 'material', lotId: ore(a, 1, 0.3), quantity: 1 } })).toMatchObject({ ok: true });
  });

  it('a guild can’t end while its chest holds anything; once empty, it can, and the chest goes', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Ada');
    const gid = guild(ctx, a);
    await a.chest({ op: 'putCoins', amount: 5 });
    a.send({ t: 'guild', op: 'leave' });
    expect(a.system().at(-1)).toBe('You’re the last member, so leaving ends the guild: take everything out of the guild chest at Bram’s stall first.');
    a.send({ t: 'guild', op: 'disband' });
    expect(a.system().at(-1)).toBe('Take everything out of the guild chest at Bram’s stall before disbanding the guild.');
    expect(ctx.room.guilds.guildOf(a.key)).not.toBeNull();
    await a.chest({ op: 'takeCoins', amount: 5 });
    ctx.room.chests.persist = async (rows) => void rows.forEach(([k, v]) => ctx.store.rows.set(k, v));
    a.send({ t: 'guild', op: 'disband' });
    await ctx.room.chests.flush();
    expect(ctx.room.guilds.guildOf(a.key)).toBeNull();
    expect(ctx.room.chests.peek(gid)).toBeUndefined();
    expect(ctx.store.rows.get(`guildchest:${gid}`)).toBeNull();
  });

  it('a change that can’t be saved is undone, and the chest takes one change at a time', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Ada');
    const b = await player(ctx, 'Bea');
    guild(ctx, a, b);
    const coins = a.inv().coins;
    ctx.store.failNext = true;
    expect(await a.chest({ op: 'putCoins', amount: 10 })).toMatchObject({ ok: false, message: 'That couldn’t be saved, so it was undone.', chest: { coins: 0 } });
    expect(a.inv().coins).toBe(coins);
    // Two at once: the second waits for the first.
    const first = a.ask({ op: 'putCoins', amount: 10 });
    const second = b.ask({ op: 'putCoins', amount: 10 });
    expect(b.answer(second)).toMatchObject({ ok: false, message: 'Someone else is at the chest: try again in a moment.' });
    await ctx.room.chests.flush();
    await tick();
    expect(a.answer(first)).toMatchObject({ ok: true, chest: { coins: 10 } });
    expect(await b.chest({ op: 'putCoins', amount: 10 })).toMatchObject({ ok: true, chest: { coins: 20 } });
  });

  it('survives a restart, and can only be looked at until it has loaded', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Ada');
    const gid = guild(ctx, a);
    await a.chest({ op: 'put', pick: { kind: 'material', lotId: ore(a), quantity: 7 } });
    await a.chest({ op: 'putCoins', amount: 12 });
    const again = new GuildChests({ now: ctx.clock.now, host: null, pushChar: () => {} });
    await again.restore(async (k) => ctx.store.rows.get(k) ?? null, [gid, 'g-missing']);
    expect(again.view({ id: gid, name: 'Bellows' }, a.key, 'leader')).toMatchObject({ coins: 12, entries: [{ name: 'Iron Ore ×7' }], log: [{ text: 'Ada put in 12 coins.' }, { text: 'Ada put in Iron Ore ×7.' }] });
    expect(again.holds(gid)).toBe(true);
    // Not loaded: no changes, and no guild ending (its chest might hold something).
    ctx.room.chests.available = false;
    expect(await a.chest({ op: 'view' })).toMatchObject({ ok: true });
    expect(await a.chest({ op: 'takeCoins', amount: 1 })).toMatchObject({ ok: false, message: 'The guild chests couldn’t be loaded. Nothing in them is lost; try again later.' });
    expect(ctx.room.chests.holds('g-any')).toBe(true);
  });
});
