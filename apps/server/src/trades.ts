/**
 * Trades between two signed-in players (docs/trading.md). The server keeps both offers; each side
 * accepts the version it saw; when both have, the swap is made on both characters at once and saved
 * in one write, or undone.
 */
import type { AvatarState, TradeView, WorldClientMsg, WorldServerMsg } from '@alloy/protocol';
import { TRADE_LIMITS, captureEvents, checkOffer, emptyOffer, executeTrade, goodsOf, type SessionEvent, type TradeOffer } from '@alloy/session';
import { findByName } from '@alloy/protocol';
import type { InventoryState } from '@alloy/crafting';
import type { CharacterHost, LiveCharacter } from './characters';

/** What the desk needs to know about a player (the world room's member). */
export interface Trader {
  id: string;
  name: string;
  state: AvatarState | null;
  char: LiveCharacter | null;
  /** The Foundry Depths copy they're in (null: the world). Players in different places can't trade. */
  space?: string | null;
  send(m: WorldServerMsg): void;
}

interface Trade {
  id: string;
  a: string;
  b: string;
  offers: Record<string, TradeOffer>;
  accepted: Set<string>;
  v: number;
  /** The swap is being saved: nothing can change. */
  closing: boolean;
}

export interface TradeDeskContext {
  member(id: string): Trader | undefined;
  inWorld(): Trader[];
  /** Is `a` ignoring `b` (docs/chat.md)? Then `b` can't ask `a` to trade. */
  ignoring?(a: Trader, b: Trader): boolean;
  host: CharacterHost | null;
  pushChar(t: Trader, events: SessionEvent[]): void;
  /** A completed trade (for the stats). */
  done(): void;
}

export class TradeDesk {
  private trades = new Map<string, Trade>();
  private of = new Map<string, string>();
  /** Requests: asked player id -> asking player id -> when it expires. */
  private requests = new Map<string, Map<string, number>>();
  private nextId = 1;

  constructor(private ctx: TradeDeskContext) {}

  tradeOf(id: string): Trade | null {
    const t = this.of.get(id);
    return t ? (this.trades.get(t) ?? null) : null;
  }

  handle(me: Trader, msg: Extract<WorldClientMsg, { t: 'trade' }>, now: number): void {
    const system = (text: string): void => me.send({ t: 'chat', ch: 'system', text });
    if (!me.state) return system('Enter the world first.');
    if (!me.char) return system('Sign in to trade: a guest’s things are kept in their browser.');
    const tr = this.tradeOf(me.id);
    switch (msg.op) {
      case 'request': {
        const to = findByName(this.ctx.inWorld(), msg.name);
        if (to === 'ambiguous') return system(`More than one player is called ${msg.name}.`);
        if (!to) return system(`No one called ${msg.name} is in the world.`);
        if (to.id === me.id) return system('You can’t trade with yourself.');
        if (!to.char) return system(`${to.name} is playing as a guest and can’t trade.`);
        if (this.ctx.ignoring?.(to, me)) return system(`${to.name} isn’t taking trade requests from you.`);
        if (tr) return system('Finish your current trade first.');
        if (this.tradeOf(to.id)) return system(`${to.name} is already trading.`);
        if (!this.near(me, to)) return system(`Move closer to ${to.name} to trade.`);
        let m = this.requests.get(to.id);
        if (!m) this.requests.set(to.id, (m = new Map()));
        m.set(me.id, now + TRADE_LIMITS.requestMs);
        to.send({ t: 'tradeRequest', from: me.id, name: me.name });
        return system(`You asked ${to.name} to trade.`);
      }
      case 'accept': {
        const until = this.requests.get(me.id)?.get(msg.from);
        this.requests.get(me.id)?.delete(msg.from);
        const from = this.ctx.member(msg.from);
        if (until === undefined || now > until || !from?.char || !from.state) return system('That trade request has expired.');
        if (tr) return system('Finish your current trade first.');
        if (this.tradeOf(from.id)) return system(`${from.name} is already trading.`);
        if (!this.near(me, from)) return system(`Move closer to ${from.name} to trade.`);
        const t: Trade = { id: `trade${this.nextId++}`, a: from.id, b: me.id, offers: { [from.id]: emptyOffer(), [me.id]: emptyOffer() }, accepted: new Set(), v: 1, closing: false };
        this.trades.set(t.id, t);
        this.of.set(t.a, t.id);
        this.of.set(t.b, t.id);
        this.requests.delete(me.id);
        return this.sendBoth(t);
      }
      case 'decline':
        if (this.requests.get(me.id)?.delete(msg.from)) this.ctx.member(msg.from)?.send({ t: 'chat', ch: 'system', text: `${me.name} declined to trade.` });
        return;
      case 'offer': {
        if (!tr) return system('You are not trading.');
        if (tr.closing) return system('The trade is being completed.');
        const offer: TradeOffer = { items: msg.items, scrolls: msg.scrolls, coins: msg.coins, mats: msg.mats ?? [] };
        const err = checkOffer(me.char.session.data.inventory, offer);
        if (err) return system(err);
        tr.offers[me.id] = offer;
        // Any change un-accepts both sides, and the version moves on.
        tr.accepted.clear();
        tr.v++;
        return this.sendBoth(tr);
      }
      case 'confirm': {
        if (!tr) return system('You are not trading.');
        if (tr.closing) return;
        if (msg.v !== tr.v) return system('The trade changed: check it again before accepting.');
        tr.accepted.add(me.id);
        if (tr.accepted.size === 2) return this.complete(tr);
        return this.sendBoth(tr);
      }
      case 'cancel':
        if (!tr) return;
        if (tr.closing) return system('The trade is being completed.');
        return this.close(tr, `${me.name} cancelled the trade.`);
    }
  }

  /** A player left the world: their requests go, and their trade is cancelled. */
  leave(id: string): void {
    this.requests.delete(id);
    for (const m of this.requests.values()) m.delete(id);
    const tr = this.tradeOf(id);
    if (tr && !tr.closing) this.close(tr, `${this.ctx.member(id)?.name ?? 'The other player'} left, so the trade was cancelled.`);
  }

  private near(a: Trader, b: Trader): boolean {
    return !!a.state && !!b.state && (a.space ?? null) === (b.space ?? null) && Math.hypot(a.state.x - b.state.x, a.state.z - b.state.z) <= TRADE_LIMITS.range;
  }

  private view(t: Trade, me: Trader, them: Trader): TradeView {
    const side = (p: Trader) => ({ id: p.id, name: p.name, offer: t.offers[p.id], goods: goodsOf(p.char!.session.data.inventory, t.offers[p.id]), accepted: t.accepted.has(p.id) });
    return { id: t.id, v: t.v, me: side(me), them: side(them) };
  }

  private sendBoth(t: Trade): void {
    const a = this.ctx.member(t.a);
    const b = this.ctx.member(t.b);
    if (!a?.char || !b?.char) return this.close(t, 'The other player left, so the trade was cancelled.');
    a.send({ t: 'trade', trade: this.view(t, a, b) });
    b.send({ t: 'trade', trade: this.view(t, b, a) });
  }

  private close(t: Trade, say: string | null): void {
    this.trades.delete(t.id);
    this.of.delete(t.a);
    this.of.delete(t.b);
    for (const id of [t.a, t.b]) {
      const m = this.ctx.member(id);
      m?.send({ t: 'trade', trade: null });
      if (say) m?.send({ t: 'chat', ch: 'system', text: say });
    }
  }

  /** Both accepted: swap on both characters at once, save both in one write, or put everything back. */
  private complete(t: Trade): void {
    const a = this.ctx.member(t.a);
    const b = this.ctx.member(t.b);
    if (!a?.char || !b?.char) return this.close(t, 'The other player left, so the trade was cancelled.');
    const unaccept = (text: string): void => {
      t.accepted.clear();
      this.sendBoth(t);
      for (const p of [a, b]) p.send({ t: 'chat', ch: 'system', text });
    };
    if (!this.near(a, b)) return unaccept('Stand closer together to finish the trade.');
    if (a.char.saving || b.char.saving) return unaccept('Saving a gift first: accept again in a moment.');
    const ca = a.char;
    const cb = b.char;
    const r = executeTrade(ca.session.data.inventory, cb.session.data.inventory, t.offers[a.id], t.offers[b.id]);
    if (!r.ok) {
      const who = r.side === 'a' ? a : b;
      // A failure on the giving side is about their own offer; on the receiving side, about their bag.
      return unaccept(r.message.startsWith('can carry') ? `${who.name} ${r.message}: the trade can’t finish.` : `${who.name}: ${r.message}`);
    }
    const before: [InventoryState, InventoryState] = [ca.session.data.inventory, cb.session.data.inventory];
    t.closing = true;
    const got = (o: TradeOffer, n: number): string => [n ? `${n} item${n > 1 ? 's' : ''}` : '', o.mats?.length ? `${o.mats.reduce((k, m) => k + m.n, 0)} material${o.mats.reduce((k, m) => k + m.n, 0) > 1 ? 's' : ''}` : '', o.scrolls.length ? `${o.scrolls.length} blueprint${o.scrolls.length > 1 ? 's' : ''}` : '', o.coins ? `${o.coins} coins` : ''].filter(Boolean).join(', ') || 'nothing';
    const ea = captureEvents(ca.session, () => ca.session.applyTrade(r.a, `Traded with ${b.name}: you got ${got(t.offers[b.id], t.offers[b.id].items.length)}.`)).events;
    const eb = captureEvents(cb.session, () => cb.session.applyTrade(r.b, `Traded with ${a.name}: you got ${got(t.offers[a.id], t.offers[a.id].items.length)}.`)).events;
    const finish = (saved: boolean): void => {
      if (saved) {
        this.ctx.done();
        this.ctx.pushChar(a, ea);
        this.ctx.pushChar(b, eb);
      } else {
        // Nothing was written: both bags go back as they were.
        const text = 'The trade couldn’t be saved, so it was undone.';
        this.ctx.pushChar(a, captureEvents(ca.session, () => ca.session.applyTrade(before[0], text, 'warn')).events);
        this.ctx.pushChar(b, captureEvents(cb.session, () => cb.session.applyTrade(before[1], text, 'warn')).events);
      }
      this.ctx.host?.endSaving([ca, cb], !saved);
      this.close(t, saved ? 'Trade complete.' : null);
    };
    if (!this.ctx.host) return finish(true);
    void this.ctx.host.saveTogether([ca, cb]).then(finish);
  }
}
