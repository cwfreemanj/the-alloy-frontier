/** Tiny DOM helpers (no UI framework dependency). */
type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, unknown> & { class?: string; style?: string };

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs | null = null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      else if (k === 'class') el.className = String(v);
      else if (k === 'style') el.setAttribute('style', String(v));
      else if (k === 'html') el.innerHTML = String(v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el: HTMLElement): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/** Keep a CSS variable of the page at how tall `el` is (0px while it's hidden), for what's laid out under it. */
export function tellHeight(el: HTMLElement, variable: string): void {
  new ResizeObserver(() => document.documentElement.style.setProperty(variable, `${el.offsetHeight}px`)).observe(el);
}

export const fmt = {
  pct: (x: number, dp = 0) => `${(x * 100).toFixed(dp)}%`,
  num: (x: number, dp = 0) => x.toFixed(dp),
  mult: (x: number) => `×${x.toFixed(3)}`,
};
