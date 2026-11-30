/**
 * The people list in the chat box (docs/chat.md): players in the world, nearest first, with what you can do
 * with each (whisper, invite to your party, trade, invite to your guild). Clicking a name in the chat log
 * opens it on that player. Every action is the same as its typed command; the server decides.
 */
import { TRADE_LIMITS } from '@alloy/session';
import { clear, h } from './dom';

export interface Person {
  id: string;
  name: string;
  /** Metres away (null: not seen yet). */
  dist: number | null;
  inParty: boolean;
}

export interface PeopleHooks {
  list(): Person[];
  whisper(name: string): void;
  party(name: string): void;
  trade(name: string): void;
  guild(name: string): void;
  /** What this player may do: invite to a party (not in one, or leading it), trade (signed in), invite to a guild (leader or officer). */
  can(): { party: boolean; trade: boolean; guild: boolean };
}

const GUEST = / \(guest\)$/;

export class PeopleList {
  readonly el = h('div', { class: 'chat-people', 'data-testid': 'people' });
  private only: string | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private hooks: PeopleHooks) {
    // Used with the mouse free (chat open): keep the focus in the chat box.
    this.el.addEventListener('mousedown', (e) => e.preventDefault());
  }

  get isOpen(): boolean {
    return this.el.classList.contains('open');
  }

  /** Show everyone, or just one player (a name clicked in the log). */
  open(only: string | null = null): void {
    this.only = only;
    this.el.classList.add('open');
    this.render();
    this.timer ??= setInterval(() => this.render(), 500);
  }

  close(): void {
    this.el.classList.remove('open');
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  toggle(): void {
    if (this.isOpen && !this.only) this.close();
    else this.open();
  }

  private render(): void {
    clear(this.el);
    const can = this.hooks.can();
    let people = this.hooks.list().sort((a, b) => (a.dist ?? 1e9) - (b.dist ?? 1e9));
    if (this.only) people = people.filter((p) => p.name === this.only);
    this.el.append(
      h(
        'div',
        { class: 'chat-people-head' },
        h('span', null, this.only ? this.only : `Players in the world (${people.length})`),
        h('span', { class: 'spacer' }),
        this.only ? h('button', { class: 'party-btn', onclick: () => this.open() }, 'Everyone') : null,
        h('button', { class: 'party-btn', title: 'Close', onclick: () => this.close() }, '✕'),
      ),
    );
    if (!people.length) this.el.append(h('div', { class: 'small muted' }, this.only ? 'They are not in the world now.' : 'No one else is in the world right now.'));
    for (const p of people) {
      const guest = GUEST.test(p.name);
      const base = p.name.replace(GUEST, '');
      const near = p.dist !== null && p.dist <= TRADE_LIMITS.range;
      const btn = (label: string, testid: string, run: () => void, why: string | null) =>
        h('button', { class: 'party-btn', 'data-testid': `${testid}-${base}`, disabled: !!why, title: why ?? '', onclick: run }, label);
      this.el.append(
        h(
          'div',
          { class: 'chat-person', 'data-testid': `person-${base}` },
          h('span', { class: 'nm' }, p.name),
          h('span', { class: 'small muted' }, p.dist === null ? '' : ` ${Math.round(p.dist)} m`),
          p.inParty ? h('span', { class: 'tag good' }, 'Party') : null,
          h('span', { class: 'spacer' }),
          btn('Whisper', 'whisper', () => this.hooks.whisper(base), null),
          p.inParty ? null : btn('Party', 'party-invite', () => this.hooks.party(base), can.party ? null : 'Only your party’s leader can invite.'),
          btn('Trade', 'trade', () => this.hooks.trade(base), !can.trade ? 'Sign in to trade.' : guest ? 'Guests can’t trade.' : near ? null : `Stand within ${TRADE_LIMITS.range} m to trade.`),
          can.guild ? btn('Guild', 'guild-invite', () => this.hooks.guild(base), guest ? 'Guests can’t join guilds.' : null) : null,
        ),
      );
    }
  }
}
