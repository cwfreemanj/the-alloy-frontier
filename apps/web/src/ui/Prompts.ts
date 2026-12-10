/**
 * Questions other players ask (a party invite, a trade request): shown under the health bars, newest on top.
 * Y answers the top one yes, N no; each has buttons too, and goes away when it expires.
 */
import { clear, h } from './dom';

export interface Ask {
  /** One question per key (asking again replaces it). */
  key: string;
  text: Node | string;
  yesLabel: string;
  noLabel: string;
  until: number;
  /** data-testid of the question (its buttons add -accept / -decline). */
  testid: string;
  yes(): void;
  no(): void;
}

export class Prompts {
  readonly el = h('div', { class: 'prompts' });
  private list: Ask[] = [];

  /**
   * canKey: whether Y and N may answer now. tookKey: told the key that answered, so the game can swallow it for this
   * frame (N also opens the quest log, and the answer shouldn't open it too).
   */
  constructor(
    private canKey: () => boolean,
    private tookKey: (code: string) => void = () => {},
  ) {
    setInterval(() => {
      const now = performance.now();
      if (this.list.some((a) => now > a.until)) {
        this.list = this.list.filter((a) => now <= a.until);
        this.render();
      }
    }, 500);
    window.addEventListener('keydown', (e) => {
      if (!this.list.length || e.repeat || (e.code !== 'KeyY' && e.code !== 'KeyN')) return;
      const t = e.target;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || !this.canKey()) return;
      this.answer(this.list[0], e.code === 'KeyY');
      this.tookKey(e.code);
    });
  }

  /** Whether a question is waiting (Y and N answer it, so N doesn't open the quest log). */
  get open(): boolean {
    return this.list.length > 0;
  }

  ask(a: Ask): void {
    this.list = [a, ...this.list.filter((x) => x.key !== a.key)];
    this.render();
  }

  drop(key: string): void {
    const n = this.list.length;
    this.list = this.list.filter((x) => x.key !== key);
    if (this.list.length !== n) this.render();
  }

  has(key: string): boolean {
    return this.list.some((x) => x.key === key && performance.now() <= x.until);
  }

  /** Answer a question by key (from a typed command). False if there is no such question. */
  answerKey(key: string, yes: boolean): boolean {
    const a = this.list.find((x) => x.key === key && performance.now() <= x.until);
    if (a) this.answer(a, yes);
    return !!a;
  }

  private answer(a: Ask, yes: boolean): void {
    this.list = this.list.filter((x) => x !== a);
    this.render();
    if (yes) a.yes();
    else a.no();
  }

  private render(): void {
    clear(this.el);
    this.list.forEach((a, i) =>
      this.el.append(
        h(
          'div',
          { class: 'prompt-card', 'data-testid': a.testid },
          h('div', null, a.text),
          h(
            'div',
            { class: 'row' },
            h('button', { class: 'btn primary', 'data-testid': `${a.testid}-accept`, onclick: () => this.answer(a, true) }, i === 0 ? `${a.yesLabel} (Y)` : a.yesLabel),
            h('button', { class: 'btn', 'data-testid': `${a.testid}-decline`, onclick: () => this.answer(a, false) }, i === 0 ? `${a.noLabel} (N)` : a.noLabel),
          ),
        ),
      ),
    );
  }
}
