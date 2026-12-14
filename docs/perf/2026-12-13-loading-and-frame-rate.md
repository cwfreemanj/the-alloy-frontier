# Loading and frame rate, 13 Dec 2026

The contest checks that a game can be played within 10 seconds, keeps 45 frames a second (FPS) at 1920×1080, and stays
under 1.2 GB of memory. On the morning of 13 Dec, Alloy took about 10 seconds to its title screen on the development laptop
and ran at 30 to 60 FPS. This is what was slow, what changed, and what's still heavy.

## 1. Verdict

| At 1920×1080, medium preset | Before | After | Target |
| --- | --- | --- | --- |
| Title screen, from a fresh browser profile | 9.9 s | 2.9 s | 6 s |
| Frame rate without the 60 Hz cap: village | 45 | 88 | 75 |
| Ironwood Trail | 47 | 88 | 75 |
| Ironglass Quarry | 49 | 116 | 75 |

- **The targets are met, on a laptop that was never quiet that day.** Other programs used about half of its graphics chip
  during these runs. With 70% or more of it taken, the same three places ran at 74, 67 and 85 FPS, from 42, 36 and 38
  (section 4).
- **The picture is the same** (section 7).
- **A slower computer now helps itself.** While the player hasn't picked a graphics preset, the picture gets a little
  simpler if the frame rate stays under 45 (section 5).
- **Not measured:** a slower laptop, other browsers, and the live site.

## 2. How it was measured

- **The computer:** the development laptop (Intel Arc 140V, 60 Hz screen, Windows, Chrome).
- **The browser:** a hidden Chrome window at 1920×1080 on the real graphics chip, muted, with the built game served from the
  same computer. Loading was timed from a fresh profile each time, so nothing was in the cache.
- **Old against new:** other programs used 44 to 99% of the graphics chip and one to seven processor cores. So the builds
  always ran turn about, and the tables give the middle of three to five runs unless they say otherwise.
- **Frame rates** are without the 60 Hz cap, over 3.5 seconds at each spot, after 2.5 seconds to settle.
- **Each step apart,** by building the game as it stood after it.

The scripts were throwaway, kept out of the repo.

## 3. Loading

| Title screen, after | Best of four | Middle of four |
| --- | --- | --- |
| Nothing yet | 10.5 s | 16.2 s |
| The shaders (and the draws of section 4) | 6.8 s | 8.4 s |
| Laying out the world, and doing things at the same time | 3.1 s | 4.3 s |
| Automatic graphics and the rest | 3.1 s | 4.2 s |

(This run was the busiest of the day. The 9.9 and 2.9 seconds in section 1 are from a calmer one.)

### Shaders: built one after another, and mostly the wrong ones

A shader is the small program that draws a material. The graphics driver has to build each one before its first use.

- **Half the wait was the first frame.** It built 61 shaders one after another, in 5.3 to 5.5 seconds, and nothing moved until
  they were done.
- **Most of what was built ahead of time was never used.** Drawing to the screen, into the post-processing's picture and into
  the shadow map each needs its own version of a shader. The old code built them all for the screen. Of 181 shaders, 75 were
  drawn with.

What changed (`world/Shaders.ts`):
- Every shader is asked for at once, as it will be drawn, while the loading screen is up. The browser builds them on several
  processor cores: 75 shaders take 1.3 seconds that way, and 6.0 to 6.6 one by one. 88 are built in all.
- Nothing is drawn until they're ready.
- Models that load after the title screen (trees, cliffs, grass, the forge's props) take the place of the simple ones only
  when their shaders are ready.

### Laying out the world: the same sums, done the slow way

- **`Math.hypot` is about 15 times slower than a plain square root,** because it guards against numbers far bigger than any
  map. Laying out the world takes millions of distances, so they now use the plain one (`distXZ`).
- **Far paths are skipped by a box around each,** and each square of the river's grid keeps only the stretches that can be
  the nearest there.
- Working out the ground's heights went from 571 to 145 ms, and planning the new paths from at least 1,200 to 479 ms.
- **The world is the same.** Every height, placement and collider was compared, and none moved by more than a billionth of a
  millimetre. The server uses the same code, so it still agrees with the browser.

### Waiting for one thing at a time

- The world is now built while the characters' files download, instead of after.
- The looks of the new paths' deposits are built one at a time once the title screen is up. They used to hold up the start.

## 4. Frame rate

In one run, with 70 to 98% of the graphics chip taken by other programs:

| | FPS before | FPS now | Script a frame | Things drawn | Triangles |
| --- | --- | --- | --- | --- | --- |
| Village | 42 | 74 | 21.7 → 10.9 ms | 1,338 → 546 | 3.9 → 2.9 million |
| Ironwood Trail | 36 | 67 | 24.2 → 11.7 ms | 1,147 → 503 | 3.8 → 2.8 million |
| Ironglass Quarry | 38 | 85 | 23.1 → 8.5 ms | 699 → 268 | 2.9 → 1.7 million |
| Foundry | 40 | 95 | 22.2 → 7.3 ms | 486 → 126 | 2.3 → 1.0 million |
| Ashfall Rift | 30 | 56 | 29.8 → 14.7 ms | 1,277 → 589 | 3.6 → 2.2 million |
| Rimeglass pass | 30 | 47 | 29.6 → 17.4 ms | 1,484 → 837 | 3.9 → 2.6 million |
| Thornveil | 27 | 42 | 33.8 → 19.7 ms | 1,766 → 807 | 5.1 → 3.9 million |
| Sunken Grove | 25 | 42 | 36.8 → 19.7 ms | 1,670 → 773 | 5.2 → 4.2 million |

It's steadier too. The slowest twentieth of the frames ran at 9, 7 and 30 FPS in the village, on the trail and in the quarry.
They now run at 43, 49 and 69.

What changed, most important first:

- **Enemies were drawn wherever one looked.** A moving body's outline can't be known in advance, so three.js was told never
  to skip one. Every enemy of the first areas was drawn twice each frame, once for its shadow, even far behind the camera,
  and so was every one within 50 m on the new paths. Each body now has a ball around it that holds it in any pose. One
  that's out of view isn't posed or drawn (`game/Sight.ts`), but its rules run on: an enemy behind you still walks up and
  strikes.
- **People and enemies farther than 130 m aren't drawn,** and bigger ones from farther, by their size. At that distance a
  person is a dozen pixels tall, in the haze.
- **Some bodies came in many pieces:** the Scavenger was nine things to draw, now two.
- **The forge was drawn board by board, and the buildings and small props part by part.** Parts that share a material are now
  one thing to draw, with one shape for all their shadows (`world/Bake.ts`). What opens, moves or glows on its own is still
  separate.
- **The cliffs round the valley were one huge thing,** drawn whole wherever you looked. They're now in squares of 32 m.
- **The 5 Dec fix for things that never move didn't work.** The switch it used spares an object, but not what's under it.
  About 16,400 objects were still recomputed every frame, and now it's about 3,150 (`core/still.ts`).
- **The sky is drawn last,** so it's only worked out where it shows.

The title screen gained the most, because the whole valley is in view: 75 to 77 FPS, from 19 at best.

## 5. Automatic graphics

`core/AutoGraphics.ts`, with tests.

- **When:** during play, and only while the player hasn't picked a preset. One they saved before this counts as picked,
  unless it's medium, the default.
- **The rule:** when the frame rate has stayed under 45 for 4 seconds, take the next step, then give it 3 seconds before
  judging again.
- **The steps:** 85% of the picture's width and height, then 70%, then the low preset.
- **A step has to help by 8%.** If fewer pixels didn't help, they come back and the low preset is next. If nothing changed the
  frame rate at all, the full picture comes back for good: something else sets the pace, such as a browser saving the battery.
- **It's remembered for the day,** so a slow computer doesn't go through it at every start, and one that was only busy starts
  afresh tomorrow.
- **In the pause menu,** the list of presets now starts with "automatic", so a player can pick any preset or go back. One line
  under the settings says what it's doing.

Changing preset used to freeze the game for 1.5 to 7.4 seconds. The new preset's shaders are now built first, while the old
one is still drawn, and the longest frame is 0.15 to 0.26 seconds (0.4 the first time, for a game that started on low).

## 6. Also faster, and memory

- **New game to playing:** 0.4 seconds, from 0.9.
- **Putting on a piece of armour for the first time** still holds the game up, but less: 1.0 second for gauntlets, from 2.3.
- **Without a graphics chip,** as on some test machines: the title screen shows after 4 seconds instead of 6, and moves after
  9 instead of 14.
- **Memory is no higher.** After a walk round the map the game's page holds 0.6 GB, as before. All of Chrome holds 1.9 to
  2.0 GB, from 2.1 to 2.2, and most of the rest is its graphics process. The page alone is well under the contest's 1.2 GB.
  All of Chrome isn't, so it matters which of them the contest counts.

## 7. Checked

- **The picture.** Twelve views, with both builds frozen at the same moment, were compared pixel by pixel: the village, its
  square and forge, two on the trail, the quarry, the Foundry's approach and five on the new paths.
  - In eleven, at most one pixel in 100,000 changed enough to count.
  - In the quarry it's one in 1,200. Two walls of the mine's mouth lie in the same plane and flicker against each other in
    both builds, and now the other one wins.
- **Typecheck, build and all 1,361 unit tests pass.** 34 are new: the automatic graphics rule, bodies staying inside their
  ball in every clip, joined props, and the quick distances against the slow ones.
- **Two independent reviews of the code,** by fresh AI agents. One compared old and new for every enemy, the props, their
  shadows and half a million points of the map, and found them the same. Between them they found ten faults, most of them
  small, and all ten are fixed.
- **Play-throughs by script** (muted, the mouse not taken), alone and with two players on a local server: walking, fighting,
  gathering, the menus, the mine, a raid, the Depths, saving and continuing. No errors.
- **Automatic graphics in the running game,** with the processor slowed 8 times: 85% after 8 seconds, the low preset after 14.
- **Not run:** the browser tests. They take over Neal's mouse, so they wait for his go.

## 8. Still heavy

- **Trees, cliffs and shadows are most of what's left.** In a quiet moment the trail took about 10 ms a frame on the graphics
  chip: a third of it trees, an eighth shadows and a tenth the glow. A cliff face is 9,400 triangles however far it is.
  Simpler models for the distance would help slower laptops most. They're the creative director's area.
- **The Thornveil and the Sunken Grove are the slowest places,** at 42 FPS in the run above. They have the most trees.
- **Armour's first wearing** takes 0.4 to 1.0 seconds a piece. It could be spread over several frames.
- **The workshop's textures** take about a quarter of a second at the start. That code is shared with the Model Workshop, so
  it was left alone.
- **A browser that can't build shaders side by side** still waits for them one by one.
- **Started on low, then changed to a higher preset,** the ground keeps its simpler look until the game is reloaded, as before.
