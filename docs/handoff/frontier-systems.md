# Handoff: frontier systems (three new paths, rarity, tools, item branches, blueprints, durability)

**Branch:** `frontier-stage-7` (stages 0–5 merged in PRs #54–#61, 6a in #81, 6b in #85) · **Design record:** [../frontier-systems.md](../frontier-systems.md) · **Owner:** creative director (cwfreemanj), with Neal for the stages marked "needs Neal".

## Goal
Bring the systems the creative director designed and reviewed in the Model Workshop's Expedition tab into the game,
stage by stage, without breaking saves, items, looks or old clients.

## Decisions already made
- Rules live in `@alloy/frontier` (pure, shared by client and server); `src/data.ts` is generated from the workshop.
- The game's current areas use the contract generator in `item-gen/found.ts`; the frontier generator takes over in the new paths.
- Same seed, same result in the workshop and the game (golden fixtures in `packages/frontier/test/golden.json`).
- Durability lives beside sealed items, not inside them (design record, stage 7).
- Decisions F1–F3 in the design record are open for the directors.

## Checklist
- [x] Stage 0: real blueprint generator in `found.ts`; `@alloy/frontier` with tests (PR #54, merged)
- [x] Stage 1: frontier materials in `MaterialId`/`MATERIALS`, save validation (PR #55, open; Neal to review)
- [x] Stage 2: paths, zones and trails in `packages/world`; gates; client biomes; server nodes and enemies (PR #56, open; merge #55 first; Neal to review the server part). Details: [../frontier-stage-2.md](../frontier-stage-2.md)
- [x] Stage 3: tools as items (herbalism kind, slot per kind, tier from rarity, server gather rules, repairs) (PR #57, open; merge #55 and #56 first; Neal to review the save and action parts). Details: [../frontier-stage-3.md](../frontier-stage-3.md)
- [x] Stage 4: item branches under the three disciplines, branch XP on crafts and brews, found blueprints gated on both levels (PR #59, open; merge #55, #56 and #57 first). Details: [../frontier-stage-4.md](../frontier-stage-4.md)
- [x] Stage 5: new-path blueprints from the frontier generator: Smithing at the anvil, Crafting at the workbench, Alchemy as brewing recipes (PR #61, open; merge #59 first). Details: [../frontier-stage-5.md](../frontier-stage-5.md)
- [x] Stage 6: Cut and Brew puzzles as server-replayed evidence (6a merged in #81, 6b in #85)
  - [x] 6a: Brew (careful brews in Potions, replayed by the authority)
  - [x] 6b: Cut (the workbench's Masterwork step for Crafting pieces)
- [x] Stage 7: durability beside items (PR #90, merged). Details: [../frontier-stage-7.md](../frontier-stage-7.md)
- [x] Stage 8 on `frontier-stage-8` (PR #91): forge pictures in inventory slots; found pauldrons, gauntlets and
  sabatons; the vendored generator updated (byte-for-byte with the forge); the drawn proficiency tree; the Codex
  (resources, blueprints, bestiary). The satchel is the Inventory tab. See [../frontier-stage-8.md](../frontier-stage-8.md).

## Current state (verified)
Stage 7 (durability) is merged (#90). See
[../frontier-stage-7.md](../frontier-stage-7.md).
- **What's built:**
  - `inventory.wear` entries carry `cur` and `max`, validated.
  - The rules are in `@alloy/session` `durability.ts`.
  - Weapons wear on hits that land, armour when an attack reaches the player, and tools on each gather.
  - Broken gear gives no stats.
  - Anything worn can be repaired at the anvil for coins (its most drops 4%).
  - Wear travels through gifts, trades and the trading post.
  - Durability shows on inventory tiles, in the item's details, in the character screen's slots and in the anvil's
    Repairs list.
- **Not in 7, for the directors:**
  - Repair materials. Repairs are coins only, and cheap.
  - Reforge and refine.
  - What changes durability when an item is made: stitch, finish, quench and enchantment.
  - The Toolsmith perk and Lined seams.
  - Jewellery wear.
- **Verified on 7:** see the devlog entry.
- **Next:** stage 8 (screens and looks), PR #91.

Stage 6b (the Cut puzzle) is merged (#85, live 2026-12-01).
- **Stage 6b:**
  - `@alloy/frontier` `puzzles.ts`: `CutEvidence { pattern, placed }` and `replayCut(board, evidence)`. The pattern
    must be the board's; every piece is placed exactly once (whole-number rotation 0-3 and position), on the hide, off
    the flaws, not overlapping. It returns `cutScore` plus the pattern's bonus (Flowing +5%, Ornate +10%), capped at 1,
    and the fine grain covered. A score the client sends is ignored.
  - `@alloy/session` `cutting.ts`: `cutBoardFor(inv, blueprintId, pattern)` builds the hide for a Crafting recipe,
    seeded like the forge's hammer board (`ownerId`, `inv.seq.item + 1`, the recipe), so each piece gets a new hide.
    No save change.
  - `Session.forge`: a Crafting Masterwork with `cut` is replayed on the character's own hide, and its score is passed
    to `planForge` as `cutScore`. Any `cutScore` in the request is dropped first. A layout that doesn't replay is refused
    (`invalid_evidence`) and uses nothing. A repeated transaction id is answered from the journal, not replayed on the
    next hide.
  - `@alloy/crafting` `planForge`: Crafting pieces in Masterwork take their score from `cutScore` (missing:
    `missing_evidence`; not replayed: `invalid_evidence`). They aren't tempered; their stage is "finishing" ("N% cut").
    `cutScore` is left out of the request hash.
  - item-gen: the nine Crafting blueprints (rings, necklace, cloak, sickles, lashed tools) allow `masterwork`. Found
    Crafting pieces copy their base's modes, so they do too.
  - Protocol: `forge` takes an optional `cut` (pattern of at most 16 characters, at most 8 pieces with a key of at most
    4 characters, rotation 0-3, position 0-15). No `WORLD_PROTOCOL` bump: an older server refuses a Crafting Masterwork
    (`mode_not_allowed`: its recipes are Quick only), and older clients don't send `cut`.
  - Screen: "Cut carefully" on every workbench recipe opens `ui/CutPuzzle.ts`. It has the pattern choice (changing it
    starts again), the 6×6 hide (flaws ✕, fine grain gold, ◆ under a laid piece), a ghost of the next piece under the
    mouse (red where it won't fit), Rotate, Undo, Clear, the fine grain covered against the best possible, the cut
    score, a preview of the piece at that score, and "Make it".
- Not in 6b:
  - Stitch and finish (`STITCHES`, `FINISHES`) change durability and worth, which wait for stage 7 (durability). Only
    the pattern and the cut are built.
  - Masterwork XP for Crafting recipes is the same as Quick in the blueprint table (`masteryXp`); `craftXp` scales it by
    the score. Left for the creative director to tune (F3).
- Verified on 6b: see the devlog entry for the commands and results.
- Next (after 6b): stage 7, durability beside items (needs Neal).

Stage 6a (the Brew puzzle) is done on `frontier-stage-6`, branched from `main` after #80.
- **Stage 6a:**
  - `@alloy/frontier` `puzzles.ts`: `BrewEvidence { grind, moves }`, `brewStart()`, and `replayBrew(board, evidence,
    perks)`. Every move must be one of the board's ingredients or `dilute`, within its actions, with at least one
    ingredient. It returns the score the moves earn; a score the client sends is ignored.
  - `@alloy/session` `brewing.ts`: `brewBoardFor(inv, recipe)` builds the board from the recipe's herbs (a learned
    Alchemy blueprint's, or Emberleaf for the two standard potions) and rarity (common for the standard ones). It is
    seeded by `ownerId`, `inv.seq.lot + 1` and the recipe, so the browser and the authority build the same board and
    every brew gets a new one. No save change.
  - `brewQualityBonus(score)` = `BREW_PUZZLE_BONUS` (0.15) × clamp((score − 0.5) × 2). Only the upper half counts:
    `brewScore` gives up to 0.75 near the target, so a brew that misses adds little and one in the centre adds it all.
  - `Session.brew(recipe, qty, evidence?)`: with evidence it replays it (the Philosopher perk applies) and adds the
    bonus, or refuses with `invalid_evidence`. Without evidence it's the plain brew, as before.
  - Protocol: `brew` takes an optional `evidence` (grind of at most 16 characters, at most 16 moves). No
    `WORLD_PROTOCOL` bump: older servers drop the field (a plain brew), and older clients don't send it.
  - Screen: "Brew carefully" on every recipe in Potions opens `ui/BrewPuzzle.ts`. It has the essence chart (gold
    target, red curdle spots, a dotted preview of where each herb goes next), the grind (fixed after the first move),
    Add, Dilute, Undo, a live score and bonus, and Bottle 1 / Bottle 5.
- Not in 6a:
  - Heat and vessel (`BREW_HEATS`, `VESSELS`) change duration, potency and doses, which the game's potions don't have
    yet. They wait for potions with durations.
  - The workshop's Grind/Heat/Bottle steps aren't separate screens; grind is a choice on the brew screen.
- Tuning notes for the creative director (F3):
  - The standard potions use one herb, so their board is a straight line: one or two Emberleaf, with no curdle spots
    in the way.
  - About a quarter of found-recipe boards have no curdle spots left: the generator removes the ones every ordering
    of the target's own steps crosses.
  - These come from the shared generator (`brewBoard`), which the workshop's golden fixtures also cover, so they're
    left as they are.
- Verified on 6a: see the devlog entry for the commands and results.
- Next: 6b, the Cut puzzle at the workbench (`cutBoard`, `canPlace`, `cutScore`, `PATTERNS`, `STITCHES`, `FINISHES`)
  as the Masterwork step for Crafting pieces, replayed in `planForge` beside `evaluateHammerEvidence`.

Stage 5 is done on `frontier-stage-5`, built on stage 4 (`frontier-stage-4`, PR #59, which has main merged in).
- **Stage 5:**
  - `packages/frontier/src/found.ts`: `foundBlueprint(seed, ctx)` sends the old areas to item-gen's generator
    (unchanged) and the paths to the frontier generator.
    - `designFor` re-rolls designs the game can't make.
    - `convertDesign` builds the piece on the game's pattern for that branch (`BASE_FOR`, iron or ironglass by depth)
      with the design's name, rarity, lore, set, materials and item branch, and a path blend (`PATH_BLENDS`).
    - Alchemy designs become a `brew` recipe with an Alchemy piece.
  - item-gen: `BlueprintArea` adds the paths; optional `context.depth` and `brew`; `branch` may be `'alchemy'`
    (`validPiece` checks it; `planForge` refuses to forge it).
  - world: `blueprintAreaOf` returns the path; `blueprintWhereOf` adds depth. The server and guest kills pass it.
  - Session: `brew` accepts a learned recipe's id (checks the Alchemy level and the item branch); `brewRecipe` in
    crafting.
  - Screens: learned recipes under Potions; recipe text on Alchemy scrolls.
- Verified on stage 5:
  - `npm run typecheck` passed; `npm test`: 55 files, 412 tests passed; `npm run build` passed.
  - Headless check: a Thornveil recipe under Potions and on its scroll; the Thornveil Mace at the anvil with its path
    materials and its Mace 8 lock; no console errors.
  - Full e2e results are in the devlog entry.
- Next: stage 6 (puzzles: the Cut and Brew steps as evidence the server replays).

Stage 4 is done on `frontier-stage-4`, built on stage 3 (`frontier-stage-3`, PR #57).
- **Stage 4:**
  - `packages/session/src/branches.ts`: `branchOf` maps a blueprint to a design branch (`BRANCHES` in
    `@alloy/frontier`) by family, discipline and tool kind, or by `BlueprintDefinition.itemBranch` (the lashed tools:
    `toolmaking`). `addBranchXp` uses the design's curve (cap 50). `branchGate` needs Uncommon 3, Rare 8, Epic 15,
    Legendary 25, Mythic 35 for a found blueprint; standard patterns are never gated.
  - `progression.itemBranches` (optional), validated by `validItemBranches` in `game-rules` (used by `@alloy/save`).
  - `Session.forge` refuses with `branch_too_low` (journal replays are not re-checked) and gives branch XP = craft XP ×
    1.5; brewing gives 9 per potion (Potions, Elixirs).
  - Screens: branches under each discipline on the Proficiencies tab; lock tags and "Trains …" lines at the anvil and
    workbench; both requirements on scrolls. On-screen wording uses "Disciplines" (F1 still open).
- Verified on stage 4:
  - `npm run typecheck` passed; `npm test`: 53 files, 394 tests passed; `npm run build` passed.
  - E2E (this machine was restarted during the pause; software rendering): "found blueprints" passed twice in a row
    with the branch lock. "perk choices" passed 1 of 3 on stage 4 and 2 of 3 on stage 3; every failure was the
    5-second start-up check in `newGame`. Full-suite results are in the devlog entry.
  - A headless check of the Proficiencies tab with branches; no console errors.
- Next: stage 5 (new-path blueprints: the frontier generator's designs at the anvil, workbench and alchemy table).

Stage 3 is done on `frontier-stage-3`, built on stage 2 (`frontier-stage-2`, PR #56), which is built on stage 1 (PR #55).
- **Stage 3:**
  - `ToolKind` gains `herbalism`; ten tool blueprints (iron, ironglass and lashed pickaxes, wood axes and sickles, and
    the Worn Sickle). `EquipInfo.tool.maxTier` caps starter and lashed tools at tier 1.
  - Crafting: `EQUIP_SLOTS` adds `tool_wood` and `tool_herb` (`TOOL_SLOT` maps a kind to its slot); `toolTier` is
    rarity + 1; `inventory.wear[itemId] = { broken }`, validated; `normalizeEquipped` moves an old save's axe or sickle
    out of `tool`.
  - Session: starter sickle; `gatherPlan`; the gather case refuses or rolls the risk (seeded) and returns a `mishap`;
    new `repair` action at the anvil (10 × tier² coins). Herbs, fibre and food need a sickle.
  - Protocol: `repair` parsed, `actResult.mishap` optional. No `WORLD_PROTOCOL` bump.
  - Server: the gather pace follows `gatherPlan(...).seconds`.
  - Client: tool belt on the character screen with tier badges; Tools tab and Repairs strip at the anvil; a tool
    drawing; the gather prompt notes the tier; the gather channel lasts the plan's time.
- Verified on stage 3:
  - `npm run test:e2e` (software rendering, about 1 frame a second): 13 of 26 passed. Re-run alone, "forge
    expansion" and "the workbench" passed (their tab and recipe counts were updated for the tools). "character window"
    passes its new tool-belt steps and fails later, at the pause menu, in a part stage 3 doesn't change. "herbs and
    potions" fails at its E-key gather on stage 2 too. Re-run on a machine with a GPU.
  - `npm run typecheck` passed; `npm test`: 52 files, 385 tests passed; `npm run build` passed.
  - A headless check of the game build: the tool belt (Broken in red, Tier 1 badges), the Tools tab with pick and axe
    drawings, the Repairs strip, the gather prompt at a mythic seam; no console errors.
- Next: stage 4 (item branches under the three disciplines).

Stage 2 is done on `frontier-stage-2`, which is built on stage 1 (`frontier-stage-1`, PR #55): merge #55 first.
- **Stage 2:**
  - `packages/world/src/frontierGeometry.ts` holds the paths, zones and trails (moved from `@alloy/frontier`'s layout,
    same numbers).
  - `terrainHeight` is the workshop's `heightX`; `baseTerrainHeight` and `basePlayableSdf` are the first slice's.
  - `ZONES` has 13 zones.
  - `emberholdItems()` opens the gates and clears the new valleys.
  - `@alloy/frontier`'s `game.ts` turns the plan into `FRONTIER_NODES`, `FRONTIER_TREE_NODES`, `FRONTIER_SPAWNS`,
    `FRONTIER_SCENERY`, `FRONTIER_POOLS` and `buildGameColliders()`.
  - The game rules' `ENEMIES` gains 9 frontier archetypes with drops; session `GAME_NODES` includes the frontier
    nodes.
  - The server and browser spawn and draw it all. New workspace dependencies: session, server and web depend on
    `@alloy/frontier`.
- Verified on stage 2:
  - `npm run typecheck` passed; `npm test`: 49 files, 363 tests passed; `npm run build` passed.
  - `npm run test:e2e` (software rendering, the game runs at about 1 frame a second here): 12 of 26 passed.
    - Re-run alone, "skills" and "found blueprints" passed.
    - "combat", "two character slots" and "two players share one world" fail alone on the stage 1 branch too, on
      this machine.
    - Re-run on a machine with a GPU.
  - Headless renders of the gates and all nine zones show the paths drawn as in the workshop. A gather of a deposit,
    a patch and a timber tree went through, with no console errors.
- Next: stage 3 (tools as items: tiers, sickles, break chances).
- **Stage 1:** `item-gen/src/frontierMaterials.ts` is generated by `npx tsx tools/frontier-materials.ts` from
  `@alloy/frontier`'s data: 101 materials (78 resources plus 23 gatherables; the four resources that map onto game
  ids and emberleaf are left out). `MaterialId` is now `CoreMaterialId | FrontierMaterialId`, and `MATERIALS` and
  `RESOURCE_RARITY` include them, so inventories and saves accept them. Old saves have none of them.
  - Four new material kinds: `infusion`, `fibre`, `hide`, `food`.
  - `toolFor` follows the material's kind, with the same answers as before for the first slice.
  - The protocol is unchanged. Nothing in the world drops the new materials yet (stage 2).
- `npm run typecheck`, `npm test` (47 files, 354 tests) and `npm run build` pass.
- `npm run test:e2e` (locally, software rendering, no GPU): 17 of 26 passed, including found blueprints forged at the
  anvil and the workbench ring. The 9 failures are timeouts in movement, accounts, raid and long forge flows.
  - "forge expansion" passed when re-run alone with a 300 s test timeout.
  - "full loop" fails at its first gather (a 5 s poll) on unchanged `main` too, on the same machine.
  - All of them should be re-run on a machine with a GPU.
- A headless check of the game build (scripts kept outside the repo):
  - all five forge families finish a Masterwork through the screen, with their own step names;
  - the forge doesn't open from Orla's spot;
  - helmets, the shield and the mace fit Maria and Exo Gray (renders from four sides).

## How to verify
`npm run typecheck && npm test && npm run build`. `packages/frontier/test/materials.test.ts` fails if the generated
material list drifts from the frontier data: re-run `npx tsx tools/frontier-materials.ts`. To compare with the workshop, regenerate `data.ts` and `golden.json`
from the workshop's `resources.js`/`frontier.js` and re-run `npx vitest run packages/frontier`.
