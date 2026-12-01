/**
 * Friends (docs/friends.md): the friends window (/friends), the request question (Y/N), and the friend commands typed
 * in chat. The server keeps the lists; this shows what it says and sends what the player asks.
 */
import { FRIEND_LIMITS, type FriendOp, type FriendsView, type WorldServerMsg } from '@alloy/protocol';
import { clear, h } from './dom';
import { panelHead } from './Panels';
import type { Prompts } from './Prompts';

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

export class FriendsUI {
  readonly el = h('div', { class: 'overlay', role: 'dialog', 'aria-label': 'Friends', 'data-testid': 'friends' });
  /** The list (null: not signed in to the world, or not sent yet). */
  friends: FriendsView['friends'] | null = null;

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
    this.render();
    this.hooks.show(this.el);
  }

  private send(op: FriendOp): void {
    if (!this.hooks.send(op)) this.hooks.system('Friends need the world server, and you are playing offline.');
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
    clear(this.el);
    const body = h('div', { class: 'panel-body', style: 'display:grid;gap:10px' });
    const who = h('input', { class: 'chat-input', 'data-testid': 'friend-add-name', placeholder: 'Player name' });
    body.append(
      h('div', { class: 'small muted' }, 'Friends see each other come online. Add a player who is in the world: they press Y to accept. You can also press Alt and click a player in the world.'),
      h('div', { class: 'row', style: 'gap:6px' }, who, h('button', { class: 'btn', 'data-testid': 'friend-add-send', onclick: () => who.value.trim() && this.send({ op: 'add', name: who.value.trim() }) }, 'Add friend')),
    );
    if (this.friends === null) body.append(h('div', { class: 'small muted' }, 'Sign in and join the world to keep a friends list.'));
    else if (!this.friends.length) body.append(h('div', { class: 'small muted', 'data-testid': 'friends-empty' }, 'No friends yet.'));
    else {
      const online = this.friends.filter((f) => f.online).length;
      body.append(h('div', { class: 'small muted' }, `${this.friends.length}/${FRIEND_LIMITS.maxFriends} friends · ${online} online`));
      const list = h('div', { class: 'guild-list', 'data-testid': 'friends-list' });
      for (const f of this.friends)
        list.append(
          h(
            'div',
            { class: `guild-member${f.online ? ' on' : ''}`, 'data-testid': `friend-${f.name}` },
            h('span', { class: 'dot', title: f.online ? 'Online' : 'Offline' }),
            h('span', { class: 'nm' }, f.name),
            h('span', { class: 'small muted' }, f.online ? 'online' : 'offline'),
            h('span', { class: 'spacer' }),
            f.online ? h('button', { class: 'party-btn', 'data-testid': `friend-whisper-${f.name}`, onclick: () => (this.hooks.hide(), this.hooks.whisper(f.name)) }, 'Whisper') : null,
            h('button', { class: 'party-btn', 'data-testid': `friend-remove-${f.name}`, title: 'Remove from your friends (both lists)', onclick: () => this.send({ op: 'remove', key: f.key }) }, 'Remove'),
          ),
        );
      body.append(list);
    }
    this.el.append(h('div', { class: 'panel dialog', style: 'width:min(520px,94vw);max-height:88vh;overflow:auto' }, panelHead('Friends', () => this.hooks.hide()), body));
  }
}
