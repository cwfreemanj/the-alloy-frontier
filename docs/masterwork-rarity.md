# A Masterwork's rarity: the pattern and the core (a design to agree on, not built)

**Status (9 Dec 2026):** a design for the creative director (cwfreemanj, they/them) and the technical director (Neal) to
agree on before anything is built.

**Where it came from.** The creative director, 9 Dec, forging an epic breastplate pattern with all five material slots
filled. The forge estimated a rare piece, and their guess was that the core, a rare material, held it back. Their
question:

> Should we allow for a rarity of equipment to be crafted in masterwork at that tier that the blueprint is, or must
> they have the materials necessary to reach that tier of the blueprint in masterwork?

**Neither is what happens today:** see section 1. The open choices are in **Decisions** (section 5), each with a
recommendation. Section 6 is for whoever builds it: an agent, or the creative director's own Claude Code.

## 1. What happens today

### The roll

A Masterwork's rarity is one roll (`packages/item-gen/src/generate.ts:257-269`):

```
R = 0.45 × hammer score + 0.20 × materials' quality + 0.20 × mastery term + 0.15 × luck (+ the Masterwork Eye perk)
```

- **The hammer score:** the Masterwork puzzle's result, 0 to 1.
- **The materials' quality:** each material lot's own quality number, 0 to 1, averaged over what goes in. The flux and
  anything added beyond the recipe don't count.
- **The mastery term:** blacksmithing mastery on a curve. Mastery 20 gives 0.35, 40 gives 0.55, 100 gives 0.9.
- **Luck:** 0 to 1, rolled by the server.

**The cut-offs** (`packages/item-gen/src/rating.ts:31-38`): uncommon from 0.38, rare 0.58, epic 0.74, legendary 0.86,
mythic 0.95.

**Quick Forge** has its own roll, capped at uncommon.

### What doesn't count

- **The pattern's rarity.** An epic pattern rolls rarity exactly as an iron sword does.
- **The materials' rarity.** Only their quality counts. A rare core of quality 0.8 helps the roll exactly as an epic
  core of quality 0.8 does.

### What they do count for

- **The pattern's rarity:**
  - +5% power per rarity step (`PATTERN_SHARE`, `slots.ts:269`);
  - the smith's note;
  - materials up to two rarities above the pattern's own (`PATTERN_REACH`, `slots.ts:170`).
- **The core's rarity:** the item level the piece reaches (`CORE_TOP`, `slots.ts:255`): common 5, uncommon 15, rare 30,
  epic 50, and so on. Everything is capped at 30 for now (`ITEM_LEVEL_CAP`), so an epic core gives no more power than a
  rare one yet.

### What rarity gives a piece

- **Bonuses** (`RARITY_AFFIX_COUNT`, `rating.ts:53`): common none, uncommon 1, rare 1, epic 2, legendary 3, mythic 4.
  A mythic always gets Maker's Resonance.
- **Durability:** rarer pieces last longer.

### The forge's estimate

Before hammering, the estimate assumes a 75% hammering and average luck (`apps/web/src/ui/ForgePanel.ts`, `preview`).
For a smith of blacksmithing mastery 20:

| Materials' quality | Hammering | R | Rarity |
|---|---|---|---|
| 0.6 | 75% (the estimate) | 0.60 | rare |
| 0.8 | 75% (the estimate) | 0.64 | rare |
| 0.6 | 100% | 0.71 | rare |
| 0.8 | 100% | 0.75 | epic |

### So, today

- An epic pattern usually makes a rare piece. Epic needs a near-perfect hammering and good-quality materials, and
  legendary is mostly luck.
- A standard ironglass sword can come out just as rare. A found pattern's rarity isn't what its piece becomes.
- The forge's hand ([forge-hand.md](forge-hand.md), #152) makes finer patterns a little harder to hammer. Under
  today's rule that pushes their rarity down further.

## 2. What it should do

1. **A blueprint's rarity should mean something.** An epic pattern, made well, makes an epic piece. Finding one should
   feel like finding epic gear.
2. **Materials should matter.** A better core makes rarer gear. That gives players a reason to gather, trade and
   travel, and it's what the creative director expected.
3. **Skill should still matter.** A great forge beats an average one, and a poor one costs something.
4. **It should read on the forge screen** before any material is spent.
5. **It stays server-owned.** The server rolls the piece, as now (`rollSeed`).

## 3. The proposal (recommended)

**A piece is as rare as the lesser of its pattern and its core. The forge then moves it one step either way.**

### The target

- **A found pattern:** the lower of the pattern's rarity and the core material's rarity.
- **A standard blueprint** (it has no pattern rarity): its core's rarity alone.

### The step

Today's roll `R` measures how the forge went:

| R | The forge was | The piece |
|---|---|---|
| below 0.45 | poor | one step below the target |
| 0.45 to 0.78 | as planned | the target |
| 0.78 and up | great | one step above the target |

- **What a great forge takes** at mastery 20: a perfect hammering, good materials (quality 0.8), and some luck. At
  mastery 40 and up, a perfect hammering with good materials is enough, at average luck.
- **What a poor forge is:** a hammering below about 45%, or very poor materials.
- The result never goes below common or above mythic.

### Quick Forge

Quick Forge is unchanged: its own roll, capped at uncommon.

### Examples

| Pattern | Core | Poor forge | Most forges | Great forge |
|---|---|---|---|---|
| Epic | epic | rare | **epic** | legendary |
| Epic | rare (the creative director's case) | uncommon | **rare** | epic |
| Legendary | epic | rare | **epic** | legendary |
| Legendary | legendary | epic | **legendary** | mythic |
| Standard ironglass sword | iron ore (common) | common | **common** | uncommon |
| Standard sword | a rare metal core | uncommon | **rare** | epic |

### On the forge screen

The estimate shows the band and what limits it. For example:
- "Epic. A poor forge: rare. A great one: legendary."
- "The core is rare: with an epic core, this pattern makes epic."

## 4. What changes for players

- **Epic and legendary patterns become reliable.** With a core of the same rarity, a good Masterwork makes that
  rarity.
- **Standard gear follows its core.** Iron and ironglass gear has iron cores, so it's common by default and
  uncommon at best. Today a great Masterwork of it can come out epic.
  - Rare and better standard gear needs a better core: Smithing 15 for rare materials, 30 for epic.
  - This is the biggest change here, and it's a decision (section 5, item 2).
- **Items already made don't change:** each is sealed with its rarity.
- **The core's rarity matters even under the level cap.** An epic core makes a piece epic (more bonuses, longer
  life) even while the cap keeps it no stronger than a rare one.
- **It fits the forge's hand.** Hammering only moves a piece one step, so bigger boards for finer pieces no longer drag
  their rarity down.
- **It fits the creative director's other idea,** a base item or two at each tier with the specialised pieces left to
  blueprints. Base items get their rarity from what they're made of; patterns set the rest.

## 5. Decisions

1. **The rule:**
   - **pattern and core**, as in section 3 (recommended);
   - **pattern only**: the target is the pattern's rarity, and the core doesn't count;
   - **keep today's roll.**
2. **Standard blueprints:**
   - **their core alone** (recommended): consistent, and it makes materials matter;
   - **today's roll, kept for them only**: standard gear can still come out epic from iron.
     - Then an uncommon found pattern can make a less rare piece than a standard sword, which reads oddly.
3. **The step cut-offs:** 0.45 and 0.78 to start, tuned in play.
4. **Quick Forge:** unchanged (recommended).
5. **The band on the forge screen** (recommended).

## 6. Building it, once agreed

Notes for whoever builds it.

**Where:**
- **`packages/item-gen/src/rating.ts`:** two pure helpers beside `rarityFromScore`.
  - `rarityTarget(found, patternRarity, coreRarity)` returns the target from section 3.
  - `masterworkRarity(target, R)` returns the target moved by the step. The cut-offs live in one exported constant,
    `MASTERWORK_STEPS = { poor: 0.45, great: 0.78 }`.
- **`packages/item-gen/src/generate.ts:262-263`:** keep `R` as it is computed now, and set
  `rarity = masterworkRarity(rarityTarget(…), R)`.
  - **The pattern's rarity:** `input.patternRarity`. `packages/crafting/src/forge.ts` passes it with the slots.
  - **The core:** the filled slot `core` in `input.slots`; its rarity is `RARITY_ORDER[slotMaterial(id).tier]`.
  - **Whether it's found:** `isFoundPattern(bp.id)`.
  - **A blueprint without a pattern** (`patternOf(bp)` null): use the rarity of its first recipe material, or keep
    today's roll for it. Check which blueprints this covers.
- **The estimate:** `input.forecast` already rolls luck at 0.5, so the estimate shows the target. The forge screen
  (`ForgePanel.ts`, its forecast card) adds the band and the core's limit, using the same two helpers.

**What doesn't change:**
- **No save or protocol change:** pieces are sealed with their rarity, and the rule applies only to new forges.
- **The server** keeps rolling with `rollSeed`, as now.

**Tests:**
- A new `packages/item-gen/test/masterwork-rarity.test.ts`:
  - the table in section 3 (pattern, core, poor / as planned / great);
  - standard blueprints;
  - Quick Forge unchanged;
  - the estimate showing the target.
- About seven test files mention rarity today: `crafting.test.ts`, `item-gen.test.ts`, `tools.test.ts`,
  `gather-tools.test.ts`, `orla-standing.test.ts`, and the session and server pocket tests. Most are about found
  patterns' own rarity, not a forged piece's. Any that expects a standard Masterwork to reach rare or better needs a
  better core in its recipe, or a new expectation.

**Docs:** `forge-rules.md` section 4 gains the rule, and this page's status becomes "built".

**Order:** build it on top of the forge's hand (#152), or after it merges, since both touch `ForgePanel.ts`.

**Size:** about half a day, with tests and the forge screen line.
