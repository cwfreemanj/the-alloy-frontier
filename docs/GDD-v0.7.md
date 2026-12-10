# Alloy: Game Design Document v0.7

**The game against its original design, what it holds now, and where it goes next.** An update to
[GDD v0.6](GDD-v0.6.md) (28 Nov 2026), written 9 Dec 2026.

- **The game is called Alloy** (renamed from Alloy Frontier on 30 Nov). Internal ids keep the old name on purpose
  (see `AGENTS.md`).
- **The original design is GDD v0.4**, *MMORPG GDD v0.4: Browser-First Development Blueprint* (20 Nov 2026). It is a
  Word document kept outside the repository. [v0.5](GDD-v0.5.md) and [v0.6](GDD-v0.6.md) recorded the results against
  it; this version checks the whole game against it again (section 1).
- **Everything earlier versions say that this one doesn't change stays in force.** Section numbers like "v0.4 §12"
  refer to that version.
- **Status words as before:** CONFIRMED, ACCEPTED, PROVISIONAL, PROPOSED, BUILT (in the live game, with tests) and
  STAND-IN (built so the rest can work, to be replaced by the owner's version). Added here: **AFTER THE TURN-IN**
  (approved, scheduled after the hand-in of about 17 Dec).

---

## 1. Against the original design (GDD v0.4)

Checked on 9 Dec 2026 against the live code (`main` at `1ed6df5`), the docs and v0.4 itself.

| v0.4 criterion | Status |
| --- | --- |
| §12 success criteria 1–9: a connected region, a longsword moveset, fights won by timing and equipment, gathering while exploring, an understandable forge, a specialization, gear you can feel, the final fight, save and resume | **Met** |
| §12.10: the player finishes wanting another recipe, region or weapon | **Met, by report:** the creative director's friends played to level 35 and said the game was really good (section 1.1) |
| §5.4 required slice content (13 items) | **All met**, most of them many times over (section 4) |
| §5.6 required pieces (novice and master blades from the same steel, the buffer, a puzzle step) and stretch goals (an item ability, ore variation) | **All met** (the Storm Arc; deposit traits) |
| Gates M0–M3, prototypes A–D, tickets AF-001 to AF-009 | **Passed** (v0.5) |
| §8.5 M4 quality gate | **Accepted by the owner on 9 Dec** (section 1.1), and released as [`v0.1.0`](https://github.com/cwfreemanj/the-alloy-frontier/releases/tag/v0.1.0) the same day |

### 1.1 M4: accepted (9 Dec)

Neal accepted M4 on 9 Dec 2026 on this evidence ([M4.md](M4.md)):
- **Playthroughs:** the creative director's friends played the game, up to level 35 as reported. They said it was
  really good, and none of them reported lag or frame spikes. This is reported second-hand: no per-player rows or
  F1–F5 answers were written down. Neal can confirm the details with them.
- **Performance:** measured on the technical director's laptop (passes on all three presets). In place of a report
  from the creative director's own machine, the owner accepts the testers' report of no lag.
- **Feel and clarity:** in Neal's words, "for the most part, I think you've corrected all the ones that I was having
  an issue with" (the 29 Nov and 2 Dec playtest notes, [playtest-2026-11-29.md](playtest-2026-11-29.md),
  [playtest-2026-12-02.md](playtest-2026-12-02.md)). He'll name anything else to target as play goes on.
- **Automated:** the full-loop browser test plays from a new game to the quest summary on every run.

### 1.2 v0.4's long-term vision: built, partly built, not started

v0.4 §5.5 kept servers, saves, alchemy, jewelry, several weapon families, trade and guilds out of the slice, as future
systems. Most of them are now built.

**Built:**
- **One shared online world** with accounts, server-owned characters and saves (v0.4 §6.10–6.11).
- **Progression at v0.4's own sizes** (§2.2): adventurer rank to 50, weapon mastery to 30 per family, professions to
  100. Rarity runs Common to Mythic (§2.6).
- **Eight weapon families** (§2.3): longsword, short sword, greatsword, axe, mace, dagger, staff and bow, each with five
  lessons and choices from mastery 6.
- **Accessories and alchemy** (§4.16): rings, necklaces and capes; potions from herbs.
- **A profession network** (§4.14): Smithing, Crafting and Alchemy, rooted in mining, woodcutting and herbalism, with
  item branches, perks and titles.
- **Trade** (§4.9, §4.17): giving, a trade window, the trading post (held in escrow), crafting orders and makers' marks.
- **Social:** guilds, parties, friends, chat and duels.
- **Places:** a dungeon, a shared mine, three hidden ways with a secret boss, a river, raids on the village, and an
  adaptive world that raises enemy levels where strong players farm.

**Partly built:**
- **Enchanting** (§4.15) is one perk (Enchanter, "a minor imbuement"), not its own profession yet.
- **Item abilities** (§2.6, §4.15): the Storm Arc is the only one so far. It is wired by hand in about 40 places, so
  more abilities need a general system first: the Awakenings (section 5.1) build it.
- **Player magic:** the staff is a weapon family; spells through staffs and wands come later (section 5.2).
- **The Meridian lore** (§1.3) shows only in flavour text. v0.4's three factions (§1.4) are not in the game.
- **Faction reputation** (§2.2) became standing with Bram and Orla ([reputation.md](reputation.md)).
- **Rare item renaming** (§4.18): the item format has a `customName`; players can't set it yet. Makers' marks are built.
- **The adaptive world** (design backlog §2): enemy levels rise with pressure; damage-type adaptation is not built.
- **Remappable controls** (§4.13, §6.1): the input layer supports bindings; there's no settings screen for them.

**Not started:**
- the spear and the tech gauntlet, and the two-weapon loadout (§2.3, §2.4);
- companions, taming and breeding; mounts; housing; territory; open-world PvP; factions.

---

## 2. Since v0.6: what's built

Pull requests #54 to #151 merged between 28 Nov and 9 Dec (v0.6 covered up to #53). By area, with each one's page:

| Area | What | Page |
| --- | --- | --- |
| The world | Three new paths (Ashfall Rift, Rimeglass Hollow, Thornveil Deepwood), three zones each, with ore sites, camps and ruins | [frontier-systems.md](frontier-systems.md), [frontier-stage-2.md](frontier-stage-2.md) |
| | The first hour, and ore in sites on the zone rims; the surface tops out at rare | [first-hour.md](first-hour.md) |
| | Wheal Orla, the mine everyone shares, from its adit down to the 100-fathom level and the Knocker | [mine.md](mine.md) |
| | The river, from falls by the West gate to a mere by the Sunken Grove | [rivers.md](rivers.md) |
| | The hidden ways: the Hornito, the Moulin and the Hrofsele, whose secret boss is the Merewife | [pockets.md](pockets.md) |
| Content | A second quest chain, "Bench Marks" | [bench-marks.md](bench-marks.md) |
| | The contract board: three daily contracts and a weekly elite | [contracts.md](contracts.md) |
| | The first dungeon, the Foundry Depths, and its boss, the Sow | [foundry-depths.md](foundry-depths.md) |
| | Six more enemies, two per path; then thrown and cast attacks for six of them | [enemies.md](enemies.md), [ranged-enemies.md](ranged-enemies.md) |
| Combat | Six more weapon families, 40 weapon skills with choices, the dodge roll and shields | [weapon-families.md](weapon-families.md), [weapon-skills.md](weapon-skills.md) |
| | Hit-stop, camera shake and ground warnings by weight; duels | [combat-feel.md](combat-feel.md), [duels.md](duels.md) |
| | Effects and sounds: a new Storm Arc, weapon trails, each skill's look, enemies' blows in their element | [combat-effects.md](combat-effects.md) |
| Crafting | Tools as items, item branches, durability and repairs | [frontier-stage-3.md](frontier-stage-3.md), [frontier-stage-4.md](frontier-stage-4.md), [frontier-stage-7.md](frontier-stage-7.md) |
| | The creative director's blueprint generator in place of the stand-in (AF-020) | [frontier-systems.md](frontier-systems.md) |
| | Each piece made the way it really would be; choosing the materials at the anvil and the bench; sets | [forge-processes.md](forge-processes.md), [forge-rules.md](forge-rules.md) |
| | Herbs in potions; the Brew and Cut puzzles checked by the server | [alchemy.md](alchemy.md) |
| | Crafting orders and the maker's mark | [crafting-orders.md](crafting-orders.md) |
| Economy | The trade window (items, scrolls and materials), the trading post, standing with Bram and Orla, Bram's shared stock, selling many things at once | [trading.md](trading.md), [trading-post.md](trading-post.md), [reputation.md](reputation.md) |
| Social | Guilds and the guild chest, parties and looking for a group, friends, ignoring, chat kept across reconnects | [guilds.md](guilds.md), [parties.md](parties.md), [friends.md](friends.md), [chat.md](chat.md) |
| Looks | Armour on the characters in every slot, two base bodies, the new menus and stations, the MegaKit trees, area and battle music | [armour-lab.md](armour-lab.md), [menus.md](menus.md), [music.md](music.md) |
| Servers | Players and enemies sent only when near; the "waking the world" screen | [perf/2026-12-05-evaluation.md](perf/2026-12-05-evaluation.md), [waking.md](waking.md) |

The scores against World of Warcraft, Guild Wars 2 and New World are kept in [roadmap.md](roadmap.md).

---

## 3. Decision register additions (v0.7)

| ID | Area | Decision | Status |
| --- | --- | --- | --- |
| D28 | Name | **The game is called Alloy.** Internal ids keep `alloy-frontier` (storage keys, the server handshake, the service and the address). | CONFIRMED 30 Nov |
| D29 | Direction | **Raise every score** against WoW, Guild Wars 2 and New World ([roadmap.md](roadmap.md)). New World's servers close on 31 Jan 2027; crafting, gathering and a player market are what its players valued. | CONFIRMED 30 Nov |
| D30 | The world | **Three frontier paths** from the village's gates, each with three zones, deeper being rarer, planned from one seed. Saves refer to the plan's ids, so they never move. | BUILT (the frontier stages, from 29 Nov) |
| D31 | Rarity | **The surface tops out at rare.** Epic, legendary and mythic materials come from below the world: the mine, the Depths and the hidden ways. | CONFIRMED 6 Dec (Neal); BUILT |
| D32 | Gathering | **Tools are items** with a tier; a tool below a node's tier risks breaking and losing the node. Gear wears and is repaired at Orla's. | BUILT; numbers STAND-IN for the creative director |
| D33 | Crafting | **Item branches** under each discipline; **choosing the materials** at the anvil and the bench; **set bonuses**. Gear is capped at level 30. | BUILT; numbers STAND-IN |
| D34 | Builds | **Each weapon teaches five lessons**; at mastery 6, 9, 12 and 18 each is one of two (16 ways to play each weapon). Changing a choice costs 20 coins. The server refuses a skill that isn't chosen. | CONFIRMED 7 Dec (Neal); BUILT |
| D35 | Economy | **The trading post** holds goods in escrow and sells while you're away; a listing fee takes coins out of the game. **Crafting orders** hold the payment the same way. | BUILT |
| D36 | Standing | **Standing is per person, not per faction:** Bram and Orla each keep their own, raised by trading and paying. Bram's daily blueprints are the same for everyone and limited for the whole world. | BUILT |
| D37 | Groups | **Instances per party** (the Foundry Depths, the hidden ways): one copy per party, up to five players. The mine is shared by everyone. | BUILT |
| D38 | Hidden ways | **Portals that show only to characters who earned them,** to caves with a blueprint and what makes it; each chest once per character. Names chosen by Neal on 8 Dec: the Hornito, the Moulin, the Hrofsele, the Merewife. | BUILT (#142, #143); names #145 |
| D39 | Enemies | **Enemies that throw and cast,** each attack a single target, a volley or an area burst; the server flies the shots and decides what they hit. A shield's guard stops more of them. The six attack names were approved by Neal on 9 Dec. | BUILT (#150) |
| D40 | Look and sound | **Combat effects and sounds made in code,** kept in a few tables so the creative director can change them; a "Reduce flashes" setting. | BUILT (#146–#148, #151) |
| D41 | Names | **Player-facing names are real words whose meaning tells the story**, checked before they're proposed. Renaming what exists is the owner's call. | CONFIRMED |
| D42 | Quality gate | **M4 accepted by the owner** on the testers' reports (section 1.1). | CONFIRMED 9 Dec (Neal) |
| D43 | The forge's hand | **Levels matter at the anvil:** Masterwork boards grow with the piece (5×5 to 7×7), and Blacksmithing teaches a new strike every 10 levels, which the server refuses until it's learned. | APPROVED 9 Dec (Neal); part 1 open as #152 |
| D44 | Awakenings | **Abilities forged into the hidden ways' named pieces:** two per way, a weapon and an armour piece, awakened only with the right signs, with clues in short notes on the blueprint. A registry of abilities replaces the Storm Arc's hand wiring. | APPROVED 9 Dec (Neal); parts 2–4 |
| D45 | The wider world | **A way out of the valley:** the Carrier runs the Compact's road to a second town, the Mansio, with its own residents and trader, on a route network more towns can join. Then a third quest chain. | APPROVED 9 Dec (Neal); AFTER THE TURN-IN |
| D46 | Records | **A leaderboard, for the prototype and testing:** to keep track of players' records. Neal, 9 Dec: "probably just going to be for prototype and testing purposes, and we'll either remove it or replace it with something more designed." | APPROVED 9 Dec (Neal); BUILT ([leaderboard.md](leaderboard.md)) |
| D47 | Guilds | **Guild positions and leadership** (named positions with their own permissions, a claim when a leader is long gone): planned 8 Dec. | Back burner (Neal, 8 Dec) |
| D48 | Hosting | **The always-on server** (about $7 a month on Render) would end the minute-long wake-up. | Deferred (Neal, 30 Nov) |
| D49 | Rarity | **Contracts pay by tier, epic and up included** (quest tiers, #156): the week's boss contract pays an epic blueprint and epic materials for a path's elite on the surface, and the week's legendary and mythic contracts, which need the mine or a hidden way, pay their own tier every week. This widens D31: the contract board joins the mine and the hidden ways as a source ([first-hour.md](first-hour.md), [contracts.md](contracts.md)). The creative director asked that each reward match the effort its contract takes. | AGREED 9 Dec (the creative director; Neal: "Yes"); BUILT |
| D50 | World | **+x is west: the East and West gates' names swapped.** The map (#161) showed the compass was mirrored: facing north, the "East gate" was on your left. The Ashfall Rift's gate is now the West gate and Rimeglass Hollow's the East gate; the gate directions in the dialogue and the mine's East and West rooms swapped with them, and nothing in the world moved ([map.md](map.md)). | DECIDED 10 Dec (Neal: "Swap them"); BUILT |

---

## 4. What the game holds now

A snapshot on 9 Dec 2026 (`main` at `1ed6df5`).

**The world**
- **Emberhold**, with Orla (blacksmith, quest giver) and Bram (trader, the trading post, the guild chest), the
  watchtower and the contract board.
- **The first slice's areas:** the Ironwood Trail, the Ironglass Quarry and the Dormant Foundry.
- **Three frontier paths:** the Ashfall Rift (west), Rimeglass Hollow (east) and Thornveil Deepwood (south), three zones
  each, with side trails, ore sites, camps, chests and ruins.
- **The river**, with falls, a bridge, a jetty, a ford and a mere.
- **Under the world:** Wheal Orla (shared, down to the 100-fathom level and the Knocker), the Foundry Depths (per
  party, with the Sow) and the three hidden ways (per party; the Hrofsele with the Merewife).

**Characters and progression**
- Accounts with two character slots, each with its own name; two playable base bodies, wearing their armour in every
  slot.
- Adventurer rank (to 50), attributes trained by use plus points, weapon mastery per family (to 30), and the three
  disciplines (Smithing, Crafting, Alchemy, to 100) with item branches, perks every 10 levels, and titles.

**Combat**
- Eight weapon families, 40 weapon skills with choices, the dodge roll, guards and shields, and the Storm Arc on G.
- Over 20 kinds of enemy, each path's elite and boss among them; some throw and cast. Enemies show their level, and
  areas farmed by much stronger players grow tougher.
- Raids on Emberhold (built; they start on their own on the live server only once `RAIDS=1` is set in Render).
- Duels between players who agree.

**Crafting**
- The forge (Quick and Masterwork, with heat, hammer and temper on a puzzle board) and the workbench, each piece made
  the way it really would be, from the materials you choose.
- Over 80 resources from common to mythic; tools by tier; durability and repairs.
- Found blueprints from enemies, chests, quests and Bram, with rarity, lore, sets and estimated stats; learned for good.
- Alchemy with herbs, checked by the server; crafting orders; makers' marks.

**Economy and people**
- Bram's shop (buying, selling many things at once, a material counter, daily blueprints), the trading post, the trade
  window, giving, and standing with Bram and Orla.
- Guilds with a chest, parties, looking for a group, friends, ignoring, whispers and chat.

**Quests and goals**
- "The Edge You Make" (the first slice), "Bench Marks" (the second chain), daily and weekly contracts.

**Under the hood**
- One Node server on Render's free plan, with Neon Postgres; 64 players at most; players and enemies sent only when
  near.
- 1,052 unit tests in 136 files (all passing on `1ed6df5`, 9 Dec) and 66 browser tests.

---

## 5. Direction

### 5.1 Before the turn-in (about 17 Dec)

Small, finishable work, in this order:
1. **The forge's hand** ([#152](https://github.com/cwfreemanj/the-alloy-frontier/pull/152), D43): built, waiting for
   its browser tests and review.
2. **The Awakenings** (D44), parts 2 to 4, one pull request each: the ability registry and the Hrofsele's pair; enemy
   conditions (chilled, scorched) and the Moulin's pair; the Hornito's pair.
3. **The leaderboard** (D46): built 9 Dec as the `/records` window ([leaderboard.md](leaderboard.md)), a small,
   separate piece, easy to remove.
4. **Fixes from play:** Neal names what to target as the game is played.

### 5.2 After the turn-in

- **The Carrier and the Mansio** (D45): the second town and the route network.
- **The third quest chain:** the Survey's marks below ground, through the Depths and the mine, ending in the Mansio.
- **Player magic:** staffs and wands as the main way to cast spells (Neal, 8 Dec: "that part can come later").
- **More abilities**, on the Awakenings' registry: for weapons, and a lot more for armour.
- **Guild positions and leadership** (D47), when Neal takes it off the back burner.

### 5.3 The leaderboard: a first sketch (D46, for Neal to shape)

- **Records the server already knows,** never what a browser reports: adventurer rank, the highest mastery and
  discipline levels, enemies defeated, bosses felled, the deepest level of the mine reached, pieces forged and the
  best Masterwork.
- **Shown in one window** (a board in Emberhold, or a slash command), the top 10 of each record, by character name.
- **Kept apart in the code** (one server module and one window), so it can be removed or replaced cleanly, as Neal
  intends.
- **Built 9 Dec** as sketched, with the window opened by a slash command (`/records`) rather than a board in Emberhold:
  see [leaderboard.md](leaderboard.md).

### 5.4 Waiting on a decision or a person

| What | Who |
| --- | --- |
| The Masterwork's rarity rule: should a pattern's rarity set the piece's (with a weaker core able to drop it), or stay skill and luck? Asked 9 Dec. | Both directors |
| The always-on server (D48) | Neal (paid) |
| Turning raids on live (`RAIDS=1` in Render) | Neal |
| The protection fee after a lost raid (AF-012): what a "day" is | Both directors |
| Password recovery (AF-019): needs an email service | Neal (new infrastructure) |
| Licences: Meshy's commercial terms, and the music (Aitubo, made with Suno) before any public release | Neal |
| Models and moves for the borrowed enemy bodies, the mine, the Depths, the hidden ways and the river | The creative director ([NEEDED.md](NEEDED.md)) |
| Reviews of numbers and names marked STAND-IN | The creative director ([NEEDED.md](NEEDED.md)) |

---

## 6. Tickets (updates v0.6 §6)

| ID | Ticket | Status |
| --- | --- | --- |
| AF-010 | M4 close-out | **Done** 9 Dec: accepted (D42) and released as `v0.1.0` |
| AF-011 | Raid on Emberhold | **BUILT** (#34). Off on the live server until `RAIDS=1` is set |
| AF-012 | Protection fee after a lost raid | Needs the "day" decision |
| AF-013 | Saved world state | **BUILT** (#31) |
| AF-014 | Performance pass | **Not needed for now:** the testers reported no lag, and interest management cut network traffic by two thirds. A report from a slower machine would reopen it |
| AF-015 | Enterable cottages | Not started; the creative director's models |
| AF-016 | Emberwake goal | Not started; design |
| AF-017 | Perks and titles | **BUILT** |
| AF-018 | Movesets and ranged attacks | **BUILT** for eight weapon families (bow and staff shoot); most skills borrow animations |
| AF-019 | Password recovery | Needs an email service: new infrastructure, owner approval |
| AF-020 | The real blueprint generator | **BUILT** (the creative director's, 29 Nov) |
| AF-021 | The Crafting branch | **BUILT** |
| AF-022 | Selling scrolls | **BUILT** |
| AF-023 | Trading and giving | **BUILT:** giving, the trade window, the trading post |
| AF-024 | Set bonuses | **BUILT** ([forge-rules.md](forge-rules.md)) |
| AF-025 | Blueprints from quests, NPCs and the world | **Quests and NPCs BUILT**; secret chests in the hidden ways |
| AF-026 | Armour on the character | **BUILT** in every slot |
| AF-027 | Titles | **BUILT** |
| AF-028 | The forge's hand | **Open** as #152 (D43) |
| AF-029 | The Awakenings, parts 2–4 | Approved (D44) |
| AF-030 | The leaderboard | **BUILT** 9 Dec (D46; [leaderboard.md](leaderboard.md)) |
| AF-031 | The Carrier and the Mansio | AFTER THE TURN-IN (D45) |
| AF-032 | The third quest chain | AFTER THE TURN-IN |
| AF-033 | Player staffs and wands with spells | Later (Neal, 8 Dec) |
| AF-034 | Guild positions and leadership | Back burner (D47) |

---

## 7. Open decisions (updates v0.6 §7)

- **Resolved since v0.6:** the title (D28); the M4 gate (D42); the hidden ways' names (D38); the six attack names
  (D39); the forge's hand and the Awakenings (D43, D44); the wider world's shape (D45); contract rewards above rare
  (D49); the compass names (D50).
- **Still open:**
  - the Masterwork's rarity rule (section 5.4);
  - the names for the Awakenings' six pieces, the Mansio and its milestone, and the third quest chain: proposals, for
    Neal to choose;
  - AF-012's "day";
  - cooking under Alchemy or Crafting, and the disciplines' names (Smithing, Crafting, Alchemy): the creative director's
    (NEEDED item "Confirm decisions F1–F3");
  - the licences and the always-on server (section 5.4).
