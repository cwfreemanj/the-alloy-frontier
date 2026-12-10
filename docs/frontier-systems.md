# Frontier systems: three new paths, resource rarity, tools, item branches, blueprints, durability

**Status (2026-11-29):** designed and playable in the creative director's Model Workshop (the **Expedition** tab).
This pull request brings in the parts that change nothing live, and lays out how the rest merges without breaking
what the game already has. The creative director's area (item generation, looks, world art) leads; anything in the
technical director's area (server, protocol, persistence, authority) is marked **needs Neal**.

## 1. What is in this pull request

| Part | Where | Live effect |
| --- | --- | --- |
| **The real blueprint generator** (contract section 1) replaces the stand-in | `packages/item-gen/src/found.ts` | Found blueprints now take their rarity from resource rarity, item level and the design's potential; looks come from the area's resources; set pieces share one design; worth is fixed by rarity. Same `GeneratedBlueprint` shape, sealing and validation, so **scrolls and items already in saves stay valid**. |
| `RESOURCE_RARITY` for the game's materials, `BLUEPRINT_WORTH` | same file | Used by the generator. |
| **`@alloy/frontier`**: every new rule, pure TypeScript, tested | `packages/frontier` | **None yet**: nothing in the server or client imports it. |

`@alloy/frontier` holds:
- **Resource rarity:** all 82 workshop resources and 24 gatherables (herbs, fibre, hides, food), common to mythic, with
  prices and a single `materialInfo` lookup. `src/data.ts` is generated from the workshop so the two can't drift.
- **Tools and gathering:** a tool's tier is its rarity + 1. One tier short risks breaking the tool (it's kept) and
  losing the node; two tiers short more; three won't bite. Better tools and a higher gathering root are faster.
- **The three paths:** Ashfall Rift (west gate), Rimeglass Hollow (east gate), Thornveil Deepwood (south gate), each with
  three zones, three side trails up to ledges or down to hollows, and the walkable area (`playableSdfX`, built on
  `@alloy/world`'s own `playableSdf`). `planFrontier(seed)` places ore sites (seams of related ores along each zone's
  rim, grades cascading along each resource's palette), patches, chests, camps, enemies (guards by rare seams, the elite
  by each path's rare seam on the deepest ledge) and relic crystal-tech ruins. Rarity rises with depth, up to rare:
  since 6 Dec 2026 the surface tops out there, and epic and better come from the mine ([first-hour.md](first-hour.md)).
- **Proficiency:** Smithing, Crafting and Alchemy with their gathering roots and 34 item branches (Long sword, Capes,
  Pickaxes, Lashed tools, Potions…). Branches level fast; disciplines slowly; designs need both. Perk choices every 10.
- **Blueprints for the new paths:** generated from the biome's resources; fields for design, estimated stats, possible
  attributes, rarity, lore, resources, requirements, learn level and worth; rare set pieces with one shared design.
- **Durability:** wear, break (kept, unusable), repair, refine, reforge.
- **Crafting and Alchemy puzzles:** Cut (fit pattern pieces around flaws, over fine grain) and Brew (steer into a target
  on the essence chart, avoiding curdle spots). Turn-based, replayable from the client's moves like the forge.

Its tests compare against fixtures generated from the workshop (`test/golden.json`): the same seed gives the same plan,
blueprints and puzzle boards in the workshop preview and in the game.

## 2. Keeping what we have intact

- **Saved blueprints and items:** validation checks each blueprint's own seal, not the generator, so stand-in scrolls
  and items forged from them keep working. The generator is versioned (`frontier` v1).
- **Looks:** found blueprints only use blends and silhouettes the game's vendored look generator already knows, and
  the protocol's look format (checked by a test).
- **The Model Workshop generator** gained 20 resources, a resonance trait, the relic crystal-tech family and sickles.
  A byte-for-byte comparison of 792 existing type × blend × rarity combinations shows **no existing item changed**, and
  all existing resource genomes and recipe compounds are unchanged (598 checks). The game's vendored copy is **not**
  updated in this pull request (stage 8).
- **Nothing in the protocol, saves, server or client changes** here.

## 3. Merging the rest, in stages

Each stage is its own pull request, keeps old saves loading, and keeps old clients working while the server redeploys
(hard rule 7).

1. **Materials** (needs Neal): add the frontier materials to `MaterialId`/`MATERIALS` with their rarity; saves accept the
   new ids (old saves have none). The inventory already travels in character data, so the protocol is unchanged.
   **Done** on `frontier-stage-1`: generated `item-gen/src/frontierMaterials.ts` (101 materials), new kinds `infusion`,
   `fibre`, `hide`, `food`; `toolFor` follows the kind.
2. **World:** add the paths, zones and trails to `packages/world` (Layout, Terrain heights, colliders), open the east and
   west palisade gates in Emberhold, and render the biomes (the workshop's `expedition.js` has the scatter, relic ruins,
   pools and particles). Server: resource nodes and enemies from `planFrontier` (needs Neal for the room and EnemySim).
   Enemy models and animation: creative director.
   **Done** on `frontier-stage-2`: see [frontier-stage-2.md](frontier-stage-2.md). Enemy models are placeholders until
   the creative director's arrive; chests and field camps on the paths wait for stage 5.
3. **Tools as items:** the game already has a tool slot with `mining`/`woodcutting`. Add `herbalism` (sickles), one slot
   per kind, the tier from rarity, and the gather rules (break chance, node loss, time) checked by the server.
   Pickaxes and wood axes come from Smithing; sickles and lashed tools from Crafting.
   **Done** on `frontier-stage-3`: see [frontier-stage-3.md](frontier-stage-3.md). A broken flag lives in
   `inventory.wear` (the start of stage 7); repairs at the anvil.
4. **Proficiency branches:** add item branches under the existing three (decision F1 below), award branch XP on crafts,
   and gate found blueprints on both levels. Old saves start every branch at 1. The perk table (D22) carries over.
   **Done** on `frontier-stage-4`: see [frontier-stage-4.md](frontier-stage-4.md). The per-branch unlocks beyond the
   rarity gates (silhouettes, the level 12 perk, masterwork variants) wait for stage 5's designs.
5. **New-path blueprints:** `BlueprintArea` gains the three biomes; `generateBlueprint` delegates to the frontier generator
   there and converts Smithing designs to a `BlueprintDefinition` the forge can use. Crafting and Alchemy blueprints go
   to the workbench and alchemy table.
   **Done** on `frontier-stage-5`: see [frontier-stage-5.md](frontier-stage-5.md). `foundBlueprint` lives in
   `@alloy/frontier` (item-gen can't import it); Alchemy designs are brewing recipes for the two existing potions.
6. **Puzzles:** the Cut and Brew steps as evidence the server replays (like `evaluateHammerEvidence`).
   **Brew done** on `frontier-stage-6` (6a): "Brew carefully" in Potions; the authority replays the moves
   (`replayBrew`) on the same board (`brewBoardFor`) and adds up to +15% quality. **Cut done** on `frontier-stage-6b`:
   "Cut carefully" at the workbench is the Masterwork step for Crafting pieces; the authority replays the layout
   (`replayCut`) on the same hide (`cutBoardFor`), and its score is the piece's craftsmanship (Quick is 50%).
7. **Durability** (needs Neal): items are sealed, so wear can't live inside the item. Keep it beside it, e.g.
   `inventory.wear[itemId] = { cur, max, broken }`, validated by the server; broken items give no stats until repaired.
8. **Screens and looks:** the visual proficiency tree, the Codex, the satchel and tool belt from the workshop; then update
   the vendored generator (re-run the byte-for-byte comparison first) for the new resources, sickles and relic tech.

## 4. Decisions to confirm

- **F1 (naming):** the game calls Smithing/Crafting/Alchemy "branches". This design calls them disciplines (trees) and the
  per-item tracks branches. Proposed: rename in the game to match.
- **F2:** mythic blueprints don't drop below item level ~26; the three paths top out at level 26 for now.
- **F3:** all numbers (rarity thresholds, tool risks, XP curves, durability, drop odds) are first values to tune.
