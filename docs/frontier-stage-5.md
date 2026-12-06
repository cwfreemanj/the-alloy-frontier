# Frontier stage 5: blueprints from the new paths

Stage 5 of [frontier-systems.md](frontier-systems.md). It builds on stage 4 (item branches,
[PR #59](https://github.com/cwfreemanj/the-alloy-frontier/pull/59)). Merge #59, then this.

**Since then** (4 Dec 2026, [forge-rules.md](forge-rules.md) section 9): the paths also drop short swords, greatswords,
daggers, axes, staves and bows, and a set counts only the pieces the game can make (generator version 2).

## 1. What you can do now

- **The three paths drop their own blueprints.** Enemies (and any searchable container) in Ashfall, Rimeglass and
  Thornveil now drop blueprints from the frontier generator, designed from that path's resources. Before this stage
  they drew on the first slice's trail, quarry and foundry patterns.
- **Each discipline gets its finds:**
  - **Smithing** designs go to the anvil: long swords, maces, shields, helms, chest plates, platelegs, pickaxes and
    wood axes.
  - **Crafting** designs go to the workbench: capes, rings, necklaces, sickles and lashed tools.
  - **Alchemy** designs are **brewing recipes**. They make a better Healing Salve or Stamina Tonic from the path's
    herbs (+5% to +30% quality by rarity, and one or two extra potions a batch from Rare up). They appear under
    Potions in the inventory; the game has no alchemy table yet.
- **What a find keeps from the design:**
  - its rarity (rarer in deeper zones and from a path's elite);
  - the path's materials (e.g. "Deep malachite alloy, Sunburst shards, Bog amber, Verdant resin, Scavenger leather");
  - its lore and set membership;
  - its item branch (stage 4), so it trains that branch and needs it at the level for its rarity.
- **What comes from the game:** its numbers, forge steps and look type come from the game's own pattern for that item
  (iron in shallow zones, ironglass deeper). Like every found blueprint, it's 5% stronger per rarity step and asks
  3 more Smithing or Crafting levels per step. Its look uses one of the path's blends: Coalward, Prismatic Ember or
  Foundry Core in Ashfall; Frostglass or Quarry Glasswright in Rimeglass; Briarheart or Ironwood Ranger in Thornveil.
- **Names:** Epic and rarer designs keep the design's name ("Sunken Wood Axe"); set pieces keep their set's
  ("Grovewarden Helm"); plainer designs are named for their path ("Thornveil Mace", "Rimeglass Shield").
- **Items the game can't make yet:** the generator also designs daggers, bows, gauntlets, boots, oils, food and more.
  For those, the game rolls again (deterministically, from the same seed) until it lands on an item it can make, so
  the same find always gives the same blueprint.
- **Rarity on the paths:** a sweep of 2,700 finds gave mostly Uncommon and Rare in the first zones, Rare and Epic in
  the second, and Epic (some Legendary) in the third. Common designs appear only at low enemy levels. With stage 4,
  that means the deep zones' blueprints need high item branches: they're endgame patterns.

## 2. How it fits the game we have (for Neal)

- **One entry point:** `foundBlueprint(seed, ctx)` in `packages/frontier/src/found.ts`.
  - The first slice's areas go to `generateBlueprint` in `@alloy/item-gen`, unchanged (a test checks the output is
    identical).
  - The paths go to the frontier generator, and `convertDesign` turns its design into a sealed `GeneratedBlueprint`
    (generator `frontier-paths`, version 1).
  - `item-gen` can't import `@alloy/frontier` (that package depends on it), so the kill drop, container searches and
    the debug hook call `foundBlueprint`.
- **Where:** `blueprintAreaOf(zone)` now returns the path (`ashfall`, `rimeglass`, `thornveil`) for a path zone. The
  new `blueprintWhereOf(zone)` adds the zone's depth. The server and the guest client pass it to `rewardKill`.
- **Format changes:** all optional, and old blueprints still validate.
  - `BlueprintArea` gains the three paths.
  - `BlueprintContext.depth?` (a whole number from 0 to 3).
  - `GeneratedBlueprint.brew?`: `{ output, inputs (1–6, 1–20 each), quality 0–0.3, extra 0–2 }`. It is sealed like
    the rest. `validateBlueprint` refuses a recipe without an Alchemy piece and an Alchemy piece without a recipe.
  - `BlueprintDefinition.branch` may be `'alchemy'`, and `validPiece` now checks `branch`. `planForge` refuses to
    forge an Alchemy piece ("is brewed, not forged").
  - If item-gen's generator is called with a path area directly, it falls back to the old trail/quarry/foundry
    mapping by depth.
- **Brewing:** `Session.brew(recipe, qty)` accepts a learned Alchemy blueprint's id.
  - It checks the blueprint's Alchemy level and its item branch (stage 4), then brews with `brewRecipe` in
    `@alloy/crafting`; the output is always one of the two existing potions.
  - The protocol is unchanged (the recipe string already allowed 32 characters; ids are 20).
- **Authority:** blueprints are still made on the server for signed-in characters, from the server's own rng and the
  enemy's zone.

## 3. Left for later stages

- **New potion kinds and an alchemy table:** recipes make the two existing potions, better. New consumables (fire
  oils, foods, new elixir effects) need new item kinds and effects.
- **The design's exact look:** a design carries its own ingredient mix; the game shows one of the path's blends
  (passing a full ingredient mix through the look string is a bigger change).
- **More item types:** daggers, bows, greatswords, gauntlets, boots and the rest need models, animations and slots.
- **Bram's shop and Orla's quest blueprint** still come from the first slice's areas.
- **Numbers (decision F3):** rarity on the paths, recipe bonuses and requirements are first values to tune.

## 4. How to check it

`npm run typecheck && npm test && npm run build`. New tests:

- `packages/frontier/test/found.test.ts`:
  - the old areas are unchanged;
  - 1,080 path finds all validate and are all makeable, in the right discipline, with the path's blends;
  - determinism, materials and lore, the base pattern, elites, names, recipes;
  - seals and refusals;
  - zone mapping.
- `packages/session/test/path-blueprints.test.ts`:
  - forging a path design at the anvil (and its branch lock);
  - making one at the workbench;
  - brewing a recipe (more potions, at least as good, trains its branch, can't be forged);
  - recipe refusals;
  - a kill in Sunken Grove dropping a Thornveil blueprint.

In the game (guest, with `?debug`): `__alloy.blueprint('thornveil', 'seed', 10, 1)` gives a path find. Learn it in
the inventory, then open the anvil, the workbench, or Potions.
