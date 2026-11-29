# Frontier stage 3: tools as items

Stage 3 of [frontier-systems.md](frontier-systems.md). It builds on stage 2 (the three paths,
[PR #56](https://github.com/cwfreemanj/the-alloy-frontier/pull/56)), which builds on stage 1
([PR #55](https://github.com/cwfreemanj/the-alloy-frontier/pull/55)). Merge #55, then #56, then this.

## 1. What you can do now

- **A tool belt.** The character screen has three tool slots under the main and off hand: **Pickaxe**, **Axe** and
  **Sickle**. Each tool kind goes in its own slot, so you no longer swap the pickaxe for the hatchet at a tree. Each
  slot shows the tool's tier, or **Broken** in red.
- **Every character has all three.** New and old characters get a Worn Pickaxe, a Worn Hatchet and a Worn Sickle
  (tier 1) if they don't own that kind of tool yet. If you take a tool off, it stays off.
- **Herbs need a sickle.** Herbs, fibres and food patches are now cut with a sickle. Hides still come from kills.
- **A tool's tier is its rarity + 1.** Common is tier 1, Uncommon tier 2, up to Mythic at tier 6. A better smith forges
  a rarer pick, and a rarer pick reaches rarer veins. Ironglass tools are at least tier 2. Starter and lashed tools
  stay tier 1 whatever they roll.
- **The gather rules come from the workshop** (`gatherRules` in `@alloy/frontier`). A node of rarity *r* needs a tool
  of tier *r* (Common 1 … Mythic 6):

  | Tool against the node | What happens |
  | --- | --- |
  | Tier at or above the need | Clean gather. Two tiers above: one extra item, and faster |
  | 1 tier short | Allowed but risky: 12% the tool breaks, then 25% the vein crumbles |
  | 2 tiers short | Very risky: 35% the tool breaks, then 55% the vein crumbles |
  | 3 or more tiers short | Refused: "Your tool glances off" |

  - Proficiency in the gathering skill lowers the risks (by 30–50% at level 100) and the time.
  - **A broken tool** stays in your bag but gathers nothing until it's repaired. You gain nothing from that stroke.
  - **A crumbled vein** gives nothing and regrows on the normal timer. You still get half the proficiency XP.
  - **Time:** a Common node takes about 1 second with a tier 1 tool, as before. Rarer nodes take longer (Uncommon 1.5 s,
    Rare 2.2 s … Mythic 6 s); each tier above the need is 18% faster.
- **The gather prompt warns you:** "risky with a tier 1 pickaxe (needs 2)", "needs a tier 6 pickaxe (yours: 1)",
  "your sickle is broken".
- **Repairs at the anvil.** The forge screen lists broken tools at the top with a **Repair** button. It costs
  10 × tier² coins (tier 1: 10, tier 2: 40, tier 3: 90).
- **New tool recipes:**

  | Tool | Made at | Materials | Needs |
  | --- | --- | --- | --- |
  | Iron Pickaxe | Anvil (Smithing) | 4 Iron Ore, 2 Ironwood, 1+ flux | Smithing mastery 2 |
  | Iron Wood Axe | Anvil (Smithing) | 3 Iron Ore, 2 Ironwood, 1+ flux | Smithing mastery 2 |
  | Ironglass Pickaxe | Anvil (Smithing) | 3 Iron Ore, 3 Ironglass, 2 Ironwood, 2+ flux | Smithing mastery 10; at least tier 2 |
  | Ironglass Wood Axe | Anvil (Smithing) | 2 Iron Ore, 3 Ironglass, 2 Ironwood, 2+ flux | Smithing mastery 10; at least tier 2 |
  | Iron Sickle | Workbench (Crafting) | 2 Iron Ore, 1 Ironwood, 1+ flux | Crafting 1 |
  | Ironglass Sickle | Workbench (Crafting) | 2 Ironglass, 1 Iron Ore, 1 Ironwood, 1+ flux | Crafting 6; at least tier 2 |
  | Lashed Pickaxe, Axe, Sickle | Workbench (Crafting) | Ironwood and a little Iron Ore, no flux | Nothing; always tier 1 |

  The anvil has a new **Tools** tab, with a tool drawing and a "Tool tier N · gathers Uncommon cleanly (yours: tier 1)"
  line in the projection. Lashed tools are the way back to gathering if your only tool breaks and you have no coins.

## 2. How it fits the game we have (for Neal)

- **The server decides everything.** `applyAction`'s `gather` case works out the plan (`gatherPlan` in
  `packages/session/src/actions.ts`): tool kind, tier, rarity, `gatherRules`. It refuses (`no_tool`, `tool_broken`,
  `tool_tier`), and rolls the risk with a seeded `Rng` (node, gather count, tool id, play time), so the client can't
  choose the outcome.
  - A break or a crumble returns `ok: true` with `mishap: 'tool_broke' | 'node_lost'`, so the change to the character
    is saved like any other result.
  - The world room's gather pace is now per node: `gatherPlan(...).seconds × 0.9` (it was a flat 0.9 s).
- **Wear beside the items.** Items are sealed, so `InventoryState.wear?: Record<itemId, { broken: boolean }>`
  holds the broken flag. Stage 7 adds current/max wear to the same entries.
  - `validateInventory` checks it: it must be an object (not an array), each entry `{ broken: boolean }`, ids ≤ 64
    characters.
  - Discarding an item drops its entry; loading drops entries for items no longer owned.
- **New action: `{ k: 'repair', item }`.** It must be within range of the anvil, the item must be owned and broken, and
  the coins are checked and taken on the server.
- **Slots.** `EQUIP_SLOTS` gains `tool_wood` and `tool_herb`; the pickaxe keeps `tool`. `TOOL_SLOT` maps a kind to its
  slot.
- **Backward tolerance (hard rule 7).** No `WORLD_PROTOCOL` bump.
  - An old save with a hatchet in `tool` still validates, and `normalizeEquipped` moves it to `tool_wood` on load.
  - An old client that equips into `tool` is redirected to the tool's own slot.
  - `repair` and `mishap` are optional additions; old clients never send the first and ignore the second.
  - Old clients ignore the new equipped keys.
- **Item data.** `ToolKind` gains `'herbalism'`; a tool's `EquipInfo.tool` gains an optional `maxTier`. Ten new
  blueprints (all family `tool`).

## 3. Left for later stages

- **Durability (stage 7):** tools only break on risky strokes for now. Wear from normal use, and broken weapons and
  armour, come with durability.
- **Proficiency branches (stage 4):** tool crafts train Smithing or Crafting as a whole, not a per-item branch yet.
- **Looks (stage 8):** the forge and character screen use a simple drawing for tools; the workshop's tool belt and
  3D tool models come with the screens stage. Tools in the hand still use the existing pickaxe/hatchet look.
- **Numbers (decision F3):** risks, times, repair costs and recipes are first values for the creative director to tune.

## 4. How to check it

`npm run typecheck && npm test && npm run build`. The new tests:

- `packages/crafting/test/tools.test.ts`: slots, the old-save move, tier from rarity, the tier 1 cap, wear validation.
- `packages/session/test/gather-tools.test.ts`: starter tools, refusals, risky strokes (both mishaps, seeded), herbs
  need a sickle, repairs, forging and crafting tools.
- `apps/server/test/tools.test.ts`: the per-node pace, a break reported as a mishap, a repair through the server.

In the game: open **I** to see the tool belt. Walk to a deeper vein on one of the paths and read the prompt. At the
anvil, open the **Tools** tab.
