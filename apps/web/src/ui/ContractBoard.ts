/**
 * The contract board on the village square (docs/contracts.md): today's three contracts and the week's one, each a notice with
 * a picture of what it asks for, how far along it is, what it pays, and its button. Take up to three, work on them, and turn
 * them in here. The authority (the world server, or this browser for a guest) counts progress and pays; this only shows the
 * board and sends what the player asks.
 */
import { materialTotal } from '@alloy/crafting';
import { CONTRACT_LIMITS, contractBoard, contractEnds, contractProgress, currentContracts, type Contract } from '@alloy/session';
import type { Session } from '../state/Session';
import { clear, h } from './dom';
import { icon } from './icons';
import { thumb } from './ItemThumbs';
import { once, overWindow } from './Station';
import { hideTip, tip, tipBox } from './Tip';

export type ContractOp = 'take' | 'turnIn' | 'drop';

const left = (ms: number): string => {
  const m = Math.max(1, Math.round(ms / 60_000));
  const d = Math.floor(m / 1440);
  const hr = Math.floor((m % 1440) / 60);
  return d ? `${d} d ${hr} h` : hr ? `${hr} h ${m % 60} min` : `${m} min`;
};

const KIND: Record<Contract['goal']['type'], { label: string; icon: string; how: string }> = {
  hunt: { label: 'Hunt', icon: 'enemies', how: 'What you defeat after taking it counts' },
  deliver: { label: 'Delivery', icon: 'box', how: 'Taken from your bag when you turn it in' },
  forge: { label: 'Forge order', icon: 'smithing', how: 'What you make after taking it counts, at the anvil or the workbench. You keep it.' },
};

/** What a contract asks for, as its notice says it: "Hunt 4 Rime Stalkers", "Forge 2 pieces", "Defeat the Foundry Warden". */
export const contractAsks = (c: Contract): string => c.title.replace(/^Weekly: d/, 'D').replace(/^(Hunt|Forge)( to order)?: /, '$1 ');

export class ContractBoardPanel {
  readonly el = h('div', { class: 'cs cs-over station', role: 'dialog', 'aria-label': 'Contract board', 'data-testid': 'contract-board' });
  private busy = false;

  constructor(
    private session: Session,
    private onClose: () => void,
    private onAct: (op: ContractOp, id: string) => Promise<unknown>,
  ) {
    this.render();
  }

  render(): void {
    clear(this.el);
    hideTip();
    const now = Date.now();
    const held = currentContracts(this.session.data, now).taken.length;
    const ends = contractEnds(now);
    const most = CONTRACT_LIMITS.active;
    this.el.append(
      overWindow(
        {
          icon: 'notice',
          name: 'Contract board',
          how: () => tipBox('Work posted by the people of Emberhold', 'Take a contract, do the work, and come back here to turn it in.', h('div', { class: 'muted' }, `You can hold ${most} at a time.`)),
          right: [
            tip(
              h('span', { class: 'held', 'data-testid': 'contracts-held', tabindex: '0', role: 'img', 'aria-label': `Holding ${held} of ${most}` }, ...Array.from({ length: most }, (_, i) => h('i', { class: i < held ? 'on' : '' })), h('b', null, `${held}/${most}`)),
              `You hold ${held} of ${most} contracts`,
            ),
          ],
          onClose: this.onClose,
          cls: 'board-win',
        },
        h('div', { class: 'notices' }, ...contractBoard(now).map((c) => this.notice(c, now, held, ends[c.period] - now))),
      ),
    );
  }

  private picture(c: Contract): HTMLElement {
    const g = c.goal;
    if (g.type === 'hunt') return thumb({ enemy: g.enemy }, 'notice-pic foe', contractAsks(c));
    if (g.type === 'deliver') return thumb({ material: g.material }, 'notice-pic', contractAsks(c));
    return thumb({ blueprint: 'iron_longsword', rarity: g.masterwork ? 'rare' : 'common' }, 'notice-pic', contractAsks(c));
  }

  private notice(c: Contract, now: number, held: number, ends: number): HTMLElement {
    const p = contractProgress(this.session, c, now);
    const kind = KIND[c.goal.type];
    const weekly = c.period === 'weekly';
    // A delivery can be ready before it's taken: say what's carried.
    const have = p.status === 'open' && c.goal.type === 'deliver' ? Math.min(p.need, materialTotal(this.session.inventory, c.goal.material)) : p.have;
    const act = (op: ContractOp) =>
      once(() => {
        if (this.busy) return;
        this.busy = true;
        void this.onAct(op, c.id).finally(() => {
          this.busy = false;
          this.render();
        });
      });
    const full = held >= CONTRACT_LIMITS.active;
    const pay = (ic: string, text: string, what: string) => tip(h('span', null, icon(ic), text), what);
    const foot =
      p.status === 'done'
        ? [h('span', { class: 'notice-done good' }, icon('check'), 'Turned in')]
        : p.status === 'open'
          ? [tip(h('button', { class: 'cs-btn primary bag-main', 'data-testid': `contract-take-${c.id}`, disabled: full, onclick: act('take') }, 'Take'), full ? `You hold ${CONTRACT_LIMITS.active} already: turn one in or give one back` : null)]
          : [
              h('button', { class: 'cs-btn primary bag-main', 'data-testid': `contract-turnin-${c.id}`, disabled: p.status !== 'ready', onclick: act('turnIn') }, 'Turn in'),
              tip(h('button', { class: 'cs-btn bag-icon', 'aria-label': 'Give it back', 'data-testid': `contract-drop-${c.id}`, onclick: act('drop') }, icon('trash')), 'Give it back. What you’ve done for it is lost.'),
            ];
    return h(
      'section',
      { class: `cs-panel notice ${c.period} ${p.status}`, 'data-testid': `contract-${c.id}` },
      h('header', null, h('span', null, weekly ? 'This week' : 'Today'), tip(h('span', { class: 'notice-time' }, icon('time'), left(ends)), weekly ? 'Then the next week’s contract is posted' : 'Then the next day’s contracts are posted')),
      h('div', { class: 'notice-art' }, this.picture(c), tip(h('span', { class: 'notice-kind', role: 'img', 'aria-label': kind.label }, icon(kind.icon)), () => tipBox(kind.label, kind.how))),
      h('h3', null, contractAsks(c)),
      h('p', { class: 'cs-note bag-flavour' }, c.text),
      tip(
        h('div', { class: `bag-meter notice-meter ${have >= p.need ? 'full' : ''}` }, icon(kind.icon), h('span', { class: 'bag-meter-bar' }, h('span', { style: `width:${Math.round((100 * have) / p.need)}%` })), h('b', null, `${have}/${p.need}`)),
        p.status === 'open' ? (c.goal.type === 'deliver' ? 'What you carry of it' : kind.how) : p.status === 'ready' ? 'Ready to turn in' : kind.how,
      ),
      h(
        'div',
        { class: 'notice-pays', 'aria-label': 'It pays' },
        pay('coin', String(c.reward.coins), 'Coins'),
        pay('rank', String(c.reward.xp), 'XP toward your adventurer rank'),
        c.reward.blueprint ? pay('scroll', 'Blueprint', 'A found blueprint, into your bag') : null,
      ),
      h('footer', { class: 'bag-card-actions' }, ...foot),
    );
  }
}
