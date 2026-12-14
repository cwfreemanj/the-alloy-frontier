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
  during these runs. Late in the evening, with nearly all of it taken, the title screen took 3.4 seconds, from 11.8. The same
  three places then ran at 69, 65 and 80 FPS, from 40, 32 and 37 (section 4).
- **The freezes after the title are gone too.** The old game could stop for 2.7 seconds just after play began (section 3).
- **The picture is the same** (section 7).
- **A slower computer now helps itself.** While the player hasn't picked a graphics preset, the picture gets a little
  simpler if the frame rate stays under 45 (section 5).
- **On the live site** (14 Dec, the same laptop, as a new guest): the title screen came after 5.6 to 7.0 seconds in five
  visits of six, and after 9.3 in one with the processor 81 to 99% busy. Play begins a second later. It held 50 to 60 FPS
  for one minute at the full 1920×1080. In three others, with other programs using much of the graphics chip, it fell under
  45 and automatic graphics stepped in.
- **Not measured:** a slower laptop and other browsers.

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

| After | Title screen | Longest frame in the 5 seconds after it |
| --- | --- | --- |
| Nothing yet | 12.1 s | 2.7 s |
| The shaders (and the draws of section 4) | 6.2 s | 0.5 s |
| Laying out the world, and doing things at the same time | 3.7 s | 0.4 s |
| Automatic graphics and the rest | 3.8 s | 0.2 s |

(Other programs were using nearly all of the graphics chip. The 9.9 and 2.9 seconds in section 1 are from a calmer run.)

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

### Freezes once play has begun

- **The old game went on building shaders while it was played.** A first fight waited 0.1 to 0.3 seconds for one, and a walk
  on the new paths 0.8 to 1.2 seconds for seven.
- **The trees, cliffs and grass were the worst.** Their files load on their own, so on a slow connection or a busy computer
  they can arrive after play has begun. Held back until then on purpose, they stopped the old game for 2.7 seconds in one go,
  and 9 seconds in all.
- **In the new game no shader is first built in play.** In the same test its longest frame was 0.2 seconds. Every weapon and
  skill, every kind of enemy, all the gear, the mine and the bench marks were tried, and none brought a new one. What gear is
  made of is built once the title is up, so the start doesn't wait for it.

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

In one run, with nearly all of the graphics chip taken by other programs:

| | FPS before | FPS now | Script a frame | Things drawn | Triangles |
| --- | --- | --- | --- | --- | --- |
| Village | 40 | 69 | 22.1 → 11.5 ms | 1,338 → 545 | 3.9 → 2.9 million |
| Ironwood Trail | 32 | 65 | 27.3 → 11.8 ms | 1,154 → 504 | 3.8 → 2.8 million |
| Ironglass Quarry | 37 | 80 | 23.6 → 8.9 ms | 699 → 268 | 2.9 → 1.7 million |
| Foundry | 39 | 93 | 22.9 → 7.5 ms | 486 → 126 | 2.3 → 1.0 million |
| Ashfall Rift | 30 | 53 | 29.6 → 14.9 ms | 1,280 → 593 | 3.6 → 2.2 million |
| Rimeglass pass | 29 | 50 | 29.9 → 16.0 ms | 1,479 → 837 | 3.9 → 2.6 million |
| Thornveil | 26 | 42 | 35.6 → 19.6 ms | 1,744 → 820 | 5.1 → 3.9 million |
| Sunken Grove | 23 | 38 | 38.6 → 21.9 ms | 1,670 → 780 | 5.2 → 4.2 million |

It's steadier too. The slowest twentieth of the frames ran at 6, 24 and 32 FPS in the village, on the trail and in the quarry.
They now run at 44, 48 and 46.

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
one is still drawn.

**Corrected and fixed on 14 Dec.** This page gave 0.15 to 0.26 seconds as the longest frame in a change, which left out the
frame that asks for the shaders. The browser builds them on the side, but asking is work too, for some 1,800 things and 61
new shaders, and it was done in one go. On the live site the first change to low held the game for 1.5 to 1.6 seconds, with
other programs running. Now each frame asks for a few, for up to half as long as the game's own frames take
(`buildShadersInPlay`). Both versions in turn, five runs each unless it says otherwise:

| The first change to low | Longest frame before | Now |
| --- | --- | --- |
| The development laptop | 0.33 to 0.91 s | 0.08 to 0.27 s |
| The same, with other programs busy | 1.04 to 1.29 s | 0.13 to 0.30 s, and 0.81 s once |
| Its processor slowed 3 times (three runs) | 0.36 to 1.94 s | 0.17 to 0.20 s |

The low preset shows 1.0 to 1.8 seconds after it's chosen, from 0.9 to 1.3. A fixed few milliseconds a frame was tried first:
with the processor slowed 6 times it took 24 seconds. The steps to 85% and 70% cost nothing.

## 6. Also faster, and memory

- **New game to playing:** 0.4 seconds, from 0.9.
- **Changing gear on a Smith,** one of the two characters that wear what they forge, froze the game for 3 to 4 seconds with a
  full set on, even for a bow. Every worn piece was fitted to the body again at each change, by sorting thousands of points
  of skin for every point of the piece. Now only the piece that changed is fitted, and only the nearest points are kept: 0.04
  to 0.3 seconds. The fit is the same to the last digit, at 48,000 points.
- **Without a graphics chip,** as on some test machines: the title screen shows after 4 seconds instead of 6, and moves after
  9 instead of 14.
- **Memory is no higher.** After a walk round the map the game's page holds 0.6 GB, as before. All of Chrome holds 1.9 to
  2.0 GB, from 2.1 to 2.2, and most of the rest is its graphics process. The contest counts the page's
  highest heap ([limits](https://docs.opengame.io/reference/limits.md)), which is about 0.16 GB here, against its 1.2 GB.

## 7. Checked

- **The picture.** Twelve views, with both builds frozen at the same moment, were compared pixel by pixel: the village, its
  square and forge, two on the trail, the quarry, the Foundry's approach and five on the new paths.
  - In eleven, at most one pixel in 100,000 changed enough to count.
  - In the quarry it's one in 1,200. Two walls of the mine's mouth lie in the same plane and flicker against each other in
    both builds, and now the other one wins.
- **Typecheck, build and all 1,380 unit tests pass,** on the branch with #184 merged in. 39 are new here: the automatic graphics rule, bodies staying inside their
  ball in every clip, joined props, gear changed piece by piece, and the quick sums against the slow ones.
- **Two independent reviews of the code,** by fresh AI agents. One compared old and new for every enemy, the props, their
  shadows and half a million points of the map, and found them the same. Between them they found ten faults, most of them
  small, and all ten are fixed.
- **Play-throughs by script** (muted, the mouse not taken), alone and with two players on a local server: walking, fighting,
  gathering, the menus, the mine, a raid, the Depths, saving and continuing. No errors.
- **Automatic graphics in the running game,** with the processor slowed 8 times: 85% after 8 seconds, the low preset after 14.
- **The browser tests:** all 76 pass in one run (14 Dec), on the laptop's own graphics chip.

## 8. Still heavy

- **Trees, cliffs and shadows are most of what's left.** In a quiet moment the trail took about 10 ms a frame on the graphics
  chip: a third of it trees, an eighth shadows and a tenth the glow. A cliff face is 9,400 triangles however far it is.
  Simpler models for the distance would help slower laptops most. They're the creative director's area.
- **The Thornveil and the Sunken Grove are the slowest places,** at 42 and 38 FPS in the run above. They have the most trees.
- **A new chestplate or pair of gauntlets on a Smith** still takes 0.2 to 0.3 seconds. It could be spread over several frames.
- **The workshop's textures** take about a quarter of a second at the start. That code is shared with the Model Workshop, so
  it was left alone.
- **A browser that can't build shaders side by side** still waits for them one by one.
- **Started on low, then changed to a higher preset,** the ground keeps its simpler look until the game is reloaded, as before.
