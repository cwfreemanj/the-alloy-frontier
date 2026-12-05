# The menus

How the character screens (I) are laid out since the menu pass of 4 Dec 2026, and the rules they follow. It replaces the
layouts described in [character-screens.md](character-screens.md) and [frontier-stage-8.md](frontier-stage-8.md). What the
screens do hasn't changed, only how they show it.

The request: fewer words and more pictures, boxes that stand out from their frames, a smaller panel for the chosen item,
fewer sections to scroll through, and a proficiency screen that isn't a mess.

## Rules for every menu

1. **Show the least that tells things apart: a picture, a number, a coloured edge.** Sentences go in a tooltip (`tip` in
   `Tip.ts`). Every tooltip also opens from the keyboard.
2. **Three steps of brightness.** A dark well, lighter tiles on it, a plain panel around both. A box never has the same
   ground as its frame.
3. **A colour means one thing.** Rarity is on edges. Ember is what's chosen or lit. Green is better and red is worse.
4. **Categories instead of sections.** If a screen would need scrolling past one kind of thing to reach another, give it
   buttons to show one kind at a time.
5. **One place for details.** Whatever is chosen opens in the same panel, on the right (`DetailCard.ts`).
6. **The main screens fit the window.** Only a long list scrolls, inside its own box. Checked at 1100 × 680, 1366 × 768,
   1920 × 1080 and 2560 × 1440.

## The look

Neal's picture of the Proficiencies screen (4 Dec 2026) sets it: a dark smithy behind, thin gold lines, carved capitals and
ember light.

- **Letters** (`apps/web/src/ui/fonts`): Cinzel (`--caps`) for headings, always in capitals and spread out. Crimson Pro
  (`--display`) for names and levels. The plain system font for small words and numbers in tables.
- **The hall** behind the window is one picture, `img/forge-hall.webp`, drawn from the game's own anvil, hearth, rack,
  trough and chest. `node tools/menu-hall/render.mjs` makes it again (with `npm run dev` running).
- **Glass and plates.** Panels that hold a few rows are glass over the hall (Proficiencies). Panels full of tiles are solid,
  so the tiles stand out (the bag, the Codex).
- **Headings** have an icon over a thin rule with a lozenge on it (`.cs-h`).
- **What's chosen** glows: an ember ground, a light gold edge and a soft light round it.

## The screens

| Screen | Left | Middle | Right |
|---|---|---|---|
| Character | equipment around the live model, hands and tools below | | attributes, stats, records |
| Inventory | the bag: All, Weapons, Armor, Tools, Materials, Potions, Blueprints | | the chosen thing |
| Proficiencies | the three disciplines, each with its gathering under it; weapon masteries | the chosen discipline's tree | its perks and titles, or the chosen branch's path |
| Skills | the skill bar and the weapon's skills | | attacks |
| Codex | Resources, Blueprints, Bestiary | | the chosen entry |

- **The bag.**
  - A tile shows the picture, the rating or how many, a tick on what's worn, an arrow on what's better than that, and a
    line for wear.
  - Double-click gear to wear it or take it off.
- **The tree.**
  - It's made of light and stands in the hall, rooted in the gathering its discipline grows from.
  - The trunk is the discipline, brightest up to its level. Each bough carries item branches, shown as the item, with a
    level and a ring of progress. Boughs with something trained on them are brighter.
  - The crown on the trunk is the title after the last perk. All the titles are in the list on the right.
  - Perks are the pairs of icons beside the trunk. The one to choose now pulses.
  - Branches and perks that aren't in the game yet are shadows.
  - Levels are spread out on the trunk so the early choices have room. They aren't to scale.
- **The Codex.**
  - Resources are on shelves by what they're for at the anvil, found ones first, with a blank for each still to find.
  - The Bestiary is by place, with a portrait of each enemy you've beaten, what it's weak to, its attacks and its drops.

## Code (`apps/web/src/ui`)

- `CharacterWindow.ts`: the window, its tabs, and the Character and Skills screens.
- `InventoryScreen.ts`, `ProficiencyScreen.ts` (with `ProficiencyTree.ts` and `ItemPath.ts`), `Codex.ts`: one each.
- `DetailCard.ts`: the details panel. `Tip.ts`: tooltips. `ItemThumbs.ts`: pictures, now of enemies too.
- `menus.css`: all the styles above, loaded after `styles.css`.

## Not done

- The forge, the workbench, Bram's shop and trading keep their layouts. Their material tiles have the new contrast.
- Enemies on the three paths borrow the Scavenger's and the Warden's models until they have their own, so their portraits
  look alike too.
