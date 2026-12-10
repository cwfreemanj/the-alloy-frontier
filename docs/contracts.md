# Contracts: the contract board

Roadmap item 2 (Content, see [roadmap.md](roadmap.md)), first part. The second quest chain comes in a later PR.

## What players get

There is a contract board on the village square, between the well and Bram's stall. Walk up to it and press E.

**Quest tiers (9 Dec 2026):** every contract, and every story quest, has a tier, common to mythic, coloured like gear and
materials. "Quest tiers" below says how a tier is worked out and what it pays.

- **Every day** (from 00:00 UTC) it posts four contracts:
  - a **hunt**: defeat 1–5 enemies of one kind, from the trail scavengers to the frontier paths' beasts (common or
    uncommon);
  - a **bounty**: one or two of the hardest (a Clinker, a Penitent, a Woodwose, or the Foundry Warden: rare);
  - a **delivery**: bring a material the surface's deposits give: half the days a common one, a third uncommon, the rest
    rare;
  - a **forge order**: make one or two pieces (common), one Masterwork piece (uncommon), or one piece that comes out rare
    or better (rare).
- **Every week** (from Monday 00:00 UTC) it posts three bigger ones:
  - **epic**: defeat a path's elite (the Magma Warden, the Frost Colossus or the Grove Matriarch);
  - **legendary**: The Knocker, the Merewife, legendary ore from Wheal Orla, or a legendary piece to order;
  - **mythic**: mythic ore from the bottom of Wheal Orla (even weeks), or a mythic piece to order.
- A player holds up to **three** contracts at a time. Contracts open after the player first speaks with Orla.
- Hunts and forge orders count from when the contract is taken. A delivery is taken from the pack at turn-in.
- Turn a finished contract in at the board for coins and adventurer XP. Each contract pays once per character.
  A contract can be dropped anywhere, which loses its progress; it can then be taken again.
- When the day or the week ends, its contracts leave the board, along with any progress on them.

The board is the same for every player on a day: it comes from the date, not the player.

## How it works

- **Rules:** `packages/session/src/contracts.ts`, shared by the browser (guests) and the world server (accounts).
  - `contractBoard(now)` builds the day's three contracts and the week's one from a seeded random generator
    (`contracts:day:<day>`, `contracts:week:<week>`). Contract ids are `d<day>.h1|h2|dl|fo` and `w<week>.e|l|m` (before 9 Dec: `d<day>.hunt|deliver|forge` and `w<week>`; those were dropped from saves the next time the board was read, so contracts held on the day this changed were lost).
  - The pools only ask for things a player can find: enemies that spawn, and materials from nodes.
- **Authority:**
  - The client sends `{ k: 'contract', op: 'take' | 'turnIn' | 'drop', id }`. The server checks the range
    (`RANGE.board`, 3 m from `CONTRACT_BOARD`, except for drop), that the contract is on today's board, the limit, and
    the progress.
  - Progress is counted only by the authority: `Session.recordKill` (kills it credits) and `Session.forge` (pieces it
    makes) call `contractEvent`. A delivery is checked against the inventory, and taken from it, at turn-in.
  - Rewards are the contract's own (`reward`), set by its tier ("Quest tiers" below). Its blueprint is `secretBlueprint` at exactly
    the tier's rarity, seeded by the character and the contract, so the same character and contract always get the same
    one.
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
- **Tuning (F3):** rewards and counts are first values.

## Quest tiers (9 Dec 2026)

The creative director asked for tiers for quests like those of gear and materials, decided by what a quest asks (the
resources, the enemies), and rewarding accordingly: titles, coins, blueprints, gear or rare resources.

**How a contract's tier is worked out** (`contractTier`, `packages/session/src/contracts.ts`):
- **A hunt:** by how dangerous its quarry is (`THREAT`): a scavenger or a puckfist common; a path's regulars, the
  sentinels, wisps and tuyères uncommon; the Clinker, the Penitent, the Woodwose and the Foundry Warden rare; the paths'
  elites epic; The Knocker and the Merewife (level 30 and more, for a group) legendary. A big hunt (five or more) is one
  higher.
- **A delivery:** by its material's rarity. A big load of a common one (eight or more) is uncommon.
- **A forge order:** by the rarity it asks for; a Masterwork piece is at least uncommon.

**What each tier pays** (STAND-INS for the creative director; `TIER_PAY` and `tierReward`):

| Tier | Coins | XP | And |
|---|---|---|---|
| Common | 30 | 60 | — |
| Uncommon | 60 | 120 | 2 uncommon materials |
| Rare | 120 | 240 | a rare blueprint |
| Epic | 250 | 480 | an epic blueprint, 2 epic materials |
| Legendary | 500 | 900 | a legendary blueprint, 2 legendary materials, a title |
| Mythic | 1000 | 1800 | a mythic blueprint, a mythic material, a title |

A hunt or a delivery adds a little for its size (5 a kill, 3 a material, 10 a piece).

**Against the rarity rule** ([first-hour.md](first-hour.md) section 2): the epic and higher rewards make the board a
source of epic, legendary and mythic, beside the mine and the hidden ways. The week's boss contract pays epic for a
path's elite on the surface; the legendary and mythic ones need the mine or a hidden way to finish, and pay every week.
Both directors agreed on 9 Dec (D49 in [GDD v0.7](GDD-v0.7.md)). The creative director asked that each reward match the
effort its contract takes; the amounts above are still theirs to tune.

**Titles (honours):** earned once, by a deed, and shown above the name like the skill titles (`HONOURS` in
`packages/game-rules/src/titles.ts`; saved in `progression.honours`). Knocker's Bane, Mere-Breaker, Lodefinder and
Masterhand (legendary contracts), Deepfinder and Mythwright (mythic), and Surveyor of the Three Paths for finishing the
epic story quest "Bench Marks". The names are STAND-INS.

**Story quests:** "The Edge You Make" is rare (it ends at the Foundry Warden), "Bench Marks" epic (all three paths' bosses).
Their rewards are as they were, plus the Surveyor title for "Bench Marks".

**In the game:**
- **The tracker** (top right) shows the story step with a bar for each thing it asks, then the contracts held, each with
  its tier's colour and a bar.
- **The quest log (N):** in the middle of the screen. Active (the story quest, its steps, the contracts held), Contract
  board (what's on offer, with rewards), Completed, and Titles (show one above your name). N answers "no" to a waiting
  question (a party invite) before it opens the log.
- **The contract board** has a row for today and one for the week, each notice in its tier's colour, with everything it
  pays.
- **Notifications** take the colour of what they're about: gathering, loot, pickups, chests, found and learned blueprints,
  forged pieces, contracts and story steps. A warning stays a warning.

## Ubrella, the herb-wife (9 Dec 2026)

A new person in Emberhold (the creative director's Peasant Girl model), south-east of the square by the road in. She
specialises in herbs and cooking. Talking to her: what every herb adds to a potion, its rarity, the Alchemy it needs and
how many you carry; how to brew with them; and cooking, which she says isn't ready yet (it isn't in the game). Nothing
she does changes the character, so there's nothing new for the server to check.
