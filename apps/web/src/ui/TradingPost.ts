/**
 * The trading post (docs/trading-post.md), a tab in Bram's window: find and buy what other players listed,
 * list your own things for a price, and see your listings and collection box. The server keeps the post;
 * this sends requests and shows its answers.
 */
import { MARKET_CATEGORIES, MARKET_LIMITS, listingFee, type MarketCategory } from '@alloy/session';
import { slotOf, type InventoryState } from '@alloy/crafting';
import { thumb } from './ItemThumbs';
import { RARITY_LABEL, itemDisplayName, materialName, type Rarity } from '@alloy/item-gen';
import type { MarketListingView, MarketQuery, MarketReply } from '@alloy/protocol';
import { RARITY_COLORS } from '../entities/Weapons';
import { clear, h } from './dom';

export interface TradingPostHooks {
  request(q: MarketQuery): Promise<MarketReply>;
  inventory(): InventoryState;
  signedIn(): boolean;
}

type Tab = 'browse' | 'sell' | 'mine';

function timeLeft(ms: number): string {
  if (ms <= 0) return 'ending';
  const h = Math.floor(ms / 3_600_000);
  return h >= 24 ? `${Math.floor(h / 24)} d ${h % 24} h` : h >= 1 ? `${h} h` : `${Math.max(1, Math.floor(ms / 60_000))} min`;
}

const color = (r: Rarity | null) => (r ? RARITY_COLORS[r] : 'var(--text)');

export class TradingPost {
  readonly el = h('div', { class: 'post', 'data-testid': 'trading-post' });
  private tab: Tab = 'browse';
  private query: Extract<MarketQuery, { op: 'browse' }> = { op: 'browse', text: '', category: 'all', sort: 'price', page: 0 };
  private last: MarketReply | null = null;
  private page: MarketReply['page'] | null = null;
  private note = '';
  private busy = false;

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

  private tabs(): HTMLElement {
    const mail = this.last?.mail;
    const waiting = mail && (mail.coins || mail.goods) ? ' •' : '';
    const t = (id: Tab, label: string) => h('button', { class: `post-tab${this.tab === id ? ' on' : ''}`, 'data-testid': `post-tab-${id}`, onclick: () => ((this.tab = id), this.render()) }, label);
    return h('div', { class: 'post-tabs' }, t('browse', 'Find'), t('sell', 'Sell'), t('mine', `My listings${waiting}`));
  }

  render(): void {
    clear(this.el);
    const inv = this.hooks.inventory();
    this.el.append(
      h('div', { class: 'small muted' }, 'Buy from other players, or sell to them, even while they are away. Listing costs a fee of 2% (at least 1 coin). Unsold goods come back after 3 days. You have ', h('b', { class: 'ember' }, `${inv.coins} coins`), '.'),
      this.tabs(),
    );
    if (this.note) this.el.append(h('div', { class: `post-note${this.last?.ok === false ? ' bad' : ''}`, 'data-testid': 'post-note' }, this.note));
    if (this.tab === 'browse') this.renderBrowse(inv);
    else if (this.tab === 'sell') this.renderSell(inv);
    else this.renderMine();
  }

  private listingRow(l: MarketListingView, action: HTMLElement | null): HTMLElement {
    const now = this.last?.now ?? Date.now();
    const g = l.goods;
    const detail = g.kind === 'item' ? `${RARITY_LABEL[g.item.result.rarity]} · rating ${Math.round(g.item.result.rating)}` : g.kind === 'scroll' ? `${RARITY_LABEL[g.bp.rarity]} blueprint · worth ${g.bp.worth}` : `quality ${Math.round(g.quality * 100)}%`;
    const tip = g.kind === 'item' ? g.item.result.affixes.map((a) => `${a.name}: ${a.description}`).join('\n') : g.kind === 'scroll' ? g.bp.lore : '';
    return h(
      'div',
      { class: 'post-row', 'data-listing': l.id, title: tip },
      thumb(g.kind === 'item' ? { item: g.item } : g.kind === 'scroll' ? { scroll: g.bp } : { material: g.materialId }, 'thumb post-pic', l.name),
      h('div', { class: 'post-name' }, h('span', { style: `color:${color(l.rarity)}` }, l.name), h('div', { class: 'small muted' }, `${detail} · ${l.mine ? 'yours' : l.seller} · ${timeLeft(l.expiresAt - now)} left`)),
      h('span', { class: 'ember mono post-price' }, `${l.price} c`),
      action,
    );
  }

  private renderBrowse(inv: InventoryState): void {
    const text = h('input', { class: 'chat-input', 'data-testid': 'post-search', placeholder: 'Search', value: this.query.text, maxlength: '60' });
    const cat = h('select', { class: 'post-select', 'data-testid': 'post-category' }, ...MARKET_CATEGORIES.map((c) => h('option', { value: c.id, selected: c.id === this.query.category }, c.label)));
    const sort = h('select', { class: 'post-select', 'data-testid': 'post-sort' }, h('option', { value: 'price', selected: this.query.sort === 'price' }, 'Cheapest first'), h('option', { value: 'new', selected: this.query.sort === 'new' }, 'Newest first'));
    const search = (page = 0) => {
      this.query = { op: 'browse', text: text.value.trim(), category: cat.value as MarketCategory | 'all', sort: sort.value as 'price' | 'new', page };
      void this.send(this.query);
    };
    text.addEventListener('keydown', (e) => e.key === 'Enter' && search());
    cat.addEventListener('change', () => search());
    sort.addEventListener('change', () => search());
    this.el.append(h('div', { class: 'row', style: 'gap:6px' }, text, cat, sort, h('button', { class: 'btn', 'data-testid': 'post-go', onclick: () => search() }, 'Search')));
    const p = this.page;
    const list = h('div', { class: 'post-list', 'data-testid': 'post-results' });
    if (!p || !p.listings.length) list.append(h('div', { class: 'small muted' }, this.busy ? 'Looking…' : 'Nothing listed like that yet.'));
    for (const l of p?.listings ?? []) {
      const can = this.hooks.signedIn() && !l.mine && inv.coins >= l.price;
      const why = !this.hooks.signedIn() ? 'Sign in to buy.' : l.mine ? 'Your own listing.' : inv.coins < l.price ? 'Not enough coins.' : '';
      list.append(this.listingRow(l, h('button', { class: 'btn', 'data-testid': `post-buy-${l.id}`, disabled: !can || this.busy, title: why, onclick: () => void this.send({ op: 'buy', listing: l.id, price: l.price }) }, 'Buy')));
    }
    this.el.append(list);
    if (p && p.pages > 1)
      this.el.append(
        h(
          'div',
          { class: 'row', style: 'gap:6px;justify-content:center' },
          h('button', { class: 'btn', disabled: p.page === 0, onclick: () => search(p.page - 1) }, 'Previous'),
          h('span', { class: 'small muted' }, `Page ${p.page + 1} of ${p.pages} · ${p.total} listed`),
          h('button', { class: 'btn', disabled: p.page >= p.pages - 1, onclick: () => search(p.page + 1) }, 'Next'),
        ),
      );
  }

  private renderSell(inv: InventoryState): void {
    if (!this.hooks.signedIn()) {
      this.el.append(h('div', { class: 'small muted' }, 'Sign in to sell: a guest’s things are kept in their browser.'));
      return;
    }
    const list = h('div', { class: 'post-list', 'data-testid': 'post-sell' });
    const row = (name: HTMLElement, testid: string, list_: (price: number, qty: number) => MarketQuery, maxQty = 0) => {
      const price = h('input', { class: 'post-num', type: 'number', min: '1', max: String(MARKET_LIMITS.maxPrice), placeholder: 'Price', 'data-testid': `post-price-${testid}` });
      const qty = maxQty ? h('input', { class: 'post-num', type: 'number', min: '1', max: String(maxQty), value: String(maxQty), 'data-testid': `post-qty-${testid}` }) : null;
      const fee = h('span', { class: 'small muted' }, '');
      price.addEventListener('input', () => (fee.textContent = Number(price.value) >= 1 ? `fee ${listingFee(Math.floor(Number(price.value)))}` : ''));
      return h(
        'div',
        { class: 'post-row' },
        name,
        qty,
        price,
        fee,
        h('button', { class: 'btn', 'data-testid': `post-list-${testid}`, disabled: this.busy, onclick: () => Number(price.value) >= 1 && void this.send(list_(Math.floor(Number(price.value)), qty ? Math.floor(Number(qty.value)) : 1)) }, 'List'),
      );
    };
    for (const id of inv.itemOrder) {
      const it = inv.items[id];
      if (!it || slotOf(inv, id) || inv.wear?.[id]?.broken) continue;
      list.append(row(h('div', { class: 'post-name post-name-pic' }, thumb({ item: it }, 'thumb post-pic', itemDisplayName(it)), h('span', { style: `color:${color(it.result.rarity)}` }, itemDisplayName(it)), h('div', { class: 'small muted' }, `${RARITY_LABEL[it.result.rarity]} · rating ${Math.round(it.result.rating)}`)), id, (price) => ({ op: 'list', pick: { kind: 'item', id }, price })));
    }
    for (const [sid, bp] of Object.entries(inv.scrolls ?? {})) list.append(row(h('div', { class: 'post-name post-name-pic' }, thumb({ scroll: bp }, 'thumb post-pic', bp.name), h('span', { style: `color:${color(bp.rarity)}` }, `Blueprint: ${bp.name}`), h('div', { class: 'small muted' }, `worth ${bp.worth}`)), sid, (price) => ({ op: 'list', pick: { kind: 'scroll', id: sid }, price })));
    for (const lot of inv.lots)
      list.append(
        row(
          h('div', { class: 'post-name post-name-pic' }, thumb({ material: lot.materialId }, 'thumb post-pic', materialName(lot.materialId)), h('span', null, `${materialName(lot.materialId)} ×${lot.quantity}`), h('div', { class: 'small muted' }, `quality ${Math.round(lot.quality * 100)}%`)),
          lot.lotId,
          (price, qty) => ({ op: 'list', pick: { kind: 'material', lotId: lot.lotId, quantity: qty }, price }),
          lot.quantity,
        ),
      );
    if (!list.childElementCount) list.append(h('div', { class: 'small muted' }, 'Nothing to sell: equipped and broken things stay with you.'));
    this.el.append(h('div', { class: 'small muted' }, 'Set a price for the whole lot. Equipped and broken things, and your last working tool of a kind, stay with you.'), list);
  }

  private renderMine(): void {
    const r = this.last;
    const mail = r?.mail ?? { coins: 0, goods: 0 };
    const has = mail.coins > 0 || mail.goods > 0;
    this.el.append(
      h(
        'div',
        { class: 'card', style: 'cursor:default', 'data-testid': 'post-mail' },
        h('div', { class: 'row' }, h('b', null, 'Collection box'), h('span', { class: 'spacer' }), h('button', { class: 'btn primary', 'data-testid': 'post-collect', disabled: !has || this.busy, onclick: () => void this.send({ op: 'collect' }) }, 'Collect')),
        h('div', { class: 'small muted' }, has ? `${mail.coins} coins${mail.goods ? ` and ${mail.goods} unsold item${mail.goods > 1 ? 's' : ''}` : ''} waiting.` : 'Nothing waiting. Coins from sales and unsold goods arrive here.'),
      ),
    );
    const list = h('div', { class: 'post-list', 'data-testid': 'post-mine' });
    for (const l of r?.mine ?? []) list.append(this.listingRow(l, h('button', { class: 'btn', 'data-testid': `post-cancel-${l.id}`, disabled: this.busy, onclick: () => void this.send({ op: 'cancel', listing: l.id }) }, 'Take down')));
    if (!r?.mine.length) list.append(h('div', { class: 'small muted' }, 'You have nothing for sale.'));
    this.el.append(h('div', { class: 'small muted' }, `Your listings (${r?.mine.length ?? 0} of ${MARKET_LIMITS.perSeller})`), list);
  }
}

