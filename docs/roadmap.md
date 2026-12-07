# Roadmap: raising every score

Written 2026-11-30, after a comparison with World of Warcraft, Guild Wars 2 and New World: Aeternum. The goal from
the owner is to raise **every** score. Each workstream below names its target, what moves it, who owns it, and what
needs the owner's approval (hard rule 3: no paid services, infrastructure or deploys without it).

Owners:
- **TD** is the technical director (Neal): server, accounts, persistence, protocol.
- **CD** is the creative director (cwfreemanj, they/them): models, animation, world art.
- **Agents** are the coding agents, working on branches and PRs as usual.

## Where we start

| Area | Now | Target (next) | Target (later) |
|---|---|---|---|
| Content | 1 | 3 | 5 |
| World size and art | 3 | 4 | 6 |
| Combat feel | 5 | 6 | 7 |
| Builds and classes | 3 | 5 | 6 |
| Crafting | 7 | 8 | 9 |
| Economy and trading | 3 | 6 | 7 |
| Social and guilds | 4 | 6 | 7 |
| Group endgame | 1 | 3 | 5 |
| Getting in | 9 | 9 | 10 |
| Servers and scale | 3 | 5 | 6 |
| Future | 6 | 7 | 8 |

**Timing:** New World: Aeternum's servers close on 2027-01-31. Its players valued crafting, gathering and a
player-run economy. The "next" column is what we'd want ready for them.

## Order of work

These are ordered by how much each item moves the scores for the work. One PR per item.

### 1. Economy: a trading post (Economy 3 → 6, Crafting +1, Future +1). Agents, TD reviews.

**Status (2026-11-30): built, see [trading-post.md](trading-post.md).**
- **What players get:**
  - list items, blueprints and materials for coins;
  - buy from anyone, even while they're offline;
  - take what sold (or what didn't) from Bram's stall.
- **How the server keeps it:**
  - It holds the goods in escrow, saved in the key-value storage like guilds.
  - Buying is one transaction: the coins go to the seller's mailbox and the goods to the buyer's.
  - A small listing fee takes coins out of the game.
- **Also unlocks** trading materials, which the trade window can't do.

### 2. Content: contracts and a second quest chain (Content 1 → 3). Agents; CD for any new NPC.

**Status (2026-12-04): the contract board is built (hunt, delivery and forge orders, plus a weekly elite), see
[contracts.md](contracts.md), and so is the second quest chain, see [bench-marks.md](bench-marks.md). Escort contracts are
still to do.**
- **A contract board in Emberhold** with daily and weekly contracts made from the areas' enemies, nodes and
  recipes: hunt, gather, forge-to-order and escort. They pay coins, XP, materials and sometimes a blueprint.
  - Contracts are generated from the content we have, so they multiply hours without new art.
- **A second quest chain** after "The Edge You Make" that leads players through the three frontier paths, ending
  at a boss.

### 3. Builds: weapon disciplines (Builds 3 → 5, Combat +1). Agents; CD for new animations.

**Status (2026-12-04): built for the eight weapons the game has, three skills and two passives each, see
[weapon-skills.md](weapon-skills.md). They come in a line, not a tree: there's no choice between them yet.**
- Each weapon family (sword, mace, spear, axe, shield) gets a discipline tree, levelled by using it. Each tree has
  2-3 active skills on the skill bar and passives.
- Weapon XP and the skill bar already exist, so this builds on them.
- New skills reuse existing clips at first. The CD replaces them with real animations over time.

### 4. Group endgame: the first dungeon (Group endgame 1 → 3, Content +1). Agents; CD for the boss model.

**Status (2026-12-05): built: the Foundry Depths with their boss, the Sow ([foundry-depths.md](foundry-depths.md)), and a
looking-for-group list ([parties.md](parties.md)).**
- **The Foundry Depths:** a server-run instance for 1-5 players (one per party), with three rooms and a boss with
  mechanics that need a group.
  - It uses the existing EnemySim on a separate collider set.
  - It drops unique blueprints.
- Then a looking-for-group list in the people list, so solo players can find a party.

### 5. Social (Social 4 → 6). Agents.

**Status (2026-12-05): built. Guild names over heads, ignoring a player, the guild bank (a guild chest at Bram's stall)
and chat history across reconnects and reloads ([guilds.md](guilds.md), [chat.md](chat.md)); the friends list with
online status was built 2026-12-01 ([friends.md](friends.md)).**
- Guild tags over heads.
- Mute and ignore.
- A friends list with online status.
- Chat history kept for the session across reconnects.
- A guild bank: shared storage, using the trading post's escrow code.

### 6. Servers and scale (Servers 3 → 5, Getting in +1). TD; one step needs approval.

**Status (2026-12-05): interest management is built (see [perf/2026-12-05-evaluation.md](perf/2026-12-05-evaluation.md)),
and so is the "waking the world" screen for returning players ([waking.md](waking.md)). The cold start itself still
needs the owner's decision.**
- **Interest management:** send each player only the players and enemies near them. This cuts bandwidth and raises
  the 64-player cap.
- **No cold start:** the free server sleeps after 15 minutes, so a new player waits about a minute.
  - **Needs the owner's approval:** an always-on Render instance (about $7 a month), or another way to keep it awake
    that the owner chooses.
- A clear "waking the world" screen while it starts, so the wait doesn't look broken. Built for returning players (the
  browser keeps a copy of the game); a first visit still sees Render's own page.

### 7. Combat feel (Combat 5 → 6). Agents; CD for effects and animations.

**Status (2026-12-06): built. Hit-stop and camera shake are tuned by weapon weight and by what the hit did, and heavy
attacks' ground markers are red and pulsing, light ones amber ([combat-feel.md](combat-feel.md)). Each path has two new
enemy types, each asking something new of the player ([enemies.md](enemies.md)), and duels are built
([duels.md](duels.md)).**
- Hit-stop and camera shake tuning.
- Enemy telegraphs (ground markers before heavy attacks).
- Two new enemy types per frontier path.
- PvP duels: both players agree, there's no loot, and the server decides hits as it does for enemies.

### 8. World and art (World 3 → 4). CD leads; Agents build tools and wiring.
- **Player models:** more of them, with hair, armour and colour choices.
- **Emote animations:** the clip list is in `docs/chat.md`.
- **A second hub:** a frontier camp town past the quarry, with its own vendor.
- **Agents' part:** the procedural world dressing (the workshop kit) and loading the CD's assets.
- **The world plan (Neal, 6 Dec 2026),** each stage its own pull request:
  1. **The first hour and ore.** Built: [first-hour.md](first-hour.md). The surface tops out at rare; ore comes in sites
     on the zone rims, and the rarity ring shows only under the node you aim at.
  2. **Trees** from Quaternius's Stylized Nature MegaKit (CC0), on the three paths first.
  3. **A mine everyone shares:** a cave mouth in the quarry, a shallow surface cave, then levels of rooms going down.
     Epic, legendary and mythic ore come from there, deeper being rarer. First part built (7 Dec): Wheal Orla's adit and
     its 10-fathom level, [mine.md](mine.md). The deeper levels and their guardian are next.
  4. **Rivers:** one flowing past the village (a riverfront) into the Sunken Grove, with fords and bridges.

### 9. Crafting (Crafting 7 → 9). Agents.

**Status (2026-12-06): built. Set bonuses came with the forge's rules ([forge-rules.md](forge-rules.md), "Sets"). Pieces
made in the world carry their maker's mark, and players post crafting orders that crafters fill with pieces they made
([crafting-orders.md](crafting-orders.md)).**
- Set bonuses for blueprint sets.
- Masterwork signatures: the maker's mark shows on the item and in the trading post.
- Crafting orders: players post "make me X" with payment held in escrow.

## Rules for all of this

- Server authority, shared rules in `packages/`, tests with every PR, and a dev log entry. Nothing changes here.
- The protocol stays backward-tolerant; bump `WORLD_PROTOCOL` only when a change can't be.
- Anything that costs money, or changes Render or Neon, waits for the owner's approval.
