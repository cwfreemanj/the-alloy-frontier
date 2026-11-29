# Handoff: frontier systems (three new paths, rarity, tools, item branches, blueprints, durability)

**Branch:** `frontier-stage-5` (stage 0 merged in PR #54; stage 1 in PR #55; stage 2 in PR #56, built on stage 1; stage 3 in PR #57, built on stage 2; #55–#58 merged; stage 4 in PR #59; stage 5 on this branch, built on stage 4) · **Design record:** [../frontier-systems.md](../frontier-systems.md) · **Owner:** creative director (cwfreemanj), with Neal for the stages marked "needs Neal".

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
- [x] Stage 5: new-path blueprints from the frontier generator: Smithing at the anvil, Crafting at the workbench, Alchemy as brewing recipes (PR STAGE5PR, open; merge #59 first). Details: [../frontier-stage-5.md](../frontier-stage-5.md)
- [ ] Stage 6: Cut and Brew puzzles as server-replayed evidence
- [ ] Stage 7: durability beside items (needs Neal)
- [ ] Stage 8: visual proficiency tree, Codex, tool belt; update the vendored generator after the byte-for-byte check

## Current state (verified)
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
