/**
 * Keeping a copy of the game in this browser (docs/waking.md), through the service worker in public/sw.js. A returning
 * player's browser can then open the game while the world server is asleep, and show "Waking the world" while it
 * wakes, instead of a blank wait.
 *
 * Only for the hosted game (not local development, where files change all the time); `?sw` turns it on anyway
 * (browser tests), and `?sw=off` turns it off and deletes the copy. Not on OpenGame, which serves the game's files itself
 * and never sleeps.
 */
import { onOpenGame } from '../edition';

const PREFIX = 'alloy-frontier.';

const params = (): URLSearchParams => new URLSearchParams(location.search);

/** Served from a host other than this computer: the hosted game, whose server may be asleep. */
export function hosted(): boolean {
  return !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
}

function wanted(): boolean {
  const p = params().get('sw');
  if (p === 'off') return false;
  return import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext && !onOpenGame(location.hostname) && (hosted() || p !== null);
}

/** Start keeping a copy (or, with ?sw=off, stop and delete it). Never fails the game. */
export function startKeeping(): void {
  if (!('serviceWorker' in navigator)) return;
  if (params().get('sw') === 'off') {
    void navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .then(() => caches.keys())
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX)).map((k) => caches.delete(k))))
      .catch(() => {});
    return;
  }
  if (!wanted()) return;
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((e) => console.warn('Could not keep a copy of the game:', e));
}

/**
 * Once the game has started: the files it loaded before the worker was in charge (the first visit) are kept too, so
 * the next visit can open while the server sleeps.
 */
export function keepLoaded(): void {
  if (!wanted()) return;
  const urls = performance
    .getEntriesByType('resource')
    .map((e) => e.name)
    .filter((u) => u.startsWith(location.origin));
  void navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage({ t: 'keep', urls })).catch(() => {});
}
