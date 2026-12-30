# The menus

How the menus are laid out since the menu pass of 4 Dec 2026, and the rules they follow: the character screens (I), Orla's
forge, the workbench, Bram's shop with the trading post, and the windows over the world (a trade, the contract board, the
guild and friends). It replaces the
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
5. **One place for details, and for acting on them.** Whatever is chosen opens in the same panel, on the right
   (`DetailCard.ts`). The button that uses it (Equip, Forge, Craft, Buy, Sell, Repair) is always at that panel's foot.
6. **The main screens fit the window.** Only a long list scrolls, inside its own box. Checked at 1100 × 680, 1366 × 768,
   1920 × 1080 and 2560 × 1440.
7. **Text is big enough to read, and the player can make it bigger.** A px in a style sheet is a design pixel, which grows
   with the window and the text size: no text under 12px, and see [text-size.md](text-size.md) before writing a rule for
   small windows.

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
| Skills | the eight weapons; the chosen one's skill bar, skills and habits | | attacks |
| Codex | Resources, Blueprints, Bestiary | | the chosen entry |
| Forge: Quick, Masterwork | what can be made, one kind at a time, or your materials | the piece, its parts and flux, and the Masterwork's step | what it will be, against what you wear; **Forge** |
| Forge: Repairs | what's worn down, with what mending costs | | the chosen piece; **Repair** |
| Workbench | recipes, one kind at a time, or your materials | the piece and its parts | what it will be, against what you wear; **Craft**, **Cut carefully** |
| Shop: Buy, Sell, Blueprints | tiles with a price | | the chosen thing; how many; **Buy** or **Sell** |
| Shop: Trading post | Find, Sell, My listings | | the chosen thing; **Buy**, **List** or **Take down** |
| Trade window | your bag | what you get, what you give | the chosen thing; **Put it in** |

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

- **The forge and the workbench.**
  - A recipe is a row: picture, name, its materials as small pictures with how many it takes (outlined red if you're
    short), and a tick if you can make it now or a padlock with the level it needs. The rest is in its tooltip.
  - What it will be shows before you have the makings, as if what's missing were there at middling quality.
  - A part opens what can go in it, in the place of the Masterwork's choices. Flux is one of the parts.
  - "How it adds up" and "In other hands" are folded under the result.
  - **The materials drawer is gone.** It repeated the bag and took a third of the list. Each recipe and part now says what
    you carry, and the box over the list shows everything you carry in the list's place (the creative director asked on
    3 Dec for a way to see it at every station).
  - Orla's advice shows until a smith has made two things. After that it's behind the "i" over the anvil, unless it's
    switched on there.
- **The stations' look** (Neal's picture of the Masterwork's first step, 6 Dec 2026; `station-look.css`,
  `ForgeStage.ts`). The anvil, the workbench and Bram's shop with the trading post and the guild chest share it, and so
  do the windows over the world (below) since 6 Dec.
  - Panels in thin gold with carved corners. Headings in carved capitals on a gold rule with a lozenge ("Forging
    materials", the step's choice: "Edge profile", "Plate layout"...). Big framed cards for the choices, the chosen one
    lit in ember, and a big ember button at the card's foot (Forge, Craft, Buy, Sell, Repair).
  - At the anvil and the workbench, the piece stands in the middle, live in 3D: the game's own model of it (`gearLook`,
    with the materials chosen), over a stone pedestal with a rune ring behind it. It sways a little and turns when
    dragged. The pedestal, the ring, the rays and the sparks are CSS; only the piece is drawn in 3D, by one small
    renderer the stations share for the page's lifetime (as the item pictures share one), lent to each station that
    opens and put away when it closes. A renderer made and dropped with each screen would never be freed: three.js
    leaves listeners on the gear's shared materials and textures that hold on to it.
  - The light follows the steps: gold to choose; the heat's own colour to heat and hammer, with the metal glowing (dull
    red, cherry, bright yellow); the finish's cool light to quench (oil amber, water blue, air pale); the piece's rarity
    when it's made, with its name on a plate before the pedestal ("Forged", "Made"). The workbench has no steps: gold,
    then the rarity.
  - Each of the forge's steps has its work under the piece. Heat: a bar from dull to bright over the three heats.
    Hammering: the stress grid as hot metal (cold steel where it's worked out), the stage shrinking to make room.
    Finish: the three finishes.
  - Quick has a band where the steps would be; Repairs, the shop and the trading post have the same panels and card.
  - From Begin forging until the piece is made, the stage keeps the piece as it was when the Masterwork began: the
    preview's rarity follows the hammering, and each rarity is a new model.
  - It holds still on the low graphics preset and with reduced motion, and draws only when something changes, and at
    most 30 times a second while it sways.
- **The shop.**
  - Goods that come with the next standing are grey, with a padlock, under the ones on sale now.
  - On Sell, the plainest things come first, and once something is sold the next is chosen, so a bagful goes with one
    button.
  - The standing with Bram is in the bar. What it does is in its tooltip.
- **The trade window** lies over the world instead of covering it, so the chat stays in view. Offers are rows with names
  and not tiles, so what's agreed to is read and not guessed at.
- **Windows over the world** (`overWindow` in `Station.ts`): a trade, the contract board, the guild and friends lie over
  the world, so the chat stays in view, in the stations' look: the frame with carved corners, a bar with the name in gold
  and how it works behind the "i", panels, cards and the big ember button. Begun on 4 Dec in the forge's earlier look,
  finished on 6 Dec in this one.
  - **The contract board:** today's three contracts and the week's one side by side, each a framed notice: what it asks
    for with a picture of it, how far along it is, what it pays, and its button (Take, Turn in, and a bin to give it
    back). The week's is lit in ember; one ready to turn in is outlined green. Diamonds in the bar: how many are held, of
    three.
  - **The guild:** the message of the day and the members (online first) on the left, with Invite at the foot for the
    leader and officers; on the right the chosen member, what their rank can do, and what you can do about them. You're
    chosen to begin with, with Leave there. The grave ones (disband, hand over, remove, leave) ask first, in place of the
    buttons.
  - **Friends:** online first, each with Whisper (when online) and Remove, which asks first; add one by name at the foot.
  - **Records** (`/records`, [leaderboard.md](leaderboard.md), 9 Dec): the ten boards as buttons on the left, with your
    place on each; the chosen board's top ten on the right, your row lit; and your place at the foot, wherever it is.
  - What's typed in their boxes stays when they redraw on their own, when a member comes online or the other trader
    changes their offer (`Fields.ts`).

## Code (`apps/web/src/ui`)

- `CharacterWindow.ts`: the window, its tabs, and the Character screen.
- `SkillsScreen.ts`: the Skills screen ([weapon-skills.md](weapon-skills.md)).
- `InventoryScreen.ts`, `ProficiencyScreen.ts` (with `ProficiencyTree.ts` and `ItemPath.ts`), `Codex.ts`: one each.
- `DetailCard.ts`: the details panel. `Tip.ts`: tooltips. `ItemThumbs.ts`: pictures, now of enemies too.
- `ForgePanel.ts` and `WorkbenchPanel.ts` (both with `SlotPicker.ts` and `SlotWords.ts`, and `CutPuzzle.ts` for the bench), `Merchant.ts`, `TradingPost.ts`,
  `Trade.ts`: the stations, one each.
- `ContractBoard.ts`, `Guild.ts`, `Friends.ts`, `Records.ts` (and `Trade.ts`): the windows over the world. `Fields.ts`: their boxes,
  which keep what's typed through a redraw.
- Shared by all of them:
  - `Station.ts`: the bar over a station, the frame of a window over the world, and the headings on a gold rule.
  - `Tiles.ts`: the tile, the bar of kinds, the shelf, and the well that remembers how far it was scrolled.
  - `GearDetails.ts`: what an item, material or blueprint is, for the panel and for tooltips.
  - `RecipeList.ts`: the recipe rows. `MaterialsGrid.ts`: everything carried, on shelves by kind.
- `menus.css`: the character screens, and the tiles and panels everything uses. `stations.css`: the stations. Both are
  loaded after `styles.css`.
- `station-look.css`: the stations' look, every rule under `.station` and the forge's own parts (steps, heat, hammering)
  under `.forge-screen`, loaded after `stations.css`. `ForgeStage.ts`: the piece in 3D over the pedestal, at the anvil
  and the workbench. `forgeStageLook.ts`: its light at each step.

## Not done

- The dialogs, the player box and the pause menu keep their older look.
- None of it has been tried on a phone or with touch.
- Enemies on the three paths borrow the Scavenger's and the Warden's models until they have their own, so their portraits
  look alike too.
