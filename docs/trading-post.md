# The trading post

Built 2026-11-30. It's roadmap item 1 ([roadmap.md](roadmap.md)): a player-run market, so things players make and
find can be sold to anyone, even while the seller is away.

Crafting orders, where players ask for a piece and crafters fill the order, are two more tabs here: see
[crafting-orders.md](crafting-orders.md).

## Using it

The trading post is a tab in Bram's window (press E at his stall), shown while connected to the world.

- **Find:**
  - Search by words, filter by category (weapons, armour, tools, rings/necks/capes, blueprints, materials and
    potions) and sort by price or newest. There are 30 results a page.
  - Each listing shows rarity and rating (items), worth (blueprints) or quality (materials), the seller and the time
    left. Click one for its details.
  - **Buy** pays at once and puts it in your bag.
- **Sell:**
  - Set a price (for materials, choose how many from a lot) and **List**.
  - Listing costs a **2% fee (at least 1 coin)**. It isn't returned: it takes coins out of the game.
  - Equipped and broken things, and your last working tool of a kind, stay with you.
- **My listings:**
  - **Take down** puts it back in your bag.
  - **The collection box** holds the coins from sales and anything that didn't sell in 3 days. **Collect** takes
    it.
  - If you're online when something sells, you're told in the chat. If you're away, you're told when you next come
    into the world.
- **Guests** can look, but buying and selling needs an account (a guest's things live in their browser).

## Rules (server-owned)

- **The server holds what's listed (escrow).** The browser names things by id from the player's own bag, and the
  server checks every request against the character (`takeForListing`, `giveGoods` in
  `packages/session/src/market.ts`) and that the player is at Bram's stall.
- **Buying** names the price the buyer saw. If it's different, the buy is refused.
- **Every change is saved with the character in one all-or-nothing write:** listing, buying, taking down and
  collecting all do this (`CharacterHost.saveTogether` with extra rows, `serverPutSaves` → `kv.putMany`).
  - If the write fails, everything is put back: the listing, the seller's box and the buyer's bag.
  - While it's being written, the character can't change anything else, and isn't written on its own (so a crash
    can't save one side).
- **Market writes go one at a time, in order,** so a newer state is never overwritten by an older one.
- **Items** keep their maker and provenance. A piece made in the world shows its maker's name on its listing, and a
  search for that name finds it ([crafting-orders.md](crafting-orders.md)). An item whose id the buyer already has arrives under a new id (see
  [trading.md](trading.md)).
- **Limits:**
  - 20 listings per character and 2000 in all;
  - prices from 1 to 1,000,000;
  - listings last 3 days.

## Storage

These rows live in the same key-value storage as accounts (Postgres live). There is no new table or service.

| Row | Holds |
|---|---|
| `market:index` | `{ v: 1, nextId, ids, mail }`: the listing ids and the characters with something to collect |
| `market:l:<id>` | one listing (null once sold, taken down or expired) |
| `market:mail:<characterKey>` | one collection box (null once collected) |
| `market:o:<id>` | one crafting order ([crafting-orders.md](crafting-orders.md)); the index lists them as `orders` |

- **Loading:** the world server loads them at start, in small parallel batches.
- **Expiry:** checked once a minute, and written on its own (no character involved).

## Protocol

These are additive messages, so `WORLD_PROTOCOL` is unchanged:

- Client → server: `{ t: 'market', id, q }`, where `q` is one of:
  - `{ op: 'browse', text, category, sort, page }`
  - `{ op: 'list', pick, price }`
  - `{ op: 'buy', listing, price }`
  - `{ op: 'cancel', listing }`
  - `{ op: 'collect' }`
- Server → client: `{ t: 'marketResult', id, ok, message?, page?, mine, mail, now }`.

## Not built yet

- Buy orders ("I'll pay X for Y").
- Price history and averages.
- A trading post outside Emberhold.
- A sales tax on top of the listing fee: worth considering once there's enough trade to need a coin sink.
