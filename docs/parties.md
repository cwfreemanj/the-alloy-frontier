# Parties

Built 2026-11-30, the second social feature. It comes after chat ([chat.md](chat.md)), and the trade window and guilds follow.

## Using it

- **Invite:** `/invite Name` (any case; a guest can be named without "(guest)"). The other player sees a prompt and
  presses **Y** to join or **N** to decline, or types `/accept` or `/decline`. Invites last 60 s.
- **The party list** sits under your health bars and the icons of your gear. It shows each member's health, and a ★ for the
  leader. Members who are offline or out of sight are dimmed, and members who are down are struck through.
- **Party chat:** `/p message`, heard by every member anywhere in the world.
- **Leaving:** `/leave`, or the Leave button.
- **The leader** can:
  - remove a member: `/kick Name`, or ✕;
  - make someone else leader: `/lead Name`, or ★.
- **Clicking the buttons:** the mouse is captured by the game while playing. Press Enter (open the chat) to free it,
  then click. The commands work without the mouse.
- **The minimap** shows party members in green and other players in blue.

## Looking for a group

Built 2026-12-05, roadmap item 4's last stage: so someone alone can find a party, for the Foundry Depths above all.

- **List yourself:** open the chat (Enter), then the people list (👥). At the top, under "Looking for a group", pick what
  for: the Depths, a path's boss, contracts, the quest, or anything. Or type `/lfg depths` (`boss`, `contracts`, `quest`,
  `any`). `/lfg off` or Stop takes you off the list.
- **A party lists through its leader,** to find more players. Its listing shows its size.
- **Everyone in the world sees the list,** however far away: name, level (for signed-in players), what for, and party size.
- **Invite** someone alone, the usual way. Or **Ask to join** someone listed: they get a prompt, "Invite (Y)" or "Not now
  (N)". Inviting is the usual invite, which you accept with Y.
- **A listing goes** when the party fills, when its player joins someone else's party, after 30 minutes, or when they leave
  the world.
- **What for is a fixed list,** not typed text, so there's nothing to moderate.
- **Protocol** (additive):
  - client to server: `{ t: 'lfg', op: 'list', what }`, `{ op: 'clear' }` and `{ op: 'ask', id }`;
  - server to client: `{ t: 'lfg', list: [{ id, name, what, rank, size }] }`, whenever it changes, and
    `{ t: 'lfgAsk', from, name }`.
  - The rules are in `apps/server/src/worldRoom.ts` ("Looking for a group"), the list of what for in
    `packages/protocol/src/lfg.ts`, and the browser's part in `apps/web/src/ui/Lfg.ts`.

## Rules (server-owned)

These are in `apps/server/src/parties.ts`, with the limits in `packages/protocol/src/party.ts`:

- **Size:** at most 5 players.
- **Invites:** only the leader invites. Inviting while not in a party starts one when the other player accepts, with
  the inviter as leader. A player already in a party can't be invited.
- **Leaving:** if the leader leaves, the next member to have joined leads. A party left with one player disbands.
- **Leaving the world** (closing the game, losing the connection) leaves the party. Parties are not saved: a server
  restart ends them.
- **Shared kill credit:** when an enemy dies, party members within 50 m of it get credit as if they had hit it. That
  means quest progress, and the kill rewards the server rolls for signed-in players (a guest's browser rolls its own).
- **Guests can party.** Parties are invite-only, so spam isn't a concern.
- **Flood control:** invites count toward the chat limit (5 in a burst, then one every 2 s).

## Protocol

These are additive messages, so `WORLD_PROTOCOL` is unchanged:

- Client → server: `{ t: 'party', op: 'invite', name }`, `{ op: 'accept' | 'decline', from }`, `{ op: 'leave' }`, and
  `{ op: 'kick' | 'lead', id }`.
- Server → client: `{ t: 'party', party: { id, leader, members: [{ id, name }] } | null }` and
  `{ t: 'partyInvite', from, name }`. The server's answers ("X joined the party.") come as `system` chat lines.

## Not built yet

- Parties that survive a reconnect or a server restart.
- Inviting from a player's name tag or the chat log (only by command for now).
- Loot rules and a shared XP split: every member who gets credit gets the full reward, as hitters already did.
- Party markers or waypoints in the world.
