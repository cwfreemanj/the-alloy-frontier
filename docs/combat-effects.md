# Combat effects: the Storm Arc, weapon trails and what makes a fight flashy

**Status:** part 1 built, 8 Dec 2026: the effects toolkit, the new Storm Arc, weapon trails on every swing, hits that
flash, and a "Reduce flashes" setting. Part 2 (the weapon skills) and part 3 (enemy attacks) are next.

**The looks are a first pass for the creative director.** Colours and sizes live in a few tables (named below), so
they're easy to restyle.

## 1. Why

Neal, 8 Dec 2026:
- **The Storm Arc needed a much better effect.** It's the ability a strong ironglass masterwork awakens (key G). It was
  fourteen 1-pixel lines and a ring: WebGL can't draw thick lines.
- **Effects as a whole need flair, for players and for enemies.** There's no magic as such, but skills should be
  flashy, the ones learned with mastery most of all: more than "he swung the sword real wide".

Before this, `fx/Effects.ts` said "restrained by design: readability over spectacle". It had four pieces:
- a flat translucent arc;
- a flat ring;
- round sparks;
- those thin lines.

Readability still comes first where it matters: **the enemies' ground warnings are unchanged**, and effects never cover
them.

## 2. What players see

### The Storm Arc

| When | What |
| --- | --- |
| At rest | An imbued edge keeps its soft pulse. Every second or so a small arc jumps along it, and now and then a spark drops off. |
| Wind-up (0.25 s) | The blade brightens and crackles all the time. Arcs leap off it into the air, motes of light are drawn in to it, and a blue glow gathers on the ground underneath. |
| The discharge | A flash of real light lights the ground and everything around. Eleven thick forked bolts lash out to the edge of its 4.5 m reach and strike again three times as they fade, each grounding in sparks. The spin leaves an electric trail. A ring rolls across the ground, then a deeper blue one. The bolts leave a branching burn on the ground (a Lichtenberg figure, as real lightning does) that glows blue and cools to black over three seconds. Sparks fly out flat, motes drift up, and the camera kicks. |
| What it hits | Small arcs crawl over it for half a second, following it as it reels. |

**Other players** see the same, a little lighter.

### Every swing and every hit

- **Plain swings leave a trail that follows the blade,** sampled every frame and smoothed, so a fast sweep stays round.
  - Steel-white normally.
  - The ironglass blue on an imbued weapon.
  - Orange for Guardbreaker.
  - Gold for a finisher.
  - Heavy attacks' trails are longer.
  - They replaced the old flat arcs.
- **Skills leave trails too.** Their own looks come in part 2.
- **Hits land with hot streaks and a flash** where they struck, bigger for a heavy blow, a crit or a kill.
  - Blue for a guarded hit or a block.
  - Red for a hit on the player.

### "Reduce flashes" (Esc → Settings)

A new setting beside "Reduce camera shake", for anyone bothered by flashing light:
- the flashes of real light drop to 30%;
- the brightest flares shrink and dim by about half.

## 3. How it's built (`apps/web/src/fx/`)

| File | What |
| --- | --- |
| `Effects.ts` | The one entry point. Old calls (`sparks`, `slash`, `ring`, `lightning`) still work. It adds `spray`, `flare`, `impact`, `bolt`, `trail`, `mark`, `shockwave`, `flash` (light), `after` (beats in time), quality, and `reduceFlashes`. The `Telegraph` warnings are unchanged. |
| `Particles.ts` | Pooled particles facing the camera, in one instanced mesh per pool: one draw call each. Sparks stretch along their flight. Colours above white glow with bloom. |
| `Ribbons.ts` | Weapon trails and thick lightning, in one buffer and one draw call. A bolt is a white-hot core in a coloured glow, facing the camera. |
| `Decals.ts` | Marks on the ground that fade, each bent to the terrain under it and lying flat on decks and floors. |
| `fxTextures.ts` | The pictures, drawn once on a canvas: glow, flare, ring, smoke, shard, streak, leaf, claw; cracks, scorch, burn, frost, glow, ring. |
| `shapes.ts` | The lightning paths and the burn's branches: plain numbers, seeded, tested. |
| `stormArc.ts` | The Storm Arc's beats: at rest, the wind-up, the discharge, and what it hits. |
| `combatFx.ts` | Every frame, for each blade in view (the player's, other players'): its trail, an imbued edge's crackle, the Storm Arc's wind-up. |

**Flashes of real light** come from `world/LightPool.ts`:
- they are sources ranked with the lamps (`flash()`);
- they are never added to the scene, so the number of lights never changes;
- so no shader is rebuilt mid-fight (docs/perf/2026-12-05-evaluation.md).

**Game.ts changes are small:**
- `stepCombatFx` each frame;
- the Storm Arc on `active_start`, and in `remoteSlash`;
- `impact` on hits;
- `effects.prewarm` in `prewarm()`.

### Performance

- **Drawing:** four more draw calls when effects are showing (two particle pools, the ribbons, the marks), and none
  extra when they aren't.
- **Pools are fixed:**
  - 1,400 glowing particles;
  - 500 others;
  - 96 bolts;
  - 6,144 ribbon vertices;
  - 12 ground marks.
  - A full pool turns new ones away. Nothing is made or thrown away in a fight.
- **By quality:**
  - **Low:** 40% of the particles, no light flashes and no ground marks.
  - **Medium:** 75%.
  - **High:** all.
- **Distance:** nothing is drawn more than 45 m from the camera.
- **Compiled at load:** everything is compiled in `Game.prewarm()`.
- **Measured** (dev build, CPU, offline): a frame with a Storm Arc going took 11.8 ms on average against 11.3 ms standing
  still.

### Tests

`apps/web/test/combat-effects.test.ts`:
- **Shapes:**
  - bolts start and end where they should and stray only so far;
  - forks leave from the main bolt;
  - the burn stays in its disc.
- **Pools:** never grow, and empty in time.
- **Quality and the setting:**
  - low draws less, with no light and no marks;
  - "Reduce flashes" dims the light;
  - nothing is drawn far away.
- **The Storm Arc:**
  - its bolts strike again and stay inside its reach;
  - what it hits crackles, and stops when it's gone.
- **Trails:** every melee attack has one and shots don't, with the right colours.
- **Flashes:** outrank the lamps, then go, and the number of lights never changes.

## 4. Next

- **Part 2: the weapon skills.**
  - Each of the 11 motions gets its own look: a thrust's lance of light and air rings, a spin's swirl, an overhead's cracks
    and debris, a slam's shockwave, Knell's bell rings, Slow Match's fireball.
  - A skill's traits add accents: gold for finishers, shards for guard-breakers and for ignoring defense, a parry star for
    counters, dust for charges.
  - Skills learned later look grander.
  - Arrows and bolts get streaks and landing bursts.
- **Part 3: enemy attacks.**
  - Each enemy has an element (fire, ice, glass, grove, stone), and its blows land in it: lava and embers, ice shards and
    frost, glass glints, spores and leaves, rocks and dust.
  - Swings leave trails in the enemy's colour, and bites leave claw marks.
  - Blasts and lances get jets and spikes.
  - Elites' blades smoulder as they wind up.
- **For the creative director:** the colours and sizes here, and later the per-skill and per-enemy tables. The Storm Arc's
  colours are `STORM` in `stormArc.ts`; the swing trails are `SWING` in `combatFx.ts`.
