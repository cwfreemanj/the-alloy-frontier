# Thrown and cast attacks: enemies that fight from a distance

**Status:**
- Built 8 Dec 2026, waiting for review.
- The same evening Neal asked for three more things, now built:
  - accurate area damage and impact areas;
  - a guard that holds more with a shield;
  - telling single-target hits, multi-hits and area hits apart.
- **The six attack names are approved:** Neal, 9 Dec 2026: "The attack names are good". They're all in one place
  (`RANGED_ATTACKS` in `packages/game-rules/src/frontierEnemies.ts`).

## 1. Why

Neal, 8 Dec 2026: "Do we have any distance enemies? And we need to look at adding magic staffs and wands. That would be
the main way for players to access magic spells, but that part can come later. I would rather the enemies have distance
and magic attacks for now."

Then, the same evening: "Make sure there is accurate aoe damage and impact area. The player should be able to block
some damage especially if they have a shield and are actually blocking. Need to make sure it knows the difference
between a single target hit and multi hit and it aoe hits".

**What there was before this:**
- **The Tuyère** was the only enemy that attacked from a distance. Its Bellows Blast covers a narrow lane 3 to 9.5 m
  long, but the whole lane is hit at the instant it goes off.
- **The Sow** pours iron on a circle 9 m in front of it.
- **Charges** (Rail Lunge, Charge, Rush, Pounce) cover ground, but they are melee.
- **Nothing flew.** Every enemy attack was a cone or a circle checked at the moment it became active.
- **No enemy used magic.** The elements of part 3 of the combat effects are looks only.
- **A raised guard stopped 80% of any blow,** whether it was held with a weapon or a shield.

## 2. What players meet

Six existing enemies have a new attack that they use only at a distance. Their own blows still answer anyone who
closes in. There are no new bodies, placements or enemy names.

| Where | Enemy | Attack | What flies | Spell or thrown | Kind | Reach |
| --- | --- | --- | --- | --- | --- | --- |
| Rimeglass Hollow | Glass Wisp | Cullet | a bolt of broken glass | spell | single target | 4 to 16 m |
| Thornveil Deepwood | Thorn Scavenger | Slingstone | a stone from a sling | thrown | single target | 5 to 14 m |
| Ashfall Rift (boss) | Magma Warden | Teeming | a fan of 3 molten gobs | spell | 3 hits | 6 to 18 m |
| Thornveil Deepwood (boss) | Grove Matriarch | Elf-shot | a fan of 5 glowing seeds | spell | 5 hits | 6 to 16 m |
| Rimeglass Hollow (boss) | Frost Colossus | Serac | a block of ice that shatters | thrown | area, 2.5 m | 6 to 18 m |
| The Deepwood's hidden way | The Merewife | Spate | a burst of mere-water | spell | area, 3 m | 6 to 16 m |

**How each one plays:**
- **The Glass Wisp keeps its distance**, as the Tuyère does: closer than 6 m it backs away, and it holds 7.5 m out.
- **The Thorn Scavenger slings at anyone who holds off**, and chops up close.
- **The bosses can't be kited anymore:** beyond their Charge they cast or throw.

**Left alone on purpose:**
- the first areas (the trail, the quarry, the Foundry, the Warden and the raids), which are tuned for the M4
  playthroughs;
- the Knocker;
- the hounds and the Frazil swarm, which are about speed.

### The three kinds

- **A single target** (Cullet, Slingstone): one shot, and it hits the first player it reaches, once.
- **Several hits** (Teeming, Elf-shot): a volley. **Each shot is its own hit**, and each stops at the first player it
  reaches:
  - three players standing in a Magma Warden's three lanes take one hit each;
  - one player standing where two of the Grove Matriarch's lanes cross takes two.

  The lanes are 10° to 12° apart, and the shots are only used from 6 m out. So nobody can be in more than two lanes at
  once.
- **An area** (Serac, Spate): it **bursts where it stops**: on the first player it reaches, a wall, the ground, or the
  end of its flight. Everyone of that place within its radius of the burst is hit once:
  - **The one it burst on takes it full.**
  - **The others are measured from the burst to the nearest part of their body,** where their body is a column 0.4 m
    wide and 1.9 m tall. They take full damage at the burst, falling evenly to **half at its rim**, and nothing beyond.
    For example, a Serac's 40 is 40 at the burst, 30 at 1.25 m and 20 at 2.5 m.
  - **A wall or a rock between someone and the burst shields them.**

  The falloff was a choice. Being caught at the edge of a splash should hurt less than taking it full on, and a clear
  rim tells players where safety starts. The rule is `areaDamage` and `AREA.edge` in `packages/game-rules/src/enemy.ts`.

### Seeing it coming, and getting out of the way

- **The warning is a lane on the ground for each shot,** as wide as what flies and as long as it goes. A volley shows
  its fan. Light attacks have amber lanes and heavy ones red.
- **The lane is where the shot goes.** Every enemy stops turning 70% of the way through a windup, so it commits to its
  line.
- **An area's shot also marks where it will burst.** While it flies, a circle on the ground shows where it will land if
  nobody moves, at exactly the radius the server measures. It moves if you do, and fills as the shot comes. Where it
  bursts, its element erupts over exactly that circle: the ring goes to its edge and no further.
- **A shot flies straight and doesn't follow you.** Step out of its lane, even while it's flying, or roll through it: the
  roll's moment of grace dodges any of these, as it dodges any blow.
- **It stops** at the first player it reaches, a wall, a rock, a big trunk, or the ground. A post too slim to hide
  behind doesn't stop it.

### The guard, with and without a shield

**A raised guard only counts while the block key is held,** while you aren't attacking or rolling, and while you face
what hit you (within 75° of straight ahead):
- **a shot:** the way it came along its path;
- **an area's splash:** the burst. A burst behind you isn't guarded.

"With a shield" means an unbroken shield worn in the off-hand.

| What hits | Unguarded | Guard held with a weapon | Guard held with a shield |
| --- | --- | --- | --- |
| A blow (melee) | all of it | a fifth (80% stopped) | a fifth (80% stopped) |
| A thrown thing (Slingstone) | all of it | half | 15% (85% stopped) |
| A spell (Cullet, and each of Teeming's and Elf-shot's) | all of it | 70% (30% stopped) | 40% (60% stopped) |
| An area's burst (Serac, Spate: the one it burst on, and the splash) | all of it | 80% (20% stopped) | half |

- **Blows are unchanged:** a weapon and a shield still both stop 80% of them. Making shields better against blows
  would change every fight, so it's left for Neal to decide.
- **A thrown thing is caught on a shield** better than it can be parried.
- **A spell finds the gaps** in both.
- **A burst can hardly be parried,** though a shield turned to it takes half.
- **Armour counts half against a spell** (`SPELL.armour`), as before. It counts in full against thrown things.

**How each kind meets the guard:**
- **A single target:** one hit, guarded once.
- **Several hits:** each hit is guarded on its own. Each blocked hit costs stamina, as every block does (30% of the hit,
  raw). So a volley drains the guard faster, and if the stamina runs out partway through, the guard breaks: that hit
  does 60% and staggers, and the rest of the volley comes through whole while staggered.
- **An area:** one hit for each player it reaches. Its damage is set by their distance first, then their guard takes
  its share.

The guard table is `GUARD_TAKEN` in `packages/game-rules/src/combat.ts`, and it's used by the existing guard,
`PlayerCombat.receiveHit`. As for every blow, the guard is applied in the hit player's browser.

### The Codex

Each attack's line now says what it is, its kind and how far it reaches. For example: "A spell, at one target, from 4 to
16 m", "A spell, a volley of 5, from 6 to 16 m", or "Thrown, bursting over 2.5 m, from 6 to 18 m".

## 3. Their names (approved)

Neal approved all six on 9 Dec 2026: "The attack names are good".

Each is a real word whose meaning tells what the attack is. The smiths of Emberhold named the Ashfall's with their
trade's words.

- **Cullet:** broken glass fed back into the melt, from French *collet*, "little neck" (the glass left on the
  blowpipe). Merriam-Webster also offers French *cueillette*, "gathering".
  [Merriam-Webster](https://www.merriam-webster.com/dictionary/cullet), [Wordsmith](https://wordsmith.org/words/cullet.html).
- **Teeming:** the steelworks' word for pouring molten metal from a ladle into ingot moulds. From Middle English
  *temen*, from Old Norse *tœma*, "to empty". The "swarming" sense is a different word.
  [Merriam-Webster](https://merriam-webster.com/dictionary/teem), [Kallanish](https://kallanish.com/en/glossary/teeming).
- **Serac:** a tower or block of glacier ice. From Swiss French *sérac*, a crumbly whey cheese (Latin *serum*, whey)
  that it was thought to look like. [Wikipedia](https://en.wikipedia.org/wiki/Serac),
  [Wiktionary](https://en.wiktionary.com/wiki/s%C3%A9rac).
- **Elf-shot:** Old English *ylfa gescot*, a sudden stabbing pain blamed on elves' invisible arrows (the charm *Wið
  færstice*). Later, flint arrowheads found in fields were called elf-arrows.
  [Wikipedia](https://en.wikipedia.org/wiki/Elfshot).
- **Spate:** a sudden flood. Older Scots and northern English, recorded from 1420; its origin is uncertain, perhaps
  akin to *spatter*. [DOST](https://dsl.ac.uk/entry/dost/spate), [Wiktionary](https://en.wiktionary.com/wiki/spate).
- **Slingstone:** plain.

The ids (`cullet`, `sling`, `teeming`, `serac`, `elfshot`, `spate`) are what the code and the protocol use; the names
are only what players read.

## 4. How it's built

**The server decides every hit (AGENTS.md rule 5): what each shot reaches, whom an area's burst catches, and how hard.
Browsers only draw.** As for every blow, the hit player's browser applies their roll and guard to the damage it's sent.

| Piece | Where | What |
| --- | --- | --- |
| Rules | `packages/game-rules/src/enemy.ts` | `EnemyAttackDef.projectile` (`kind`, `speed`, `radius`, `count`, `spreadDeg`, `area.radius`). `shotKind()` (single, multi or area) and `guardKindOf()` (blow, shot, spell or area). `areaDamage()` and `AREA.edge`: the falloff. `EnemyBrain.tryLoose()` is true once a swing, as a thrown or cast attack's active window opens. |
| Attacks | `packages/game-rules/src/frontierEnemies.ts` | `RANGED_ATTACKS`: the six attacks, with their names and first numbers. |
| Guard | `packages/game-rules/src/combat.ts` | `GUARD_TAKEN`, and `IncomingHit.guard` and `.shield` used by the existing `PlayerCombat.receiveHit` (held, up, facing, stamina, the guard breaking). `SPELL.armour` and `incomingDamage()`: Strength against Vitality, then armour (half against a spell). |
| Shield | `packages/session/src/actions.ts` | `characterStats().shield` (`holdsShield`): an unbroken shield in the off-hand. |
| Flight | `packages/world/src/enemyShots.ts` | `EnemyShots` looses an attack's shots along the enemy's facing (fanned for a volley), aimed up or down at its target's chest (`EnemySim.target`, which now knows their height). Each shot ends at the first player crossed, a wall (`clearLine`), the ground or its range; a segment test keeps a fast shot from skipping through anyone between steps. `burstHits()`: an area's burst and its falloff, measured to the body (`bodyDistance`) and blocked by walls. `hitFrom()`: where a hit came from, for the guard. `predictEnd()`: where a shot will end, for the browser's circle. |
| Server | `apps/server/src/worldRoom.ts` | `resolveEnemyAttack` looses instead of testing an arc. `stepShots` flies the shots at 20 Hz among the living players of each shot's own place (the world, a Depths copy, a hidden way's copy). A single or multi hit, or each player of an area's burst, is sent as `playerHit`, the same as a blow, with the attack id, the damage (an area's after its falloff), and `from`. |
| Protocol | `packages/protocol/src/world.ts` | New `{ t: 'shots', list: EnemyShotInfo[] }`, sent to those who can see the enemy (those it's sent to), or to everyone in a copy. `playerHit` gains an optional `attack` and `from`. **No protocol bump:** browsers don't validate server messages, so an older one ignores the new fields and guards against the enemy's position, as before. |
| Browser | `apps/web/src/game/EnemyShotPlay.ts` | Offline, it looses its own enemies' shots with the same flight and decides what they hit, area bursts included. Online, it flies the server's shots for show: only the server's `playerHit` hurts. It draws an area's circle where it will burst, and the burst at its radius. |
| Looks | `apps/web/src/fx/enemyEffects.ts`, `Effects.ts`, `Enemy.ts` | The `cast` look, `enemyShotLook`, `enemyBurstFx` (the eruption to exactly the area's radius), wind-ups for spells, and the `lanes` telegraph. The six borrow animation clips (`animSets.ts`): the sling uses the chop; the bosses' fans use the sweep, the serac the slam and the spate the lunge. |
| Game.ts | a few lines | Creates `EnemyShotPlay`, looses offline shots in `resolveEnemyHits`, and flies them each frame. `hitLocalPlayer` applies the guard by kind, shield and the hit's direction. |

**What stays as it was:**
- As for every blow, the hit player's browser applies their roll and guard to the damage the server sends, and keeps
  their health. That's the existing split. Moving it to the server would be a change of its own.
- Shots don't hurt other enemies.

## 5. Tests

- **`packages/game-rules/test/ranged-enemies.test.ts`:**
  - the six have their attacks, named, flying, and reaching beyond their blows;
  - they're used at a distance, and the bosses can't be kited;
  - an attack looses once a swing;
  - the Glass Wisp keeps its distance, and flights keep their shape at every level;
  - **the kinds:** each of the six is single, multi or area;
  - **the area falloff:** full, 3/4 at half the radius, half at the rim, none beyond;
  - **the guard:** unguarded, with a weapon and with a shield, for each kind, and blows unchanged;
  - only while held, up and facing what hit;
  - each hit of a volley is guarded on its own and costs stamina, until the guard breaks;
  - a roll dodges a burst;
  - armour counts half against a spell.
- **`packages/world/test/enemy-shots.test.ts`:**
  - flight, range, the lane and stepping out of it, big steps, and the first player;
  - places, walls, aiming up and down, and a browser flying the server's shot;
  - **multi-hit counting:** one player where two lanes cross takes two hits; three in three lanes take one each;
  - **area:** full on the one it burst on, less with distance at 1.2 m and 2.2 m to the side, none at 4 m; where each
    hit came from;
  - a wall shields someone from the burst;
  - a burst on the ground;
  - predicting where a shot will end without moving it.
- **`packages/session/test/shield-guard.test.ts`:**
  - a shield counts only while worn and whole;
  - what gets through unguarded, guarded with a weapon and guarded with a shield, for each kind.
- **`apps/server/test/ranged-enemies.test.ts`:**
  - a Glass Wisp's bolt reaches a player only after its flight time;
  - someone who steps out of the lane isn't hit;
  - only those who see the enemy are told;
  - **area:** a Frost Colossus's Serac bursts on a player 12 m out. They take it full; two players 1.2 m and 2.2 m to
    the side take less, exactly the falloff from the burst; one 4 m to the side takes nothing;
  - **multi-hit:** a Magma Warden's volley hits three players in its three lanes once each, three hits in all.
- **`apps/web/test/combat-effects.test.ts`:**
  - every attack has a look, and spells gather as they wind up;
  - the lanes match their reach and width;
  - offline a bolt hits once, and online only the server says;
  - **an area's circle is drawn at the server's radius where it will burst, its eruption goes exactly to that radius,
    and the splash hurts by distance.**
- **`tests/e2e/slice.spec.ts`:** a Glass Wisp in the real game casts, its bolt flies, and the player's health drops.

## 6. Next

- **For Neal:**
  - say whether shields should also stop more of a blow;
  - review the server side (NEEDED).
- **For the creative director:**
  - the looks and colours;
  - models for the stone and the block of ice;
  - the casting and throwing moves, which borrow clips for now.
- **Later: player staffs and wands.** These pieces carry over:
  - the flight code, the kinds (single, multi, area) and the area falloff could carry player spells, which the server
    would fly instead of today's lock-on bolts;
  - a "ward" (resistance to spells) on armour could answer enemy spells;
  - the elements could become wand schools.
- **If the playtests want more:**
  - a caster enemy of its own for each path (new names, bodies and placements);
  - lobbed shots that land on a marked circle.
