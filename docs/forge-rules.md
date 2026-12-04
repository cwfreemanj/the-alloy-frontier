# The forge's rules: choosing what goes into a piece

**Status:** built, 4 Dec 2026. This is phase 2 of the design in PR 104 (`docs/forge-ingredients.md`, the creative
director's). **The anvil screen can't pick materials yet:** that's phase 3. Until then every piece is made from its
recipe as written, by these rules.

**The numbers are stand-ins for the creative director to set.** They are all in
[`packages/item-gen/src/slots.ts`](../packages/item-gen/src/slots.ts).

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

## 7. In the code and in saves

- **The forge request** has an optional `slots` (`{ core: 'starsteel' }`). A slot left out keeps the recipe's
  material. Requests without it work as before, so the protocol version is the same.
- **A piece records** its slots, item level and power in `forge`. Older pieces don't have them and keep their stats:
  a piece's stats are never worked out again. The balance version is now `balance-0.3`.

## 8. For the creative director to look at

- **Epic, legendary and mythic cores are no stronger than rare ones** while the cap is 30. Rarer shards, crystals and
  infusions still add more. Should a rarer core give something of its own until the cap rises?
- **The shares, the effects and their names** (`FAMILY_SHARE`, `CRYSTAL_EFFECT`, `INFUSION_EFFECT`).
- **Tools:** should a better core make a better pickaxe?
