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
  - `/help`: the list of commands
  - A command on its own (like `/world`) switches the channel.
- **Emotes:** `/wave /bow /cheer /laugh /dance /salute /point /shrug /sit /look`, or the ☺ button.
- **People list:** the 👥 button lists the players in the world, nearest first, with their distance and buttons
  to Whisper, invite to your Party, Trade and invite to your Guild. A button you can't use is greyed out and
  says why ("Sign in to trade.", "Stand within 8 m to trade.", "Only your party's leader can invite.").
  The Guild button shows only for guild leaders and officers.
- **Clicking a name** in the log opens the people list on that player.
- The buttons run the same commands as typing them, and the server decides as usual.
- **Layout:** the chat box sits above the skill bar, or beside it on screens 1800 px or wider.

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

## Protocol

These are additive messages, so `WORLD_PROTOCOL` is unchanged:

- Client → server: `{ t: 'chat', ch, text, to? }` and `{ t: 'emote', e }`.
- Server → client: `{ t: 'chat', ch, text, from?, name?, to? }` (`ch: 'system'` for the server's own answers) and
  `{ t: 'emote', from, name, e }`.
- Compatibility:
  - Older clients ignore both server messages.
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

- Chat history: the log is per session and is not saved.
- Mute or ignore a player, a profanity filter, and moderation.
- Emote targets (e.g. "/wave Bram").
