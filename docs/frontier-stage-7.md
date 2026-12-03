# Frontier stage 7: durability

Stage 7 of [frontier-systems.md](frontier-systems.md). Items wear with use and break at zero. A broken item is kept,
but gives nothing until it's repaired at Orla's anvil. The rules are the Model Workshop's (`maxDurability`, `wear` and
`repair` in `@alloy/frontier`). All numbers are first values to tune (decision F3).

## 1. What you can do now

- **Everything that's worn or held has durability.** Each item has its own most, set by its class, its rarity and how
  well it was forged:

  | Class | Base | Items |
  | --- | --- | --- |
  | Weapon | 140 | swords, maces, axes, staves, bows |
  | Shield | 180 | off-hand shields |
  | Armour | 170 | head, shoulders, chest, belt, hands, legs, feet |
  | Cloth | 120 | cloaks |
  | Jewel | 220 | rings and necklaces |
  | Tool | 90 | pickaxes, axes, sickles |

  The base is multiplied by 1 + 0.35 per rarity step (Common 1×, Mythic 2.75×) and by 0.75 + 0.5 × the forge score
  (a Quick Forge's 0.5 gives 1×). For example, a Common iron breastplate made at the forge has 173.
- **What wears it:**
  - **Weapons:** each hit that lands on an enemy (not the training dummy), by 1.
  - **Armour, shields and cloaks:** each enemy attack that reaches you, by 1 each.
    - The server can't see the dodge or block your browser applies, so a dodged hit wears them too.
  - **Tools:** each gather, by the frontier rules' wear: 1 with the right tier, and 3 more for each tier short.
  - **Jewellery** doesn't wear yet: nothing in the rules wears it.
- **At zero it breaks.** It stays in your bag (and in its slot), but:
  - broken armour adds no defence, health, stamina or attributes;
  - a broken weapon hits bare-handed;
  - a broken tool gathers nothing, as in stage 3.

  You're told when something breaks, and the character screen updates.
- **Repairs at Orla's anvil** take anything that has worn, not only what's broken. Worst first, the forge's Repairs list
  shows each piece's durability (or "broken") and the price.
  - A repair restores it to full, and its most drops 4%, never below 10. This is the forge's rule: repairs aren't
    free forever.
  - The price is 5% of the item's worth for a full repair, less for less wear (at least a tenth of that). The server
    sets the price and checks your coins.
- **Where you see it:**
  - Inventory tiles show a thin bar once an item has worn: grey, then orange below a quarter, red when broken.
  - The item's details show "Durability 120/173", and the most it can reach after repairs.
  - A broken piece in the character screen's slots has a red edge, a red cross and a faded picture.
- **Wear travels with the item.** Items are sealed, so the wear is kept beside them on the character. It goes with the
  item when the item is:
  - given to another player;
  - traded;
  - listed on the trading post, and bought (or comes back to the collection box).

  So passing an item on doesn't mend it. Broken items still can't be given, traded or listed.

## 2. How it's built

- **Save:** `inventory.wear[itemId]` already held `{ broken }` (stage 3). It now also holds `cur` and `max`, both or
  neither, whole numbers, 0 ≤ cur ≤ max ≤ 100,000 (`validateInventory`).
  - An item with no entry is as made: full.
  - A stage 3 break with no numbers counts as 0.
  - Older saves need no change.
- **Rules:** `packages/session/src/durability.ts`:
  - `durabilityClassOf(item)` and `maxDurabilityOf(item)`;
  - `durabilityOf(inv, item)`, which caps a saved max at the item's own, so an edited save can't raise it;
  - `wearItem`, `repairQuote` and `repairItem`;
  - `wearToCarry` and `applyCarriedWear`.

  The same code runs on the server and for guests.
- **Wear happens in the session's own reward functions:**
  - `rewardHit` wears the weapon;
  - `rewardHitTaken` wears the armour;
  - the `gather` action wears the tool.

  The world server already calls these with its own results, so nothing the browser reports decides wear.
- **Stats:** `characterStats` and `Session.gearAttributes` skip broken gear. A broken weapon uses the unarmed stats.
- **Repair:** the `repair` action now takes any worn item (`not_worn` otherwise) and uses `repairQuote`. The old
  `repairCost` (10 × tier²) is gone.
- **Travel:**
  - **Trades:** `TradeGoods.wear` holds each item's entry by its old id, and it's applied under the id the item
    arrives with.
  - **Trading post:** a listed item's goods carry `wear` (an additive field: older rows have none, which is right,
    since nothing wore before this stage).
  - **Giving:** the world server reads the giver's entry (`wearToCarry`) before the item leaves. It passes it to
    `receiveItem`, and to `undoGive` if the give can't be saved.
- **Protocol:** no new messages, and `WORLD_PROTOCOL` is unchanged. The wear is part of the character data the server
  already sends.

## 3. Not in this stage

- **Materials in repairs.** The forge's repair also takes a share of the blueprint's core materials (30%, 15% with
  the Mender perk). Repairs here cost coins only, and at 5% of worth they're cheap (a Common piece costs a coin or
  two). Decision for the directors: add the materials share, or raise the coin price until there's a repair screen
  that can show materials.
- **Reforge and refine** (the forge's other two ways back). Reforge redoes the craft puzzle on a broken item. Refine
  spends a rarer material to raise the most by 10%.
- **What changes durability when an item is made:** the Cut's stitches and finishes, the quench, enchantments and
  branch level. These need the item to record them, so it waits for the forge to carry them through.
- **The Toolsmith perk** (pickaxes lose 20% less) and **Lined seams** (+10% on cloth).
- **Jewellery wear.**
