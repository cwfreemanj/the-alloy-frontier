/**
 * The party (docs/parties.md): the list of members with their health under the player's own bars, the
 * invite question (Y to join, N to decline), and the party commands typed in chat.
 */
import { PARTY_LIMITS, type PartyInfo, type PartyOp, type WorldServerMsg } from '@alloy/protocol';
import { clear, h, tellHeight } from './dom';
import type { Prompts } from './Prompts';

export interface PartyHooks {
  send(op: PartyOp): boolean;
  myId(): string | null;
  /** Health of a player in the world (null: not seen, e.g. too far or just joined). */
  healthOf(id: string): { hp: number; mhp: number } | null;
  /** Where invites are asked (Y/N). */
  prompts: Prompts;
  /** A line in the chat log, only for this player. */
  system(text: string): void;
}

export class PartyFrame {
  readonly el = h('div', { class: 'party', 'data-testid': 'party' });
  private list = h('div', { class: 'party-list' });
  party: PartyInfo | null = null;

  constructor(private hooks: PartyHooks) {
    this.el.append(hooks.prompts.el, this.list);
    // The buttons are used with the mouse free (chat open): don't take the focus from the chat box.
    this.el.addEventListener('mousedown', (e) => e.preventDefault());
    this.render();
    tellHeight(this.el, '--party-height');
    setInterval(() => this.tick(), 250);
  }

  /** Is this player in my party? */
  has(id: string): boolean {
    return !!this.party?.members.some((m) => m.id === id);
  }

  receive(m: Extract<WorldServerMsg, { t: 'party' | 'partyInvite' }>): void {
    if (m.t === 'partyInvite') {
      this.hooks.prompts.ask({
        key: 'party',
        text: h('span', null, h('b', null, m.name), ' invites you to a party.'),
        yesLabel: 'Join',
        noLabel: 'Decline',
        until: performance.now() + PARTY_LIMITS.inviteMs,
        testid: 'party-invite',
        yes: () => this.hooks.send({ op: 'accept', from: m.from }),
        no: () => (this.hooks.send({ op: 'decline', from: m.from }), this.hooks.system(`You declined ${m.name}'s invite.`)),
      });
      this.hooks.system(`${m.name} invited you to a party. Press Y to join or N to decline (or /accept, /decline).`);
    } else {
      this.party = m.party;
      if (m.party) this.hooks.prompts.drop('party');
    }
    this.render();
  }

  /**
   * A party command typed in chat. Returns false if the text isn't one.
   * /invite Name, /accept, /decline, /leave, /kick Name, /lead Name.
   */
  command(cmd: string, arg: string): boolean {
    const member = (): string | null => {
      const want = arg.trim().toLowerCase().replace(/ \(guest\)$/, '');
      const m = this.party?.members.find((x) => x.name.toLowerCase() === want || x.name.toLowerCase().replace(/ \(guest\)$/, '') === want);
      if (!m) this.hooks.system(want ? `${arg.trim()} isn’t in your party.` : `Type a name: /${cmd} Name`);
      return m?.id ?? null;
    };
    const send = (op: PartyOp): void => {
      if (!this.hooks.send(op)) this.hooks.system('Parties need the world server, and you are playing offline.');
    };
    switch (cmd) {
      case 'invite':
      case 'inv':
        if (!arg.trim()) this.hooks.system('Invite whom? Type /invite Name.');
        else send({ op: 'invite', name: arg.trim() });
        return true;
      case 'accept':
      case 'decline':
        if (!this.hooks.prompts.answerKey('party', cmd === 'accept')) this.hooks.system('You have no party invite.');
        return true;
      case 'leave':
        send({ op: 'leave' });
        return true;
      case 'kick':
      case 'lead':
      case 'promote': {
        const id = member();
        if (id) send({ op: cmd === 'kick' ? 'kick' : 'lead', id });
        return true;
      }
      default:
        return false;
    }
  }

  private tick(): void {
    for (const row of this.list.querySelectorAll<HTMLElement>('[data-member]')) {
      const id = row.dataset.member!;
      const s = this.hooks.healthOf(id);
      const fill = row.querySelector<HTMLElement>('.fill')!;
      fill.style.width = s ? `${Math.max(0, Math.min(100, (s.hp / Math.max(1, s.mhp)) * 100))}%` : '0%';
      row.classList.toggle('away', !s);
      row.classList.toggle('down', !!s && s.hp <= 0);
    }
  }

  private render(): void {
    clear(this.list);
    const p = this.party;
    if (!p) return;
    const me = this.hooks.myId();
    const lead = p.leader === me;
    this.list.append(
      h('div', { class: 'party-head' }, h('span', null, `Party ${p.members.length}/${PARTY_LIMITS.maxSize}`), h('span', { class: 'spacer' }), h('button', { class: 'party-btn', 'data-testid': 'party-leave', title: 'Leave the party', onclick: () => this.hooks.send({ op: 'leave' }) }, 'Leave')),
    );
    for (const m of p.members) {
      const mine = m.id === me;
      this.list.append(
        h(
          'div',
          { class: `party-member${mine ? ' me' : ''}`, 'data-member': m.id, 'data-testid': `party-member-${m.name}` },
          h(
            'div',
            { class: 'row' },
            m.id === p.leader ? h('span', { class: 'party-lead', title: 'Party leader' }, '★') : null,
            h('span', { class: 'nm' }, m.name),
            h('span', { class: 'spacer' }),
            lead && !mine ? h('button', { class: 'party-btn', title: 'Make leader', onclick: () => this.hooks.send({ op: 'lead', id: m.id }) }, '★') : null,
            lead && !mine ? h('button', { class: 'party-btn', title: 'Remove from party', 'data-testid': `party-kick-${m.name}`, onclick: () => this.hooks.send({ op: 'kick', id: m.id }) }, '✕') : null,
          ),
          h('div', { class: 'bar' }, h('div', { class: 'fill' })),
        ),
      );
    }
    this.tick();
  }
}
