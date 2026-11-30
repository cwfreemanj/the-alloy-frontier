/**
 * The party (docs/parties.md): the list of members with their health under the player's own bars, the
 * invite prompt (Y to join, N to decline), and the party commands typed in chat.
 */
import { PARTY_LIMITS, type PartyInfo, type PartyOp, type WorldServerMsg } from '@alloy/protocol';
import { clear, h } from './dom';

export interface PartyHooks {
  send(op: PartyOp): boolean;
  myId(): string | null;
  /** Health of a player in the world (null: not seen, e.g. too far or just joined). */
  healthOf(id: string): { hp: number; mhp: number } | null;
  /** Whether Y/N may answer an invite now (playing, not typing, no menu open). */
  canKey(): boolean;
  /** A line in the chat log, only for this player. */
  system(text: string): void;
}

export class PartyFrame {
  readonly el = h('div', { class: 'party', 'data-testid': 'party' });
  private list = h('div', { class: 'party-list' });
  private prompt = h('div', { class: 'party-invite', 'data-testid': 'party-invite' });
  party: PartyInfo | null = null;
  private invite: { from: string; name: string; until: number } | null = null;

  constructor(private hooks: PartyHooks) {
    this.el.append(this.prompt, this.list);
    // The buttons are used with the mouse free (chat open): don't take the focus from the chat box.
    this.el.addEventListener('mousedown', (e) => e.preventDefault());
    this.render();
    setInterval(() => this.tick(), 250);
    window.addEventListener('keydown', (e) => {
      if (!this.invite || e.repeat || (e.code !== 'KeyY' && e.code !== 'KeyN')) return;
      const t = e.target;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || !this.hooks.canKey()) return;
      this.answer(e.code === 'KeyY');
    });
  }

  /** Is this player in my party? */
  has(id: string): boolean {
    return !!this.party?.members.some((m) => m.id === id);
  }

  receive(m: Extract<WorldServerMsg, { t: 'party' | 'partyInvite' }>): void {
    if (m.t === 'partyInvite') {
      this.invite = { from: m.from, name: m.name, until: performance.now() + PARTY_LIMITS.inviteMs };
      this.hooks.system(`${m.name} invited you to a party. Press Y to join or N to decline (or /accept, /decline).`);
    } else {
      this.party = m.party;
      if (m.party?.members.some((x) => x.id === this.invite?.from)) this.invite = null;
    }
    this.render();
  }

  private answer(join: boolean): void {
    if (!this.invite) return;
    this.hooks.send({ op: join ? 'accept' : 'decline', from: this.invite.from });
    if (!join) this.hooks.system(`You declined ${this.invite.name}'s invite.`);
    this.invite = null;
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
        if (!this.invite) this.hooks.system('You have no party invite.');
        else this.answer(cmd === 'accept');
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
    if (this.invite && performance.now() > this.invite.until) {
      this.invite = null;
      this.render();
    }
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
    clear(this.prompt);
    if (this.invite) {
      this.prompt.append(
        h('div', null, h('b', null, this.invite.name), ' invites you to a party.'),
        h(
          'div',
          { class: 'row' },
          h('button', { class: 'btn primary', 'data-testid': 'party-accept', onclick: () => this.answer(true) }, 'Join (Y)'),
          h('button', { class: 'btn', 'data-testid': 'party-decline', onclick: () => this.answer(false) }, 'Decline (N)'),
        ),
      );
    }
    this.prompt.style.display = this.invite ? '' : 'none';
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
