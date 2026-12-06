/*
 * Alloy's service worker (docs/waking.md): keeps a copy of the game in this browser, so a returning player's browser
 * can open it while the world server is asleep (the free server sleeps after 15 quiet minutes and takes about a
 * minute to wake). The game then shows "Waking the world" until the server answers, instead of a blank wait.
 *
 * - The page (/): from the server when it answers within a few seconds, otherwise the kept copy.
 * - Files whose names change with their contents (/assets/…, anything with ?v=): the kept copy, else the server.
 * - Other game files (models' manifest, fonts, images): from the server, the kept copy if it doesn't answer.
 * - Never: accounts (/api/), the world (/world, /world-info, /healthz), sound (streamed in ranges), this file.
 *
 * Players can turn it off with ?sw=off (apps/web/src/net/keep.ts), which also deletes the copy.
 */
const CACHE = 'alloy-frontier.v1';
const SHELL = '/';
/** Our page says so: Render's own "waking up" page doesn't. */
const MARK = 'name="alloy-shell"';
const PAGE_WAIT = 4000;
const FILE_WAIT = 3000;
const NEVER = /^\/(api\/|world$|world-info$|healthz$|sw\.js$)/;
const SOUND = /\.(mp3|ogg|wav|m4a|webm)$/i;

self.addEventListener('install', (event) => {
  // Keep the page now; the files it loads are kept as they're used, and the page sends the ones it already had.
  event.waitUntil(
    fetch(SHELL, { cache: 'no-cache' })
      .then((r) => keepShell(r))
      .catch(() => {}),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('alloy-frontier.') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** The page lists the files it loaded before this worker was in charge: keep them too. */
self.addEventListener('message', (event) => {
  const m = event.data;
  if (!m || m.t !== 'keep' || !Array.isArray(m.urls)) return;
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(
        m.urls.slice(0, 400).map(async (u) => {
          const url = new URL(u, self.location.origin);
          if (!keepable(url) || url.pathname === SHELL) return;
          if (await cache.match(url.href)) return;
          try {
            const r = await fetch(url.href);
            if (good(r, false)) await cache.put(url.href, r);
          } catch {
            /* not now */
          }
        }),
      ),
    ),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (req.mode === 'navigate') {
    if (url.origin === self.location.origin && (url.pathname === '/' || url.pathname === '/index.html')) event.respondWith(page(event));
    return;
  }
  if (!keepable(url)) return;
  if (url.pathname.startsWith('/assets/') || url.searchParams.has('v')) event.respondWith(keptFirst(req));
  else event.respondWith(serverFirst(event));
});

function keepable(url) {
  return url.origin === self.location.origin && !NEVER.test(url.pathname) && !SOUND.test(url.pathname);
}

/** A file from our server (not an error, and not Render's waking page standing in for it). */
function good(r, html) {
  if (!r || !r.ok || r.type !== 'basic') return false;
  const type = r.headers.get('content-type') || '';
  return html || !type.includes('text/html');
}

/** Keep a fresh copy of the page if it's ours. A new version of the game: drop the old version's files. */
async function keepShell(r) {
  if (!good(r, true)) return false;
  const text = await r.clone().text();
  if (!text.includes(MARK)) return false;
  const cache = await caches.open(CACHE);
  const old = await cache.match(SHELL);
  const oldText = old ? await old.text() : null;
  await cache.put(SHELL, r);
  if (oldText !== null && oldText !== text) {
    for (const k of await cache.keys()) {
      const p = new URL(k.url).pathname;
      if (p.startsWith('/assets/') && !text.includes(p)) await cache.delete(k);
    }
  }
  return true;
}

const wait = (ms) => new Promise((resolve) => setTimeout(() => resolve(null), ms));

/*
 * The fetch starts at once and the worker is kept alive until the fresh copy is kept (waking the server can hold the
 * request for a minute); the player gets the kept copy if the server hasn't answered by then.
 */
function page(event) {
  const fresh = fetch(event.request);
  const ours = fresh.then(async (r) => ((await keepShell(r.clone())) ? r : null)).catch(() => null);
  event.waitUntil(ours);
  return (async () => {
    const kept = await caches.open(CACHE).then((c) => c.match(SHELL));
    if (!kept) return fresh;
    return (await Promise.race([ours, wait(PAGE_WAIT)])) || kept;
  })();
}

async function keptFirst(req) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(req);
  if (kept) return kept;
  const r = await fetch(req);
  if (good(r, false)) await cache.put(req, r.clone());
  return r;
}

function serverFirst(event) {
  const req = event.request;
  const fresh = fetch(req);
  const ours = fresh
    .then((r) => {
      if (!good(r, false)) return null;
      const copy = r.clone();
      return caches.open(CACHE).then((c) => c.put(req, copy)).then(() => r, () => r);
    })
    .catch(() => null);
  event.waitUntil(ours);
  return (async () => {
    const kept = await caches.open(CACHE).then((c) => c.match(req));
    if (!kept) return fresh;
    return (await Promise.race([ours, wait(FILE_WAIT)])) || kept;
  })();
}
