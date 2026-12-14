# Performance evaluation, 5 Dec 2026: stutter, lag and what was fixed

Neal asked for a performance evaluation before more features: is anything set up to stutter or lag? This is that
evaluation, the fixes it led to, and what's still heavy.

**Later:** [13 Dec](2026-12-13-loading-and-frame-rate.md) found that two of these fixes worked only in part, and finished
them: most of the shaders compiled while loading were never used, and most objects were still recomputed every frame.

## 1. Verdict

- **There was stutter, and it is fixed.**
  - Walking between areas froze the game for 100 to 500 ms at a time: once or twice a route, and on the Ashfall Rift
    often.
  - Going down into the Foundry Depths froze it for about a second every time.
  - After the fixes, no route has a frame longer than 33.5 ms: at worst one missed refresh at 60 Hz.
- **The world server had a lag problem waiting to happen.**
  - Every player was sent every other player and every moving enemy, 15 times a second, wherever they were.
  - That is about 150 KB/s for each player with 40 online, and 13.5 MB/s out of the server with 64.
  - It is now about a third of that.
- **The steady frame rate is unchanged and fine on this laptop:** 60 FPS at 1920×1080 on medium, 69 to 82 without the
  60 Hz cap. Weaker computers have less headroom than that (section 5).

## 2. How it was measured

- **The computer:** the development laptop (Intel Arc 140V, 60 Hz screen, Windows), the same model as Neal's.
- **The browser:** a real Chromium window at 1920×1080, medium preset, offline (`?world=off`), with a new character.
- **Nine walks** like a player's: sprinting along the village, the trail, the quarry, the Foundry and the three new
  paths, and back.
  - Every frame's time was recorded from `requestAnimationFrame`, and long tasks from the browser.
  - CPU profiles were taken on an unminified build, to see what runs during slow frames.
- **Old against new:** each build was walked the same way. The final comparison was without the profiler, because starting
  it causes one slow frame of its own.
- **The Depths:** on a local world server, going down and up twice, three times for the old build.
- **The server:** the world room in Node, with 1 to 64 bots wandering ten spots and some in the Depths. It measured the
  tick's time and the bytes sent, as JSON text: the server doesn't compress.

The scripts were throwaway, kept out of the repo. Rerunning this takes about half an hour.

## 3. What was found, and fixed

### The freezes: shaders compiled in the middle of play

Two thirds of the time in slow frames was the graphics driver compiling a shader the game had to wait for. There were
two causes.

- **The number of point lights kept changing.**
  - three.js builds each lit shader for a set number of point lights. When the number changes, every lit shader is rebuilt
    at once.
  - The new paths' lava pools and lamp-lit ruins switch on and off with distance, so walking past them changed the count
    (5 lights in the village, 7 in the Ashfall Rift).
  - The Depths' lamps did the same on the way in and out.
- **Some shaders were first needed in play:** distant scenery, enemies far away, deposits built as you come near, effects
  first used in a fight. The count grew from 86 to 116 on one walk.

What changed:
- **A fixed number of lights** (`world/LightPool.ts`): 2 on low, 5 on medium, 8 on high.
  - Every lamp in the game is now a source the pool lights for. Each frame, the real lights go to the lamps that matter
    most near the player.
  - The count never changes, so no shader is ever rebuilt for it.
  - A lamp that isn't among the nearest isn't lit. Players won't notice that with five.
- **Everything compiled while the game loads** (`EmberholdWorld.compileEverything`, `Game.prewarm`): hidden things
  included, one deposit of each kind, and one of each effect out of sight.
  - Shaders now stay at 112 everywhere.
  - Waiting for each new shader is now skipped outside debug builds (`checkShaderErrors`).

| Route (60 Hz cap) | Old: slowest frame | Old: frames over 33 ms | New: slowest frame | New: frames over 33 ms |
| --- | --- | --- | --- | --- |
| Village | 100 ms | 3 | 16.9 ms | 0 |
| Ironwood Trail | 33.5 ms | 3 | 33.3 ms | 0 |
| Quarry | 33.5 ms | 1 | 33.5 ms | 2 |
| Foundry | 17.1 ms | 0 | 33.4 ms | 1 |
| Ashfall Rift | 383 ms | 28 | 33.4 ms | 1 |
| Rimeglass | 117 ms | 1 | 16.8 ms | 0 |
| Thornveil | 33.5 ms | 1 | 33.4 ms | 0 |
| First 8 s after starting | 50 ms, 48 FPS | 17 | 33.4 ms, 57 FPS | 3 |
| Going down into the Depths | 967 to 1,050 ms, every time | | 34 to 50 ms | |

### Work the frame didn't need

- **8,265 objects had their positions recomputed every frame,** 13% of the main thread's time.
- **5,823 of them were enemies,** most out of sight on the new paths.
- **Now skipped:** the terrain, scenery, the forge, the paths' props, the Depths' walls, and enemies and deposits out of
  sight.
- This didn't raise the frame rate measurably. On this laptop the limit is drawing, not the main thread (section 5).

### The server's traffic

| | 1 player | 20 | 40 | 64 | 40, 15 of them in the Depths |
| --- | --- | --- | --- | --- | --- |
| Tick (server time, ms) | 0.04 | 0.5 | 0.6 | 0.6 | 0.7 |
| Before: KB/s sent to each player | 4.5 | 94 | 147 | 212 | 68 |
| After: KB/s sent to each player | | 34 | 52 | 73 | 26 |
| Before: MB/s out of the server | | 1.9 | 5.9 | 13.5 | 2.7 |
| After: MB/s out of the server | | 0.7 | 2.1 | 4.6 | 1.0 |

What changed:
- **Players are sent the others within 160 m, and their party wherever they are.**
  - Those over 60 m away are sent five times a second instead of fifteen. At that distance they're small on screen, and
    already smoothed.
  - Someone coming into range is introduced, and someone leaving it is let go quietly.
  - Your own state isn't sent back to you.
- **The world's enemies are sent within 120 m.** One coming into range is sent in full.
- **A message going to many players is made into text once,** not once per player.

The tick itself was never a problem: under a millisecond at 64 players, against 50 ms.

## 4. Checked

- Typecheck and build pass, and all 752 unit tests (6 new, for who is sent what).
- All browser tests pass.
- The walks and Depths runs above, old build against new.

## 5. What's still heavy (not changed here)

- **Drawing.** The heaviest views draw 900 to 1,550 things a frame (about 1.2 to 2.2 million triangles).
  - Each enemy figure is about 20 draws, and the new paths have many.
  - Without the cap this laptop runs 69 to 82 FPS. A laptop half as fast would run under 60 on medium where it's busiest.
  - The fixes would be fewer draws for enemies (one mesh each, or simpler ones far off), and lighter distant scenery.
- **Looking down the valley from the Foundry** drops a refresh now and then (about 5% of frames, old and new alike): the
  whole map is in view.
- **Other players' bodies** compile their shaders the first time a new body type is seen. That's a short stall once per
  type per session.
- **Load:** the game is playable about a second later than before (7.3 to 7.6 s against 6.3), because everything compiles
  first.
- **The server isn't measured on Render.** The free plan has a small share of a CPU: 64 players there haven't been tried.
- **No compression** on the connection. With the traffic cut, it isn't needed yet.

## 6. Worth doing next

- A performance report from a slower computer than these two laptops: Esc → Copy performance report, in the village and
  the Ashfall Rift. That's item 9 for the technical director in [../NEEDED.md](../NEEDED.md).
- Before many more enemies or players: fewer draw calls for enemies, and a load test of the world server on Render.
