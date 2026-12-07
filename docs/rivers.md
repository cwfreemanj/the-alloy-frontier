# The river (world plan stage 4)

Built 7 Dec 2026. One river in the first area: water that moves, a riverfront by the village, and a bridge and a ford
where the roads cross it. This is the design record: what it is, how it's made, and what was kept the same.

## 1. Its course

From its source down:

| Stretch | Where | What's there |
|---|---|---|
| The falls | Out of a cleft in the ridge north of the East gate (x 44, z 29) | 16 m of white water down to a plunge pool, with mist |
| The East gate | South past the gate, 10 m outside it | **A bridge** carries the Ashfall road over it |
| The riverfront | Below the palisade, south of the gate | **A jetty** on the village bank |
| Round the village | Round the south-east, below the palisade, to the Thornveil road's start | A walkable bank between the wall and the water; the far side rises steeply |
| East of the Deepwood | In a valley of its own, east of Briar Gate and Thornveil Deep | Walkable banks; the hills fall away from it as they do from a path |
| The ford | Where the trail to the Canopy Ruin crosses (x 34.5, z -99.4) | **Stepping stones**, in water shallow enough to wade |
| The mere | Rapids, then a mere just east of the Sunken Grove (x 21.8, z -135) | Mist on the rapids |

It's about 190 m long. The water is 3 to 4 m across (half-width 3 to 3.4 m), 1.5 m deep in the middle and shallow at
the edges; the ford is 0.32 m deep, the mere 1.9 m.

**Why it ends beside the Sunken Grove, not in its pool.** The plan was for the river to feed the grove's still pool. The
grove's middle holds an ore site, two herb patches, a chest and five enemies the frontier plan placed there, and saves
refer to their ids (section 3). A river through it would have moved them all. So it ends in a mere of its own just east
of the grove's rim, and the grove's pool stays as it was. (The story can say it sinks into the ground there and wells up
in the pool.)

**Its name.** None yet: "the river". Naming it is the creative director's and Neal's call (docs/NEEDED.md).

## 2. How it's made

Everything is in `packages/world/src/rivers.ts`, pure geometry shared by the browser and the server.

- **Knots.** `RIVER_DEFS` lists the river's knots, upstream first. Each has a position, the water's half-width (`w`), its
  surface height (`level`) and the middle's depth. The line is smoothed (Catmull-Rom) and sampled about every 1.5 m.
  Width, level and depth are eased between knots.
- **The nearest point.** `riverAt(p)` finds the nearest sample segment through a grid of 8 m cells, so it's cheap to call
  for every vertex and every movement step. It gives the distance from the middle line, how far along, the width, level
  and depth there, and the flow direction. Beyond 36 m (`REACH`) it returns null.
- **The channel** (`carveRivers`, applied to `terrainHeight`'s result after the places under the world): the bed is a
  parabola under the water, the shore rises 0.3 m over 1.2 m, a flat bank follows, then valley walls rise 1.3 m per metre.
  The ground is the lower of the old ground and that shape, softened just past the bank. The river only ever lowers the
  ground (tested).
- **The valley** (`riverWalkSdf`): below the falls, the water and banks are part of the walkable area (`playableSdf`),
  and the hills rise from its edge as they do from a path's (the hill term in `terrainHeight` uses it). It fades out
  smoothly towards the falls and at the edge of its reach. The falls aren't walkable.
- **Deep water** (`inDeepWater`): water at least 0.75 m deep, where the middle is 1.3 m deep or more, with the feet under
  the surface. Falls, rapids and the ford are never deep.
- **Colliders** (`addRiverColliders`, part of `buildWorldColliders`):
  - low boxes over the deep middle, segment by segment (top 0.15 m above the water, so anyone on a deck over them isn't
    stopped, but anyone wading is);
  - the bridge's and the jetty's decks (walkable), the bridge's rails;
  - the ford's stepping stones (walkable, 0.1 m above the water).
- **Crossings** are placed at the river's nearest point to a spot given in `RIVER_DEFS`: a bridge's deck sits 0.55 m
  above the water and reaches past both banks; a jetty runs from the bank a third of the way across; a ford is widened
  and made shallow by its knot.

## 3. Keeping the world as it was

Saves refer to resource nodes and enemy spawns by id, and many ids count places in a list. The river had to fit in
without moving or renumbering any of them.

- **The frontier plan** (`planFrontier`) is laid exactly as before the river (`layFrontier`, using the walkable area as
  it was, `landSdfX`), then anything that would stand in the water or within 1.5 m of it is left out. The river is routed
  round everything the game's plan places, so for its seed (FRONTIER-1) nothing is left out (tested).
- **The paths' scatter** (trees, rocks, shrubs) is made as before, then what stands in the water is left out. The
  choppable trees' ids still count in the full scatter, so none is renumbered.
- **The first slice's baked scene** loses only what stood in or right by the water (`makesWay`); the grove trees' ids
  count in the baked scene, as before.
- **Added deposits, the second roster and the Bench Marks** keep 3.5 m from the water (`playableSdfX` counts the water
  and 2 m past its edge as outside). None of them was near it, so none moved.
- Checked against `main` on 7 Dec: the plan's nodes, patches, enemies, chests and ruins, the added deposits, the roster
  and the choppable trees are identical, ids and places.

The terrain's golden test now checks the workshop's ground where the river isn't, and that the ground is no higher
where it is. Inside the village's palisade the ground is unchanged.

## 4. The server

`guardMove` (apps/server/src/worldRoom.ts) refuses a position in the deep middle with the feet under the surface, the
same way it refuses an impossible height. The browser's colliders stop a player before that point (they cover all of the
deep water, tested), so it only catches a changed browser. Someone on the bridge or the jetty has their feet above the
water, and is allowed. The server's enemies use the same colliders, so they don't wade the deep middle either.

No protocol change. Some of the river runs over ground that was walkable before (by the Cinder Steps, at the bridge
and the ford), so a character could have been saved where its deep middle is now. Such a character starts on the
nearer bank (`outOfRiver`): the browser starts them there, and the server takes the bank as their saved spot, moving an
older browser that reports the old spot.

## 5. In the browser

`apps/web/src/world/RiverWorld.ts`:

- **The water** is one ribbon per river at its surface height, a little wider than the water so its edges sink into the
  shore, with a round end at the mere. A `MeshStandardMaterial` with its shader extended:
  - the pattern runs on travel time rather than metres (how long the water takes to get there), so it flows faster down
    the falls and rapids without tearing where the speed changes;
  - ripples are a few crossing waves (smooth, no grid); white water on the falls and rapids is broken into streaks you
    can see through; the shallows are paler;
  - a sheen of the sky's colour where it's seen at a low angle (there's no environment map to reflect).
- **The bridge, the jetty and the stones** are plain shapes in the workshop's timber and rock materials: stand-ins until
  the creative director's models.
- **Mist** at the falls and the rapids: a new `mist` particle preset in the workshop's fx kit.
- **Wet banks**: the ground is darker and wetter along the water, and mossy under it (`groundColor`). Grass keeps out of
  the water.
- **Sound**: a synthesized rush (filtered noise with a slow wobble, no files) that grows within about 25 m of the water
  and is loudest at the falls (`GameAudio.river`).
- **The minimap** draws the river below the falls, as wide as its water.

## 6. Changing it

- Move or add knots in `RIVER_DEFS`. Keep the level falling downstream, and below the ground on both banks.
- Run the tests: `packages/world/test/rivers.test.ts` checks the level, the banks, that the ground only goes down, the
  walkable banks, the deep water and its colliders, the decks, that every road crossing it has a bridge or a ford, and
  that nothing stands in it. `packages/frontier/test` checks that the plan lost nothing to it, and
  `packages/session/test/findable.test.ts` pins the plan's ids and places.
- If a knot moves near a zone's rim, the plan's check will say what it would take; move the knot rather than the plan.

## 7. Not done

- Models for the bridge, the jetty and the stones, and a better look for the falls (the creative director's area).
- A name.
- Swimming, boats, fishing: none yet. The deep water just can't be entered.
- More rivers: `RIVER_DEFS` takes more than one, and everything above handles each.
