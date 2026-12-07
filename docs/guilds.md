# Guilds

Built 2026-11-30, the last of the four social features. It comes after chat ([chat.md](chat.md)), parties
([parties.md](parties.md)) and trading ([trading.md](trading.md)).

Guilds are lasting groups of signed-in characters. Unlike parties, they are saved: membership, ranks and the
message of the day survive logging out, reconnects, deploys and restarts.

## Using it

- `/guild` opens the guild window:
  - **Not in a guild:** a box to found one.
  - **In a guild:** the message of the day and the members (online first) on the left; choose one to see their rank,
    what it can do, and the controls your rank allows over them (the layout: [menus.md](menus.md), "Windows over the
    world").
- **Commands:**
  - `/gcreate Name`: found a guild. You become its leader.
  - `/ginvite Name`: invite a player in the world (leader and officers). They press **Y** to join or **N** to
    decline (or `/gaccept`, `/gdecline`). Invites last 60 s.
  - `/g message`: guild chat, heard by every member who is online, anywhere.
  - `/gmotd text`: set the message of the day (leader and officers). Members see it when they come online.
  - `/gleave`: leave the guild.
  - `/gkick Name`, `/gpromote Name`, `/gdemote Name`, `/glead Name`: the same as the buttons in the window.
- **Over your head:** other players see your guild's name under yours, as ‹Name› (added 2026-12-05). The server
  sets it from the guild you're in, so no one can show a guild they don't belong to, and a guest shows none.

## The guild chest

Built 2026-12-05 (roadmap item 5's guild bank). Bram keeps a chest for every guild behind his stall: shared storage for
gear, blueprints, materials and coins.

- **Where:** press **E** at Bram's stall; the **Guild chest** tab shows for a signed-in guild member when the world
  server is there.
- **In the chest:** what's in it, who put each thing in and when, the coins, and **Take** (choose how many of a
  material). **Take coins** takes coins.
- **Put in:** anything from your bag except what you're wearing, what's broken and your last working tool of a kind
  (the same rules as selling), and coins. A material joins a matching stack already in the chest.
- **Log:** the last 40 puts and takes, newest first ("Ada put in Iron Ore ×10.").

| | Leader | Officer | Member |
|---|---|---|---|
| See the chest and put things in | yes | yes | yes |
| Take things out | no limit | no limit | 5 things a day |
| Take coins out | no limit | no limit | 100 coins a day |

- A member's day starts at midnight UTC. Taking part of a material stack counts as one thing.
- **Size:** 50 places (a stack of a material is one place), and at most 10,000,000 coins.
- **A guild can't end while its chest holds anything:** the leader can't disband it, and the last member can't leave,
  until it's empty. The one exception is the last member deleting their character (a deliberate, confirmed act): the
  guild and its chest go with it.

### Rules (server-owned)

- **The server holds what's in the chest,** as it holds trading post listings. The browser names things by id from the
  player's own bag, or the chest's own ids, and the server checks each request against the character, their guild and
  rank, and that they're at Bram's stall (`apps/server/src/guildChest.ts`, `takeGoods` and `giveGoods` in
  `packages/session/src/market.ts`).
- **Every change is saved with the character in one all-or-nothing write,** like the trading post's
  (`CharacterHost.saveTogether`). If the write fails, the chest and the bag are put back as they were.
- **One change at a time:** while a chest's change is being written, another member's request is refused ("Someone
  else is at the chest: try again in a moment."). That keeps an undo from catching anyone else's change.
- **Storage:** one row per guild, `guildchest:<guildId>`, in the same key-value storage as accounts (Postgres live). No
  new table or service. The chests are loaded when the server starts. Until they've loaded they can be looked at but
  not changed, and no guild can end, so a chest that wasn't read is never written over.
- **Items** keep their maker, provenance and wear. Materials taken out are marked as from the guild chest.

## Ranks

| | Leader | Officer | Member |
|---|---|---|---|
| Guild chat | yes | yes | yes |
| Invite | yes | yes | |
| Set the message of the day | yes | yes | |
| Remove a member | yes | yes | |
| Remove an officer | yes | | |
| Promote / demote | yes | | |
| Hand over the lead | yes | | |
| Disband (click twice) | yes | | |

- **The leader leaving:** the guild goes to the longest-serving officer, or else the longest-serving member.
- **The last member leaving** ends the guild, and its name is free again.

## Rules (server-owned)

- **Storage:** the server keeps the guilds (`apps/server/src/guilds.ts`) and saves them as one row, `guilds:v1`, in
  the same key-value storage as accounts. That's Postgres on the live server: no new table or service. It is written
  when a guild changes, and loaded when the server starts.
- **Members are characters,** named by their character key (the account id for slot 1, `<account>~<slot>` for the
  second). Each character can be in its own guild. A member's shown name is refreshed whenever they come online.
- **Guild names:** 3-24 letters, digits, spaces, `'` or `-`, and unique in any case.
- **Limits:**
  - at most 50 members a guild;
  - at most 500 guilds;
  - a message of the day of at most 200 characters (cleaned like chat).
- **Signed-in players only:** guests can't found or join a guild, because there is no lasting character to keep.
- **Flood control:** founding, inviting and setting the message of the day count toward the chat limit.
- **Deleting a character** takes it out of its guild, as if it had left. A leader hands the guild on, and the last
  member deleting ends the guild. The account service tells the world server (`onCharacterDeleted`).

## Protocol

These are additive messages, so `WORLD_PROTOCOL` is unchanged:

- Client → server: `{ t: 'guild', op: 'create' | 'invite', name }`, `{ op: 'accept' | 'decline', from }`,
  `{ op: 'leave' | 'disband' }`, `{ op: 'kick' | 'promote' | 'demote' | 'lead', key }`, and `{ op: 'motd', text }`.
- Server → client: `{ t: 'guild', guild: GuildView | null }` (sent on joining the world and on every change) and
  `{ t: 'guildInvite', from, name, guild }`.
- The guild chest: `{ t: 'guildChest', id, q }`, where `q` is `{ op: 'view' }`, `{ op: 'put', pick }`,
  `{ op: 'putCoins', amount }`, `{ op: 'take', entry, quantity? }` or `{ op: 'takeCoins', amount }`. The server
  answers `{ t: 'guildChestResult', id, ok, message?, chest }`.
- A player's guild name rides on their avatar state as `gt`, set by the server (whatever a browser sends is dropped).
  Older clients don't draw it.

## Not built yet

- A short tag (like "[FRG]") chosen apart from the name, guild halls, and a founding cost.
- Guild chest: limits the leader can set per rank, several tabs, and seeing it from anywhere but Bram's stall.
- Renaming a guild.
