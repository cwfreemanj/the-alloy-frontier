# Handoff: the shared mine (world plan stage 3)

**Branch:** `shared-mine` (from `main` after #135). **PR 1:** #136. **Owner:** Claude (lead dev). **Plan:** roadmap.md section 8, stage 3;
the approved plan's "Stage 3: the mine".

## Goal

A mine everyone shares, entered from a cave mouth in the quarry near the village. Its first level is a shallow cave of
common ore (part of the first hour); shafts lead down, level by level, to rarer ore and harder enemies. Epic, legendary
and mythic ore come from here and nowhere on the surface (docs/first-hour.md).

| Level | Ore | Enemies | To go down to it |
|---|---|---|---|
| 0, the adit (surface cave) | common | L2–6 | nothing |
| 1 | uncommon / rare | L8–14 | pickaxe tier 2 and mining 10 |
| 2 | rare / epic | L14–20 | tier 3, mining 20 |
| 3 | epic / legendary | L20–26 | tier 4, mining 30 |
| 4, the bottom | legendary / mythic | L26–32 + a guardian | tier 5, mining 40 |

(Gate numbers are a first guess: check them against `gatherRules` and the progression curves before building.)

## Decisions (made; don't re-open without a reason written here)

1. **Shared, not instanced.** One copy for everyone (the Depths is one per party). Enemies respawn like the world's.
2. **Each level is its own x/z region far from the map**, like the Depths (x 960–1040): the terrain is a heightfield and
   gather range is 2D, so levels can't stack. Linked by server-moved ways up and down, as the Depths' stairs are.
3. **A `PLACES` table in `packages/world`** replaces the Depths' hand-written checks. The Depths becomes one entry.
   Each place: id, region, floor height, rooms and tunnels (boxes), doors, ways (arrival, up, down, exit), the zone it
   counts as, shared or per party, gate to enter, music, underground light.
4. **Mine nodes** come from a `planMine` with fixed ids (`m<level>_<n>`), using stage 1's sites and `rollRarity(..., max)`
   with the level's cap; they join `GAME_NODES`. Node state stays per character (charges aren't shared).
5. **Saves** keep the player at the mine's surface exit (as the Depths keeps them at its way down).
6. **Protocol additive** (`place` messages next to `depths`), so `WORLD_PROTOCOL` stays unless that proves impossible.
7. **Names:** Wheal Orla, its adit (level 0) and the 10-, 30-, 60- and 100-fathom levels (Neal, 7 Dec). Code ids stay
   plain (`mine0`..`mine4`).
8. **Two pull requests:** (1) the places table, the cave mouth, level 0 and level 1; (2) levels 2–4, their enemies and the
   guardian, and the legendary drops that stage 1 took off the elites.

## Where the Depths is special-cased today (from the code map, 6 Dec)

- `packages/world/src/depths.ts`: region, rooms, doors, ways; `inDepths`, `depthsRoomAt`, `depthsSdf`, `depthsWalls`
  (hand-written for four rooms), `crossesClosedDoor`.
- `Terrain.ts:65` (floor), `Layout.ts:205-212` (`playableSdf`, `zoneAt` → foundry).
- `packages/frontier/src/game.ts:217-222` `buildGameColliders` (walls; doors are per copy).
- Server `worldRoom.ts`: `guardMove` 355-387, `trackAvatar` 403-414, `depthsMove`/`place`/`meet` 1093-1156,
  `stepDepths` 1069-1090, publish 898-950, `enemyOf`/`kill`/`copyWith`/`areaOf` 734-865, 1058-1066; `depths.ts`
  (`DepthsCopy`, `DepthsBook`).
- Protocol `world.ts`: 142-143, 160-161, 197-213, 272, 584-585, 690-691.
- Browser: `game/Depths.ts`, `Game.ts` 1947-1968 (`depthsChanged`), 1589-1601 (banner), 2135 (music), 2281 (minimap),
  516 (`adoptAll` of lamps); `world/DepthsWorld.ts` (geometry, hard-coded); `EmberholdWorld.ts` 825-837
  (`setUnderground`); `Online.ts` 211-212, 345-350, 422-426; `Hud.ts` 427-464; `audio/music.ts` 42, 65.
- The camera (`core/CameraRig.ts` 87-103) has no ceiling: a box collider with `bottom` set blocks the camera without
  blocking walking (`Colliders.ts` 110, 143-149).
- Gathering checks no place or height (`session/src/actions.ts` 157): fine while each place has its own x/z.

## Stages (PR 1)

- [x] `PLACES` table and lookups (`packages/world/src/places.ts`); the Depths moved onto it with no change in behaviour
      (its tests still pass). Walls round any rooms laid on whole metres (`wallsAround`); a roof slab (`roofOf`).
- [x] Terrain, playable area, zone, colliders (with roofs) from the table. Levels 0 (the adit, x 1180-1300) and 1 (the
      10-fathom level, x 1380-1500) laid out; the adit's mouth at (61.7, 155.5) in front of the quarry's east cliff, beside the steam pumphouse.
- [x] Server: `placeMove`/`moveTo` (worldRoom.ts), a member's `place`; `guardMove` refuses a position in another place
      than the member's; saves at `surfaceExit`; the gate (`placeGate`, session/src/places.ts) for signed-in characters
      only. Mine players stay in the world's space (null), so publish's ranges show them each other and the keepers.
      Tests: apps/server/test/mine.test.ts.
- [x] Protocol: `place` messages (additive; WORLD_PROTOCOL unchanged).
- [x] `planLevel` (frontier/src/mine.ts) for levels 0 and 1: 46 seam nodes (`m0_*`, `m1_*`, in `GAME_NODES` through
      `FRONTIER_ALL_NODES`) and 11 keepers (`MINE_SPAWNS`, world enemies). Tests: packages/frontier/test/mine.test.ts.
- [x] Browser: the mouth (`MineWorld.mouth`, in the quarry's east cliff), the levels (`MineWorld`: merged walls and
      floors, instanced timber, lanterns, ladder, windlass), `MineClient` (prompts, offline moves with the gate, banners,
      minimap rooms), underground light and the Depths' music, the roof for the camera. Looked at in the browser.
- [x] Docs (`docs/mine.md`, roadmap, first-hour, foundry-depths, NEEDED item 23 for the creative director), dev log; an
      e2e test (slice.spec.ts, "Wheal Orla"). The full browser suite still to run, with Neal's go.

## Names (Neal chose, 7 Dec: Wheal Orla, levels by fathoms; roots checked 6 Dec)

- **Wheal Orla** (the mine): Cornish *hwel*, "mine, workings"; Cornish mines paired it with a person (Wheal James) or a
  descriptor (Wheal Owles, "cliff"). The village's mine, named for its smith.
- **The adit** (the cave mouth and level 0): Latin *aditus*, "an approach, an entrance" (*ad-* "to" + *ire* "to go"); in
  English since about 1600 for a mine's level entrance.
- **Levels by depth below the adit, in fathoms** (as Botallack's "100 fathoms below adit" and South Crofty's "260-fathom
  level"): the 10-, 30-, 60- and 100-fathom levels.

## Current state

PR 1 is built: the table, the server, the plan, the browser and the docs. Left: the full browser suite (with Neal's go),
then PR 2 (levels 2-4, their keepers, the guardian, the legendary drops). Verify with `npm run typecheck`, `npm test`, `npm run build`, and (with Neal's go) `npm run test:e2e`.
