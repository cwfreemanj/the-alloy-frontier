# Frontier stage 2: the three new paths in the game

Stage 2 of [frontier-systems.md](frontier-systems.md). The creative director approved the three paths in the Model
Workshop's **Expedition** tab. This brings them into the live world. Stage 1 (the materials,
[PR #55](https://github.com/cwfreemanj/the-alloy-frontier/pull/55)) must merge first: the paths drop those materials.

## 1. What you can do now

Leave Emberhold by one of three gates and explore a path of three zones, each zone deeper and richer than the last:

| Path | Gate | Zones (enemy levels) | Side trails |
| --- | --- | --- | --- |
| **Ashfall Rift** | West gate (new) | Cinder Steps (3–8), Slagfall Gorge (9–16), Ember Caldera (17–26) | Slag Terraces, Vent Ridge, Caldera Rim |
| **Rimeglass Hollow** | East gate (new) | Frostbit Pass (3–8), Glasswake Caves (9–16), Glacier Heart (17–26) | Windscour Ledge, Icefall Shelf, Glacier Crown |
| **Thornveil Deepwood** | South (the village's open south side) | Briar Gate (3–8), Thornveil Deep (9–16), Sunken Grove (17–26) | Mossy Hollow, Canopy Ruin, Root Terrace |

What's out there:

- **Gathering.** There are 108 deposits and 57 gather patches, and the 35 ironwood trees that stand on walkable ground can be
  chopped.
  - **Every material can be found (4 Dec 2026).** The random plan never placed 28 of the 108 materials, though path
    blueprints asked for them. Another 51 nodes (49 deposits and trees, 2 patches) cover them: two of each, or one
    guarded one from epic up. The table is `ADDED_MATERIALS` in `packages/frontier/src/added.ts`.
  - Ores come in veins of two or three related ores, whose colours cascade along each resource's palette. Rarity
    rises with depth.
  - Each path's rarest vein, a mythic seam, sits on the ledge at the end of its deepest trail.
  - **Since 6 Dec 2026** ([first-hour.md](first-hour.md)): ore comes in sites along each zone's rim, nothing on the
    surface is above rare (the deepest ledge holds a rare seam), and the rarity ring shows only under the node you aim
    at, with no beams.
  - Everything goes into the inventory as the stage 1 materials. The right tool is still needed: a pickaxe for ore,
    a hatchet for timber, and your hands for herbs (from stage 3, a sickle: [frontier-stage-3.md](frontier-stage-3.md)).
- **Enemies.** There are 74 in all (five of them guard the added epic and legendary deposits): scavengers, hounds
  and glass wisps, guards beside the rare veins, and one elite per path (the Magma Warden, the Frost Colossus and the Grove Matriarch) guarding the mythic seam.
  - Each enemy has its own level. The adaptive world can still raise an area by up to 3.
  - Kills drop what the enemy is made of: hides, ores and crystals (the workshop's drop table).
- **The look**, ported from the workshop:
  - each path's ground colours, fog and particles (embers, snow, pollen);
  - its trees, rocks, ice spires and slag vents;
  - relic ruins of the old crystal-tech Order;
  - lava in the caldera and gorge, a frozen pool and dark water;
  - a rarity ring on every node, and a light beam on epic and better (since 6 Dec 2026, a ring only under the node you
    aim at: [first-hour.md](first-hour.md)).
- **Zone names** show as you walk in, like the first slice's areas.

## 2. How it fits the game we have

- **One shared world.** The server runs the 74 enemies and checks every gather and kill, as it does for the first
  slice (hard rule 5).
  - The paths' shape (`packages/world/src/frontierGeometry.ts`) and their contents (`packages/frontier/src/game.ts`)
    are pure, seeded data, so the server and every browser build the same terrain, nodes, enemies and colliders.
  - The plan uses the workshop's own seed (`FRONTIER-1`), so the game matches the preview.
- **The ground matches the workshop.** `terrainHeight` is the workshop's `heightX` and matches it exactly at 14,602
  sampled points (a test keeps 400 of them).
- **The first slice is unchanged where you play.** Inside the old playable area, the ground is exactly the old
  ground (tested for every baked item there). The village keeps its own ground colour and fog up to the gates.
- **What made way for the paths:**
  - 4 palisade segments, for the east and west gates (with banners either side, as in the workshop);
  - 91 baked hill props (trees, rocks, ridges) that stood where the new valleys are, including 20 grove trees.
- **Saves and node ids:**
  - Every other node keeps its id.
  - Grove ids are still counted in the baked scene, so they don't shift.
  - A saved state for a removed tree is dropped on load (as for any unknown node).
- **The network protocol is unchanged.** A browser that hasn't reloaded while the server redeploys ignores enemies it
  doesn't know.
- **Frontier enemies don't patrol.** They hold their ground until someone comes near. An idle enemy sends nothing
  over the network.
- **Dormant enemies.** An enemy standing at home, unhurt and with nobody near, is skipped each step, on the server and
  in the browser. Nothing about it would change that step.

## 3. Placeholders and what's left for later stages

- **Enemy models (creative director):** the new enemies borrow models until their own arrive.
  - The scavengers use the Scavenger's model.
  - The hounds use the Scavenger's model, smaller.
  - The elites use the Warden's model.
  - The glass wisp is a construct rig.
  - Each is tinted for its path.
- **Chests and caches** on the paths are planned but not placed yet. Their loot is blueprints from the new paths
  (stage 5).
- **Tool tiers** (rare deposits needing better tools, break chances) are stage 3. Until then any pickaxe mines any
  deposit.
- **Blueprints that drop on the paths** come from the first slice's area of the same depth (stage 5 gives the paths
  their own).
- **Field camps** (a fire and a bench at each first zone) are planned but not placed yet.

## 4. Performance

Measured in the built game with the normal camera, in a headless browser without a GPU (draw calls per frame,
shadow pass included). "Before" is the stage 1 branch, built and measured the same way.

| Where | Before | After |
| --- | --- | --- |
| Village square | 1,156 | 1,255 |
| Ironwood Trail | 697 | 697 |
| Each new zone | — | 1,162–1,308 |

What keeps the counts down:

- Each deposit, gather patch and ruin is merged into one mesh per material.
- Deposits and patches are built the first time you come near, at most two a frame.
- The new paths' enemies, deposits and patches are drawn only within 50 m of the player, ruins within 90 m, and
  scenery within about 125 m.
- Far enemies aren't animated.
- The Deepwood's grass is its own mesh, drawn only in the Deepwood.

Start-up in the same headless browser takes about 0.8 s longer to reach the title screen (about 1.4 s before,
2.2–2.5 s after). The new paths' plan, scenery and colliders are worked out as the game loads (about 0.2 s of that
in Node). A performance report from a machine with a GPU is still needed (NEEDED.md).

## 5. How to check it

- `npm test`:
  - `packages/frontier/test/world.test.ts`: the terrain matches the workshop; the gates are open; every path and
    trail can be walked from the village; every node and enemy is real game data on clear, walkable ground; enemy
    drops match the workshop's table.
  - `packages/session/test/frontier-world.test.ts`: gathering a deposit, timber and a patch; kill drops.
- **In the game:** leave the village by the east or west gate, or south past the training post. With `?debug`, use
  `__alloy.teleport(x, z)`. The zone centres are in the table in `frontierGeometry.ts`.
