/**
 * The chat box (docs/chat.md): a log at the bottom left and a line to type in. Enter (or /) opens it;
 * Enter sends, Esc closes. The server decides who hears what; every line is shown as plain text.
 */
import { CHAT_LIMITS, EMOTES, emoteDef, type ChatChannel, type WorldClientMsg, type WorldServerMsg } from '@alloy/protocol';
import { h } from './dom';
import { PeopleList, type PeopleHooks } from './People';

type Line = Extract<WorldServerMsg, { t: 'chat' }> | Extract<WorldServerMsg, { t: 'emote' }>;

export interface ChatHooks {
  /** Send to the world; false when offline. */
  send(m: Extract<WorldClientMsg, { t: 'chat' | 'emote' }>): boolean;
  /** Whether the chat may open now (in the world, no menu open). */
  canOpen(): boolean;
  /** The chat took the keyboard (release the mouse, stop moving). */
  opened(): void;
  /** The chat let go of the keyboard. */
  closed(): void;
  myId(): string | null;
  /** Names of the players in the world (to read "/w Some Name message"). */
  names(): string[];
  /** Other commands (parties: /invite, /leave...). True if it was one. */
  command(cmd: string, arg: string): boolean;
  /** The people list: who is in the world, and what this player may do with them. */
  people: Pick<PeopleHooks, 'list' | 'can' | 'isFriend' | 'isIgnored' | 'section'>;
}

/** The channels the channel button cycles through (whispers start with /w). */
const CYCLE: ChatChannel[] = ['say', 'world', 'party', 'guild'];
const CHANNEL_LABEL: Record<ChatChannel | 'system' | 'emote', string> = { say: 'Say', world: 'World', party: 'Party', guild: 'Guild', whisper: 'Whisper', system: 'System', emote: 'Emote' };
const MAX_LINES = 80;
const BUBBLE_MS = 6000;
/** How long an emote's animation plays (or until the player moves). */
const EMOTE_MS = 8000;

const HELP = [
  'Enter to chat, Esc to close. The button left of the box changes channel.',
  '/s message: players nearby (speech bubble)   /world message: everyone',
  '/p party   /g guild   /w Name message: whisper   /r message: reply',
  'Party: /invite Name   /accept   /decline   /leave   /kick Name   /lead Name',
  'Group: /lfg depths | boss | contracts | quest | any (list yourself or your party)   /lfg off',
  'Trade: stand near someone and type /trade Name',
  'Guild: /guild (window)   /gcreate Name   /ginvite Name   /gleave   /gmotd text   /g message',
  'Friends: /friends (window)   /friend Name   /unfriend Name   Alt: show the cursor, then click a player',
  'Ignore: /ignore Name (no chat, invites or requests from them)   /unignore Name   /ignored',
  `Emotes: ${EMOTES.map((e) => `/${e.id}`).join(' ')}`,
];

export class ChatBox {
  readonly el: HTMLElement;
  private log: HTMLElement;
  private input: HTMLInputElement;
  private chanBtn: HTMLButtonElement;
  private emoteMenu: HTMLElement;
  /** Players in the world, with actions (the 👥 button, or a name clicked in the log). */
  readonly people: PeopleList;
  /** What can be done with another player: the people list's buttons, also used by the click menu (PlayerMenu). */
  readonly actions: PeopleHooks;
  private channel: ChatChannel = 'say';
  private lastWhisper: string | null = null;
  private bubbles = new Map<string, { text: string; until: number }>();
  /** Emotes players started (for their animation): id -> emote and when it started. */
  readonly emotes = new Map<string, { e: string; at: number }>();
  typing = false;

  constructor(private hooks: ChatHooks) {
    this.log = h('div', { class: 'chat-log', 'data-testid': 'chat-log', role: 'log', 'aria-live': 'polite' });
    this.chanBtn = h('button', { class: 'chat-chan', type: 'button', title: 'Change channel', 'data-testid': 'chat-channel', onmousedown: (ev: Event) => ev.preventDefault(), onclick: () => this.cycle() }, 'Say');
    this.input = h('input', { class: 'chat-input', type: 'text', maxlength: String(CHAT_LIMITS.maxLength + 40), placeholder: 'Say something… (/help)', 'data-testid': 'chat-input', 'aria-label': 'Chat message' });
    this.emoteMenu = h(
      'div',
      { class: 'chat-emotes', 'data-testid': 'emote-menu' },
      ...EMOTES.map((e) => h('button', { type: 'button', class: 'btn', 'data-testid': `emote-${e.id}`, onmousedown: (ev: Event) => ev.preventDefault(), onclick: () => (this.emote(e.id), this.close()) }, e.label)),
    );
    const emoteBtn = h('button', { class: 'chat-chan', type: 'button', title: 'Emotes', 'data-testid': 'chat-emote-btn', onmousedown: (ev: Event) => ev.preventDefault(), onclick: () => this.emoteMenu.classList.toggle('open') }, '☺');
    this.actions = {
      ...hooks.people,
      whisper: (name) => {
        // From the people list (chat open) or the click menu / friends window (chat closed).
        if (!this.typing) return this.open(`/w ${name} `);
        this.input.value = `/w ${name} `;
        this.input.focus();
      },
      party: (name) => this.hooks.command('invite', name),
      trade: (name) => this.hooks.command('trade', name),
      guild: (name) => this.hooks.command('ginvite', name),
      friend: (name) => this.hooks.command('friend', name),
      ignore: (name) => this.hooks.command('ignore', name),
      unignore: (name) => this.hooks.command('unignore', name),
    };
    this.people = new PeopleList(this.actions);
    const peopleBtn = h('button', { class: 'chat-chan', type: 'button', title: 'Players in the world', 'data-testid': 'chat-people-btn', onmousedown: (ev: Event) => ev.preventDefault(), onclick: () => this.people.toggle() }, '👥');
    this.el = h('div', { class: 'chat', 'data-testid': 'chat' }, this.log, this.emoteMenu, this.people.el, h('div', { class: 'chat-row' }, this.chanBtn, this.input, emoteBtn, peopleBtn));

    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        const sent = this.submit(this.input.value);
        this.input.value = '';
        if (sent !== 'keep') this.close();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.input.value = '';
        this.close();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        this.cycle();
      }
    });
    this.input.addEventListener('blur', () => setTimeout(() => this.typing && document.activeElement !== this.input && this.close(), 0));
    window.addEventListener('keydown', (e) => {
      if (this.typing || e.repeat || !(e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Slash')) return;
      const t = e.target;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
      if (!this.hooks.canOpen()) return;
      e.preventDefault();
      this.open(e.code === 'Slash' ? '/' : '');
    });
  }

  open(prefill = ''): void {
    if (this.typing) return;
    this.typing = true;
    this.el.classList.add('open');
    this.hooks.opened();
    this.input.value = prefill;
    this.input.focus();
  }

  close(): void {
    if (!this.typing) return;
    this.typing = false;
    this.el.classList.remove('open');
    this.emoteMenu.classList.remove('open');
    this.people.close();
    if (document.activeElement === this.input) this.input.blur();
    this.hooks.closed();
  }

  private cycle(): void {
    const i = CYCLE.indexOf(this.channel);
    this.setChannel(CYCLE[(i + 1) % CYCLE.length]);
    this.input.focus();
  }

  private setChannel(ch: ChatChannel): void {
    this.channel = ch;
    this.chanBtn.textContent = CHANNEL_LABEL[ch];
    this.chanBtn.dataset.ch = ch;
  }

  /** Read what was typed: a command or a message in the current channel. 'keep': leave the box open. */
  submit(raw: string): 'sent' | 'keep' | 'none' {
    const text = raw.trim();
    if (!text) return 'none';
    if (!text.startsWith('/')) return this.say(this.channel, text);
    const [cmd, ...rest] = text.slice(1).split(' ');
    const body = rest.join(' ').trim();
    const c = cmd.toLowerCase();
    const switchTo = (ch: ChatChannel): 'sent' | 'keep' | 'none' => {
      if (body) return this.say(ch, body);
      this.setChannel(ch);
      return 'keep';
    };
    switch (c) {
      case 's':
      case 'say':
        return switchTo('say');
      case 'world':
      case 'y':
        return switchTo('world');
      case 'p':
      case 'party':
        return switchTo('party');
      // (/guild on its own opens the guild window: see the guild commands.)
      case 'g':
        return switchTo('guild');
      case 'w':
      case 'whisper':
      case 'tell': {
        const to = this.splitName(body);
        if (!to) return this.system('Whisper to whom? Type /w Name message.'), 'keep';
        if (!to.message) return this.system(`Type a message after the name: /w ${to.name} hello`), 'keep';
        this.lastWhisper = to.name;
        return this.say('whisper', to.message, to.name);
      }
      case 'r':
      case 'reply':
        if (!this.lastWhisper) return this.system('No one has whispered to you yet.'), 'keep';
        if (!body) return 'none';
        return this.say('whisper', body, this.lastWhisper);
      case 'e':
      case 'emote':
      case 'emotes':
        if (body && emoteDef(body.toLowerCase())) return this.emote(body.toLowerCase());
        this.emoteMenu.classList.add('open');
        return 'keep';
      case 'help':
      case '?':
        for (const l of HELP) this.system(l);
        return 'keep';
      default:
        if (emoteDef(c)) return this.emote(c);
        if (this.hooks.command(c, body)) return 'sent';
        this.system(`Unknown command /${cmd}. Type /help.`);
        return 'keep';
    }
  }

  /** "/w Some Name message": the longest known player name the text starts with, or else its first word. */
  private splitName(body: string): { name: string; message: string } | null {
    if (!body) return null;
    const lower = body.toLowerCase();
    const known = this.hooks
      .names()
      .flatMap((n) => [n, n.replace(/ \(guest\)$/, '')])
      .filter((n) => lower === n.toLowerCase() || lower.startsWith(`${n.toLowerCase()} `))
      .sort((a, b) => b.length - a.length)[0];
    const name = known ?? body.split(' ')[0];
    return { name, message: body.slice(name.length).trim() };
  }

  private say(ch: ChatChannel, text: string, to?: string): 'sent' | 'none' {
    if (!this.hooks.send({ t: 'chat', ch, text, ...(to ? { to } : {}) })) {
      this.system('Chat needs the world server, and you are playing offline.');
      return 'none';
    }
    return 'sent';
  }

  private emote(e: string): 'sent' | 'none' {
    if (!this.hooks.send({ t: 'emote', e })) {
      this.system('Emotes need the world server, and you are playing offline.');
      return 'none';
    }
    return 'sent';
  }

  /** A line only this player sees. */
  system(text: string): void {
    this.add('system', null, text);
  }

  /** A chat or emote message from the server. */
  receive(m: Line): void {
    const me = this.hooks.myId();
    const now = performance.now();
    if (m.t === 'emote') {
      const def = emoteDef(m.e);
      if (!def) return;
      this.add('emote', m, `${m.name} ${def.text}`);
      this.bubbles.set(m.from, { text: `*${def.text.replace(/[.!]$/, '')}*`, until: now + BUBBLE_MS });
      this.emotes.set(m.from, { e: m.e, at: now });
      return;
    }
    if (m.ch === 'system' || !m.from) return this.add('system', null, m.text);
    if (m.ch === 'whisper') {
      const mine = m.from === me;
      if (!mine) this.lastWhisper = m.name ?? null;
      return this.add('whisper', m, m.text, mine ? `To ${m.to}` : `From ${m.name}`);
    }
    if (m.ch === 'say') this.bubbles.set(m.from, { text: m.text, until: now + BUBBLE_MS });
    this.add(m.ch, m, m.text);
  }

  /** A player's speech bubble, while it lasts. */
  bubbleFor(id: string | null): string | null {
    if (!id) return null;
    const b = this.bubbles.get(id);
    if (!b) return null;
    if (performance.now() > b.until) {
      this.bubbles.delete(id);
      return null;
    }
    return b.text;
  }

  /** The emote a player is playing (it stops when they move; see the callers). */
  emoteOf(id: string | null): string | null {
    const x = id ? this.emotes.get(id) : undefined;
    if (!x) return null;
    if (performance.now() - x.at > EMOTE_MS) {
      this.emotes.delete(id!);
      return null;
    }
    return x.e;
  }

  stopEmote(id: string | null): void {
    if (id) this.emotes.delete(id);
  }

  /** Every system line, for the activity log (playtest 3 Dec: trades, invites, friends coming online). */
  onSystem: ((text: string) => void) | null = null;

  private add(ch: ChatChannel | 'system' | 'emote', m: Line | null, text: string, who?: string): void {
    if (ch === 'system') this.onSystem?.(text);
    const name = who ?? (m && m.t === 'chat' && ch !== 'emote' ? m.name : null);
    const nameEl = name
      ? h(
          'button',
          {
            type: 'button',
            class: 'chat-name',
            title: 'Whisper, invite or trade',
            onclick: () => {
              // That player's actions (whisper, party, trade, guild): the sender, or whoever a whisper of mine went to.
              const mine = m?.t === 'chat' && m.from === this.hooks.myId();
              const target = mine ? (m.ch === 'whisper' ? m.to : null) : m?.name;
              if (!target) return;
              if (!this.typing) this.open();
              this.people.open(target);
              this.input.focus();
            },
          },
          `${name}:`,
        )
      : null;
    const tag = ch === 'say' || ch === 'system' || ch === 'emote' ? null : h('span', { class: 'chat-tag' }, `[${CHANNEL_LABEL[ch]}]`);
    const line = h('div', { class: `chat-line ch-${ch}`, 'data-ch': ch }, tag, nameEl, nameEl ? ' ' : null, h('span', { class: 'chat-text' }, text));
    this.log.append(line);
    while (this.log.childElementCount > MAX_LINES) this.log.firstElementChild!.remove();
    this.log.scrollTop = this.log.scrollHeight;
  }
}
