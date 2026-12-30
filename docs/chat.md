# Chat and emotes

Built 2026-11-30, the first of the social features (then parties, the trade window, guilds; one PR each).

## Using it

- **Enter** (or **/**) opens the chat box at the bottom left; **Enter** sends, **Esc** closes. While typing, the
  character stands still and the mouse is free; sending takes the mouse back.
- The button left of the box changes channel (**Tab** does too): Say, World, Party, Guild.
- Commands:
  - `/s message`: say, to players nearby
  - `/world message` (or `/y`): everyone
  - `/p message`: party
  - `/g message`: guild
  - `/w Name message`: whisper
  - `/r message`: reply to the last whisper
  - `/ignore Name`, `/unignore Name`, `/ignored`: see [Ignoring a player](#ignoring-a-player)
  - `/help`: the list of commands
  - A command on its own (like `/world`) switches the channel.
- **Emotes:** `/wave /bow /cheer /laugh /dance /salute /point /shrug /sit /look`, or the ☺ button.
- **People list:** the 👥 button lists the players in the world, nearest first, with their distance and buttons
  to Whisper, invite to your Party, Trade, invite to your Guild, and Ignore. A button you can't use is greyed out and
  says why ("Sign in to trade.", "Stand within 8 m to trade.", "Only your party's leader can invite.").
  The Guild button shows only for guild leaders and officers.
- **Clicking a name** in the log opens the people list on that player.
- The buttons run the same commands as typing them, and the server decides as usual.
- **Scrolling back:** with the chat open, the mouse wheel or the bar at the log's side goes to older lines. New lines don't
  move the log while you read, and closing the chat brings back the newest.
- **Layout:** the chat box sits above the skill bar, or beside it on screens 1800 px or wider. Where there's little room under
  a party's list, the log gets shorter.

## Channels

| Channel | Who hears it | Notes |
|---|---|---|
| Say | Players within 30 m, and the speaker | Shows a speech bubble over the speaker for 6 s |
| World | Everyone in the world | Signed-in players only |
| Whisper | The named player, and an echo to the sender | Signed-in players only. Names match in any case; a guest can be found without "(guest)" |
| Party | Every member of the speaker's party, anywhere | See [parties.md](parties.md). Not in a party: "You are not in a party. Invite someone with /invite Name." |
| Guild | Every online member of the speaker's guild, anywhere | See [guilds.md](guilds.md). `/guild` on its own opens the guild window |
| Emote | Players within 40 m, and the player | A chat line ("Neal waves."), a bubble (`*waves*`), and an animation where one exists |

Guests can use Say and emotes, so a friend trying the game can still talk to people next to them. World chat and
whispers need an account, to keep anonymous spam out of everyone's log.

## Rules (server-owned)

The shared rules are in `packages/protocol/src/chat.ts`:

- **The server decides who hears a line.** The browser only says the channel and, for a whisper, a name.
- **Text is cleaned and capped:**
  - control and invisible formatting characters are removed;
  - runs of spaces are collapsed;
  - messages are at most 200 characters.
- **Lines are always shown as plain text** (never HTML).
- **Flood control:** 5 messages or emotes in a burst, then one every 2 s. Past that, the server answers "You are
  sending messages too quickly."
- **Only players in the world can chat.** A player still on the title screen is told "Enter the world to chat."

## History

Built 2026-12-05. What was said isn't lost to a reconnect, a reload or a short time away.

- **Coming into the world,** the server sends the recent lines you'd have heard: the last 50 of world chat, the last 50
  of your guild's chat (from when you joined the guild), and your last 30 whispers, sent and received. They're added to
  the log under a line: "Recently" on a fresh log, "While you were away" after a reload or a reconnect.
- **A reload of the page** keeps the log (the last 80 lines) for the same character, in this browser tab only
  (`sessionStorage`). Signing in as another character starts that character's own log.
- **Each line is shown once:** the server gives every kept line an id, and a line already in the log isn't added again.
- **Not kept:** say chat (it's for whoever was standing there), party chat (a party ends for a player who disconnects),
  emotes and the server's own answers.
- **Rules (server-owned):**
  - Who a kept line goes to is decided as when it was said, so you get only lines you could have heard then.
  - Nothing from a player you now ignore.
  - The history is kept in the server's memory (`apps/server/src/chatHistory.ts`). A server restart, such as a deploy,
    starts it again; nothing about chat is written to the database.
  - A deleted character's whispers, and an ended guild's chat, go at once.

## Ignoring a player

Built 2026-12-05. Ignoring someone is one way: you stop hearing from them, and they can still hear you.

- **How:** the **Ignore** button in the people list or the player menu, or `/ignore Name` (`/block` works too). The
  people list tags them "Ignored", and the button becomes **Unignore**. `/unignore Name` (or `/unblock`) undoes it,
  and `/ignored` lists who you're ignoring.
- **What stops reaching you:**
  - their chat on every channel (say, world, party, guild), and so their speech bubbles;
  - their emotes;
  - their whispers, party, guild and friend invites, trade requests, and asks to join you from the
    looking-for-group list.
- **What they're told:** for a whisper, an invite or a request, "Name isn't taking whispers (invites, requests)
  from you." Their say, world, party and guild lines go out as usual and simply don't reach you, so ignoring
  someone doesn't start an argument.
- **Rules (server-owned):**
  - The server keeps the lists (`apps/server/src/ignores.ts`) and drops lines before they're sent. Nothing about an
    ignored player's chat reaches your browser.
  - **Signed-in players** keep their list: it's saved as one row, `ignores:v1`, in the same key-value storage as
    friends and guilds, and named by character, so it survives logging out and restarts.
  - **Guests** have a list for the session. A guest you ignore comes off your list when they leave, since coming back
    makes them a new guest.
  - At most 100 players on a list. Ignoring counts toward the chat limit.
  - Deleting a character takes its list away, and takes it off everyone else's.
- **Muting:** there's no separate mute. Ignoring covers it, and you can undo it at any time.

## Protocol

These are additive messages, so `WORLD_PROTOCOL` is unchanged:

- Client → server: `{ t: 'chat', ch, text, to? }`, `{ t: 'emote', e }`, and `{ t: 'ignore', op: 'add', name }` or
  `{ t: 'ignore', op: 'remove', key }`.
- Server → client: `{ t: 'chat', ch, text, from?, name?, to? }` (`ch: 'system'` for the server's own answers),
  `{ t: 'emote', from, name, e }`, and `{ t: 'ignores', list: [{ key, name }] }` (sent on entering the world when
  signed in, and whenever the list changes).
- Chat lines also carry `lid` (an id) and `at` (when, server time). On entering the world the server sends
  `{ t: 'chatHistory', lines }`: chat lines without `from` (a connection id means nothing after a reconnect), with
  `self: true` on the player's own lines.
- Compatibility:
  - Older clients ignore the new server messages.
  - An older server answers `malformed` to them.

## Emote animations (creative director)

There are no emote clips in the animation library yet. For now:
- `cheer` and `laugh` use `npc_happy` (Orla's happy idle);
- `look` uses `npc_look`;
- the other emotes show as a chat line and a bubble only.

To add one:
1. Add the clip to the library (`apps/web/public/models/manifest.json`).
2. Map it in `EMOTE_CLIPS` in `apps/web/src/entities/models/animSets.ts`.

An emote plays for up to 8 s, or until the player moves or attacks.

## Not built yet

- Chat history that survives a server restart, or older than the last 50 lines of a channel.
- A profanity filter, reporting a player, and moderation.
- Emote targets (e.g. "/wave Bram").
