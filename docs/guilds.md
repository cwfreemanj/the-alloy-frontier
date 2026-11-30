# Guilds

Built 2026-11-30, the last of the four social features. It comes after chat ([chat.md](chat.md)), parties
([parties.md](parties.md)) and trading ([trading.md](trading.md)).

Guilds are lasting groups of signed-in characters. Unlike parties, they are saved: membership, ranks and the
message of the day survive logging out, reconnects, deploys and restarts.

## Using it

- `/guild` opens the guild window:
  - **Not in a guild:** a box to found one.
  - **In a guild:** the members (online first), their ranks, and the controls your rank allows.
- **Commands:**
  - `/gcreate Name`: found a guild. You become its leader.
  - `/ginvite Name`: invite a player in the world (leader and officers). They press **Y** to join or **N** to
    decline (or `/gaccept`, `/gdecline`). Invites last 60 s.
  - `/g message`: guild chat, heard by every member who is online, anywhere.
  - `/gmotd text`: set the message of the day (leader and officers). Members see it when they come online.
  - `/gleave`: leave the guild.
  - `/gkick Name`, `/gpromote Name`, `/gdemote Name`, `/glead Name`: the same as the buttons in the window.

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

## Protocol

These are additive messages, so `WORLD_PROTOCOL` is unchanged:

- Client → server: `{ t: 'guild', op: 'create' | 'invite', name }`, `{ op: 'accept' | 'decline', from }`,
  `{ op: 'leave' | 'disband' }`, `{ op: 'kick' | 'promote' | 'demote' | 'lead', key }`, and `{ op: 'motd', text }`.
- Server → client: `{ t: 'guild', guild: GuildView | null }` (sent on joining the world and on every change) and
  `{ t: 'guildInvite', from, name, guild }`.

## Not built yet

- **Deleted characters:** deleting a character (the two-slot delete) doesn't remove it from its guild. It stays
  listed as offline, and a deleted leader keeps the lead until the guild is handed over. A clean-up on delete is a
  follow-up.
- Guild names or tags above players' heads, a guild bank, guild halls, and a founding cost.
- Renaming a guild.
