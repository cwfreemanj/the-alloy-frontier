# Friends, and clicking a player

Built 2026-12-01. It follows chat ([chat.md](chat.md)), parties ([parties.md](parties.md)), trading
([trading.md](trading.md)) and guilds ([guilds.md](guilds.md)).

## Clicking a player (the player menu)

- **Free the cursor:** press **Alt**. The camera stops following the mouse and the cursor shows; the game isn't
  paused. Press **Alt** again, or click empty ground, to take the mouse back.
- **Click another player** (their body or their name tag). A small menu opens at the cursor with their name, how far
  away they are, and:
  - **Whisper:** opens the chat with `/w Name `.
  - **Add friend** (not shown if they already are one).
  - **Invite to party** (not shown if they're in yours).
  - **Invite to guild** (shown to a guild's leader and officers).
  - **Trade** (within 8 m).
  - **Ignore** / **Unignore**: see [chat.md](chat.md#ignoring-a-player).
- A button that can't be used now is greyed out, and its tooltip says why ("Sign in to trade.", "Stand within 8 m to
  trade.", "Only your party's leader can invite.").
- **Closing it:** pick an action, click anywhere else, or press Esc (which doesn't open the pause menu).
- The cursor turns to a pointer over a player. The same buttons are in the people list (the 👥 button in the chat
  box), which also tags friends.
- **The code:**
  - `ui/PlayerMenu.ts` is the menu.
  - `game/playerPick.ts` finds the player under the mouse. Each player is an upright capsule from the feet to above
    the name tag, projected to the screen. That's cheaper and steadier than ray-casting animated bodies.
  - `personButtons` in `ui/People.ts` is shared with the people list, so both follow the same rules.

## Friends

- **Adding:**
  - Use the menu, the friends window, or `/friend Name` for a player in the world.
  - They see a question and press **Y** to accept or **N** to decline (or `/faccept`, `/fdecline`).
  - Requests last 60 s.
  - Asking someone who has already asked you makes you friends at once.
- **Mutual:** accepting puts each on the other's list. Removing a friend (`/unfriend Name`, or **Remove** in the
  window) takes both off.
- **The friends window** (`/friends`) lists friends with who is online first, and has **Whisper** for those online.
- **Coming online:** your friends are told "Your friend Name is online.", and their lists update. Going offline
  updates them too.

## Rules (server-owned)

- **Storage:** the server keeps the lists (`apps/server/src/friends.ts`) and saves them as one row, `friends:v1`, in
  the same key-value storage as accounts and guilds. That's Postgres on the live server: no new table or service. It
  is written when a list changes, and loaded when the server starts.
- **Friends are characters,** named by their character key, like guild members. A friend's shown name is refreshed
  whenever they come online.
- **Limits:** at most 100 friends a character. Requests count toward the chat limit.
- **Signed-in players only:** guests can't keep a friends list, because there is no lasting character to keep it
  with.
- **Deleting a character** takes it off every list (`characterDeleted`, as for guilds).

## Protocol

These are additive messages, so `WORLD_PROTOCOL` is unchanged:

- Client → server: `{ t: 'friend', op: 'add', name }`, `{ op: 'accept' | 'decline', from }`, `{ op: 'remove', key }`.
- Server → client: `{ t: 'friends', friends: [{ key, name, online }] }` and `{ t: 'friendRequest', from, name }`.
- Older servers answer `malformed`; older clients ignore the new messages.

## Not built yet

- Seeing where an online friend is, or joining them.
- Right-click on a player while the mouse is captured. Right-click is block, so the menu needs Alt first.
