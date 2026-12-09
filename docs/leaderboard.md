# Records: the leaderboard (prototype)

Built 9 Dec 2026 for the prototype and testing ([GDD v0.7](GDD-v0.7.md), decision D46, ticket AF-030). Neal approved the
record list and the window the same day. In his words, it's "probably just going to be for prototype and testing
purposes, and we'll either remove it or replace it with something more designed." It's kept apart so that either is
easy: see [Taking it out](#taking-it-out).

## What players see

- **`/records`** (or `/leaderboard`) opens the Records window over the world, in the stations' look
  ([menus.md](menus.md), "Windows over the world").
- **Ten boards** are listed on the left. The chosen board's top ten, by character name, is on the right.
- **Your own place:** your row is lit. Your place also shows on each board's button and at the foot of the window,
  wherever you are on the board.
- **Tooltips:** each board's tooltip says what it counts. The bosses' tooltip names every boss.
- **Guests** see the boards but are on none of them. The foot of the window says so.
- **Updates:** the window asks the server when it opens, and again every 30 seconds while it stays open.

## The records

| Board | What it counts | Where the server gets it |
| --- | --- | --- |
| Adventurer rank | The rank. Experience towards the next rank decides a tie. | The save |
| Weapon mastery | The highest mastery of any weapon family, shown with the family | The save |
| Smithing | Blacksmithing mastery | The save |
| Crafting | The Crafting level | The save |
| Alchemy | The Alchemy level | The save |
| Enemies defeated | Every kill the server counted, bosses included (not the training dummy) | The save (`stats.kills`) |
| Bosses felled | Kills of the elites: the Foundry Warden, the Raider Captain, the Sow, the Magma Warden, the Frost Colossus, the Grove Matriarch, the Knocker and the Merewife. Each time counts. | The save (`stats.kills`) |
| Pieces made | Pieces made at the anvil and the workbench, Quick and Masterwork. The save keeps one count for both. | The save (`stats.crafted`) |
| Best Masterwork | The best hammering (0–100%, as the forge shows it) of a Masterwork the character made itself, found by its maker's mark. Shown with the piece's generated name. The piece's rating decides a tie. | The pieces in the save |
| Deepest in Wheal Orla | The deepest level the character has gone down to, from the Adit to the 100-Fathom Level | **Not in a save:** the server sees it when it lets a character down a level (`placeMove`) |

- **Ties** go to the higher tie value, then to whoever the boards saw reach it first, then by name.
- **A record counts once it's more than a new character starts with,** so the boards aren't full of beginners: rank 2,
  a level in a weapon, Smithing 11, Crafting or Alchemy 2, one kill or one piece made.
- **Each record is kept at its best:** the boards keep the best they've seen. Selling or giving away a Masterwork
  doesn't take it off the board. Nothing in the game lowers the other records.

## How the server keeps them

This part is the backend's (Neal's area).

- **Read from saved characters, never from a browser** (hard rule 5 in `AGENTS.md`). `recordingStore` wraps the
  character store. It reads a signed-in character's records when the server loads it, and again after each save:
  `CharacterHost` saves a few seconds after a change, and when the player leaves. Guests have no character on the
  server, so they're on no board.
- **A character's whole history counts** the first time it's loaded after this shipped, because records are read from
  the save rather than counted from now.
  - The exception is the deepest mine level, which counts only from when this shipped.
  - Characters that never play again won't appear. Listing every save would need a scan of the storage, which was left
    out on purpose.
- **Storage:** one row, `records`, in the same key-value storage as accounts and guilds. On the live server that's
  Postgres, with no new table.
  - Written every 30 seconds while records change, and on shutdown after the characters' last saves.
  - Read when the server starts. If it can't be read, the boards aren't written either, so the stored row is never
    overwritten with an empty one.
- **Size:** under 600 bytes a character with every record, for at most 1,000 characters (about 600 kB). Past that, the
  character seen longest ago comes off.
- **Deleting a character** takes it off the boards.
- **Asking:** anyone in the world may ask. Each player is answered at most once a second, because an answer is a few
  kilobytes.
- **Trust:** a character brought in from a guest save keeps the records it brought. That's the import's accepted risk
  ([server-authority.md](server-authority.md)), as it is for everything else about that character.

## Protocol

These are additive messages, so `WORLD_PROTOCOL` is unchanged:

- Client → server: `{ t: 'records' }`.
- Server → client: `{ t: 'records', boards: [{ id, top: [{ name, v, note? }], you?: { place, v, note? } }] }`, with
  the boards in their order. `v` is a number, which the window puts into words (`recordText`). `note` is the weapon
  family or the piece's name. `you` is the asker's own place, sent only when they hold the record.
- Older servers answer `malformed`. Older clients ignore the answer.

## The code

| Part | File | Tests |
| --- | --- | --- |
| The rules: records from a save, the mine's record, keeping the best, ranking, and the words | `packages/session/src/records.ts` | `packages/session/test/records.test.ts` |
| The server's book, its storage row and the recording store | `apps/server/src/records.ts` | `apps/server/test/records.test.ts` |
| The window | `apps/web/src/ui/Records.ts`, with styles under "Records" in `apps/web/src/ui/stations.css` | The last test in `tests/e2e/accounts.spec.ts` |

## Taking it out

Delete the files and tests above, the styles under "Records" in `stations.css`, and the browser test. Then remove the
wiring:

- `packages/session/src/index.ts`: `export * from './records';`.
- `packages/protocol/src/world.ts`: the `RecordsView` import, `{ t: 'records' }` in `WorldClientMsg`,
  `({ t: 'records' } & RecordsView)` in `WorldServerMsg`, and `case 'records'` in `parseWorldClientMsg`.
- `apps/server/src/worldRoom.ts`: the import, the `records` field, the `msg.t === 'records'` branch, and the
  `records.reached` line in `placeMove`.
- `apps/server/src/worldServer.ts`: the import, `recordingStore` (use the store itself), `room.records = records`,
  `records.forget` in `onCharacterDeleted`, the block that reads `RECORDS_KEY`, the `recordSaves` interval, and
  `records.write()` at shutdown.
- `apps/web/src/game/Online.ts`: the `RecordsView` import, the `records` hook and its `case`.
- `apps/web/src/game/Game.ts`: the import, `'records'` in `Modal`, the field, the `records` hook,
  `this.records.command(cmd)`, and the `RecordsUI` block.
- `apps/web/src/ui/Chat.ts`: the Records line of the help.
- **The stored row:** leave it, since nothing reads it, or delete it with
  `DELETE FROM alloy_kv WHERE k = 'records'` (the owner's call: it's the live database).

To replace it with something more designed, `recordsOf` (what a character holds) can stay if the new design keeps
these records. The rest is presentation.

## Not built

- A board in Emberhold. It could open the same window.
- Seasons, resets, history, and boards per guild or per weapon.
- Characters who haven't played since this shipped (needs a storage scan).
- The deepest mine level from before this shipped.
- "First to reach" means first as the boards saw it. For history read from a save, that's when the character was first
  loaded after this shipped.
