/**
 * The boxes a player types in, in windows that redraw on their own: when the other trader changes their offer, when a guild
 * member comes online. What's typed stays, and the caret stays where it was.
 */
import { h } from './dom';

export class Fields {
  private typed = new Map<string, string>();

  /** A box. `id` names it here and for tests; `value` is what it shows until something is typed. `enter`: what Enter does. */
  input(id: string, value: string, attrs: Record<string, unknown>, enter?: () => void): HTMLInputElement {
    const el = h('input', { ...attrs, 'data-testid': id, value: this.typed.get(id) ?? value }) as HTMLInputElement;
    el.addEventListener('input', () => this.typed.set(id, el.value));
    if (enter) el.addEventListener('keydown', (e) => e.key === 'Enter' && enter());
    return el;
  }

  /** What's typed is done with (sent): the box goes back to its own value at the next redraw. All of them without an id. */
  done(id?: string): void {
    if (id === undefined) this.typed.clear();
    else this.typed.delete(id);
  }

  /** Redraw `el`, keeping the caret in the box it's in. */
  static keep(el: HTMLElement, draw: () => void): void {
    const now = document.activeElement;
    const at = now instanceof HTMLInputElement && el.contains(now) ? { id: now.dataset.testid, from: now.selectionStart, to: now.selectionEnd } : null;
    draw();
    const again = at?.id ? el.querySelector<HTMLInputElement>(`[data-testid="${at.id}"]`) : null;
    if (!again) return;
    again.focus();
    // Number boxes have no caret to put back.
    if (at!.from !== null) again.setSelectionRange(at!.from, at!.to);
  }
}
