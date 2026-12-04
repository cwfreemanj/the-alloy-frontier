/**
 * Bram's shop (playtest 3 Dec: "merchant shops ... individualized to the players and update/advance with better
 * higher tier equipment, resources, blueprints, etc. as you trade with him. Bram's store also needs a visual overhaul";
 * "make it possible to sell resources/materials").
 *
 * - The header: Bram, the coins carried, and the standing with him as a track of the five standings.
 * - **Buy:** this player's own shelves (session.shelves(): they grow with the standing), pictured, by kind, and what
 *   the next standing puts on them, locked.
 * - **Sell:** every material carried, pictured, with what he pays (the worst lots go first); and found blueprints.
 * - **Blueprints:** the day's shared ones and those kept aside for this player.
 * - **Trading post** (online): the players' market.
 *
 * Every sale and purchase is asked of the authority (the server for accounts, this browser for guests).
 */
import { materialTotal, merchantPreview, type StockEntry } from '@alloy/crafting';
import { BRAM_WONT_BUY, REPUTATION_TIERS, bramNextShelf, materialBuyPrice, quoteMaterialSale, type ShelfEntry } from '@alloy/session';
import { MATERIALS, RARITY_LABEL, estimateStats, itemDisplayName, materialName, type MaterialId } from '@alloy/item-gen';
import { RARITY_COLORS } from '../entities/Weapons';
import type { Session } from '../state/Session';
import { clear, h } from './dom';
import { icon } from './icons';
import { thumb } from './ItemThumbs';
import { statTable } from './ItemView';
import { patternText, setText } from './PatternInfo';
import { materialRarity, materialsGrid } from './MaterialsGrid';

type Tab = 'buy' | 'sell' | 'blueprints' | 'post';
type Filter = 'all' | 'gear' | 'materials' | 'potions';

const BLURB: Record<string, string> = {
  healing_salve: 'Restores health. Drink it with key 5.',
  stamina_tonic: 'Restores stamina. Drink it with key 6.',
  binding_flux: 'Buffer material for every forge recipe.',
};

export class MerchantPanel {
  readonly el = h('div', { class: 'overlay', role: 'dialog', 'aria-label': 'Merchant' });
  private tab: Tab = 'buy';
  private filter: Filter = 'all';
  /** How many of each material the Sell tab would sell (typed by the player). */
  private sellQty = new Map<string, number>();
  private busy = false;

  constructor(
    private session: Session,
    private onClose: () => void,
    /** Asks the authority to buy (server for accounts, this browser for guests). */
    private onBuy: (stockId: string, qty: number) => Promise<unknown>,
    /** Sell a found blueprint scroll at its worth (AF-022). */
    private onSellScroll: (scrollId: string) => Promise<unknown> = async () => {},
    /** Buy one of today's found blueprints (AF-025). */
    private onBuyBlueprint: (offer: number) => Promise<unknown> = async () => {},
    /** The trading post (docs/trading-post.md): a tab, when there is a world server. */
    private post: { el: HTMLElement; render(): void } | null = null,
    /** Sell some of a material to Bram (playtest 3 Dec). */
    private onSellMaterial: (material: string, qty: number) => Promise<unknown> = async () => {},
  ) {
    this.render();
  }

  /** Run a request, then redraw (one at a time, so a double click doesn't buy twice). */
  private run(p: () => Promise<unknown>): void {
    if (this.busy) return;
    this.busy = true;
    void p().finally(() => {
      this.busy = false;
      this.render();
    });
  }

  render(): void {
    clear(this.el);
    const inv = this.session.inventory;
    const st = this.session.standing('bram');
    // The standing as a track: each standing a pip, the bar filling toward the next.
    const into = st.next ? (st.points - REPUTATION_TIERS[st.tier].at) / (st.next.at - REPUTATION_TIERS[st.tier].at) : 1;
    const track = h(
      'div',
      { class: 'bram-track', title: 'Buying from Bram and selling him materials and blueprints raises your standing. Each standing puts better goods on your shelves; from Known he keeps a blueprint aside for you each day, two from Trusted.' },
      ...REPUTATION_TIERS.map((t, i) => h('div', { class: `bram-pip ${i <= st.tier ? 'on' : ''} ${i === st.tier ? 'now' : ''}` }, h('span', null, t.name))),
      h('div', { class: 'bram-track-bar' }, h('div', { style: `width:${((st.tier + Math.min(1, into)) / (REPUTATION_TIERS.length - 1)) * 100}%` })),
    );
    const head = h(
      'div',
      { class: 'bram-head' },
      h('div', { class: 'bram-crest' }, icon('coin')),
      h(
        'div',
        { class: 'bram-title' },
        h('h2', null, 'Bram’s Frontier Goods'),
        h('div', { class: 'small muted' }, '"Honest steel at an honest price. Trade with me a while and I’ll show you the good shelf."'),
        h(
          'div',
          { class: 'small', 'data-testid': 'bram-standing' },
          'Your standing with Bram: ',
          h('b', null, st.name),
          h('span', { class: 'muted' }, st.next ? ` · ${st.points} of ${st.next.at} for ${st.next.name}` : ` · ${st.points}`),
        ),
        track,
      ),
      h('div', { class: 'bram-coins', 'data-testid': 'bram-coins' }, icon('coin'), h('b', null, String(inv.coins)), h('span', { class: 'small muted' }, 'coins')),
      h('button', { class: 'close-x bram-close', 'aria-label': 'Close', title: 'Close (Esc)', onclick: this.onClose }, '✕'),
    );
    const tabBtn = (id: Tab, label: string) => h('button', { class: `bram-tab ${this.tab === id ? 'on' : ''}`, role: 'tab', 'aria-selected': String(this.tab === id), 'data-testid': `merchant-tab-${id === 'buy' ? 'goods' : id}`, onclick: () => ((this.tab = id), this.render()) }, label);
    const tabs = h('div', { class: 'bram-tabs', role: 'tablist' }, tabBtn('buy', 'Buy'), tabBtn('sell', 'Sell'), tabBtn('blueprints', 'Blueprints'), this.post ? tabBtn('post', 'Trading post') : null);
    const body = h('div', { class: 'bram-body' });
    if (this.tab === 'buy') body.append(this.renderBuy());
    else if (this.tab === 'sell') body.append(this.renderSell());
    else if (this.tab === 'blueprints') body.append(this.renderBlueprints());
    else if (this.post) {
      this.post.render();
      body.append(this.post.el);
    }
    this.el.append(h('div', { class: 'panel bram', role: 'document' }, head, tabs, body));
  }

  // ---------------- Buy ----------------
  private kindOf(e: StockEntry): Filter {
    if (e.kind === 'item') return 'gear';
    return MATERIALS[e.materialId as MaterialId]?.kind === 'consumable' ? 'potions' : 'materials';
  }

  private card(e: ShelfEntry, locked: boolean): HTMLElement {
    const inv = this.session.inventory;
    const coins = inv.coins;
    const preview = e.kind === 'item' ? merchantPreview(e) : null;
    const eq = preview ? this.session.equipped() : null;
    const pic = preview ? thumb({ item: preview }, 'bram-pic', e.name) : thumb({ material: e.materialId! }, 'bram-pic', e.name);
    const rar = e.kind === 'material' ? materialRarity(e.materialId!) : 'common';
    const owned = e.kind === 'material' ? materialTotal(inv, e.materialId!) : null;
    const buyButtons = locked
      ? [h('span', { class: 'tag dim' }, icon('lock'), ` ${REPUTATION_TIERS[e.tier].name}`)]
      : e.kind === 'item'
        ? [h('button', { class: 'btn primary small', 'data-buy': e.id, disabled: coins < e.price || this.busy, onclick: () => this.run(() => this.onBuy(e.id, 1)) }, 'Buy')]
        : [1, 5, 10].map((n) => h('button', { class: 'btn small', 'data-buy': `${e.id}x${n}`, disabled: coins < e.price * n || this.busy, onclick: () => this.run(() => this.onBuy(e.id, n)) }, `×${n}`));
    return h(
      'div',
      { class: `bram-card ${locked ? 'locked' : ''}`, 'data-stock': e.id, style: `--rar:${RARITY_COLORS[rar]}` },
      h('div', { class: 'bram-card-pic' }, pic, e.tier > 0 && !locked ? h('span', { class: 'bram-new', title: `On your shelves from ${REPUTATION_TIERS[e.tier].name}` }, REPUTATION_TIERS[e.tier].name) : null),
      h('div', { class: 'bram-card-name' }, e.name),
      h(
        'div',
        { class: 'small muted bram-card-sub' },
        preview
          ? `${preview.result.defense !== undefined ? `${Math.round(preview.result.defense)} defense` : `${Math.round(preview.result.damage)} damage`} · rating ${Math.round(preview.result.rating)}`
          : (BLURB[e.materialId!] ?? `${RARITY_LABEL[rar]} · market grade q ${Math.round((e.quality ?? 0.5) * 100)}%`),
        owned !== null ? ` · owned ${owned}` : null,
      ),
      preview && !locked ? h('details', { class: 'bram-stats' }, h('summary', { class: 'small' }, 'Stats'), statTable(preview, eq, eq ? `vs ${itemDisplayName(eq).split(' ').slice(-1)[0]}` : '')) : null,
      h('div', { class: 'bram-card-foot' }, h('span', { class: 'ember mono' }, `${e.price} c${e.kind === 'material' ? ' each' : ''}`), h('span', { class: 'spacer' }), ...buyButtons),
    );
  }

  private renderBuy(): HTMLElement {
    const shelves = this.session.shelves();
    const next = bramNextShelf(this.session.standing('bram').tier);
    const keep = (e: StockEntry) => this.filter === 'all' || this.kindOf(e) === this.filter;
    const chip = (id: Filter, label: string) => h('button', { class: `wb-filter ${this.filter === id ? 'on' : ''}`, 'data-filter': id, onclick: () => ((this.filter = id), this.render()) }, label);
    const wrap = h('div', { class: 'bram-buy' });
    wrap.append(
      h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap' }, chip('all', 'All'), chip('gear', 'Gear'), chip('materials', 'Materials'), chip('potions', 'Potions'), h('span', { class: 'spacer' }), h('span', { class: 'small muted' }, 'Shop gear is made plainly (Common, mastery 0): what you forge yourself is better.')),
      h('div', { class: 'bram-grid', 'data-testid': 'bram-shelves' }, ...shelves.filter(keep).map((e) => this.card(e, false))),
    );
    const locked = next.filter(keep);
    if (locked.length)
      wrap.append(
        h('div', { class: 'bram-next' }, icon('lock'), ` At ${REPUTATION_TIERS[next[0].tier].name}, Bram puts these on your shelves:`),
        h('div', { class: 'bram-grid', 'data-testid': 'bram-next-shelf' }, ...locked.map((e) => this.card(e, true))),
      );
    return wrap;
  }

  // ---------------- Sell ----------------
  private renderSell(): HTMLElement {
    const inv = this.session.inventory;
    const wrap = h('div', { class: 'bram-sell' });
    wrap.append(h('div', { class: 'small muted' }, '"I’ll take what you gather, at a fair trader’s price. Better quality, better coin." He takes your worst lots first, so the best stay with you.'));
    wrap.append(
      materialsGrid(inv, {
        testid: 'bram-mat',
        empty: 'Nothing to sell yet: gather ore, timber, herbs and hides along the trails.',
        action: (id, total) => {
          if (BRAM_WONT_BUY.has(id)) return h('div', { class: 'small dim' }, 'He sells this');
          const want = Math.max(1, Math.min(total, this.sellQty.get(id) ?? total));
          const quote = quoteMaterialSale(inv, id, want);
          const qty = h('input', { class: 'bram-qty', type: 'number', min: '1', max: String(total), value: String(want), 'aria-label': `How many ${materialName(id)}`, 'data-testid': `sell-qty-${id}` }) as HTMLInputElement;
          qty.addEventListener('change', () => (this.sellQty.set(id, Math.max(1, Math.min(total, Math.floor(Number(qty.value) || 1)))), this.render()));
          return h(
            'div',
            { class: 'bram-sell-row' },
            qty,
            h(
              'button',
              { class: 'btn small primary', 'data-testid': `sell-mat-${id}`, disabled: !quote || this.busy, title: `${materialBuyPrice(id, 0.5)} c each at quality 50%; more for better quality.`, onclick: () => this.run(() => this.onSellMaterial(id, want)) },
              quote ? `Sell · ${quote.coins} c` : 'Sell',
            ),
          );
        },
      }),
    );
    // Found blueprints: Bram buys scrolls at their worth (learned ones stay learned).
    const scrolls = Object.entries(inv.scrolls ?? {});
    if (scrolls.length) {
      const sell = h('div', { class: 'bram-section', 'data-testid': 'sell-scrolls' }, h('h3', null, 'Blueprints'), h('div', { class: 'small muted' }, '"Good plans fetch a fair price." Selling a scroll keeps what you learned from it.'));
      for (const [id, bp] of scrolls) {
        const known = !!inv.learned?.[bp.id];
        sell.append(
          h(
            'div',
            { class: 'bram-line' },
            thumb({ scroll: bp }, 'thumb', bp.name),
            h('div', null, h('div', { style: `color:${RARITY_COLORS[bp.rarity]}` }, bp.name), h('div', { class: 'small muted' }, `${RARITY_LABEL[bp.rarity]}${known ? ' · learned' : ''}`)),
            h('span', { class: 'spacer' }),
            h('button', { class: 'btn small', 'data-testid': `sell-${id}`, disabled: this.busy, onclick: () => this.run(() => this.onSellScroll(id)) }, `Sell · ${bp.worth} c`),
          ),
        );
      }
      wrap.append(sell);
    }
    return wrap;
  }

  // ---------------- Blueprints ----------------
  private renderBlueprints(): HTMLElement {
    const offers = this.session.blueprintOffers();
    const coins = this.session.inventory.coins;
    const st = this.session.standing('bram');
    const shop = h('div', { class: 'bram-section', 'data-testid': 'blueprint-offers' }, h('h3', null, 'Blueprints for sale'), h('div', { class: 'small muted' }, '"Plans from travellers on the trail. New ones every day, the same for everyone, and only so many copies."'));
    offers.forEach((o, i) => {
      const out = o.shared && o.left === 0 && !o.sold;
      const known = !!this.session.inventory.learned?.[o.bp.id];
      // What the blueprint makes, so a buyer can judge it before paying (the same range a scroll shows).
      const est = estimateStats(o.bp.piece, o.bp.requirement.level, o.bp.rarity);
      shop.append(
        h(
          'div',
          { class: `bram-line ${o.shared ? '' : 'kept'}` },
          thumb({ scroll: o.bp }, 'thumb-lg', o.bp.name),
          h(
            'div',
            { style: 'display:grid;gap:3px' },
            o.shared ? null : h('div', { class: 'small good' }, `"Kept this one aside for you." (${st.name})`),
            h('div', { style: `color:${RARITY_COLORS[o.bp.rarity]};font-weight:600` }, o.bp.name),
            h('div', { class: 'small muted' }, `${RARITY_LABEL[o.bp.rarity]} · needs ${o.bp.requirement.branch === 'crafting' ? 'Crafting' : 'Smithing'} ${o.bp.requirement.level}${known ? ' · learned' : ''}`),
            est ? h('div', { class: 'small muted', 'data-testid': `shop-estimate-${i}`, title: `From the worst craft to the best at level ${est.level}, before rarity affixes and perks. Higher skill makes more.` }, `Estimated ${est.low}–${est.high} ${est.stat}`) : null,
            patternText(o.bp) ? h('div', { class: 'small muted' }, patternText(o.bp)) : null,
            o.bp.set ? h('div', { class: 'small muted' }, `One piece of the ${o.bp.set.name} set${setText(o.bp.set.id) ? `. ${setText(o.bp.set.id)}` : ''}`) : null,
            o.shared && o.left !== null ? h('span', { class: `small ${o.left ? 'muted' : 'bad'}`, 'data-testid': `blueprint-left-${i}` }, o.left ? `${o.left} left` : 'sold out') : null,
          ),
          h('span', { class: 'spacer' }),
          h('button', { class: 'btn small primary', 'data-testid': `buy-blueprint-${i}`, disabled: o.sold || out || coins < o.price || this.busy, onclick: () => this.run(() => this.onBuyBlueprint(i)) }, o.sold ? 'Bought' : out ? 'Sold out' : `Buy · ${o.price} c`),
        ),
      );
    });
    if (st.tier < 1) shop.append(h('div', { class: 'small muted', style: 'margin-top:8px' }, icon('lock'), ' At Known, Bram keeps a blueprint aside for you each day; at Trusted, two.'));
    return shop;
  }
}
