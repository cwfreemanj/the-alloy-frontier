# Crafting orders and the maker's mark

Built 2026-12-06. Roadmap item 9 ([roadmap.md](roadmap.md)): players ask for a piece to be made, with the payment held by
the trading post, and crafters fill those orders with pieces they made themselves. That needs to know who made a piece,
so pieces made in the world now carry their maker's mark.

## 1. The maker's mark

- **A piece made in the shared world is signed with its maker's character name.** Before this, every piece said "made by
  You", even after it was sold or given away.
- The mark also has an id: a hash of the character, not its account or store key, which other players never see
  (`makerOf` in `apps/server/src/characters.ts`). It is how the server knows who made a piece.
- **Where it shows:**
  - on the piece itself, as before ("made by Tess Hammerling");
  - on its trading post listing, after the seller's name;
  - in trading post searches: searching for a maker's name finds what they made.
- **What isn't marked:**
  - pieces made before this, and pieces made by a guest in their browser, still say "You", which marks no one;
  - pieces from the stores or from Orla keep the names they always had.

## 2. Using crafting orders

Crafting orders are two more tabs in the trading post (Bram's window, press E at his stall), shown while connected to the
world.

- **My orders: ask for a piece.**
  - Choose a kind of piece (any Smithing or Crafting kind: Long sword, Helm, Rings, Capes, Pickaxes…), at least how rare
    it should be, at least what rating (or any), and the payment. Then **Post**.
  - The payment is held at once, with a **2% fee (at least 1 coin)**, which isn't returned, like a listing's.
  - **Take down** gives the payment back.
  - An order stays up for **7 days**. If no one fills it, the payment waits in the collection box (My listings).
  - When someone fills it, the piece waits in the collection box too. You're told in the chat if you're online, or when
    you next come into the world.
- **Orders: fill someone's.**
  - Every open order, best paid first or newest first, and by kind.
  - The chosen order lists **your pieces that fit**. Pick one and **Hand over**: you're paid the whole payment at once.
- **Guests** can look at orders, but posting and filling need an account.

## 3. Rules (server-owned)

- **The server holds the payment (escrow).** The browser names the kind, rarity, rating and payment, or the order and
  the piece by id. The server checks every request against the character (`packages/session/src/orders.ts`), and that
  the player is at Bram's stall.
- **Only the maker can fill an order with a piece.** The piece's mark must be the filler's own. A piece bought, given or
  found doesn't count.
- **The piece must be what was asked for:**
  - the order's kind (its item branch, as for training);
  - at least that rare, and at least that rating;
  - as new: at full durability and never repaired;
  - unequipped and not broken, and not your last working tool of a kind, as for selling.
- **Filling names the payment the crafter saw.** If it's different, the fill is refused.
- **Every change is saved with the character in one all-or-nothing write,** as the trading post's are: posting, filling
  and taking down. If the write fails, everything is put back: the order, the crafter's piece and coins, and the asker's
  box.
- **Limits:**
  - 10 open orders per character and 1000 in all;
  - payments from 1 to 1,000,000;
  - ratings up to 10,000.

## 4. Storage

Orders live with the trading post's rows, in the same key-value storage (Postgres live). There is no new table or service.

| Row | Holds |
|---|---|
| `market:index` | gains `orders`: the open order ids. An index saved before this has none, and loads as no orders. |
| `market:o:<id>` | one order (null once filled, taken down or expired) |
| `market:mail:<characterKey>` | the collection box, as before: a filled order's piece, or an expired order's payment |

Expiry is checked once a minute with the listings'.

## 5. Protocol

These are additive messages on the trading post's, so `WORLD_PROTOCOL` is unchanged:

- Client → server: `{ t: 'market', id, q }` gains four `q`s:
  - `{ op: 'orders', branch, sort, page }`: `branch` a kind or `'all'`, `sort` `'pay'` or `'new'`;
  - `{ op: 'order', spec: { branch, rarity, rating }, price }`;
  - `{ op: 'fill', order, item, price }`;
  - `{ op: 'withdraw', order }`.
- Server → client: `marketResult` gains `orders` (a page of them), `myOrders` and `maker` (the player's own mark id, to
  show which pieces fit).

An old browser connected while the server redeploys sees none of this. A new browser on an old server gets no answer to
an order request, and says after a few seconds that the server did not answer.

## 6. Code

- **Rules:** `packages/session/src/orders.ts` (what can be ordered, what fits, the fee, the mark as players see it).
- **The mark:** `packages/session/src/actions.ts` and `session.ts` (the forge signs with the maker it's given);
  `apps/server/src/worldRoom.ts` gives it; `apps/server/src/characters.ts` (`makerOf`).
- **Server:** `apps/server/src/market.ts` (orders next to listings, the same boxes and write queue).
- **Protocol:** `packages/protocol/src/market.ts`, `world.ts` (checking requests).
- **Browser:** `apps/web/src/ui/TradingPost.ts`, `stations.css`.
- **Tests:**
  - `packages/session/test/orders.test.ts`;
  - `apps/server/test/orders.test.ts`;
  - the browser test "crafting orders" in `tests/e2e/accounts.spec.ts`.

## 7. Not built yet

- Orders that supply the materials ("make me this from my starsteel").
- Orders for more than one piece at once, and for potions and other Alchemy goods.
- Orders for a particular blueprint. Found blueprints belong to whoever found them, so a kind of piece is asked for
  instead.
- A crafter's own page of what they've made.
