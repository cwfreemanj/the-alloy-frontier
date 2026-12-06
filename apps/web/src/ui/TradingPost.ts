/**
 * The trading post (docs/trading-post.md), a tab in Bram's shop: find and buy what other players listed, list your own things
 * for a price, and see your listings and collection box. Crafting orders (docs/crafting-orders.md) are two more tabs: the
 * orders players have posted, which you fill with a piece you made, and your own, where you ask for one. The same layout as
 * the rest of the shop: what there is on the left, the chosen one's details on the right with what you do about it at their
 * foot. The server keeps the post; this sends requests and shows its answers.
 */
import { MARKET_CATEGORIES, MARKET_LIMITS, ORDERABLE, ORDER_LIMITS, branchLabel, listingFee, makerMark, orderFee, piecesFor, type BranchId, type MarketCategory, type MarketGoods, type OrderSpec } from '@alloy/session';
import { lotName, slotOf, type InventoryState } from '@alloy/crafting';
import { BRANCHES } from '@alloy/frontier';
import { RARITY_LABEL, RARITY_ORDER, itemDisplayName, materialName, type Rarity } from '@alloy/item-gen';
import type { MarketListingView, MarketQuery, MarketReply, OrderView } from '@alloy/protocol';
import { RARITY_COLORS } from '../entities/Weapons';
import { detailCard } from './DetailCard';
import { clear, h } from './dom';
import { blueprintBody, blueprintTip, gearEffects, gearMakings, gearStats, gearTip, itemArt, materialBody, materialKind, materialRarity, materialTip, pct, ratingBadge, typeName, wornFor } from './GearDetails';
import { potionHerbs } from './Herbs';
import { icon } from './icons';
import { tierText } from './ItemView';
import { thumb } from './ItemThumbs';
import { once, price } from './Station';
import { Well, count, kindBar, shelf, tile } from './Tiles';
import { tip } from './Tip';

export interface TradingPostHooks {
  request(q: MarketQuery): Promise<MarketReply>;
  inventory(): InventoryState;
  signedIn(): boolean;
}

type Tab = 'browse' | 'sell' | 'mine' | 'orders' | 'myorders';
type OrderQuery = Extract<MarketQuery, { op: 'orders' }>;

/** The picture for a kind of piece: its slot's. */
function kindIcon(id: BranchId): string {
  const b = BRANCHES[id];
  if (!b || b.tool) return 'tool';
  const bySlot: Record<string, string> = { helmet: 'head', chest: 'chest', pauldrons: 'shoulders', bracers: 'hands', gloves: 'hands', legs: 'legs', greaves: 'legs', boots: 'feet', cape: 'cape', ring: 'ring', necklace: 'neck', shield: 'offhand' };
  return bySlot[b.type] ?? 'weapon';
}

/** What an order asks for beyond its kind ("Rare or better · rating 40 or more"). */
function asks(s: OrderSpec): string {
  return [s.rarity === 'common' ? 'Any rarity' : `${RARITY_LABEL[s.rarity]}${s.rarity === 'mythic' ? '' : ' or better'}`, s.rating ? `rating ${s.rating} or more` : ''].filter(Boolean).join(' · ');
}

/** A kind-of-piece picker, Smithing's and Crafting's apart. */
function kindSelect(value: string, all: boolean, attrs: Record<string, unknown>): HTMLSelectElement {
  const group = (label: string, d: 'smithing' | 'crafting') => h('optgroup', { label }, ...ORDERABLE.filter((o) => o.discipline === d).map((o) => h('option', { value: o.id, selected: o.id === value }, o.label)));
  return h('select', { class: 'cs-select', ...attrs }, all ? h('option', { value: 'all', selected: value === 'all' }, 'Every kind') : null, group('Smithing', 'smithing'), group('Crafting', 'crafting')) as HTMLSelectElement;
}

const KIND_ICON: Record<MarketCategory | 'all', string> = { all: 'grid', weapon: 'weapon', armor: 'chest', tool: 'tool', accessory: 'ring', blueprint: 'scroll', material: 'ore' };

function timeLeft(ms: number): string {
  if (ms <= 0) return 'ending';
  const h = Math.floor(ms / 3_600_000);
  return h >= 24 ? `${Math.floor(h / 24)} d ${h % 24} h` : h >= 1 ? `${h} h` : `${Math.max(1, Math.floor(ms / 60_000))} min`;
}

/** The details of something for sale, or that could be, whoever has it. */
export function goodsCard(testid: string, g: MarketGoods, inv: InventoryState, foot: Array<Node | null>, extra: Array<Node | null> = []): HTMLElement {
  if (g.kind === 'item') {
    const worn = wornFor(inv, g.item);
    return detailCard(testid, g.item.result.rarity, itemArt(g.item), itemDisplayName(g.item), `${typeName(g.item)} · ${tierText(g.item)}`, ratingBadge(g.item, worn), [...extra, gearStats(g.item, worn), gearEffects(g.item), gearMakings(g.item)], foot);
  }
  if (g.kind === 'scroll') return detailCard(testid, g.bp.rarity, thumb({ scroll: g.bp }, 'bag-art', g.bp.name), g.bp.name, 'Blueprint', tip(h('div', { class: 'bag-rating' }, icon('coin'), h('b', null, String(g.bp.worth))), 'What Bram pays for it'), [...extra, ...blueprintBody(g.bp, null), h('p', { class: 'cs-note bag-flavour' }, g.bp.lore)], foot);
  return detailCard(testid, materialRarity(g.materialId), thumb({ material: g.materialId }, 'bag-art', materialName(g.materialId)), materialName(g.materialId), materialKind(g.materialId), h('div', { class: 'bag-rating' }, icon('box'), h('b', null, `×${g.quantity}`)), [...extra, potionHerbs(g.traits), ...materialBody(g.materialId, g.quality, null)], foot);
}

export class TradingPost {
  readonly el = h('div', { class: 'cs-cols cs-cols-inv post', 'data-testid': 'trading-post' });
  private tab: Tab = 'browse';
  private query: Extract<MarketQuery, { op: 'browse' }> = { op: 'browse', text: '', category: 'all', sort: 'price', page: 0 };
  private orderQuery: OrderQuery = { op: 'orders', branch: 'all', sort: 'pay', page: 0 };
  private last: MarketReply | null = null;
  private page: MarketReply['page'] | null = null;
  private orderPage: MarketReply['orders'] | null = null;
  /** The piece picked to fill the chosen order. */
  private piece: string | null = null;
  /** The order being written on the My orders tab. */
  private draft: { branch: BranchId; rarity: Rarity; rating: string; price: string } = { branch: ORDERABLE[0].id, rarity: 'common', rating: '', price: '' };
  private note = '';
  private busy = false;
  /** What's chosen on each tab: a listing's id, or the id of the thing to sell. */
  private chosen: Record<Tab, string | null> = { browse: null, sell: null, mine: null, orders: null, myorders: null };
  /** Prices and amounts typed, by the thing they're for. */
  private typed = new Map<string, string>();
  private readonly well = new Well();

  constructor(private hooks: TradingPostHooks) {
    this.render();
    void this.send(this.query);
  }

  private async send(q: MarketQuery): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.render();
    const r = await this.hooks.request(q);
    this.busy = false;
    this.last = r;
    if (r.page) this.page = r.page;
    if (r.orders) this.orderPage = r.orders;
    this.note = r.message ?? '';
    // After buying, listing, filling or taking down, refresh what this tab searches so it shows what's there now.
    if (r.ok && q.op !== 'browse' && q.op !== 'orders') {
      const again = await this.hooks.request(this.onOrders() ? this.orderQuery : this.query);
      if (again.page) this.page = again.page;
      if (again.orders) this.orderPage = again.orders;
      this.last = { ...again, message: r.message };
    }
    this.render();
  }

  private onOrders(): boolean {
    return this.tab === 'orders' || this.tab === 'myorders';
  }

  render(): void {
    clear(this.el);
    const inv = this.hooks.inventory();
    const mail = this.last?.mail;
    const bar = kindBar(
      [
        { id: 'browse', icon: 'eye', label: 'Find', attrs: { 'data-testid': 'post-tab-browse' } },
        { id: 'sell', icon: 'coin', label: 'Sell', attrs: { 'data-testid': 'post-tab-sell' } },
        { id: 'mine', icon: 'box', label: 'My listings', n: this.last?.mine.length || undefined, attrs: { 'data-testid': 'post-tab-mine' } },
        { id: 'orders', icon: 'hammer', label: 'Orders', attrs: { 'data-testid': 'post-tab-orders' } },
        { id: 'myorders', icon: 'scroll', label: 'My orders', n: this.last?.myOrders?.length || undefined, attrs: { 'data-testid': 'post-tab-myorders' } },
      ],
      this.tab,
      (id) => {
        this.tab = id as Tab;
        this.well.reset();
        // The orders are fetched when their tab opens (a search is sent when the window does).
        if (id === 'orders') void this.send(this.orderQuery);
        this.render();
      },
      false,
      this.note ? h('span', { class: `post-note ${this.last?.ok === false ? 'bad' : 'good'}`, 'data-testid': 'post-note' }, this.note) : null,
    );
    if (mail && (mail.coins || mail.goods)) bar.querySelector('[data-testid="post-tab-mine"]')?.append(h('i', { class: 'prof-dot', title: 'Something waits in your collection box' }));
    const [list, card] = this.tab === 'browse' ? this.browse(inv) : this.tab === 'sell' ? this.sell(inv) : this.tab === 'mine' ? this.mine(inv) : this.tab === 'orders' ? this.orders(inv) : this.myOrders();
    this.el.append(h('section', { class: 'cs-panel bag' }, bar, ...list), card ?? h('section', { class: 'cs-panel bag-card' }));
  }

  private listing(l: MarketListingView): HTMLElement {
    const g = l.goods;
    const now = this.last?.now ?? Date.now();
    const rarity = g.kind === 'item' ? g.item.result.rarity : g.kind === 'scroll' ? g.bp.rarity : materialRarity(g.materialId);
    const detail = g.kind === 'item' ? `Rating ${Math.round(g.item.result.rating)}` : g.kind === 'scroll' ? `${RARITY_LABEL[rarity]} blueprint` : `${pct(g.quality)} quality`;
    const on = this.chosen[this.tab] === l.id;
    const maker = g.kind === 'item' ? makerMark(g.item) : null;
    return tip(
      h(
        'button',
        { class: `rc-row lot ${on ? 'selected' : ''}`, 'data-listing': l.id, 'aria-pressed': String(on), style: `--rar:${RARITY_COLORS[rarity]}`, onclick: () => ((this.chosen[this.tab] = l.id), this.render()) },
        h('span', { class: 'rc-pic' }, g.kind === 'item' ? itemArt(g.item) : thumb(g.kind === 'scroll' ? { scroll: g.bp } : { material: g.materialId }, 'bag-art', l.name)),
        h('span', { class: 'rc-main' }, h('b', { class: 'rc-name' }, l.name.replace(/^Blueprint: /, '')), h('span', { class: 'lot-sub' }, h('span', null, detail), h('span', null, l.mine ? 'Yours' : l.seller), maker ? h('span', { title: 'Made by' }, icon('hammer'), maker) : null, h('span', null, icon('time'), timeLeft(l.expiresAt - now)))),
        price(l.price),
      ),
      () => (g.kind === 'item' ? gearTip(g.item, this.hooks.inventory()) : g.kind === 'scroll' ? blueprintTip(g.bp) : materialTip(g.materialId, g.quality)),
    );
  }

  // ---------------------------------------------------------------- find

  private browse(inv: InventoryState): [HTMLElement[], HTMLElement | null] {
    const search = (change: Partial<typeof this.query> = {}): void => {
      this.query = { ...this.query, text: text.value.trim(), page: 0, ...change };
      this.well.reset();
      void this.send(this.query);
    };
    const text = h('input', { class: 'cs-select post-search', type: 'search', 'data-testid': 'post-search', placeholder: 'Search', 'aria-label': 'Search', value: this.query.text, maxlength: '60' }) as HTMLInputElement;
    const sort = h('select', { class: 'cs-select', 'data-testid': 'post-sort', 'aria-label': 'Sort' }, h('option', { value: 'price', selected: this.query.sort === 'price' }, 'Cheapest'), h('option', { value: 'new', selected: this.query.sort === 'new' }, 'Newest')) as HTMLSelectElement;
    text.addEventListener('keydown', (e) => e.key === 'Enter' && search());
    sort.addEventListener('change', () => search({ sort: sort.value as 'price' | 'new' }));
    const kinds = kindBar(
      MARKET_CATEGORIES.map((c) => ({ id: c.id, icon: KIND_ICON[c.id], label: c.label, attrs: { 'data-market': c.id } })),
      this.query.category,
      (id) => search({ category: id as MarketCategory | 'all' }),
      true,
      text,
      h('button', { class: 'cs-btn small', 'data-testid': 'post-go', onclick: () => search() }, 'Search'),
      sort,
    );
    const p = this.page;
    const all = p?.listings ?? [];
    const l = all.find((x) => x.id === this.chosen.browse) ?? all[0] ?? null;
    if (l) this.chosen.browse = l.id;
    const well = this.well.el({ class: 'rc-list wide', 'data-testid': 'post-results' }, ...(all.length ? all.map((x) => this.listing(x)) : [h('div', { class: 'cs-note' }, this.busy ? 'Looking…' : 'Nothing listed like that yet.')]));
    const pages =
      p && p.pages > 1
        ? h(
            'div',
            { class: 'post-pages' },
            h('button', { class: 'cs-btn small', disabled: p.page === 0, onclick: () => search({ page: p.page - 1 }) }, 'Previous'),
            h('span', { class: 'cs-note' }, `${p.page + 1} of ${p.pages} · ${p.total} listed`),
            h('button', { class: 'cs-btn small', disabled: p.page >= p.pages - 1, onclick: () => search({ page: p.page + 1 }) }, 'Next'),
          )
        : null;
    if (!l) return [[kinds, well], null];
    const why = !this.hooks.signedIn() ? 'Sign in to buy' : l.mine ? 'Your own listing' : inv.coins < l.price ? `You need ${l.price.toLocaleString('en-US')} coins` : null;
    const card = goodsCard('post-card', l.goods, inv, [
      h('span', { class: `${why ? 'bad' : 'muted'} foot-why` }, why ?? `Sold by ${l.seller}`),
      h('button', { class: 'cs-btn primary bag-main go', 'data-testid': `post-buy-${l.id}`, disabled: !!why || this.busy, onclick: once(() => void this.send({ op: 'buy', listing: l.id, price: l.price })) }, 'Buy', price(l.price)),
    ]);
    return [[kinds, well, ...(pages ? [pages] : [])], card];
  }

  // ---------------------------------------------------------------- sell

  private sell(inv: InventoryState): [HTMLElement[], HTMLElement | null] {
    if (!this.hooks.signedIn()) return [[this.well.el({}, h('div', { class: 'cs-note' }, 'Sign in to sell: a guest’s things are kept in their browser.'))], null];
    const items = inv.itemOrder.map((id) => inv.items[id]).filter((it) => it && !slotOf(inv, it.itemId) && !inv.wear?.[it.itemId]?.broken);
    const scrolls = Object.entries(inv.scrolls ?? {});
    const lots = inv.lots.filter((l) => l.quantity > 0);
    const ids = [...items.map((it) => it.itemId), ...scrolls.map(([id]) => id), ...lots.map((l) => l.lotId)];
    const now = this.chosen.sell && ids.includes(this.chosen.sell) ? this.chosen.sell : (ids[0] ?? null);
    const pick = (id: string) => ({ on: id === now, attrs: { 'data-sell': id }, pick: () => ((this.chosen.sell = id), this.render()) });
    const well = this.well.el(
      { 'data-testid': 'post-sell' },
      shelf('Gear', items.map((it) => tile({ ...pick(it.itemId), rarity: it.result.rarity, art: itemArt(it), label: `${itemDisplayName(it)}, rating ${it.result.rating}`, tip: () => gearTip(it, inv), marks: [count(it.result.rating)] }))),
      shelf('Blueprints', scrolls.map(([id, bp]) => tile({ ...pick(id), rarity: bp.rarity, art: thumb({ scroll: bp }, 'bag-art', bp.name), label: `${bp.name}, blueprint`, tip: () => blueprintTip(bp) }))),
      shelf('Materials', lots.map((l) => tile({ ...pick(l.lotId), rarity: materialRarity(l.materialId), art: thumb({ material: l.materialId }, 'bag-art', materialName(l.materialId)), label: `${lotName(l)}, ${l.quantity}, ${pct(l.quality)} quality`, tip: () => materialTip(l.materialId, l.quality), marks: [count(l.quantity)] }))),
      ids.length ? null : h('div', { class: 'cs-note' }, 'Nothing to sell: what you wear and what’s broken stay with you.'),
    );
    if (!now) return [[well], null];
    const it = inv.items[now];
    const bp = inv.scrolls?.[now];
    const lot = lots.find((l) => l.lotId === now);
    const goods: MarketGoods = it ? { kind: 'item', item: it } : bp ? { kind: 'scroll', bp } : { kind: 'material', materialId: lot!.materialId, quantity: lot!.quantity, quality: lot!.quality, traits: lot!.traits };
    const box = (key: string, attrs: Record<string, unknown>): HTMLInputElement => {
      const i = h('input', { ...attrs, type: 'number', min: '1', value: this.typed.get(`${key}-${now}`) ?? attrs.value ?? '', 'data-testid': `post-${key}-${now}` }) as HTMLInputElement;
      i.addEventListener('input', () => this.typed.set(`${key}-${now}`, i.value));
      return i;
    };
    const ask = box('price', { max: String(MARKET_LIMITS.maxPrice), placeholder: 'Price', 'aria-label': 'Price for all of it' });
    const qty = lot ? box('qty', { max: String(lot.quantity), value: String(lot.quantity), 'aria-label': 'How many' }) : null;
    const fee = h('span', { class: 'muted foot-why' });
    const say = (): void => {
      const n = Math.floor(Number(ask.value));
      fee.textContent = n >= 1 ? `The fee is ${listingFee(n)} ${listingFee(n) === 1 ? 'coin' : 'coins'}. Unsold, it comes back after 3 days.` : 'A price for all of it. The fee is 2%.';
    };
    ask.addEventListener('input', say);
    say();
    const list = (): void => {
      const p = Math.floor(Number(ask.value));
      if (!(p >= 1)) return ask.focus();
      const picked = it ? { kind: 'item' as const, id: now } : bp ? { kind: 'scroll' as const, id: now } : { kind: 'material' as const, lotId: now, quantity: Math.max(1, Math.min(lot!.quantity, Math.floor(Number(qty!.value)) || 1)) };
      void this.send({ op: 'list', pick: picked, price: p });
    };
    return [
      [well],
      goodsCard('post-card', goods, inv, [
        fee,
        qty ? h('label', { class: 'amount-box' }, icon('box'), qty) : null,
        h('label', { class: 'amount-box' }, icon('coin'), ask),
        h('button', { class: 'cs-btn primary bag-main go', 'data-testid': `post-list-${now}`, disabled: this.busy, onclick: once(list) }, 'List'),
      ]),
    ];
  }

  // ---------------------------------------------------------------- my listings

  private mine(inv: InventoryState): [HTMLElement[], HTMLElement | null] {
    const all = this.last?.mine ?? [];
    const mail = this.last?.mail ?? { coins: 0, goods: 0 };
    const has = mail.coins > 0 || mail.goods > 0;
    const l = all.find((x) => x.id === this.chosen.mine) ?? all[0] ?? null;
    if (l) this.chosen.mine = l.id;
    const box = h(
      'div',
      { class: `post-mail ${has ? 'some' : ''}`, 'data-testid': 'post-mail' },
      icon('box'),
      h('b', null, 'Collection box'),
      h('span', { class: 'cs-note' }, has ? [mail.coins ? `${mail.coins} coins` : '', mail.goods ? `${mail.goods} waiting` : ''].filter(Boolean).join(' · ') : 'Empty'),
      h('span', { class: 'spacer' }),
      h('button', { class: `cs-btn small ${has ? 'primary' : ''}`, 'data-testid': 'post-collect', disabled: !has || this.busy, onclick: () => void this.send({ op: 'collect' }) }, 'Collect'),
    );
    const well = this.well.el({ class: 'rc-list wide', 'data-testid': 'post-mine' }, ...(all.length ? all.map((x) => this.listing(x)) : [h('div', { class: 'cs-note' }, `You have nothing for sale. You can list up to ${MARKET_LIMITS.perSeller} things.`)]));
    return [[box, well], l ? goodsCard('post-card', l.goods, inv, [h('button', { class: 'cs-btn bag-main', 'data-testid': `post-cancel-${l.id}`, disabled: this.busy, onclick: once(() => void this.send({ op: 'cancel', listing: l.id })) }, 'Take down')]) : null];
  }

  // ---------------------------------------------------------------- crafting orders

  private orderRow(o: OrderView, tab: 'orders' | 'myorders'): HTMLElement {
    const now = this.last?.now ?? Date.now();
    const on = this.chosen[tab] === o.id;
    return h(
      'button',
      { class: `rc-row lot ${on ? 'selected' : ''}`, 'data-order': o.id, 'aria-pressed': String(on), style: `--rar:${RARITY_COLORS[o.spec.rarity]}`, onclick: () => ((this.chosen[tab] = o.id), (this.piece = null), this.render()) },
      h('span', { class: 'rc-pic order-pic' }, icon(kindIcon(o.spec.branch))),
      h('span', { class: 'rc-main' }, h('b', { class: 'rc-name' }, branchLabel(o.spec.branch)), h('span', { class: 'lot-sub' }, h('span', null, asks(o.spec)), h('span', null, o.mine ? 'Yours' : o.buyer), h('span', null, icon('time'), timeLeft(o.expiresAt - now)))),
      price(o.price),
    );
  }

  private orderCard(o: OrderView, body: Array<Node | null>, foot: Array<Node | null>): HTMLElement {
    const who = o.mine ? 'You ask' : `${o.buyer} asks`;
    // "Common" would read as what's asked for; any rarity is no rarity at all.
    const rarity = o.spec.rarity === 'common' ? null : o.spec.rarity;
    return detailCard('post-order-card', rarity, h('div', { class: 'order-art' }, icon(kindIcon(o.spec.branch))), branchLabel(o.spec.branch), rarity ? 'or better · Crafting order' : 'Crafting order', tip(h('div', { class: 'bag-rating' }, icon('coin'), h('b', null, o.price.toLocaleString('en-US'))), 'What the maker is paid'), [
      h('p', { class: 'cs-note' }, `${who} for one: ${asks(o.spec).toLowerCase()}. Whoever makes it and hands it over here is paid ${o.price.toLocaleString('en-US')} coins at once; the payment is held until then.`),
      ...body,
    ], foot);
  }

  private orders(inv: InventoryState): [HTMLElement[], HTMLElement | null] {
    const find = (change: Partial<OrderQuery> = {}): void => {
      this.orderQuery = { ...this.orderQuery, page: 0, ...change };
      this.well.reset();
      void this.send(this.orderQuery);
    };
    const kind = kindSelect(this.orderQuery.branch, true, { 'data-testid': 'order-kind', 'aria-label': 'What kind' });
    kind.addEventListener('change', () => find({ branch: kind.value as BranchId | 'all' }));
    const sort = h('select', { class: 'cs-select', 'data-testid': 'order-sort', 'aria-label': 'Sort' }, h('option', { value: 'pay', selected: this.orderQuery.sort === 'pay' }, 'Best paid'), h('option', { value: 'new', selected: this.orderQuery.sort === 'new' }, 'Newest')) as HTMLSelectElement;
    sort.addEventListener('change', () => find({ sort: sort.value as 'pay' | 'new' }));
    const bar = h('div', { class: 'bag-bar compact' }, kind, sort, h('span', { class: 'cs-note' }, 'Make what someone asks for, and be paid when you hand it over.'));
    const p = this.orderPage;
    const all = p?.orders ?? [];
    const o = all.find((x) => x.id === this.chosen.orders) ?? all[0] ?? null;
    if (o) this.chosen.orders = o.id;
    const well = this.well.el({ class: 'rc-list wide', 'data-testid': 'order-results' }, ...(all.length ? all.map((x) => this.orderRow(x, 'orders')) : [h('div', { class: 'cs-note' }, this.busy || !p ? 'Looking…' : 'No orders like that yet.')]));
    const pages =
      p && p.pages > 1
        ? h(
            'div',
            { class: 'post-pages' },
            h('button', { class: 'cs-btn small', disabled: p.page === 0, onclick: () => find({ page: p.page - 1 }) }, 'Previous'),
            h('span', { class: 'cs-note' }, `${p.page + 1} of ${p.pages} · ${p.total} open`),
            h('button', { class: 'cs-btn small', disabled: p.page >= p.pages - 1, onclick: () => find({ page: p.page + 1 }) }, 'Next'),
          )
        : null;
    if (!o) return [[bar, well], null];
    // Your pieces that answer it: made by you, unequipped and as new.
    const maker = this.last?.maker;
    const fits = maker && !o.mine ? piecesFor(inv, o.spec, maker) : [];
    const piece = fits.find((it) => it.itemId === this.piece) ?? fits[0] ?? null;
    const yours = fits.length
      ? shelf('Your pieces that fit', fits.map((it) => tile({ on: it === piece, pick: () => ((this.piece = it.itemId), this.render()), attrs: { 'data-fill': it.itemId }, rarity: it.result.rarity, art: itemArt(it), label: `${itemDisplayName(it)}, rating ${it.result.rating}`, tip: () => gearTip(it, inv), marks: [count(Math.round(it.result.rating))] })))
      : h('p', { class: 'cs-note', 'data-testid': 'order-none' }, o.mine ? 'This is your own order.' : `None of your pieces fit yet. Make one: only pieces you make count, unworn and as new.`);
    const why = !this.hooks.signedIn() ? 'Sign in to fill orders' : o.mine ? 'Your own order' : !piece ? 'Make one first' : null;
    return [
      [bar, well, ...(pages ? [pages] : [])],
      this.orderCard(o, [yours], [
        h('span', { class: `${why ? 'bad' : 'muted'} foot-why` }, why ?? `Hand over ${itemDisplayName(piece!)}`),
        h('button', { class: 'cs-btn primary bag-main go', 'data-testid': `order-fill-${o.id}`, disabled: !!why || this.busy, onclick: once(() => void this.send({ op: 'fill', order: o.id, item: piece!.itemId, price: o.price })) }, 'Hand over', price(o.price)),
      ]),
    ];
  }

  private myOrders(): [HTMLElement[], HTMLElement | null] {
    if (!this.hooks.signedIn()) return [[this.well.el({}, h('div', { class: 'cs-note' }, 'Sign in to post orders: a guest’s things are kept in their browser.'))], null];
    const d = this.draft;
    const kind = kindSelect(d.branch, false, { 'data-testid': 'ask-kind', 'aria-label': 'What kind of piece' });
    kind.addEventListener('change', () => (d.branch = kind.value as BranchId));
    const rarity = h('select', { class: 'cs-select', 'data-testid': 'ask-rarity', 'aria-label': 'At least this rare' }, ...RARITY_ORDER.map((r) => h('option', { value: r, selected: r === d.rarity }, r === 'common' ? 'Any rarity' : `${RARITY_LABEL[r]}${r === 'mythic' ? '' : ' or better'}`))) as HTMLSelectElement;
    rarity.addEventListener('change', () => (d.rarity = rarity.value as Rarity));
    const rating = h('input', { type: 'number', min: '0', max: String(ORDER_LIMITS.maxRating), value: d.rating, placeholder: 'Any', 'aria-label': 'At least this rating', 'data-testid': 'ask-rating' }) as HTMLInputElement;
    rating.addEventListener('input', () => (d.rating = rating.value));
    const pay = h('input', { type: 'number', min: '1', max: String(ORDER_LIMITS.maxPrice), value: d.price, placeholder: 'Payment', 'aria-label': 'Payment', 'data-testid': 'ask-price' }) as HTMLInputElement;
    const fee = h('span', { class: 'cs-note' });
    const say = (): void => {
      const n = Math.floor(Number(pay.value));
      fee.textContent = n >= 1 ? `Held now: ${(n + orderFee(n)).toLocaleString('en-US')} coins, with a ${orderFee(n)} coin fee.` : 'The payment is held until someone fills it. The fee is 2%.';
    };
    pay.addEventListener('input', () => ((d.price = pay.value), say()));
    say();
    const post = (): void => {
      const n = Math.floor(Number(pay.value));
      if (!(n >= 1)) return pay.focus();
      const r = Math.max(0, Math.min(ORDER_LIMITS.maxRating, Math.floor(Number(rating.value)) || 0));
      void this.send({ op: 'order', spec: { branch: d.branch, rarity: d.rarity, rating: r }, price: n });
    };
    const form = h(
      'div',
      { class: 'post-mail post-ask', 'data-testid': 'order-ask' },
      icon('scroll'),
      h('b', null, 'Ask for a piece'),
      kind,
      rarity,
      h('label', { class: 'amount-box', title: 'At least this rating' }, icon('rating'), rating),
      h('label', { class: 'amount-box', title: 'What the maker is paid' }, icon('coin'), pay),
      h('button', { class: 'cs-btn small primary', 'data-testid': 'ask-post', disabled: this.busy, onclick: once(post) }, 'Post'),
      fee,
    );
    const all = this.last?.myOrders ?? [];
    const o = all.find((x) => x.id === this.chosen.myorders) ?? all[0] ?? null;
    if (o) this.chosen.myorders = o.id;
    const well = this.well.el({ class: 'rc-list wide', 'data-testid': 'order-mine' }, ...(all.length ? all.map((x) => this.orderRow(x, 'myorders')) : [h('div', { class: 'cs-note' }, `You have no open orders. You can have up to ${ORDER_LIMITS.perBuyer}; each stays up for 7 days, and what's made for you waits in your collection box (My listings).`)]));
    return [[form, well], o ? this.orderCard(o, [], [h('span', { class: 'muted foot-why' }, 'The payment comes back; the fee doesn’t'), h('button', { class: 'cs-btn bag-main', 'data-testid': `order-withdraw-${o.id}`, disabled: this.busy, onclick: once(() => void this.send({ op: 'withdraw', order: o.id })) }, 'Take down')]) : null];
  }
}
