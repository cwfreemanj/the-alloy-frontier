# The first hour, and where the ore is

Written 2026-12-06, after Neal's walk through Glasswake Caves. Stage 1 of the world plan:
1. **The first hour and ore** (this doc).
2. Better trees.
3. A mine everyone shares.
4. Rivers.

## 1. What was wrong

- **Top-tier ore at the start.**
  - Rarity rose with depth along each path. The depth-2 zones already rolled epic and legendary ore, and the depth-3
    zones mythic.
  - Each path's deepest ledge held a mythic seam, and the elites dropped epic hides and legendary ores.
  - The whole starter world is a few minutes across, so a new character could walk to a mythic node about 100 m from
    the village in their first session.
- **Ore thrown about.**
  - Veins were dropped at random wherever there was room, the middle of a zone included.
  - Every node had a coloured ring on the ground, and epic and better a 7 m light beam.
  - With 216 nodes and 48 beams, a zone read as a field of circles.

## 2. The rule now: the surface tops out at rare

**The surface** is the village, the first area and the three paths. On it, nothing comes above rare: ore, herbs,
enemy drops, found blueprints and the Bench Marks patterns. **Epic, legendary and mythic come from deeper in the
mine**, Wheal Orla's 30-, 60- and 100-fathom levels ([mine.md](mine.md)). **The hidden ways** are another
source: each chest holds an epic blueprint (the Deepwood's, behind its secret boss, a legendary) and what it takes to make
it, once for each character who earns a way, and that boss drops the deep grove's rare to legendary materials
([pockets.md](pockets.md)). They're under the world, not on the surface.

**The contract board's weekly contracts** are the third source (quest tiers, 9 Dec 2026; D49 in
[GDD v0.7](GDD-v0.7.md)). A contract pays by its tier ([contracts.md](contracts.md)), which follows the effort it asks:
- **The week's boss contract** pays an epic blueprint and 2 epic materials. Its quarry is a path's elite (the Magma
  Warden, the Frost Colossus or the Grove Matriarch), so this one is earned on the surface.
- **The week's legendary and mythic contracts** pay a blueprint and materials of their tier every week. To finish them
  takes the mine or a hidden way: the Knocker, the Merewife, the mine's deep ore, or a legendary or mythic piece forged
  to order.
- **The daily contracts** pay rare at most.

Both directors agreed to this on 9 Dec. The creative director asked that each reward match the effort its contract
takes. Everything else on the surface (ore, herbs, drops, chests, found blueprints) still tops out at rare, and the
test in `packages/frontier/test/frontier.test.ts` checks those; it doesn't cover contract rewards.

| Where | Common | Uncommon | Rare |
|---|---|---|---|
| The gates (depth 0) | 95% | 5% | |
| Zone 1 (Cinder Steps, Frostbit Pass, Briar Gate) | 80% | 20% | |
| Zone 2 (Slagfall Gorge, Glasswake Caves, Thornveil Deep) | 50% | 42% | 8% |
| Zone 3 (Ember Caldera, Glacier Heart, Sunken Grove) | 25% | 50% | 25% |

- **A seam is never rarer than where it is.** Its related ores are at its own rarity or one below.
- **Each path's deepest ledge holds a rare seam**, the best ore on the surface, still guarded by the path's elite.
- **The elites drop rare materials.**
  - The Magma Warden: ember opal and sunstone.
  - The Frost Colossus: stalker pelt and glacial heart.
  - The Grove Matriarch: jade seed and starsteel.
  - Their old epic hides (magma scale, colossus hide, heartbark) and the legendary ores come back as the mine's deep
    drops ([mine.md](mine.md)).
- **The "every material can be found" table** (`ADDED_MATERIALS`, [forge-ingredients.md](forge-ingredients.md))
  now covers everything up to rare.
  - Its five epic and legendary rows are gone, and its rare rows sit in each path's last zone.
  - Six materials the new layout no longer happened to place were added.
- **Found blueprints on the surface are rare at most,** and so are the materials they ask for. The cap is
  `SURFACE_MAX_RARITY` in `packages/frontier/src/layout.ts`. `foundBlueprint(seed, ctx, { max })` lifts it, for the
  mine.
- **Players who already hold epic and better keep it.** Only what the world gives has changed.

## 3. Where things are: ore sites

- **Every zone has ore sites:** two in zone 1, three in zones 2 and 3.
  - A site is a seam of three to five nodes laid along the zone's rim, where the ground starts to rise. The nodes are
    3 m apart and graded along the seam.
  - Sites are spread round the rim and kept off the path and the trail mouths.
- **The middle of a zone stays open** for fighting. Herb patches grow in its outer part, apart from the ore.
- **Each side trail ends in a seam** along the back wall of its ledge or hollow.
- **Along the path between zones** there's now and then a single common outcrop on the outside of a bend, instead of
  random veins.
- **Fewer decoration crystals:** the ice spires and slag vents on the zone walls are fewer, and none stand within 6 m of
  ore, so the crystals that catch the eye are the ore.
- **The rarity ring shows only under the node you're aiming at** (the one the E prompt names). There are no beams. The
  node's look, its prompt and the minimap still show how rare it is.

The plan is in `planFrontier`, `packages/frontier/src/layout.ts`. It's deterministic, so the server and every browser
agree. Re-planning moved and renumbered the frontier's nodes, trees and spawns. A save's state for an id that's gone is
dropped on load, so at most a regrow timer resets.

## 4. The first hour

What a new character does, using what's in the game now. The numbers are checked by
`packages/session/test/first-hour.test.ts` against the game's own XP rules, at the paces given here.

| Minutes | What | Where |
|---|---|---|
| 0–5 | Talk to Master Smith Orla: "The Edge You Make" begins, and she gives the makings of one weapon. Forge it at the anvil, any kind: it goes into the hand and teaches its first skill. Starter pickaxe, hatchet and sickle (tier 1). | The forge, Emberhold |
| 5–20 | Kill a scavenger with it. Gather the commons: iron ore and ironglass seams, ironwood. | The Ironwood Trail and the quarry (48 nodes, 40–90 m out), or the adit of Wheal Orla, the mine in the quarry's west cliff (20 seams of common ore; [mine.md](mine.md)) |
| 20–35 | See what Bram sells, then masterwork a better weapon and equip it. Quick-forge spares and sell them to Bram. | The anvil, Bram's stall |
| 35–55 | Fight zone-1 enemies (level 3–8) and work zone 1's common and uncommon sites. Read Bench Marks' near stones. Kill the Foundry Warden (level 4). | Cinder Steps, Frostbit Pass, Briar Gate; the Dormant Foundry |
| 55–60 | Report to Orla. Forge an iron piece or two of armour for the next zones. | The forge |

**The first weapon comes first since 30 Dec 2026.** Until then it was the sixth of the quest's ten steps, after the gathering
and the visit to Bram, at 20 to 35 minutes here and at 6:11 for the scripted players of 11 Dec. A player of the contest's
version who had come for the forging stopped before they reached it. Two scripted players who stop to read everything now
have a weapon of their own in hand 55 seconds after they first stand in the village.
- **The makings** (`FIRST_MAKINGS` in `packages/session/src/session.ts`): 6 iron ore, 4 ironwood and an ironglass shard, enough
  for any one plain weapon. What's left over counts for the gathering, and can't finish it.
- **Spent on something else:** with no weapon and nothing to make one of, Orla lends the old training sword, once.
- **The anvil** shows only weapons until the first is made, and the Masterwork stays shut until Orla teaches it, as before.
- **Characters from before** keep their place: a save says which order its step is counted in (`QuestDef.order` in
  `packages/game-rules/src/quest.ts`), and none is sent back to a step already done.

**Across the hour, roughly:**
- 120 strokes at ore and 40 at timber (about 20 minutes with the walking);
- 300 landed hits for about 60 kills (about 20 minutes);
- 12 quick and 4 masterwork forges (about 15 minutes);
- the first quest's ten steps.

**Where that lands (the test's targets):**

| | After an hour | Target |
|---|---|---|
| Blacksmithing | 18 | about 15–20 |
| Long sword branch | 8 (rare long sword designs open) | 8 or more |
| Longsword mastery | 6 (its first skill comes at 3) | 4–7 |
| Mining | 11 | about 8–12 |
| Adventurer rank | 7 | about 5–8 |
| Rarest thing within reach | uncommon in zone 1, rare further out | nothing above rare |

**What's next for the player:**
- zone 2 and the shorter side trails (uncommon, some rare);
- then zone 3, the far ledges and the elites;
- then the mine's deeper levels.

No XP rule needed changing for this: the hour already lands on its targets.

## 5. Code and tests

- **Rarity, sites and the plan:** `packages/frontier/src/layout.ts` (`SURFACE_MAX_RARITY`, `DEPTH_RARITY`, `planFrontier`'s
  `addSeam` and `rimArc`).
- **The table that places every material:** `packages/frontier/src/added.ts`.
- **Found blueprints:** `packages/frontier/src/blueprints.ts` (the cap) and `found.ts` (`foundBlueprint`'s `max`).
- **Drops:** `ENEMIES` in `layout.ts` and `packages/game-rules/src/frontierEnemies.ts`.
- **The ring:** `rarityMark` in `apps/web/src/world/FrontierLooks.ts`, `ResourceNode.showMark` in
  `apps/web/src/entities/WorldObjects.ts`, and the aimed node in `Game.ts`.
- **Zone descriptions:** `packages/world/src/frontierGeometry.ts`. The four that named epic or legendary materials now
  name what's there.
- **Tests:**
  - `packages/frontier/test/frontier.test.ts`: the sites, and nothing above rare;
  - `packages/session/test/findable.test.ts`: everything up to rare can be found, nothing rarer on the surface;
  - `packages/session/test/first-hour.test.ts`;
  - `packages/session/test/first-weapon.test.ts`: the makings, the anvil, and the makings spent.
- **The Model Workshop's `frontier.js` (the creative director's) still places the old layout.**
  - `frontier.test.ts` no longer compares the plan with its golden file.
  - Found blueprints still match it wherever the cap leaves them alone.
