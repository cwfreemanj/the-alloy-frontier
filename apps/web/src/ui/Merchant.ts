/**
 * Bram's shop (playtest 3 Dec: "merchant shops ... individualized to the players and update/advance with better higher tier
 * equipment, resources, blueprints, etc. as you trade with him"; laid out again 4 Dec 2026, docs/menus.md).
 *
 * Every tab is the bag's layout: tiles with a price on the left, and the chosen thing's details on the right with the button
 * that buys or sells it at their foot.
 * - **Buy:** this player's own shelves (session.shelves(): they grow with the standing), and what the next standing puts on
 *   them, shut.
 * - **Sell:** gear (playtest 8 Dec: what its materials fetch, more for rarer pieces; his own at a third of his price),
 *   every material carried, with what he pays (the worst lots go first), and found blueprints. Worn gear, and the last
 *   working tool of a kind, show but can't be sold. A click puts a thing on the sale list or takes it off, "Select all"
 *   and the rarity buttons put many on it at once, and one button sells the list (playtest 8 Dec: "we're not
 *   constantly clicking Sell, Sell, Sell"). Epic and better gear asks once more.
 * - **Blueprints:** the day's shared ones and those kept aside for this player.
 * - **Trading post** (online): the players' market.
 *
 * Buy and Sell keep their names at every window size (playtest 8 Dec: a bare coin icon wasn't found as "Sell").
 *
 * Every sale and purchase is asked of the authority (the server for accounts, this browser for guests).
 */
import { averageQuality, consumableEffect, materialTotal, merchantPreview, slotOf, type StockEntry } from '@alloy/crafting';
import { BRAM_WONT_BUY, MAX_SALE_PICKS, REPUTATION_TIERS, bramNextShelf, gearSaleBlock, gearSalePrice, materialBuyPrice, quoteMaterialSale, sellMany, type SalePick, type ShelfEntry } from '@alloy/session';
import { MATERIALS, RARITY_LABEL, RARITY_ORDER, itemDisplayName, materialName, type GeneratedBlueprint, type ItemInstance, type MaterialId, type Rarity } from '@alloy/item-gen';
import { RARITY_COLORS } from '../entities/Weapons';
import type { Session } from '../state/Session';
import { detailCard, statCell } from './DetailCard';
import { clear, h } from './dom';
import { blueprintBody, blueprintTip, gearEffects, gearStats, gearTip, itemArt, materialBody, materialKind, materialRarity, materialTip, pct, ratingBadge, typeName, wornFor } from './GearDetails';
import { icon } from './icons';
import { tierText } from './ItemView';
import { thumb } from './ItemThumbs';
import { MATERIAL_SHELVES, carriedByKind } from './MaterialsGrid';
import { once, price, stationFrame } from './Station';
import { Well, count, kindBar, mark, shelf, tile } from './Tiles';
import { hideTip, tip, tipBox } from './Tip';

type Tab = 'buy' | 'sell' | 'blueprints' | 'post' | 'chest';
type Show = 'all' | 'gear' | 'materials' | 'potions' | 'blueprints';
type Offer = ReturnType<Session['blueprintOffers']>[number];

/** "Iron Ore (market grade)" is just "Iron Ore" here: its quality is beside it. */
const plain = (name: string): string => name.replace(' (market grade)', '');

export class MerchantPanel {
  readonly el = h('div', { class: 'cs station shop-screen', role: 'dialog', 'aria-label': 'Merchant' });
  private tab: Tab = 'buy';
  /** The kind shown on Buy and on Sell. */
  private show: Record<'buy' | 'sell', Show> = { buy: 'all', sell: 'all' };
  /** What's chosen on Buy (a shelf entry's id) and Blueprints (an offer's place). */
  private chosen: Record<'buy' | 'blueprints', string | null> = { buy: null, blueprints: null };
  /** What's on the sale list: "item:<id>" for a piece, a material's id, a scroll's id (how many of a material: qty). */
  private picked = new Set<string>();
  /** Why the last thing clicked on Sell can't go on the list (worn, the last tool of a kind, he sells it himself). */
  private sellWhy: string | null = null;
  /** How many of each material to buy or sell (typed by the player). */
  private qty = new Map<string, number>();
  private busy = false;
  /** The sale list holds epic-or-better gear, and the Sell button is asking once more. */
  private confirmSale = false;
  private readonly wells = { buy: new Well(), sell: new Well(), blueprints: new Well() };

  constructor(
    private session: Session,
    private onClose: () => void,
    /** Asks the authority to buy (server for accounts, this browser for guests). */
    private onBuy: (stockId: string, qty: number) => Promise<unknown>,
    /** Sell many things to Bram at once (playtest 8 Dec): gear, materials, found blueprint scrolls. */
    private onSellMany: (picks: SalePick[]) => Promise<{ ok: boolean }> = async () => ({ ok: false }),
    /** Buy one of today's found blueprints (AF-025). */
    private onBuyBlueprint: (offer: number) => Promise<unknown> = async () => {},
    /** The trading post (docs/trading-post.md): a tab, when there is a world server. */
    private post: { el: HTMLElement; render(): void } | null = null,
    /** The guild chest he keeps (docs/guilds.md): a tab, for a signed-in guild member on the world server. */
    private chest: { el: HTMLElement; render(): void } | null = null,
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
    hideTip();
    const tabs: Array<{ id: Tab; icon: string; label: string }> = [
      { id: 'buy', icon: 'box', label: 'Buy' },
      { id: 'sell', icon: 'coin', label: 'Sell' },
      { id: 'blueprints', icon: 'scroll', label: 'Blueprints' },
      ...(this.post ? [{ id: 'post' as const, icon: 'users', label: 'Trading post' }] : []),
      ...(this.chest ? [{ id: 'chest' as const, icon: 'box', label: 'Guild chest' }] : []),
    ];
    if (this.tab === 'post') this.post?.render();
    if (this.tab === 'chest') this.chest?.render();
    this.el.append(
      stationFrame(
        {
          icon: 'scales',
          name: 'Bram’s Frontier Goods',
          // Buy and Sell are always named (data-named: the narrow-window rules in the CSS leave them be).
          tabs: tabs.map((t) => ({ ...t, attrs: { 'data-testid': `merchant-tab-${t.id === 'buy' ? 'goods' : t.id}`, 'data-named': t.id === 'buy' || t.id === 'sell' } })),
          open: this.tab,
          onTab: (id) => ((this.tab = id as Tab), this.render()),
          right: [this.standing()],
          coins: this.session.inventory.coins,
          coinsId: 'bram-coins',
          onClose: this.onClose,
        },
        this.tab === 'buy' ? this.renderBuy() : this.tab === 'sell' ? this.renderSell() : this.tab === 'blueprints' ? this.renderBlueprints() : this.tab === 'post' ? this.post!.el : this.chest!.el,
      ),
    );
  }

  /** How Bram counts this player, and how far it is to the next standing. */
  private standing(): HTMLElement {
    const st = this.session.standing('bram');
    const into = st.next ? (st.points - REPUTATION_TIERS[st.tier].at) / (st.next.at - REPUTATION_TIERS[st.tier].at) : 1;
    return tip(
      h('span', { class: 'st-level st-standing', 'data-testid': 'bram-standing', tabindex: '0' }, icon('laurel'), h('b', null, st.name), h('span', { class: 'thin-bar' }, h('span', { style: `width:${Math.round(100 * Math.min(1, into))}%` }))),
      () =>
        tipBox(
          `Bram counts you as ${st.name}`,
          st.next ? `${st.points} of ${st.next.at} for ${st.next.name}` : `${st.points} points: as high as it goes`,
          h('div', { class: 'muted' }, 'Trading with him raises it. Each standing puts better goods on your shelves.'),
          h('div', { class: 'muted' }, 'From Known he keeps a blueprint aside for you each day, two from Trusted.'),
        ),
    );
  }

  private layout(tab: 'buy' | 'sell' | 'blueprints', attrs: Record<string, unknown>, bar: HTMLElement | null | Array<HTMLElement | null>, card: HTMLElement | null, ...shelves: Array<HTMLElement | null>): HTMLElement {
    return h('div', { class: 'cs-cols cs-cols-inv' }, h('section', { class: 'cs-panel bag' }, ...[bar].flat(), this.wells[tab].el(attrs, ...shelves)), card ?? h('section', { class: 'cs-panel bag-card' }));
  }

  private bar(tab: 'buy' | 'sell', tabs: Array<{ id: Show; icon: string; label: string; n: number }>): HTMLElement {
    return kindBar(
      tabs.map((t) => ({ ...t, attrs: { 'data-filter': t.id } })),
      this.show[tab],
      (id) => ((this.show[tab] = id as Show), this.wells[tab].reset(), this.render()),
      false,
    );
  }

  /**
   * A number to type with a step to each side. Typing tells `say`, which puts it on the button beside it: redrawing the
   * screen instead would take the button from under a click that comes straight from the number.
   */
  private amount(id: string, now: number, max: number, label: string, say: (n: number) => void, attrs: Record<string, unknown> = {}): HTMLElement {
    const clamp = (n: number): number => Math.max(1, Math.min(max, Math.floor(n) || 1));
    const input = h('input', { ...attrs, type: 'number', min: '1', max: String(max), value: String(now), 'aria-label': label }) as HTMLInputElement;
    input.addEventListener('input', () => {
      this.qty.set(id, clamp(Number(input.value)));
      say(clamp(Number(input.value)));
    });
    input.addEventListener('change', () => (input.value = String(clamp(Number(input.value)))));
    const step = (d: number, text: string) => h('button', { class: 'cs-btn', 'aria-label': d < 0 ? 'Fewer' : 'More', disabled: d < 0 ? now <= 1 : now >= max, onclick: () => (this.qty.set(id, clamp((this.qty.get(id) ?? now) + d)), this.render()) }, text);
    return h('span', { class: 'amount' }, step(-1, '−'), input, step(1, '+'));
  }
  /** How many is asked for now (`fallback`: until something's typed). */
  private amountOf(id: string, max: number, fallback: number): number {
    return Math.max(1, Math.min(max, this.qty.get(id) ?? fallback));
  }

  // ---------------------------------------------------------------- buy

  private kindOf(e: StockEntry): Show {
    if (e.kind === 'item') return 'gear';
    return MATERIALS[e.materialId as MaterialId]?.kind === 'consumable' ? 'potions' : 'materials';
  }

  private renderBuy(): HTMLElement {
    const inv = this.session.inventory;
    const now = this.session.shelves();
    const next = bramNextShelf(this.session.standing('bram').tier);
    const of = (k: Show) => now.filter((e) => k === 'all' || this.kindOf(e) === k);
    const keep = (e: StockEntry) => this.show.buy === 'all' || this.kindOf(e) === this.show.buy;
    const all = [...now, ...next];
    const chosen = all.find((e) => e.id === this.chosen.buy) ?? now.find(keep) ?? now[0] ?? null;
    const entry = (e: ShelfEntry, shut: boolean) => {
      const it = e.kind === 'item' ? merchantPreview(e) : null;
      const worn = it ? wornFor(inv, it) : null;
      const id = e.materialId as MaterialId;
      return tile({
        rarity: it ? it.result.rarity : materialRarity(id),
        art: it ? itemArt(it) : thumb({ material: id }, 'bag-art', e.name),
        label: `${plain(e.name)}, ${e.price} coins${shut ? `, at ${REPUTATION_TIERS[e.tier].name}` : ''}`,
        tip: () => (it ? gearTip(it, inv) : materialTip(id, e.quality ?? 0.5, shut ? `At ${REPUTATION_TIERS[e.tier].name}` : undefined)),
        on: e === chosen,
        cls: `priced ${shut ? 'shut' : ''} ${inv.coins < e.price ? 'dear' : ''}`,
        attrs: { 'data-stock': e.id },
        marks: [price(e.price), shut ? mark('lock', 'lock') : worn && it!.result.rating > worn.result.rating ? mark('better', 'up') : null, it || shut ? null : count(materialTotal(inv, id))],
        pick: () => ((this.chosen.buy = e.id), this.render()),
      });
    };
    const bar = this.bar('buy', [
      { id: 'all', icon: 'grid', label: 'All', n: now.length },
      { id: 'gear', icon: 'weapon', label: 'Gear', n: of('gear').length },
      { id: 'materials', icon: 'ore', label: 'Materials', n: of('materials').length },
      { id: 'potions', icon: 'flask', label: 'Potions', n: of('potions').length },
    ]);
    const soon = next.filter(keep);
    const groups: Array<[Show, string]> = this.show.buy === 'all' ? [['gear', 'Gear'], ['materials', 'Materials'], ['potions', 'Potions']] : [[this.show.buy, '']];
    return this.layout(
      'buy',
      { 'data-testid': 'bram-shelves' },
      bar,
      chosen ? this.buyCard(chosen, next.includes(chosen)) : null,
      ...groups.map(([k, label]) => shelf(label || null, of(k).map((e) => entry(e, false)), label ? undefined : 'Nothing of that kind on your shelves yet.')),
      soon.length ? h('div', { 'data-testid': 'bram-next-shelf' }, shelf(`At ${REPUTATION_TIERS[next[0].tier].name}`, soon.map((e) => entry(e, true)))) : null,
    );
  }

  private buyCard(e: ShelfEntry, shut: boolean): HTMLElement {
    const inv = this.session.inventory;
    const it: ItemInstance | null = e.kind === 'item' ? merchantPreview(e) : null;
    const id = e.materialId as MaterialId;
    const most = it ? 1 : Math.max(1, Math.min(99, Math.floor(inv.coins / Math.max(1, e.price))));
    const n = it ? 1 : this.amountOf(e.id, most, 1);
    const short = inv.coins < e.price * n;
    const why = shut ? `On your shelves at ${REPUTATION_TIERS[e.tier].name}` : short ? `You need ${(e.price * n).toLocaleString('en-US')} coins` : null;
    const go = h('button', { class: 'cs-btn primary bag-main go', 'data-testid': 'shop-buy', disabled: shut || short || this.busy, onclick: () => this.run(() => this.onBuy(e.id, it ? 1 : this.amountOf(e.id, most, 1))) });
    const say = (k: number): void => go.replaceChildren('Buy', price(e.price * k));
    say(n);
    const foot = [why ? h('span', { class: `${shut ? 'muted' : 'bad'} foot-why` }, why) : null, it || shut ? null : this.amount(e.id, n, most, `How many ${plain(e.name)}`, say, { 'data-testid': 'shop-qty' }), go];
    if (it) {
      const worn = wornFor(inv, it);
      return detailCard('shop-card', it.result.rarity, itemArt(it), plain(e.name), `${typeName(it)} · ${tierText(it)}`, ratingBadge(it, worn), [gearStats(it, worn), gearEffects(it), h('p', { class: 'cs-note bag-flavour' }, 'Made plainly, by the dozen. What you forge yourself is better.')], foot);
    }
    const owned = materialTotal(inv, id);
    return detailCard('shop-card', materialRarity(id), thumb({ material: id }, 'bag-art', materialName(id)), plain(e.name), materialKind(id), tip(h('div', { class: 'bag-rating' }, icon('box'), h('b', null, `×${owned}`)), 'What you carry'), this.goods(id, e.quality ?? 0.5), foot);
  }

  /** A material's body, with what a potion does. */
  private goods(id: MaterialId, quality: number): Array<Node | null> {
    if (MATERIALS[id].kind !== 'consumable') return materialBody(id, quality, this.session.smithMastery);
    const eff = consumableEffect(id as never, quality);
    return [
      h('div', { class: 'bag-stats' }, statCell(eff.heal ? 'health' : 'stamina', eff.heal ? 'Health' : 'Stamina', `+${eff.heal || eff.stamina}`, `Drink it with key ${eff.heal ? 5 : 6}`), statCell('rating', 'Quality', pct(quality), 'Better potions do more. Brew your own for the best.')),
      h('p', { class: 'cs-note bag-flavour' }, MATERIALS[id].description),
    ];
  }

  // ---------------------------------------------------------------- sell

  /** Put a thing on the sale list, or take it off. */
  private toggle(key: string): void {
    if (this.picked.has(key)) this.picked.delete(key);
    else this.picked.add(key);
    this.sellWhy = null;
    this.confirmSale = false;
    this.render();
  }

  /** How many of a material are on the sale list (all of it, until a number's typed). */
  private saleQty(id: string): number {
    const total = materialTotal(this.session.inventory, id as MaterialId);
    return this.amountOf(`sell-${id}`, total, total);
  }

  /** The sale list as picks, in the order the bag shows them: gear, then materials, then scrolls. */
  private salePicks(): SalePick[] {
    const inv = this.session.inventory;
    const keys = [...this.picked];
    return [
      ...inv.itemOrder.filter((id) => this.picked.has(`item:${id}`) && inv.items[id]).map((id) => ({ item: id })),
      ...keys.filter((k) => !k.startsWith('item:') && !inv.scrolls?.[k] && materialTotal(inv, k as MaterialId) > 0).map((k) => ({ mat: k, qty: this.saleQty(k) })),
      ...keys.filter((k) => !!inv.scrolls?.[k]).map((k) => ({ scroll: k })),
    ];
  }

  /** What selling the list would do, in the parts it's sent in (MAX_SALE_PICKS each), as the rules would do it. */
  private salePlan(picks: SalePick[]): { sold: Map<SalePick, number>; kept: Map<SalePick, string>; coins: number } {
    const out = { sold: new Map<SalePick, number>(), kept: new Map<SalePick, string>(), coins: 0 };
    let inv = this.session.inventory;
    for (let i = 0; i < picks.length; i += MAX_SALE_PICKS) {
      const r = sellMany(inv, picks.slice(i, i + MAX_SALE_PICKS));
      inv = r.inventory;
      for (const l of r.sold) (out.sold.set(l.pick, l.coins), (out.coins += l.coins));
      for (const k of r.kept) out.kept.set(k.pick, k.message);
    }
    return out;
  }

  private renderSell(): HTMLElement {
    const inv = this.session.inventory;
    // The plainest first, so the one chosen to begin with isn't the one you'd miss.
    const shelves = carriedByKind(inv).map((s) => ({ ...s, ids: [...s.ids].reverse() }));
    const scrolls = Object.entries(inv.scrolls ?? {});
    const potion = (label: string) => label === MATERIAL_SHELVES[MATERIAL_SHELVES.length - 1].label;
    const shown = shelves.filter((s) => this.show.sell === 'all' || (this.show.sell === 'potions' ? potion(s.label) : this.show.sell === 'materials' && !potion(s.label)));
    const mats = shown.flatMap((s) => s.ids).filter((id) => !BRAM_WONT_BUY.has(id));
    const withScrolls = this.show.sell === 'all' || this.show.sell === 'blueprints';
    // Gear, in the bag's order: what he'll take first, then what's worn and the last tools (shown, so it's clear why not).
    const carried = inv.itemOrder.filter((id) => inv.items[id]);
    const sellable = new Set(carried.filter((id) => !gearSaleBlock(inv, id)));
    const gear = this.show.sell === 'all' || this.show.sell === 'gear' ? [...carried.filter((id) => sellable.has(id)), ...carried.filter((id) => !sellable.has(id))] : [];
    // What's no longer carried (sold, given away) leaves the list; so does what he won't take any more.
    for (const k of [...this.picked]) {
      const there = k.startsWith('item:') ? sellable.has(k.slice(5)) : !!inv.scrolls?.[k] || (materialTotal(inv, k as MaterialId) > 0 && !BRAM_WONT_BUY.has(k));
      if (!there) this.picked.delete(k);
    }
    const picked = (key: string) => (this.picked.has(key) ? mark('picked', 'check') : null);
    const say = (why: string) => () => ((this.sellWhy = why), this.render());
    const gearTile = (id: string) => {
      const it = inv.items[id]!;
      const block = sellable.has(id) ? null : gearSaleBlock(inv, id);
      const coins = gearSalePrice(it);
      return tile({
        rarity: it.result.rarity,
        art: itemArt(it),
        label: `${itemDisplayName(it)}, ${RARITY_LABEL[it.result.rarity]}, ${coins} ${coins === 1 ? 'coin' : 'coins'}${block ? `, ${block.error === 'equipped' ? 'worn' : 'kept'}` : ''}`,
        tip: () => gearTip(it, inv, block ? block.message : `He pays ${coins} ${coins === 1 ? 'coin' : 'coins'}`),
        on: this.picked.has(`item:${id}`),
        cls: `priced ${block ? 'shut' : ''}`,
        // Not aria-disabled: clicking it says why he won't take it. data-blocked says why (equipped, last_tool).
        attrs: { 'data-sell-item': id, 'data-blocked': block?.error },
        marks: [price(coins), slotOf(inv, id) ? mark('worn', 'check') : null, picked(`item:${id}`)],
        pick: block ? say(`${itemDisplayName(it)}: ${block.message}`) : () => this.toggle(`item:${id}`),
      });
    };
    const matTile = (id: MaterialId) => {
      const n = materialTotal(inv, id);
      const wont = BRAM_WONT_BUY.has(id);
      const q = wont ? null : quoteMaterialSale(inv, id, n);
      return tile({
        rarity: materialRarity(id),
        art: thumb({ material: id }, 'bag-art', materialName(id)),
        label: `${materialName(id)}, ${n}${q ? `, ${q.coins} coins for all of it` : ', he sells this himself'}`,
        tip: () => materialTip(id, averageQuality(inv, id), wont ? 'He sells this himself' : `${materialBuyPrice(id, averageQuality(inv, id) ?? 0.5)} coins each`),
        on: this.picked.has(id),
        cls: `priced ${wont ? 'shut' : ''}`,
        attrs: { 'data-sell': id, 'aria-disabled': String(wont) },
        marks: [q ? price(q.coins) : h('span', { class: 'price' }, '—'), count(n), picked(id)],
        pick: wont ? say(`${materialName(id)}: he sells this himself, for a coin.`) : () => this.toggle(id),
      });
    };
    const scrollTile = ([id, bp]: [string, GeneratedBlueprint]) =>
      tile({
        rarity: bp.rarity,
        art: thumb({ scroll: bp }, 'bag-art', bp.name),
        label: `${bp.name}, ${RARITY_LABEL[bp.rarity]} blueprint, ${bp.worth} coins`,
        tip: () => blueprintTip(bp, inv.learned?.[bp.id] ? 'Already learned' : null),
        on: this.picked.has(id),
        cls: 'priced',
        attrs: { 'data-sell': id },
        marks: [price(bp.worth), inv.learned?.[bp.id] ? mark('worn', 'check') : null, picked(id)],
        pick: () => this.toggle(id),
      });
    const kinds = shelves.reduce((n, s) => n + (potion(s.label) ? 0 : s.ids.length), 0);
    const potions = shelves.find((s) => potion(s.label))?.ids.length ?? 0;
    const bar = this.bar('sell', [
      { id: 'all', icon: 'grid', label: 'All', n: carried.length + kinds + potions + scrolls.length },
      { id: 'gear', icon: 'weapon', label: 'Gear', n: carried.length },
      { id: 'materials', icon: 'ore', label: 'Materials', n: kinds },
      { id: 'potions', icon: 'flask', label: 'Potions', n: potions },
      { id: 'blueprints', icon: 'scroll', label: 'Blueprints', n: scrolls.length },
    ]);
    // Everything shown that he'd take, with its rarity: "Select all" and the rarity buttons put these on the list.
    const open: Array<{ key: string; rarity: Rarity }> = [
      ...gear.filter((id) => sellable.has(id)).map((id) => ({ key: `item:${id}`, rarity: inv.items[id]!.result.rarity })),
      ...mats.map((id) => ({ key: id as string, rarity: materialRarity(id) })),
      ...(withScrolls ? scrolls.map(([id, bp]) => ({ key: id, rarity: bp.rarity })) : []),
    ];
    const scrollShelf = withScrolls && scrolls.length ? h('div', { 'data-testid': 'sell-scrolls' }, shelf('Blueprints', scrolls.map(scrollTile))) : null;
    const gearShelf = gear.length ? h('div', { 'data-testid': 'sell-gear' }, shelf('Gear', gear.map(gearTile))) : null;
    const nothing = shown.length || scrollShelf || gearShelf ? null : shelf(null, [], this.show.sell === 'gear' ? 'No gear to sell.' : 'Nothing to sell yet. Gather ore, timber, herbs and hides along the trails.');
    return this.layout('sell', { 'data-testid': 'bram-sell' }, [bar, this.quickPicks(open)], this.saleCard(), gearShelf, ...shown.map((s) => shelf(s.label, s.ids.map(matTile))), scrollShelf, nothing);
  }

  /** "Select all" of what's shown, each rarity of it, and Clear: a click puts the lot on the list (again: takes it off). */
  private quickPicks(open: Array<{ key: string; rarity: Rarity }>): HTMLElement {
    const button = (testid: string, label: string, group: typeof open, what: string, rarity?: Rarity) => {
      const all = group.length > 0 && group.every((o) => this.picked.has(o.key));
      return tip(
        h(
          'button',
          {
            class: 'cs-btn',
            'data-testid': testid,
            'aria-pressed': String(all),
            disabled: !group.length,
            style: rarity ? `--rar:${RARITY_COLORS[rarity]}` : undefined,
            'data-rarity': rarity,
            onclick: () => {
              for (const o of group) (all ? this.picked.delete(o.key) : this.picked.add(o.key));
              this.sellWhy = null;
              this.confirmSale = false;
              this.render();
            },
          },
          label,
        ),
        all ? `Take ${what} off the list` : `Put ${what} on the list`,
      );
    };
    const rarities = RARITY_ORDER.filter((r) => open.some((o) => o.rarity === r));
    return h(
      'div',
      { class: 'bag-bar sell-picks', role: 'group', 'aria-label': 'Select to sell' },
      button('pick-all', 'Select all', open, 'everything shown'),
      ...rarities.map((r) => button(`pick-${r}`, RARITY_LABEL[r], open.filter((o) => o.rarity === r), `every ${RARITY_LABEL[r]} thing shown`, r)),
      this.picked.size ? h('button', { class: 'cs-btn sell-clear', 'data-testid': 'pick-clear', onclick: () => (this.picked.clear(), (this.confirmSale = false), this.render()) }, 'Clear') : null,
    );
  }

  /**
   * The sale list: each thing with what it fetches (how many, for a material), what he'd keep back and why, and one
   * button that sells the lot. Epic and better gear asks once more.
   */
  private saleCard(): HTMLElement {
    const inv = this.session.inventory;
    const picks = this.salePicks();
    const { sold, kept } = this.salePlan(picks);
    const dear = [...sold.keys()].filter((p) => 'item' in p && RARITY_ORDER.indexOf(inv.items[p.item]!.result.rarity) >= RARITY_ORDER.indexOf('epic')).length;
    const go = h('button', { class: 'cs-btn primary bag-main go', 'data-testid': 'sell-chosen', disabled: !sold.size || this.busy });
    const sum = h('b');
    // Typing an amount tells this, which puts the new total on the button (redrawing would take it from under a click).
    const tell = (): void => {
      const n = this.salePlan(this.salePicks()).coins;
      go.replaceChildren(`Sell ${sold.size > 1 ? `${sold.size} ` : ''}`, price(n));
      sum.replaceChildren(price(n));
    };
    tell();
    const sell = () =>
      this.run(async () => {
        const all = this.salePicks();
        let ok = true;
        for (let i = 0; i < all.length && ok; i += MAX_SALE_PICKS) ok = (await this.onSellMany(all.slice(i, i + MAX_SALE_PICKS))).ok;
        this.confirmSale = false;
        if (!ok) return;
        for (const k of this.picked) this.qty.delete(`sell-${k}`);
        this.picked.clear();
      });
    go.addEventListener('click', once(dear && !this.confirmSale ? () => ((this.confirmSale = true), this.render()) : sell));
    const line = (p: SalePick): HTMLElement => {
      const key = 'item' in p ? `item:${p.item}` : 'mat' in p ? p.mat : p.scroll;
      const it = 'item' in p ? inv.items[p.item]! : null;
      const bp = 'scroll' in p ? inv.scrolls![p.scroll]! : null;
      const id = 'mat' in p ? (p.mat as MaterialId) : null;
      const name = it ? itemDisplayName(it) : bp ? bp.name : materialName(id!);
      const rarity = it ? it.result.rarity : bp ? bp.rarity : materialRarity(id!);
      const why = kept.get(p);
      const coins = h('span', { class: 'sale-coins' }, why ? null : price(sold.get(p) ?? 0));
      const total = id ? materialTotal(inv, id) : 0;
      const amount = id && !why
        ? this.amount(`sell-${id}`, 'mat' in p ? p.qty : total, total, `How many ${name}`, (k) => (coins.replaceChildren(price(quoteMaterialSale(inv, id, k)?.coins ?? 0)), tell()), { 'data-testid': `sell-qty-${id}` })
        : null;
      return h(
        'li',
        { class: `sale-line ${why ? 'kept' : ''}`, 'data-sale-line': key, style: `--rar:${RARITY_COLORS[rarity]}` },
        h('span', { class: 'sale-art' }, it ? itemArt(it) : bp ? thumb({ scroll: bp }, 'bag-art', name) : thumb({ material: id! }, 'bag-art', name)),
        // How many sits under the name, so a long name keeps its width in a narrow card.
        h('span', { class: 'sale-name' }, h('span', null, name), why ? h('small', { class: 'bad' }, `He won’t take it: ${why}`) : bp ? h('small', { class: 'muted' }, 'Blueprint') : null, amount),
        coins,
        h('button', { class: 'cs-btn sale-x', 'aria-label': `Take ${name} off the list`, onclick: () => this.toggle(key) }, icon('close')),
      );
    };
    const n = picks.length;
    const why = this.confirmSale
      ? h('span', { class: 'bad foot-why' }, `Sell ${dear === 1 ? 'an epic or better piece' : `${dear} epic or better pieces`} for good?`)
      : this.sellWhy
        ? h('span', { class: 'bad foot-why', 'data-testid': 'sell-why' }, this.sellWhy)
        : n && picks.some((p) => 'mat' in p)
          ? h('span', { class: 'muted foot-why' }, 'He takes your worst materials first')
          : null;
    const keep = this.confirmSale ? h('button', { class: 'cs-btn', onclick: () => ((this.confirmSale = false), this.render()) }, 'Keep') : null;
    return detailCard(
      'shop-card',
      null,
      h('div', { class: 'disc' }, icon('scales')),
      'To sell',
      n ? `${n} ${n === 1 ? 'thing' : 'things'} on the list` : 'Nothing on the list yet',
      n ? tip(h('div', { class: 'bag-rating' }, sum), 'What he pays for it all') : null,
      n
        ? [h('ul', { class: 'sale-lines', 'data-testid': 'sale-list' }, ...picks.map(line))]
        : [h('p', { class: 'cs-note' }, 'Click what you want to sell: each goes on this list, and one button sells it all. Or put many on at once with Select all, or a rarity, above.')],
      [why, keep, go],
    );
  }

  private blueprintCard(bp: GeneratedBlueprint, testid: string, ids: Parameters<typeof blueprintBody>[2], foot: Array<Node | null>): HTMLElement {
    const known = !!this.session.inventory.learned?.[bp.id];
    return detailCard(testid, bp.rarity, thumb({ scroll: bp }, 'bag-art', bp.name), bp.name, 'Blueprint', known ? h('div', { class: 'bag-rating' }, h('span', { class: 'good' }, 'Learned')) : null, [...blueprintBody(bp, this.session, ids), h('p', { class: 'cs-note bag-flavour' }, bp.lore)], foot);
  }

  // ---------------------------------------------------------------- blueprints

  private renderBlueprints(): HTMLElement {
    const inv = this.session.inventory;
    const offers = this.session.blueprintOffers();
    const st = this.session.standing('bram');
    const i = Math.min(Math.max(0, Number(this.chosen.blueprints ?? 0)), offers.length - 1);
    const gone = (o: Offer) => o.shared && o.left === 0 && !o.sold;
    const offer = (o: Offer, k: number) =>
      tile({
        rarity: o.bp.rarity,
        art: thumb({ scroll: o.bp }, 'bag-art', o.bp.name),
        label: `${o.bp.name}, ${RARITY_LABEL[o.bp.rarity]} blueprint, ${o.price} coins${o.sold ? ', bought' : gone(o) ? ', sold out' : ''}`,
        tip: () => blueprintTip(o.bp, o.sold ? 'Bought today' : gone(o) ? 'Sold out until tomorrow' : o.shared && o.left !== null ? `${o.left} left` : null),
        on: k === i,
        cls: `priced ${o.sold || gone(o) ? 'shut' : ''} ${inv.coins < o.price ? 'dear' : ''}`,
        attrs: { 'data-offer': String(k) },
        marks: [price(o.price), o.sold ? mark('worn', 'check') : gone(o) ? mark('lock', 'lock') : null, o.shared && o.left ? tip(h('span', { class: 'bag-n' }, String(o.left)), `${o.left} left for everyone`) : null],
        pick: () => ((this.chosen.blueprints = String(k)), this.render()),
      });
    const pick = (shared: boolean) => offers.flatMap((o, k) => (o.shared === shared ? [offer(o, k)] : []));
    const kept = pick(false);
    return this.layout(
      'blueprints',
      { 'data-testid': 'blueprint-offers', class: 'large-tiles' },
      null,
      offers[i] ? this.offerCard(offers[i], i) : null,
      shelf('Today, for everyone', pick(true), 'None today.'),
      shelf('Kept aside for you', kept, kept.length ? undefined : st.tier < 1 ? 'At Known, Bram keeps one for you each day. At Trusted, two.' : 'None today.'),
    );
  }

  private offerCard(o: Offer, i: number): HTMLElement {
    const short = this.session.inventory.coins < o.price;
    const out = o.shared && o.left === 0 && !o.sold;
    const why = o.sold ? null : out ? 'Sold out until tomorrow' : short ? `You need ${o.price.toLocaleString('en-US')} coins` : null;
    return this.blueprintCard(o.bp, 'shop-card', { estimate: `shop-estimate-${i}` }, [
      why
        ? h('span', { class: 'bad foot-why', 'data-testid': out ? `blueprint-left-${i}` : undefined }, why)
        : o.shared && o.left !== null && !o.sold
          ? h('span', { class: 'muted foot-why', 'data-testid': `blueprint-left-${i}` }, `${o.left} left, for everyone`)
          : null,
      h('button', { class: 'cs-btn primary bag-main go', 'data-testid': `buy-blueprint-${i}`, disabled: o.sold || out || short || this.busy, onclick: () => this.run(() => this.onBuyBlueprint(i)) }, ...(o.sold ? ['Bought'] : ['Buy', price(o.price)])),
    ]);
  }
}
