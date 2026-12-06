/**
 * The trading post (docs/trading-post.md), kept by the server. Listings hold the goods (escrow); a sale pays the
 * seller's collection box; unsold goods go back to it when a listing expires. Everything is saved in the same
 * key-value storage as accounts:
 *  - `market:index`        { v: 1, nextId, ids: listing ids, mail: character keys with something to collect }
 *  - `market:l:<id>`       one listing (null once it is gone)
 *  - `market:mail:<key>`   one character's collection box (null once collected)
 *  - `market:o:<id>`       one crafting order (null once it is filled, taken down or expired; docs/crafting-orders.md)
 * The index also lists the open orders (`orders`); an index from before crafting orders has none.
 * A change that touches a character is written in the same all-or-nothing write as the character
 * (CharacterHost.saveTogether with extra rows). Market writes go one at a time, in order, so a newer state is
 * never overwritten by an older one.
 */
import { MARKET_LIMITS, ORDER_LIMITS, canReceive, giveGoods, goodsCategory, goodsName, goodsRarity, makerMark, orderName, takeForFill, takeForListing, takeForOrder, validOrderSpec, type MarketGoods, type OrderSpec, type SessionEvent } from '@alloy/session';
import { captureEvents } from '@alloy/session';
import type { AvatarState, MarketListingView, MarketQuery, MarketReply, OrderView, WorldServerMsg } from '@alloy/protocol';
import { makerOf } from './characters';
import { NPCS } from '@alloy/world';
import type { CharacterHost, LiveCharacter } from './characters';

export const MARKET_INDEX = 'market:index';
const listingKey = (id: string) => `market:l:${id}`;
const mailKey = (key: string) => `market:mail:${key}`;
const orderKey = (id: string) => `market:o:${id}`;
/** Where the trading post is: Bram's stall (the same reach as buying from him, with latency slack). */
const STALL_RANGE = 3 + 1.5;

/** Newest first; of two posted at once, the later one. */
const newestOrder = (a: Order, b: Order): number => b.postedAt - a.postedAt || Number(b.id.slice(1)) - Number(a.id.slice(1));

/** What a search matches a listing by: its name, and for a piece its maker's mark. */
function searchText(l: Listing): string {
  const mark = l.goods.kind === 'item' ? makerMark(l.goods.item) : null;
  return `${goodsName(l.goods)} ${mark ?? ''}`.toLowerCase();
}

/** Whether a player stands at Bram's stall (the trading post, and the guild chests he keeps). */
export function atStall(s: { x: number; z: number }): boolean {
  const p = NPCS.bram.pos;
  return Math.hypot(s.x - p.x, s.z - p.z) <= STALL_RANGE;
}

export interface Listing {
  id: string;
  seller: string;
  sellerName: string;
  goods: MarketGoods;
  price: number;
  listedAt: number;
  expiresAt: number;
}

/** A crafting order: the payment it holds, and what it asks for. */
export interface Order {
  id: string;
  buyer: string;
  buyerName: string;
  spec: OrderSpec;
  /** Held from the buyer, and paid to whoever fills it. */
  price: number;
  postedAt: number;
  expiresAt: number;
}

export interface Mail {
  coins: number;
  goods: MarketGoods[];
}

/** The world room's member, as far as the trading post needs it. */
export interface Customer {
  id: string;
  name: string;
  state: AvatarState | null;
  char: LiveCharacter | null;
  send(m: WorldServerMsg): void;
}

export interface MarketContext {
  now(): number;
  host: CharacterHost | null;
  pushChar(c: Customer, events: SessionEvent[]): void;
  /** The connected member playing this character, if any (to tell a seller about a sale). */
  byKey(key: string): Customer | undefined;
}

export class Market {
  private listings = new Map<string, Listing>();
  private mail = new Map<string, Mail>();
  private orders = new Map<string, Order>();
  private nextId = 1;
  /** Market writes, one at a time. */
  private writing: Promise<unknown> = Promise.resolve();
  /** Writes rows with no character involved (expiry). Set by the world server when there is storage. */
  persist: ((rows: [string, unknown][]) => Promise<void>) | null = null;
  sold = 0;
  filled = 0;

  constructor(private ctx: MarketContext) {}

  // ---------------- Loading and saving ----------------

  /** Load the saved market. `get` reads one row. Returns false (and keeps nothing) if the index is unreadable. */
  async restore(get: (key: string) => Promise<unknown>): Promise<boolean> {
    const idx = (await get(MARKET_INDEX)) as { v?: number; nextId?: number; ids?: unknown; mail?: unknown; orders?: unknown } | null;
    if (idx === null) return true;
    if (!idx || idx.v !== 1 || !Number.isInteger(idx.nextId) || !Array.isArray(idx.ids) || !Array.isArray(idx.mail)) return false;
    this.nextId = idx.nextId!;
    const ids = idx.ids.filter((x): x is string => typeof x === 'string');
    const keys = idx.mail.filter((x): x is string => typeof x === 'string');
    const orders = Array.isArray(idx.orders) ? idx.orders.filter((x): x is string => typeof x === 'string') : [];
    // Read in small parallel batches (one round trip each on Postgres).
    for (let i = 0; i < ids.length; i += 20) {
      const rows = await Promise.all(ids.slice(i, i + 20).map((id) => get(listingKey(id))));
      for (const l of rows as Array<Listing | null>) if (l && typeof l.id === 'string' && l.goods && Number.isInteger(l.price)) this.listings.set(l.id, l);
    }
    for (let i = 0; i < orders.length; i += 20) {
      const rows = await Promise.all(orders.slice(i, i + 20).map((id) => get(orderKey(id))));
      for (const o of rows as Array<Order | null>) if (o && typeof o.id === 'string' && typeof o.buyer === 'string' && validOrderSpec(o.spec) && Number.isInteger(o.price)) this.orders.set(o.id, o);
    }
    for (let i = 0; i < keys.length; i += 20) {
      const batch = keys.slice(i, i + 20);
      const rows = await Promise.all(batch.map((k) => get(mailKey(k))));
      rows.forEach((m, j) => {
        const mail = m as Mail | null;
        if (mail && Number.isFinite(mail.coins) && Array.isArray(mail.goods)) this.mail.set(batch[j], mail);
      });
    }
    return true;
  }

  private index(): [string, unknown] {
    return [MARKET_INDEX, { v: 1, nextId: this.nextId, ids: [...this.listings.keys()], mail: [...this.mail.keys()], orders: [...this.orders.keys()] }];
  }

  /** Rows to write for these listings, collection boxes and orders (as they are now), with the index. */
  private rows(listingIds: string[], mailKeys: string[], orderIds: string[] = []): [string, unknown][] {
    return [
      ...listingIds.map((id): [string, unknown] => [listingKey(id), this.listings.get(id) ?? null]),
      ...mailKeys.map((k): [string, unknown] => [mailKey(k), this.mail.get(k) ?? null]),
      ...orderIds.map((id): [string, unknown] => [orderKey(id), this.orders.get(id) ?? null]),
      this.index(),
    ];
  }

  /**
   * Save a change: with the character, in one write (or on its own when no character changed). In order with
   * other market writes. Resolves whether it was saved; on false the caller undoes it.
   */
  private save(chars: LiveCharacter[], rows: [string, unknown][]): Promise<boolean> {
    const run = (): Promise<boolean> => {
      if (chars.length && this.ctx.host) return this.ctx.host.saveTogether(chars, rows);
      if (!chars.length && this.persist) return this.persist(rows).then(() => true, (e: unknown) => (console.error(`Could not save the trading post: ${(e as Error).message}`), false));
      return Promise.resolve(true);
    };
    const p = this.writing.then(run, run);
    this.writing = p;
    return p;
  }

  /** A change was saved (or undone): the character can be written on its own again. */
  private done(ch: LiveCharacter, ok: boolean): void {
    if (this.ctx.host) this.ctx.host.endSaving([ch], !ok);
    else ch.saving = false;
  }

  /** Wait for market writes (tests, shutdown). */
  flush(): Promise<unknown> {
    return this.writing;
  }

  // ---------------- What players see ----------------

  private view(l: Listing, me: string | null): MarketListingView {
    return { id: l.id, seller: l.sellerName, mine: l.seller === me, price: l.price, name: goodsName(l.goods), rarity: goodsRarity(l.goods), category: goodsCategory(l.goods), goods: l.goods, expiresAt: l.expiresAt };
  }

  private orderView(o: Order, me: string | null): OrderView {
    return { id: o.id, buyer: o.buyerName, mine: o.buyer === me, spec: o.spec, name: orderName(o.spec), price: o.price, expiresAt: o.expiresAt };
  }

  private reply(c: Customer, id: number, ok: boolean, message?: string, page?: MarketReply['page'], orders?: MarketReply['orders']): void {
    const key = c.char?.accountId ?? null;
    const mine = key ? [...this.listings.values()].filter((l) => l.seller === key).sort((a, b) => b.listedAt - a.listedAt).map((l) => this.view(l, key)) : [];
    const myOrders = key ? [...this.orders.values()].filter((o) => o.buyer === key).sort(newestOrder).map((o) => this.orderView(o, key)) : [];
    const m = key ? this.mail.get(key) : undefined;
    c.send({ t: 'marketResult', id, ok, ...(message ? { message } : {}), ...(page ? { page } : {}), ...(orders ? { orders } : {}), mine, myOrders, ...(key ? { maker: makerOf(key) } : {}), mail: { coins: m?.coins ?? 0, goods: m?.goods.length ?? 0 }, now: this.ctx.now() });
  }

  // ---------------- Requests ----------------

  handle(c: Customer, id: number, q: MarketQuery): void {
    const refuse = (message: string): void => this.reply(c, id, false, message);
    if (!c.state) return refuse('Enter the world first.');
    if (!atStall(c.state)) return refuse('The trading post is at Bram’s stall.');
    if (q.op === 'browse') return this.browse(c, id, q);
    if (q.op === 'orders') return this.browseOrders(c, id, q);
    const ch = c.char;
    if (!ch) return refuse('Sign in to buy and sell: a guest’s things are kept in their browser.');
    if (ch.saving) return refuse('Saving: try again in a moment.');
    const key = ch.accountId;
    const s = ch.session;
    const now = this.ctx.now();
    switch (q.op) {
      case 'list': {
        const own = [...this.listings.values()].filter((l) => l.seller === key).length;
        if (own >= MARKET_LIMITS.perSeller) return refuse(`You can have ${MARKET_LIMITS.perSeller} things for sale at once.`);
        if (this.listings.size >= MARKET_LIMITS.total) return refuse('The trading post is full. Try again later.');
        const r = takeForListing(s.data.inventory, q.pick, q.price);
        if (!r.ok) return refuse(r.message);
        const before = s.data.inventory;
        ch.saving = true; // not written on its own until the listing is saved with it
        const l: Listing = { id: `m${this.nextId++}`, seller: key, sellerName: c.name, goods: r.goods, price: q.price, listedAt: now, expiresAt: now + MARKET_LIMITS.durationMs };
        this.listings.set(l.id, l);
        const events = captureEvents(s, () => s.applyTrade(r.inventory, `Listed ${goodsName(r.goods)} for ${q.price} coins (fee ${r.fee}).`)).events;
        return void this.save([ch], this.rows([l.id], [])).then((ok) => {
          if (ok) {
            this.ctx.pushChar(c, events);
            this.reply(c, id, true, `Listed ${goodsName(r.goods)}.`);
          } else {
            this.listings.delete(l.id);
            this.ctx.pushChar(c, captureEvents(s, () => s.applyTrade(before, 'The listing couldn’t be saved. Your goods are back.', 'warn')).events);
            refuse('The listing couldn’t be saved.');
          }
          this.done(ch, ok);
        });
      }
      case 'buy': {
        const l = this.listings.get(q.listing);
        if (!l) return refuse('That has already been sold or taken down.');
        if (l.seller === key) return refuse('That’s your own listing: take it down instead.');
        if (l.price !== q.price) return refuse('The price changed: check it again.');
        if (s.data.inventory.coins < l.price) return refuse(`You need ${l.price} coins.`);
        if (!canReceive(s.data.inventory, [l.goods])) return refuse('You can’t carry more blueprints.');
        const got = giveGoods(s.data.inventory, [l.goods], -l.price);
        if (!got) return refuse('You can’t carry that.');
        const before = s.data.inventory;
        ch.saving = true;
        const prevMail = this.mail.get(l.seller);
        this.listings.delete(l.id);
        this.mail.set(l.seller, { coins: (prevMail?.coins ?? 0) + l.price, goods: [...(prevMail?.goods ?? [])] });
        const events = captureEvents(s, () => s.applyTrade(got, `Bought ${goodsName(l.goods)} from ${l.sellerName} for ${l.price} coins.`)).events;
        return void this.save([ch], this.rows([l.id], [l.seller])).then((ok) => {
          if (ok) {
            this.sold++;
            this.ctx.pushChar(c, events);
            this.reply(c, id, true, `Bought ${goodsName(l.goods)}.`);
            this.ctx.byKey(l.seller)?.send({ t: 'chat', ch: 'system', text: `Your ${goodsName(l.goods)} sold for ${l.price} coins. Collect them at Bram’s stall.` });
          } else {
            this.listings.set(l.id, l);
            if (prevMail) this.mail.set(l.seller, prevMail);
            else this.mail.delete(l.seller);
            this.ctx.pushChar(c, captureEvents(s, () => s.applyTrade(before, 'The purchase couldn’t be saved, so it was undone.', 'warn')).events);
            refuse('The purchase couldn’t be saved.');
          }
          this.done(ch, ok);
        });
      }
      case 'cancel': {
        const l = this.listings.get(q.listing);
        if (!l || l.seller !== key) return refuse('That isn’t one of your listings.');
        const back = giveGoods(s.data.inventory, [l.goods]);
        const before = s.data.inventory;
        ch.saving = true;
        const prevMail = this.mail.get(key);
        this.listings.delete(l.id);
        // Goods that don't fit (too many blueprints) wait in the collection box.
        if (!back) this.mail.set(key, { coins: prevMail?.coins ?? 0, goods: [...(prevMail?.goods ?? []), l.goods] });
        const events = back ? captureEvents(s, () => s.applyTrade(back, `Took down ${goodsName(l.goods)}. It’s back in your bag.`)).events : [];
        return void this.save([ch], this.rows([l.id], back ? [] : [key])).then((ok) => {
          if (ok) {
            this.ctx.pushChar(c, events);
            this.reply(c, id, true, back ? `Took down ${goodsName(l.goods)}.` : `Took down ${goodsName(l.goods)}. Your bag is full, so it’s in your collection box.`);
          } else {
            this.listings.set(l.id, l);
            if (prevMail) this.mail.set(key, prevMail);
            else this.mail.delete(key);
            if (back) this.ctx.pushChar(c, captureEvents(s, () => s.applyTrade(before, 'Taking it down couldn’t be saved.', 'warn')).events);
            refuse('Taking it down couldn’t be saved.');
          }
          this.done(ch, ok);
        });
      }
      case 'collect': {
        const m = this.mail.get(key);
        if (!m || (!m.coins && !m.goods.length)) return refuse('Nothing to collect.');
        // Everything that fits; blueprints beyond the limit stay in the box.
        const fits: MarketGoods[] = [];
        const stays: MarketGoods[] = [];
        for (const g of m.goods) (canReceive(s.data.inventory, [...fits, g]) ? fits : stays).push(g);
        const got = giveGoods(s.data.inventory, fits, m.coins);
        if (!got) return refuse('You can’t carry that.');
        const before = s.data.inventory;
        ch.saving = true;
        if (stays.length) this.mail.set(key, { coins: 0, goods: stays });
        else this.mail.delete(key);
        const what = [m.coins ? `${m.coins} coins` : '', fits.length ? fits.map(goodsName).join(', ') : ''].filter(Boolean).join(' and ');
        const events = captureEvents(s, () => s.applyTrade(got, `Collected ${what} from the trading post.`)).events;
        return void this.save([ch], this.rows([], [key])).then((ok) => {
          if (ok) {
            this.ctx.pushChar(c, events);
            this.reply(c, id, true, stays.length ? `Collected ${what}. Some blueprints wait until you have room.` : `Collected ${what}.`);
          } else {
            this.mail.set(key, m);
            this.ctx.pushChar(c, captureEvents(s, () => s.applyTrade(before, 'Collecting couldn’t be saved.', 'warn')).events);
            refuse('Collecting couldn’t be saved.');
          }
          this.done(ch, ok);
        });
      }
      // ---------------- Crafting orders (docs/crafting-orders.md) ----------------
      case 'order': {
        const own = [...this.orders.values()].filter((o) => o.buyer === key).length;
        if (own >= ORDER_LIMITS.perBuyer) return refuse(`You can have ${ORDER_LIMITS.perBuyer} orders open at once.`);
        if (this.orders.size >= ORDER_LIMITS.total) return refuse('The order board is full. Try again later.');
        const r = takeForOrder(s.data.inventory, q.price);
        if (!r.ok) return refuse(r.message);
        const before = s.data.inventory;
        ch.saving = true;
        const o: Order = { id: `o${this.nextId++}`, buyer: key, buyerName: c.name, spec: q.spec, price: q.price, postedAt: now, expiresAt: now + ORDER_LIMITS.durationMs };
        this.orders.set(o.id, o);
        const what = orderName(q.spec);
        const events = captureEvents(s, () => s.applyTrade(r.inventory, `Posted an order for ${what}. ${q.price} coins are held for whoever makes it (fee ${r.fee}).`)).events;
        return void this.save([ch], this.rows([], [], [o.id])).then((ok) => {
          if (ok) {
            this.ctx.pushChar(c, events);
            this.reply(c, id, true, `Posted an order for ${what}.`);
          } else {
            this.orders.delete(o.id);
            this.ctx.pushChar(c, captureEvents(s, () => s.applyTrade(before, 'The order couldn’t be saved. Your coins are back.', 'warn')).events);
            refuse('The order couldn’t be saved.');
          }
          this.done(ch, ok);
        });
      }
      case 'fill': {
        const o = this.orders.get(q.order);
        if (!o) return refuse('That order has already been filled or taken down.');
        if (o.buyer === key) return refuse('That’s your own order: take it down instead.');
        if (o.price !== q.price) return refuse('The payment changed: check it again.');
        const r = takeForFill(s.data.inventory, q.item, o.spec, makerOf(key), o.price);
        if (!r.ok) return refuse(r.message);
        const before = s.data.inventory;
        ch.saving = true;
        const prevMail = this.mail.get(o.buyer);
        this.orders.delete(o.id);
        this.mail.set(o.buyer, { coins: prevMail?.coins ?? 0, goods: [...(prevMail?.goods ?? []), r.goods] });
        const name = goodsName(r.goods);
        const events = captureEvents(s, () => s.applyTrade(r.inventory, `Filled ${o.buyerName}’s order with your ${name}, for ${o.price} coins.`)).events;
        return void this.save([ch], this.rows([], [o.buyer], [o.id])).then((ok) => {
          if (ok) {
            this.filled++;
            this.ctx.pushChar(c, events);
            this.reply(c, id, true, `Filled the order: ${o.price} coins are yours.`);
            this.ctx.byKey(o.buyer)?.send({ t: 'chat', ch: 'system', text: `${c.name} made your ${name}. Collect it at Bram’s stall.` });
          } else {
            this.orders.set(o.id, o);
            if (prevMail) this.mail.set(o.buyer, prevMail);
            else this.mail.delete(o.buyer);
            this.ctx.pushChar(c, captureEvents(s, () => s.applyTrade(before, 'Filling the order couldn’t be saved, so it was undone.', 'warn')).events);
            refuse('Filling the order couldn’t be saved.');
          }
          this.done(ch, ok);
        });
      }
      case 'withdraw': {
        const o = this.orders.get(q.order);
        if (!o || o.buyer !== key) return refuse('That isn’t one of your orders.');
        const before = s.data.inventory;
        ch.saving = true;
        this.orders.delete(o.id);
        const what = orderName(o.spec);
        const events = captureEvents(s, () => s.applyTrade({ ...before, coins: before.coins + o.price }, `Took down your order for ${what}. ${o.price} coins are back.`)).events;
        return void this.save([ch], this.rows([], [], [o.id])).then((ok) => {
          if (ok) {
            this.ctx.pushChar(c, events);
            this.reply(c, id, true, `Took down your order. ${o.price} coins are back.`);
          } else {
            this.orders.set(o.id, o);
            this.ctx.pushChar(c, captureEvents(s, () => s.applyTrade(before, 'Taking the order down couldn’t be saved.', 'warn')).events);
            refuse('Taking the order down couldn’t be saved.');
          }
          this.done(ch, ok);
        });
      }
    }
  }

  private browseOrders(c: Customer, id: number, q: Extract<MarketQuery, { op: 'orders' }>): void {
    const key = c.char?.accountId ?? null;
    let list = [...this.orders.values()].filter((o) => q.branch === 'all' || o.spec.branch === q.branch);
    list.sort(q.sort === 'new' ? newestOrder : (a, b) => b.price - a.price || newestOrder(b, a));
    const total = list.length;
    const pages = Math.max(1, Math.ceil(total / ORDER_LIMITS.pageSize));
    const page = Math.min(q.page, pages - 1);
    list = list.slice(page * ORDER_LIMITS.pageSize, (page + 1) * ORDER_LIMITS.pageSize);
    this.reply(c, id, true, undefined, undefined, { orders: list.map((o) => this.orderView(o, key)), total, page, pages });
  }

  private browse(c: Customer, id: number, q: Extract<MarketQuery, { op: 'browse' }>): void {
    const key = c.char?.accountId ?? null;
    const words = q.text.toLowerCase().split(/\s+/).filter(Boolean);
    let list = [...this.listings.values()].filter((l) => (q.category === 'all' || goodsCategory(l.goods) === q.category) && words.every((w) => searchText(l).includes(w)));
    list.sort(q.sort === 'new' ? (a, b) => b.listedAt - a.listedAt : (a, b) => a.price - b.price || a.listedAt - b.listedAt);
    const total = list.length;
    const pages = Math.max(1, Math.ceil(total / MARKET_LIMITS.pageSize));
    const page = Math.min(q.page, pages - 1);
    list = list.slice(page * MARKET_LIMITS.pageSize, (page + 1) * MARKET_LIMITS.pageSize);
    this.reply(c, id, true, undefined, { listings: list.map((l) => this.view(l, key)), total, page, pages });
  }

  /** What a character has waiting (to tell them when they come into the world). */
  waiting(key: string): Mail | null {
    return this.mail.get(key) ?? null;
  }

  /** Expired listings: the goods go back to the seller's collection box. Call now and then. */
  expire(): void {
    const now = this.ctx.now();
    const gone = [...this.listings.values()].filter((l) => l.expiresAt <= now);
    const lapsed = [...this.orders.values()].filter((o) => o.expiresAt <= now);
    if (!gone.length && !lapsed.length) return;
    const keys = new Set<string>();
    for (const o of lapsed) {
      this.orders.delete(o.id);
      const m = this.mail.get(o.buyer) ?? { coins: 0, goods: [] };
      this.mail.set(o.buyer, { coins: m.coins + o.price, goods: [...m.goods] });
      keys.add(o.buyer);
      this.ctx.byKey(o.buyer)?.send({ t: 'chat', ch: 'system', text: `No one filled your order for ${orderName(o.spec)}. The ${o.price} coins are waiting at Bram’s stall.` });
    }
    for (const l of gone) {
      this.listings.delete(l.id);
      const m = this.mail.get(l.seller) ?? { coins: 0, goods: [] };
      this.mail.set(l.seller, { coins: m.coins, goods: [...m.goods, l.goods] });
      keys.add(l.seller);
      this.ctx.byKey(l.seller)?.send({ t: 'chat', ch: 'system', text: `Your ${goodsName(l.goods)} didn’t sell. It’s waiting at Bram’s stall.` });
    }
    void this.save([], this.rows(gone.map((l) => l.id), [...keys], lapsed.map((o) => o.id)));
  }

  /** Tests: the listings on the post. */
  get size(): number {
    return this.listings.size;
  }

  /** Tests: the open crafting orders. */
  get openOrders(): number {
    return this.orders.size;
  }
}

