# Frontier stage 8: screens and looks (first part)

Stage 8 of [frontier-systems.md](frontier-systems.md). This first part covers what the Sunday playtest asked for
([playtest-2026-11-29.md](playtest-2026-11-29.md)) and brings the game's copy of the forge's generator up to date.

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

## 2. Not in this part

These stay on the stage 8 checklist:

- **The visual proficiency tree:** the workshop's tree view in place of the list.
- **The Codex.**
- **The satchel.**
- **Item pictures in the HUD:** the HUD has no item slots today besides potions.

The tool belt is already in the game (stage 3).
