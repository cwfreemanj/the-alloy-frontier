# Trading

Built 2026-11-30, the third social feature. It comes after chat ([chat.md](chat.md)) and parties ([parties.md](parties.md)), and guilds follow.

## Using it

- **Starting:** stand near another signed-in player (within 8 m) and type `/trade Name`, or press Alt, click them
  and choose **Trade** ([friends.md](friends.md)). They see a question and
  press **Y** to trade or **N** to decline. Requests last 60 s.
- **The trade window** opens for both players:
  - **Your bag** shows what you can put in. Choose something and press **Put it in** (for materials, say how many), or
    double-click it. Equipped and broken things stay out: unequip or repair them first.
  - **You give** shows what you've put in, with an ✕ to take it back, and the coins you're offering.
  - **You get** shows what they offer: each item's rarity and rating, each blueprint's rarity, each material's amount
    and quality. Click one for its details, against what you wear.
- **Accepting:**
  - **Accept trade** marks your side.
  - **Any change to either offer takes both accepts back**, so nobody can swap something at the last moment.
  - When both have accepted, the things change hands and the window closes.
- **Closing the window** (✕, Cancel or Esc) cancels the trade for both.

## Rules (server-owned)

- **What the server keeps:** both offers. The browser sends only ids from the player's own inventory, and the
  server checks every offer against the character (`checkOffer` in `packages/session/src/trade.ts`).
- **Versions:** each offer change bumps a version, and accepting names the version the player saw. Accepting an old
  version is refused: "The trade changed: check it again before accepting."
- **The swap** (`executeTrade`) is made on both characters at once, or not at all. Everything is re-checked at that
  moment. If something offered was sold, discarded or equipped since, nothing moves, both accepts are taken back,
  and both players are told why.
- **Saving:** both characters are saved in one write, as for gifts (AF-023). If the write fails, both bags are put
  back.
- **Materials:** choose how many from a lot in your bag and Add. The server checks the lot is yours and holds that
  many; they arrive with their quality and traits (origin `trade`).
- **What can be traded:** materials, items (they keep their maker and provenance), blueprint scrolls (they get a new scroll id),
  and coins.
- **Limits:**
  - at most 12 items and 12 blueprints a side;
  - the last tool of each kind stays, as for discarding.
- **Who can trade:** only signed-in players, because a guest's things are kept in their browser and the server can't
  vouch for them. A player can be in one trade at a time.
- **Ending early:** leaving the world cancels the trade.
- **Flood control:** requests count toward the chat limit.

## Protocol

These are additive messages, so `WORLD_PROTOCOL` is unchanged:

- Client → server: `{ t: 'trade', op: 'request', name }`, `{ op: 'accept' | 'decline', from }`,
  `{ op: 'offer', items, scrolls, coins, mats? }` (`mats`: up to 12 `{ lot, n }`, an amount from a lot; optional, so older
  clients still work), `{ op: 'confirm', v }`, and `{ op: 'cancel' }`.
- Server → client: `{ t: 'trade', trade: TradeView | null }` and `{ t: 'tradeRequest', from, name }`.

## Not built yet

- Starting a trade from the give menu. (Clicking the player is built: [friends.md](friends.md).)
- A trade log or history.

## Items with the same id

Item ids are only unique within one character. Every character's starter tools share theirs: the worn pickaxe is
`itm-player-01-1-0274d1` on every character.

When an item arrives (a trade or a gift) and the receiver already has one with that id, it arrives under a new id
and is resealed (`arrivingItem` in `packages/crafting/src/inventory.ts`). It keeps its seed, maker, provenance and
stats. Fixed 2026-11-30.
