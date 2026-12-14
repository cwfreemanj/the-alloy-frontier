/**
 * The title screen (title screen, 5 Dec 2026): the game's name in carved capitals over the world, with the account and
 * guest choices under it. The stage stays put while the choices inside it are redrawn (the title redraws whenever the
 * account check changes), so the opening plays through those redraws. titleOpening.ts says how it looks at each moment.
 */
import './title.css';
import { buildLabel } from '../buildInfo';
import { openCredits } from './Credits';
import { h } from './dom';
import { SETTLED, type OpeningLook } from './titleOpening';

export class TitleStage {
  readonly el: HTMLElement;
  private readonly veil: HTMLElement;
  private readonly bars: HTMLElement[];
  private readonly mark: HTMLElement;
  private readonly word: HTMLElement;
  private readonly tagline: HTMLElement;
  private readonly choices: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly foot: HTMLElement;

  constructor() {
    this.veil = h('div', { class: 'ts-veil' });
    this.bars = [h('div', { class: 'ts-bar top' }), h('div', { class: 'ts-bar bottom' })];
    this.word = h('h1', { class: 'ts-word', 'data-testid': 'title-word' }, 'Alloy');
    this.tagline = h('div', { class: 'ts-tagline' }, h('span', { class: 'ts-rule' }), h('span', null, 'The First Forge'), h('span', { class: 'ts-rule' }));
    this.mark = h('header', { class: 'ts-mark' }, this.word, this.tagline);
    this.choices = h('div', { class: 'ts-choices' });
    this.hint = h('div', { class: 'ts-hint', 'aria-hidden': 'true' }, 'Press any key');
    this.foot = h(
      'div',
      { class: 'ts-foot' },
      h('button', { class: 'ts-credits', type: 'button', 'data-testid': 'open-credits', onclick: () => openCredits() }, 'Credits'),
      ` · ${buildLabel()} · Click the view to capture the mouse, Esc to release`,
    );
    this.el = h(
      'div',
      { class: 'title-stage', 'data-testid': 'title-stage' },
      h('div', { class: 'ts-shade' }),
      this.veil,
      ...this.bars,
      h('div', { class: 'ts-layout' }, h('div', { class: 'ts-col' }, this.mark, this.choices)),
      this.foot,
      this.hint,
    );
    // Ask for the capitals' font now, so the word doesn't change face as it appears.
    void document.fonts?.load('600 64px Cinzel').catch(() => undefined);
  }

  /** The stage around a fresh set of choices (the account, character slots and guest play). */
  frame(choices: HTMLElement): HTMLElement {
    this.choices.replaceChildren(choices);
    return this.el;
  }

  /** Show the opening as it is now (SETTLED: as it stays). */
  apply(l: OpeningLook = SETTLED): void {
    this.veil.style.opacity = String(l.veil);
    this.veil.style.display = l.veil > 0 ? '' : 'none';
    for (const b of this.bars) {
      b.style.transform = `scaleY(${l.bars})`;
      b.style.display = l.bars > 0 ? '' : 'none';
    }
    this.word.style.opacity = String(l.word);
    this.word.style.setProperty('--spread', `${l.spread}em`);
    this.tagline.style.opacity = String(l.tagline);
    // Lift: from the middle of the screen (and a little larger) to the title's place in the layout. Layout offsets
    // aren't changed by transforms, so the place is read the same every frame.
    const away = 1 - l.lift;
    if (away > 0 || l.rise > 0) {
      const w = this.el.clientWidth;
      const ht = this.el.clientHeight;
      const cx = this.mark.offsetLeft + this.mark.offsetWidth / 2;
      const cy = this.mark.offsetTop + this.mark.offsetHeight / 2;
      const dx = (w / 2 - cx) * away;
      const dy = (ht / 2 - cy) * away + l.rise;
      this.mark.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${(1 + 0.16 * away).toFixed(4)})`;
    } else this.mark.style.transform = '';
    this.choices.style.opacity = String(l.choices);
    this.choices.style.transform = l.choices < 1 ? `translateX(${((1 - l.choices) * 18).toFixed(1)}px)` : '';
    this.choices.classList.toggle('asleep', !l.live);
    this.foot.style.opacity = String(l.choices);
    this.hint.style.opacity = String(l.hint);
    this.hint.style.display = l.hint > 0 ? '' : 'none';
  }
}
