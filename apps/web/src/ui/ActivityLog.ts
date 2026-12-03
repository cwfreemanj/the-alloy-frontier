/**
 * The activity log (playtest 3 Dec: "a viewable/togglable system log for players to see history of items
 * received/dropped/traded/overall activities in the game"). H opens and closes it.
 *
 * Every message the game shows a player (gathering, buying and selling, trades, drops and pickups, forging, kills,
 * levels, the quest...) goes in it, sorted into kinds, with the time. It's kept per character in this browser (the
 * last 400), so it's still there after a reload. The rules' own records (the inventory's journal, the server's) are
 * unchanged: this is the player's history, not an audit.
 */
import { clear, h } from './dom';
import { icon } from './icons';

export type ActivityKind = 'items' | 'trade' | 'gather' | 'combat' | 'progress' | 'other';
export interface ActivityEntry {
  t: number;
  kind: ActivityKind;
  text: string;
  tone: 'info' | 'good' | 'warn';
}

const KINDS: Array<{ id: ActivityKind | 'all'; label: string; icon: string }> = [
  { id: 'all', label: 'All', icon: 'scroll' },
  { id: 'items', label: 'Items', icon: 'inventory' },
  { id: 'trade', label: 'Trade', icon: 'coin' },
  { id: 'gather', label: 'Gathering', icon: 'mining' },
  { id: 'combat', label: 'Combat', icon: 'weapon' },
  { id: 'progress', label: 'Progress', icon: 'rank' },
];

/** What kind of thing a message is about (from its words: the messages are the game's own). */
export function activityKind(text: string): ActivityKind {
  const t = text.toLowerCase();
  if (/\b(traded|trade|bought|sold|coins? from|trading post|standing|for \d+ coins?)\b/.test(t)) return 'trade';
  if (/^\+\d+ (?!health|stamina)|gather|deposit|depleted|regrows|rich deposit/.test(t)) return 'gather';
  if (/\b(dropped|picked up|found|made|forged|crafted|crafts?|brewed|received|gave you|you gave|repaired|equipped|unequipped|broke|discard|blueprint|scroll|salve|tonic)\b/.test(t)) return 'items';
  if (/\b(defeated|falls|killed|raid|raiders|elite|warden|guard broken|you wake)\b/.test(t)) return 'combat';
  if (/\b(mastery|rank|level|title|skill|quest|✓|perk|attribute|strength|dexterity|vitality|endurance|smithing|crafting|alchemy|mining|woodcutting|herbalism)\b/.test(t)) return 'progress';
  return 'other';
}

/** Storage keys keep the old name on purpose (AGENTS.md). */
const KEY = (owner: string) => `alloy-frontier.activity.${owner}`;
const MAX = 400;

export class ActivityLog {
  readonly el = h('div', { class: 'activity', 'data-testid': 'activity-log', role: 'log', 'aria-label': 'Activity log' });
  private entries: ActivityEntry[] = [];
  private owner = '';
  private filter: ActivityKind | 'all' = 'all';
  private query = '';
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    // Used with the mouse free: clicks here mustn't take the mouse back into the game.
    this.el.addEventListener('mousedown', (e) => e.stopPropagation());
  }

  get isOpen(): boolean {
    return this.el.classList.contains('open');
  }

  /** Whose log (a character's name): loads what this browser kept for them. */
  setOwner(name: string): void {
    if (name === this.owner) return;
    this.owner = name;
    try {
      const raw = JSON.parse(localStorage.getItem(KEY(name)) ?? '[]') as ActivityEntry[];
      this.entries = Array.isArray(raw) ? raw.filter((e) => e && typeof e.text === 'string' && Number.isFinite(e.t)).slice(-MAX) : [];
    } catch {
      this.entries = [];
    }
    if (this.isOpen) this.render();
  }

  add(text: string, tone: 'info' | 'good' | 'warn' = 'info', kind: ActivityKind = activityKind(text)): void {
    const clean = String(text).slice(0, 240);
    const last = this.entries[this.entries.length - 1];
    // The same message twice within a second (a repeated warning) is one entry.
    if (last && last.text === clean && Date.now() - last.t < 1000) return;
    this.entries.push({ t: Date.now(), kind, text: clean, tone });
    if (this.entries.length > MAX) this.entries.splice(0, this.entries.length - MAX);
    this.persist();
    if (this.isOpen) this.render();
  }

  private persist(): void {
    if (!this.owner || this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      try {
        localStorage.setItem(KEY(this.owner), JSON.stringify(this.entries));
      } catch {
        /* storage full or off: the log lasts this session */
      }
    }, 500);
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  open(): void {
    this.el.classList.add('open');
    this.render();
  }

  close(): void {
    this.el.classList.remove('open');
  }

  list(): readonly ActivityEntry[] {
    return this.entries;
  }

  private render(): void {
    clear(this.el);
    const shown = this.entries.filter((e) => (this.filter === 'all' || e.kind === this.filter) && (!this.query || e.text.toLowerCase().includes(this.query.toLowerCase())));
    const search = h('input', { class: 'activity-search', placeholder: 'Search', value: this.query, 'aria-label': 'Search the log', 'data-testid': 'activity-search' }) as HTMLInputElement;
    search.addEventListener('input', () => {
      this.query = search.value;
      const at = search.selectionStart;
      this.render();
      const again = this.el.querySelector<HTMLInputElement>('.activity-search');
      again?.focus();
      if (at !== null) again?.setSelectionRange(at, at);
    });
    // Keys typed in the search box are the search's, not the game's (W, H...).
    search.addEventListener('keydown', (e) => e.stopPropagation());
    const time = (t: number) => {
      const d = new Date(t);
      const today = new Date().toDateString() === d.toDateString();
      return `${today ? '' : `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} `}${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
    };
    this.el.append(
      h(
        'div',
        { class: 'activity-head' },
        icon('scroll'),
        h('b', null, 'Activity'),
        h('span', { class: 'small muted' }, ` ${shown.length}${shown.length !== this.entries.length ? ` of ${this.entries.length}` : ''}`),
        h('span', { class: 'spacer' }),
        h('span', { class: 'small dim' }, 'H to close · Alt for the mouse'),
        h('button', { class: 'party-btn', title: 'Close (H)', onclick: () => this.close() }, '✕'),
      ),
      h(
        'div',
        { class: 'activity-filters' },
        ...KINDS.map((k) => h('button', { class: `wb-filter ${this.filter === k.id ? 'on' : ''}`, 'data-activity-filter': k.id, onclick: () => ((this.filter = k.id), this.render()) }, icon(k.icon), k.label)),
        search,
      ),
      h(
        'div',
        { class: 'activity-list' },
        ...(shown.length
          ? shown
              .slice()
              .reverse()
              .map((e) => h('div', { class: `activity-row ${e.tone}`, 'data-kind': e.kind }, h('span', { class: 'activity-time' }, time(e.t)), h('span', { class: `activity-kind k-${e.kind}`, title: e.kind }, icon(KINDS.find((k) => k.id === e.kind)?.icon ?? 'info')), h('span', { class: 'activity-text' }, e.text)))
          : [h('div', { class: 'small muted', style: 'padding:8px' }, this.entries.length ? 'Nothing like that yet.' : 'Nothing yet. What you gather, buy, sell, trade, drop, make and fight shows up here.')]),
      ),
      h(
        'div',
        { class: 'activity-foot' },
        h('span', { class: 'spacer' }),
        h(
          'button',
          {
            class: 'party-btn',
            onclick: () => {
              this.entries = [];
              this.persist();
              this.render();
            },
          },
          'Clear',
        ),
      ),
    );
  }
}
