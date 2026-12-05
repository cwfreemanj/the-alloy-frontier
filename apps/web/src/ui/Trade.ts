/**
 * Trading (docs/trading.md): the request question (Y/N), the /trade command, and the trade window. The
 * server keeps the trade; this shows what it says and sends what the player changes.
 */
import { TRADE_LIMITS } from '@alloy/session';
import { lotName, slotOf } from '@alloy/crafting';
import type { TradeOp, TradeView, WorldServerMsg } from '@alloy/protocol';
import { RARITY_LABEL, itemDisplayName, materialName, type GeneratedBlueprint, type ItemInstance, type MaterialId } from '@alloy/item-gen';
import type { InventoryState } from '@alloy/crafting';
import { RARITY_COLORS } from '../entities/Weapons';
import { clear, h } from './dom';
import { thumb } from './ItemThumbs';
import { panelHead } from './Panels';
import type { Prompts } from './Prompts';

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

export class TradeUI {
  readonly el = h('div', { class: 'overlay', role: 'dialog', 'aria-label': 'Trade', 'data-testid': 'trade' });
  view: TradeView | null = null;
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
    if (!was || !m.trade) this.typed.clear();
    if (!m.trade) {
      // The trade is over (cancelled or declined by either side, or done): the window goes, whatever else is open.
      this.hooks.hide();
      return;
    }
    this.hooks.prompts.drop(`trade:${m.trade.them.id}`);
    this.render();
    if (!was) this.hooks.show(this.el);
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
    this.typed.clear();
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

  private render(): void {
    const v = this.view;
    if (!v) return;
    clear(this.el);
    const inv = this.hooks.inventory();
    const itemRow = (it: ItemInstance, action?: { label: string; testid: string; run: () => void }) =>
      h(
        'div',
        { class: 'trade-row', title: it.result.affixes.map((a) => `${a.name}: ${a.description}`).join('\n') },
        thumb({ item: it }, 'thumb trade-pic', itemDisplayName(it)),
        h('span', { style: `color:${RARITY_COLORS[it.result.rarity]}` }, itemDisplayName(it)),
        h('span', { class: 'small muted' }, ` ${RARITY_LABEL[it.result.rarity]} · rating ${Math.round(it.result.rating)}`),
        h('span', { class: 'spacer' }),
        action ? h('button', { class: 'party-btn', 'data-testid': action.testid, onclick: action.run }, action.label) : null,
      );
    const scrollRow = (bp: GeneratedBlueprint, action?: { label: string; testid: string; run: () => void }) =>
      h(
        'div',
        { class: 'trade-row', title: bp.lore },
        thumb({ scroll: bp }, 'thumb trade-pic', bp.name),
        h('span', { style: `color:${RARITY_COLORS[bp.rarity]}` }, `Blueprint: ${bp.name}`),
        h('span', { class: 'small muted' }, ` ${RARITY_LABEL[bp.rarity]} · worth ${bp.worth}`),
        h('span', { class: 'spacer' }),
        action ? h('button', { class: 'party-btn', 'data-testid': action.testid, onclick: action.run }, action.label) : null,
      );
    const matRow = (m: { materialId: MaterialId; quantity: number; quality: number; traits?: Record<string, number> }, action?: { label: string; testid: string; run: () => void }, amount?: HTMLInputElement) =>
      h(
        'div',
        { class: 'trade-row', title: 'Quality comes from where it was gathered.' },
        thumb({ material: m.materialId }, 'thumb trade-pic', materialName(m.materialId)),
        h('span', null, `${m.quantity} × ${lotName(m)}`),
        h('span', { class: 'small muted' }, ` quality ${Math.round(m.quality * 100)}%`),
        h('span', { class: 'spacer' }),
        amount ?? null,
        action ? h('button', { class: 'party-btn', 'data-testid': action.testid, onclick: action.run }, action.label) : null,
      );

    // What I put in (with Remove), and what I could add from my bag.
    const mine = h(
      'div',
      { class: 'trade-col', 'data-testid': 'trade-mine' },
      h('h4', null, 'You offer'),
      ...v.me.goods.items.map((it) => itemRow(it, { label: 'Remove', testid: `trade-remove-${it.itemId}`, run: () => this.offer((o) => (o.items = o.items.filter((x) => x !== it.itemId))) })),
      ...v.me.offer.scrolls.map((sid, i) => (v.me.goods.scrolls[i] ? scrollRow(v.me.goods.scrolls[i], { label: 'Remove', testid: `trade-remove-${sid}`, run: () => this.offer((o) => (o.scrolls = o.scrolls.filter((x) => x !== sid))) }) : null)),
      ...(v.me.offer.mats ?? []).map((m, i) => (v.me.goods.mats?.[i] ? matRow(v.me.goods.mats[i], { label: 'Remove', testid: `trade-remove-${m.lot}`, run: () => this.offer((o) => (o.mats = o.mats.filter((x) => x.lot !== m.lot))) }) : null)),
      h(
        'div',
        { class: 'trade-row' },
        h('span', null, 'Coins '),
        h('input', {
          class: 'trade-coins',
          type: 'number',
          min: '0',
          max: String(inv.coins),
          value: String(v.me.offer.coins),
          'data-testid': 'trade-coins',
          onchange: (e: Event) => {
            const n = Math.max(0, Math.min(inv.coins, Math.floor(Number((e.target as HTMLInputElement).value) || 0)));
            this.offer((o) => (o.coins = n));
          },
        }),
        h('span', { class: 'small muted' }, ` of ${inv.coins}`),
      ),
    );
    const offered = new Set([...v.me.offer.items, ...v.me.offer.scrolls]);
    const bagItems = inv.itemOrder.map((id) => inv.items[id]).filter((it) => it && !offered.has(it.itemId) && !slotOf(inv, it.itemId) && !inv.wear?.[it.itemId]?.broken);
    const bagScrolls = Object.entries(inv.scrolls ?? {}).filter(([sid]) => !offered.has(sid));
    const full = v.me.offer.items.length >= TRADE_LIMITS.maxItems;
    // Material lots not yet offered: choose how many (all of the lot to start) and Add.
    const offeredLots = new Set((v.me.offer.mats ?? []).map((m) => m.lot));
    const matsFull = (v.me.offer.mats ?? []).length >= TRADE_LIMITS.maxMats;
    const bagLots = inv.lots.filter((l) => l.quantity > 0 && !offeredLots.has(l.lotId));
    const bag = h(
      'div',
      { class: 'trade-bag', 'data-testid': 'trade-bag' },
      h('h4', null, 'Your bag ', h('span', { class: 'small muted' }, '(equipped and broken things stay; choose how many of a material)')),
      bagItems.length || bagScrolls.length || bagLots.length ? null : h('div', { class: 'small muted' }, 'Nothing to trade.'),
      ...bagItems.map((it) => itemRow(it, full ? undefined : { label: 'Add', testid: `trade-add-${it.itemId}`, run: () => this.offer((o) => o.items.push(it.itemId)) })),
      ...bagScrolls.map(([sid, bp]) => scrollRow(bp, v.me.offer.scrolls.length >= TRADE_LIMITS.maxScrolls ? undefined : { label: 'Add', testid: `trade-add-${sid}`, run: () => this.offer((o) => o.scrolls.push(sid)) })),
      ...bagLots.map((l) => {
        const amount = h('input', {
          class: 'trade-coins trade-amount',
          type: 'number',
          min: '1',
          max: String(l.quantity),
          value: this.typed.get(l.lotId) ?? String(l.quantity),
          'data-testid': `trade-amount-${l.lotId}`,
          title: 'How many',
          oninput: () => this.typed.set(l.lotId, amount.value),
        }) as HTMLInputElement;
        const n = () => Math.max(1, Math.min(l.quantity, Math.floor(Number(amount.value) || l.quantity)));
        return matRow(l, matsFull ? undefined : { label: 'Add', testid: `trade-add-${l.lotId}`, run: () => this.offer((o) => o.mats.push({ lot: l.lotId, n: n() })) }, matsFull ? undefined : amount);
      }),
    );
    const theirs = h(
      'div',
      { class: 'trade-col', 'data-testid': 'trade-theirs' },
      h('h4', null, `${v.them.name} offers`),
      ...v.them.goods.items.map((it) => itemRow(it)),
      ...v.them.goods.scrolls.map((bp) => scrollRow(bp)),
      ...(v.them.goods.mats ?? []).map((m) => matRow(m)),
      h('div', { class: 'trade-row' }, `Coins: ${v.them.offer.coins}`),
      v.them.goods.items.length || v.them.goods.scrolls.length || v.them.goods.mats?.length || v.them.offer.coins ? null : h('div', { class: 'small muted' }, 'Nothing yet.'),
    );
    const status = (s: { accepted: boolean; name: string }, you: boolean) => h('span', { class: `tag ${s.accepted ? 'good' : 'dim'}`, 'data-testid': you ? 'trade-me-status' : 'trade-them-status' }, s.accepted ? `${you ? 'You' : s.name}: accepted` : `${you ? 'You' : s.name}: not yet`);
    const foot = h(
      'div',
      { class: 'row', style: 'gap:8px;align-items:center;margin-top:10px' },
      status({ accepted: v.me.accepted, name: v.me.name }, true),
      status({ accepted: v.them.accepted, name: v.them.name }, false),
      h('span', { class: 'spacer' }),
      h('button', { class: 'btn', 'data-testid': 'trade-cancel', onclick: () => this.cancel() }, 'Cancel'),
      h('button', { class: 'btn primary', 'data-testid': 'trade-accept', disabled: v.me.accepted, onclick: () => this.hooks.send({ op: 'confirm', v: v.v }) }, v.me.accepted ? 'Accepted' : 'Accept trade'),
    );
    const body = h(
      'div',
      { class: 'panel-body' },
      h('div', { class: 'small muted', style: 'margin-bottom:8px' }, 'Both players accept to trade. Any change to either offer takes both accepts back.'),
      h('div', { class: 'trade-grid' }, h('div', null, mine, bag), theirs),
      foot,
    );
    this.el.append(h('div', { class: 'panel dialog', style: 'width:min(860px,96vw);max-height:90vh;overflow:auto' }, panelHead(`Trade with ${v.them.name}`, () => this.cancel()), body));
  }
}
