/**
 * The people list in the chat box (docs/chat.md): players in the world, nearest first, with what you can do
 * with each (whisper, add as a friend, invite to your party, trade, invite to your guild). Clicking a name in the chat
 * log opens it on that player; so does clicking the player in the world (PlayerMenu). Every action is the same as its
 * typed command; the server decides.
 */
import { TRADE_LIMITS } from '@alloy/session';
import { DUEL_LIMITS } from '@alloy/protocol';
import { clear, h } from './dom';

export interface Person {
  id: string;
  name: string;
  /** Metres away (null: not seen yet). */
  dist: number | null;
  inParty: boolean;
}

/** What can be done with another player (the same for the people list and the click menu). */
export interface PersonActions {
  whisper(name: string): void;
  friend(name: string): void;
  party(name: string): void;
  trade(name: string): void;
  /** Challenge to a duel (docs/duels.md). Optional for older hooks. */
  duel?(name: string): void;
  guild(name: string): void;
  /** Stop hearing from them, or hear them again (docs/chat.md). */
  ignore(name: string): void;
  unignore(name: string): void;
  isIgnored(name: string): boolean;
  /** What this player may do: invite to a party (not in one, or leading it), trade and keep friends (signed in), invite to a guild (leader or officer). */
  can(): { party: boolean; trade: boolean; guild: boolean; /** This copy has accounts (not on the contest copy): without them there's no whispering, trading, duels or friends. */ accounts?: boolean };
  isFriend(name: string): boolean;
}

export interface PeopleHooks extends PersonActions {
  list(): Person[];
  /** What goes above the players: who is looking for a group (Lfg.ts). */
  section?(): HTMLElement | null;
}

const GUEST = / \(guest\)$/;

/**
 * The buttons for one player: each enabled, or disabled with the reason as its tooltip. `done` runs after a click
 * (the click menu closes itself).
 */
export function personButtons(p: Person, a: PersonActions, cls: string, done: () => void = () => undefined): HTMLElement[] {
  const can = a.can();
  const guest = GUEST.test(p.name);
  const base = p.name.replace(GUEST, '');
  const near = p.dist !== null && p.dist <= TRADE_LIMITS.range;
  const btn = (label: string, testid: string, run: () => void, why: string | null) =>
    h('button', { class: cls, 'data-testid': `${testid}-${base}`, disabled: !!why, title: why ?? '', onclick: () => (run(), done()) }, label);
  const friend = a.isFriend(base);
  const full = can.accounts !== false;
  return [
    full ? btn('Whisper', 'whisper', () => a.whisper(base), null) : null,
    friend || !full ? null : btn('Add friend', 'friend-add', () => a.friend(base), !can.trade ? 'Sign in to keep a friends list.' : guest ? 'Guests can’t have friends saved.' : null),
    p.inParty ? null : btn('Invite to party', 'party-invite', () => a.party(base), can.party ? null : 'Only your party’s leader can invite.'),
    can.guild ? btn('Invite to guild', 'guild-invite', () => a.guild(base), guest ? 'Guests can’t join guilds.' : null) : null,
    full ? btn('Trade', 'trade', () => a.trade(base), !can.trade ? 'Sign in to trade.' : guest ? 'Guests can’t trade.' : near ? null : `Stand within ${TRADE_LIMITS.range} m to trade.`) : null,
    full && a.duel ? btn('Duel', 'duel', () => a.duel!(base), !can.trade ? 'Sign in to duel.' : guest ? 'Guests can’t duel.' : p.dist !== null && p.dist <= DUEL_LIMITS.range ? null : `Stand within ${DUEL_LIMITS.range} m to duel.`) : null,
    a.isIgnored(p.name) ? btn('Unignore', 'unignore', () => a.unignore(p.name), null) : btn('Ignore', 'ignore', () => a.ignore(base), null),
  ].filter((b) => b !== null) as HTMLElement[];
}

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
    if (!this.only) {
      const s = this.hooks.section?.();
      if (s) this.el.append(s);
    }
    if (!people.length) this.el.append(h('div', { class: 'small muted' }, this.only ? 'They are not in the world now.' : 'No one else is in the world right now.'));
    for (const p of people) {
      this.el.append(
        h(
          'div',
          { class: 'chat-person', 'data-testid': `person-${p.name.replace(GUEST, '')}` },
          h('span', { class: 'nm' }, p.name),
          h('span', { class: 'small muted' }, p.dist === null ? '' : ` ${Math.round(p.dist)} m`),
          p.inParty ? h('span', { class: 'tag good' }, 'Party') : null,
          this.hooks.isFriend(p.name) ? h('span', { class: 'tag' }, 'Friend') : null,
          this.hooks.isIgnored(p.name) ? h('span', { class: 'tag' }, 'Ignored') : null,
          h('span', { class: 'spacer' }),
          ...personButtons(p, this.hooks, 'party-btn', () => this.close()),
        ),
      );
    }
  }
}
