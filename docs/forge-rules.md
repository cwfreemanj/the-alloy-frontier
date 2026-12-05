# The forge's rules: choosing what goes into a piece

**Status:** built, 4 Dec 2026. These are phases 2 (the rules), 3 (the anvil screen and the looks) and 4 (what makes found
blueprints special) of the design in PR 104 (`docs/forge-ingredients.md`, the creative director's). Phase 5, the
workbench and alchemy, is not started.

**The numbers are stand-ins for the creative director to set.** They are in
[`packages/item-gen/src/slots.ts`](../packages/item-gen/src/slots.ts), and the set bonuses in
[`packages/session/src/sets.ts`](../packages/session/src/sets.ts).

## 1. What was agreed

Neal said yes to building this on 4 Dec, with three changes to the design:

| Change | Why |
| --- | --- |
| **Nothing forged counts as more than item level 30 for now** (`ITEM_LEVEL_CAP`) | The strongest path enemies are level 28, or 31 with the area bonus. Level 70 gear would flatten everything. Raise it when tougher areas exist. |
| **Ironglass gear is never weaker than it was** | Under the design alone, an ironglass chestplate would have dropped to about what an iron one gives. |
| **Mythic materials need an epic pattern** | This is the design's own rule of two rarities above the pattern; its text said rare in one place. |

## 2. Slots

- **Every weapon, shield and piece of armor made at the anvil has slots.** They are read from its recipe, so the
  standard patterns and found blueprints both have them, with no new data in saves.
- **The slots:**

| Slot | Takes | When |
| --- | --- | --- |
| **Core** | A metal or a timber | Always |
| **Frame** | A metal or a timber | When the recipe has a second one (a grip or a haft) |
| **Shards, crystal, infusion** | Its own kind | Optional, unless the recipe uses one |

- **A slot the recipe fills can be swapped but not emptied.** Otherwise an ironglass chestplate without its glass
  would be a cheap iron one.
- **Added materials** take 1, or 2 on a big piece (a core of 4 or more).
- **Hide grips** on found weapons are used as written.
- **Flux** is still the buffer. It can go in the infusion slot too, where it adds nothing.
- **No slots yet:** tools, because nobody has decided what a better core gives a pickaxe, and everything made at the
  workbench or brewed (design section 8).

## 3. What may go where

- **The smith's level,** by the material's rarity: Uncommon 5, Rare 15, Epic 30, Legendary 50, Mythic 70.
- **The pattern's rarity:** a pattern takes materials up to two rarities above its own, in every slot. The standard
  patterns are common, so they take up to rare. Legendary needs a rare pattern and mythic an epic one.
- **A blueprint's own recipe always works as written.** Players can make today's blueprints at the levels they ask
  for now, and that hasn't changed.

## 4. How strong it is

1. **Item level** = the smith's level, held to what the core reaches: Common 5, Uncommon 15, Rare 30, and 30 for
   everything rarer while the cap stands.
2. **Power** = the family's share × `20 + 1.5·L + 0.015·L²`. A found pattern's share is 5% better per rarity.
3. **The old skill formula is the floor.** A piece gets whichever is more, so nothing is weaker than before: not
   ironglass armour, and not plain iron in a master's hands.
4. **Material quality, flux, the forge score, specialization, finish, rarity and perks** work as they did. Only the
   recipe's slots count for quality: a poor added shard doesn't drag the piece down.

| Chestplate | Before | Now |
| --- | --- | --- |
| Iron, Smithing 3 | 20 | 20 |
| Ashbone composite, Smithing 15 | 24 | 36 |
| Starsteel, Smithing 30 | 28 | 61 |
| Aurorium gold, Smithing 70 | 34 | 61 (the cap) |

Average quality, quick forge, no extra flux. "Before" is the iron chestplate's 18 base at that level: the core made
no difference.

## 5. What the other materials add

Each adds one small effect, listed on the piece. Rarer is stronger: ×1.25 uncommon, 1.55 rare, 1.9 epic,
2.3 legendary, 2.8 mythic. Common ones add 1 damage or defense.

| Slot | On a weapon | On armor |
| --- | --- | --- |
| **Shards** | Critical chance | Defense |
| **Crystal** | By its main trait, with the workshop's names (Emberblood, Clarity, Ironskin…): damage, critical chance, stagger, speed or stamina cost | Defense, health or stamina |
| **Infusion** | By its element (fire, frost, storm, living, light, void): the same stats, a little less | The same |
| **Frame** | Metal for timber: +4% stagger, −2% speed (and the reverse). Each rarity: −1% stamina cost | Each rarity: +2 max stamina |

**These are only stats the game already has.** The design also named thorns, piercing, and fire or frost damage.
Those need new combat rules, so nothing here promises them.

## 6. The server rolls the piece

- **Before:** a piece's rarity and affixes came from a seed a browser could work out. With free choice of materials, a
  player could have tried combinations until a good roll came up.
- **Now:** for signed-in players the world server draws a new random seed for each piece. The browser only sends the
  pattern and the materials. Guests are unchanged: their browser is their own authority.
- **This differs from the design,** which kept a secret per character. A fresh random seed is as hard to predict, and
  there's nothing to store or leak.
- **The anvil and the workbench show a middling roll,** without the affixes the roll adds.

## 7. The anvil screen

The screen's layout is in [menus.md](menus.md).

- **Under the picture, one card per part:** what's in it, and how many you carry of how many it takes. What it adds is in
  its tooltip and in the result. Parts the recipe leaves empty say "Optional".
- **Clicking a part shows the materials you carry that fit it,** the best you can use first. A core says the damage or
  defense it would give, and the others say what they add.
- **What you can't use yet is greyed, with the reason:** "Needs Smithing 30", "Needs an uncommon pattern or better",
  "Needs 3".
- **"Back to the recipe"** undoes every change. Forging another keeps the same materials.
- **Both modes have it.** In Masterwork, the materials are chosen in step 1 and can't change after that.

## 8. Looks and names

- **A piece made as written keeps the designer's look.** Change or add a material and the forge draws the piece with it,
  keeping the rest of the blueprint's blend and its proportions. The frame isn't drawn from its own material, because
  the workshop's generator has no part for it.
- **Other players see it too.** A look's short code has a fourth part for the swapped materials
  (`long_sword:leaf:emberhold_smithy:starsteel,,ember_opal,`). The design had a separate field; one code means every
  place that already carries a look works (worn gear, dropped items, the player box). Browsers from before ignore it.
- **A standard piece is named for its core:** an iron longsword made of starsteel is a "Starsteel Longsword". Found
  patterns keep their names.
- **Most shards barely show** on a sword at the size of an item picture. Metals and infusions are easy to tell apart.

## 9. What makes a found blueprint special

This applies to found weapons, shields and armor. Tools, the workbench and brewing have none of it yet.

- **It takes rarer materials** than a standard pattern: up to two rarities above its own (section 3).
- **It's stronger:** 5% per rarity (section 4).
- **A smith's note** (uncommon and rarer): one small effect on every piece made from it, whatever goes in. It comes from
  the blueprint's id, so the same blueprint always has the same note, and blueprints players already have get one too.
- **To the letter:** +5% damage or defense when it's made exactly as written, with nothing swapped or added. So a better
  core has to be worth more than that.
- **The paths now drop patterns for the newer weapons:** short swords, greatswords, daggers, axes, staves and bows. Only
  the standard patterns had them before. The first slice's areas still drop swords, maces, shields and armor.

Scrolls, the anvil's list and Bram's offers say all of this in a line.

### Sets

- **Wearing 2, 4 or 6 different pieces of one set gives a bonus each time.** Two rings of a set count as one piece, and a
  broken piece doesn't count.
- **There are 13 sets,** one for each first-slice area and three for each path. Each grows in one of four ways:

| Kind | 2 worn | 4 worn | 6 worn |
| --- | --- | --- | --- |
| Guard | +5% defense | +20 max health | +7% defense |
| Vigor | +15 max health | +5% defense | +25 max health |
| Drive | +12 max stamina | +4% damage | +18 max stamina |
| Edge | +3% damage | +2% critical chance | +5% damage |

  Epic sets give 1.25 times as much and legendary ones 1.5 times.
- **Every set can now be completed as far as it says.**
  - The Emberhold Watch said 4 pieces but only its helmet and shield were ever found, and the Foundry Core never had its
    helmet. All four can drop now.
  - The three Regalia sets counted hats, robes and leather, which the game can't make. They count their cape and ring
    until the workbench has the rest, so they only have the 2-piece step.
- **A piece records its set when it's made.** One made before this still counts for a character who has its blueprint.
- **The server works the bonuses out** for signed-in players, with the same code as the character screen.

## 10. In the code and in saves

- **The forge request** has an optional `slots` (`{ core: 'starsteel' }`). A slot left out keeps the recipe's
  material. Requests without it work as before, so the protocol version is the same.
- **A piece records** its slots, item level, power and set in `forge`. Older pieces don't have them and keep their stats:
  a piece's stats are never worked out again. The balance version is now `balance-0.3`.

## 11. For the creative director to look at

- **Epic, legendary and mythic cores are no stronger than rare ones** while the cap is 30. Rarer shards, crystals and
  infusions still add more. Should a rarer core give something of its own until the cap rises?
- **The shares, the effects and their names** (`FAMILY_SHARE`, `CRYSTAL_EFFECT`, `INFUSION_EFFECT`).
- **Tools:** should a better core make a better pickaxe?
- **Looks:** should shards show more? Should a frame be drawn in its own material? Both are the workshop generator's.
- **Names:** is "Starsteel Longsword" right for an iron pattern made of starsteel? And "Smith's note" and "To the letter"?
- **Sets:** which kind each set is, and the bonuses. A set could also have its own special bonus instead of these.
- **How often set pieces drop:** 1 in 20 finds of armor in the first areas and about 1 in 17 of all finds on the paths, so a
  full set takes a long time.
