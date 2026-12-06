# Frontier stage 8: screens and looks

Stage 8 of [frontier-systems.md](frontier-systems.md):
- what the Sunday playtest asked for ([playtest-2026-11-29.md](playtest-2026-11-29.md));
- the game's copy of the forge's generator, brought up to date;
- the Model Workshop's drawn proficiency tree and Codex.

## 1. What's in it

### Item pictures from the forge

The inventory's tiles, the character screen's slots and an item's details now show the item's own forge model,
wherever its blueprint has a Model Workshop look.

- **The same model you wear or hold:** the same seed (the blueprint), rarity, shape and material blend.
- **Lit like the forge:** a studio room's reflections and a warm key light.
- **One small picture per look** (192 px), drawn once and reused by every slot. They're drawn one at a time, so
  opening a full bag doesn't stall the game.
- **The flat drawing is shown first** and stays for items with no look, and wherever WebGL isn't available.
- **Framing:** long items (blades, hafts) are turned across the picture, and everything is seen a little from above.

Code: `apps/web/src/ui/ItemThumbs.ts` (`drawItem`, `itemPicture`), used by `CharacterWindow.ts`.

### Found suits

Blueprints found on the new paths can now be **pauldrons, gauntlets and sabatons**. Before, found Smithing designs
stopped at helms, chest plates and platelegs. They're built on the game's iron patterns (ironglass ones from depth 2),
with their own slots and looks. Code: `GAME_BRANCHES` and `BASE_FOR` in `packages/frontier/src/found.ts`.

### The forge's generator, up to date

`apps/web/src/world/workshop/equipment.js` is now byte-for-byte the Model Workshop artifact's `equipment.js` (sha256
`1cd2818c…`, checked against the artifact's own file list on 2 Dec). It adds:

- the sickle's model and stats;
- relic crystal-tech;
- the resonance trait.

Every existing type gives exactly the same recipe as before: 1,188 seeds were compared across all types, three
rarities and three blends, with no differences. So nothing already in the game changes look.

`core.js` and `body.js` were already identical to the forge's.

### The drawn proficiency tree

*Redrawn on 4 Dec 2026: see [menus.md](menus.md).*

The Proficiencies screen opens with the Model Workshop's drawn tree (its `treeSvg`), fed by the game's own
progression. The lists stay underneath it. There's a card for each discipline (Smithing, Crafting, Alchemy) with its
level and progress ring.

- **The trunk** is the discipline, lit up to its level, with its crest at the top.
- **The root** below it is the gathering proficiency it grows from (Mining, Woodcutting, Herbalism).
- **The limbs** are its item branches: the ones the game can make, and any trained.
  - Each node shows the branch's level, with a ring of progress.
  - It's coloured by the rarest designs that level opens (Uncommon at 3, Rare at 8 and so on).
  - Clicking one says what it opens next.
- **The diamonds** are the perk choices, every 10 levels. A lit one pulses; clicking it chooses that perk, the same
  as the list's button. Perks still to come are greyed.
- **The rings** are the titles (25, 50). They're named under the tree.

Code: `apps/web/src/ui/ProficiencyTree.ts`, used by `CharacterWindow.ts`.

### The Codex

*Its layout changed on 4 Dec 2026: see [menus.md](menus.md).*

The character screen has a new **Codex** tab (after Skills; Q and E reach it too), with three pages:

- **Resources:** all 108 materials, the ones found first. A material is named once you've gathered or held it, with
  its kind, description and how much you've gathered. The rest show "???" and their rarity.
- **Blueprints:**
  - found blueprints you've learned;
  - those being learned, and how far ("Made 1 of 3 times");
  - how many scrolls you carry;
  - the standard patterns.
- **Bestiary:** every enemy, named once you've defeated one, with how many, its health and its attacks.

The gathered counts are new on the character: `stats.gathered` (material → units).
- **When it's added to:** on each gather, by the session's own `gather` action, so the server keeps it for
  signed-in characters.
- **What a save may hold:** missing, or at most 500 ids, each a whole number from 0 (`validGathered` in
  `@alloy/save`).
- Older saves have none, so their Codex shows only what they hold. Defeats come from the existing `stats.kills`.

Code: `apps/web/src/ui/Codex.ts`.

### The satchel

The workshop's satchel (materials, scrolls and items) is the game's Inventory tab, which already has all three. It
now shows item pictures from the forge too. Nothing else was needed.

## 2. Not in stage 8

- **Item pictures in the HUD:** the HUD has no item slots besides potions.
- **A key for the Codex:** it's a tab of the character screen (I, then the Codex tab, or Q and E). The workshop's K
  can be added if wanted.
