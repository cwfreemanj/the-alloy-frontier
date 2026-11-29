# Frontier stage 4: item branches

Stage 4 of [frontier-systems.md](frontier-systems.md). It builds on stage 3 (tools as items,
[PR #57](https://github.com/cwfreemanj/the-alloy-frontier/pull/57)), which builds on #56 and #55. Merge #55, #56,
#57, then this.

## 1. What you can do now

- **Item branches under each discipline.** Smithing, Crafting and Alchemy are now the disciplines. Under each sit
  the design's per-item branches (Long sword, Mace, Shield, Helm, Chest plate, Platelegs, Pickaxes, Wood axes; Capes,
  Rings, Necklaces, Sickles, Lashed tools; Potions, Elixirs). Each branch has its own level, 1 to 50.
- **Making an item trains its branch.** Forging, crafting at the workbench and brewing give branch XP beside the
  discipline XP they already gave, so a branch levels faster than its discipline:
  - Forging or crafting: the craft's discipline XP × 1.5 (a quick Iron Longsword: +30 Smithing XP and +45 Long sword).
  - Brewing: 9 branch XP per potion (Healing Salve trains Potions, Stamina Tonic trains Elixirs).
  - The XP to the next branch level is 40 + 22 × level (the design's curve): 62 to reach level 2, 146 in all for
    level 3, 896 in all for level 8.
  - A toast names the branch XP, and each new level, with the rarity it opens.
- **Found blueprints need both levels.** A found blueprint still needs its discipline level (as before), and now also
  its branch at the level for its rarity:

  | Rarity | Branch level |
  | --- | --- |
  | Common | none |
  | Uncommon | 3 |
  | Rare | 8 |
  | Epic | 15 |
  | Legendary | 25 |
  | Mythic | 35 |

  The standard patterns at the anvil and workbench are basics: everyone can make them at any branch level. A quick
  Iron Longsword four times takes Long sword to 3 (Uncommon swords); about twenty takes it to 8 (Rare).
  **Learning** a scroll is never gated, only making it.
- **On screen:**
  - The **Proficiencies** tab lists each discipline with its branches under it: a level bar, the level, and the next
    rarity it opens. Branches the game can't make yet are counted ("11 more branches come with new blueprints").
  - At the anvil and the workbench, a locked found blueprint shows what it needs ("Helm 3"), and every recipe shows
    "Trains Long sword (level 4)".
  - A scroll in the inventory shows both requirements ("Needs Smithing 13 and Long sword 8 (yours: 1)").
- **Naming (decision F1, still open):** the screens now say "Disciplines" for Smithing, Crafting and Alchemy, and
  "branches" for the per-item tracks, as the design proposes. Only the words on screen changed; the saved ids and the
  perk keys are the same, so going back is a text change.

## 2. How it fits the game we have (for Neal)

- **The rules live in `packages/session/src/branches.ts`:** `branchOf(blueprint)`, `addBranchXp`, `branchGate`.
  The branch table, curve and rarity levels come from `@alloy/frontier` (`BRANCHES`, `xpToNext.branch`, `RARITY`).
  - `world` depends on `game-rules`, so `game-rules` can't import `@alloy/frontier`; the mapping sits in `session`,
    which sees both.
  - A blueprint maps to a branch by its family, discipline and tool kind. `BlueprintDefinition.itemBranch` (optional)
    overrides it. The three lashed tools set it to `toolmaking`; stage 5's converted designs can set it too.
    `validPiece` checks it (a string of up to 32 characters).
- **The server decides.** `Session.forge` checks the gate before `executeForge` and refuses with
  `error: 'branch_too_low'`. A retry of a transaction already in the journal is not re-checked, so idempotent replays
  still return the original item. Branch XP is given only for a new forge, never for a duplicate.
- **Save: `progression.itemBranches?: Record<branchId, { level, xp }>`** (optional; old saves start every branch
  at 1).
  - `validItemBranches` in `game-rules` checks it on load: a plain object, at most 64 entries, ids of 1–32
    characters, level a whole number from 1 to 50, xp from 0 to 1,000,000.
  - Unknown ids are kept, so a newer build's branches survive an older one.
  - `ITEM_BRANCH_MAX` (50) is tested against the design's `MAX_LEVEL.branch`.
- **Protocol:** unchanged. The progression already travels with the character, and old clients ignore the new field.
  No `WORLD_PROTOCOL` bump.
- **For the directors:** characters who already learned an Uncommon or rarer found blueprint can't forge it again
  until the branch reaches its level. That is what the plan says ("old saves start every branch at 1"). If that feels
  harsh for testers, we can start a branch at the level of the rarest blueprint already learned for it.

## 3. Left for later stages

- **The rest of each branch's unlock list:** the second silhouette family (5), +1 attribute slot (10), the branch perk
  (12), masterwork variants (20) and the signature finish (30). Stage 4 builds the levels and the rarity gates; the
  per-branch perks need stage 5's designs to act on.
- **The discipline perks (D22)** are unchanged and keep working: a choice of two every 10 levels of Smithing, Crafting
  or Alchemy.
- **The visual proficiency tree** from the workshop comes with the screens stage (8).
- **Numbers (decision F3):** the XP scale, the per-brew XP and the rarity levels are first values to tune.

## 4. How to check it

`npm run typecheck && npm test && npm run build`. The new tests are in `packages/session/test/branches.test.ts`:
- the mapping of every craftable pattern;
- the curve and the cap at 50;
- XP from forging, the workbench and brewing (and none twice for a retry);
- the gate for Common, Rare and the discipline level together;
- save round-trips and refusals.

`apps/server/test/blueprints.test.ts` checks the gate and the XP through the world server. The browser test
"found blueprints" checks the lock tag, raising the branch, and forging.

In the game: open **I → Proficiencies** to see the branches. Forge a sword and watch Long sword rise. A found
Uncommon blueprint shows its branch lock at the anvil until the branch reaches 3.
