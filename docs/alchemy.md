# Alchemy: herbs in potions

**Status:** built, 4 Dec 2026. The last part (phase 5) of the ingredient design in PR 104 (`docs/forge-ingredients.md`, the
creative director's), which says: "a base and one or two herbs, each adding its effect. This uses herbs, honey and berries."
Choosing materials at the anvil and the workbench is in [forge-rules.md](forge-rules.md).

**The effects and numbers are stand-ins for the creative director to set.** They are in
[`packages/crafting/src/herbs.ts`](../packages/crafting/src/herbs.ts).

## 1. The rules

- **The base** is what the recipe asks for: Emberleaf for a Healing Salve or a Stamina Tonic, or a found recipe's own list. It
  decides what the potion does at once and its quality, as before.
- **One or two herbs** can go in as well, one of each for every potion. They don't change the quality.
- **A found recipe's own herbs work too,** up to two, and take up the room. Anyone who can brew the recipe gets them.
- **Rarer herbs need more Alchemy,** at the levels Smithing and Crafting ask for their materials: Uncommon 5, Rare 15, Epic 30,
  Legendary 50, Mythic 70.

| Herb | Rarity | What it adds |
| --- | --- | --- |
| Trail berries | Common | +20 stamina, at once |
| Mossbell | Common | +30 health a minute |
| Ash thistle | Common | +5% defense |
| Snow lichen | Common | +12 max stamina |
| Ironwood honey | Uncommon | +10 health at once, and the other herb lasts half as long again |
| Glowcap | Uncommon | +3% critical chance |
| Cinderbloom | Uncommon | +4% damage |
| Frostbloom | Rare | +10% defense |
| Duskroot | Rare | +8% damage, −6% defense |
| Starpetal | Epic | +6% critical chance |
| Heartvine | Legendary | +30 max health, +60 health a minute |
| Ether lotus | Mythic | +6% damage, +4% critical chance, +8% defense |

- **How long they last:** one minute from the poorest potion, two from a perfect one. Honey makes it half as long again, so
  three minutes at most. Careful brewing, Alchemy levels and better leaves all help, because they raise the quality.
- **One potion's herbs at a time.** The next potion with lasting herbs takes their place. A plain one, or one with only berries
  or honey, leaves them working.
- **Only effects the game already has:** health, stamina, defense, damage and critical hits. Rime trout isn't an herb here: it's
  for cooking, which isn't in the game yet.

## 2. In the game

- **In the bag,** a potion's card has "Add herbs" with the herbs you carry. Pick up to two and it says what they do.
- **A careful brew** has the added herbs on its chart, each pulling its own way.
- **Potions with different herbs are kept apart.** When you carry more than one kind, the card lists them. The one you click is
  what its key (5 or 6) and the Drink button use. When it runs out, the key goes on to the next best. This choice is kept in
  the browser, not on the character.
- **While herbs are working,** a strip over the skill bar says what they give and how long is left. The character screen's
  stats include them.
- **A herb's card** in the bag, and in the Codex once it's been found, says what it does in a potion. A potion's card in a
  trade or at the trading post says what its herbs do.

## 3. In the code

- **What a potion was brewed with** is on its lot, in `traits` by material id (`{ mossbell: 1, cinderbloom: 1 }`). Lots of
  potions merge only when those match. Potions from before have none.
- **It goes with the potion** when it's traded, listed at the trading post or dropped. A listing's name says it: "Healing Salve
  with mossbell ×2". Bram buys the plain ones first.
- **What's working** is on the character: `player.brew` (`herbs`, `until` in play time, and `of`, how long it was in all). The
  server keeps it for signed-in players, and `characterStats` adds it, so hits are worked out with it there. More time than
  any potion lasts is ignored.
- **Actions:** `brew` has an optional `herbs`, and `consume` an optional `mix` (the herbs' ids in order, joined with `+`, or
  empty for a plain one). Browsers and servers from before leave them out and brew and drink as they did, so the protocol
  version is the same.
- **Health over time** is added by the browser, which owns health.

## 4. Not done

- **New kinds of potion** and an alchemy table: there are still two, brewed from the bag.
- **Cooking,** and what rime trout does.
- **Crystals, infusions and shards in found recipes** are part of the base and add nothing of their own.

## 5. For the creative director

- The effects, the numbers and how long they last. Is there a herb that should do something else?
- Should the strong ones cost something, as Duskroot does?
- Should one potion's herbs take the place of another's, or work together?
