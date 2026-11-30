/**
 * The trading post on the server (docs/trading-post.md): listing with a fee, buying while the seller is away,
 * the collection box, taking down, expiry, a failed save undone, and a restart.
 */
import { describe, expect, it } from 'vitest';
import { NPCS } from '@alloy/world';
import { MARKET_LIMITS, listingFee } from '@alloy/session';
import { generateBlueprint, sealBlueprint } from '@alloy/item-gen';
import type { AvatarState, MarketQuery, MarketReply, WorldServerMsg } from '@alloy/protocol';
import { CharacterHost, MemoryCharacterStore } from '../src/characters';
import { Market } from '../src/market';
import { WorldRoom } from '../src/worldRoom';

const BRAM = NPCS.bram.pos;
const avatar = (x: number, z: number): AvatarState => ({ x, y: 0, z, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 200, mhp: 200, wpn: null });

function setup() {
  let t = 1_000_000;
  const clock = { now: () => t, advance: (ms: number) => (t += ms) };
  const store = new MemoryCharacterStore();
  const host = new CharacterHost(store, clock.now);
  const room = new WorldRoom(clock.now, host, () => 0.99, true);
  return { clock, store, host, room };
}
type Ctx = ReturnType<typeof setup>;

const flush = () => new Promise((r) => setTimeout(r, 0));

async function player(ctx: Ctx, name: string) {
  const inbox: WorldServerMsg[] = [];
  const key = `acct-${name}`;
  const char = await ctx.host.open(key);
  const id = ctx.room.join(name, (m) => inbox.push(m), key, () => {}, char)!;
  const send = (m: unknown) => ctx.room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
  send({ t: 'state', s: avatar(BRAM.x, BRAM.z) });
  let n = 0;
  const p = {
    id,
    key,
    name,
    char,
    inbox,
    send,
    inv: () => char.session.data.inventory,
    at: (x: number, z: number) => send({ t: 'state', s: avatar(x, z) }),
    /** A trading post request; resolves with the answer once any save has finished. */
    market: async (q: MarketQuery): Promise<MarketReply> => {
      const rid = ++n;
      send({ t: 'market', id: rid, q });
      await ctx.room.market.flush();
      await flush();
      return inbox.find((m) => m.t === 'marketResult' && m.id === rid) as unknown as MarketReply;
    },
    act: (a: unknown) => {
      const rid = ++n;
      send({ t: 'act', id: rid, a });
      return inbox.find((m) => m.t === 'actResult' && m.id === rid) as Extract<WorldServerMsg, { t: 'actResult' }>;
    },
    system: () => inbox.filter((m) => m.t === 'chat' && m.ch === 'system').map((m) => (m as { text: string }).text),
  };
  return p;
}
type P = Awaited<ReturnType<typeof player>>;

const browse = (p: P, extra: Partial<Extract<MarketQuery, { op: 'browse' }>> = {}) => p.market({ op: 'browse', text: '', category: 'all', sort: 'price', page: 0, ...extra });

/** Ore to sell: a lot of 20 iron ore. Returns its lot id. */
function ore(p: P): string {
  p.char.session.gather('test', 'iron_ore', 20, 0.7, {});
  return p.inv().lots.find((l) => l.materialId === 'iron_ore')!.lotId;
}

describe('the trading post on the server', () => {
  it('lists materials for a fee, and another player finds them', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    const lot = ore(a);
    const coins = a.inv().coins;
    const r = await a.market({ op: 'list', pick: { kind: 'material', lotId: lot, quantity: 15 }, price: 60 });
    expect(r).toMatchObject({ ok: true, message: 'Listed Iron Ore ×15.' });
    expect(a.inv().coins).toBe(coins - listingFee(60));
    expect(a.inv().lots.find((l) => l.lotId === lot)?.quantity).toBe(5);
    expect(r.mine).toHaveLength(1);
    const found = await browse(b);
    expect(found.page!.listings).toMatchObject([{ seller: 'Neal', price: 60, name: 'Iron Ore ×15', category: 'material', mine: false }]);
    // Saved: the listing row and the index, with the character.
    expect(ctx.store.rows.get(`market:l:${r.mine[0].id}`)).toMatchObject({ price: 60, sellerName: 'Neal' });
    expect(ctx.store.rows.get('market:index')).toMatchObject({ ids: [r.mine[0].id] });
  });

  it('a sale pays the seller’s collection box, even while they are away; they collect it at Bram’s stall', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    const bp = sealBlueprint(generateBlueprint('market-test', { area: 'trail', source: 'enemy', sourceId: 'scavenger', level: 2 }));
    const scroll = a.char.session.receiveScroll(bp, 'test')!;
    const listed = await a.market({ op: 'list', pick: { kind: 'scroll', id: scroll }, price: 30 });
    const id = listed.mine[0].id;
    ctx.room.leave(a.id); // the seller goes offline
    await flush();
    const bCoins = b.inv().coins;
    expect(await b.market({ op: 'buy', listing: id, price: 30 })).toMatchObject({ ok: true });
    expect(b.inv().coins).toBe(bCoins - 30);
    expect(Object.values(b.inv().scrolls ?? {}).map((x) => x.id)).toEqual([bp.id]);
    expect(ctx.store.rows.get(`market:l:${id}`)).toBeNull();
    expect(ctx.store.rows.get('market:mail:acct-Neal')).toMatchObject({ coins: 30 });
    expect(await b.market({ op: 'buy', listing: id, price: 30 })).toMatchObject({ ok: false, message: 'That has already been sold or taken down.' });

    // Back in the world: told, then collects.
    const back = await player(ctx, 'Neal');
    expect(back.system().at(-1)).toBe('The trading post has 30 coins for you to collect at Bram’s stall.');
    const before = back.inv().coins;
    expect(await back.market({ op: 'collect' })).toMatchObject({ ok: true, message: 'Collected 30 coins.', mail: { coins: 0, goods: 0 } });
    expect(back.inv().coins).toBe(before + 30);
    expect(ctx.store.rows.get('market:mail:acct-Neal')).toBeNull();
  });

  it('tells an online seller about the sale', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    const listed = await a.market({ op: 'list', pick: { kind: 'material', lotId: ore(a), quantity: 3 }, price: 9 });
    await b.market({ op: 'buy', listing: listed.mine[0].id, price: 9 });
    expect(a.system().at(-1)).toBe('Your Iron Ore ×3 sold for 9 coins. Collect them at Bram’s stall.');
  });

  it('taking a listing down puts the goods back; an expired one waits in the collection box', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const lot = ore(a);
    const one = await a.market({ op: 'list', pick: { kind: 'material', lotId: lot, quantity: 10 }, price: 20 });
    expect(await a.market({ op: 'cancel', listing: one.mine[0].id })).toMatchObject({ ok: true, mine: [] });
    expect(a.inv().lots.filter((l) => l.materialId === 'iron_ore').reduce((n, l) => n + l.quantity, 0)).toBe(20);

    await a.market({ op: 'list', pick: { kind: 'material', lotId: a.inv().lots.find((l) => l.materialId === 'iron_ore')!.lotId, quantity: 4 }, price: 8 });
    ctx.clock.advance(MARKET_LIMITS.durationMs + 1);
    ctx.room.market.expire();
    await ctx.room.market.flush();
    expect(ctx.room.market.size).toBe(0);
    expect(a.system().at(-1)).toBe('Your Iron Ore ×4 didn’t sell. It’s waiting at Bram’s stall.');
    const c = await a.market({ op: 'collect' });
    expect(c).toMatchObject({ ok: true, message: 'Collected Iron Ore ×4.' });
  });

  it('refuses what it should', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    const listed = await a.market({ op: 'list', pick: { kind: 'material', lotId: ore(a), quantity: 2 }, price: 500 });
    const id = listed.mine[0].id;
    expect(await a.market({ op: 'buy', listing: id, price: 500 })).toMatchObject({ ok: false, message: 'That’s your own listing: take it down instead.' });
    expect(await b.market({ op: 'buy', listing: id, price: 400 })).toMatchObject({ ok: false, message: 'The price changed: check it again.' });
    expect(await b.market({ op: 'buy', listing: id, price: 500 })).toMatchObject({ ok: false, message: 'You need 500 coins.' });
    expect(await b.market({ op: 'cancel', listing: id })).toMatchObject({ ok: false, message: 'That isn’t one of your listings.' });
    expect(await a.market({ op: 'list', pick: { kind: 'item', id: a.inv().equipped.tool! }, price: 5 })).toMatchObject({ ok: false, message: 'Unequip it before selling it.' });
    expect(await a.market({ op: 'list', pick: { kind: 'scroll', id: 'scr-nope' }, price: 5 })).toMatchObject({ ok: false, message: 'You don’t have that blueprint.' });
    expect(await b.market({ op: 'collect' })).toMatchObject({ ok: false, message: 'Nothing to collect.' });
    // Away from Bram's stall.
    b.at(BRAM.x + 30, BRAM.z);
    expect(await b.market({ op: 'browse', text: '', category: 'all', sort: 'price', page: 0 })).toMatchObject({ ok: false, message: 'The trading post is at Bram’s stall.' });
    // The per-seller limit.
    a.char.session.data.inventory.coins = 10_000;
    for (let i = a.inv().lots.length; i < 30; i++) a.char.session.gather(`t${i}`, 'iron_ore', 1, 0.1 + i / 100, {});
    let last: MarketReply | null = null;
    for (let i = 0; i < MARKET_LIMITS.perSeller; i++) last = await a.market({ op: 'list', pick: { kind: 'material', lotId: a.inv().lots.find((l) => l.materialId === 'iron_ore')!.lotId, quantity: 1 }, price: 1 });
    expect(last).toMatchObject({ ok: false, message: `You can have ${MARKET_LIMITS.perSeller} things for sale at once.` });
  });

  it('guests can look but not buy or sell', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    await a.market({ op: 'list', pick: { kind: 'material', lotId: ore(a), quantity: 2 }, price: 5 });
    const inbox: WorldServerMsg[] = [];
    const gid = ctx.room.handle(null, JSON.stringify({ t: 'hello', name: 'Visitor', protocol: 3 }), (m) => inbox.push(m))!;
    ctx.room.handle(gid, JSON.stringify({ t: 'state', s: avatar(BRAM.x, BRAM.z) }), (m) => inbox.push(m));
    ctx.room.handle(gid, JSON.stringify({ t: 'market', id: 1, q: { op: 'browse', text: 'ore', category: 'material', sort: 'new', page: 0 } }), (m) => inbox.push(m));
    ctx.room.handle(gid, JSON.stringify({ t: 'market', id: 2, q: { op: 'buy', listing: 'm1', price: 5 } }), (m) => inbox.push(m));
    const results = inbox.filter((m) => m.t === 'marketResult') as unknown as MarketReply[];
    expect(results[0].page!.listings).toHaveLength(1);
    expect(results[1]).toMatchObject({ ok: false, message: 'Sign in to buy and sell: a guest’s things are kept in their browser.' });
  });

  it('a purchase that can’t be saved is undone: the listing is back and the buyer keeps their coins', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    const listed = await a.market({ op: 'list', pick: { kind: 'material', lotId: ore(a), quantity: 2 }, price: 10 });
    const coins = b.inv().coins;
    ctx.store.failNext = true;
    expect(await b.market({ op: 'buy', listing: listed.mine[0].id, price: 10 })).toMatchObject({ ok: false, message: 'The purchase couldn’t be saved.' });
    expect(b.inv().coins).toBe(coins);
    expect(b.inv().lots.some((l) => l.origin === 'trading-post')).toBe(false);
    expect(ctx.room.market.size).toBe(1);
    expect(ctx.room.market.waiting('acct-Neal')).toBeNull();
    // And it can be bought afterwards.
    expect(await b.market({ op: 'buy', listing: listed.mine[0].id, price: 10 })).toMatchObject({ ok: true });
  });

  it('survives a restart', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    const lot = ore(a);
    const l1 = await a.market({ op: 'list', pick: { kind: 'material', lotId: lot, quantity: 5 }, price: 11 });
    await a.market({ op: 'list', pick: { kind: 'material', lotId: a.inv().lots.find((l) => l.materialId === 'iron_ore')!.lotId, quantity: 5 }, price: 12 });
    await b.market({ op: 'buy', listing: l1.mine.find((x) => x.price === 11)!.id, price: 11 });
    const again = new Market({ now: () => 0, host: null, pushChar: () => {}, byKey: () => undefined });
    expect(await again.restore(async (k) => ctx.store.rows.get(k) ?? null)).toBe(true);
    expect(again.size).toBe(1);
    expect(again.waiting('acct-Neal')).toMatchObject({ coins: 11 });
    expect(await again.restore(async () => ({ v: 9 }))).toBe(false);
  });

  it('searches by words, category and price', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    a.char.session.data.inventory.coins = 1000;
    a.char.session.gather('x', 'ironwood', 10, 0.5, {});
    await a.market({ op: 'list', pick: { kind: 'material', lotId: ore(a), quantity: 3 }, price: 30 });
    await a.market({ op: 'list', pick: { kind: 'material', lotId: a.inv().lots.find((l) => l.materialId === 'ironwood')!.lotId, quantity: 3 }, price: 12 });
    expect((await browse(b)).page!.listings.map((l) => l.price)).toEqual([12, 30]);
    expect((await browse(b, { text: 'iron ore' })).page!.listings.map((l) => l.name)).toEqual(['Iron Ore ×3']);
    expect((await browse(b, { category: 'blueprint' })).page!.total).toBe(0);
  });

  it('refuses malformed requests', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const before = ctx.room.stats.malformed;
    a.send({ t: 'market', id: 1, q: { op: 'list', pick: { kind: 'item', id: 'x' }, price: 0 } });
    a.send({ t: 'market', id: 2, q: { op: 'list', pick: { kind: 'material', lotId: 'x', quantity: 1.5 }, price: 5 } });
    a.send({ t: 'market', id: 3, q: { op: 'browse', text: 'x', category: 'food', sort: 'price', page: 0 } });
    a.send({ t: 'market', id: 4, q: { op: 'steal' } });
    a.send({ t: 'market', q: { op: 'collect' } });
    expect(ctx.room.stats.malformed).toBe(before + 5);
  });
});
