# The hidden ways

Built 7 Dec 2026 (parts 1 and 2), from Neal's idea: reward players who explore. On each of the three paths there is a
portal that only shows to a character who has earned it. It leads to a small cave of its own with a chest; the
Deepwood's is kept by a secret boss. Nothing announces them.

## 1. The three ways

| Path | The portal | It shows once you have | Inside |
|---|---|---|---|
| Ashfall Rift | At the back of the Vent Ridge ledge, off the Slagfall Gorge | defeated 25 of the Rift's enemies in its deeper zones (the Slagfall Gorge, the Ember Caldera and their ledges) | **The Hornito.** A chest: an epic blueprint and what it takes to make it |
| Rimeglass Hollow | At the back of the Icefall Shelf | defeated the Icefall Shelf's guard (the path's middle ledge) | **The Moulin.** A chest: an epic blueprint and what it takes to make it |
| Thornveil Deepwood | On the river's bank by the mere, west of the Sunken Grove | defeated the Grove Matriarch (the path's elite) | **The Hrofsele.** A secret boss, the Merewife (level 30, for a party or a strong player), and a chest behind it: a legendary blueprint and what it takes to make it. The chest won't open while the keeper stands |

**The chest** holds a blueprint for one piece, picked for each character:
- the kind first, evenly: a weapon, a piece of armour, leg pieces, or an accessory;
- then one of that kind's pieces (`SECRET_PIECES` in `packages/frontier/src/found.ts`).

It is made at the way's rarity (epic; legendary for the boss's) from what that path holds. The chest also holds **the
materials to make one of it**, so whatever piece a player gets, they can make it once (they still need the skill
its rarity asks for). Each character opens each chest once.

**Names** (Neal, 8 Dec 2026). Each is a real word for the thing it names:
- **The Hornito** (Ashfall): Spanish, "little oven" (from *horno*, oven). Volcanologists use it for a small cone of
  spattered lava built over a vent in a lava flow, which is what the cave behind the vents is.
- **The Moulin** (Rimeglass): French, "mill". In a glacier it's the shaft that meltwater bores straight down through the
  ice, roaring like a millrace.
- **The Hrofsele** (Deepwood): Old English *hrōf* "roof" + *sele* "hall", a roofed hall. *Beowulf* uses it for the hall
  under the mere where the hero fights Grendel's mother, a hall the water can't reach.
- **The Merewife** (the Deepwood's boss): Old English *merewīf*, from *mere* "lake, pool" + *wīf* "woman": a water-hag.
  It is what *Beowulf* calls Grendel's mother, who keeps that hall.

The boss's id stays `mere_keeper` (saves and tests use it); only the name players see changed. The ids of the ways
(`pocket_ashfall` and the others) are unchanged too.

## 2. Who goes through

- **Only a signed-in character who has earned the way** goes through. The server keeps what they find, as with the mine.
  Anyone else at the portal is told "There is nothing here", and a guest is told it's for signed-in characters.
- **A party's leader** who has earned it takes the members within share range (`PARTY_LIMITS.shareRange`) with them, earned
  or not. Members who aren't near stay outside, and don't see the portal unless they've earned it themselves. Each member
  taken along opens the chest once, for their own piece.
- **Each party (or player on their own) gets its own copy** of the cave, as in the Foundry Depths. A copy goes 5 minutes
  after its last member leaves; at most 32 at once, apart from the Depths' 16.
- **The way back** is a portal where you arrive. It brings you out beside the surface portal. A character saved inside
  starts again by the surface portal, as one saved in the mine does.
- **The Deepwood's keeper** stands in the middle of its cave, facing the way in, far enough from it that a party can
  gather before it sees them. Each party's copy has its own, and it goes only for the players in that copy (the copies
  share the same ground). A player who falls inside comes back at the way in. A fallen keeper stays down for as long as
  its copy lasts; a new copy has a new one. Its own drops (rare to legendary materials of the deep grove, as the
  Knocker's are of the mine) come with each one beaten; the legendary blueprint comes from the chest, once for each
  character. It isn't in the Codex's bestiary until a character has beaten it.

## 3. How it's made

- **`packages/world/src/places.ts`:** `POCKET_PORTALS` (where each portal stands, and which way it faces) and
  `POCKET_PLACES`. These are three small places under the world, west of Wheal Orla's levels (x 2200 to 2480), each with
  a way in and a cave. `pocketChest` gives where each chest stands. Being places, the ground, the walkable area, the
  colliders and the server's position check all know them.
- **`packages/world/src/containers.ts`:** `POCKET_CHESTS`, containers of a new kind, `secret`. The `search` action opens
  them with the same range and floor checks as any chest.
- **`packages/session/src/pockets.ts`:** `POCKETS` (each way's condition, rarity and blueprint level), `pocketOpen`,
  `pocketProgress`, `lootPocket`, and `recordExploreKill`. `rewardKill` passes the kill's path, depth and spawn id to
  `Session.recordKill`, which counts it.
- **The save:** a new optional field, `explore`, checked by `validExplore`. Older saves have none. It holds:
  - `kills`: kills by "path:depth";
  - `felled`: the named foes defeated, by spawn id;
  - `looted`: the ways whose chests are opened.
- **`packages/frontier/src/found.ts`:** `secretBlueprint` and `secretPiece`. The frontier generator gained a `min` beside
  its `max`, so a design can be made at exactly one rarity. Finds that don't pass it keep their ids.
- **The keeper (part 2):** `POCKET_KEEPERS` in `places.ts` (where it stands, its type and level), and a new elite type,
  `mere_keeper` (the Merewife), in both enemy tables (`packages/frontier/src/layout.ts` and `packages/game-rules/src/frontierEnemies.ts`),
  which a test keeps matched. It borrows the elites' body, tinted the dark green of the mere. It doesn't respawn: its copy
  comes back whole.
- **The server (`apps/server/src/pockets.ts`, `worldRoom.ts`):**
  - `PocketBook` holds the copies; a Deepwood copy makes its keeper, and `sealed` says whether it still stands;
  - `pocketMove` takes players in and out, and tells their browsers of the copy's keeper (and to forget it on the way out);
  - `stepPockets` moves each keeper after its own copy's players, and `publish` sends its changes to them;
  - hits and kills find an enemy's copy by `spaceOf`, so a keeper's kill is shared and rewarded only in its copy;
  - the `search` action is refused ("sealed") at a kept chest while its copy's keeper stands;
  - a new message `{t:'pocket', op:'enter'|'leave'}` (no protocol bump: older servers answer "malformed");
  - `debugPocket`, on test servers only, counts every way as earned; inside a kept way's copy, it fells the keeper.
- **The browser (`apps/web/src/game/Mine.ts`, `apps/web/src/world/MineWorld.ts`):**
  - the mine's client handles the caves, since they're places;
  - the surface portals show only when `pocketOpen` is true for this character;
  - the cave is drawn like a mine level, with a portal back and the chest;
  - E says "Step through the shimmer", "Open the chest" (or "Shut while its keeper stands") and "Step back through".

**Found while building this:** the protocol refused any position more than 2000 m from the middle, so Wheal Orla's
100-fathom level (x 1990 to 2090) didn't work online. Fixed in #141; this branch carries the same fix.

## 4. Not hidden from everyone

The portals' places are in the shared code, so anyone who reads the browser's code can find them. What can't be faked is
the rest: the server checks the condition, the distance and the sign-in, and rolls the chest itself.

## 5. Next

- Names for the caves and the boss (proposed to Neal, 7 Dec).
- Models for the portal, the caves, the chest and the keeper (the creative director's area).
- Tuning the keeper once it's been fought: it's an elite at level 30, like the Knocker at 32.
