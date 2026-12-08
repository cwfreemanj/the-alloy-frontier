# Combat effects: the Storm Arc, weapon trails and what makes a fight flashy

**Status:**
- **Part 1 built, 8 Dec 2026:**
  - the effects toolkit;
  - the new Storm Arc;
  - weapon trails on every swing;
  - hits that flash;
  - a "Reduce flashes" setting.
- **Part 2 built, 8 Dec 2026:**
  - each of the 40 weapon skills has its own look, grander with mastery;
  - arrows and bolts have trails and landings.
- **Part 3 (enemy attacks) is next.**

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
- **Skills leave trails too,** each in its own colour (below).
- **Hits land with hot streaks and a flash** where they struck, bigger for a heavy blow, a crit or a kill.
  - Blue for a guarded hit or a block.
  - Red for a hit on the player.

### The weapon skills (part 2)

**How each skill's look is put together:**
- **Its motion** gives it a look of its own (each skill uses one of 11 motions, `SKILL_MOVES`).
- **Its traits**, read from its rules (`SkillDef`), add accents and pick its colour.
- **The mastery that teaches it** sets how grand it is:
  - **Mastery 3:** modest.
  - **Mastery 6:** bigger, with light on the heavy ones.
  - **Mastery 12:** the biggest: longer, brighter trails, more of everything, and light.

| Motion | Its look | Skills |
| --- | --- | --- |
| Thrust | A lance of light down the line, tapering to its point, with air rings along it | Lunging Thrust, Slip Under, In the Gap, Misericorde, Half-Sword, Home Thrust, Forlorn Hope, Bowl Over, Rammer |
| Cut | A flare where it cuts, sparks thrown forward | Riposte, Cutpurse, Quillon |
| Sweep | A wave of dust rolling out as wide as the cut, and sparks | Hew, Wide Berth |
| Knock | An impact star, shards of shield, a ring at their feet | Beat, Beard Hook, Stave In, Thwart |
| Overhead | Driven into the ground in front as the blade lands: cracks, dust, debris, a ring, sparks. Felling Cut, the hardest blow, has a second ring and light | Final Slash, Murder Stroke, Felling Cut, Kindling, Pestle, Forestall, Kerf, Mortar |
| Spin | A swirl of dust and sparks carried round, a ring as wide as the reach | Moulinet, Clear the Ground, Besom, Rondel |
| Slam | Knell: the ground rings like a struck bell, three golden rings one after another. Springboard: the landing, in dust and cracks | Knell, Springboard |
| Shot, cast, burn | The arrow or bolt is the effect (below) | the bow's and the staff's |

| Trait (from the rules) | Accent | Colour |
| --- | --- | --- |
| Finisher | Embers and light where it lands; a burst of gold when it kills | gold |
| Breaks a guard | An impact star and shield shards; more shards when the guard breaks | orange |
| Answers an attack (`opening`) | A silver parry star as it starts | silver-blue |
| Ignores defense | Shards of armour and a cold glint where it hits | cold blue-white |
| Charges (lunge of 2.5 m or more) | Dust kicked up behind, streaks of speed | (the skill's) |
| Leaps back (Parting Shot) | Dust where they leapt from | |
| Blunt | A puff of dust where it hits | warm |

**Every skill's trail is its colour,** longer and brighter the later it's learned. A full turn shows its bright edge more
than its body, so it reads as a ring of light, not a sheet over the player.

**Long wind-ups build on the weapon** (Final Slash, Felling Cut, Knell, Mortar, Clout and more): motes of the skill's
colour are drawn in, faster as it comes. Slow Match gathers fire at the staff's end for its second of wind-up.

**Rings never promise more than the blow does:** a ground blow's ring goes no farther than the skill's reach.

### Arrows and bolts (part 2)

| Shot | In flight | Where it lands |
| --- | --- | --- |
| A plain arrow | A faint streak | A few chips |
| A plain bolt (the staff) | Sparkles shed behind it | A burst |
| Bodkin | A bright tracer, a flash as it's loosed | A sharp glint, sparks carried on through |
| Clout | A long gold tracer | A sharp glint |
| Blunt | A faint streak | A thump of dust |
| Broadhead | A red tracer | A cutting flash |
| Parting Shot | A pale tracer | A few chips |
| Linstock | Blue sparkles | A burst |
| Petard | Gold sparkles | A small blast: light, sparks, smoke, debris |
| Slow Match | A fireball trailing flame, smoke and embers | An explosion: a flash of light, a dome of fire, smoke rolling up, embers, debris, a ring, a scorch mark |

A shot into the open now ends where it meets the ground and lands there, instead of flying on out of sight under it.
That's only for show: a shot hits only the target it was loosed at, as before.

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
| `skillEffects.ts` | The skills: `skillLook` (motion, tier, colour, traits), `skillEffect` (as it lands), `skillHit` (where it strikes), `skillTrail`, the wind-up charges, and the pieces (lance, air rings, ground blow, dust, debris, embers, shards, swirl, bell rings). Colours: `SKILL_COLOURS`. |
| `shotEffects.ts` | Arrows and bolts: `shotLook` per attack, the trail in flight, the flash as it's loosed, and what it does where it lands. |
| `combatFx.ts` | Every frame, for each blade in view (the player's, other players'): its trail, an imbued edge's crackle, the Storm Arc's wind-up, a long wind-up's charge. |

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
- **Skills (part 2):**
  - all 40 have a look whose tier matches the mastery that teaches them;
  - their traits and colours follow the rules;
  - later skills' trails are longer and brighter;
  - every swung skill draws something and shakes the camera only so much;
  - all 40 at once stay within the pools and are gone in seconds;
  - Felling Cut lands bigger than Kindling.
- **Shots (part 2):**
  - every shot has a look;
  - a Slow Match bolt trails fire in flight and explodes where it arrives.

## 4. Next

- **Part 3: enemy attacks.**
  - Each enemy has an element (fire, ice, glass, grove, stone), and its blows land in it: lava and embers, ice shards and
    frost, glass glints, spores and leaves, rocks and dust.
  - Swings leave trails in the enemy's colour, and bites leave claw marks.
  - Blasts and lances get jets and spikes.
  - Elites' blades smoulder as they wind up.
- **For the creative director:** the colours and sizes here, and later the per-enemy table. Where they live:
  - the Storm Arc's colours: `STORM` in `stormArc.ts`;
  - the swing trails: `SWING` in `combatFx.ts`;
  - the skills' colours: `SKILL_COLOURS` in `skillEffects.ts`;
  - the shots': `shotLook` in `shotEffects.ts`.
