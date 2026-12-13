# Waking the world

The hosted game runs on Render's free plan. The server sleeps after 15 minutes with no one playing, and takes about a
minute to wake on the next visit (roadmap section 6). Until a paid, always-on server is approved, the game makes
the wait clear instead of letting it look broken.

## What a player sees

- **First visit while the server is asleep:** Render's own "waking up" page shows. The game can't do anything here
  yet, because the browser doesn't have any of it.
- **Later visits while the server is asleep:** the game opens straight away from the copy the browser kept. The title
  screen shows a **Waking the world** panel where the sign-in form would be. It has a timer, a bar that fills over
  about a minute, and the reason: no one has played for a while, so the server went to sleep. The game asks the
  server every few seconds and carries on by itself when it answers: the sign-in form appears. A guest can start
  playing meanwhile and joins the world when it's up. After three minutes the panel says it's taking longer than
  usual and the server may be down. The game keeps trying (every 15 seconds after five minutes).
- **Playing when the server restarts** (an update, or Render restarting it): the status line says the world may be
  restarting or waking up, and the game reconnects, trying at most 10 seconds apart.

## The kept copy

`apps/web/public/sw.js` is a service worker. It only runs for the hosted game, not on this computer, where files
change all the time.
- **The page:** from the server if it answers within 4 seconds, otherwise the kept copy. Render's waking page is
  never kept: the game's page carries `<meta name="alloy-shell">` and Render's doesn't.
- **Files whose names change with their contents** (`/assets/…`, and models with `?v=`): the kept copy, else the
  server.
- **Other game files** (the models' manifest, for example): from the server, or the kept copy if the server doesn't
  answer within 3 seconds.
- **Never kept:**
  - accounts (`/api/`);
  - the world itself (`/world`, `/world-info`, `/healthz`);
  - sound, which is streamed in pieces;
  - `sw.js` itself.
- **A new version of the game:** when the page that comes back from the server is a new one, the old version's files
  are dropped.
- **Getting the first visit's files:** the files loaded before the worker took charge are sent to it once the game
  has started (`keepLoaded` in `apps/web/src/net/keep.ts`), so the second visit can open without the server.

## An older copy

If the server was updated while it slept, the kept copy is the older game. `/world-info` names the game file the
server serves now (`client`, for example `index-AbC123.js`). If it isn't the page's own file, the page reloads once
for the current game. It doesn't reload if someone has already started playing (a guest who started while it woke):
they play the older version until the next visit.

Only a page the world server served itself reloads (`olderCopy` in `apps/web/src/net/WorldClient.ts`). A copy hosted
elsewhere, such as the Vercel copy or the OpenGame entry, is a build of its own whose file never matches the
server's, and reloading it would only load the same copy again.

## Copies hosted elsewhere

These copies find the world at the address baked into their build (`VITE_WORLD_URL`), not at the host that served
them. While Render's server sleeps they show the same Waking the world panel, and a guest can start playing
meanwhile. How to build one and let it connect is in the README, under Hosting.

### The contest copy

OpenGame's rules don't let a game ask a player for an account. So the copy on its addresses (`*.opengame.gg`) is for guests
only (`apps/web/src/edition.ts`). It's told by its address, so any build uploaded there is right:
- **The title screen** has one button, Play. There's no sign-in form and no Waking the world panel. The name other players
  see is made up, and can be changed.
- **While the server sleeps**, the line at the top says the player is on their own until the shared world wakes up. They join
  by themselves when it does. With no connection at all, as in OpenGame's offline check, they keep playing alone.
- **Left out**, because they need an account: trading, duels, friends, guilds, whispers and world chat, the trading post, the
  hidden ways, and the mine's deep levels while online. Everything else is there. The server's lines that tell a guest to sign
  in are reworded.
- **The world's address** is known without `VITE_WORLD_URL`.
- **No kept copy** (above): OpenGame serves the files itself, and never sleeps.
- **If the browser refuses to store anything**, as private windows can for a game inside another site's page, the game still
  starts. The title says progress lasts until the page is closed.

`?contest` shows this copy on this computer. The tests are `apps/web/test/contest-copy.test.ts` and
`tests/e2e/contest.spec.ts`.

## Turning it off

- **For a player:** open the game with `?sw=off`. This removes the worker and deletes the kept copy.
- **For everyone:** replace `sw.js` with one that unregisters itself. The server sends `sw.js` with `no-cache`, so
  browsers pick up a new one on their next visit.

On this computer, `?sw` keeps a copy anyway and `?waking` keeps trying instead of going offline. The browser tests in
`tests/e2e/waking.spec.ts` use both.

## Not done

- **First visits still see Render's page.** To change that, the game's files would have to be served from somewhere
  that doesn't sleep, such as a Render static site. That is new infrastructure and needs the owner's approval.
- **An always-on server** (about $7 a month) would remove the wait altogether. Also the owner's decision.
