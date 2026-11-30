/**
 * Guilds (docs/guilds.md): the guild window (/guild), the invite question (Y/N), and the guild commands
 * typed in chat. The server keeps the guild; this shows what it says and sends what the player asks.
 */
import { GUILD_LIMITS, RANK_LABEL, type GuildOp, type GuildView, type WorldServerMsg } from '@alloy/protocol';
import { clear, h } from './dom';
import { panelHead } from './Panels';
import type { Prompts } from './Prompts';

export interface GuildHooks {
  send(op: GuildOp): boolean;
  prompts: Prompts;
  /** Show the window (a menu: the mouse is freed). */
  show(el: HTMLElement): void;
  hide(): void;
  isOpen(): boolean;
  system(text: string): void;
}

export class GuildUI {
  readonly el = h('div', { class: 'overlay', role: 'dialog', 'aria-label': 'Guild', 'data-testid': 'guild' });
  guild: GuildView | null = null;
  private disbandArmed = false;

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
    this.disbandArmed = false;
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

  private render(): void {
    clear(this.el);
    const g = this.guild;
    const body = h('div', { class: 'panel-body', style: 'display:grid;gap:10px' });
    if (!g) {
      const name = h('input', { class: 'chat-input', 'data-testid': 'guild-name', maxlength: String(GUILD_LIMITS.nameMax), placeholder: 'Guild name' });
      body.append(
        h('div', { class: 'small muted' }, 'You are not in a guild. Found one, or ask a guild’s leader or officer to invite you (/ginvite Name). Guild chat is /g message.'),
        h('div', { class: 'row', style: 'gap:6px' }, name, h('button', { class: 'btn primary', 'data-testid': 'guild-create', onclick: () => this.hooks.send({ op: 'create', name: name.value }) }, 'Found guild')),
      );
    } else {
      const lead = g.rank === 'leader';
      const staff = g.rank !== 'member';
      const online = g.members.filter((m) => m.online).length;
      body.append(h('div', { class: 'small muted' }, `${RANK_LABEL[g.rank]} · ${g.members.length}/${GUILD_LIMITS.maxMembers} members · ${online} online · guild chat: /g message`));
      if (staff) {
        const motd = h('input', { class: 'chat-input', 'data-testid': 'guild-motd-input', maxlength: String(GUILD_LIMITS.motdMax), value: g.motd, placeholder: 'Message of the day' });
        body.append(h('div', { class: 'row', style: 'gap:6px' }, motd, h('button', { class: 'btn', 'data-testid': 'guild-motd-save', onclick: () => this.hooks.send({ op: 'motd', text: motd.value }) }, 'Set')));
        const who = h('input', { class: 'chat-input', 'data-testid': 'guild-invite-name', placeholder: 'Player name' });
        body.append(h('div', { class: 'row', style: 'gap:6px' }, who, h('button', { class: 'btn', 'data-testid': 'guild-invite-send', onclick: () => who.value.trim() && this.hooks.send({ op: 'invite', name: who.value.trim() }) }, 'Invite')));
      } else if (g.motd) body.append(h('div', { class: 'guild-motd', 'data-testid': 'guild-motd' }, g.motd));
      const list = h('div', { class: 'guild-list', 'data-testid': 'guild-members' });
      for (const m of g.members) {
        const mine = m.key === g.me;
        const btn = (label: string, op: 'promote' | 'demote' | 'lead' | 'kick', title: string) => h('button', { class: 'party-btn', title, 'data-testid': `guild-${op}-${m.name}`, onclick: () => this.hooks.send({ op, key: m.key }) }, label);
        list.append(
          h(
            'div',
            { class: `guild-member${m.online ? ' on' : ''}`, 'data-testid': `guild-member-${m.name}` },
            h('span', { class: 'dot', title: m.online ? 'Online' : 'Offline' }),
            h('span', { class: 'nm' }, m.name, mine ? ' (you)' : ''),
            h('span', { class: `tag rank-${m.rank}` }, RANK_LABEL[m.rank]),
            h('span', { class: 'spacer' }),
            lead && !mine && m.rank === 'member' ? btn('Promote', 'promote', 'Make an officer') : null,
            lead && !mine && m.rank === 'officer' ? btn('Demote', 'demote', 'Make a member') : null,
            lead && !mine ? btn('Make leader', 'lead', 'Hand the guild over') : null,
            !mine && (lead || (g.rank === 'officer' && m.rank === 'member')) ? btn('Remove', 'kick', 'Remove from the guild') : null,
          ),
        );
      }
      body.append(list);
      body.append(
        h(
          'div',
          { class: 'row', style: 'gap:8px' },
          h('span', { class: 'spacer' }),
          lead
            ? h(
                'button',
                {
                  class: 'btn',
                  'data-testid': 'guild-disband',
                  onclick: () => {
                    if (!this.disbandArmed) {
                      this.disbandArmed = true;
                      this.render();
                    } else this.hooks.send({ op: 'disband' });
                  },
                },
                this.disbandArmed ? 'Click again to disband' : 'Disband',
              )
            : null,
          h('button', { class: 'btn', 'data-testid': 'guild-leave', onclick: () => this.hooks.send({ op: 'leave' }) }, 'Leave guild'),
        ),
      );
    }
    this.el.append(h('div', { class: 'panel dialog', style: 'width:min(620px,94vw);max-height:88vh;overflow:auto' }, panelHead(g ? g.name : 'Guild', () => this.hooks.hide()), body));
  }
}
