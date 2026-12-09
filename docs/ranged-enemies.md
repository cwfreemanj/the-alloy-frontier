# Thrown and cast attacks: enemies that fight from a distance

**Status:** built 8 Dec 2026, waiting for review. **The six attack names are proposals:** Neal hasn't approved them
yet. They're all in one place (`RANGED_ATTACKS` in `packages/game-rules/src/frontierEnemies.ts`), so they're easy to
change.

## 1. Why

Neal, 8 Dec 2026: "Do we have any distance enemies? And we need to look at adding magic staffs and wands. That would be
the main way for players to access magic spells, but that part can come later. I would rather the enemies have distance
and magic attacks for now."

**What there was before this:**
- **The Tuyère** was the only enemy that attacked from a distance. Its Bellows Blast covers a narrow lane 3 to 9.5 m
  long, but the whole lane is hit at the instant it goes off.
- **The Sow** pours iron on a circle 9 m in front of it.
- **Charges** (Rail Lunge, Charge, Rush, Pounce) cover ground, but they are melee.
- **Nothing flew.** Every enemy attack was a cone or a circle checked at the moment it became active.
- **No enemy used magic.** The elements of part 3 of the combat effects are looks only.

## 2. What players meet

Six existing enemies have a new attack that they use only at a distance. Their own blows still answer anyone who
closes in. There are no new bodies, placements or enemy names.

| Where | Enemy | Attack | What flies | Kind | Reach |
| --- | --- | --- | --- | --- | --- |
| Rimeglass Hollow | Glass Wisp | Cullet | a bolt of broken glass | spell | 4 to 16 m |
| Thornveil Deepwood | Thorn Scavenger | Slingstone | a stone from a sling | thrown | 5 to 14 m |
| Ashfall Rift (boss) | Magma Warden | Teeming | a fan of 3 molten gobs | spell | 6 to 18 m |
| Rimeglass Hollow (boss) | Frost Colossus | Serac | a slow, heavy block of ice | thrown | 6 to 18 m |
| Thornveil Deepwood (boss) | Grove Matriarch | Elf-shot | a fan of 5 glowing seeds | spell | 6 to 16 m |
| The Deepwood's hidden way | The Merewife | Spate | a burst of mere-water | spell | 6 to 16 m |

**How each one plays:**
- **The Glass Wisp keeps its distance**, as the Tuyère does: closer than 6 m it backs away, and it holds 7.5 m out.
- **The Thorn Scavenger slings at anyone who holds off**, and chops up close.
- **The bosses can't be kited anymore:** beyond their Charge they cast or throw.

**Left alone on purpose:**
- the first areas (the trail, the quarry, the Foundry, the Warden and the raids), which are tuned for the M4
  playthroughs;
- the Knocker;
- the hounds and the Frazil swarm, which are about speed.

### Seeing it coming, and getting out of the way

- **The warning is a lane on the ground for each shot,** as wide as what flies and as long as it goes. A volley shows
  its fan. Light attacks have amber lanes and heavy ones red.
- **The lane is where the shot goes.** Every enemy stops turning 70% of the way through a windup, so it commits to its
  line.
- **A shot flies straight and doesn't follow you.** Step out of its lane, even while it's flying, or roll through it:
  the roll's moment of grace dodges a shot as it dodges any blow.
- **It stops at the first player it reaches,** or at a wall, a rock or a big trunk, or at the ground. A post too slim
  to hide behind doesn't stop it.
- **A volley hits any one player once,** however many of its shots cross them.

### A spell finds the gaps

- **A thrown thing** (a stone, a block of ice) is stopped by a raised guard as any blow is: the guard stops 80%.
- **A spell** gets through a guard:
  - a raised guard stops only half of it;
  - armour counts half against it.

So spells are dodged rather than blocked. The two numbers are in `SPELL` in `packages/game-rules/src/combat.ts`.

### What it looks like

Everything is drawn in the enemy's element (`PALETTES` in `apps/web/src/fx/enemyEffects.ts`).

- **The windup:** a spell gathers motes of its element even when it's light, and heavy ones smoulder as before.
- **The release:** a spell flares at the enemy's hand, and a thrown thing leaves a few streaks.
- **In flight:**
  - a spell is a bolt of light trailing sparkles; the Magma Warden's gobs trail flame and smoke;
  - a thrown thing is a tumbling stone or block of ice with a faint streak.
- **Where it lands:** a burst for a spell, a small blast of fire for the Magma Warden's, and a thump of dust for a
  thrown thing.
- **On the player:** the existing touch of its element.

### The Codex

Each attack's line now says what it is and how far it reaches. For example: "A spell, from 4 to 16 m, half stopped by
a guard".

## 3. Their names (proposed, waiting for Neal's word)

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

The ids (`cullet`, `sling`, `teeming`, `serac`, `elfshot`, `spate`) can stay whatever the names become.

## 4. How it's built

**The server decides every hit (AGENTS.md rule 5). Browsers only draw.**

| Piece | Where | What |
| --- | --- | --- |
| Rules | `packages/game-rules/src/enemy.ts` | `EnemyAttackDef.projectile` (`kind`, `speed`, `radius`, `count`, `spreadDeg`). `EnemyBrain.tryLoose()` is true once a swing, as a thrown or cast attack's active window opens. |
| Attacks | `packages/game-rules/src/frontierEnemies.ts` | `RANGED_ATTACKS`: the six attacks, with their names and first numbers. |
| Spell rule | `packages/game-rules/src/combat.ts` | `SPELL`, `IncomingHit.spell`, and `incomingDamage()`: Strength against Vitality, then armour (half against a spell). |
| Flight | `packages/world/src/enemyShots.ts` | `EnemyShots` looses an attack's shots along the enemy's facing (fanned for a volley), aimed up or down at the chest of the enemy's target (`EnemySim.target`, which now knows their height). It flies them and ends each at the first player crossed, a wall (`clearLine`), the ground or its range. A segment test keeps a fast shot from skipping through anyone between steps. |
| Server | `apps/server/src/worldRoom.ts` | `resolveEnemyAttack` looses instead of testing an arc. `stepShots` flies them at 20 Hz among the living players of each shot's own place (the world, a Depths copy, a hidden way's copy). A hit is sent as `playerHit`, the same as a blow, with the attack id. |
| Protocol | `packages/protocol/src/world.ts` | New `{ t: 'shots', list: EnemyShotInfo[] }`, sent to those who can see the enemy (those it's sent to), or to everyone in a copy. `playerHit` gains an optional `attack`. **No protocol bump:** browsers don't validate server messages, so an older one ignores `shots` and takes the hit unseen. |
| Browser | `apps/web/src/game/EnemyShotPlay.ts` | Offline, it looses its own enemies' shots with the same flight and decides what they hit. Online, it flies the server's shots for show: they stop at whoever they reach, but only the server's `playerHit` hurts. |
| Looks | `apps/web/src/fx/enemyEffects.ts`, `Effects.ts`, `Enemy.ts` | The `cast` look, `enemyShotLook`, wind-ups for spells, and the `lanes` telegraph. The six borrow animation clips (`animSets.ts`): the sling uses the chop; the bosses' fans use the sweep, the serac the slam and the spate the lunge. |
| Game.ts | a few lines | Creates `EnemyShotPlay`, looses offline shots in `resolveEnemyHits`, flies them each frame, and applies the spell rule in `hitLocalPlayer`. |

**What stays as it was:**
- As for every blow, the victim's browser applies their roll and guard to a hit the server sends. That's the existing
  split. Moving it to the server would be a change of its own.
- Shots don't hurt other enemies.

## 5. Tests

- **`packages/game-rules/test/ranged-enemies.test.ts`:**
  - the six have their attacks, named, flying, and reaching beyond their blows, and nobody else has one;
  - they're used at a distance, and the blows up close;
  - the bosses can't be kited;
  - an attack looses once a swing;
  - the Glass Wisp keeps its distance;
  - flights keep their shape at every level;
  - the spell rule (guard and armour).
- **`packages/world/test/enemy-shots.test.ts`:**
  - shots fly straight at their speed and end at their range;
  - they hit someone in the lane only once they get there;
  - they miss someone beside the lane, and someone who steps out while they fly;
  - they don't skip through anyone in big steps;
  - they stop at the first player;
  - they hit only players in their own place;
  - a volley fans out and hits anyone once;
  - a wall stops them and a slim post doesn't;
  - they aim up at a deck and land in the ground when aimed down;
  - a browser flying the server's shot gets the same result.
- **`apps/server/test/ranged-enemies.test.ts`:**
  - a Glass Wisp casts at someone 9 m off, and the server's bolt reaches them after its flight time, with the
    attack named;
  - someone who steps out of the lane isn't hit;
  - only those who can see the enemy are told.
- **`apps/web/test/combat-effects.test.ts`:**
  - every thrown or cast attack has a look;
  - spells gather as they wind up;
  - the lanes are as long as the reach and as wide as what flies;
  - offline a bolt hits the player once and goes off, and online it never hurts without the server.
- **`tests/e2e/slice.spec.ts`:** a Glass Wisp in the real game casts, its bolt flies, and the player's health drops.

## 6. Next

- **For Neal:** approve or change the six names; then review the server side (NEEDED).
- **For the creative director:**
  - the looks and colours;
  - models for the stone and the block of ice;
  - the casting and throwing moves, which borrow clips for now.
- **Later: player staffs and wands.** These pieces carry over:
  - the flight code and the `spell` kind could carry player spells, which the server would fly instead of today's
    lock-on bolts;
  - a "ward" (resistance to spells) on armour could answer enemy spells;
  - the elements could become wand schools.
- **If the playtests want more:**
  - a caster enemy of its own for each path (new names, bodies and placements);
  - lobbed shots that land on a marked circle.
