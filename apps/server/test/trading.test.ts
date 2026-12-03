/**
 * Trading on the server (docs/trading.md): requests, offers checked against the characters, accepting the
 * version seen, and a swap made on both characters at once (or not at all).
 */
import { describe, expect, it } from 'vitest';
import { FORGE_ANVIL, NPCS } from '@alloy/world';
import { Session, TRADE_LIMITS, executeTrade, newSessionData } from '@alloy/session';
import { generateBlueprint, sealBlueprint, validateItem } from '@alloy/item-gen';
import { arrivingItem } from '@alloy/crafting';
import type { AvatarState, TradeView, WorldServerMsg } from '@alloy/protocol';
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

async function player(ctx: Ctx, name: string, x: number = NPCS.orla.pos.x, z: number = NPCS.orla.pos.z) {
  const inbox: WorldServerMsg[] = [];
  const char = await ctx.host.open(`acct-${name}`);
  const id = ctx.room.join(name, (m) => inbox.push(m), `acct-${name}`, () => {}, char)!;
  const send = (m: unknown) => ctx.room.handle(id, JSON.stringify(m), (x2) => inbox.push(x2));
  send({ t: 'state', s: avatar(x, z) });
  let n = 0;
  return {
    id,
    name,
    char,
    inbox,
    send,
    inv: () => char.session.data.inventory,
    at: (x2: number, z2: number) => send({ t: 'state', s: avatar(x2, z2) }),
    trade: (op: Record<string, unknown>) => send({ t: 'trade', ...op }),
    act: (a: unknown) => {
      const rid = ++n;
      send({ t: 'act', id: rid, a });
      return inbox.find((m) => m.t === 'actResult' && m.id === rid) as Extract<WorldServerMsg, { t: 'actResult' }>;
    },
    /** The latest trade window this player was sent (undefined: never). */
    view: (): TradeView | null | undefined => {
      const all = inbox.filter((m): m is Extract<WorldServerMsg, { t: 'trade' }> => m.t === 'trade');
      return all.length ? all[all.length - 1].trade : undefined;
    },
    system: () => inbox.filter((m) => m.t === 'chat' && m.ch === 'system').map((m) => (m as { text: string }).text),
  };
}
type P = Awaited<ReturnType<typeof player>>;

/** Forge an iron pickaxe at the anvil (a second one, so it can be traded). Returns its id. */
let tx = 0;
function sword(p: P): string {
  for (const m of ['iron_ore', 'ironwood', 'ironglass', 'binding_flux'] as const) p.char.session.gather('test', m, 40, 0.6, {});
  p.char.session.data.progression.professions.blacksmithing.mastery = 60;
  p.at(NPCS.orla.pos.x, NPCS.orla.pos.z);
  p.act({ k: 'talk', npc: 'orla' });
  p.at(FORGE_ANVIL.x, FORGE_ANVIL.z);
  const r = p.act({ k: 'forge', req: { txId: `tx-trade-${tx++}`, blueprintId: 'iron_pickaxe', mode: 'quick', bufferQuantity: 4 } });
  expect(r).toMatchObject({ ok: true });
  p.at(NPCS.orla.pos.x, NPCS.orla.pos.z);
  return r.item!.itemId;
}

function open(a: P, b: P) {
  a.trade({ op: 'request', name: b.name });
  b.trade({ op: 'accept', from: a.id });
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('trading on the server', () => {
  it('opens on request and accept, swaps items and coins when both accept, and saves both', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    const swordId = sword(a);
    const coinsA = a.inv().coins;
    const coinsB = b.inv().coins;
    a.trade({ op: 'request', name: 'freeman' });
    expect(b.inbox.find((m) => m.t === 'tradeRequest')).toEqual({ t: 'tradeRequest', from: a.id, name: 'Neal' });
    b.trade({ op: 'accept', from: a.id });
    expect(a.view()).toMatchObject({ me: { id: a.id }, them: { id: b.id, name: 'Freeman' } });

    a.trade({ op: 'offer', items: [swordId], scrolls: [], coins: 10 });
    b.trade({ op: 'offer', items: [], scrolls: [], coins: 5 });
    // Each sees the other's things.
    expect(b.view()!.them.goods.items.map((i) => i.itemId)).toEqual([swordId]);
    const v = b.view()!.v;
    a.trade({ op: 'confirm', v });
    expect(b.view()!.them.accepted).toBe(true);
    b.trade({ op: 'confirm', v });
    await flush();

    expect(a.inv().items[swordId]).toBeUndefined();
    expect(b.inv().items[swordId]?.itemId).toBe(swordId);
    expect(a.inv().coins).toBe(coinsA - 10 + 5);
    expect(b.inv().coins).toBe(coinsB + 10 - 5);
    expect(a.view()).toBeNull();
    expect(b.system().at(-1)).toBe('Trade complete.');
    expect(ctx.room.stats.trades).toBe(1);
    // Saved: the stored character has the sword.
    const stored = await ctx.host.open('acct-Freeman');
    expect(stored.session.data.inventory.items[swordId]).toBeTruthy();
  });

  it('a change un-accepts both sides, and accepting an old version is refused', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    open(a, b);
    a.trade({ op: 'offer', items: [], scrolls: [], coins: 20 });
    const v1 = a.view()!.v;
    b.trade({ op: 'confirm', v: v1 });
    expect(a.view()!.them.accepted).toBe(true);
    a.trade({ op: 'offer', items: [], scrolls: [], coins: 1 }); // the switch
    expect(a.view()!.them.accepted).toBe(false);
    b.trade({ op: 'confirm', v: v1 });
    expect(b.system().at(-1)).toBe('The trade changed: check it again before accepting.');
    expect(b.view()!.me.accepted).toBe(false);
  });

  it('refuses offers the character can’t make', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    open(a, b);
    a.trade({ op: 'offer', items: [], scrolls: [], coins: a.inv().coins + 1 });
    expect(a.system().at(-1)).toBe('You don’t have that many coins.');
    a.trade({ op: 'offer', items: [a.inv().equipped.tool], scrolls: [], coins: 0 });
    expect(a.system().at(-1)).toBe('Unequip it before trading it.');
    a.trade({ op: 'offer', items: ['itm-nope'], scrolls: [], coins: 0 });
    expect(a.system().at(-1)).toBe('You don’t have that item.');
    a.trade({ op: 'offer', items: [], scrolls: ['scr-nope'], coins: 0 });
    expect(a.system().at(-1)).toBe('You don’t have that blueprint.');
    expect(a.view()!.me.offer).toEqual({ items: [], scrolls: [], coins: 0 });
  });

  it('if an offered item is gone by the end, nothing moves and both must accept again', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    const swordId = sword(a);
    open(a, b);
    a.trade({ op: 'offer', items: [swordId], scrolls: [], coins: 0 });
    b.trade({ op: 'offer', items: [], scrolls: [], coins: 7 });
    const v = a.view()!.v;
    a.trade({ op: 'confirm', v });
    expect(a.act({ k: 'discard', item: swordId })).toMatchObject({ ok: true });
    const coinsB = b.inv().coins;
    b.trade({ op: 'confirm', v });
    await flush();
    expect(b.inv().coins).toBe(coinsB);
    expect(b.system().at(-1)).toBe('Neal: You don’t have that item.');
    expect(a.view()).toMatchObject({ me: { accepted: false }, them: { accepted: false } });
  });

  it('refuses guests, players far away, yourself, and a second trade', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    const far = await player(ctx, 'Faraway', NPCS.orla.pos.x + TRADE_LIMITS.range + 5, NPCS.orla.pos.z);
    const inbox: WorldServerMsg[] = [];
    const gid = ctx.room.handle(null, JSON.stringify({ t: 'hello', name: 'Visitor', protocol: 3 }), (m) => inbox.push(m))!;
    ctx.room.handle(gid, JSON.stringify({ t: 'state', s: avatar(NPCS.orla.pos.x, NPCS.orla.pos.z) }), (m) => inbox.push(m));
    ctx.room.handle(gid, JSON.stringify({ t: 'trade', op: 'request', name: 'Neal' }), (m) => inbox.push(m));
    expect(inbox.filter((m) => m.t === 'chat').map((m) => (m as { text: string }).text)).toContain('Sign in to trade: a guest’s things are kept in their browser.');
    a.trade({ op: 'request', name: 'Visitor' });
    expect(a.system().at(-1)).toBe('Visitor (guest) is playing as a guest and can’t trade.');
    a.trade({ op: 'request', name: 'Faraway' });
    expect(a.system().at(-1)).toBe('Move closer to Faraway to trade.');
    a.trade({ op: 'request', name: 'Neal' });
    expect(a.system().at(-1)).toBe('You can’t trade with yourself.');
    open(a, b);
    far.at(NPCS.orla.pos.x, NPCS.orla.pos.z);
    far.trade({ op: 'request', name: 'Freeman' });
    expect(far.system().at(-1)).toBe('Freeman is already trading.');
    // An expired request.
    far.trade({ op: 'request', name: 'Neal' });
    a.trade({ op: 'cancel' });
    ctx.clock.advance(TRADE_LIMITS.requestMs + 1);
    a.trade({ op: 'accept', from: far.id });
    expect(a.system().at(-1)).toBe('That trade request has expired.');
  });

  it('cancelling, declining or leaving the world closes it for both', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    a.trade({ op: 'request', name: 'Freeman' });
    b.trade({ op: 'decline', from: a.id });
    expect(a.system().at(-1)).toBe('Freeman declined to trade.');
    open(a, b);
    b.trade({ op: 'cancel' });
    expect(a.view()).toBeNull();
    expect(a.system().at(-1)).toBe('Freeman cancelled the trade.');
    open(a, b);
    ctx.room.leave(b.id);
    expect(a.view()).toBeNull();
    expect(a.system().at(-1)).toBe('Freeman left, so the trade was cancelled.');
  });

  it('refuses malformed trade messages', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const before = ctx.room.stats.malformed;
    a.trade({ op: 'offer', items: 'sword', scrolls: [], coins: 0 });
    a.trade({ op: 'offer', items: [], scrolls: [], coins: -5 });
    a.trade({ op: 'offer', items: Array.from({ length: TRADE_LIMITS.maxItems + 1 }, (_, i) => `i${i}`), scrolls: [], coins: 0 });
    a.trade({ op: 'confirm' });
    a.trade({ op: 'steal' });
    expect(ctx.room.stats.malformed).toBe(before + 5);
  });
});

describe('items whose id the receiver already has', () => {
  it('a starter tool goes to a player holding their own: it arrives under a new id, sealed', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    // Neal forges an iron pickaxe and works with it, so the starter pickaxe is free to trade.
    const iron = sword(a);
    expect(a.act({ k: 'equip', item: iron })).toMatchObject({ ok: true });
    const starter = Object.values(a.inv().items).find((i) => i.blueprintId === 'worn_pickaxe')!.itemId;
    expect(b.inv().items[starter]).toBeTruthy(); // the same id as Freeman's own
    open(a, b);
    a.trade({ op: 'offer', items: [starter], scrolls: [], coins: 0 });
    const v = a.view()!.v;
    a.trade({ op: 'confirm', v });
    b.trade({ op: 'confirm', v });
    await flush();
    const picks = Object.values(b.inv().items).filter((i) => i.blueprintId === 'worn_pickaxe');
    expect(picks).toHaveLength(2);
    expect(new Set(picks.map((i) => i.itemId)).size).toBe(2);
    expect(picks.every((i) => validateItem(i))).toBe(true);
    expect(a.inv().items[starter]).toBeUndefined();
  });

  it('a gift of one does the same', () => {
    const a = new Session(newSessionData(1));
    const b = new Session(newSessionData(2));
    const pick = a.data.inventory.items[a.data.inventory.equipped.tool!];
    const id = b.receiveItem(pick, 'Neal');
    expect(id).toBeTruthy();
    expect(id).not.toBe(pick.itemId);
    expect(validateItem(b.data.inventory.items[id!])).toBe(true);
    expect(b.data.inventory.items[id!].seed).toBe(pick.seed);
    expect(arrivingItem(a.data.inventory, { ...pick, itemId: 'itm-unique' })).toMatchObject({ itemId: 'itm-unique' });
  });
});

describe('executeTrade', () => {
  it('moves blueprints with new scroll ids, and keeps the last tool of a kind', () => {
    const a = new Session(newSessionData(1));
    const b = new Session(newSessionData(2));
    const bp = sealBlueprint(generateBlueprint('trade-test', { area: 'trail', source: 'enemy', sourceId: 'scavenger', level: 2 }));
    const scrollId = a.receiveScroll(bp, 'test')!;
    const r = executeTrade(a.data.inventory, b.data.inventory, { items: [], scrolls: [scrollId], coins: 0 }, { items: [], scrolls: [], coins: 0 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.a.scrolls?.[scrollId]).toBeUndefined();
    expect(Object.values(r.b.scrolls ?? {}).map((x) => x.id)).toEqual([bp.id]);
    // The original inventories are untouched.
    expect(a.data.inventory.scrolls?.[scrollId]).toBeTruthy();

    const inv = a.data.inventory;
    const pick = inv.equipped.tool!;
    inv.equipped.tool = null;
    const last = executeTrade(inv, b.data.inventory, { items: [pick], scrolls: [], coins: 0 }, { items: [], scrolls: [], coins: 0 });
    expect(last).toMatchObject({ ok: false, side: 'a', message: 'Keep at least one tool of each kind for gathering.' });
  });

  it('trades materials: an amount from a lot, checked by the server, quality kept', async () => {
    const ctx = setup();
    const a = await player(ctx, 'Neal');
    const b = await player(ctx, 'Freeman');
    a.char.session.gather('test', 'iron_ore', 10, 0.8, {});
    const lot = a.inv().lots.find((l) => l.materialId === 'iron_ore' && l.quality === 0.8)!;
    const beforeB = b.inv().lots.filter((l) => l.materialId === 'iron_ore').reduce((n, l) => n + l.quantity, 0);
    open(a, b);
    // More than the lot holds, a lot that isn't theirs, and a bad amount are refused.
    a.trade({ op: 'offer', items: [], scrolls: [], coins: 0, mats: [{ lot: lot.lotId, n: 11 }] });
    expect(a.system().at(-1)).toMatch(/You have 10 Iron Ore/);
    a.trade({ op: 'offer', items: [], scrolls: [], coins: 0, mats: [{ lot: 'lot-nope', n: 1 }] });
    expect(a.system().at(-1)).toBe('You don’t have that material.');
    const malformed = ctx.room.stats.malformed;
    a.trade({ op: 'offer', items: [], scrolls: [], coins: 0, mats: [{ lot: lot.lotId, n: 0 }] });
    expect(ctx.room.stats.malformed).toBe(malformed + 1);
    a.trade({ op: 'offer', items: [], scrolls: [], coins: 0, mats: [{ lot: lot.lotId, n: 4 }] });
    expect(b.view()!.them.goods.mats).toMatchObject([{ materialId: 'iron_ore', quantity: 4, quality: 0.8 }]);
    const v = b.view()!.v;
    a.trade({ op: 'confirm', v });
    b.trade({ op: 'confirm', v });
    await flush();
    expect(a.inv().lots.find((l) => l.lotId === lot.lotId)?.quantity).toBe(6);
    const got = b.inv().lots.filter((l) => l.materialId === 'iron_ore');
    expect(got.reduce((n, l) => n + l.quantity, 0)).toBe(beforeB + 4);
    expect(got.find((l) => l.origin === 'trade')).toMatchObject({ quantity: 4, quality: 0.8 });
    expect(JSON.stringify(b.inbox)).toMatch(/you got 4 materials/);
  });

  it('an offer without materials (an older client) still works', () => {
    const a = new Session(newSessionData(1));
    const b = new Session(newSessionData(2));
    a.gather('test', 'ironwood', 3, 0.5, {});
    const lot = a.data.inventory.lots.find((l) => l.materialId === 'ironwood')!;
    const r = executeTrade(a.data.inventory, b.data.inventory, { items: [], scrolls: [], coins: 0, mats: [{ lot: lot.lotId, n: 3 }] }, { items: [], scrolls: [], coins: 0 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.a.lots.find((l) => l.lotId === lot.lotId)).toBeUndefined();
    expect(executeTrade(a.data.inventory, b.data.inventory, { items: [], scrolls: [], coins: 0, mats: [{ lot: lot.lotId, n: 2 }, { lot: lot.lotId, n: 1 }] }, { items: [], scrolls: [], coins: 0 })).toMatchObject({ ok: false, message: 'A material is in the trade twice.' });
  });
});
