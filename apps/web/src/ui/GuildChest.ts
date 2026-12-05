/**
 * The guild chest (docs/guilds.md, "The guild chest"), a tab in Bram's shop for guild members: what's in the chest,
 * putting things in from your bag, and the log of who put in or took out what. The same layout as the trading post:
 * the list on the left, the chosen thing's details on the right with what you can do about it at their foot. The
 * server keeps the chest; this sends requests and shows its answers.
 */
import { GUILD_CHEST_LIMITS, type GuildChestEntryView, type GuildChestQuery, type GuildChestReply } from '@alloy/protocol';
import type { MarketGoods, MarketPick } from '@alloy/session';
import { MAX_SCROLLS, lotName, slotOf, type InventoryState } from '@alloy/crafting';
import { itemDisplayName, materialName, RARITY_LABEL } from '@alloy/item-gen';
import { RARITY_COLORS } from '../entities/Weapons';
import { clear, h } from './dom';
import { blueprintTip, gearTip, itemArt, materialRarity, materialTip, pct } from './GearDetails';
import { icon } from './icons';
import { thumb } from './ItemThumbs';
import { once } from './Station';
import { Well, count, kindBar, shelf, tile } from './Tiles';
import { tip } from './Tip';
import { goodsCard } from './TradingPost';

export interface GuildChestHooks {
  request(q: GuildChestQuery): Promise<GuildChestReply>;
  inventory(): InventoryState;
}

type Tab = 'chest' | 'put' | 'log';

const n = (v: number): string => v.toLocaleString('en-US');

function ago(ms: number): string {
  const m = Math.floor(ms / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const hr = Math.floor(m / 60);
  return hr < 24 ? `${hr} h ago` : `${Math.floor(hr / 24)} d ago`;
}

export class GuildChest {
  readonly el = h('div', { class: 'cs-cols cs-cols-inv post chest', 'data-testid': 'guild-chest' });
  private tab: Tab = 'chest';
  private last: GuildChestReply | null = null;
  private note = '';
  private busy = false;
  private chosen: Record<'chest' | 'put', string | null> = { chest: null, put: null };
  /** Amounts typed, by what they're for. */
  private typed = new Map<string, string>();
  private readonly well = new Well();

  constructor(private hooks: GuildChestHooks) {
    this.render();
    void this.send({ op: 'view' });
  }

  private async send(q: GuildChestQuery): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.render();
    const r = await this.hooks.request(q);
    this.busy = false;
    // Keep showing the chest when an answer has none (lost connection).
    this.last = r.chest ? r : { ...r, chest: this.last?.chest ?? null };
    this.note = r.message ?? '';
    if (r.ok && q.op !== 'view') for (const k of [...this.typed.keys()]) if (k.startsWith('coins-')) this.typed.delete(k);
    this.render();
  }

  render(): void {
    clear(this.el);
    const inv = this.hooks.inventory();
    const c = this.last?.chest ?? null;
    const bar = kindBar(
      [
        { id: 'chest', icon: 'box', label: 'In the chest', n: c?.entries.length || undefined, attrs: { 'data-testid': 'chest-tab-chest' } },
        { id: 'put', icon: 'give', label: 'Put in', attrs: { 'data-testid': 'chest-tab-put' } },
        { id: 'log', icon: 'scroll', label: 'Log', attrs: { 'data-testid': 'chest-tab-log' } },
      ],
      this.tab,
      (id) => ((this.tab = id as Tab), this.well.reset(), this.render()),
      false,
      this.note ? h('span', { class: `post-note ${this.last?.ok === false ? 'bad' : 'good'}`, 'data-testid': 'chest-note' }, this.note) : null,
    );
    if (!c) {
      this.el.append(h('section', { class: 'cs-panel bag' }, bar, this.well.el({}, h('div', { class: 'cs-note' }, this.busy ? 'Opening the chest…' : (this.note || 'The guild chest is for guild members.')))), h('section', { class: 'cs-panel bag-card' }));
      return;
    }
    const [list, card] = this.tab === 'chest' ? this.inChest(inv) : this.tab === 'put' ? this.putIn(inv) : [[this.log()], null];
    this.el.append(h('section', { class: 'cs-panel bag' }, bar, ...list), card ?? h('section', { class: 'cs-panel bag-card' }));
  }

  /** A coins box: an amount and a button. */
  private coinsBox(key: string, label: string, max: number, go: (amount: number) => void, why: string | null): HTMLElement[] {
    const box = h('input', { type: 'number', min: '1', max: String(Math.max(1, max)), placeholder: 'Coins', 'aria-label': label, value: this.typed.get(`coins-${key}`) ?? '', 'data-testid': `chest-coins-${key}` }) as HTMLInputElement;
    box.addEventListener('input', () => this.typed.set(`coins-${key}`, box.value));
    const run = (): void => {
      const v = Math.floor(Number(box.value));
      if (!(v >= 1)) return box.focus();
      go(v);
    };
    box.addEventListener('keydown', (e) => e.key === 'Enter' && run());
    return [h('label', { class: 'amount-box' }, icon('coin'), box), tip(h('button', { class: 'cs-btn small', 'data-testid': `chest-coins-${key}-go`, disabled: this.busy || !!why, onclick: once(run) }, label), why ?? label)];
  }

  // ---------------------------------------------------------------- in the chest

  private row(e: GuildChestEntryView, now: number): HTMLElement {
    const g = e.goods;
    const rarity = g.kind === 'item' ? g.item.result.rarity : g.kind === 'scroll' ? g.bp.rarity : materialRarity(g.materialId);
    const detail = g.kind === 'item' ? `Rating ${Math.round(g.item.result.rating)}` : g.kind === 'scroll' ? `${RARITY_LABEL[rarity]} blueprint` : `${pct(g.quality)} quality`;
    const on = this.chosen.chest === e.id;
    return tip(
      h(
        'button',
        { class: `rc-row lot ${on ? 'selected' : ''}`, 'data-entry': e.id, 'aria-pressed': String(on), style: `--rar:${RARITY_COLORS[rarity]}`, onclick: () => ((this.chosen.chest = e.id), this.render()) },
        h('span', { class: 'rc-pic' }, g.kind === 'item' ? itemArt(g.item) : thumb(g.kind === 'scroll' ? { scroll: g.bp } : { material: g.materialId }, 'bag-art', e.name)),
        h('span', { class: 'rc-main' }, h('b', { class: 'rc-name' }, e.name.replace(/^Blueprint: /, '')), h('span', { class: 'lot-sub' }, h('span', null, detail), h('span', null, `From ${e.by}`), h('span', null, icon('time'), ago(now - e.at)))),
      ),
      () => (g.kind === 'item' ? gearTip(g.item, this.hooks.inventory()) : g.kind === 'scroll' ? blueprintTip(g.bp) : materialTip(g.materialId, g.quality)),
    );
  }

  private inChest(inv: InventoryState): [HTMLElement[], HTMLElement | null] {
    const c = this.last!.chest!;
    const left = c.left;
    const coinsWhy = c.coins < 1 ? 'The chest has no coins' : left && left.coins < 1 ? 'You’ve taken all a member may today' : null;
    const purse = h(
      'div',
      { class: `post-mail ${c.coins ? 'some' : ''}`, 'data-testid': 'chest-purse' },
      icon('coins'),
      h('b', null, c.guild),
      h('span', { class: 'cs-note', 'data-testid': 'chest-coins' }, `${n(c.coins)} ${c.coins === 1 ? 'coin' : 'coins'} · ${c.entries.length} of ${c.places} places`),
      h('span', { class: 'spacer' }),
      ...this.coinsBox('take', 'Take coins', left ? Math.min(left.coins, c.coins) : c.coins, (amount) => void this.send({ op: 'takeCoins', amount }), coinsWhy),
    );
    const allowance = left
      ? h('div', { class: 'cs-note chest-left', 'data-testid': 'chest-left' }, `As a member you can take ${left.things} more ${left.things === 1 ? 'thing' : 'things'} and ${n(left.coins)} more coins today. The leader and officers have no limit.`)
      : null;
    const now = Date.now();
    const e = c.entries.find((x) => x.id === this.chosen.chest) ?? c.entries[0] ?? null;
    if (e) this.chosen.chest = e.id;
    const well = this.well.el({ class: 'rc-list wide', 'data-testid': 'chest-entries' }, ...(c.entries.length ? c.entries.map((x) => this.row(x, now)) : [h('div', { class: 'cs-note' }, 'The chest is empty. Anyone in the guild can put things in.')]));
    if (!e) return [[purse, ...(allowance ? [allowance] : []), well], null];
    const g = e.goods;
    const qty = g.kind === 'material' && g.quantity > 1 ? (h('input', { type: 'number', min: '1', max: String(g.quantity), value: this.typed.get(`qty-${e.id}`) ?? String(g.quantity), 'aria-label': 'How many', 'data-testid': `chest-qty-${e.id}` }) as HTMLInputElement) : null;
    qty?.addEventListener('input', () => this.typed.set(`qty-${e.id}`, qty.value));
    const why = left && left.things < 1 ? 'You’ve taken all a member may today' : g.kind === 'scroll' && Object.keys(inv.scrolls ?? {}).length >= MAX_SCROLLS ? 'Your blueprint case is full' : null;
    const take = (): void => {
      const want = qty ? Math.max(1, Math.min(g.kind === 'material' ? g.quantity : 1, Math.floor(Number(qty.value)) || 1)) : undefined;
      void this.send({ op: 'take', entry: e.id, ...(want !== undefined && g.kind === 'material' && want < g.quantity ? { quantity: want } : {}) });
    };
    return [
      [purse, ...(allowance ? [allowance] : []), well],
      goodsCard('chest-card', g, inv, [
        h('span', { class: `${why ? 'bad' : 'muted'} foot-why` }, why ?? `Put in by ${e.by}`),
        qty ? h('label', { class: 'amount-box' }, icon('box'), qty) : null,
        h('button', { class: 'cs-btn primary bag-main go', 'data-testid': `chest-take-${e.id}`, disabled: !!why || this.busy, onclick: once(take) }, 'Take'),
      ]),
    ];
  }

  // ---------------------------------------------------------------- put in

  private putIn(inv: InventoryState): [HTMLElement[], HTMLElement | null] {
    const c = this.last!.chest!;
    const items = inv.itemOrder.map((id) => inv.items[id]).filter((it) => it && !slotOf(inv, it.itemId) && !inv.wear?.[it.itemId]?.broken);
    const scrolls = Object.entries(inv.scrolls ?? {});
    const lots = inv.lots.filter((l) => l.quantity > 0);
    const ids = [...items.map((it) => it.itemId), ...scrolls.map(([id]) => id), ...lots.map((l) => l.lotId)];
    const now = this.chosen.put && ids.includes(this.chosen.put) ? this.chosen.put : (ids[0] ?? null);
    const pick = (id: string) => ({ on: id === now, attrs: { 'data-put': id }, pick: () => ((this.chosen.put = id), this.render()) });
    const purse = h(
      'div',
      { class: 'post-mail', 'data-testid': 'chest-give-coins' },
      icon('coins'),
      h('b', null, 'Coins'),
      h('span', { class: 'cs-note' }, `You have ${n(inv.coins)}`),
      h('span', { class: 'spacer' }),
      ...this.coinsBox('put', 'Put in coins', Math.min(inv.coins, GUILD_CHEST_LIMITS.maxCoins), (amount) => void this.send({ op: 'putCoins', amount }), inv.coins < 1 ? 'You have no coins' : null),
    );
    const well = this.well.el(
      { 'data-testid': 'chest-put' },
      shelf('Gear', items.map((it) => tile({ ...pick(it.itemId), rarity: it.result.rarity, art: itemArt(it), label: `${itemDisplayName(it)}, rating ${it.result.rating}`, tip: () => gearTip(it, inv), marks: [count(it.result.rating)] }))),
      shelf('Blueprints', scrolls.map(([id, bp]) => tile({ ...pick(id), rarity: bp.rarity, art: thumb({ scroll: bp }, 'bag-art', bp.name), label: `${bp.name}, blueprint`, tip: () => blueprintTip(bp) }))),
      shelf('Materials', lots.map((l) => tile({ ...pick(l.lotId), rarity: materialRarity(l.materialId), art: thumb({ material: l.materialId }, 'bag-art', materialName(l.materialId)), label: `${lotName(l)}, ${l.quantity}, ${pct(l.quality)} quality`, tip: () => materialTip(l.materialId, l.quality), marks: [count(l.quantity)] }))),
      ids.length ? null : h('div', { class: 'cs-note' }, 'Nothing to put in: what you wear and what’s broken stay with you.'),
    );
    if (!now) return [[purse, well], null];
    const it = inv.items[now];
    const bp = inv.scrolls?.[now];
    const lot = lots.find((l) => l.lotId === now);
    const goods: MarketGoods = it ? { kind: 'item', item: it } : bp ? { kind: 'scroll', bp } : { kind: 'material', materialId: lot!.materialId, quantity: lot!.quantity, quality: lot!.quality, traits: lot!.traits };
    const qty = lot ? (h('input', { type: 'number', min: '1', max: String(lot.quantity), value: this.typed.get(`put-${now}`) ?? String(lot.quantity), 'aria-label': 'How many', 'data-testid': `chest-put-qty-${now}` }) as HTMLInputElement) : null;
    qty?.addEventListener('input', () => this.typed.set(`put-${now}`, qty.value));
    const full = c.entries.length >= c.places && !(lot && c.entries.some((e) => e.goods.kind === 'material' && e.goods.materialId === lot.materialId && e.goods.quality === lot.quality));
    const put = (): void => {
      const picked: MarketPick = it ? { kind: 'item', id: now } : bp ? { kind: 'scroll', id: now } : { kind: 'material', lotId: now, quantity: Math.max(1, Math.min(lot!.quantity, Math.floor(Number(qty!.value)) || 1)) };
      void this.send({ op: 'put', pick: picked });
    };
    return [
      [purse, well],
      goodsCard('chest-card', goods, inv, [
        h('span', { class: `${full ? 'bad' : 'muted'} foot-why` }, full ? `The chest is full (${c.places} places)` : `Everyone in the guild sees it. Members can take ${GUILD_CHEST_LIMITS.memberThings} things a day; the leader and officers, anything.`),
        qty ? h('label', { class: 'amount-box' }, icon('box'), qty) : null,
        h('button', { class: 'cs-btn primary bag-main go', 'data-testid': `chest-put-${now}`, disabled: full || this.busy, onclick: once(put) }, 'Put in'),
      ]),
    ];
  }

  // ---------------------------------------------------------------- log

  private log(): HTMLElement {
    const c = this.last!.chest!;
    const now = Date.now();
    return this.well.el(
      { class: 'chest-log', 'data-testid': 'chest-log' },
      ...(c.log.length ? c.log.map((l) => h('div', { class: 'chest-log-line' }, h('span', null, l.text), h('span', { class: 'muted' }, ago(now - l.at)))) : [h('div', { class: 'cs-note' }, 'Nothing has been put in or taken out yet.')]),
    );
  }
}
