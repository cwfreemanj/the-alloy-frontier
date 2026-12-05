# Handoff: the Foundry Depths (roadmap item 4)

- **Branch:** `foundry-depths`
- **Design:** [../foundry-depths.md](../foundry-depths.md). Read it first.

## Decisions already made

- The Depths are a region of their own at x 1000, floor at height 0, reached only by the server moving you there.
- Every copy is at the same coordinates; the server keeps them apart by sending each player only their own copy.
- `terrainHeight` and `playableSdf` know the region, so nothing else needs a special case for its ground or walls.
- Enemies of a copy chase only players in their own room. Doors are colliders the copy (server) and the browser add and remove.
- A character in the Depths is saved at the way down.
- Stages 1 and 2 go out in one pull request.

## Checklist

- [x] 1a. The region: layout, ground, walls and doors in `packages/world` (tested).
- [x] 1b. The server: copies, entering and leaving, places, filtering, the position check, saving (tested).
- [x] 1c. The browser: drawing the rooms, going down and up, the doors, falling inside.
- [x] 1d. Rooms 1 and 2 with their enemies; doors open when a room is beaten.
- [x] 2a. The Sow and its pigs (rules tested).
- [x] 2b. The Pig Bed room, the fight on the server, the rewards.
- [x] 2c. The Sow's and the pigs' looks.
- [x] Docs, dev log, browser test, pull request.
- [ ] 3. Finding a group (a separate pull request).

## Current state

- **Stages 1 and 2 are built:** the place, copies, rooms, and the Sow's fight with its pigs and reward.
  - `packages/game-rules/src/sow.ts` has the Sow's and pigs' rules. `DepthsCopy.stepFight` in `apps/server/src/depths.ts`
    runs the fight.
  - The browser draws both with stand-in figures (`Enemy.ts` STYLES and TINTS).
  - A `debugDepths` message (test servers only) beats the first two rooms.
- **Fixed on the way:** after any jump in position (respawning, being moved into the Depths), the browser reported its speed
  as thousands of m/s for about a second. The server refused those positions as malformed, so others saw the player stand
  still, and the server didn't know where they were.
- **Verified:**
  - Typecheck and build pass.
  - `apps/server/test/depths.test.ts` (15 tests) and `packages/game-rules/test/sow.test.ts` (4) pass.
  - All 746 unit tests and all 51 browser tests pass, including "the Foundry Depths: …" in `world.spec.ts`.
  - Screenshots of every room and of a two-player fight with the Sow.
- **Next:** stage 3, finding a group, as its own pull request, once the dungeon's is merged.

## How to verify

`npm test`, then `npm run world` and open two browsers at http://localhost:2568, party up, and go down at the Foundry.
