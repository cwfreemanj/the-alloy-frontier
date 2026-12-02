/**
 * The contract board on the village square (docs/contracts.md): today's three contracts and the week's one. Take up to
 * three, work on them, and turn them in here. The authority (the world server, or this browser for a guest) counts
 * progress and pays; this only shows the board and sends what the player asks.
 */
import { CONTRACT_LIMITS, contractBoard, contractEnds, contractProgress, currentContracts, type Contract } from '@alloy/session';
import type { Session } from '../state/Session';
import { clear, h } from './dom';
import { panelHead } from './Panels';

export type ContractOp = 'take' | 'turnIn' | 'drop';

const left = (ms: number): string => {
  const m = Math.max(1, Math.round(ms / 60_000));
  const d = Math.floor(m / 1440);
  const hr = Math.floor((m % 1440) / 60);
  return d ? `${d} d ${hr} h` : hr ? `${hr} h ${m % 60} min` : `${m} min`;
};

export class ContractBoardPanel {
  readonly el = h('div', { class: 'overlay', role: 'dialog', 'aria-label': 'Contract board', 'data-testid': 'contract-board' });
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
    const now = Date.now();
    const board = contractBoard(now);
    const held = currentContracts(this.session.data, now).taken.length;
    const ends = contractEnds(now);
    const body = h('div', { class: 'panel-body', style: 'display:grid;gap:10px' });
    body.append(
      h('div', { class: 'small muted' }, 'Work posted by the people of Emberhold. Take a contract, do the work, and come back here to turn it in. Hunts and forge orders count from when you take them; deliveries are taken from your pack when you turn them in.'),
      h('div', { class: 'small', 'data-testid': 'contracts-held' }, `Holding ${held} of ${CONTRACT_LIMITS.active} · new daily contracts in ${left(ends.daily - now)} · weekly in ${left(ends.weekly - now)}`),
    );
    for (const c of board) body.append(this.card(c, now, held));
    this.el.append(h('div', { class: 'panel dialog', style: 'width:min(620px,96vw);max-height:90vh;overflow:auto' }, panelHead('Contract Board', this.onClose), body));
  }

  private card(c: Contract, now: number, held: number): HTMLElement {
    const p = contractProgress(this.session, c, now);
    const run = (op: ContractOp) => async () => {
      if (this.busy) return;
      this.busy = true;
      try {
        await this.onAct(op, c.id);
      } finally {
        this.busy = false;
        this.render();
      }
    };
    const reward = `${c.reward.coins} coins · ${c.reward.xp} XP${c.reward.blueprint ? ' · a blueprint' : ''}`;
    const state =
      p.status === 'done'
        ? h('span', { class: 'good' }, 'Turned in')
        : p.status === 'open'
          ? h('span', { class: 'muted' }, c.goal.type === 'deliver' ? `Need ${p.need}` : `0 of ${p.need}`)
          : h('span', { class: p.status === 'ready' ? 'good' : '' }, `${p.have} of ${p.need}${p.status === 'ready' ? ' · ready' : ''}`);
    const buttons =
      p.status === 'open'
        ? [h('button', { class: 'btn small primary', 'data-testid': `contract-take-${c.id}`, disabled: held >= CONTRACT_LIMITS.active, title: held >= CONTRACT_LIMITS.active ? 'You hold three contracts already' : '', onclick: run('take') }, 'Take')]
        : p.status === 'done'
          ? []
          : [
              h('button', { class: 'btn small primary', 'data-testid': `contract-turnin-${c.id}`, disabled: p.status !== 'ready', onclick: run('turnIn') }, 'Turn in'),
              h('button', { class: 'btn small', 'data-testid': `contract-drop-${c.id}`, title: 'Give it back (progress is lost)', onclick: run('drop') }, 'Drop'),
            ];
    return h(
      'div',
      { class: `card contract${p.status === 'done' ? ' disabled' : ''}`, style: 'cursor:default', 'data-testid': `contract-${c.id}` },
      h('div', { class: 'row', style: 'gap:8px;align-items:center' }, h('span', { class: 'tag', style: c.period === 'weekly' ? 'color:var(--ember)' : '' }, c.period), h('span', { class: 'ttl' }, c.title), h('span', { class: 'spacer' }), state),
      h('div', { class: 'sub' }, c.text),
      h('div', { class: 'row', style: 'gap:6px;align-items:center;margin-top:6px' }, h('span', { class: 'small muted' }, `Reward: ${reward}`), h('span', { class: 'spacer' }), ...buttons),
    );
  }
}
