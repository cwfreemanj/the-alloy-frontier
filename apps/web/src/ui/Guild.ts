/**
 * Guilds (docs/guilds.md): the guild window (/guild), the invite question (Y/N), and the guild commands
 * typed in chat. The server keeps the guild; this shows what it says and sends what the player asks.
 *
 * The window: the message of the day and the members on the left, and on the right the chosen one, what their rank can do, and
 * what you can do about them at the foot. You're chosen to begin with, with leaving and disbanding there.
 */
import { GUILD_LIMITS, RANK_LABEL, type GuildOp, type GuildRank, type GuildView, type WorldServerMsg } from '@alloy/protocol';
import { detailCard, effectRow } from './DetailCard';
import { clear, h } from './dom';
import { Fields } from './Fields';
import { people, personDisc } from './Friends';
import { icon } from './icons';
import type { Prompts } from './Prompts';
import { heading, overWindow } from './Station';
import { Well } from './Tiles';
import { hideTip, tip, tipBox } from './Tip';

export interface GuildHooks {
  send(op: GuildOp): boolean;
  prompts: Prompts;
  /** Show the window (a menu: the mouse is freed). */
  show(el: HTMLElement): void;
  hide(): void;
  isOpen(): boolean;
  system(text: string): void;
}

type Member = GuildView['members'][number];
/** What asks first: none of it can be taken back by the one who does it. */
type Grave = 'disband' | 'lead' | 'kick' | 'leave';

const RANK_ICON: Record<GuildRank, string> = { leader: 'crown', officer: 'rank', member: 'character' };
/** What each rank can do (the server checks: docs/guilds.md). */
const CAN: ReadonlyArray<{ icon: string; what: string; who: readonly GuildRank[]; more: string }> = [
  { icon: 'chat', what: 'Guild chat', who: ['leader', 'officer', 'member'], more: 'Type /g and a message. Every member who is online hears it.' },
  { icon: 'add', what: 'Invite players', who: ['leader', 'officer'], more: 'Anyone in the world who isn’t in a guild' },
  { icon: 'notice', what: 'Set the message', who: ['leader', 'officer'], more: 'Members see it when they come online' },
  { icon: 'leave', what: 'Remove members', who: ['leader', 'officer'], more: 'An officer can remove members, the leader officers too' },
  { icon: 'crown', what: 'Change ranks', who: ['leader'], more: 'Make officers, or hand the guild over' },
];

export class GuildUI {
  readonly el = h('div', { class: 'cs cs-over station', role: 'dialog', 'aria-label': 'Guild', 'data-testid': 'guild' });
  guild: GuildView | null = null;
  /** The member chosen (their key; null: yourself). */
  private chosen: string | null = null;
  /** What's been asked for and waits for a yes. */
  private asked: Grave | null = null;
  private readonly fields = new Fields();
  private readonly well = new Well();

  constructor(private hooks: GuildHooks) {}

  receive(m: Extract<WorldServerMsg, { t: 'guild' | 'guildInvite' }>): void {
    if (m.t === 'guildInvite') {
      this.hooks.prompts.ask({
        key: 'guild',
        text: h('span', null, h('b', null, m.name), ' invites you to the guild ', h('b', null, m.guild), '.'),
        yesLabel: 'Join',
        noLabel: 'Decline',
        until: performance.now() + GUILD_LIMITS.inviteMs,
        testid: 'guild-invite',
        yes: () => this.hooks.send({ op: 'accept', from: m.from }),
        no: () => this.hooks.send({ op: 'decline', from: m.from }),
      });
      this.hooks.system(`${m.name} invited you to the guild ${m.guild}. Press Y to join or N to decline.`);
      return;
    }
    const was = this.guild;
    this.guild = m.guild;
    // Coming into the world (or joining): the guild's message of the day.
    if (m.guild && !was && m.guild.motd) this.hooks.system(`${m.guild.name}: ${m.guild.motd}`);
    if (m.guild) this.hooks.prompts.drop('guild');
    if (this.hooks.isOpen()) this.render();
  }

  open(): void {
    this.asked = null;
    this.chosen = null;
    this.render();
    this.hooks.show(this.el);
  }

  /** Guild commands. Returns false if the command isn't one of these. */
  command(cmd: string, arg: string): boolean {
    const a = arg.trim();
    const send = (op: GuildOp): void => {
      if (!this.hooks.send(op)) this.hooks.system('Guilds need the world server, and you are playing offline.');
    };
    const member = (): string | null => {
      const m = this.guild?.members.find((x) => x.name.toLowerCase() === a.toLowerCase());
      if (!m) this.hooks.system(a ? `${a} isn’t in your guild.` : `Type a name: /${cmd} Name`);
      return m?.key ?? null;
    };
    switch (cmd) {
      case 'guild':
        this.open();
        return true;
      case 'gcreate':
        if (!a) this.hooks.system('Name your guild: /gcreate Name');
        else send({ op: 'create', name: a });
        return true;
      case 'ginvite':
        if (!a) this.hooks.system('Invite whom? Type /ginvite Name.');
        else send({ op: 'invite', name: a });
        return true;
      case 'gaccept':
      case 'gdecline':
        if (!this.hooks.prompts.answerKey('guild', cmd === 'gaccept')) this.hooks.system('You have no guild invite.');
        return true;
      case 'gleave':
        send({ op: 'leave' });
        return true;
      case 'gmotd':
        send({ op: 'motd', text: a });
        return true;
      case 'gkick':
      case 'gpromote':
      case 'gdemote':
      case 'glead': {
        const key = member();
        if (key) send({ op: cmd.slice(1) as 'kick' | 'promote' | 'demote' | 'lead', key });
        return true;
      }
      default:
        return false;
    }
  }

  private send(op: GuildOp): boolean {
    const ok = this.hooks.send(op);
    if (!ok) this.hooks.system('Guilds need the world server, and you are playing offline.');
    return ok;
  }

  private render(): void {
    Fields.keep(this.el, () => {
      clear(this.el);
      hideTip();
      this.el.append(this.guild ? this.inGuild(this.guild) : this.noGuild());
    });
  }

  private noGuild(): HTMLElement {
    const found = (): void => void (name.value.trim() && this.send({ op: 'create', name: name.value }) && this.fields.done('guild-name'));
    const name = this.fields.input('guild-name', '', { class: 'cs-select', maxlength: String(GUILD_LIMITS.nameMax), placeholder: 'Guild name', 'aria-label': 'Guild name' }, found);
    return overWindow(
      { icon: 'banner', name: 'Guild', how: 'A lasting group of players, with its own chat. Guests can’t join one.', onClose: () => this.hooks.hide(), cls: 'found-win' },
      h('div', { class: 'found' }, icon('banner'), h('p', null, 'You’re not in a guild. Found one, or ask a leader or officer to invite you.')),
      h('footer', { class: 'bag-card-actions' }, name, h('button', { class: 'cs-btn primary', 'data-testid': 'guild-create', onclick: found }, 'Found guild')),
    );
  }

  private inGuild(g: GuildView): HTMLElement {
    const staff = g.rank !== 'member';
    if (this.chosen && !g.members.some((m) => m.key === this.chosen)) this.chosen = this.asked = null;
    const now = g.members.find((m) => m.key === this.chosen) ?? g.members.find((m) => m.key === g.me) ?? g.members[0];
    const of = (online: boolean) => g.members.filter((m) => m.online === online).map((m) => this.row(g, m, m === now));
    return overWindow(
      {
        icon: 'banner',
        name: g.name,
        how: () => tipBox(g.name, 'Type /g and a message to talk to every member who is online.', h('div', { class: 'muted' }, 'Choose a member to see what you can do.')),
        right: [tip(h('span', { class: 'count-pill', tabindex: '0' }, h('b', null, `${g.members.length}/${GUILD_LIMITS.maxMembers}`)), `${g.members.length} of at most ${GUILD_LIMITS.maxMembers} members`)],
        onClose: () => this.hooks.hide(),
        cls: 'guild-win',
      },
      h(
        'div',
        { class: 'guild-cols' },
        h('section', { class: 'cs-panel bag' }, this.message(g, staff), this.well.el({ 'data-testid': 'guild-members' }, people('Online', of(true)), people('Offline', of(false))), staff ? this.invite() : null),
        now ? this.card(g, now) : h('section', { class: 'cs-panel bag-card' }),
      ),
    );
  }

  /** The message of the day: a box to change it for the leader and officers. */
  private message(g: GuildView, staff: boolean): HTMLElement | null {
    if (!staff) return g.motd ? h('div', { class: 'motd', 'data-testid': 'guild-motd' }, icon('notice'), h('p', null, g.motd)) : null;
    const set = (): void => void (this.send({ op: 'motd', text: box.value }) && this.fields.done('guild-motd-input'));
    const box = this.fields.input('guild-motd-input', g.motd, { class: 'cs-select', maxlength: String(GUILD_LIMITS.motdMax), placeholder: 'Message of the day', 'aria-label': 'Message of the day' }, set);
    return h('div', { class: 'motd' }, icon('notice'), box, tip(h('button', { class: 'cs-btn small', 'data-testid': 'guild-motd-save', onclick: set }, 'Set'), 'Members see it when they come online'));
  }

  private invite(): HTMLElement {
    const go = (): void => {
      if (!who.value.trim() || !this.send({ op: 'invite', name: who.value.trim() })) return;
      this.fields.done('guild-invite-name');
      who.value = '';
    };
    const who = this.fields.input('guild-invite-name', '', { class: 'cs-select', placeholder: 'Player name', 'aria-label': 'Player name' }, go);
    return h('footer', { class: 'bag-card-actions' }, who, h('button', { class: 'cs-btn', 'data-testid': 'guild-invite-send', onclick: go }, icon('add'), 'Invite'));
  }

  private row(g: GuildView, m: Member, on: boolean): HTMLElement {
    return h(
      'button',
      { class: `person ${m.online ? 'on' : ''} ${on ? 'selected' : ''}`, 'aria-pressed': String(on), 'data-online': String(m.online), 'data-testid': `guild-member-${m.name}`, onclick: () => ((this.chosen = m.key), (this.asked = null), this.render()) },
      personDisc(m.name, m.online),
      h('b', null, m.name, m.key === g.me ? h('i', null, 'you') : null),
      h('small', { class: `rank ${m.rank}` }, icon(RANK_ICON[m.rank]), RANK_LABEL[m.rank]),
      h('span', { class: 'sr-only' }, m.online ? ', online' : ', offline'),
    );
  }

  private card(g: GuildView, m: Member): HTMLElement {
    const me = m.key === g.me;
    const lead = g.rank === 'leader';
    return detailCard(
      'guild-card',
      null,
      personDisc(m.name, m.online),
      m.name,
      RANK_LABEL[m.rank],
      h('div', { class: 'bag-rating' }, h('span', { class: m.online ? 'good' : 'muted' }, m.online ? 'Online' : 'Offline')),
      [
        heading(`What ${m.rank === 'officer' ? 'an officer' : m.rank === 'leader' ? 'the leader' : 'a member'} can do`),
        h('div', { class: 'bag-fxs' }, ...CAN.map((c) => effectRow(icon(c.icon), c.what, c.who.includes(m.rank) ? '✓' : '–', c.more, c.who.includes(m.rank) ? '' : 'dormant'))),
      ],
      this.asked ? this.sure(g, m, this.asked) : me ? this.mine(lead) : this.about(g, m, lead),
    );
  }

  /** A yes or no in place of the buttons. */
  private sure(g: GuildView, m: Member, what: Grave): HTMLElement[] {
    const ask = (next: Grave | null) => () => ((this.asked = next), this.render());
    const yes = (): void => {
      this.send(what === 'lead' || what === 'kick' ? { op: what, key: m.key } : { op: what });
      ask(null)();
    };
    const alone = g.members.length === 1;
    const [why, label] = {
      disband: [`Disband ${g.name} for good?`, 'Disband'],
      lead: [`Make ${m.name} the leader? You become an officer.`, 'Hand over'],
      kick: [`Remove ${m.name} from the guild?`, 'Remove'],
      leave: [alone ? 'Leave? You’re the last member, so the guild ends.' : g.rank === 'leader' ? 'Leave? Your longest-serving officer, or else member, becomes leader.' : `Leave ${g.name}?`, 'Leave'],
    }[what];
    return [
      h('span', { class: 'bad foot-why' }, why!),
      h('button', { class: 'cs-btn bag-main', 'data-testid': `guild-${what}-yes`, onclick: yes }, label!),
      h('button', { class: 'cs-btn bag-main', onclick: ask(null) }, 'Cancel'),
    ];
  }

  private ask(what: Grave): () => void {
    return () => ((this.asked = what), this.render());
  }

  private mine(lead: boolean): Array<HTMLElement | null> {
    return [
      h('button', { class: 'cs-btn bag-main', 'data-testid': 'guild-leave', onclick: this.ask('leave') }, icon('leave'), 'Leave guild'),
      lead ? tip(h('button', { class: 'cs-btn bag-icon', 'aria-label': 'Disband', 'data-testid': 'guild-disband', onclick: this.ask('disband') }, icon('trash')), 'Disband the guild') : null,
    ];
  }

  private about(g: GuildView, m: Member, lead: boolean): Array<HTMLElement | null> {
    if (!lead && !(g.rank === 'officer' && m.rank === 'member')) return [];
    const rank = (op: 'promote' | 'demote') => () => void this.send({ op, key: m.key });
    return [
      lead && m.rank === 'member' ? h('button', { class: 'cs-btn primary bag-main', 'data-testid': `guild-promote-${m.name}`, onclick: rank('promote') }, icon('up'), 'Make officer') : null,
      lead && m.rank === 'officer' ? h('button', { class: 'cs-btn bag-main', 'data-testid': `guild-demote-${m.name}`, onclick: rank('demote') }, 'Make member') : null,
      lead ? tip(h('button', { class: 'cs-btn bag-icon', 'aria-label': 'Make leader', 'data-testid': `guild-lead-${m.name}`, onclick: this.ask('lead') }, icon('crown')), 'Hand the guild over') : null,
      tip(h('button', { class: `cs-btn ${lead ? 'bag-icon' : 'bag-main'}`, 'aria-label': 'Remove from the guild', 'data-testid': `guild-kick-${m.name}`, onclick: this.ask('kick') }, icon('leave'), lead ? null : 'Remove'), 'Remove from the guild'),
    ];
  }
}
