# The hidden ways

Built 7 Dec 2026, from Neal's idea: reward players who explore. On each of the three paths there is a portal that only
shows to a character who has earned it. It leads to a small cave of its own with a chest. Nothing announces them.

## 1. The three ways

| Path | The portal | It shows once you have | Inside |
|---|---|---|---|
| Ashfall Rift | At the back of the Vent Ridge ledge, off the Slagfall Gorge | defeated 25 of the Rift's enemies in its deeper zones (the Slagfall Gorge, the Ember Caldera and their ledges) | A chest: an epic blueprint and what it takes to make it |
| Rimeglass Hollow | At the back of the Icefall Shelf | defeated the Icefall Shelf's guard (the path's middle ledge) | A chest: an epic blueprint and what it takes to make it |
| Thornveil Deepwood | On the river's bank by the mere, east of the Sunken Grove | (part 2) the Grove Matriarch | (part 2) a secret boss, and a legendary blueprint |

**The chest** holds a blueprint for one piece, picked for each character:
- the kind first, evenly: a weapon, a piece of armour, leg pieces, or an accessory;
- then one of that kind's pieces (`SECRET_PIECES` in `packages/frontier/src/found.ts`).

It is made at the way's rarity (epic; legendary for the boss's) from what that path holds. The chest also holds **the
materials to make one of it**, so whatever piece a player gets, they can make it once (they still need the skill
its rarity asks for). Each character opens each chest once.

**Names:** the caves are "Under Vent Ridge", "Under the Icefall Shelf" and "Under the Mere" for now, plain until they're
given names (the creative director's and Neal's call).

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

## 3. How it's made

- **`packages/world/src/places.ts`:** `POCKET_PORTALS` (where each portal stands, and which way it faces) and
  `POCKET_PLACES`. These are three small places under the world, east of Wheal Orla's levels (x 2200 to 2480), each with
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
- **The server (`apps/server/src/pockets.ts`, `worldRoom.ts`):**
  - `PocketBook` holds the copies;
  - `pocketMove` takes players in and out;
  - a new message `{t:'pocket', op:'enter'|'leave'}` (no protocol bump: older servers answer "malformed");
  - `debugPocket`, on test servers only, counts every way as earned.
- **The browser (`apps/web/src/game/Mine.ts`, `apps/web/src/world/MineWorld.ts`):**
  - the mine's client handles the caves, since they're places;
  - the surface portals show only when `pocketOpen` is true for this character;
  - the cave is drawn like a mine level, with a portal back and the chest;
  - E says "Step through the shimmer", "Open the chest" and "Step back through".

**Found while building this:** the protocol refused any position more than 2000 m from the middle, so Wheal Orla's
100-fathom level (x 1990 to 2090) didn't work online. Fixed in #141; this branch carries the same fix.

## 4. Not hidden from everyone

The portals' places are in the shared code, so anyone who reads the browser's code can find them. What can't be faked is
the rest: the server checks the condition, the distance and the sign-in, and rolls the chest itself.

## 5. Next

- Part 2: the Deepwood's way, with its secret boss and a legendary blueprint (the chest opens once its boss falls).
- Names for the caves and the boss.
- Models for the portal, the caves and the chest (the creative director's area).
