/**
 * The credits, as players read them: CREDITS.md from the top of the repository, so there is one list to keep and the game
 * can't fall behind it. Opened from the title screen and the pause menu. Some of the models are licensed on the condition
 * that their makers are credited (CC BY 4.0), so this has to stay reachable.
 *
 * The file is plain Markdown: `#` and `##` headings, paragraphs and `-` lists. Comments (`<!-- … -->`) are notes to us,
 * and aren't shown.
 */
import source from '../../../../CREDITS.md?raw';
import { onOpenGame } from '../edition';
import { h } from './dom';

export interface CreditBlock {
  kind: 'heading' | 'text' | 'item';
  text: string;
}

/** The credits' blocks, in order (the file's own title left out: the window has one). */
export function parseCredits(markdown: string): CreditBlock[] {
  const out: CreditBlock[] = [];
  let open: CreditBlock | null = null;
  for (const raw of markdown.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    const line = raw.trim();
    const heading = /^(#+)\s+(.*)$/.exec(line);
    const item = /^-\s+(.*)$/.exec(line);
    if (!line) open = null;
    else if (heading) {
      open = null;
      if (heading[1].length > 1) out.push({ kind: 'heading', text: heading[2] });
    } else if (item) out.push((open = { kind: 'item', text: item[1] }));
    // A line that carries on the one above it.
    else if (open) open.text += ` ${line}`;
    else out.push((open = { kind: 'text', text: line }));
  }
  // A link in Markdown's own form reads as its words (and its address, when that leads somewhere outside).
  for (const b of out) b.text = b.text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, words: string, to: string) => (/^https?:/.test(to) && words !== to ? `${words} (${to})` : words));
  return out;
}

export const CREDITS: readonly CreditBlock[] = parseCredits(source);

/** The text with its addresses as links, or as plain words where a game may not open another page (OpenGame). */
function linked(text: string, links: boolean): Array<Node | string> {
  return text.split(/(https?:\/\/[^\s),]+[^\s),.:;])/).map((part, i) => {
    if (i % 2 === 0) return part;
    return links ? h('a', { href: part, target: '_blank', rel: 'noopener noreferrer' }, part) : h('span', { class: 'credit-url' }, part);
  });
}

/** Show the credits over whatever is open. Esc, the cross or a click outside closes them. */
export function openCredits(over: HTMLElement = document.getElementById('ui-root') ?? document.body): void {
  const links = !onOpenGame(location.hostname);
  const body: HTMLElement[] = [];
  let list: HTMLElement | null = null;
  for (const b of CREDITS) {
    if (b.kind === 'item') {
      if (!list) body.push((list = h('ul', null)));
      list.append(h('li', null, ...linked(b.text, links)));
      continue;
    }
    list = null;
    body.push(b.kind === 'heading' ? h('h3', null, b.text) : h('p', null, ...linked(b.text, links)));
  }
  const close = () => {
    window.removeEventListener('keydown', onKey, true);
    el.remove();
  };
  // Before the game's own keys: Esc closes the credits, and not the menu under them too.
  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };
  const el = h(
    'div',
    { class: 'overlay credits', role: 'dialog', 'aria-label': 'Credits', 'data-testid': 'credits', onclick: (e: Event) => e.target === el && close() },
    h(
      'div',
      { class: 'panel' },
      h('div', { class: 'panel-head' }, h('h2', null, 'Credits'), h('button', { class: 'close-x', onclick: close, 'aria-label': 'Close', title: 'Close (Esc)' }, '✕')),
      h('div', { class: 'panel-body' }, ...body),
    ),
  );
  window.addEventListener('keydown', onKey, true);
  over.append(el);
}
