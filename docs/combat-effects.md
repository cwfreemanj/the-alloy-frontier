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
- **Part 3 built, 8 Dec 2026:**
  - enemy attacks land in each enemy's element;
  - heavy blows smoulder as they wind up;
  - enemies fall in a last burst of their element.
- **Part 4 built, 9 Dec 2026:** sounds for the effects:
  - the Storm Arc's thunder;
  - a sound for each kind of weapon skill;
  - bows, staffs and Slow Match's explosion;
  - each enemy element's blows.
- **Part 5 built, 10 Dec 2026** (Neal's combat pass: "give me something special when I'm using a special skill"):
  - every skill's wind-up gathers its colour on the weapon, not only the long ones;
  - a skill's trail is wider, brighter and longer than a plain swing's;
  - every skill lands with a flare and a ring in its colour, bigger the later it's learned, and its element's burst
    (embers, ice, sparks, stone, wind);
  - a skill's hit stops the game a moment longer and shakes it a little more (`hitFeel.ts`).

**The looks and sounds are a first pass.** Colours and sizes live in a few tables (named below) for the creative director
to restyle; each sound is one entry in `FX_SOUNDS`.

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
| At rest | Lightning strikes along the weapon now and then and fades, and between the strikes an ironglass blade is a clear mirror (`entities/StormBlade.ts`, since 29 Dec; it was a glowing bar down the middle). Every second or so a small arc jumps along it, and now and then a spark drops off. |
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
| Thrust | A lance of light down the line, tapering to its point, with air rings along it | Lunging Thrust, Slip Under, Find the Gap, Misericorde, Half-Sword, Home Thrust, Breakthrough, Bowl Over, Rammer |
| Cut | A flare where it cuts, sparks thrown forward | Riposte, Cutpurse, Parry and Stab |
| Sweep | A wave of dust rolling out as wide as the cut, and sparks | Hew, Wide Cut |
| Knock | An impact star, shards of shield, a ring at their feet | Beat Aside, Beard Hook, Stave In, Thwart |
| Overhead | Driven into the ground in front as the blade lands: cracks, dust, debris, a ring, sparks. Felling Cut, the hardest blow, has a second ring and light | Final Slash, Murder Stroke, Felling Cut, Headsman, Last Rites, Forestall, Bite, Overhead Smash |
| Spin | A swirl of dust and sparks carried round, a ring as wide as the reach | Full Circle, Clear the Ground, Besom, Spinning Stab |
| Slam | Knell: the ground rings like a struck bell, three golden rings one after another. Rushing Chop: the landing, in dust and cracks | Knell, Rushing Chop |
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

**Long wind-ups build on the weapon** (Final Slash, Felling Cut, Knell, Overhead Smash, Clout and more): motes of the skill's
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

### Enemy attacks (part 3)

**Every enemy has an element,** from what it's made of (`ENEMY_ELEMENT` in `enemyEffects.ts`):

| Element | Enemies | Its look |
| --- | --- | --- |
| Fire | Cinder Scavenger, Slaghound, Magma Warden, Tuyère, Clinker, the Foundry's Warden, the Raider Captain, the Sow and its pigs | Orange and gold; glowing slag; smoke; scorch marks |
| Ice | Rime Stalker, Frost Colossus, Frazil, Penitent | Pale blue; ice shards that catch the light; white mist; frost |
| Glass | Sentinels, Glass Wisp | Blue-white; glass shards; cracks |
| Grove | Thorn Scavenger, Bramble Beast, Grove Matriarch, Woodwose, Puckfist | Green; splinters, leaves, spores |
| Stone | Scavengers, raiders, the Knocker | Warm sparks; stones; dust; cracks |
| The mere | The Merewife | Green-teal; water thrown up; a glow on the ground |

**What each kind of blow looks like, as it lands:**

| Look | Attacks | What it draws |
| --- | --- | --- |
| Swipe | slashes, sweeps, bashes | A trail swept across exactly the arc the blow hits, in the element's colour; fire enemies throw sparks with it |
| Chop | overhead chops | A trail from overhead down to the ground in front, then a small eruption where it lands |
| Claw | the hounds' bites | Three claw rakes and a spray |
| Pounce | the hounds' leap | Dust behind, streaks along the way, an eruption where they land |
| Charge | Rail Lunge, Charge, Rush | Dust behind and streaks along the way |
| Spike | Piston Jab, Glass Lance, Icicle Lance | A spike of light down the line, shards where it ends |
| Jet | Bellows Blast | Fire driven down its lane, smoke after it, a flash of light at the mouth |
| Gust | Gust | Wind streaks and a puff of dust |
| Ground | quakes, slams, Prism Burst, Shatter, Uproot, the Sow's tap | An eruption over the circle: a ring to its edge, its mark, its bits thrown up, sparks, its haze; light for a heavy blow from an elite or a glowing element |
| Pour | Slag Fall, the Sow's pour | Molten drops falling, then the splash and a glowing pool |
| Cloud | Spore Puff, Spore Burst | A green cloud swelling over the circle, glowing spores drifting in it |
| Cast | Cullet, Slingstone, Teeming, Serac, Elf-shot, Spate (8 Dec, [ranged-enemies.md](ranged-enemies.md)) | A flare at the hand for a spell, a few streaks for a thrown thing. What it lets go is drawn as it flies: a bolt of its element trailing sparkles (fire: flame and smoke), or a tumbling stone or block of ice. It goes off where it lands. An area's (Serac, Spate) is marked by a circle on the ground where it will burst, at the radius it hits, and erupts over exactly that circle (`enemyBurstFx`). |

**Around the blows:**
- **Heavy blows smoulder as they wind up:** motes of the element rise from the enemy, faster as the blow comes. Elites
  shed more.
  - This adds to the warning and never covers it: it rises from the body, well above the red marker on the ground.
- **A blow on the player** leaves a few bits of the element where it struck.
- **An enemy falls** in a last burst of its element: haze, motes, leaves for the grove. An elite gets a flash of light.

**The ground warnings are unchanged, and come first:**
- these effects start only when a blow lands;
- a ground blow's ring goes no farther than the circle it hits;
- a swipe's trail no farther than its reach.

A test checks this for every attack of every enemy.

**How it's wired:** `Enemy.fx` (set once by the game) is told when a blow becomes active, while a heavy blow winds up,
and when an enemy dies. It works for enemies the browser runs (offline) and for those mirrored from the server, so there
is no protocol change.

### "Reduce flashes" (Esc → Settings)

A new setting beside "Reduce camera shake", for anyone bothered by flashing light:
- the flashes of real light drop to 30%;
- the brightest flares shrink and dim by about half;
- the lightning in an awakened weapon comes and goes softly instead of striking.

### Sounds (part 4)

Asked for on 9 Dec, when Neal said to continue developing: sounds were first on this page's "later" list. They're
made in code like the game's other sounds, from tones and filtered noise, so there are no recordings
(`audio/fxSounds.ts`).

- **The Storm Arc:**
  - a rising whine as it winds up;
  - a thunderclap as it goes off: the crack, the boom, and a roll of about a second;
  - a zap as the bolts strike again;
  - a crackle on whatever it hit.
  - An imbued edge also ticks now and then at rest, barely heard.
- **Weapon skills:** one sound for each motion, as the skill lands:
  - a thrust pierces the air, a cut rings off the edge, a sweep whooshes;
  - a knock thunks, an overhead or a landing slams the ground, a spin whirls.
  - Felling Cut shakes the ground, and Knell rings like a struck bell.
  - **Accents:** a counter's parry clangs, a broken guard cracks (more quietly when armour is pierced), a finisher's
    kill shines, and a long wind-up gathers.
  - Later skills play louder.
- **Bows and staffs:**
  - an arrow twangs away and thunks home;
  - a staff's bolt shimmers off and bursts;
  - Petard blasts;
  - Slow Match's fire gathers, roars away and explodes.
- **Enemies:**
  - a blow that lands on the ground sounds in its element (fire, ice, glass, the grove, stone, the mere's water), with a
    rumble under a heavy one;
  - claws rake, spores puff, a gust blows, and Bellows Blast roars;
  - a thrown or cast attack ([ranged-enemies.md](ranged-enemies.md)) is heard as it's let go, as a player's would be:
    a spell as a staff's bolt (a fire one as a whoosh), a thrown stone or block of ice as a swing. It lands as a
    player's shot does (`shotImpact`), and an area's burst sounds as its element's eruption;
  - each enemy falls with a last sound of its element.

**How loud:** each sound was rendered offline, with nothing played, and weighted the way ears hear (A-weighting). The
loudest 50 ms of each was then compared with the game's own "hit":
- the new sounds sit between a swing (0.3×) and a critical hit (1.9×);
- the thunder is 1.3×, Slow Match's explosion 1.6×, Knell 1.5×;
- the whooshes are 0.5 to 0.8×;
- none peaks higher than a critical hit does.

**Where they're heard:**
- From where they happen: full volume within 8 m of the camera, fading to nothing at 40 m (`HEARING` in `Effects.ts`).
- Other players' skills and Storm Arcs, and enemies' blows, are heard too.
- The sound volume in Settings covers them all.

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
| `enemyEffects.ts` | Enemies: each one's element and its palette (`ENEMY_ELEMENT`, `PALETTES`), each attack's look (`attackLook`), and the blows, wind-ups, strikes on the player and falls. `enemyHooks` connects them to `Enemy.fx`. Their shots' looks are `enemyShotLook`, drawn by `game/EnemyShotPlay.ts`. |
| `combatFx.ts` | Every frame, for each blade in view (the player's, other players'): its trail, an imbued edge's crackle, the Storm Arc's wind-up, a long wind-up's charge. |
| `../audio/fxSounds.ts` | The effects' sounds (`FX_SOUNDS`), one recipe each. The effects play them through `Effects.sound(name, at, volume)`, which fades them with distance; the game connects that to its audio. |
| `../audio/synth.ts` | What every sound is made with: tones and filtered noise. It was moved out of `GameAudio.ts` unchanged. |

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
  - Felling Cut lands bigger than Headsman.
- **Shots (part 2):**
  - every shot has a look;
  - a Slow Match bolt trails fire in flight and explodes where it arrives.
- **Enemies (part 3):**
  - every enemy has an element;
  - every attack of every enemy draws something;
  - no ring is wider than its circle and no swipe longer than its reach;
  - heavy wind-ups smoulder, faster as they come, and light ones don't;
  - strikes on the player and falls leave their element;
  - all of every enemy at once stays in the pools.

`apps/web/test/combat-sounds.test.ts` (part 4). Nothing is played: a recorder stands in for the synth.
- **The sounds themselves:**
  - each is a few tones and some noise, within hearing and short;
  - none is louder at any moment, by its envelopes, than the loudest of the game's own;
  - the game plays them all by name.
- **Hearing:** full near the camera, fading farther off, gone past 40 m.
- **The Storm Arc:**
  - it whines, thunders and zaps;
  - what it hit crackles;
  - an edge at rest ticks quietly.
- **Skills:**
  - every swung skill is heard;
  - Knell rings, Felling Cut quakes, a counter clangs;
  - a broken guard cracks, and a finisher's kill shines.
- **Shots:** an arrow twangs and thunks; Slow Match roars away and explodes.
- **Enemies:**
  - every blow of every enemy is heard;
  - ground blows sound in their element, and heavy ones rumble;
  - each enemy falls with its element.
- **Wind-ups:** a long one is heard once, as it starts.

## 4. Next

- **For the creative director:** the colours and sizes. Where they live:
  - the Storm Arc's colours: `STORM` in `stormArc.ts`;
  - the swing trails: `SWING` in `combatFx.ts`;
  - the skills' colours: `SKILL_COLOURS` in `skillEffects.ts`;
  - the shots': `shotLook` in `shotEffects.ts`;
  - the enemies' elements and colours: `ENEMY_ELEMENT` and `PALETTES` in `enemyEffects.ts`.
  - what a player's element leaves on an enemy (burning, chilled, shocked): `STATUS_LOOK` in `statusEffects.ts`
    ([elements.md](elements.md)).
- **For Neal and the creative director:** listen to the sounds, and say which to change by name (an entry in
  `FX_SOUNDS`), and how: too loud, too long, too thin, or not what it should be. Which sound each element's blows make
  is `burst` in `PALETTES`.
- **Later, if wanted:**
  - the skills' own animations (they still borrow 11 motions);
  - effects on the creative director's own enemy models (from their weapons' real tips rather than the arc they hit).
