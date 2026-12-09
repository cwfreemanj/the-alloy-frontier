/**
 * Quests (Dec 2026, docs/contracts.md): the tracker at the top right, and the quest log (N) in the middle of the screen.
 *
 * Every quest has a tier, common to mythic, coloured as gear and materials are: the story quests theirs (QuestDef.tier),
 * contracts from what they ask (contractTier). The tracker shows what you're doing now, the story step and the contracts
 * you hold, each with a bar; the log shows all of it: the story so far, what you hold, what the board has today, what's
 * done, and the titles you've earned. The rules (the session, the server for signed-in players) decide everything; this
 * only shows it, and asks for a title to be shown.
 */
import { benchMark } from '@alloy/frontier';
import { HONOURS, QUEST_LINE, TITLES, branchLevel, createQuestState, currentStep, describeProgress, earnedHonours, type QuestDef, type QuestState } from '@alloy/game-rules';
import { RARITY_LABEL, RARITY_ORDER, materialName, type MaterialId, type Rarity } from '@alloy/item-gen';
import { contractBoard, contractEnds, contractProgress, type Contract } from '@alloy/session';
import type { Session } from '../state/Session';
import { RARITY_COLORS } from '../entities/Weapons';
import { clear, h } from './dom';
import { icon } from './icons';
import './quests.css';

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A tier's name and colour: "Epic", purple. */
export const tierColor = (t: Rarity): string => RARITY_COLORS[t];

/** A small coloured badge naming a tier. */
export function tierBadge(t: Rarity, extra = ''): HTMLElement {
  return h('span', { class: `tier-badge t-${t} ${extra}`, 'data-tier': t }, h('i', { 'aria-hidden': 'true' }), RARITY_LABEL[t]);
}
const tierBadgeHtml = (t: Rarity): string => `<span class="tier-badge t-${t}" data-tier="${t}"><i aria-hidden="true"></i>${RARITY_LABEL[t]}</span>`;

/** A story quest's state as saved (the first one is `data.quest`, the rest `data.quests`). */
export function storyState(s: Session, def: QuestDef): QuestState {
  return def === QUEST_LINE[0] ? s.data.quest : (s.data.quests?.[def.id] ?? createQuestState(def));
}
const storyTier = (def: QuestDef): Rarity => def.tier ?? 'common';

/** A story step's progress, as rows: a label, how many of how many. */
function stepRows(def: QuestDef, st: QuestState): Array<{ label: string; have: number; need: number }> {
  const step = currentStep(def, st);
  if (!step) return [];
  return describeProgress(def, st).map((p) => {
    const [k, v] = p.includes(':') ? p.split(':') : ['', p];
    const [have, need] = v.split('/').map(Number);
    const stone = step.objective.type === 'marks' ? benchMark(k) : null;
    const label = stone ? stone.place : k ? materialName(k as MaterialId) : step.objective.type === 'kill' ? 'Defeated' : 'Progress';
    return { label, have, need };
  });
}

/** A contract the character holds or could take, with how far along it is. */
export interface ContractView {
  c: Contract;
  have: number;
  need: number;
  status: 'open' | 'taken' | 'ready' | 'done';
}
export function contractViews(s: Session, now = Date.now()): ContractView[] {
  return contractBoard(now).map((c) => ({ c, ...contractProgress(s, c, now) }));
}

/** "Hunt 4 Rime Stalkers", "Deliver 3 Frostbloom", "Forge 1 Rare piece or better". */
export const contractAsks = (c: Contract): string => c.title.replace(/^(Hunt|Forge)( to order)?: /, '$1 ').replace(/^Bounty: /, 'Bounty: ');

const left = (ms: number): string => {
  const m = Math.max(1, Math.round(ms / 60_000));
  const d = Math.floor(m / 1440);
  const hr = Math.floor((m % 1440) / 60);
  return d ? `${d}d ${hr}h` : hr ? `${hr}h ${m % 60}m` : `${m}m`;
};

const bar = (have: number, need: number, cls = ''): string => {
  const pct = need > 0 ? Math.round((100 * Math.min(have, need)) / need) : 100;
  return `<span class="qbar ${cls}${have >= need ? ' full' : ''}"><span style="width:${pct}%"></span></span>`;
};

/**
 * The tracker at the top right, as HTML (the HUD redraws it only when it changes): the story step you're on, with a bar
 * for each thing it asks, then the contracts you hold, then where the log is.
 */
export function trackerHtml(s: Session, now = Date.now()): string {
  const parts: string[] = [];
  const active = s.activeQuest();
  if (active) {
    const { def, state } = active;
    const step = currentStep(def, state);
    const t = storyTier(def);
    const rows = stepRows(def, state)
      .map((r) => `<div class="qt-row${r.have >= r.need ? ' done' : ''}"><span class="qt-l">${r.have >= r.need ? '✓' : '•'} ${esc(r.label)}</span><b>${r.have}/${r.need}</b>${bar(r.have, r.need)}</div>`)
      .join('');
    parts.push(
      `<section class="qt-story" style="--tier:${tierColor(t)}"><div class="qt-head"><span class="qt-kind">Story</span>${tierBadgeHtml(t)}<span class="qt-count">${state.stepIndex + 1}/${def.steps.length}</span></div>` +
        `<div class="qt-quest">${esc(def.name)}</div>` +
        (step ? `<div class="qt-step">${esc(step.title)}</div><div class="qt-desc">${esc(step.description)}</div>${rows ? `<div class="qt-rows">${rows}</div>` : ''}` : '') +
        `</section>`,
    );
  } else {
    parts.push(`<section class="qt-story" style="--tier:${tierColor('epic')}"><div class="qt-head"><span class="qt-kind">Story</span></div><div class="qt-quest">${esc(QUEST_LINE[QUEST_LINE.length - 1].name)}: done</div><div class="qt-desc">The forge stays open, and the contract board has work every day.</div></section>`);
  }
  const held = contractViews(s, now).filter((v) => v.status === 'taken' || v.status === 'ready');
  if (held.length) {
    const rows = held
      .map(
        (v) =>
          `<div class="qt-con${v.status === 'ready' ? ' ready' : ''}" style="--tier:${tierColor(v.c.tier)}"><span class="qt-gem" title="${RARITY_LABEL[v.c.tier]}"></span><span class="qt-l">${esc(contractAsks(v.c))}</span>` +
          (v.status === 'ready' ? `<b class="qt-ready">Turn in</b>` : `<b>${v.have}/${v.need}</b>`) +
          `${bar(v.have, v.need, 'thin')}</div>`,
      )
      .join('');
    parts.push(`<section class="qt-contracts"><div class="qt-head"><span class="qt-kind">Contracts</span><span class="qt-count">${held.length}/3</span></div>${rows}</section>`);
  }
  parts.push(`<div class="qt-hint"><kbd>N</kbd> Quest log</div>`);
  return parts.join('');
}

type Tab = 'active' | 'board' | 'done' | 'titles';

/** The quest log (N): everything you're doing, what's on offer, what's done, and your titles. */
export class QuestLogPanel {
  readonly el = h('div', { class: 'questlog-wrap', role: 'dialog', 'aria-label': 'Quest log', 'data-testid': 'quest-log' });
  private tab: Tab = 'active';

  constructor(
    private session: Session,
    private onClose: () => void,
    private onTitle: (id: string | null) => Promise<unknown>,
  ) {
    this.el.addEventListener('mousedown', (e) => {
      if (e.target === this.el) this.onClose();
    });
    this.render();
  }

  render(): void {
    clear(this.el);
    const now = Date.now();
    const views = contractViews(this.session, now);
    const held = views.filter((v) => v.status === 'taken' || v.status === 'ready');
    const open = views.filter((v) => v.status === 'open');
    const stories = QUEST_LINE.map((def) => ({ def, state: storyState(this.session, def) }));
    const doneCount = stories.filter((x) => x.state.completed).length + views.filter((v) => v.status === 'done').length;
    const tabs: Array<[Tab, string, string, number | null]> = [
      ['active', 'scroll', 'Active', held.length + stories.filter((x) => !x.state.completed && (x.def === QUEST_LINE[0] || storyState(this.session, QUEST_LINE[QUEST_LINE.indexOf(x.def) - 1]).completed)).length],
      ['board', 'notice', 'Contract board', open.length],
      ['done', 'check', 'Completed', doneCount],
      ['titles', 'crown', 'Titles', earnedHonours(this.session.data.progression).length],
    ];
    const body = this.tab === 'active' ? this.active(stories, held, now) : this.tab === 'board' ? this.board(open, now) : this.tab === 'done' ? this.done(stories, views) : this.titles();
    this.el.append(
      h(
        'div',
        { class: 'questlog' },
        h(
          'header',
          { class: 'ql-head' },
          icon('scroll'),
          h('h2', null, 'Quest log'),
          h('span', { class: 'ql-legend', 'aria-label': 'Tiers' }, ...RARITY_ORDER.map((r) => h('span', { class: `ql-dot t-${r}`, title: RARITY_LABEL[r] }))),
          h('span', { class: 'spacer' }),
          h('span', { class: 'ql-keys' }, h('kbd', null, 'N'), ' or ', h('kbd', null, 'Esc'), ' to close'),
          h('button', { class: 'ql-close', 'aria-label': 'Close', 'data-testid': 'quest-log-close', onclick: () => this.onClose() }, icon('close')),
        ),
        h(
          'nav',
          { class: 'ql-tabs', role: 'tablist' },
          ...tabs.map(([id, ic, label, n]) =>
            h('button', { class: `ql-tab${this.tab === id ? ' on' : ''}`, role: 'tab', 'aria-selected': this.tab === id ? 'true' : 'false', 'data-testid': `quest-tab-${id}`, onclick: () => ((this.tab = id), this.render()) }, icon(ic), label, n ? h('span', { class: 'ql-n' }, String(n)) : null),
          ),
        ),
        h('div', { class: 'ql-body' }, ...body),
      ),
    );
  }

  /** What you're doing: the story quest, then the contracts you hold. */
  private active(stories: Array<{ def: QuestDef; state: QuestState }>, held: ContractView[], now: number): HTMLElement[] {
    const out: HTMLElement[] = [];
    const current = this.session.activeQuest();
    out.push(h('h3', { class: 'ql-sec' }, 'Story'));
    if (current) out.push(this.storyCard(current.def, current.state, true));
    else out.push(h('p', { class: 'ql-empty' }, 'The story so far is done. More is coming; the contract board has work every day.'));
    const next = stories.find((x) => x.def !== current?.def && !x.state.completed);
    if (next && current) out.push(h('p', { class: 'ql-next' }, icon('lock'), `Next: ${next.def.name} (${RARITY_LABEL[storyTier(next.def)]}), when “${current.def.name}” is done.`));
    out.push(h('h3', { class: 'ql-sec' }, `Contracts you hold · ${held.length}/3`));
    if (held.length) out.push(h('div', { class: 'ql-grid' }, ...held.map((v) => this.contractCard(v, now))));
    else out.push(h('p', { class: 'ql-empty' }, 'None yet. Take up to three at the contract board on the village square, between the well and Bram’s stall.'));
    return out;
  }

  /** What the board has that you haven't taken. */
  private board(open: ContractView[], now: number): HTMLElement[] {
    const daily = open.filter((v) => v.c.period === 'daily');
    const weekly = open.filter((v) => v.c.period === 'weekly');
    const ends = contractEnds(now);
    return [
      h('p', { class: 'ql-note' }, icon('notice'), 'Take these at the contract board in Emberhold. The higher the tier, the bigger the reward: rare ones give a blueprint, epic ones rare materials too, legendary and mythic ones a title.'),
      h('h3', { class: 'ql-sec' }, `Today · new in ${left(ends.daily - now)}`),
      daily.length ? h('div', { class: 'ql-grid' }, ...daily.map((v) => this.contractCard(v, now))) : h('p', { class: 'ql-empty' }, 'You’ve taken or finished all of today’s.'),
      h('h3', { class: 'ql-sec' }, `This week · new in ${left(ends.weekly - now)}`),
      weekly.length ? h('div', { class: 'ql-grid' }, ...weekly.map((v) => this.contractCard(v, now))) : h('p', { class: 'ql-empty' }, 'You’ve taken or finished all of this week’s.'),
    ];
  }

  /** What's done: finished story quests and this board's finished contracts. */
  private done(stories: Array<{ def: QuestDef; state: QuestState }>, views: ContractView[]): HTMLElement[] {
    const story = stories.filter((x) => x.state.completed);
    const contracts = views.filter((v) => v.status === 'done');
    return [
      h('h3', { class: 'ql-sec' }, 'Story'),
      story.length
        ? h('div', { class: 'ql-list' }, ...story.map((x) => h('div', { class: 'ql-done', style: `--tier:${tierColor(storyTier(x.def))}` }, icon('check'), h('b', null, x.def.name), tierBadge(storyTier(x.def)), h('span', { class: 'muted' }, `${x.def.steps.length} steps`))))
        : h('p', { class: 'ql-empty' }, 'No story quest finished yet.'),
      h('h3', { class: 'ql-sec' }, 'Contracts (this day and week)'),
      contracts.length
        ? h('div', { class: 'ql-list' }, ...contracts.map((v) => h('div', { class: 'ql-done', style: `--tier:${tierColor(v.c.tier)}` }, icon('check'), h('b', null, contractAsks(v.c)), tierBadge(v.c.tier), h('span', { class: 'muted' }, `${v.c.reward.coins} coins`))))
        : h('p', { class: 'ql-empty' }, 'None turned in yet.'),
    ];
  }

  /** Titles: the honours (earned by deeds) and the branch titles (earned by skill); one can be shown above your name. */
  private titles(): HTMLElement[] {
    const p = this.session.data.progression;
    const shown = p.title ?? null;
    const choose = (id: string | null) => () => void this.onTitle(id).then(() => this.render());
    const honours = HONOURS.map((hd) => {
      const has = !!p.honours?.includes(hd.id);
      return h(
        'div',
        { class: `ql-title${has ? ' has' : ''}${shown === hd.id ? ' shown' : ''}`, style: `--tier:${tierColor(hd.tier)}`, 'data-testid': `honour-${hd.id}` },
        icon(has ? 'crown' : 'lock'),
        h('div', { class: 'ql-title-text' }, h('b', null, has ? hd.name : '???'), h('span', null, hd.how)),
        tierBadge(hd.tier),
        has ? h('button', { class: `ql-btn${shown === hd.id ? ' on' : ''}`, 'data-testid': `title-show-${hd.id}`, onclick: choose(shown === hd.id ? null : hd.id) }, shown === hd.id ? 'Shown' : 'Show') : null,
      );
    });
    const branch = TITLES.filter((t) => branchLevel(p, t.branch) >= t.level).map((t) =>
      h('div', { class: `ql-title has${shown === t.id ? ' shown' : ''}`, style: '--tier:#b9b4aa' }, icon('laurel'), h('div', { class: 'ql-title-text' }, h('b', null, t.name), h('span', null, `${t.branch[0].toUpperCase()}${t.branch.slice(1)} ${t.level}`)), h('button', { class: `ql-btn${shown === t.id ? ' on' : ''}`, onclick: choose(shown === t.id ? null : t.id) }, shown === t.id ? 'Shown' : 'Show')),
    );
    return [
      h('p', { class: 'ql-note' }, icon('crown'), 'The title you show is seen above your name by other players. Honours come from legendary and mythic contracts and from the story.'),
      h('h3', { class: 'ql-sec' }, 'Honours'),
      h('div', { class: 'ql-list' }, ...honours),
      h('h3', { class: 'ql-sec' }, 'Skill titles'),
      branch.length ? h('div', { class: 'ql-list' }, ...branch) : h('p', { class: 'ql-empty' }, 'Earned at Smithing, Crafting and Alchemy 25, 50 and 100.'),
    ];
  }

  private storyCard(def: QuestDef, state: QuestState, open: boolean): HTMLElement {
    const t = storyTier(def);
    const step = currentStep(def, state);
    const rows = stepRows(def, state);
    return h(
      'article',
      { class: `ql-story t-${t}`, 'data-testid': `quest-story-${def.id}` },
      h('header', null, h('span', { class: 'ql-kind' }, 'Story quest'), tierBadge(t), h('span', { class: 'spacer' }), h('span', { class: 'ql-steps-n' }, `Step ${Math.min(state.stepIndex + 1, def.steps.length)} of ${def.steps.length}`)),
      h('h4', null, def.name),
      h('div', { class: 'ql-progress' }, h('span', { style: `width:${Math.round((100 * state.stepIndex) / def.steps.length)}%` })),
      step
        ? h(
            'div',
            { class: 'ql-now' },
            h('div', { class: 'ql-now-title' }, icon('target'), step.title),
            h('p', null, step.description),
            ...rows.map((r) => h('div', { class: `ql-row${r.have >= r.need ? ' done' : ''}` }, h('span', null, r.label), h('span', { class: 'qbar', html: `<span style="width:${Math.round((100 * Math.min(r.have, r.need)) / r.need)}%"></span>` }), h('b', null, `${r.have}/${r.need}`))),
          )
        : null,
      open
        ? h(
            'ol',
            { class: 'ql-steps' },
            ...def.steps.map((s, i) => h('li', { class: i < state.stepIndex ? 'done' : i === state.stepIndex ? 'now' : 'later' }, i < state.stepIndex ? icon('check') : h('span', { class: 'ql-i' }, String(i + 1)), i <= state.stepIndex ? s.title : '…')),
          )
        : null,
    );
  }

  private contractCard(v: ContractView, now: number): HTMLElement {
    const c = v.c;
    const ends = contractEnds(now)[c.period] - now;
    const r = c.reward;
    const status = v.status === 'ready' ? h('span', { class: 'ql-status ready' }, icon('check'), 'Ready: turn it in at the board') : v.status === 'taken' ? h('span', { class: 'ql-status' }, 'In progress') : h('span', { class: 'ql-status open' }, 'On the board');
    return h(
      'article',
      { class: `ql-con ${v.status} t-${c.tier}`, 'data-testid': `quest-contract-${c.id}`, 'data-tier': c.tier },
      h('header', null, tierBadge(c.tier), h('span', { class: 'ql-kind' }, c.goal.type === 'hunt' ? (c.id.endsWith('.h2') ? 'Bounty' : 'Hunt') : c.goal.type === 'deliver' ? 'Delivery' : 'Forge order'), h('span', { class: 'spacer' }), h('span', { class: 'ql-time' }, icon('time'), left(ends))),
      h('h4', null, contractAsks(c)),
      h('p', null, c.text),
      v.status !== 'open' ? h('div', { class: 'ql-row' }, h('span', null, 'Progress'), h('span', { class: 'qbar', html: `<span style="width:${Math.round((100 * Math.min(v.have, v.need)) / v.need)}%"></span>` }), h('b', null, `${v.have}/${v.need}`)) : null,
      h(
        'div',
        { class: 'ql-pays' },
        h('span', null, icon('coin'), String(r.coins)),
        h('span', null, icon('rank'), `${r.xp} XP`),
        r.blueprint ? h('span', { class: `t-${r.blueprintRarity ?? 'rare'}` }, icon('scroll'), `${RARITY_LABEL[r.blueprintRarity ?? 'rare']} blueprint`) : null,
        ...(r.materials ?? []).map((m) => h('span', null, icon('ore'), `${m.count} ${materialName(m.material)}`)),
        r.honour ? h('span', { class: 'ql-honour' }, icon('crown'), `Title: ${HONOURS.find((x) => x.id === r.honour)?.name ?? r.honour}`) : null,
      ),
      status,
    );
  }
}
