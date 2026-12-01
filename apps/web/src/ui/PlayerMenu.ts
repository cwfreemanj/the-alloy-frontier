/**
 * The player menu (docs/friends.md): with the mouse free (press Alt, or with the chat open), click another player
 * in the world and a small menu opens at the cursor: whisper, add as a friend, invite to your party or guild, trade.
 * The buttons and their rules are the people list's (personButtons); the server decides.
 */
import { clear, h } from './dom';
import { personButtons, type Person, type PersonActions } from './People';

export class PlayerMenu {
  readonly el = h('div', { class: 'player-menu', role: 'menu', 'data-testid': 'player-menu' });
  private person: Person | null = null;

  constructor(private actions: PersonActions) {
    // A click anywhere else closes it; Esc closes it without opening the pause menu.
    window.addEventListener('mousedown', (e) => this.isOpen && !this.el.contains(e.target as Node) && this.close(), true);
    window.addEventListener(
      'keydown',
      (e) => {
        if (this.isOpen && e.code === 'Escape') {
          e.stopImmediatePropagation();
          this.close();
        }
      },
      true,
    );
  }

  get isOpen(): boolean {
    return this.person !== null;
  }

  /** Open on a player, at a point on the screen (clientX/Y). */
  open(p: Person, x: number, y: number): void {
    this.person = p;
    clear(this.el);
    this.el.append(
      h('div', { class: 'player-menu-head' }, h('b', null, p.name), p.dist === null ? null : h('span', { class: 'small muted' }, ` ${Math.round(p.dist)} m`)),
      ...personButtons(p, this.actions, 'player-menu-btn', () => this.close()),
    );
    this.el.classList.add('open');
    // At the cursor, kept on the screen.
    const w = this.el.offsetWidth || 180;
    const ht = this.el.offsetHeight || 200;
    this.el.style.left = `${Math.max(8, Math.min(x + 6, window.innerWidth - w - 8))}px`;
    this.el.style.top = `${Math.max(8, Math.min(y + 6, window.innerHeight - ht - 8))}px`;
  }

  close(): void {
    this.person = null;
    this.el.classList.remove('open');
  }
}
