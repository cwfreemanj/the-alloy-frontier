/**
 * Looking for a group (docs/parties.md): the list at the top of the people list, listing yourself (or your party, as its
 * leader), asking a listed player to take you, and /lfg in chat. The server keeps the list and decides.
 */
import { LFG_NAMES, LFG_WHAT, PARTY_LIMITS, isLfgWhat, type LfgEntry, type LfgOp, type LfgWhat, type WorldServerMsg } from '@alloy/protocol';
import { h } from './dom';
import type { Prompts } from './Prompts';

export interface LfgHooks {
  send(op: LfgOp): boolean;
  myId(): string | null;
  /** My party's leader (null: not in a party). */
  leader(): string | null;
  /** Invite someone to the party (the usual /invite). */
  invite(name: string): void;
  whisper(name: string): void;
  prompts: Prompts;
  system(text: string): void;
}

/** Short labels for the buttons. */
const SHORT: Record<LfgWhat, string> = { depths: 'Depths', boss: 'Boss', contracts: 'Contracts', quest: 'Quest', any: 'Anything' };
const GUEST = / \(guest\)$/;

export class Lfg {
  list: LfgEntry[] = [];

  constructor(private hooks: LfgHooks) {}

  /** My own listing, or my party's (through its leader). */
  get mine(): LfgEntry | null {
    const me = this.hooks.myId();
    const lead = this.hooks.leader() ?? me;
    return this.list.find((e) => e.id === lead) ?? null;
  }

  receive(m: Extract<WorldServerMsg, { t: 'lfg' | 'lfgAsk' }>): void {
    if (m.t === 'lfg') {
      this.list = m.list;
      return;
    }
    const name = m.name.replace(GUEST, '');
    this.hooks.prompts.ask({
      key: `lfg-${m.from}`,
      text: h('span', null, h('b', null, m.name), ' asks to join you.'),
      yesLabel: 'Invite',
      noLabel: 'Not now',
      until: performance.now() + PARTY_LIMITS.inviteMs,
      testid: 'lfg-ask',
      yes: () => this.hooks.invite(name),
      no: () => undefined,
    });
  }

  private send(op: LfgOp): void {
    if (!this.hooks.send(op)) this.hooks.system('Finding a group needs the world server, and you are playing offline.');
  }

  /** /lfg depths | boss | contracts | quest | any, /lfg off. False if the text isn't one. */
  command(cmd: string, arg: string): boolean {
    if (cmd !== 'lfg') return false;
    const a = arg.trim().toLowerCase();
    if (a === 'off' || a === 'stop' || a === 'clear') this.send({ op: 'clear' });
    else if (isLfgWhat(a)) this.send({ op: 'list', what: a });
    else this.hooks.system(`Looking for a group: /lfg ${LFG_WHAT.join(' | ')} (what for), or /lfg off. The list is at the top of the people list (👥).`);
    return true;
  }

  /** The section at the top of the people list. */
  section(): HTMLElement {
    const me = this.hooks.myId();
    const leader = this.hooks.leader();
    const mine = this.mine;
    const canList = !leader || leader === me;
    const head = h('div', { class: 'lfg-head' }, h('b', null, `Looking for a group${this.list.length ? ` (${this.list.length})` : ''}`));
    const mineRow = mine
      ? h('div', { class: 'lfg-mine' }, h('span', { class: 'small' }, `${leader ? 'Your party is' : 'You’re'} listed: ${LFG_NAMES[mine.what]}`), h('span', { class: 'spacer' }), mine.id === me ? h('button', { class: 'party-btn', 'data-testid': 'lfg-stop', onclick: () => this.send({ op: 'clear' }) }, 'Stop') : null)
      : canList
        ? h(
            'div',
            { class: 'lfg-mine' },
            h('span', { class: 'small muted' }, leader ? 'Find more for your party:' : 'List me for:'),
            ...LFG_WHAT.map((w) => h('button', { class: 'party-btn', 'data-testid': `lfg-list-${w}`, title: LFG_NAMES[w], onclick: () => this.send({ op: 'list', what: w }) }, SHORT[w])),
          )
        : h('div', { class: 'lfg-mine small muted' }, 'Your party’s leader can list the party.');
    const rows = this.list
      .filter((e) => e.id !== me)
      .map((e) => {
        const name = e.name.replace(GUEST, '');
        const inMine = !!leader && e.id === leader;
        return h(
          'div',
          { class: 'chat-person lfg-entry', 'data-testid': `lfg-${name}` },
          h('span', { class: 'nm' }, e.name),
          h('span', { class: 'small muted' }, ` ${e.rank !== null ? `Lv ${e.rank} · ` : ''}${LFG_NAMES[e.what]}${e.size > 1 ? ` · party ${e.size}/${PARTY_LIMITS.maxSize}` : ''}`),
          h('span', { class: 'spacer' }),
          // Someone alone can be invited by anyone who can invite; a listed party is asked.
          !inMine && e.size === 1 && canList ? h('button', { class: 'party-btn', 'data-testid': `lfg-invite-${name}`, onclick: () => this.hooks.invite(name) }, 'Invite') : null,
          !inMine && !leader ? h('button', { class: 'party-btn', 'data-testid': `lfg-ask-${name}`, onclick: () => this.send({ op: 'ask', id: e.id }) }, 'Ask to join') : null,
          h('button', { class: 'party-btn', onclick: () => this.hooks.whisper(name) }, 'Whisper'),
        );
      });
    return h('div', { class: 'lfg', 'data-testid': 'lfg' }, head, mineRow, ...rows);
  }
}
