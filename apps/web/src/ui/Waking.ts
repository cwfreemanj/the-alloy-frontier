/**
 * "Waking the world" (docs/waking.md): shown on the title screen while the world server wakes from sleep. The free
 * server sleeps when no one has played for 15 minutes, and takes about a minute to start again.
 */
import { h } from './dom';

/** About how long waking takes, for the bar; after this it just keeps moving. */
export const WAKE_TYPICAL_MS = 60_000;
/** Past this, say it's taking longer than usual (the server may be down). */
export const WAKE_LONG_MS = 3 * 60_000;

const clock = (ms: number): string => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** The card, keeping its own time (the title screen around it isn't redrawn every second). */
export function wakingCard(since: number, now: () => number = Date.now): HTMLElement {
  const time = h('span', { class: 'waking-time', 'data-testid': 'waking-time' }, '0:00');
  const fill = h('div', { class: 'waking-fill' });
  const note = h('div', { class: 'small dim' }, 'Accounts are on the server, so signing in waits for it. You can start as a guest meanwhile; you join the world when it’s up.');
  const card = h(
    'div',
    { class: 'acct waking', 'data-testid': 'waking', role: 'status' },
    h('div', { class: 'waking-head' }, h('span', null, 'Waking the world'), time),
    h('div', { class: 'waking-bar' }, fill),
    h('div', { class: 'small', 'data-testid': 'waking-why' }, 'No one has played for a while, so the world server went to sleep. Waking it takes about a minute.'),
    note,
  );
  let long = false;
  const tick = (): void => {
    const t = now() - since;
    time.textContent = clock(t);
    fill.style.width = `${Math.min(100, (t / WAKE_TYPICAL_MS) * 100).toFixed(1)}%`;
    card.classList.toggle('over', t > WAKE_TYPICAL_MS);
    if (!long && t > WAKE_LONG_MS) {
      long = true;
      note.textContent = 'This is taking longer than usual: the server may be down. The game keeps trying, and you can play as a guest meanwhile.';
    }
  };
  tick();
  const timer = setInterval(() => {
    // The title screen was redrawn without this card (the world woke, or a new card took its place): stop.
    if (!card.isConnected) return clearInterval(timer);
    tick();
  }, 1000);
  return card;
}
