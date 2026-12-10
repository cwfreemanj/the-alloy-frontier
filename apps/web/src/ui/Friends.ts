/**
 * Friends (docs/friends.md): the friends window (/friends), the request question (Y/N), and the friend commands typed
 * in chat. The server keeps the lists; this shows what it says and sends what the player asks.
 */
import { FRIEND_LIMITS, type FriendOp, type FriendsView, type WorldServerMsg } from '@alloy/protocol';
import { clear, h } from './dom';
import { Fields } from './Fields';
import { icon } from './icons';
import type { Prompts } from './Prompts';
import { overWindow } from './Station';
import { Well } from './Tiles';
import { hideTip, tip, tipBox } from './Tip';

export interface FriendHooks {
  send(op: FriendOp): boolean;
  prompts: Prompts;
  /** Show the window (a menu: the mouse is freed). */
  show(el: HTMLElement): void;
  hide(): void;
  isOpen(): boolean;
  system(text: string): void;
  /** Start a whisper to a player (fills the chat box). */
  whisper(name: string): void;
}

/** A person in a list: their initial in a ring that's lit while they're in the world. */
export const personDisc = (name: string, online: boolean): HTMLElement => h('span', { class: `disc ${online ? 'on' : ''}`, 'aria-hidden': 'true' }, [...name][0]?.toUpperCase() ?? '?');

/** People under a heading with how many there are (nothing at all if there are none). */
export const people = (label: string, rows: HTMLElement[]): HTMLElement | null => (rows.length ? h('section', { class: 'bag-shelf' }, h('h3', null, label, h('span', { class: 'cx-of' }, String(rows.length))), h('div', { class: 'people' }, ...rows)) : null);

export class FriendsUI {
  readonly el = h('div', { class: 'cs cs-over station', role: 'dialog', 'aria-label': 'Friends', 'data-testid': 'friends' });
  /** The list (null: not signed in to the world, or not sent yet). */
  friends: FriendsView['friends'] | null = null;
  /** The friend being removed, once it's been asked for. */
  private removing: string | null = null;
  private readonly fields = new Fields();
  private readonly well = new Well();

  constructor(private hooks: FriendHooks) {}

  receive(m: Extract<WorldServerMsg, { t: 'friends' | 'friendRequest' }>): void {
    if (m.t === 'friendRequest') {
      this.hooks.prompts.ask({
        key: 'friend',
        text: h('span', null, h('b', null, m.name), ' wants to be your friend.'),
        yesLabel: 'Accept',
        noLabel: 'Decline',
        until: performance.now() + FRIEND_LIMITS.requestMs,
        testid: 'friend-request',
        yes: () => this.hooks.send({ op: 'accept', from: m.from }),
        no: () => this.hooks.send({ op: 'decline', from: m.from }),
      });
      this.hooks.system(`${m.name} wants to be your friend. Press Y to accept or N to decline.`);
      return;
    }
    this.friends = m.friends;
    if (this.hooks.isOpen()) this.render();
  }

  /** Forget the list (disconnected: a new connection sends it again). */
  reset(): void {
    this.friends = null;
    if (this.hooks.isOpen()) this.render();
  }

  isFriend(name: string): boolean {
    const n = name.replace(/ \(guest\)$/, '').toLowerCase();
    return !!this.friends?.some((f) => f.name.toLowerCase() === n);
  }

  open(): void {
    this.removing = null;
    this.render();
    this.hooks.show(this.el);
  }

  private send(op: FriendOp): boolean {
    const ok = this.hooks.send(op);
    if (!ok) this.hooks.system('Friends need the world server, and you are playing offline.');
    return ok;
  }

  /** Friend commands. Returns false if the command isn't one of these. */
  command(cmd: string, arg: string): boolean {
    const a = arg.trim();
    switch (cmd) {
      case 'friends':
        this.open();
        return true;
      case 'friend':
        if (!a) this.open();
        else this.send({ op: 'add', name: a });
        return true;
      case 'faccept':
      case 'fdecline':
        if (!this.hooks.prompts.answerKey('friend', cmd === 'faccept')) this.hooks.system('You have no friend request.');
        return true;
      case 'unfriend': {
        const f = this.friends?.find((x) => x.name.toLowerCase() === a.toLowerCase());
        if (!f) this.hooks.system(a ? `${a} isn’t on your friends list.` : 'Remove whom? Type /unfriend Name.');
        else this.send({ op: 'remove', key: f.key });
        return true;
      }
      default:
        return false;
    }
  }

  private render(): void {
    Fields.keep(this.el, () => {
      clear(this.el);
      hideTip();
      const all = this.friends;
      const add = (): void => {
        const name = who.value.trim();
        if (!name || !this.send({ op: 'add', name })) return;
        this.fields.done('friend-add-name');
        who.value = '';
      };
      const who = this.fields.input('friend-add-name', '', { class: 'cs-select', placeholder: 'Player name', 'aria-label': 'Player name', disabled: !all }, add);
      const of = (online: boolean) => (all ?? []).filter((f) => f.online === online).map((f) => this.row(f));
      this.el.append(
        overWindow(
          {
            icon: 'users',
            name: 'Friends',
            how: () => tipBox('Friends see each other come online', 'Add a player who is in the world: they press Y to accept.', h('div', { class: 'muted' }, 'Or press Alt and click a player in the world.')),
            right: all ? [tip(h('span', { class: 'count-pill', tabindex: '0' }, h('b', null, `${all.length}/${FRIEND_LIMITS.maxFriends}`)), `${all.length} of at most ${FRIEND_LIMITS.maxFriends} friends`)] : [],
            onClose: () => this.hooks.hide(),
            cls: 'friends-win',
          },
          this.well.el(
            { 'data-testid': 'friends-list' },
            all === null ? h('div', { class: 'cs-note' }, 'Sign in and join the world to keep a friends list.') : null,
            all && !all.length ? h('div', { class: 'cs-note', 'data-testid': 'friends-empty' }, 'No friends yet.') : null,
            people('Online', of(true)),
            people('Offline', of(false)),
          ),
          h('footer', { class: 'bag-card-actions' }, who, h('button', { class: 'cs-btn', 'data-testid': 'friend-add-send', disabled: !all, onclick: add }, icon('add'), 'Add friend')),
        ),
      );
    });
  }

  private row(f: FriendsView['friends'][number]): HTMLElement {
    const asked = this.removing === f.key;
    const ask = (key: string | null) => () => ((this.removing = key), this.render());
    return h(
      'div',
      { class: `person ${f.online ? 'on' : ''} ${asked ? 'asked' : ''}`, 'data-online': String(f.online), 'data-testid': `friend-${f.name}` },
      personDisc(f.name, f.online),
      h('b', null, f.name),
      // Online or not shows in the disc's glow and the list's headings: said in words for screen readers.
      h('span', { class: 'sr-only' }, f.online ? ', online' : ', offline'),
      ...(asked
        ? [
            h('small', { class: 'bad' }, 'Remove from both lists?'),
            h('button', { class: 'cs-btn small', 'data-testid': 'friend-remove-yes', onclick: () => ((this.removing = null), this.send({ op: 'remove', key: f.key })) }, 'Remove'),
            h('button', { class: 'cs-btn small', onclick: ask(null) }, 'Keep'),
          ]
        : [
            f.online ? tip(h('button', { class: 'cs-btn bag-icon', 'aria-label': `Whisper to ${f.name}`, 'data-testid': `friend-whisper-${f.name}`, onclick: () => (this.hooks.hide(), this.hooks.whisper(f.name)) }, icon('chat')), 'Whisper') : null,
            tip(h('button', { class: 'cs-btn bag-icon', 'aria-label': `Remove ${f.name}`, 'data-testid': `friend-remove-${f.name}`, onclick: ask(f.key) }, icon('close')), 'Remove from your friends'),
          ]),
    );
  }
}
