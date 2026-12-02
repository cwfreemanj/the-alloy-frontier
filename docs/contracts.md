# Contracts: the contract board

Roadmap item 2 (Content, see [roadmap.md](roadmap.md)), first part. The second quest chain comes in a later PR.

## What players get

There is a contract board on the village square, between the well and Bram's stall. Walk up to it and press E.

- **Every day** (from 00:00 UTC) it posts three contracts:
  - a **hunt**: defeat 1–5 enemies of one kind, from the trail scavengers to the frontier paths' beasts;
  - a **delivery**: bring iron ore, ironwood, ironglass or emberleaf;
  - a **forge order**: make one or two pieces at the anvil or the workbench. About a third of the days it asks for one
    Masterwork piece instead.
- **Every week** (from Monday 00:00 UTC) it posts one bigger contract: defeat an elite (the Foundry Warden, the
  Magma Warden, the Frost Colossus or the Grove Matriarch). It pays 200 coins, 400 adventurer XP and a blueprint.
- A player holds up to **three** contracts at a time. Contracts open after the player first speaks with Orla.
- Hunts and forge orders count from when the contract is taken. A delivery is taken from the pack at turn-in.
- Turn a finished contract in at the board for coins and adventurer XP. Each contract pays once per character.
  A contract can be dropped anywhere, which loses its progress; it can then be taken again.
- When the day or the week ends, its contracts leave the board, along with any progress on them.

The board is the same for every player on a day: it comes from the date, not the player.

## How it works

- **Rules:** `packages/session/src/contracts.ts`, shared by the browser (guests) and the world server (accounts).
  - `contractBoard(now)` builds the day's three contracts and the week's one from a seeded random generator
    (`contracts:day:<day>`, `contracts:week:<week>`). Contract ids are `d<day>.hunt|deliver|forge` and `w<week>`.
  - The pools only ask for things a player can find: enemies that spawn, and materials from nodes.
- **Authority:**
  - The client sends `{ k: 'contract', op: 'take' | 'turnIn' | 'drop', id }`. The server checks the range
    (`RANGE.board`, 3 m from `CONTRACT_BOARD`, except for drop), that the contract is on today's board, the limit, and
    the progress.
  - Progress is counted only by the authority: `Session.recordKill` (kills it credits) and `Session.forge` (pieces it
    makes) call `contractEvent`. A delivery is checked against the inventory, and taken from it, at turn-in.
  - Rewards are the contract's own (`reward.coins`, `reward.xp`). The weekly blueprint is `questBlueprint(createdAt,
    'contract:<id>')`, so the same character and week always get the same one.
- **Save:** `SessionData.contracts?: { taken: [{ id, n }], done: [id] }`. It's optional, so older saves load
  unchanged, and `validContracts` checks it on load and on upload. Entries from an earlier board are dropped the next
  time the board is read.
- **Protocol:** one new action (`contract`). It is additive, so `WORLD_PROTOCOL` is unchanged. An old server ignores
  it as a malformed action.
- **Client:** `apps/web/src/ui/ContractBoard.ts` (the panel); `apps/web/src/world/ContractBoardProp.ts` (posts,
  a plank face and pinned notices, built from boxes). Progress shows as toasts.

## Not done yet

- **Escort contracts** (on the roadmap) need an NPC that walks a route with the player. They wait for the second
  quest chain, which needs moving NPCs too.
- **The board model:** it's made of boxes. The creative director may want to replace it with an authored model.
- **A contract tracker in the HUD:** progress shows only as toasts and on the board for now.
- **Tuning (F3):** rewards and counts are first values.
