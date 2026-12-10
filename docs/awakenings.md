# Awakenings

Abilities born of the forge (approved by Neal on 9 Dec 2026). This page covers part 2 of the plan in
[handoff/forge-hand-and-awakenings.md](handoff/forge-hand-and-awakenings.md): the engine, and the Hrofsele's pair. Parts
3 and 4 add the Moulin's and the Hornito's pairs, with the enemy conditions they need.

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

## Who decides

| What | Decided by |
|---|---|
| Whether a piece wakes | The authority's forge: the signs from its own slots, the evidence it replayed, and the request's quench. |
| Hildegicel | **The server**, as any hit: only with the awakened piece in hand, its cooldown, the melt from the enemy's own health, and the 12 s hilt, which it enforces. |
| Herenet | **The browser**, as armour, guard and dodge are today. It only changes what reaches the player. |
| Herenet readying Hildegicel | **The server** accepts the browser's `{t:'herenet'}` only for a signed-in character wearing both awakened pieces, within 1.5 s of a blow it sent them, and no more often than Herenet rests. Then it lets Hildegicel go at once, and that use leaves no hilt. |

Guests play offline by the same rules, in the browser.

## The chests

- **The pick:** `chestBlueprint` gives one of a way's named pieces, picked with a mixed hash. A way without named
  pieces yet (the Ashfall and Rimeglass ways, until parts 3 and 4) gives a secret blueprint, as before.
- **The hash fix:** `secretPiece` now stirs every bit of the seed's hash (`mixedHash`). The old one reached 9 of its 18
  pieces and gave a character the same kind from every chest. Now all 18 come out, each way's pick independent of the
  others. Contracts' secret blueprints use the same pick, so new contracts' pieces change; nothing already found does.
- **Opening again:** a chest has a version (`POCKET_VERSION`). The Hrofsele's is 2: a character who emptied it before can
  open it once more for a named piece. The save marks it `pocket_thornveil@2` in `explore.looted`, which the save's
  checks already allow (strings up to 48 characters, at most 64 of them).

## Where it lives

| Part | File | Tests |
|---|---|---|
| The registry, the signs, the forge's answer, the notes | `packages/item-gen/src/awakenings.ts` | `packages/item-gen/test/awakenings.test.ts` |
| Waking at generation (weapons and armour) | `awaken` in `packages/item-gen/src/generate.ts` | same |
| The hand, and the forge handing it over | `handSigns` in `packages/crafting/src/puzzle.ts`, `planForge` in `forge.ts` | `packages/crafting/test/awakenings.test.ts` |
| The named pieces and the chests' pick | `packages/frontier/src/named.ts`, `chestBlueprint` and `mixedHash` in `found.ts` | `packages/frontier/test/named.test.ts` |
| The chest's version | `packages/session/src/pockets.ts` | `packages/session/test/pockets.test.ts` |
| What the abilities do | `packages/game-rules/src/awakenings.ts`; the attack in `combat.ts`; the melt in `targetMultiplier` | `packages/game-rules/test/awakenings.test.ts` |
| The server | `hit`, `melted` and `herenet` in `apps/server/src/worldRoom.ts`; the `herenet` message in `packages/protocol/src/world.ts` | `apps/server/test/awakenings.test.ts` |
| The browser | `landHit`, `hitLocalPlayer`, `melted`, `herenetTurned` in `Game.ts`; the G slot and worn line in `Hud.ts`; the notes and the answer in `ForgePanel.ts`; item details | (the unit tests above; browser tests to come) |

`item-gen` can't import `game-rules`, so the plan's single registry is in two halves: what wakes an ability (item-gen)
and what it does in a fight (game-rules).

## The names (for Neal to choose)

Both are proposals, from the way's own language, Old English. Each is used in one place in the code
(`AWAKENINGS` in `packages/item-gen/src/awakenings.ts`), so changing one is a one-line change.

- **Hildegicel**: "battle-icicle". It's found only once, in *Beowulf* line 1606, where the giants' sword wastes away
  after the fight in the hall. Source: [CLASP, Oxford](https://clasp.ell.ox.ac.uk/db-latest/word/hildegicelum).
- **Herenet**: "war-net", Beowulf's mail shirt. It's found only once, at line 1553; in the same fight it turned the
  hag's blade and saved his life. Source: [CLASP, Oxford](https://clasp.ell.ox.ac.uk/db-latest/word/herenet).

The pieces' own names stay plain: Hrofsele Greatsword, Hrofsele Mail.

## Not done yet

- **The creative director's part** (NEEDED, their item 27): the notes' words, the two pieces' looks and models (the
  mail borrows the lamellar chest for now), and the abilities' final looks. Today Hildegicel borrows the leaping
  overhead's animation, its melt is an icy burst, and Herenet is a white flash with "TURNED ASIDE".
- **Others see less than you do:** the avatar's `aw` field from the plan (worn abilities, for other players' effects)
  is left for part 3, where the enemy conditions need the same channel.
- **The blade isn't hidden** during the bare hilt; the HUD says so instead.
- **Browser tests** for the notes and an awakened piece.
- Parts 3 and 4: enemy conditions (chill, scorch, shatter) and the Moulin's and Hornito's pairs, with their chests.
