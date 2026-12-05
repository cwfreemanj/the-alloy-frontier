/**
 * Trading (docs/trading.md): the request question (Y/N), the /trade command, and the trade window. The server keeps the
 * trade; this shows what it says and sends what the player changes.
 *
 * The window: your bag on the left, as tiles; the two offers in the middle, as rows, so what's being agreed to is read and
 * not guessed at; the chosen thing's details on the right, with how many to put in and the button that does it.
 */
import { TRADE_LIMITS, type MarketGoods } from '@alloy/session';
import { lotName, slotOf, type InventoryState } from '@alloy/crafting';
import type { TradeOp, TradeSide, TradeView, WorldServerMsg } from '@alloy/protocol';
import { RARITY_LABEL, itemDisplayName, materialName, type Rarity } from '@alloy/item-gen';
import { RARITY_COLORS } from '../entities/Weapons';
import { clear, h } from './dom';
import { blueprintTip, gearTip, itemArt, materialRarity, materialTip, pct } from './GearDetails';
import { icon } from './icons';
import { thumb } from './ItemThumbs';
import type { Prompts } from './Prompts';
import { Well, count, kindBar, shelf, tile } from './Tiles';
import { hideTip, tip } from './Tip';
import { goodsCard } from './TradingPost';

export interface TradeHooks {
  send(op: TradeOp): boolean;
  prompts: Prompts;
  /** This player's inventory (to pick what to offer). */
  inventory(): InventoryState;
  /** Show the window (a menu: the mouse is freed). */
  show(el: HTMLElement): void;
  /** Close the window (the server closed the trade). */
  hide(): void;
  system(text: string): void;
}

type Show = 'all' | 'gear' | 'blueprints' | 'materials';
/** Something in the window: mine (in the bag or offered, by its id there) or theirs (by its place in their offer). */
type Thing = { id: string; goods: MarketGoods; where: 'bag' | 'mine' | 'theirs' };

export class TradeUI {
  readonly el = h('div', { class: 'cs cs-over', role: 'dialog', 'aria-label': 'Trade', 'data-testid': 'trade' });
  view: TradeView | null = null;
  private show: Show = 'all';
  private chosen: string | null = null;
  private readonly well = new Well();
  /**
   * Amounts typed for each material lot, kept across redraws: the window redraws whenever the other player changes
   * their offer, which would otherwise reset a half-typed amount to the whole lot.
   */
  private typed = new Map<string, string>();

  constructor(private hooks: TradeHooks) {}

  receive(m: Extract<WorldServerMsg, { t: 'trade' | 'tradeRequest' }>): void {
    if (m.t === 'tradeRequest') {
      this.hooks.prompts.ask({
        key: `trade:${m.from}`,
        text: h('span', null, h('b', null, m.name), ' wants to trade.'),
        yesLabel: 'Trade',
        noLabel: 'Decline',
        until: performance.now() + TRADE_LIMITS.requestMs,
        testid: 'trade-request',
        yes: () => this.hooks.send({ op: 'accept', from: m.from }),
        no: () => this.hooks.send({ op: 'decline', from: m.from }),
      });
      this.hooks.system(`${m.name} wants to trade. Press Y to trade or N to decline.`);
      return;
    }
    const was = this.view;
    this.view = m.trade;
    if (!was || !m.trade) this.forget();
    if (!m.trade) {
      // The trade is over (cancelled or declined by either side, or done): the window goes, whatever else is open.
      this.hooks.hide();
      return;
    }
    this.hooks.prompts.drop(`trade:${m.trade.them.id}`);
    this.render();
    if (!was) this.hooks.show(this.el);
  }

  private forget(): void {
    this.typed.clear();
    this.chosen = null;
    this.show = 'all';
    this.well.reset();
    hideTip();
  }

  /** The window was closed by the player (Esc, ✕): cancel the trade. */
  closedByPlayer(): void {
    if (this.view) this.hooks.send({ op: 'cancel' });
  }

  /**
   * Cancel from the window (its Cancel or ✕): close it here at once rather than waiting for the server's answer, so it
   * can't be left up if that answer never comes (playtest 3 Dec: the box stayed after the other player declined).
   */
  private cancel(): void {
    const had = this.view;
    this.view = null;
    this.forget();
    if (had) this.hooks.send({ op: 'cancel' });
    this.hooks.hide();
  }

  /** /trade Name. Returns false if the command isn't one of these. */
  command(cmd: string, arg: string): boolean {
    if (cmd !== 'trade') return false;
    if (!arg.trim()) this.hooks.system('Trade with whom? Stand near them and type /trade Name.');
    else if (!this.hooks.send({ op: 'request', name: arg.trim() })) this.hooks.system('Trading needs the world server, and you are playing offline.');
    return true;
  }

  private offer(change: (o: { items: string[]; scrolls: string[]; coins: number; mats: Array<{ lot: string; n: number }> }) => void): void {
    if (!this.view) return;
    const o = { items: [...this.view.me.offer.items], scrolls: [...this.view.me.offer.scrolls], coins: this.view.me.offer.coins, mats: (this.view.me.offer.mats ?? []).map((m) => ({ ...m })) };
    change(o);
    this.hooks.send({ op: 'offer', ...o });
  }

  // ---------------------------------------------------------------- what there is

  /** A side's offer as things, each with its id in the giver's bag (mine) or its place in the offer (theirs). */
  private offered(s: TradeSide, where: 'mine' | 'theirs'): Thing[] {
    const id = (kind: string, i: number, own: string | undefined) => (where === 'mine' ? (own ?? '') : `theirs-${kind}-${i}`);
    return [
      ...s.goods.items.map((item, i): Thing => ({ id: id('item', i, item.itemId), goods: { kind: 'item', item }, where })),
      ...s.goods.scrolls.map((bp, i): Thing => ({ id: id('scroll', i, s.offer.scrolls[i]), goods: { kind: 'scroll', bp }, where })),
      ...(s.goods.mats ?? []).map((m, i): Thing => ({ id: id('mat', i, s.offer.mats?.[i]?.lot), goods: { kind: 'material', ...m }, where })),
    ];
  }

  /** What could still be put in: not what's worn, broken or already offered. */
  private bag(v: TradeView): Thing[] {
    const inv = this.hooks.inventory();
    const taken = new Set([...v.me.offer.items, ...v.me.offer.scrolls, ...(v.me.offer.mats ?? []).map((m) => m.lot)]);
    return [
      ...inv.itemOrder.flatMap((id): Thing[] => {
        const item = inv.items[id];
        return item && !taken.has(id) && !slotOf(inv, id) && !inv.wear?.[id]?.broken ? [{ id, goods: { kind: 'item', item }, where: 'bag' }] : [];
      }),
      ...Object.entries(inv.scrolls ?? {}).flatMap(([id, bp]): Thing[] => (taken.has(id) ? [] : [{ id, goods: { kind: 'scroll', bp }, where: 'bag' }])),
      ...inv.lots.flatMap((l): Thing[] => (l.quantity > 0 && !taken.has(l.lotId) ? [{ id: l.lotId, goods: { kind: 'material', materialId: l.materialId, quantity: l.quantity, quality: l.quality, traits: l.traits }, where: 'bag' }] : [])),
    ];
  }

  private full(v: TradeView, t: Thing): boolean {
    const o = v.me.offer;
    return t.goods.kind === 'item' ? o.items.length >= TRADE_LIMITS.maxItems : t.goods.kind === 'scroll' ? o.scrolls.length >= TRADE_LIMITS.maxScrolls : (o.mats ?? []).length >= TRADE_LIMITS.maxMats;
  }

  private add(t: Thing): void {
    if (!this.view || this.full(this.view, t)) return;
    const g = t.goods;
    this.offer((o) => {
      if (g.kind === 'item') o.items.push(t.id);
      else if (g.kind === 'scroll') o.scrolls.push(t.id);
      else o.mats.push({ lot: t.id, n: Math.max(1, Math.min(g.quantity, Math.floor(Number(this.typed.get(t.id))) || g.quantity)) });
    });
  }

  private remove(t: Thing): void {
    this.offer((o) => {
      o.items = o.items.filter((x) => x !== t.id);
      o.scrolls = o.scrolls.filter((x) => x !== t.id);
      o.mats = o.mats.filter((x) => x.lot !== t.id);
    });
  }

  // ---------------------------------------------------------------- the window

  private static look(g: MarketGoods): { rarity: Rarity; art: () => HTMLElement; name: string; sub: string; tip: () => Node } {
    if (g.kind === 'item') return { rarity: g.item.result.rarity, art: () => itemArt(g.item), name: itemDisplayName(g.item), sub: `${RARITY_LABEL[g.item.result.rarity]} · rating ${Math.round(g.item.result.rating)}`, tip: () => gearTip(g.item, null) };
    if (g.kind === 'scroll') return { rarity: g.bp.rarity, art: () => thumb({ scroll: g.bp }, 'bag-art', g.bp.name), name: g.bp.name, sub: `${RARITY_LABEL[g.bp.rarity]} blueprint`, tip: () => blueprintTip(g.bp) };
    return { rarity: materialRarity(g.materialId), art: () => thumb({ material: g.materialId }, 'bag-art', materialName(g.materialId)), name: `${g.quantity} × ${lotName(g)}`, sub: `${pct(g.quality)} quality`, tip: () => materialTip(g.materialId, g.quality) };
  }

  private render(): void {
    const v = this.view;
    if (!v) return;
    // A redraw while an amount is being typed (the other player changed something) keeps the caret where it was.
    const typing = document.activeElement instanceof HTMLInputElement && this.el.contains(document.activeElement) ? document.activeElement.dataset.testid : undefined;
    clear(this.el);
    hideTip();
    const bag = this.bag(v);
    const mine = this.offered(v.me, 'mine');
    const theirs = this.offered(v.them, 'theirs');
    const all = [...theirs, ...mine, ...bag];
    const now = all.find((t) => t.id === this.chosen) ?? theirs[0] ?? bag[0] ?? mine[0] ?? null;
    const kind = (t: Thing): Show => (t.goods.kind === 'item' ? 'gear' : t.goods.kind === 'scroll' ? 'blueprints' : 'materials');
    const of = (k: Show) => bag.filter((t) => k === 'all' || kind(t) === k);
    const bar = kindBar(
      (
        [
          ['all', 'grid', 'All'],
          ['gear', 'weapon', 'Gear'],
          ['blueprints', 'scroll', 'Blueprints'],
          ['materials', 'ore', 'Materials'],
        ] as const
      ).map(([id, ic, label]) => ({ id, icon: ic, label, n: of(id).length, attrs: { 'data-filter': id } })),
      this.show,
      (id) => ((this.show = id as Show), this.well.reset(), this.render()),
      true,
    );
    const inBag = (t: Thing) => {
      const l = TradeUI.look(t.goods);
      return tile({
        rarity: l.rarity,
        art: l.art(),
        label: `${l.name}, ${l.sub}`,
        tip: l.tip,
        on: t === now,
        attrs: { 'data-testid': `trade-pick-${t.id}` },
        marks: [t.goods.kind === 'item' ? count(t.goods.item.result.rating) : t.goods.kind === 'material' ? count(t.goods.quantity) : null],
        pick: () => ((this.chosen = t.id), this.render()),
        twice: () => this.add(t),
      });
    };
    const well = this.well.el({ class: 'small-tiles', 'data-testid': 'trade-bag' }, shelf(null, of(this.show).map(inBag), 'Nothing to put in. What you wear and what’s broken stay with you.'));
    this.el.append(
      h(
        'div',
        { class: 'trade', role: 'document' },
        h(
          'header',
          { class: 'trade-head' },
          icon('users'),
          h('h2', { class: 'st-name' }, `Trade with ${v.them.name}`),
          tip(h('span', { class: 'trade-how', tabindex: '0', 'aria-label': 'How it works' }, icon('info')), 'You both accept to trade. Any change to either offer takes both accepts back.'),
          h('span', { class: 'spacer' }),
          tip(h('button', { class: 'cs-close', 'aria-label': 'Close', onclick: () => this.cancel() }, icon('close')), 'Cancel the trade'),
        ),
        h(
          'div',
          { class: 'trade-cols' },
          h('section', { class: 'cs-panel bag' }, bar, well),
          h('div', { class: 'trade-offers' }, this.side(v.them, theirs, now, false), this.side(v.me, mine, now, true)),
          now ? this.card(v, now) : h('section', { class: 'cs-panel bag-card' }),
        ),
      ),
    );
    if (typing) this.el.querySelector<HTMLInputElement>(`[data-testid="${typing}"]`)?.focus();
  }

  /** One player's side: what they put in, their coins, and whether they've accepted. */
  private side(s: TradeSide, things: Thing[], now: Thing | null, me: boolean): HTMLElement {
    const inv = this.hooks.inventory();
    const row = (t: Thing) => {
      const l = TradeUI.look(t.goods);
      return h(
        'div',
        { class: 'offer-row' },
        tip(
          h(
            'button',
            { class: `rc-row ${t === now ? 'selected' : ''}`, 'aria-pressed': String(t === now), style: `--rar:${RARITY_COLORS[l.rarity]}`, onclick: () => ((this.chosen = t.id), this.render()) },
            h('span', { class: 'rc-pic' }, l.art()),
            h('span', { class: 'rc-main' }, h('b', { class: 'rc-name' }, l.name), h('span', { class: 'lot-sub' }, l.sub)),
          ),
          l.tip,
        ),
        me ? tip(h('button', { class: 'cs-btn bag-icon', 'aria-label': `Take back ${l.name}`, 'data-testid': `trade-remove-${t.id}`, onclick: () => this.remove(t) }, icon('close')), 'Take it back') : null,
      );
    };
    const coins = me
      ? h(
          'label',
          { class: 'amount-box', title: `You have ${inv.coins}` },
          icon('coins'),
          h('input', {
            type: 'number',
            min: '0',
            max: String(inv.coins),
            value: this.typed.get('coins') ?? String(s.offer.coins),
            'aria-label': 'Coins to give',
            'data-testid': 'trade-coins',
            oninput: (e: Event) => this.typed.set('coins', (e.target as HTMLInputElement).value),
            onchange: (e: Event) => {
              this.typed.delete('coins');
              const n = Math.max(0, Math.min(inv.coins, Math.floor(Number((e.target as HTMLInputElement).value) || 0)));
              this.offer((o) => (o.coins = n));
            },
          }),
          h('span', { class: 'cs-note' }, `of ${inv.coins.toLocaleString('en-US')}`),
        )
      : h('span', { class: `offer-coins ${s.offer.coins ? 'some' : ''}`, 'data-testid': 'trade-their-coins' }, icon('coins'), s.offer.coins.toLocaleString('en-US'));
    return h(
      'section',
      { class: `cs-panel offer ${s.accepted ? 'accepted' : ''}`, 'data-testid': me ? 'trade-mine' : 'trade-theirs' },
      h(
        'header',
        null,
        h('h3', { class: 'prof-h' }, me ? 'You give' : 'You get'),
        h('span', { class: 'spacer' }),
        h('span', { class: `offer-status ${s.accepted ? 'good' : 'muted'}`, 'data-testid': me ? 'trade-me-status' : 'trade-them-status' }, s.accepted ? icon('check') : null, s.accepted ? `${me ? 'You' : s.name} accepted` : me ? 'You: not yet' : `${s.name}: not yet`),
      ),
      h('div', { class: 'bag-well rc-list' }, ...things.map(row), things.length ? null : h('div', { class: 'cs-note' }, me ? 'Choose something from your bag.' : 'Nothing yet.')),
      h(
        'footer',
        null,
        coins,
        h('span', { class: 'spacer' }),
        me ? h('button', { class: 'cs-btn', 'data-testid': 'trade-cancel', onclick: () => this.cancel() }, 'Cancel') : null,
        me ? h('button', { class: 'cs-btn primary', 'data-testid': 'trade-accept', disabled: s.accepted, onclick: () => this.hooks.send({ op: 'confirm', v: this.view!.v }) }, s.accepted ? 'Accepted' : 'Accept trade') : null,
      ),
    );
  }

  private card(v: TradeView, t: Thing): HTMLElement {
    const g = t.goods;
    const foot: Array<Node | null> = [];
    if (t.where === 'bag') {
      const full = this.full(v, t);
      if (full) foot.push(h('span', { class: 'bad foot-why' }, 'That’s as much as one trade holds'));
      if (g.kind === 'material') {
        const amount = h('input', { type: 'number', min: '1', max: String(g.quantity), value: this.typed.get(t.id) ?? String(g.quantity), 'aria-label': 'How many', 'data-testid': `trade-amount-${t.id}`, oninput: () => this.typed.set(t.id, amount.value) }) as HTMLInputElement;
        foot.push(h('label', { class: 'amount-box' }, icon('box'), amount));
      }
      foot.push(h('button', { class: 'cs-btn primary bag-main', 'data-testid': `trade-add-${t.id}`, disabled: full, onclick: () => this.add(t) }, 'Put it in'));
    } else if (t.where === 'mine') foot.push(h('button', { class: 'cs-btn bag-main', onclick: () => this.remove(t) }, 'Take it back'));
    return goodsCard('trade-card', g, this.hooks.inventory(), foot);
  }
}
