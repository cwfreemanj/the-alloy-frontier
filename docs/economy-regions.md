# Regional prices: a design to agree on (not built)

**Status (2 Dec 2026):** a design for the creative director (cwfreemanj, they/them) and the technical director (Neal)
to agree on before anything is built. It comes from the Sunday playtest note "region based merchant/economy prices"
([playtest-2026-11-29.md](playtest-2026-11-29.md)). Each open choice is in **Decisions** at the end, with a
recommendation.

## 1. What there is today

- **One merchant, Bram, in Emberhold** (`packages/crafting/src/merchant.ts`). His stock is fixed: a shop steel
  longsword (35 coins), binding flux (1) and a healing salve (8). His prices never change.
- **Bram buys blueprint scrolls** at their full worth (25 to 8,600 coins by rarity and level). He buys nothing else.
  (Since then he buys materials, 3 Dec, and gear, 8 Dec: [reputation.md](reputation.md).)
- **The trading post** ([trading-post.md](trading-post.md)) is a player market at Bram's stall, with a 2% listing fee.
- **Materials have a price** by rarity in `@alloy/frontier` (`materialPrice`): common 2, uncommon 6, rare 18, epic 55,
  legendary 170, mythic 520. Nothing uses it for trade with characters in the world yet.
- **Coins come in** from kills (2 to 60 each), chests (2 to 30), contracts (30 to 50, plus a blueprint for the weekly
  one) and scroll sales. Delivery contracts are the only way characters in the world pay for materials today: 30 to
  40 coins for a set amount of iron ore, ironwood, ironglass or emberleaf.
- **Coins go out** to Bram's stock, tool repairs and the listing fee.

So there's no regional pricing at all: one trader, one price list, in one place.

## 2. What regional prices should do

1. **Give a reason to travel and haul.** What's common in one path is scarce in another, so carrying it there pays.
2. **Make each region feel like a place.** Its trader wants what its people use, and sells what it has plenty of.
3. **Keep the player market first.** Trading with characters in the world is a floor and an outlet, not the best
   price: players should get more from each other.
4. **Take coins out of the game,** so prices on the trading post don't climb forever.
5. **Stay server-owned.** The server sets every price and checks every sale (hard rule 5 in `AGENTS.md`).

## 3. The proposal

### 3.1 A trader in each region

- **Emberhold:** Bram, as today.
- **One trader at the first camp of each path:** Ashfall Rift (west), Rimeglass Hollow (east) and Thornveil
  Deepwood (south). Names, looks and lore are the creative director's.
- Each trader **buys materials** (new) and **sells a small stock** that fits the place: for example, Ashfall sells
  heat-hardened flux and Rimeglass sells cold-forging salts.

### 3.2 Prices: a base price, changed by region

- **Base price:** the material's rarity price, as it is now (`materialPrice`).
- **Each region has a demand factor for each kind of material** (ore, wood, hide, herb, crystal and so on):
  - **Plenty there:** 0.6×. The region's own resources are cheap where they're gathered.
  - **Normal:** 1.0×.
  - **Wanted there:** 1.5×. Resources from other paths, and what the region's crafts use.
- **A trader buys at 40% of the regional price, and sells at 100%.** The gap takes coins out of the game (goal 4)
  and keeps the trading post the better deal (goal 3).

**Example:** a rare ore (base 18) from Ashfall Rift.

| Where it's sold | Factor | Regional price | The trader pays (40%) |
|---|---|---|---|
| Ashfall Rift (plenty) | 0.6× | 11 | 4 |
| Emberhold (normal) | 1.0× | 18 | 7 |
| Rimeglass Hollow (wanted) | 1.5× | 27 | 11 |

The factors and the 40% are starting numbers, to tune in play.

### 3.3 Optional: prices that move with what's sold

- **Static (simplest):** the factors above never change.
- **Moving:**
  - Each region keeps a supply level for each kind of material.
  - Selling to the trader raises the supply, so the price there drops.
  - The supply drifts back over a few hours.
  - So if everyone dumps rare ore in Rimeglass, Rimeglass stops paying well for a while.
- Moving prices need saved state on the server: one row per region, in the same storage as the trading post. There
  are no new services.

### 3.4 Equipment

~~**Recommended: traders don't buy equipment,** except scrolls, which Bram already buys. Equipment goes through the
trading post, where players set the price. If traders bought gear, they'd set a price floor on it, and the market
would follow that floor.~~

**Changed 8 Dec 2026 (Neal):** Bram buys gear. Playtesters expected to sell equipment to the trader, and selling to him
is a way to raise standing with him ([reputation.md](reputation.md), "Selling him gear"). He pays little: what its
materials would fetch, times a step for rarity, and a third of his price for his own gear. That does set a floor
under trading post prices, but well below what players pay each other.

### 3.5 The trading post

- **Keep one market for the whole world,** reached at Bram's stall, as now. Splitting it by region would leave each
  market too thin to trade in, with this many players.
- **Show the regional prices in it:** a material's listing could show "Traders pay 4 to 11 here and on the paths",
  so players can tell what's a fair price.

### 3.6 Who owns what

- **The rules:** a shared function in `packages/` (for example `traderPrice(region, materialId, side, supply)`). The
  browser and the server use the same one, and the tests cover it.
- **The server:**
  - It checks that the character is at that region's trader and owns what they're selling.
  - It works out the price itself, and the sale names the price the player saw. If the price has changed, the sale
    is refused, as buying on the trading post is.
  - Neal owns this part.
- **The protocol:** new messages only, so `WORLD_PROTOCOL` doesn't change.
- **Saving:** the sale is saved with the character in one write. With moving prices (3.3), the region's row is saved
  in the same write.

## 4. Decisions

1. **Traders on the paths:** one at each path's first camp?
   - Recommended: yes, as in 3.1.
2. **What traders buy:** materials only, plus scrolls at Bram?
   - Recommended: yes. Equipment goes to the trading post (3.4).
3. **Prices:** static or moving (3.3)?
   - Recommended: static first, with moving prices once there's enough trade to need them.
4. **The numbers:** plenty 0.6×, wanted 1.5×, traders pay 40%?
   - Recommended: start there, and tune in play.
5. **Each region's table:** which kinds of material are plentiful or wanted in each region?
   - This is the creative director's, since it's world flavour. The paths' resource lists in
     [frontier-systems.md](frontier-systems.md) are the place to start.
6. **The trading post:** one market for the whole world, showing the regional prices (3.5)?
   - Recommended: yes.

## 5. Building it, once agreed

1. Add the price rules and tables to `packages/` (with tests), and show the trader prices in Bram's window.
2. Add the traders on the paths: characters, stalls and stock (creative director: looks; Neal: the server's checks).
3. Add selling materials to traders, checked by the server and saved with the character.
4. Show the regional prices on the trading post.
5. Optionally, add moving prices (3.3).
