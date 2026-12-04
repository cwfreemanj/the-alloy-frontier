/**
 * A sub-panel docked under a list, with tabs and a handle to drag its height (playtest 3 Dec: repairs crowded the
 * forge's blueprints; "making the repair menu a sub-panel you can resize ... the blueprints crafting menu should take
 * precedence"). The list above keeps at least `keep` pixels: the dock can't push it below that. The height is
 * remembered in the browser per dock.
 */
import { h } from './dom';

export interface DockTab {
  id: string;
  label: string | Node;
  body: () => HTMLElement;
  /** Controls at the right of the tab bar while this tab is open (Repair all). */
  extra?: () => HTMLElement | null;
}

/** Storage keys keep the old name on purpose (AGENTS.md). */
const KEY = (id: string) => `alloy-frontier.dock.${id}`;

function stored(id: string, fallback: number): number {
  try {
    const v = Number(localStorage.getItem(KEY(id)));
    return Number.isFinite(v) && v > 0 ? v : fallback;
  } catch {
    return fallback;
  }
}

export class Dock {
  readonly el: HTMLElement;
  private height: number;
  constructor(
    private readonly id: string,
    private tabs: DockTab[],
    public active: string,
    opts: { height?: number; keep?: number; min?: number; onTab?: (id: string) => void } = {},
  ) {
    this.height = stored(id, opts.height ?? 190);
    this.el = h('div', { class: 'dock', 'data-testid': `dock-${id}` });
    this.keep = opts.keep ?? 220;
    this.min = opts.min ?? 72;
    this.onTab = opts.onTab;
  }
  private keep: number;
  private min: number;
  private onTab?: (id: string) => void;

  /** The tallest the dock may be: whatever leaves the list above its `keep`. */
  private maxHeight(): number {
    const col = this.el.parentElement;
    if (!col) return 420;
    const others = [...col.children].filter((c) => c !== this.el && !(c as HTMLElement).classList.contains('dock-grow')).reduce((n, c) => n + (c as HTMLElement).offsetHeight, 0);
    return Math.max(this.min, col.clientHeight - others - this.keep);
  }

  render(tabs = this.tabs): HTMLElement {
    this.tabs = tabs;
    if (!tabs.some((t) => t.id === this.active)) this.active = tabs[0]?.id ?? '';
    const tab = tabs.find((t) => t.id === this.active);
    const handle = h('div', { class: 'dock-handle', role: 'separator', 'aria-orientation': 'horizontal', 'aria-label': 'Drag to resize', title: 'Drag to resize', 'data-testid': `dock-${this.id}-handle` });
    const body = h('div', { class: 'dock-body' }, tab ? tab.body() : null);
    body.style.height = `${this.height}px`;
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      const y0 = e.clientY;
      const h0 = body.offsetHeight;
      // The forge scales its whole screen: a screen pixel is less (or more) than a layout pixel.
      const scale = body.getBoundingClientRect().height / (body.offsetHeight || 1) || 1;
      const move = (ev: PointerEvent) => {
        this.height = Math.round(Math.min(this.maxHeight(), Math.max(this.min, h0 - (ev.clientY - y0) / scale)));
        body.style.height = `${this.height}px`;
      };
      const up = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('lostpointercapture', up);
        try {
          localStorage.setItem(KEY(this.id), String(this.height));
        } catch {
          /* storage off: the height lasts this session */
        }
      };
      handle.addEventListener('pointermove', move);
      // However the drag ends: let go, cancelled, or the window lost the pointer (alt-tab).
      handle.addEventListener('lostpointercapture', up);
    });
    const bar = h(
      'div',
      { class: 'dock-tabs', role: 'tablist' },
      ...tabs.map((t) =>
        h(
          'button',
          {
            class: `dock-tab ${t.id === this.active ? 'on' : ''}`,
            role: 'tab',
            'aria-selected': String(t.id === this.active),
            'data-dock-tab': t.id,
            onclick: () => {
              this.active = t.id;
              this.onTab?.(t.id);
              this.render();
            },
          },
          t.label,
        ),
      ),
      h('span', { class: 'spacer' }),
      tab?.extra?.() ?? null,
    );
    this.el.replaceChildren(handle, bar, body);
    // Never taller than the room left once it's on the page (a small window, or a long list of tabs).
    requestAnimationFrame(() => {
      if (!this.el.isConnected) return;
      const max = this.maxHeight();
      if (body.offsetHeight > max) body.style.height = `${max}px`;
    });
    return this.el;
  }
}
