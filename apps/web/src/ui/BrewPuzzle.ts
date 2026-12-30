/**
 * The Brew puzzle screen (frontier stage 6): steer the brew into the target on the essence chart, avoiding curdle
 * spots. Each herb pushes the marker its own way; diluting pulls it back toward the centre. The board is built from the
 * character's own inventory (brewBoardFor), the same one the authority builds, so only the moves are sent; the
 * authority replays them and decides the quality.
 */
import { GRINDS, brewScore, brewStart, brewStep, essenceVector, type BrewBoard, type BrewEvidence, type BrewState } from '@alloy/frontier';
import { materialName, type MaterialId } from '@alloy/item-gen';
import { brewQualityBonus } from '@alloy/session';
import { clear, h } from './dom';
import { rem } from './textSize';

const SIZE = 260;
/** Chart units (-1..1) to SVG pixels; Radiance is up. */
const px = (x: number) => ((x + 1) / 2) * SIZE;
const py = (y: number) => ((1 - y) / 2) * SIZE;
const n = (v: number) => v.toFixed(1);
/** The chart's words, in its own pixels: they grow with it. */
const LABEL = 'class="bp-label" font-size="12"';

export interface BrewPuzzleOpts {
  board: BrewBoard;
  /** What the recipe makes, for the title. */
  name: string;
  philosopher: boolean;
  /** How many batches the herbs on hand allow (the bottle buttons). */
  canBrew: (qty: number) => boolean;
  onBottle: (evidence: BrewEvidence, qty: number) => void;
  onCancel: () => void;
}

export class BrewPuzzle {
  readonly el = h('div', { class: 'cs-brew cs-brewpuz', 'data-testid': 'brew-puzzle' });
  private grind = 'fine';
  private states: BrewState[] = [brewStart()];

  constructor(private o: BrewPuzzleOpts) {
    this.render();
  }

  private get state(): BrewState {
    return this.states[this.states.length - 1];
  }

  private move(action: string): void {
    const next = brewStep(this.state, this.o.board, action, this.grind);
    if (next) this.states.push(next);
    this.render();
  }

  private chart(): string {
    const { board } = this.o;
    const s = this.state;
    const parts: string[] = [];
    parts.push(`<rect x="0" y="0" width="${SIZE}" height="${SIZE}" rx="6" class="bp-bg"/>`);
    parts.push(`<line x1="${n(px(0))}" y1="0" x2="${n(px(0))}" y2="${SIZE}" class="bp-axis"/><line x1="0" y1="${n(py(0))}" x2="${SIZE}" y2="${n(py(0))}" class="bp-axis"/>`);
    parts.push(`<circle cx="${n(px(0))}" cy="${n(py(0))}" r="${n(SIZE / 4)}" class="bp-ring"/>`);
    parts.push(`<text x="${SIZE - 6}" y="${n(py(0) - 5)}" text-anchor="end" ${LABEL}>Vigour</text><text x="6" y="${n(py(0) - 5)}" ${LABEL}>Calm</text>`);
    parts.push(`<text x="${n(px(0) + 5)}" y="14" ${LABEL}>Radiance</text><text x="${n(px(0) + 5)}" y="${SIZE - 6}" ${LABEL}>Umbra</text>`);
    const t = board.target;
    parts.push(`<circle cx="${n(px(t.x))}" cy="${n(py(t.y))}" r="${n((t.r * SIZE) / 2)}" class="bp-target"/>`);
    parts.push(`<circle cx="${n(px(t.x))}" cy="${n(py(t.y))}" r="3" class="bp-target-dot"/>`);
    for (const c of board.hazards) parts.push(`<circle cx="${n(px(c.x))}" cy="${n(py(c.y))}" r="${n((c.r * SIZE) / 2)}" class="bp-hazard"/>`);
    // Where each herb would take the marker next (with this grind).
    if (s.used < board.actions) {
      const mul = GRINDS[this.grind].mul;
      for (const id of board.ingredients) {
        const [vx, vy] = essenceVector(id);
        const x = Math.max(-1, Math.min(1, s.at[0] + vx * mul));
        const y = Math.max(-1, Math.min(1, s.at[1] + vy * mul));
        parts.push(`<line x1="${n(px(s.at[0]))}" y1="${n(py(s.at[1]))}" x2="${n(px(x))}" y2="${n(py(y))}" class="bp-ghost"/><circle cx="${n(px(x))}" cy="${n(py(y))}" r="3" class="bp-ghost-dot"/>`);
      }
    }
    parts.push(`<polyline points="${s.path.map(([x, y]) => `${n(px(x))},${n(py(y))}`).join(' ')}" class="bp-path"/>`);
    parts.push(`<circle cx="${n(px(s.at[0]))}" cy="${n(py(s.at[1]))}" r="6" class="bp-marker${s.curdles ? ' curdled' : ''}"/>`);
    return `<svg viewBox="0 0 ${SIZE} ${SIZE}" width="${SIZE}" height="${SIZE}" role="img" aria-label="Essence chart">${parts.join('')}</svg>`;
  }

  private render(): void {
    const { board } = this.o;
    const s = this.state;
    const started = s.used > 0;
    const herbs = s.log.some((m) => m !== 'dilute');
    const score = brewScore(board, s, { philosopher: this.o.philosopher });
    const bonus = herbs ? brewQualityBonus(score) : 0;
    const left = board.actions - s.used;
    clear(this.el);
    this.el.append(
      h('div', { class: 'row' }, h('b', null, `Careful brew: ${this.o.name}`), h('span', { class: 'spacer' }), h('button', { class: 'cs-btn small', 'data-testid': 'brew-cancel', onclick: () => this.o.onCancel() }, 'Back')),
      h('div', { class: 'cs-note' }, 'Each herb pushes the brew its own way (the dotted lines). Steer it into the gold ring: the closer to its centre, the better the potion. Red spots curdle it. Diluting pulls it back toward the middle.'),
      h(
        'div',
        { class: 'row', style: `gap:${rem(6)};margin:${rem(6)} 0` },
        h('span', { class: 'cs-note' }, 'Grind:'),
        ...Object.entries(GRINDS).map(([id, g]) =>
          h('button', { class: `cs-btn small${this.grind === id ? ' primary' : ''}`, 'data-testid': `brew-grind-${id}`, title: g.description, disabled: started && this.grind !== id, onclick: () => ((this.grind = id), this.render()) }, g.name),
        ),
        started ? h('span', { class: 'cs-note' }, '(set for this brew)') : null,
      ),
      h('div', { class: 'bp-chart', 'data-testid': 'brew-chart', html: this.chart() }),
      h(
        'div',
        { class: 'row', style: `gap:${rem(6)};margin:${rem(6)} 0;flex-wrap:wrap` },
        ...board.ingredients.map((id) => h('button', { class: 'cs-btn small', 'data-testid': `brew-add-${id}`, disabled: left <= 0, onclick: () => this.move(id) }, `Add ${materialName(id as MaterialId)}`)),
        h('button', { class: 'cs-btn small', 'data-testid': 'brew-dilute', disabled: left <= 0, onclick: () => this.move('dilute') }, 'Dilute'),
        h('button', { class: 'cs-btn small', 'data-testid': 'brew-undo', disabled: !started, onclick: () => (this.states.length > 1 && this.states.pop(), this.render()) }, 'Undo'),
      ),
      h(
        'div',
        { class: 'cs-note', 'data-testid': 'brew-score' },
        `${left} of ${board.actions} actions left · ${s.curdles ? `curdled ${s.curdles}× · ` : ''}brew ${Math.round(score * 100)}% → +${Math.round(bonus * 100)}% quality`,
      ),
      h(
        'div',
        { class: 'row', style: `gap:${rem(6)};margin-top:${rem(6)}` },
        h('button', { class: 'cs-btn small primary', 'data-testid': 'brew-bottle-1', disabled: !herbs || !this.o.canBrew(1), onclick: () => this.o.onBottle({ grind: this.grind, moves: [...s.log] }, 1) }, 'Bottle 1'),
        h('button', { class: 'cs-btn small primary', disabled: !herbs || !this.o.canBrew(5), onclick: () => this.o.onBottle({ grind: this.grind, moves: [...s.log] }, 5) }, 'Bottle 5'),
        herbs ? null : h('span', { class: 'cs-note' }, 'Add at least one herb.'),
      ),
    );
  }
}
