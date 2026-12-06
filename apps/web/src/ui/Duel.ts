/**
 * Duels (docs/duels.md): the challenge question (Y/N), the /duel and /yield commands, and the duel bar at the top of
 * the screen: both duellists' duel health, the countdown and the clock, a warning while outside the ring, and how it
 * ended. The server keeps the duel; this shows what it says.
 */
import { DUEL_LIMITS, type DuelHit, type DuelOp, type DuelResult, type DuelSide, type DuelView, type WorldServerMsg } from '@alloy/protocol';
import { clear, h } from './dom';
import type { Prompts } from './Prompts';

export interface DuelHooks {
  send(op: DuelOp): boolean;
  prompts: Prompts;
  system(text: string): void;
  /** A blow the server decided, for the game's effects. */
  hit(m: DuelHit): void;
  /** The ring to draw (null: none), and whether this player is outside it. */
  ring(at: { x: number; z: number; r: number; outside: boolean } | null): void;
}

const clock = (ms: number): string => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export class DuelUi {
  readonly el = h('div', { class: 'duel-bar', 'data-testid': 'duel' });
  view: DuelView | null = null;
  /** Local times (performance.now) the server's countdowns run to. */
  private startsAt = 0;
  private endsAt = 0;
  private outsideUntil: number | null = null;
  private result: { r: DuelResult; until: number } | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private hooks: DuelHooks) {}

  /** The opponent's id once blows count (null: no duel, or still counting down). */
  foe(): string | null {
    return this.view && performance.now() >= this.startsAt ? this.view.them.id : null;
  }

  receive(m: Extract<WorldServerMsg, { t: 'duel' | 'duelRequest' | 'duelHit' }>): void {
    if (m.t === 'duelRequest') {
      this.hooks.prompts.ask({
        key: `duel:${m.from}`,
        text: h('span', null, h('b', null, m.name), ' challenges you to a duel.'),
        yesLabel: 'Duel',
        noLabel: 'Decline',
        until: performance.now() + DUEL_LIMITS.requestMs,
        testid: 'duel-request',
        yes: () => this.hooks.send({ op: 'accept', from: m.from }),
        no: () => this.hooks.send({ op: 'decline', from: m.from }),
      });
      return;
    }
    if (m.t === 'duelHit') {
      this.hooks.hit(m);
      return;
    }
    const now = performance.now();
    this.view = m.duel;
    if (m.duel) {
      this.startsAt = now + m.duel.startsIn;
      this.endsAt = now + m.duel.endsIn;
      this.outsideUntil = m.duel.outside === undefined ? null : now + m.duel.outside;
      this.result = null;
    } else {
      this.outsideUntil = null;
      if (m.result) {
        this.result = { r: m.result, until: now + 6000 };
        this.hooks.system(m.result.text);
      }
    }
    this.render();
    this.timer ??= setInterval(() => this.render(), 200);
  }

  /** The connection went: no duel (the server ends it as a loss). */
  clear(): void {
    this.view = null;
    this.result = null;
    this.render();
  }

  /** /duel Name, /yield. True if it was one of these. */
  command(cmd: string, arg: string): boolean {
    if (cmd === 'duel') {
      if (!arg.trim()) this.hooks.system('Duel: /duel Name (stand near them; they press Y). /yield gives up.');
      else if (!this.hooks.send({ op: 'challenge', name: arg.trim() })) this.hooks.system('Duels need the world server.');
      return true;
    }
    if (cmd === 'yield') {
      if (!this.view) this.hooks.system('You are not in a duel.');
      else this.hooks.send({ op: 'yield' });
      return true;
    }
    return false;
  }

  private side(s: DuelSide, cls: string, testid: string): HTMLElement {
    const pct = s.max > 0 ? Math.max(0, Math.min(100, (s.hp / s.max) * 100)) : 0;
    return h(
      'div',
      { class: `duel-side ${cls}`, 'data-testid': testid },
      h('div', { class: 'duel-name' }, s.name),
      h('div', { class: 'duel-hp' }, h('div', { class: 'duel-hp-fill', style: `width:${pct.toFixed(1)}%` })),
      h('div', { class: 'duel-hp-num' }, `${Math.ceil(s.hp)} / ${s.max}`),
    );
  }

  private render(): void {
    const now = performance.now();
    clear(this.el);
    const v = this.view;
    if (!v) {
      this.hooks.ring(null);
      if (this.result && now < this.result.until) {
        const r = this.result.r;
        const won = r.winner !== null && r.winner === this.lastMe;
        const headline = r.winner === null ? 'A draw' : won ? 'You won the duel' : 'You lost the duel';
        this.el.append(h('div', { class: `duel-result ${r.winner === null ? '' : won ? 'won' : 'lost'}`, 'data-testid': 'duel-result' }, h('b', null, headline), h('div', { class: 'small' }, r.text)));
        this.el.classList.add('open');
      } else {
        this.el.classList.remove('open');
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
      }
      return;
    }
    this.lastMe = v.me.name;
    const outside = this.outsideUntil !== null;
    this.hooks.ring({ x: v.x, z: v.z, r: v.r, outside });
    const toStart = this.startsAt - now;
    const centre =
      toStart > 0
        ? h('div', { class: 'duel-count', 'data-testid': 'duel-count' }, String(Math.ceil(toStart / 1000)))
        : now - this.startsAt < 900
          ? h('div', { class: 'duel-count' }, 'Fight!')
          : h('div', { class: 'duel-clock' }, clock(Math.max(0, this.endsAt - now)));
    this.el.append(h('div', { class: 'duel-row' }, this.side(v.me, 'me', 'duel-me'), h('div', { class: 'duel-mid' }, h('div', { class: 'duel-vs' }, 'Duel'), centre), this.side(v.them, 'them', 'duel-them')));
    if (outside) this.el.append(h('div', { class: 'duel-warn', 'data-testid': 'duel-outside' }, `Back into the ring: ${Math.max(0, (this.outsideUntil! - now) / 1000).toFixed(1)} s`));
    this.el.append(h('div', { class: 'small dim duel-help' }, '/yield to give up'));
    this.el.classList.add('open');
  }

  /** This player's name in the duel that just ended (the result names the winner). */
  private lastMe: string | null = null;
}
