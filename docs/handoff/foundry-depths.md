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
- [ ] 2a. The Sow and its pigs (rules tested).
- [ ] 2b. The Pig Bed room, the fight on the server, the rewards.
- [ ] 2c. The Sow's and the pigs' looks.
- [ ] Docs, dev log, browser test, pull request.
- [ ] 3. Finding a group (a separate pull request).

## Current state

- **Stage 1 is done (1a to 1d):**
  - `packages/world/src/depths.ts`: the region, rooms, walls, doors and spawns. `terrainHeight`, `playableSdf` and
    `zoneAt` know the region. `ColliderWorld.remove` is new.
  - `apps/server/src/depths.ts` and the world room's hooks.
  - In the browser: `world/DepthsWorld.ts` (the rooms, the gates, the way down at the Foundry), `game/Depths.ts`, and small
    hooks in `Game.ts`, `Online.ts`, `Hud.ts` (the minimap draws the rooms) and `EmberholdWorld.ts` (`setUnderground`).
- **Verified:**
  - Typecheck and build pass.
  - `apps/server/test/depths.test.ts` passes (11 tests), with the rest of the server's, world's and frontier's tests.
  - A browser against a local world server, with screenshots of every room: going down at the Foundry, rooms named as you
    walk in, back up at the stairs, no errors.
- **Not verified yet:** a door opening in the browser (the server's test covers it), and two browsers in one copy.
- **Next:** 2a, the Sow.

## How to verify

`npm test`, then `npm run world` and open two browsers at http://localhost:2568, party up, and go down at the Foundry.
