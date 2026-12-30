/**
 * Crafting orders and the maker's mark on the server (docs/crafting-orders.md): posting holds the payment, only a
 * piece's own maker can fill an order with it, the piece waits in the asker's collection box, taking down and expiry
 * give the payment back, a failed save is undone, and a restart keeps the orders.
 */
import { describe, expect, it } from 'vitest';
import { FORGE_ANVIL, NPCS } from '@alloy/world';
import { ORDER_LIMITS, PLAYER_ID, Session, makerMark, maxDurabilityOf, newSessionData, orderFee, type OrderSpec } from '@alloy/session';
import type { AvatarState, MarketQuery, MarketReply, WorldServerMsg } from '@alloy/protocol';
import { CharacterHost, MemoryCharacterStore, makerOf } from '../src/characters';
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
    key,
    name,
    char,
    inbox,
    send,
    inv: () => char.session.data.inventory,
    at: (x: number, z: number) => send({ t: 'state', s: avatar(x, z) }),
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

let tx = 0;
/** Forge an iron longsword at the anvil (a quick forge), and come back to Bram's stall with it in the bag. Returns the piece. */
function smith(p: P) {
  p.char.session.gather('test', 'iron_ore', 3, 0.6, {});
  p.char.session.gather('test', 'ironwood', 1, 0.6, {});
  p.at(NPCS.orla.pos.x, NPCS.orla.pos.z);
  p.act({ k: 'talk', npc: 'orla' });
  p.at(FORGE_ANVIL.x, FORGE_ANVIL.z);
  const r = p.act({ k: 'forge', req: { txId: `tx-order-${++tx}`, blueprintId: 'iron_longsword', mode: 'quick', bufferQuantity: 2 } });
  expect(r.ok).toBe(true);
  // A first weapon goes into the hand: off it comes, to be sold.
  if (p.inv().equipped.weapon === r.item!.itemId) expect(p.act({ k: 'unequip', slot: 'weapon' }).ok).toBe(true);
  p.at(BRAM.x, BRAM.z);
  return r.item!;
}

const SWORD: OrderSpec = { branch: 'long_sword', rarity: 'common', rating: 0 };
const browseOrders = (p: P, extra: Partial<Extract<MarketQuery, { op: 'orders' }>> = {}) => p.market({ op: 'orders', branch: 'all', sort: 'pay', page: 0, ...extra });

describe("the maker's mark", () => {
  it('signs a piece made in the world with its maker’s name, and an id that isn’t their store key', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const item = smith(a);
    expect(item.forge.makerName).toBe('Neal');
    expect(item.forge.makerId).toBe(makerOf('acct-Neal'));
    expect(item.forge.makerId).not.toContain('acct');
    expect(makerOf('acct-Neal')).not.toBe(makerOf('acct-Freeman'));
    expect(makerMark(item)).toBe('Neal');
  });

  it('a piece made in a browser is signed as "You", which marks no one', () => {
    expect(makerMark({ forge: { makerId: PLAYER_ID, makerName: 'You' } } as Parameters<typeof makerMark>[0])).toBeNull();
    // Starter gear is signed by Orla, who gave it: a maker like any other.
    const s = new Session(newSessionData(0));
    expect(s.data.inventory.itemOrder.map((id) => makerMark(s.data.inventory.items[id]))).toContain('Master Smith Orla');
  });

  it('the trading post can be searched by maker', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    const item = smith(a);
    expect((await a.market({ op: 'list', pick: { kind: 'item', id: item.itemId }, price: 50 })).ok).toBe(true);
    const found = await b.market({ op: 'browse', text: 'neal', category: 'all', sort: 'price', page: 0 });
    expect(found.page!.listings.map((l) => l.id)).toHaveLength(1);
    expect((await b.market({ op: 'browse', text: 'freeman', category: 'all', sort: 'price', page: 0 })).page!.total).toBe(0);
  });
});

describe('crafting orders on the server', () => {
  it('posting holds the payment and a fee; crafters find it; filling pays the crafter and boxes the piece for the asker', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    a.char.session.data.inventory.coins = 1000;
    const posted = await a.market({ op: 'order', spec: SWORD, price: 200 });
    expect(posted).toMatchObject({ ok: true, message: 'Posted an order for Long sword.' });
    expect(a.inv().coins).toBe(1000 - 200 - orderFee(200));
    expect(posted.myOrders).toHaveLength(1);
    expect(posted.maker).toBe(makerOf('acct-Neal'));

    const seen = await browseOrders(b);
    expect(seen.orders!.orders).toMatchObject([{ buyer: 'Neal', mine: false, price: 200, name: 'Long sword', spec: SWORD }]);
    const order = seen.orders!.orders[0].id;

    const item = smith(b);
    const coins = b.inv().coins;
    const filled = await b.market({ op: 'fill', order, item: item.itemId, price: 200 });
    expect(filled).toMatchObject({ ok: true });
    expect(b.inv().coins).toBe(coins + 200);
    expect(b.inv().items[item.itemId]).toBeUndefined();
    expect(ctx.room.market.openOrders).toBe(0);
    expect(a.system().some((t) => t.startsWith('Freeman made your Iron Longsword'))).toBe(true);

    const got = await a.market({ op: 'collect' });
    expect(got.ok).toBe(true);
    const arrived = Object.values(a.inv().items).find((it) => it.blueprintId === 'iron_longsword' && it.forge.makerName === 'Freeman');
    expect(arrived).toBeTruthy();
    expect(makerMark(arrived!)).toBe('Freeman');
  });

  it('only the maker can fill an order with a piece, and it must be what was asked for, as new', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    const c = await player(ctx, 'Third');
    a.char.session.data.inventory.coins = 5000;
    // A sword Freeman made, bought by Third: Third didn't make it.
    const sword = smith(b);
    const listed = await b.market({ op: 'list', pick: { kind: 'item', id: sword.itemId }, price: 5 });
    c.char.session.data.inventory.coins += 100;
    expect((await c.market({ op: 'buy', listing: listed.mine[0].id, price: 5 })).ok).toBe(true);
    const bought = Object.values(c.inv().items).find((it) => it.forge.makerName === 'Freeman')!;
    const order = (await a.market({ op: 'order', spec: SWORD, price: 100 })).myOrders![0].id;
    expect(await c.market({ op: 'fill', order, item: bought.itemId, price: 100 })).toMatchObject({ ok: false, message: 'Only a piece you made can fill an order.' });

    const mine = smith(b);
    // Another kind, a rarer one, a higher rating.
    const helm = (await a.market({ op: 'order', spec: { branch: 'helm', rarity: 'common', rating: 0 }, price: 100 })).myOrders![0].id;
    expect(await b.market({ op: 'fill', order: helm, item: mine.itemId, price: 100 })).toMatchObject({ ok: false, message: 'The order is for helm.' });
    const rare = (await a.market({ op: 'order', spec: { branch: 'long_sword', rarity: 'rare', rating: 0 }, price: 100 })).myOrders![0].id;
    expect(await b.market({ op: 'fill', order: rare, item: mine.itemId, price: 100 })).toMatchObject({ ok: false, message: 'The order asks for Rare or better.' });
    const strong = (await a.market({ op: 'order', spec: { ...SWORD, rating: Math.ceil(mine.result.rating) + 1 }, price: 100 })).myOrders![0].id;
    expect((await b.market({ op: 'fill', order: strong, item: mine.itemId, price: 100 })).message).toMatch(/^The order asks for a rating of/);
    // The payment as seen, and not your own order.
    expect(await b.market({ op: 'fill', order, item: mine.itemId, price: 99 })).toMatchObject({ ok: false, message: 'The payment changed: check it again.' });
    expect(await a.market({ op: 'fill', order, item: mine.itemId, price: 100 })).toMatchObject({ ok: false, message: 'That’s your own order: take it down instead.' });
    // Used: not as new.
    const max = maxDurabilityOf(mine);
    (b.inv().wear ??= {})[mine.itemId] = { broken: false, cur: max - 1, max };
    expect(await b.market({ op: 'fill', order, item: mine.itemId, price: 100 })).toMatchObject({ ok: false, message: 'An order is for a new piece: this one has been used.' });
    delete b.inv().wear![mine.itemId];
    // Worn: take it off first.
    expect(b.act({ k: 'equip', item: mine.itemId }).ok).toBe(true);
    expect(await b.market({ op: 'fill', order, item: mine.itemId, price: 100 })).toMatchObject({ ok: false, message: 'Unequip it before handing it over.' });
    expect(ctx.room.market.openOrders).toBe(4);
  });

  it('taking an order down gives the payment back (not the fee); an expired one leaves it in the collection box', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    a.char.session.data.inventory.coins = 1000;
    const first = (await a.market({ op: 'order', spec: SWORD, price: 300 })).myOrders![0].id;
    expect(await a.market({ op: 'withdraw', order: first })).toMatchObject({ ok: true, myOrders: [] });
    expect(a.inv().coins).toBe(1000 - orderFee(300));
    const coins = a.inv().coins;
    await a.market({ op: 'order', spec: SWORD, price: 100 });
    ctx.clock.advance(ORDER_LIMITS.durationMs + 1);
    ctx.room.market.expire();
    await ctx.room.market.flush();
    expect(ctx.room.market.openOrders).toBe(0);
    expect(ctx.room.market.waiting('acct-Neal')).toMatchObject({ coins: 100 });
    expect(a.system().some((t) => t.startsWith('No one filled your order for Long sword.'))).toBe(true);
    await a.market({ op: 'collect' });
    expect(a.inv().coins).toBe(coins - orderFee(100));
  });

  it('refuses what it should', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    a.char.session.data.inventory.coins = 50;
    expect((await a.market({ op: 'order', spec: SWORD, price: 50 })).message).toBe(`You need 51 coins: the payment and a 1 coin fee.`);
    a.char.session.data.inventory.coins = 100_000;
    for (let i = 0; i < ORDER_LIMITS.perBuyer; i++) expect((await a.market({ op: 'order', spec: SWORD, price: 10 })).ok).toBe(true);
    expect((await a.market({ op: 'order', spec: SWORD, price: 10 })).message).toBe(`You can have ${ORDER_LIMITS.perBuyer} orders open at once.`);
    expect(await b.market({ op: 'withdraw', order: 'o1' })).toMatchObject({ ok: false, message: 'That isn’t one of your orders.' });
    expect(await b.market({ op: 'fill', order: 'o999', item: 'x', price: 10 })).toMatchObject({ ok: false, message: 'That order has already been filled or taken down.' });
    // Away from Bram's stall.
    b.at(BRAM.x + 30, BRAM.z);
    expect(await browseOrders(b)).toMatchObject({ ok: false });
  });

  it('guests can look at orders but not post or fill them', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    a.char.session.data.inventory.coins = 1000;
    await a.market({ op: 'order', spec: SWORD, price: 10 });
    const inbox: WorldServerMsg[] = [];
    const id = ctx.room.join('Guest', (m) => inbox.push(m), null, () => {})!;
    const send = (m: unknown) => ctx.room.handle(id, JSON.stringify(m), (x) => inbox.push(x));
    send({ t: 'state', s: avatar(BRAM.x, BRAM.z) });
    send({ t: 'market', id: 1, q: { op: 'orders', branch: 'long_sword', sort: 'new', page: 0 } });
    send({ t: 'market', id: 2, q: { op: 'order', spec: SWORD, price: 10 } });
    await flush();
    const r = inbox.filter((m) => m.t === 'marketResult') as unknown as MarketReply[];
    expect(r[0]).toMatchObject({ ok: true, myOrders: [] });
    expect(r[0].orders!.total).toBe(1);
    expect(r[0].maker).toBeUndefined();
    expect(r[1]).toMatchObject({ ok: false });
  });

  it('a fill that can’t be saved is undone: the order is back and the crafter keeps the piece', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    a.char.session.data.inventory.coins = 1000;
    const order = (await a.market({ op: 'order', spec: SWORD, price: 100 })).myOrders![0].id;
    const item = smith(b);
    const coins = b.inv().coins;
    ctx.store.failNext = true;
    expect(await b.market({ op: 'fill', order, item: item.itemId, price: 100 })).toMatchObject({ ok: false, message: 'Filling the order couldn’t be saved.' });
    expect(b.inv().coins).toBe(coins);
    expect(b.inv().items[item.itemId]).toBeTruthy();
    expect(ctx.room.market.openOrders).toBe(1);
    expect(ctx.room.market.waiting('acct-Neal')).toBeNull();
    expect((await b.market({ op: 'fill', order, item: item.itemId, price: 100 })).ok).toBe(true);
  });

  it('survives a restart, and loads a trading post saved before crafting orders', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    a.char.session.data.inventory.coins = 1000;
    await a.market({ op: 'order', spec: SWORD, price: 120 });
    await a.market({ op: 'order', spec: { branch: 'ring', rarity: 'uncommon', rating: 10 }, price: 80 });
    const again = new Market({ now: () => 0, host: null, pushChar: () => {}, byKey: () => undefined });
    expect(await again.restore(async (k) => ctx.store.rows.get(k) ?? null)).toBe(true);
    expect(again.openOrders).toBe(2);
    const old = new Market({ now: () => 0, host: null, pushChar: () => {}, byKey: () => undefined });
    expect(await old.restore(async (k) => (k === 'market:index' ? { v: 1, nextId: 5, ids: [], mail: [] } : null))).toBe(true);
    expect(old.openOrders).toBe(0);
  });

  it('sorts by best payment or newest, and filters by kind', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    a.char.session.data.inventory.coins = 10_000;
    await a.market({ op: 'order', spec: SWORD, price: 30 });
    ctx.clock.advance(1000);
    await a.market({ op: 'order', spec: { branch: 'ring', rarity: 'common', rating: 0 }, price: 90 });
    ctx.clock.advance(1000);
    await a.market({ op: 'order', spec: SWORD, price: 60 });
    expect((await browseOrders(a)).orders!.orders.map((o) => o.price)).toEqual([90, 60, 30]);
    expect((await browseOrders(a, { sort: 'new' })).orders!.orders.map((o) => o.price)).toEqual([60, 90, 30]);
    expect((await browseOrders(a, { branch: 'long_sword' })).orders!.orders.map((o) => o.price)).toEqual([60, 30]);
  });

  it('refuses malformed requests', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const before = ctx.room.stats.malformed;
    a.send({ t: 'market', id: 1, q: { op: 'order', spec: { branch: 'potion', rarity: 'common', rating: 0 }, price: 10 } });
    a.send({ t: 'market', id: 2, q: { op: 'order', spec: { branch: 'helm', rarity: 'shiny', rating: 0 }, price: 10 } });
    a.send({ t: 'market', id: 3, q: { op: 'order', spec: { branch: 'helm', rarity: 'rare', rating: -1 }, price: 10 } });
    a.send({ t: 'market', id: 4, q: { op: 'order', spec: SWORD, price: 0 } });
    a.send({ t: 'market', id: 5, q: { op: 'fill', order: 'o1', item: 'x', price: 2.5 } });
    a.send({ t: 'market', id: 6, q: { op: 'orders', branch: 'food', sort: 'pay', page: 0 } });
    a.send({ t: 'market', id: 7, q: { op: 'withdraw' } });
    expect(ctx.room.stats.malformed).toBe(before + 7);
  });
});
