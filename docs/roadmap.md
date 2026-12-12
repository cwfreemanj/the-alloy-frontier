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

## Where we are (12 Dec 2026)

Scored again five days on, by Claude's judgement as before, at Neal's asking. Since the 7 Dec scores, 41 pull requests have
merged (#138 to #178), and three scripted players played a whole first session ([playtest-2026-12-11.md](playtest-2026-12-11.md)).
The other three games' scores haven't changed.

| Area | WoW | GW2 | New World | Alloy, 30 Nov | Alloy, 7 Dec | **Alloy, 12 Dec** | Next target |
|---|---|---|---|---|---|---|---|
| Content | 10 | 9 | 7 | 1 | 3 | **4** | 3, passed |
| World size and art | 9 | 9 | 10 | 3 | 4 | **5** | 4, passed |
| Combat feel | 8 | 8 | 8 | 5 | 6 | **7** | 6, passed |
| Builds and classes | 9 | 9 | 7 | 3 | 4 | **5** | 5, reached |
| Crafting | 6 | 7 | 9 | 7 | 8 | **8** | 8, reached |
| Economy and trading | 9 | 9 | 8 | 3 | 6 | **6** | 6, reached |
| Social and guilds | 9 | 9 | 6 | 4 | 6 | **6** | 6, reached |
| Group endgame | 10 | 8 | 6 | 1 | 3 | **3** | 3, reached |
| Getting in | 6 | 8 | 2 | 9 | 9 | **9** | 9, reached |
| Servers and scale | 10 | 9 | 6 | 3 | 4 | **4** | 5, not yet |
| Future | 9 | 7 | 0 | 6 | 7 | **7** | 7, reached |
| **Total (of 110)** | **95** | **92** | **69** | **45** | **60** | **64** | |

The gap to New World has gone from 9 points to 5. Ten of the eleven "next" targets are reached; Servers isn't.

**What moved:**
- **Content (3 to 4):** Wheal Orla's three deep levels and the Knocker, the river, and the hidden ways with a secret boss and a
  legendary chest.
- **World and art (4 to 5):** townsfolk who walk their rounds, light that follows the time of day, the ground and grass, lower
  hills at the edges, and more enemies with models of their own in place of block figures.
- **Combat (6 to 7):** an effect and a sound for every skill, elements that burn, chill, stun and push, the new bow and staff
  kits, Shield Throw, enemies that shoot and cast, and weapons held properly.
- **Builds (4 to 5):** a choice of two at four mastery levels, and the Awakenings. New players don't meet this yet: after the
  whole first quest, none of the playtest's three had a skill.

**What held, and why:**
- **Group endgame (3):** two more bosses, but the Foundry Warden fell to three new players in ten seconds, and raids are
  switched off on the live server (their faults, found on 11 Dec, are fixed).
- **Servers (4):** nothing changed. The always-on server is waiting on the owner, by Mon 14 Dec.

**What would move them most before 16 Dec:** the always-on server; bosses whose health grows with the party, and raids
switched on; and a first skill before the Warden.

## Where we are (7 Dec 2026)

Scored again a week later, the same way: what each game offers players today, out of 10, by Claude's judgement. The three
games' scores haven't changed (WoW is in Midnight, Guild Wars 2 in Visions of Eternity, and New World still closes on 31
Jan 2027). Since 30 Nov, 65 pull requests have merged (#72 to #136).

| Area | WoW | GW2 | New World | Alloy, 30 Nov | **Alloy, 7 Dec** | Next target |
|---|---|---|---|---|---|---|
| Content | 10 | 9 | 7 | 1 | **3** | 3, reached |
| World size and art | 9 | 9 | 10 | 3 | **4** | 4, reached |
| Combat feel | 8 | 8 | 8 | 5 | **6** | 6, reached |
| Builds and classes | 9 | 9 | 7 | 3 | **4** | 5, not yet |
| Crafting | 6 | 7 | 9 | 7 | **8** | 8, reached |
| Economy and trading | 9 | 9 | 8 | 3 | **6** | 6, reached |
| Social and guilds | 9 | 9 | 6 | 4 | **6** | 6, reached |
| Group endgame | 10 | 8 | 6 | 1 | **3** | 3, reached |
| Getting in | 6 | 8 | 2 | 9 | **9** | 9, reached |
| Servers and scale | 10 | 9 | 6 | 3 | **4** | 5, not yet |
| Future | 9 | 7 | 0 | 6 | **7** | 7, reached |
| **Total (of 110)** | **95** | **92** | **69** | **45** | **60** | |

Nine of the eleven "next" targets are reached. The ranking is unchanged (WoW, Guild Wars 2, New World, Alloy), but the gap
to New World has gone from 24 points to 9.

### What moved

- **Content (1 to 3):**
  - a second quest chain (Bench Marks);
  - the contract board (three daily contracts and a weekly elite);
  - the first dungeon (the Foundry Depths and the Sow);
  - six new enemies, two for each path (21 kinds in all);
  - a first hour planned and checked against the game's own rules;
  - Wheal Orla's adit and 10-fathom level.

  About 5 to 10 hours of play before anything repeats, up from 1 to 3.
- **World and art (3 to 4):**
  - armour shown on the characters in every slot, on two playable base bodies;
  - the MegaKit trees on the three paths;
  - the forge, workbench, shop and windows in Neal's picture;
  - the title, character and Proficiencies screens;
  - area and battle music;
  - ore in sites, with quieter markers.
- **Combat (5 to 6):**
  - the dodge roll and shields;
  - hits weighted by the weapon, and heavy attacks marked red;
  - eight weapons with three skills each;
  - duels;
  - a boss with group mechanics;
  - enemies that each ask for something new.
- **Builds (3 to 4):** weapon skills and habits levelled by use, perks on the proficiency tree, set bonuses, and potions
  with herb effects.
- **Crafting (7 to 8):**
  - choosing the materials at the anvil and the workbench;
  - every material findable and forgeable;
  - sets and durability;
  - the Brew and Cut puzzles checked by the server;
  - the Masterwork forge's new look;
  - makers' marks and crafting orders.

  Ahead of WoW and Guild Wars 2 here, and close to New World.
- **Economy (3 to 6):**
  - the trading post (held in escrow, sold while you're away);
  - crafting orders;
  - trading materials;
  - standing with Bram and Orla;
  - Bram's shared stock;
  - the guild chest.
- **Social (4 to 6):**
  - friends with who's online;
  - clicking a player;
  - ignoring a player;
  - guild names over heads;
  - chat kept across reconnects;
  - looking for a group;
  - the party frame.
- **Group endgame (1 to 3):** the Foundry Depths for a party of up to five, looking for a group, duels, and the weekly elite.
- **Servers (3 to 4):** players and enemies are sent only when they're near (a third of the network traffic), and no
  freezes between areas.
- **Getting in (9, held):** the title screen's cinematic opening, the "waking the world" screen for returning players, and
  the first hour.
- **Future (6 to 7):** steady delivery, the world plan in stages, the creative director's asset pipeline, and 895 unit and
  60 browser tests.

### Where we're still behind

- **Content (3, against 7 to 10)** is still the biggest gap.
  - Above ground the map is the same size: the village, the trail, the quarry, the foundry and three paths.
  - There are two quest chains and one dungeon. The others have hundreds of hours.
- **Builds (4, against 7 to 9)** miss their target.
  - Every weapon's skills come in a line, so two players with the same weapon play the same.
  - There are no choices, specialisations or classes.
- **Group endgame (3, against 6 to 10):** one dungeon, no raids, no PvP beyond duels, and no seasons or gear to chase after.
- **World and art (4, against 9 to 10):**
  - Enemies on the paths borrow the Scavenger's and the Warden's models.
  - Most animations are borrowed.
  - The Depths and the mine are stand-in shapes.
  - There are no rivers yet and no second hub.
  - Most of this is the creative director's area.
- **Servers (4, against 6 to 10)** miss their target.
  - It's still one process with a 64-player cap, on Render's free plan.
  - A first visit waits about a minute while the server wakes. The always-on server (about $7 a month) is waiting on the
    owner.
  - 64 players have never been tried on Render.
- **Economy (6)** has no buy orders and no price history, and regional prices are only a design (#88).
  - It also has no players yet: a market needs people.

### What would move the scores most next

1. **Content:**
   - Wheal Orla's deeper levels and their guardian (world plan stage 3, part 2). **Built 7 Dec** (#138).
   - the rivers (stage 4). **Built 7 Dec:** one river, from falls by the West gate to a mere by the Sunken Grove
     ([rivers.md](rivers.md));
   - a second hub town;
   - a third quest chain;
   - **the hidden ways** (Neal, 7 Dec): portals that only show to players who earned them, to caves with a blueprint and
     what makes it. Built ([pockets.md](pockets.md)): part 1, the three ways and two chests; part 2, the Deepwood's
     secret boss and its legendary chest.
2. **Builds:** make the weapon skills a choice (a tree, or a few slots to fill from more skills). **Built 7 Dec:** from mastery 6,
   each weapon lesson is one of two, so each weapon can be played 16 ways ([weapon-skills.md](weapon-skills.md), section 2).
   Specialisations and classes are still to come.
3. **Servers and getting in:** the always-on server, the owner's decision (about $7 a month).
4. **Group endgame:** a second dungeon, or the mine's guardian as a group fight, and PvP beyond duels.
5. **Art:** the creative director's own models for the paths' enemies and the mine, and animations.

New World closes in eight weeks. Its players valued crafting, gathering and a market: those three are now the game's
strongest areas, and content is what still stands in the way.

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

**Status (2026-12-07): built for the eight weapons the game has, with choices. Each weapon teaches five lessons (three
skills and two passives). Everyone learns the first; at mastery 6, 9, 12 and 18 each lesson is one of two (16 new skills, 16
new passives). The first choice is free and changing one costs 20 coins, on the Skills screen. The server refuses a skill
that isn't chosen. See [weapon-skills.md](weapon-skills.md), section 2. This is what Builds missed its 5 for on 7 Dec; it
reached it on 12 Dec.**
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
- **Effects with flair (8 Dec 2026, Neal: "put some special effects and some visual effects on it"):**
  ([combat-effects.md](combat-effects.md)).
  - Part 1 is built:
    - an effects toolkit: pooled glowing particles, weapon trails, thick lightning, marks on the ground, and flashes of real
      light;
    - a new Storm Arc;
    - trails on every swing;
    - hits that flash;
    - a "Reduce flashes" setting.
  - Part 2 is built: each of the 40 weapon skills has its own look, from its motion and its traits, grander with the
    mastery that teaches it; arrows and bolts have trails and landings, and Slow Match is a fireball that explodes.
  - Part 3 is built: each enemy has an element (fire, ice, glass, grove, stone, the mere) and its blows land in it: swipes
    across exactly their arc, eruptions over exactly their circle, jets, spikes, claw rakes, slag and spore clouds. Heavy
    blows smoulder as they wind up, and enemies fall in a last burst. The ground warnings are unchanged.
  - Part 4 is built (9 Dec): sounds for all of it.
    - The Storm Arc thunders.
    - Each kind of weapon skill has its own sound: Knell rings like a bell, and Felling Cut shakes the ground.
    - Bows twang, staffs shimmer, and Slow Match explodes.
    - Enemies' blows sound in their element.
    - All are made in code, as the game's other sounds are.
- **Enemies that throw and cast (8 Dec 2026, Neal: "I would rather the enemies have distance and magic attacks for
  now"; [ranged-enemies.md](ranged-enemies.md)):** built, waiting for review.
  - Six existing enemies attack from a distance: the Glass Wisp, the Thorn Scavenger, the three path bosses and the
    Merewife.
  - Shots and spells fly down a lane marked on the ground. The server decides what they hit.
  - Each attack is one of three kinds:
    - a single target;
    - several hits (a volley);
    - an area that bursts where it lands, its circle marked on the ground and its damage falling off toward the rim.
  - A guard held with a shield stops more of them than a weapon's guard. Armour counts half against a spell.
  - Player staffs and wands come later.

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
     Epic, legendary and mythic ore come from there, deeper being rarer. Built (7 Dec): Wheal Orla, from its adit down
     to the 100-fathom level and the Knocker, [mine.md](mine.md).
  4. **Rivers:** one flowing past the village (a riverfront) into the Sunken Grove, with fords and bridges. Built
     (7 Dec): falls out of the ridge by the West gate, a bridge on the Ashfall road, a jetty below the palisade, a ford
     on the way to the Canopy Ruin, and a mere just west of the Sunken Grove, [rivers.md](rivers.md). It ends beside the
     grove, not in its pool: the grove's middle is full of what the plan placed there, which saves refer to.

### 9. Crafting (Crafting 7 → 9). Agents.

**Status (2026-12-06): built. Set bonuses came with the forge's rules ([forge-rules.md](forge-rules.md), "Sets"). Pieces
made in the world carry their maker's mark, and players post crafting orders that crafters fill with pieces they made
([crafting-orders.md](crafting-orders.md)).**
- Set bonuses for blueprint sets.
- Masterwork signatures: the maker's mark shows on the item and in the trading post.
- Crafting orders: players post "make me X" with payment held in escrow.
- **The forge's hand (9 Dec 2026, Neal: levels should matter at the anvil; [forge-hand.md](forge-hand.md)):** built,
  waiting for review.
  - The Masterwork board grows with the piece: a first iron sword is a gentle 5×5; finer pieces are bigger billets, up
    to 7×7, with squares holding up to 5 stress.
  - Blacksmithing mastery teaches a new strike every 10 levels: the set hammer, the sledge, drawing out, the flatter and
    the fuller.
  - It's the first of four parts. Next come Awakenings: abilities forged into the hidden ways' named pieces.

## Rules for all of this

- Server authority, shared rules in `packages/`, tests with every PR, and a dev log entry. Nothing changes here.
- The protocol stays backward-tolerant; bump `WORLD_PROTOCOL` only when a change can't be.
- Anything that costs money, or changes Render or Neon, waits for the owner's approval.
