# Choosing what goes into each piece (design, for review)

**Status:** PROPOSED, 3 Dec 2026. Nothing here is built yet. It's for the creative director and Neal to agree
before any code. Each decision has a recommendation; section 10 lists what's still open.

**The idea:** at the anvil, a player picks a pattern, then picks which materials go into it. The pattern sets what
the piece is. The materials set how strong it is, how it looks and what traits it has. Every metal, shard, crystal
and infusion the player can find becomes something they can make with.

**Neal's review asked for six things**, each answered below: stats from the game's rules, not the forge's (§3);
the 28 Nov materials rule (§3); optional slots, and where ironwood and flux fit (§2); what makes found blueprints
special (§4); the 20 resources the renderer can't draw (§5); and the server doing the rolls (§6). His correction
stands: path blueprints and brews already use 103 of the 108 materials. The real gap is that many can't be found,
so that comes first (§1).

---

## 1. First: make every material findable (phase 0)

### What's wrong

- **All 82 forge resources already belong to an area.** Each is in an area's palette: Ashfall Rift, Rimeglass
  Hollow or Thornveil Deepwood (`BIOMES[].palette`).
- **But the area planner picks materials at random.** `planFrontier` places 108 nodes, choosing each node's
  material by a seeded rarity roll (`materialOfRarity`). Some palette entries never come up.
- **23 materials have no node, patch, drop or container anywhere.** Five more are sold only by Bram, and only once
  a player's standing with him is Known or higher. That's Neal's 28.
- **In a simulation of 7,200 path blueprints,** 59% need a material that can't be found at all, and 66% need one
  that can't be found or is Bram-only. That's close to Neal's 69%.

### The fix: no new area needed

- **Rule:** every material in an area's palette, and every herb, fibre and food on its gather list, gets at least
  one place in that area.
- **How:** after the random plan, the planner adds a small vein for each material that has none:
  - two nodes, or one for epic and above;
  - guarded from epic up, as rare veins already are;
  - in the zone that suits its rarity: common in zone 1; uncommon and rare in zone 2; epic, legendary and mythic in
    zone 3.
  - **Since 6 Dec 2026** the surface tops out at rare ([first-hour.md](first-hour.md)): the table covers materials up
    to rare, its rare rows are in zone 3, and the epic, legendary and mythic ones come with the mine.
- **Safe for existing worlds:** the new nodes are appended, so existing node ids, and the saved states keyed by
  them, don't change. The plan stays deterministic, so the server and every browser still agree on it.
- **The two legendaries** also drop from their area's elite boss, about 15% of the time.

### Where each one goes

| Area | Zone | Materials added |
| --- | --- | --- |
| Ashfall Rift | Cinder Steps (1) | hematite iron |
| Ashfall Rift | Slagfall Gorge (2) | bone ash, relic brass, blood scarlet, garnet splinters, lumen slag (Slaghounds drop it too), saffron sulfur, arc oil, ember sap |
| Ashfall Rift | Ember Caldera (3) | orichalcum (guarded vein; the Magma Warden drops it too) |
| Rimeglass Hollow | Frostbit Pass (1) | tide bronze, frostpine (trees), quench slate, rime flint |
| Rimeglass Hollow | Glasswake Caves (2) | moon silver, cobalt steel, azure lumen, aurora beryl, silver filament, rime down (cliff-nest patch) |
| Rimeglass Hollow | Glacier Heart (3) | neon kyanite, chronium, memory crystal (guarded vein; the Frost Colossus drops it too) |
| Thornveil Deepwood | Briar Gate (1) | verdigris copper, cogsteel filings |
| Thornveil Deepwood | Thornveil Deep (2) | deep malachite, sunburst shards |
| Thornveil Deepwood | Sunken Grove (3) | violet fluorite |

That's all 28. Bram keeps selling his five as well.

### Tests

- Every one of the 108 materials has at least one source: a node, patch, drop, container or shop.
- Every path blueprint in a 10,000-blueprint simulation can be made from findable materials.
- No existing node moved or changed its id.

---

## 2. Patterns and slots

### Patterns

- **A pattern is what the piece is:** a longsword, a chestplate, a bow. It also sets which slots the piece has, how
  much material each slot takes, its share of the power budget (§3) and its shapes.
- **The 49 fixed blueprints become ready-made recipes:** a pattern with its ingredients already chosen. *Iron
  Longsword* = the longsword pattern with iron in the core and ironwood in the frame.
  - "Forge as before" still works in one click.
  - Old items keep their blueprint ids.
  - The browser tests that forge named blueprints still pass.
- **Found blueprints are patterns too,** with extras (§4).

### Slots

| Slot | Needed? | What fills it | What it does |
| --- | --- | --- | --- |
| **Core** | Always | Core stock: a metal or a timber | Sets the tier and so the power (§3); the look's main material |
| **Frame** | For pieces with a haft, grip, stock or backing (weapons, shields, tools) | Core stock: a timber or a metal | Small effect on weight and speed; the grip and haft in the look |
| **Shards** | Optional | Shards (quench slate, garnet splinters…) | Adds an edge trait; adds to the look |
| **Crystal** | Optional | Crystal (ironglass, ember opal…) | Adds one affix from its leading trait |
| **Infusion** | Optional | Infusion (ember sap, silver filament…) | Adds an element or effect trait |
| **Flux** | Always, as now | Binding flux | The forge's buffer, as today: not a slot, not a trait |

### Where ironwood and flux fit (Neal's question)

- **Ironwood** is core stock in the forge (the workshop's *metal* role covers timbers too). Today's recipes pair iron
  and ironwood, so ironwood goes in the **frame**. A bow or staff takes ironwood as its **core** instead.
- **Flux stays the buffer.** It's cheap, it's found in Emberhold, and today's quality rules already use the amount.
  Putting it in a slot would make every piece spend its one infusion on flux. It can still go in the infusion slot,
  where it adds nothing; any other infusion replaces nothing.

### Why the optional slots work in the starting areas

- The starting areas have iron, ironwood, ironglass and flux, but no shards.
- So a new smith fills core (iron) and frame (ironwood), and may add ironglass as a crystal. Iron Longsword and
  Ironglass Longsword are exactly those two choices.
- Shards come with the new paths.

### Quantities

- The pattern sets each slot's amount. Ready-made recipes keep today's counts: an iron longsword is still 3 iron
  (core), 1 ironwood (frame) and 2 flux; an ironglass longsword 2 iron, 1 ironwood and 3 ironglass (crystal).
- On new patterns an optional slot takes a smaller amount: 1, or 2 for large pieces.
- Found blueprints can ask for more (§4).

---

## 3. Stats: the game's rules, not the forge's

### Why not the forge's

- The forge's generator is tuned for looks. Its stat numbers barely move with the material: a pure common iron
  chestplate gets 11 armour, a legendary aurorium gold one 17.
- Rare materials need to be worth the trip, so **the forge decides looks only.**

### The rule (confirmed 28 Nov, D26): gate, scale, flavor

Each job gets its own rule.

**1. Gate: the core's tier sets which item levels the piece can reach.**
- A material's tier is its rarity, common to mythic.
- Working a tier needs the discipline level it already needs today (`RARITY[].treeLevel`: 0, 5, 15, 30, 50, 70).
  That is "a tier every 10–15 levels".
- The piece's **item level** = the smith's discipline level, at least the core's tier level and at most the next
  tier's.
- So a smith's skill fills the band, and a better material lifts its ceiling.

  | Core tier | Common | Uncommon | Rare | Epic | Legendary | Mythic |
  | --- | --- | --- | --- | --- | --- | --- |
  | Item levels | 1–5 | 5–15 | 15–30 | 30–50 | 50–70 | 70–100 |

**2. Base stat:** `share × P(item level)`, the power budget from 28 Nov: `P(L) = 20 + 1.5·L + 0.015·L²`.
- Each family's share is set so today's iron pieces stay where they are. Fitted to current numbers: longsword 0.93,
  mace 0.89, greatsword 1.30, dagger 0.51, chestplate 0.78, platelegs 0.56, shield 0.65, helmet 0.37.
- The creative director sets the final shares.

**3. Scale: quality.**
- The average gathered quality of the core and frame scales the base ×0.8 to ×1.2, as agreed.
- The Craft factor, masterwork score and rarity roll stay exactly as they are (§3 of the 28 Nov notes: "keep that").

**4. Flavor: traits.** Each filled optional slot adds at most one trait, and only special materials add one:
- **Shards: an edge trait.** Weapons get crit or pierce; armour gets thorns or a guard bonus. Scaled by the shard's
  tier.
- **Crystal: one affix,** from the crystal's leading trait (density → Ironskin, heat → Emberblood, light → Clarity…),
  using the trait table the forge already has. Scaled by the crystal's tier.
- **Infusion: an element or effect** (fire, frost, storm, void…), as the infusion's trait says.
- Common materials in an optional slot add a small flat bonus instead of a trait. That keeps the starting areas'
  ironglass worth adding.

**Rarity of the result** is still rolled by crafting. Material tier and item rarity are separate ladders, so a
common-quality roll on a starsteel core is still a rare-level piece.

### What that gives (stand-in numbers, to tune)

A chestplate, share 0.78:

| Core | Item level reached | Armour (×0.8–1.2 by quality) |
| --- | --- | --- |
| Common iron, Smithing 3 | 3 | 19 (15–23) |
| Uncommon bone ash, Smithing 15 | 15 | 36 |
| Rare starsteel, Smithing 30 | 30 | 61 |
| Epic obsidian alloy, Smithing 50 | 50 | 103 |
| Legendary aurorium gold, Smithing 70 | 70 | 155 |

A legendary chestplate is about eight times a starting one, against the forge's 17 vs 11. A longsword (0.93) runs
from 20 at the start to about 185 with a legendary core at level 70. Enemies on the paths already go to level 60,
so this is the scale they're built for. The curve and the shares are stand-ins for the creative director to tune.

### Gates the player sees

- **Discipline level:** a material the player can't work yet is greyed out in its slot, with the level it needs.
  This is today's `canWorkMaterials`, applied per slot.
- **Pattern ceiling (§4):** an ordinary pattern can't take every core.

---

## 4. What makes found blueprints special

If any metal works in any pattern, a found blueprint has to offer something an ordinary pattern can't. Five things:

1. **Higher tiers need found patterns.** A pattern's rarity caps its core's tier at two steps above it:
   - the 49 ready-made patterns are common, so they go up to rare cores (starsteel, cobalt steel);
   - epic cores need an uncommon or better found pattern;
   - legendary and mythic cores need a rare or better one.

   This is the main reason to hunt them. Higher tiers need both the material and the pattern.
2. **A better share:** +5% (uncommon) to +25% (mythic) on the family's share. Same material, stronger piece.
3. **A pattern trait:** one trait built into the pattern, whatever goes in it. It's a fourth trait on top of the
   slots.
4. **Unique shapes:** found patterns use shapes the ready-made ones don't (serpentine, cage, segmented, needle…).
   Sets have one fixed silhouette per type, as now.
5. **Sets:** set pieces share a design. Wearing 2, 4 or 6 pieces gives set bonuses. The set list is the creative
   director's; the bonuses are the new part to design.

A found blueprint also keeps its **designed ingredients** (the four the frontier generator chose). Making it with
exactly those gives "true to pattern": +5% and the designer's look. Using others is allowed.

---

## 5. Looks

- **The forge draws every piece from its ingredients.** Its generator already takes `ingredients: { metal, shards,
  crystal, infusion, parts }` (`synthesizeCompound`). Each piece's look comes from its actual slots, using the
  forge's default proportions for that pattern. Proportions don't affect stats, and there's no proportions slider in
  the first version.
- **The renderer is missing 20 resources** (checked): `equipment.js` imports the older `resources.js`, which has 62.
  The full catalogue is `frontierResources.js` (82, a superset with the same exports). The missing 20 are ashwood,
  frostpine, gunmetal iron, relic brass, cobalt steel, chronium, orichalcum, cogsteel filings, rime flint, lumen
  slag, resonant quartz, lantern quartz, sunstone, bog amber, aether tube, memory crystal, arc oil, relic coolant,
  spore mist and chrono dust.
  - **Fix:** point `equipment.js` at `frontierResources.js`, and drop the old table.
  - It's the creative director's vendored workshop file, so the same change should go into the workshop's source.
  - **Test:** every resource renders as itself, not as the fallback iron.
- **On the network:** today an avatar's gear sends `lk: "type:shape:blend"`. Add a separate field
  `ig: "metal,shards,crystal,infusion"`, so older clients keep reading `lk` and fall back to the blend. Pictures
  (`ItemThumbs`) cache by the same key.

---

## 6. The server does the rolls; the save change is small

- **Today's weakness:** an item's random rolls (rarity, affixes, the ×0.8–1.2 spread) come from a seed the browser
  can work out (`seedFrom(owner, 'item', seq, blueprint)`). With free ingredient choice, a player could try
  combinations in their browser until a good roll came up, then make only that one.
- **The fix for signed-in players:**
  - The world server rolls with its own secret, a per-character salt kept in the character record and never sent.
  - The browser sends the intent: pattern, which material goes in each slot, and the mode. It shows ranges ("about
    58–72 armour"), never the roll.
  - The server checks each slot's role, tier gate, pattern ceiling and the quantities owned, takes the best lots,
    rolls, and returns the item.
  - Guests are unchanged: their browser is their authority, for their own things only.
- **Protocol:** the forge action gains `slots: { core, frame?, shards?, crystal?, infusion? }` (material ids).
  - An older server rejects it as malformed.
  - Ready-made recipes keep sending the old shape, so nothing breaks while the server redeploys.
  - Bump `WORLD_PROTOCOL` only if Neal prefers a clean cut.
- **Save:**
  - Items already record what they consumed (`materials: ConsumedMaterial[]`, with lot quality).
  - Add one small field: `forge.slots` (which material went in which slot, and its tier). Old items don't have it
    and keep their stored stats, which never recompute.
  - Bump `GENERATOR_VERSION` and `BALANCE_VERSION`. No migration needed.

---

## 7. The anvil screen

- **Left:** patterns, as now (tabs, pictures, found ones marked).
- **Middle:** the piece's live picture, plus one row per slot.
  - Each row has a picker that shows only materials of that role you carry: pictured (#98), with tier, quality and
    count.
  - Materials you can't work yet are greyed, with the level needed.
  - Optional slots have "None".
- **Right:** the estimate (range by quality), the traits each slot adds, the gates ("Epic core: needs an uncommon
  pattern"), and Forge.
- **Ready-made recipes** fill the slots in one click.
- **Masterwork** (the hammering minigame) is unchanged.

---

## 8. The workbench and alchemy (later)

The same idea fits both:

- **Workbench:**
  - **Capes and leather pieces:** a hide or fibre core (scav leather, rime down, veil silk…) and an optional lining.
  - **Jewellery:** a metal core and a crystal setting (the gem is the point).
- **Alchemy:** a base and one or two herbs, each adding its effect. This uses herbs, honey and berries.

Recommendation: do the forge first, then the workbench, then alchemy, each in its own PR.

---

## 9. Plan

| Phase | What | Mostly whose area |
| --- | --- | --- |
| 0 | Every material findable (§1), with its tests | Neal (world plan), Claude |
| 1 | The renderer's full resource table (§5) | Creative director's file; small |
| 2 | Rules: patterns, slots, gates, the power curve, traits (`packages/item-gen`, `crafting`, `session`); server rolls and the save field (§6) | Neal reviews |
| 3 | The anvil screen (§7); looks from the slots | Claude |
| 4 | Found blueprints' ceiling, share, pattern trait, set bonuses (§4) | Creative director's numbers |
| 5 | Workbench, then alchemy (§8) | Later |

Each phase is one PR, with tests and the devlog. Phase 0 can start as soon as this is agreed. It doesn't depend on
the rest.

---

## 10. Decisions to make

| # | Decision | Recommendation | Who |
| --- | --- | --- | --- |
| 1 | Fix findability by covering every palette material, not adding an area | Yes (§1) | Neal |
| 2 | Slots: core, frame where needed, optional shards, crystal, infusion; flux stays the buffer | Yes (§2) | Both |
| 3 | Stats from the 28 Nov power curve, gated by the core's tier; the forge for looks only | Yes (§3) | Creative director (numbers) |
| 4 | Family shares fitted to today's iron pieces | Yes, as a start | Creative director |
| 5 | Common materials in optional slots add a small flat bonus, not a trait | Yes | Creative director |
| 6 | A pattern's rarity caps its core at two tiers above it | Yes (§4) | Both |
| 7 | Set bonuses at 2, 4 and 6 pieces | Yes; the bonuses themselves to design | Creative director |
| 8 | Server-only rolls with a secret per-character salt | Yes (§6) | Neal |
| 9 | New `slots` field on the forge action, old shape still accepted; no protocol bump | Yes | Neal |
| 10 | No proportions slider in the first version | Yes | Creative director |
