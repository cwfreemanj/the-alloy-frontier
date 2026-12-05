/**
 * The trading post (docs/trading-post.md), a tab in Bram's shop: find and buy what other players listed, list your own things
 * for a price, and see your listings and collection box. The same layout as the rest of the shop: what there is on the left,
 * the chosen one's details on the right with what you do about it at their foot. The server keeps the post; this sends
 * requests and shows its answers.
 */
import { MARKET_CATEGORIES, MARKET_LIMITS, listingFee, type MarketCategory, type MarketGoods } from '@alloy/session';
import { lotName, slotOf, type InventoryState } from '@alloy/crafting';
import { RARITY_LABEL, itemDisplayName, materialName } from '@alloy/item-gen';
import type { MarketListingView, MarketQuery, MarketReply } from '@alloy/protocol';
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

type Tab = 'browse' | 'sell' | 'mine';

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
  private last: MarketReply | null = null;
  private page: MarketReply['page'] | null = null;
  private note = '';
  private busy = false;
  /** What's chosen on each tab: a listing's id, or the id of the thing to sell. */
  private chosen: Record<Tab, string | null> = { browse: null, sell: null, mine: null };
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
    this.note = r.message ?? '';
    // After buying, listing or taking down, refresh the search so it shows what's there now.
    if (r.ok && q.op !== 'browse') {
      const again = await this.hooks.request(this.query);
      if (again.page) this.page = again.page;
      this.last = { ...again, message: r.message };
    }
    this.render();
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
      ],
      this.tab,
      (id) => ((this.tab = id as Tab), this.well.reset(), this.render()),
      false,
      this.note ? h('span', { class: `post-note ${this.last?.ok === false ? 'bad' : 'good'}`, 'data-testid': 'post-note' }, this.note) : null,
    );
    if (mail && (mail.coins || mail.goods)) bar.querySelector('[data-testid="post-tab-mine"]')?.append(h('i', { class: 'prof-dot', title: 'Something waits in your collection box' }));
    const [list, card] = this.tab === 'browse' ? this.browse(inv) : this.tab === 'sell' ? this.sell(inv) : this.mine(inv);
    this.el.append(h('section', { class: 'cs-panel bag' }, bar, ...list), card ?? h('section', { class: 'cs-panel bag-card' }));
  }

  private listing(l: MarketListingView): HTMLElement {
    const g = l.goods;
    const now = this.last?.now ?? Date.now();
    const rarity = g.kind === 'item' ? g.item.result.rarity : g.kind === 'scroll' ? g.bp.rarity : materialRarity(g.materialId);
    const detail = g.kind === 'item' ? `Rating ${Math.round(g.item.result.rating)}` : g.kind === 'scroll' ? `${RARITY_LABEL[rarity]} blueprint` : `${pct(g.quality)} quality`;
    const on = this.chosen[this.tab] === l.id;
    return tip(
      h(
        'button',
        { class: `rc-row lot ${on ? 'selected' : ''}`, 'data-listing': l.id, 'aria-pressed': String(on), style: `--rar:${RARITY_COLORS[rarity]}`, onclick: () => ((this.chosen[this.tab] = l.id), this.render()) },
        h('span', { class: 'rc-pic' }, g.kind === 'item' ? itemArt(g.item) : thumb(g.kind === 'scroll' ? { scroll: g.bp } : { material: g.materialId }, 'bag-art', l.name)),
        h('span', { class: 'rc-main' }, h('b', { class: 'rc-name' }, l.name.replace(/^Blueprint: /, '')), h('span', { class: 'lot-sub' }, h('span', null, detail), h('span', null, l.mine ? 'Yours' : l.seller), h('span', null, icon('time'), timeLeft(l.expiresAt - now)))),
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
      h('span', { class: 'cs-note' }, has ? [mail.coins ? `${mail.coins} coins` : '', mail.goods ? `${mail.goods} unsold` : ''].filter(Boolean).join(' · ') : 'Empty'),
      h('span', { class: 'spacer' }),
      h('button', { class: `cs-btn small ${has ? 'primary' : ''}`, 'data-testid': 'post-collect', disabled: !has || this.busy, onclick: () => void this.send({ op: 'collect' }) }, 'Collect'),
    );
    const well = this.well.el({ class: 'rc-list wide', 'data-testid': 'post-mine' }, ...(all.length ? all.map((x) => this.listing(x)) : [h('div', { class: 'cs-note' }, `You have nothing for sale. You can list up to ${MARKET_LIMITS.perSeller} things.`)]));
    return [[box, well], l ? goodsCard('post-card', l.goods, inv, [h('button', { class: 'cs-btn bag-main', 'data-testid': `post-cancel-${l.id}`, disabled: this.busy, onclick: once(() => void this.send({ op: 'cancel', listing: l.id })) }, 'Take down')]) : null];
  }
}
