/**
 * The Cut puzzle screen (frontier stage 6b): the workbench's Masterwork step. Choose a pattern, then lay its pieces on
 * the hide around the flaws (✕), over as much fine grain (gold) as you can. The hide is built from the character's own
 * inventory (cutBoardFor), the same one the authority builds, so only the layout is sent; the authority replays it and
 * decides the quality.
 */
import { PATTERNS, canPlace, pieceCells, replayCut, type CutBoard, type CutEvidence, type Placed } from '@alloy/frontier';
import type { ItemInstance } from '@alloy/item-gen';
import { clear, h } from './dom';

export interface CutPuzzleOpts {
  /** What the recipe makes, for the title. */
  name: string;
  /** The hide for a pattern (null: not a Crafting recipe). */
  board: (pattern: string) => CutBoard | null;
  /** What a layout at this score would make (a preview; the authority makes the real one). */
  preview: (score: number) => ItemInstance | null;
  /** The stat table for a preview. */
  stats: (item: ItemInstance) => HTMLElement;
  canMake: () => boolean;
  onMake: (cut: CutEvidence) => void;
  onCancel: () => void;
}

const HUES = ['#c98a4a', '#6fb6ff', '#9fe08f', '#d98ad9', '#e0c45a'];

export class CutPuzzle {
  readonly el = h('div', { class: 'cs-cutpuz', 'data-testid': 'cut-puzzle' });
  private pattern = 'fitted';
  private placed: Placed[] = [];
  private rot = 0;
  private hover: [number, number] | null = null;
  private boards = new Map<string, CutBoard | null>();

  constructor(private o: CutPuzzleOpts) {
    this.render();
  }

  private get board(): CutBoard | null {
    if (!this.boards.has(this.pattern)) this.boards.set(this.pattern, this.o.board(this.pattern));
    return this.boards.get(this.pattern)!;
  }

  /** The pieces still to lay, in order (the next one is placed by a click). */
  private left(b: CutBoard): string[] {
    const rest = b.pieces.slice();
    for (const p of this.placed) rest.splice(rest.indexOf(p.key), 1);
    return rest;
  }

  private place(x: number, y: number): void {
    const b = this.board;
    const key = b && this.left(b)[0];
    if (!b || !key || !canPlace(b, this.placed, key, this.rot, x, y)) return;
    this.placed.push({ key, rot: this.rot, x, y });
    this.render();
  }

  private render(): void {
    const b = this.board;
    clear(this.el);
    this.el.append(
      h('div', { class: 'row' }, h('b', null, `Careful cut: ${this.o.name}`), h('span', { class: 'spacer' }), h('button', { class: 'btn small', 'data-testid': 'cut-cancel', onclick: () => this.o.onCancel() }, 'Back')),
      h('div', { class: 'small muted' }, 'Lay every piece of the pattern on the hide. Keep off the flaws (✕); the more fine grain (gold) the pieces cover, the better the piece. Click a square to place the next piece there; Rotate turns it.'),
      h(
        'div',
        { class: 'row', style: 'gap:6px;margin:6px 0;flex-wrap:wrap' },
        h('span', { class: 'small muted' }, 'Pattern:'),
        ...Object.entries(PATTERNS).map(([id, p]) =>
          h('button', { class: `btn small${this.pattern === id ? ' primary' : ''}`, 'data-testid': `cut-pattern-${id}`, title: `${p.description}${p.bonus ? ` (+${Math.round(p.bonus * 100)}% to the cut)` : ''}`, onclick: () => ((this.pattern = id), (this.placed = []), (this.rot = 0), this.render()) }, p.name),
        ),
      ),
    );
    if (!b) {
      this.el.append(h('div', { class: 'small bad' }, 'This recipe has no cut.'));
      return;
    }
    const left = this.left(b);
    const next = left[0] ?? null;
    // Who covers each square.
    const owner = new Map<number, number>();
    this.placed.forEach((p, i) => pieceCells(p.key, p.rot).forEach(([cx, cy]) => owner.set((p.y + cy) * b.size + p.x + cx, i)));
    const cellEls: HTMLElement[] = [];
    // Where the next piece would go under the mouse: drawn on the squares as they are (no redraw while hovering).
    const paintGhost = (): void => {
      for (const el of cellEls) el.classList.remove('ghost', 'bad');
      if (!next || !this.hover) return;
      const ok = canPlace(b, this.placed, next, this.rot, this.hover[0], this.hover[1]);
      for (const [cx, cy] of pieceCells(next, this.rot)) {
        const x = this.hover[0] + cx;
        const y = this.hover[1] + cy;
        if (x < b.size && y < b.size) cellEls[y * b.size + x].classList.add('ghost', ...(ok ? [] : ['bad']));
      }
    };
    const grid = h('div', { class: 'cut-grid', style: `grid-template-columns:repeat(${b.size}, 34px)`, 'data-testid': 'cut-grid' });
    for (let y = 0; y < b.size; y++)
      for (let x = 0; x < b.size; x++) {
        const i = y * b.size + x;
        const c = b.cells[i];
        const who = owner.get(i);
        cellEls.push(
          h(
            'button',
            {
              class: `cut-cell ${c < 0 ? 'flaw' : c > 0 ? 'fine' : 'plain'}`,
              'data-testid': `cut-cell-${x}-${y}`,
              style: who !== undefined ? `background:${HUES[who % HUES.length]}` : '',
              title: c < 0 ? 'Flaw' : c > 0 ? 'Fine grain' : '',
              onmouseenter: () => ((this.hover = [x, y]), paintGhost()),
              onclick: () => this.place(x, y),
            },
            c < 0 ? '✕' : c > 0 && who !== undefined ? '◆' : '',
          ),
        );
      }
    grid.append(...cellEls);
    paintGhost();
    grid.addEventListener('mouseleave', () => ((this.hover = null), paintGhost()));
    const tray = h(
      'div',
      { class: 'cut-tray' },
      ...b.pieces.map((key, i) => {
        const done = i < b.pieces.length - left.length;
        const cells = pieceCells(key, done ? 0 : key === next && i === b.pieces.length - left.length ? this.rot : 0);
        const w = Math.max(...cells.map((q) => q[0])) + 1;
        return h(
          'div',
          { class: `cut-piece${done ? ' done' : i === b.pieces.length - left.length ? ' next' : ''}` },
          h('div', { class: 'cut-shape', style: `grid-template-columns:repeat(${w}, 10px)` }, ...Array.from({ length: (Math.max(...cells.map((q) => q[1])) + 1) * w }, (_, k) => h('span', { class: cells.some(([cx, cy]) => cy * w + cx === k) ? 'on' : '' }))),
          h('span', { class: 'small muted' }, done ? 'laid' : i === b.pieces.length - left.length ? 'next' : ''),
        );
      }),
    );
    const replay = this.placed.length === b.pieces.length ? replayCut(b, { pattern: this.pattern, placed: this.placed }) : null;
    const fine = replay?.ok ? replay.fine : 0;
    const score = replay?.ok ? replay.score : null;
    const item = score !== null ? this.o.preview(score) : null;
    this.el.append(
      h('div', { class: 'row', style: 'gap:14px;align-items:flex-start;flex-wrap:wrap' }, grid, h('div', { style: 'display:grid;gap:8px;min-width:160px' }, tray, h(
        'div',
        { class: 'row', style: 'gap:6px;flex-wrap:wrap' },
        h('button', { class: 'btn small', 'data-testid': 'cut-rotate', disabled: !next, onclick: () => ((this.rot = (this.rot + 1) & 3), this.render()) }, 'Rotate'),
        h('button', { class: 'btn small', 'data-testid': 'cut-undo', disabled: !this.placed.length, onclick: () => (this.placed.pop(), this.render()) }, 'Undo'),
        h('button', { class: 'btn small', 'data-testid': 'cut-clear', disabled: !this.placed.length, onclick: () => ((this.placed = []), this.render()) }, 'Clear'),
      ))),
      h(
        'div',
        { class: 'small', 'data-testid': 'cut-score' },
        score === null
          ? `${this.placed.length} of ${b.pieces.length} pieces laid`
          : `All ${b.pieces.length} pieces laid · fine grain ${fine} of a possible ${b.best.fine} · cut ${Math.round(score * 100)}% (a Quick craft is 50%)`,
      ),
      ...(item ? [this.o.stats(item)] : []),
      h(
        'div',
        { class: 'row', style: 'gap:6px;margin-top:6px' },
        h('span', { class: 'spacer' }),
        h('button', { class: 'btn primary', 'data-testid': 'cut-make', disabled: score === null || !this.o.canMake(), onclick: () => this.o.onMake({ pattern: this.pattern, placed: this.placed.map((p) => ({ ...p })) }) }, 'Make it'),
      ),
    );
  }
}
