# Reputation, and Bram's shared stock

From the 2 Dec playtest notes ([playtest-2026-12-02.md](playtest-2026-12-02.md)). The aim: a community that competes
for the same daily stock, and a trader who remembers his regulars.

## What players get

- **Bram's blueprints are the same for everyone on a day,** and there are only so many copies of each for the whole
  world: 4 of the trail blueprint and 2 of the quarry one. Bram's window says how many are left; when they're gone,
  they're gone until tomorrow (00:00 UTC). Each player can still buy each one once.
- **Your standing with Bram is your own.** Buying from him (his goods, materials and blueprints) and selling him
  blueprints raise it: a point for every 4 coins, at least one a trade. The standings are Stranger, Known (50),
  Valued (150), Trusted (400) and Friend (1,000). His window shows yours and how far the next one is.
- **From Known, Bram keeps one more blueprint aside for you each day.** It's yours alone, doesn't come out of the
  world's copies, and costs less than his shop price (1.5× its worth, not 2×). It gets better with your standing:
  a higher level, the foundry's designs from Trusted, and the rarest of one more roll for each standing.
- **Crafting materials at Bram's counter:** iron ore and ironwood (10 coins each), ironglass shards (24) and
  emberleaf (8). They're several times what they're worth and only market grade (quality 35%), so gathering stays
  the better way: they're for players who'd rather pay.

A guest plays in their own browser, so they have the shop to themselves: the same blueprints, without the world's
count.

## How it works

- **Rules:** `packages/session/src/reputation.ts`, shared by the browser and the world server.
  - `reputationFor(coins)`, `reputationTier(points)`, `addReputation`: the points and standings.
  - `ShopStock`: copies left of each shared blueprint today. It starts each day afresh.
  - `favouredBlueprint(character, day, tier)`: the blueprint kept aside.
- **Authority:** the world server keeps one `ShopStock` and passes it to the actions (`ActionContext.stock`).
  - `Session.buyBlueprint` refuses a shared blueprint with no copies left, and takes one when it sells.
  - Reputation is added by the session itself when a sale goes through (`buy`, `buyBlueprint`, `sellScroll`), so the
    client can't raise it.
- **Save:**
  - The character: an optional `SessionData.reputation` (person → points), checked by `validReputation` in
    `@alloy/save`. Older saves have none.
  - The world: the stock is saved with the world state (`world:observer`, field `shop`), so a restart or the free
    host's sleep doesn't hand out new copies.
- **Protocol:** additive. `welcome` gains an optional `shop`, and a new `{ t: 'shop', shop: { day, left } }` is sent to
  everyone after each blueprint sale. Older clients ignore both. `WORLD_PROTOCOL` is unchanged.
- **Client:** Bram's window (`apps/web/src/ui/Merchant.ts`) shows the standing, the copies left, and the kept-aside
  blueprint.

## Orla's standing

- **Paying Orla raises your standing with her:** her repairs at the anvil and her perk re-picks, a point for every
  4 coins (at least one a payment), through the same standings as Bram's.
- **Each standing takes more off both:** 5% at Known, 10% at Valued, 15% at Trusted and 20% at Friend
  (`ORLA_DISCOUNT`). The forge's repairs list says where you stand and how far the next standing is; the re-pick
  button on the character screen shows the discounted fee.
- **How:** `Session.repairQuote(item)` and `Session.respecFee(branch)` apply the discount; the `repair` action and
  `Session.respecPerks` charge it and then call `Session.traded('orla', coins)`. The browser shows the same numbers
  from the same rules. No save or protocol change: the standing is a key in the existing `SessionData.reputation`.
- **Slow on purpose, for now:** a common piece costs a coin or two to mend, so most of the standing comes from rarer
  gear and re-picks. Tune it with the rest (F3).

## Bram's own shelves and selling him materials (playtest 3 Dec)

The playtest asked for Bram's shop to be each player's own and to get better as they trade with him, and for a way to
sell materials. Both are rules in `packages/session/src/shop.ts`, checked by the authority like every trade.

- **Each player's shelves grow with their standing** (`bramShelves(tier)`): a Stranger sees his starting goods
  (`MERCHANT_STOCK`); Known adds iron helm, shield, mace and tools, a stamina tonic and common frontier materials;
  Valued the rest of the iron armour, a tempered longsword and uncommon materials; Trusted ironglass weapons, shield,
  helm and tools and rare materials; Friend the ironglass armour and epic materials. The next standing's goods show,
  locked, at the bottom of the Buy tab (`bramNextShelf`).
- **Shop gear stays plain:** made at mastery 0 with fixed material quality (Common), so a smith's own work is better.
  Shop materials are market grade (35% quality, 5% better each standing) at four times their worth (`SHELF_MARKUP`).
- **Blueprints:** the shared daily ones are unchanged; from Trusted he keeps a second one aside (`favouredBlueprints`).
- **He buys materials** (`sellMat` action, `sellMaterial`): 60% of half their worth at quality 50%, more for better
  quality, at least a coin each (`materialBuyPrice`). The frontier materials' worth is their rarity's price; the first
  materials have their own (`CORE_WORTH`). He takes the worst lots first. He doesn't buy flux (he sells it at a coin).
  Selling never pays as much as he sells for, so buying and selling back loses coins (tested). Selling raises the
  standing too, but rounded down with no minimum (`reputationForSale`): a point for every whole 4 coins of a sale, so
  selling one unit at a time never earns more than selling the lot at once (tested).
- **Protocol:** one new action, `{ k: 'sellMat', mat, qty }`. An older server rejects it as malformed, and the browser
  shows "The server did not answer" after its timeout; older clients never send it. No save change: what's on the shelves follows from the standing.
- **The window** has Buy, Sell, Blueprints and Trading post tabs, with pictures throughout, and the standing in the bar
  over them, with a line to the next one (laid out again on 4 Dec, [menus.md](menus.md)).

### Selling him gear (playtest 8 Dec)

Playtesters couldn't sell equipment to Bram, and couldn't find where to sell anything: the Sell tab was a bare coin icon
in windows under 1250px wide (under 1700px for guild members, who have five tabs).

- **He buys gear** (`sellItem` action, `sellGear`, `gearSalePrice` in `shop.ts`): what he'd pay for the materials it was
  made from (`materialBuyPrice`, at their quality), times a step for its rarity (`GEAR_RARITY_STEP`: common 1,
  uncommon 1.25, rare 1.5, epic 2, legendary 3, mythic 4), at least a coin. A piece made without materials (Orla's gifts,
  the starting tools) is priced from its blueprint's recipe. **His own gear** fetches a third of what he charged
  (`SHOP_GEAR_BUYBACK`). Materials bought from him and made into gear never sell for more than they cost (tested: up
  to legendary they lose coins; a mythic piece at most breaks even).
- **Not what's worn, nor the last working tool of a kind** (`gearSaleBlock`, the same checks as discarding). The Sell tab
  shows them greyed, and the card says why. Epic and better asks "Sell it for good?" first.
- **Standing:** a gear sale raises it like a material sale (`reputationForSale`: a point per whole 4 coins).
- **Protocol:** one new action, `{ k: 'sellItem', item }`, additive (no `WORLD_PROTOCOL` bump). An older server rejects
  it as malformed; older clients never send it. No save change.
- **Buy and Sell always keep their names** in the shop's tab bar (`data-named`); under 900px with five tabs, the shop's
  name gives way instead (`station-look.css`).

### Selling many things at once (playtest 8 Dec)

Neal: selling meant clicking each thing and then Sell, one by one. He asked for "click one, it highlights it and adds it to
the list", a Select All, and selecting by rarity, "so we're not constantly clicking Sell, Sell, Sell."

- **A sale list.** On the Sell tab a click puts a thing on the list (the tile lights up and gets a green tick) or takes
  it off. The card on the right lists everything picked, with what each fetches, how many of a material (all of it,
  until a number is typed), and a cross to take it off. One button, "Sell N", sells the lot.
- **Quick picks**, under the kind filter: **Select all** (everything shown that he'd take, so the filter narrows it:
  Gear, Materials, Potions, Blueprints), one button per **rarity** shown, and **Clear**. Each picks its group, or takes
  it off the list again when it's all picked.
- **What he won't take** (worn, the last working tool of a kind, flux) never goes on the list: a click says why. If the
  list would leave no working tool of a kind (two pickaxes, none worn), the line says he'll keep the second, and why.
- **Epic and better gear** on the list asks once more ("Sell 2 epic or better pieces for good?") before anything goes.
- **Rules** (`sellMany`, `SalePick` in `shop.ts`): each pick is sold by its own rule (`sellGear`, `sellMaterial`,
  `sellScroll`), in order, each seeing the bag as the ones before left it; what fails is kept and named in a second
  toast. Coins and standing are the same as selling each alone (gear and materials count as sales, scrolls as any trade).
- **Protocol:** one new action, `{ k: 'sellMany', picks: [{ item } | { mat, qty } | { scroll }] }`, at most
  `MAX_SALE_PICKS` (100) per message; the browser sends a longer list in parts. Additive: no `WORLD_PROTOCOL` bump, no
  save change. The single-sale actions (`sellItem`, `sellMat`, `sellScroll`) stay for older clients.

## Not done yet

- **Reputation with other people.** Only Bram and Orla have one (`REPUTATION_NPCS`). Contracts and the quest chain are
  the natural places to add more.
- **A separate material merchant.** The playtest asked for "another merchant" in town. That needs a new character (a
  look, a name and a place), which is the creative director's. Until then, the materials are at Bram's counter.
- **Regional prices:** the design in [economy-regions.md](economy-regions.md) (#88) is still to be agreed.
- **Tuning (F3):** the copies, prices, points and standings are first values.
