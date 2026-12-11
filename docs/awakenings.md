# Awakenings

Abilities born of the forge (approved by Neal on 9 Dec 2026). This page covers parts 2 and 3 of the plan in
[handoff/forge-hand-and-awakenings.md](handoff/forge-hand-and-awakenings.md): the engine, the Hrofsele's pair, and the
Moulin's pair with the chill it needs. Part 4 adds the Hornito's pair and scorch.

## What a player sees

- **The hidden ways' chests hold named pieces.** Each way has two: a weapon and a piece of armour. A character's chest
  gives one of them, half the time each. The other comes by trade, since patterns can be given and sold as scrolls.
- **A named piece can wake an ability of its own,** but only in a Masterwork forged as its pattern's notes tell.
- **The notes** are on the Masterwork's first screen, under the materials: one for each sign the ability asks.
  - The first can be read at the piece's own Smithing level.
  - The second needs 5 more, the third 10 more.
  - Until then a note reads "A hand too old to read: Smithing 30".
- **The forge answers after every Masterwork,** on the result card, naming which signs answered and which didn't, never
  what they should have been: "Herenet stayed dormant. The shard and the quench answered; the hand did not (resonance
  86%, needs 75%)."
- **An awakened ability** shows in the piece's details with its own icon. One pressed with G shows on the G slot by
  name; a worn one shows on the line under the weapon, with its rest.

## How a piece wakes

Three signs, all answered, and a resonance bar.

| Sign | What it reads | Where the server gets it |
|---|---|---|
| **Shard** | The leading trait of the material in the shards slot | The slots it filled itself (`fillSlots`) |
| **Heat** | Dull, cherry or bright | The forge's evidence, checked against `HEAT_LEVELS` |
| **Quench** | Oil, water or air | The request's temper, checked against `TEMPERS` |
| **Hand** | How it was struck (below) | Its own replay of the strike list |

**The hand** (`handSigns` in `packages/crafting/src/puzzle.ts`):
- stop short: a strike left over;
- every strike used;
- a final sledge blow;
- clean: not one blow on eased metal (no overwork);
- spread only;
- heart first: the first blow on the centre of the billet (the middle square, or one of the middle four).

**Resonance** is the Storm Arc's measure: structure (the hammering's score) × 0.7 + the catalysts' quality × 0.3. A named
piece needs 65% if it's epic and 75% if it's legendary.

**The chest's own shard never answers the shard sign,** so the right one has to be gathered elsewhere.

**The Storm Arc is unchanged:** any strong ironglass Masterwork of its four weapons, at 60% resonance, nothing else asked.
Its words on the result card are the same too.

## The Hrofsele's pair

The Hrofsele (Old English "roofed hall") is the Merewife's hall under the Deepwood, the Thornveil's hidden way. Both
abilities come from *Beowulf*'s fight in Grendel's mother's hall.

| Piece | Ability | What it does | Signs | Notes (placeholders) |
|---|---|---|---|---|
| Hrofsele Greatsword | **Hildegicel** (G) | An overhead blow. Against an enemy below 30% health the blade melts into it: 4 times the weapon's damage, through all its armour. Then it's a bare hilt for 12 s, and your other blows deal half. Against a healthier enemy, a heavy blow (×1.4). Waits 40 s, costs 6 stamina. | cold-led shard, oil quench, clean hand | "Ice in the edge." "Quench it in what runs thick." "Giants' work: not one blow on eased iron." |
| Hrofsele Mail | **Herenet** (worn) | The first blow that would leave you under a quarter of your health is turned aside: you take none of it, and aren't staggered. Rests 90 s. | organic-led shard, oil quench, heart first | "Woven, as living things grow." "Kept in oil, as old mail is." "Begin at the heart." |

**Together:** when Herenet turns a blow aside, Hildegicel is ready at once, and that swing doesn't melt the blade. The
mail saved Beowulf; then he found the giants' sword.

**What the chest gives:**
- The pattern is legendary, level 20 to make, built on the game's greatsword or chest plate and made stronger by its
  rarity as any found pattern is.
- The materials for one making. The greatsword's shards are sunburst shards (celestial); the mail's are purple
  shimmering shards (growth).
- Frostglass splinters (cold) come from the Rimeglass path. Amber thorns, thorn-prism fibres and jadeite blades
  (organic) come from the Deepwood's own enemies and nodes.

**Balance, measured** (the Hrofsele Greatsword's 7×7 board, 60 boards a row, catalysts at 0.8): a smith who strikes
only where the metal still holds stress woke Hildegicel on 60 of 60 boards at bright heat from Smithing 20, on 28 of
60 at cherry, and on none at dull. The Hint button doesn't strike clean, so the hand is the player's to learn.

## The Moulin's pair

The Moulin is the shaft meltwater bores down through a glacier: the Rimeglass path's hidden way, under the Icefall Shelf.
Both abilities are river ice: a jam, then the break-up.

| Piece | Ability | What it does | Signs | Notes (placeholders) |
|---|---|---|---|---|
| Moulin Staff | **Débâcle** (G) | A lane of breaking ice 9 m ahead, at 1.3 times the weapon's damage. A chilled enemy in it **shatters**: 2.5 times the weapon's damage, staggered, and the chill spent. Waits 12 s, costs 5 stamina. | grain-led shard, water quench, spread only | "Slabs, not needles." "Back to the water it came from." "Never the hammer's point." |
| Moulin Sabatons | **Embâcle** (worn) | When your dodge carries you through an enemy's blow, that enemy is **chilled** for 5 s. Rests 8 s. | dull heat, cold-led shard, stop short | "Stay away from the heat." "Cold in the shard." "Stop before the iron asks you to." |

**Together:** Débâcle also chills what it doesn't shatter, so the next one shatters it. Jam, then break.

**The chill** (`CHILL` in `packages/game-rules/src/enemy.ts`): a chilled enemy winds up, strikes and recovers 40% slower,
and moves 30% slower. A new chill refreshes the old one rather than adding to it, and elites and bosses shake it off in
half the time. It shows as rime on the enemy, pale blue under the wind-up's red, so the tell still reads first.

**What the chest gives:**
- The pattern is epic, level 22, built on the game's conduit staff or crystal-heel boots, made stronger by its rarity.
- The materials for one making. Each chest's shards are the ones the *other* piece asks for: frostglass splinters (cold)
  with the staff, rime flint (grain) with the sabatons. So neither answers its own sign, and the pair is worth trading.

**Balance, measured** (the Moulin's 7×7 board, 60 boards a row, catalysts at 0.8, bar 65%):
- **Embâcle**, with the Hint button as the smith, stopping a strike short at dull heat: woke on 33 of 60 boards at
  Smithing 16 (the least that can make the sabatons), 52 at 25 and 30, and all 60 from 40.
- **Débâcle**, struck only with spreads (a greedy smith): 48 of 60 at dull heat from Smithing 16, 57 at 30, all 60 at
  50; about 12 at cherry, and none at bright. Spreads overwork eased squares, and only dull heat forgives that, so the
  hand's own note points the smith to the cold forge. Both of the Moulin's pieces want it.

**Notes on the build:**
- **The lane is a narrow arc** (24° over 9 m). Near the caster the target's own body widens it, so it's a lane close in
  too, and neither the browser's hit code nor the server's reach check needed anything new.
- **The heat comes first** in Embâcle's notes, so the note any smith can read is "Stay away from the heat."

## Who decides

| What | Decided by |
|---|---|
| Whether a piece wakes | The authority's forge: the signs from its own slots, the evidence it replayed, and the request's quench. |
| Hildegicel | **The server**, as any hit: only with the awakened piece in hand, its cooldown, the melt from the enemy's own health, and the 12 s hilt, which it enforces. |
| Herenet | **The browser**, as armour, guard and dodge are today. It only changes what reaches the player. |
| Herenet readying Hildegicel | **The server** accepts the browser's `{t:'herenet'}` only for a signed-in character wearing both awakened pieces, within 1.5 s of a blow it sent them, and no more often than Herenet rests. Then it lets Hildegicel go at once, and that use leaves no hilt. |
| Débâcle and its shatter | **The server**, as any hit: only with the awakened staff in hand, its cooldown, and the shatter from its own copy of the enemy's chill. With the pair awake it chills what it didn't shatter. |
| Embâcle | **The browser** decides the dodge, as it does the guard. **The server** chills the enemy on the browser's `{t:'embacle', enemyId}` only for a signed-in character wearing the awakened sabatons, within 1.5 s of a blow it sent them from that very enemy, within 8 m of it, and no more often than Embâcle rests. |
| The chill | **The server's** enemy brain. It sends the seconds left with the enemy's state (`cd.ch`, in half-second steps), and the browser runs the same slower clock while it lasts. |
| What others see | The avatar's `aw`: the awakened abilities on what a player has on. The server sets it for a signed-in player from its own copy; a guest's browser sends its own. |

Guests play offline by the same rules, in the browser.

## The chests

- **The pick:** `chestBlueprint` gives one of a way's named pieces, picked with a mixed hash. A way without named
  pieces yet (the Ashfall way, until part 4) gives a secret blueprint, as before.
- **The hash fix:** `secretPiece` now stirs every bit of the seed's hash (`mixedHash`). The old one reached 9 of its 18
  pieces and gave a character the same kind from every chest. Now all 18 come out, each way's pick independent of the
  others. Contracts' secret blueprints use the same pick, so new contracts' pieces change; nothing already found does.
- **Opening again:** a chest has a version (`POCKET_VERSION`). The Hrofsele's and the Moulin's are 2: a character who
  emptied one before can open it once more for a named piece. The save marks it `pocket_thornveil@2` or
  `pocket_rimeglass@2` in `explore.looted`, which the save's checks already allow (strings up to 48 characters, at most
  64 of them).

## Where it lives

| Part | File | Tests |
|---|---|---|
| The registry, the signs, the forge's answer, the notes | `packages/item-gen/src/awakenings.ts` | `packages/item-gen/test/awakenings.test.ts` |
| Waking at generation (weapons and armour) | `awaken` in `packages/item-gen/src/generate.ts` | same |
| The hand, and the forge handing it over | `handSigns` in `packages/crafting/src/puzzle.ts`, `planForge` in `forge.ts` | `packages/crafting/test/awakenings.test.ts` |
| The named pieces and the chests' pick | `packages/frontier/src/named.ts`, `chestBlueprint` and `mixedHash` in `found.ts` | `packages/frontier/test/named.test.ts` |
| The chest's version | `packages/session/src/pockets.ts` | `packages/session/test/pockets.test.ts` |
| What the abilities do | `packages/game-rules/src/awakenings.ts`; the attacks in `combat.ts`; the melt and the shatter in `targetMultiplier` | `packages/game-rules/test/awakenings.test.ts` |
| The chill | `CHILL`, `chill`, `clockStep` and `receiveHit`'s `shatter` in `packages/game-rules/src/enemy.ts` | same |
| The server | `hit`, `melted`, `herenet`, `embacle` and `netState`'s `cd` in `apps/server/src/worldRoom.ts`; the `herenet` and `embacle` messages, `cd` and `aw` in `packages/protocol/src/world.ts` | `apps/server/test/awakenings.test.ts`, `moulin.test.ts` |
| The browser | `landHit`, `hitLocalPlayer`, `melted`, `herenetTurned`, `shattered`, `embacle` in `Game.ts`; the mirror's chill in `Enemy.ts`; the looks in `fx/moulin.ts`; the G slot and worn line in `Hud.ts`; the notes and the answer in `ForgePanel.ts`; item details | (the unit tests above; browser tests to come) |

`item-gen` can't import `game-rules`, so the plan's single registry is in two halves: what wakes an ability (item-gen)
and what it does in a fight (game-rules).

## The names (for Neal to choose)

Both are proposals, from the way's own language, Old English. Each is used in one place in the code
(`AWAKENINGS` in `packages/item-gen/src/awakenings.ts`), so changing one is a one-line change.

- **Hildegicel**: "battle-icicle". It's found only once, in *Beowulf* line 1606, where the giants' sword wastes away
  after the fight in the hall. Source: [CLASP, Oxford](https://clasp.ell.ox.ac.uk/db-latest/word/hildegicelum).
- **Herenet**: "war-net", Beowulf's mail shirt. It's found only once, at line 1553; in the same fight it turned the
  hag's blade and saved his life. Source: [CLASP, Oxford](https://clasp.ell.ox.ac.uk/db-latest/word/herenet).

The Moulin's are French river words, as Quebec's rivers use them:
- **Débâcle**: a river's ice breaking up in the thaw, from *débâcler*, "to unbar". It's English "debacle"'s first
  sense (1802); "rout" came later, and fits too. Sources:
  [Merriam-Webster](https://www.merriam-webster.com/dictionary/debacle),
  [OQLF](https://vitrinelinguistique.oqlf.gouv.qc.ca/fiche-gdt/fiche/26522622/debacle).
- **Embâcle**: an ice jam, broken ice piling up until it blocks a river. Source:
  [OQLF](https://vitrinelinguistique.oqlf.gouv.qc.ca/fiche-gdt/fiche/26522620/embacle).

The pieces' own names stay plain: Hrofsele Greatsword, Hrofsele Mail, Moulin Staff, Moulin Sabatons.

## Not done yet

- **The creative director's part** (NEEDED, their item 27): the notes' words, the two pieces' looks and models (the
  mail borrows the lamellar chest for now), and the abilities' final looks. Today Hildegicel borrows the leaping
  overhead's animation, its melt is an icy burst, and Herenet is a white flash with "TURNED ASIDE".
- **The Moulin's looks** (the creative director's, NEEDED): the two pieces borrow the conduit staff and the
  sabatons in the frostglass colours; Débâcle borrows the blast's swing, with slabs heaving up along the lane; the chill
  is a pale-blue rime with drifting motes; a shatter is a burst of shards with a ring.
- **Others see what's awake on a player** through `aw`, but nothing draws it yet beyond the abilities' own effects (a
  frost glint on worn sabatons, say): the channel is there for the looks.
- **The blade isn't hidden** during the bare hilt; the HUD says so instead.
- **A browser test** for Débâcle and Embâcle.
- Part 4: the Hornito's pair and scorch, with its chest.
