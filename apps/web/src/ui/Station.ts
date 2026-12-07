/**
 * The frame of a station's screen (the anvil, the workbench, Bram's shop): the same bar across the top as the character
 * screens, with the station's name where the game's is, its own tabs, what it trains or how you stand with its keeper, the
 * coins carried and a way out. Under it, the screens are laid out like the bag: things on the left, the chosen one's details
 * on the right, and what you do with it at the foot of those.
 */
import { h } from './dom';
import { icon } from './icons';
import { tip, tipBox } from './Tip';

export interface StationTab {
  id: string;
  icon: string;
  label: string;
  attrs?: Record<string, unknown>;
  /** Why it can't be opened (null: it can). */
  shut?: string | null;
  /** A number that wants attention (things to repair), red when `bad`. */
  n?: number;
  bad?: boolean;
}

export interface StationFrame {
  icon: string;
  name: string;
  tabs?: readonly StationTab[];
  open?: string;
  onTab?: (id: string) => void;
  right?: Array<Node | null>;
  coins: number;
  /** For tests: a name for the coins. */
  coinsId?: string;
  onClose: () => void;
}

/** A station's whole screen: its bar, and what's under it. */
export function stationFrame(f: StationFrame, ...body: Array<Node | null>): HTMLElement {
  return h(
    'div',
    { class: 'cs-frame' },
    h(
      'div',
      { class: 'cs-top st-top' },
      h('div', { class: 'cs-brand' }, icon(f.icon, 'cs-brand-ico'), h('h2', { class: 'st-name' }, f.name)),
      h(
        'nav',
        { class: 'cs-tabs', role: 'tablist' },
        ...(f.tabs ?? []).map((t) => {
          const b = h(
            'button',
            { ...t.attrs, class: `cs-tab ${t.id === f.open ? 'active' : ''}`, role: 'tab', 'aria-selected': String(t.id === f.open), 'aria-label': t.label, disabled: !!t.shut, onclick: () => f.onTab?.(t.id) },
            icon(t.icon),
            h('span', null, t.label),
            t.n ? h('i', { class: `st-n ${t.bad ? 'bad' : ''}` }, String(t.n)) : null,
          );
          return tip(b, t.shut ?? (() => (b.querySelector('span')!.clientWidth ? null : t.label)));
        }),
      ),
      h(
        'div',
        { class: 'cs-top-right' },
        ...(f.right ?? []),
        tip(h('span', { class: 'cs-coins', 'data-testid': f.coinsId }, icon('coins'), f.coins.toLocaleString('en-US')), 'Coins'),
        tip(h('button', { class: 'cs-close', onclick: f.onClose, 'aria-label': 'Close' }, icon('close')), () => tipBox('Close', h('div', { class: 'tip-key' }, 'Esc'))),
      ),
    ),
    h('main', { class: 'cs-main st-main' }, ...body),
  );
}

export interface OverWindow {
  icon: string;
  name: string;
  /** How it works, behind the "i" beside the name. */
  how?: string | (() => Node);
  /** Beside the way out: how many are held, who's online. */
  right?: Array<Node | null>;
  onClose: () => void;
  /** What closing does, if it's more than closing. */
  closing?: string;
  cls?: string;
}

/**
 * A window over the world, for what's between players and what's read in passing (a trade, the guild, friends, the contract
 * board): the world and the chat stay in view round it. It goes in a `.cs.cs-over.station`, which gives it the stations'
 * look: their frame, bar, lists, cards and buttons (station-look.css).
 */
export function overWindow(w: OverWindow, ...body: Array<Node | null>): HTMLElement {
  return h(
    'div',
    { class: `over-win ${w.cls ?? ''}`, role: 'document' },
    h(
      'header',
      { class: 'over-head' },
      icon(w.icon),
      h('h2', { class: 'st-name' }, w.name),
      w.how ? tip(h('span', { class: 'over-how', tabindex: '0', 'aria-label': 'How it works' }, icon('info')), w.how) : null,
      h('span', { class: 'spacer' }),
      ...(w.right ?? []),
      tip(h('button', { class: 'cs-close', 'aria-label': 'Close', onclick: w.onClose }, icon('close')), w.closing ?? 'Close (Esc)'),
    ),
    ...body,
  );
}

/** A level and how far it is to the next, small enough for the bar. */
export function levelChip(ic: string, level: number, frac: number, what: () => Node, testid?: string): HTMLElement {
  return tip(
    h('span', { class: 'st-level', 'data-testid': testid, tabindex: '0' }, icon(ic), h('b', null, String(level)), h('span', { class: 'thin-bar' }, h('span', { style: `width:${Math.round(100 * Math.max(0, Math.min(1, frac)))}%` }))),
    what,
  );
}

/**
 * For the buttons that make, buy and sell: they stay in one place while what they act on changes, so the second click of a
 * double-click would act on the next thing. Only the first counts.
 */
export const once = (run: () => void) => (e: MouseEvent): void => {
  if (e.detail < 2) run();
};

/** A price, on a tile or a button. */
export const price = (n: number): HTMLElement => h('span', { class: 'price' }, icon('coin'), n.toLocaleString('en-US'));

/** A heading over part of a station, in carved capitals on a gold rule (station-look.css): centred, or with its rule after it. */
export const heading = (text: string, centred = false): HTMLElement => h('h3', { class: `fs-h ${centred ? 'centred' : ''}` }, text);
