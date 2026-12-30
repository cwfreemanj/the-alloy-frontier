/**
 * The chat box (docs/chat.md): a log at the bottom left and a line to type in. Enter (or /) opens it;
 * Enter sends, Esc closes. The server decides who hears what; every line is shown as plain text.
 */
import { CHAT_HISTORY, CHAT_LIMITS, EMOTES, emoteDef, type ChatChannel, type ChatLineMsg, type WorldClientMsg, type WorldServerMsg } from '@alloy/protocol';
import { withoutSignIn } from '../edition';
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
  /** This copy of the game has accounts (the contest copy hasn't: edition.ts). */
  accounts?: boolean;
}

/** The channels the channel button cycles through (whispers start with /w). */
const CYCLE: ChatChannel[] = ['say', 'world', 'party', 'guild'];
const CHANNEL_LABEL: Record<ChatChannel | 'system' | 'emote', string> = { say: 'Say', world: 'World', party: 'Party', guild: 'Guild', whisper: 'Whisper', system: 'System', emote: 'Emote' };
const MAX_LINES = CHAT_HISTORY.shown;
const BUBBLE_MS = 6000;
/** Where the log is kept for a reload of the page (this tab only; docs/chat.md, "History"). */
const STORE = 'alloy-frontier.chat.v1';

/** A line in the log, as it's kept. */
interface Shown {
  ch: ChatChannel | 'system' | 'emote' | 'divider';
  text: string;
  /** The name shown before it ("Bea", "To Bea", "From Bea"). */
  who?: string;
  /** Whose actions a click on the name opens. */
  target?: string;
  /** For lines the server keeps: their id and when they were said (server time). */
  lid?: string;
  at?: number;
}
/** An emote's words for yourself: "waves." → "wave.", "shadowboxes." → "shadowbox.". */
export function youForm(text: string): string {
  return /^\w+(?:x|ch|sh|ss)es\b/.test(text) ? text.replace(/^(\w+?)es\b/, '$1') : text.replace(/^(\w+?)s\b/, '$1');
}

/** Whose emote is yours when there's no world server (offline): the game reads it with emoteOf(null). */
const LOCAL = 'local';
/** How long an emote's animation plays (or until the player moves). */
const EMOTE_MS = 8000;

/**
 * What /help says. The contest copy has no accounts (edition.ts), so it leaves out what needs one and says the rest on its own.
 */
export const chatHelp = (accounts: boolean): string[] => [
  'Enter to chat, Esc to close. The button left of the box changes channel.',
  ...(accounts
    ? ['/s message: players nearby (speech bubble)   /world message: everyone', '/p party   /g guild   /w Name message: whisper   /r message: reply']
    : ['/s message: players nearby (speech bubble)   /p message: your party']),
  'Party: /invite Name   /accept   /decline   /leave   /kick Name   /lead Name',
  'Group: /lfg depths | boss | contracts | quest | any (list yourself or your party)   /lfg off',
  ...(accounts ? ACCOUNT_HELP : ['Players: hold Alt to show the cursor, then click one']),
  'Ignore: /ignore Name (no chat, invites or requests from them)   /unignore Name   /ignored',
  `Records: /records (window: the best of every ${accounts ? 'signed-in ' : ''}character)`,
  `Emotes: ${EMOTES.map((e) => `/${e.id}`).join(' ')}`,
];
const ACCOUNT_HELP = [
  'Trade: stand near someone and type /trade Name',
  'Duel: /duel Name (they press Y; no loot, nothing lost)   /yield',
  'Guild: /guild (window)   /gcreate Name   /ginvite Name   /gleave   /gmotd text   /g message',
  'Friends: /friends (window)   /friend Name   /unfriend Name   Alt: show the cursor, then click a player',
];
/** The commands that need an account: world chat, whispers, trading, duels, guilds and friends. */
export const NEEDS_ACCOUNT = /^(world|y|g|w|whisper|tell|r|reply|trade|duel|yield|guild|g(create|invite|accept|decline|leave|motd|kick|promote|demote|lead)|friends?|unfriend|f(accept|decline))$/;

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
  private readonly accounts: boolean;
  private bubbles = new Map<string, { text: string; until: number }>();
  /** Emotes players started (for their animation): id -> emote and when it started. */
  readonly emotes = new Map<string, { e: string; at: number }>();
  typing = false;
  /** In the open chat: is its log at the newest line, or has the player scrolled up to read older ones? */
  private atEnd = true;
  private scrolledTo = 0;
  /** The log's lines, and whose they are (an account's character, or a guest). */
  private shown: Shown[] = [];
  private logOf: string | null = null;

  constructor(private hooks: ChatHooks) {
    this.accounts = hooks.accounts !== false;
    this.log = h('div', { class: 'chat-log', 'data-testid': 'chat-log', role: 'log', 'aria-live': 'polite' });
    this.log.addEventListener('scroll', () => {
      const { scrollTop, scrollHeight, clientHeight } = this.log;
      // (Only a scroll up leaves the newest line: the log changing size under a still one doesn't.)
      this.atEnd = scrollHeight - scrollTop - clientHeight < 8 || (this.atEnd && scrollTop >= this.scrolledTo);
      this.scrolledTo = scrollTop;
    });
    // Scrolling with the bar at its side doesn't take the focus from the chat box, which would close it.
    this.log.addEventListener('mousedown', (e) => e.preventDefault());
    // Less room for it (a party's list above, the emotes below): the newest line stays in sight.
    new ResizeObserver(() => this.toEnd()).observe(this.log);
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
      duel: (name) => this.hooks.command('duel', name),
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
        this.atEnd = true;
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
    this.typing = this.atEnd = true;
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
    this.toEnd();
    if (document.activeElement === this.input) this.input.blur();
    this.hooks.closed();
  }

  /** Keep the newest line in sight, unless older ones are being read. */
  private toEnd(): void {
    if (!this.typing || this.atEnd) this.log.scrollTop = this.log.scrollHeight;
  }

  private cycle(): void {
    const channels = this.accounts ? CYCLE : CYCLE.filter((c) => c !== 'world' && c !== 'guild');
    const i = channels.indexOf(this.channel);
    this.setChannel(channels[(i + 1) % channels.length]);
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
    if (!this.accounts && NEEDS_ACCOUNT.test(c)) return this.system(`/${c} isn’t in this version of the game. Type /help for what is.`), 'keep';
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
        for (const l of chatHelp(this.accounts)) this.system(l);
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
      // Offline: played on your own character only (14 Dec 2026: the emote wheel works anywhere).
      this.emoteHere(e);
      return 'none';
    }
    return 'sent';
  }

  /** Play an emote (the emote wheel): to people nearby when online (the server sends it back), here either way. */
  playEmote(e: string): void {
    if (!emoteDef(e)) return;
    if (this.emote(e) === 'sent') this.emoteHere(e, false);
  }

  /** Your own emote, played here at once (offline, or ahead of the server's echo). */
  private emoteHere(e: string, say = true): void {
    const def = emoteDef(e);
    if (!def) return;
    const me = this.hooks.myId() ?? LOCAL;
    if (say) this.add('emote', null, `You ${youForm(def.text)}`);
    this.emotes.set(me, { e, at: performance.now() });
  }

  /** A line only this player sees. */
  system(text: string): void {
    this.add('system', null, text);
  }

  /**
   * Whose log this is: the log is kept across a reload of the page for the same character. A different character
   * starts with their own (what was said to another isn't theirs to see).
   */
  useLog(who: string): void {
    if (who === this.logOf) return;
    let kept: Shown[] = [];
    try {
      const s = JSON.parse(sessionStorage.getItem(STORE) ?? 'null') as { who?: string; lines?: Shown[] } | null;
      if (s?.who === who && Array.isArray(s.lines)) kept = s.lines.filter((l) => l && typeof l.text === 'string' && typeof l.ch === 'string');
    } catch {
      // No storage (private mode) or something unreadable: start empty.
    }
    // The lines already shown stay when this is the first character; they're someone else's when switching.
    this.shown = [...kept, ...(this.logOf === null ? this.shown : [])].slice(-MAX_LINES);
    this.logOf = who;
    this.log.replaceChildren(...this.shown.map((l) => this.render(l)));
    this.toEnd();
    this.store();
  }

  private store(): void {
    if (!this.logOf) return;
    try {
      sessionStorage.setItem(STORE, JSON.stringify({ who: this.logOf, lines: this.shown }));
    } catch {
      // Full or unavailable: the log still works, it just won't survive a reload.
    }
  }

  /**
   * Recent lines the server kept, on coming into the world. Only those newer than any already shown are added (after a
   * reload or a reconnect, the rest are here already), under a line saying what they are.
   */
  history(lines: ChatLineMsg[]): void {
    const seen = new Set(this.shown.map((l) => l.lid).filter(Boolean));
    const newest = Math.max(0, ...this.shown.map((l) => l.at ?? 0));
    const fresh = lines.filter((l) => l.lid && !seen.has(l.lid) && (l.at ?? 0) > newest);
    if (!fresh.length) return;
    this.push({ ch: 'divider', text: this.shown.some((l) => l.lid) ? 'While you were away' : 'Recently' });
    for (const l of fresh) this.receive(l, true);
  }

  /** A chat or emote message from the server (`old`: from the history, so no speech bubble). */
  receive(m: Line, old = false): void {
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
    if (m.ch === 'system' || !m.name) return this.add('system', null, m.text);
    if (m.ch === 'whisper') {
      const mine = m.self === true || (!!m.from && m.from === me);
      if (!mine) this.lastWhisper = m.name ?? null;
      return this.add('whisper', m, m.text, mine ? `To ${m.to}` : `From ${m.name}`);
    }
    if (m.ch === 'say' && m.from && !old) this.bubbles.set(m.from, { text: m.text, until: now + BUBBLE_MS });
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
    const key = id ?? LOCAL;
    const x = this.emotes.get(key);
    if (!x) return null;
    if (performance.now() - x.at > EMOTE_MS) {
      this.emotes.delete(key);
      return null;
    }
    return x.e;
  }

  stopEmote(id: string | null): void {
    this.emotes.delete(id ?? LOCAL);
  }

  /** Every system line, for the activity log (playtest 3 Dec: trades, invites, friends coming online). */
  onSystem: ((text: string) => void) | null = null;

  private add(ch: ChatChannel | 'system' | 'emote', m: Line | null, text: string, who?: string): void {
    // The server tells guests to sign in for some things; the contest copy may not (edition.ts).
    if (ch === 'system' && !this.accounts) text = withoutSignIn(text);
    if (ch === 'system') this.onSystem?.(text);
    const name = who ?? (m && m.t === 'chat' && ch !== 'emote' ? m.name : undefined);
    // A click on the name opens that player's actions: the sender's, or, for a whisper of mine, whoever it went to.
    const mine = m?.t === 'chat' && (m.self === true || (!!m.from && m.from === this.hooks.myId()));
    const target = mine ? (m.ch === 'whisper' ? m.to : undefined) : m?.name;
    const lid = m?.t === 'chat' ? m.lid : undefined;
    const at = m?.t === 'chat' ? m.at : undefined;
    this.push({ ch, text, ...(name ? { who: name } : {}), ...(target ? { target } : {}), ...(lid ? { lid } : {}), ...(at ? { at } : {}) });
  }

  /** Add a line to the log (and to what's kept for a reload). */
  private push(l: Shown): void {
    this.shown.push(l);
    if (this.shown.length > MAX_LINES) this.shown.splice(0, this.shown.length - MAX_LINES);
    this.log.append(this.render(l));
    while (this.log.childElementCount > MAX_LINES) this.log.firstElementChild!.remove();
    this.toEnd();
    this.store();
  }

  private render(l: Shown): HTMLElement {
    if (l.ch === 'divider') return h('div', { class: 'chat-line chat-divider', 'data-ch': 'divider' }, h('span', null, l.text));
    const target = l.target;
    const nameEl = l.who
      ? h(
          'button',
          {
            type: 'button',
            class: 'chat-name',
            title: this.accounts ? 'Whisper, invite or trade' : 'Invite to your party, or ignore',
            onclick: () => {
              if (!target) return;
              if (!this.typing) this.open();
              this.people.open(target);
              this.input.focus();
            },
          },
          `${l.who}:`,
        )
      : null;
    const ch = l.ch;
    const tag = ch === 'say' || ch === 'system' || ch === 'emote' ? null : h('span', { class: 'chat-tag' }, `[${CHANNEL_LABEL[ch]}]`);
    return h('div', { class: `chat-line ch-${ch}`, 'data-ch': ch }, tag, nameEl, nameEl ? ' ' : null, h('span', { class: 'chat-text' }, l.text));
  }
}
