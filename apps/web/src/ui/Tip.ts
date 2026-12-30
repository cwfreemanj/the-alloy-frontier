/**
 * Tooltips for the menus: the words that used to sit on the screen, shown when you point at a thing or reach it with the
 * keyboard. One box for the whole page; `tip(element, what)` gives an element one. `what` is built when it's shown, so a
 * long list of tiles costs nothing.
 */
import { h } from './dom';
import { uiScale } from './textSize';

type What = string | (() => string | Node | null);
const tips = new WeakMap<Element, What>();

let box: HTMLElement | null = null;
let anchor: Element | null = null;
let watch = 0;

/** Give an element a tooltip (instead of a browser `title`). Returns the element. */
export function tip<T extends Element>(el: T, what: What | null | undefined): T {
  if (what) {
    tips.set(el, what);
    el.removeAttribute('title');
  }
  start();
  return el;
}

function owner(t: EventTarget | null): Element | null {
  for (let e = t instanceof Element ? t : null; e; e = e.parentElement) if (tips.has(e)) return e;
  return null;
}

export function hideTip(): void {
  anchor?.removeAttribute('aria-describedby');
  anchor = null;
  if (box) box.hidden = true;
  clearInterval(watch);
}

function show(el: Element): void {
  if (el === anchor) return;
  hideTip();
  const what = tips.get(el);
  const body = typeof what === 'function' ? what() : what;
  if (!body || !box) return;
  box.replaceChildren(body);
  box.hidden = false;
  anchor = el;
  el.setAttribute('aria-describedby', 'ui-tip');
  place(el);
  // The screen redraws under the pointer: the box goes with the thing it's about.
  watch = window.setInterval(() => {
    if (!anchor?.isConnected) hideTip();
  }, 120);
}

/** Beside a tile, above or below anything wide, and always inside the window. */
function place(el: Element): void {
  const a = el.getBoundingClientRect();
  const b = box!.getBoundingClientRect();
  const k = uiScale();
  const gap = 10 * k;
  const [W, H] = [window.innerWidth, window.innerHeight];
  let x: number;
  let y: number;
  if (a.width <= 170 * k) {
    x = a.right + gap + b.width <= W - 6 ? a.right + gap : a.left - gap - b.width;
    y = a.top + a.height / 2 - b.height / 2;
  } else {
    x = a.left + Math.min(24 * k, a.width / 2);
    y = a.bottom + gap + b.height <= H - 6 ? a.bottom + gap : a.top - gap - b.height;
  }
  box!.style.left = `${Math.round(Math.max(6, Math.min(W - b.width - 6, x)))}px`;
  box!.style.top = `${Math.round(Math.max(6, Math.min(H - b.height - 6, y)))}px`;
}

function start(): void {
  if (box || typeof document === 'undefined') return;
  box = h('div', { id: 'ui-tip', class: 'ui-tip', role: 'tooltip', 'data-testid': 'tooltip' });
  box.hidden = true;
  document.body.append(box);
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const el = owner(e.target);
    if (el) show(el);
    else hideTip();
  });
  document.addEventListener('focusin', (e) => {
    // Only for the keyboard: a click focuses too, and the pointer already shows it.
    const el = owner(e.target);
    if (el && e.target instanceof Element && e.target.matches(':focus-visible')) show(el);
  });
  document.addEventListener('focusout', hideTip);
  document.addEventListener('pointerdown', hideTip);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideTip();
  });
  document.addEventListener('scroll', hideTip, true);
}

/** A tooltip with a heading and lines under it. */
export function tipBox(title: string, ...lines: Array<string | Node | null | false | undefined>): HTMLElement {
  return h('div', null, h('b', { class: 'tip-title' }, title), ...lines.map((l) => (typeof l === 'string' ? h('div', null, l) : l || null)));
}
