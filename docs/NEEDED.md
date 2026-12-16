# Needed from people

Things only a person can do, which the project is waiting on. **AI agents: read this at the start of
every session, before any other work, and tell the person you're working with about their items**
(see "Before you start" in [AGENTS.md](../AGENTS.md)).

Most important first. When an item is done, remove it here in the same pull request as its result.

## First: the submission (posted Wed 16 Dec, due Fri 18 Dec)

The plan and its benchmarks are in [submission.md](submission.md). It's a draft until the creative director has
reviewed it. These dated items come before everything below.

- **Creative director:**
  - review the plan, and change what you'd change;
  - by Sat 12: play the live build and send notes;
  - by Mon 14: your most visible model or effect, and the Hrofsele notes' words (your item 27);
  - by Mon 14: check the licence of "Chunky Knight", which the Quarry Sentinel's model is based on, and confirm nothing made
    for this game, such as the Emberhold map, is older than 18 Nov;
  - by Tue 15: 6 to 8 screenshots (16:9, at least 1920×1080), and a video of 60 seconds at most.
- **Technical director:**
  - by Sat 12: with the creative director, settle the open names;
  - the music: keep it, or make it again on our own Suno account (your item 9);
  - by Mon 14: the always-on server for judging, yes or no;
  - by Tue 15: the description, the controls, the known issues and the credits;
  - on Wed 16: post it.
- **Both:**
  - **first:** settle who enters. The contest takes one person per entry and no teams, so ask OpenGame whether our setup is
    allowed, and whose name it goes under (the rules are summed up in [submission.md](submission.md));
  - by Mon 14: upload a private preview to OpenGame, to see what its automatic check says;
  - by Sun 13: two people who've never played try the first hour;
  - by Sun 13: a session of 3 or 4 players on the live server;
  - a performance report from the slowest computer you can find (Neal's item 7).

## Creative director (git name `cwfreemanj`)

1. **Review the forge expansion (your area: item generation and looks).** The forge now makes maces, shields,
   helmets, chestplates and platelegs, and the workbench rings, a pendant and a cloak, all with starter stats; your
   workshop generator makes the forge items' looks.
   Check or change the numbers and looks: [forge-expansion.md](forge-expansion.md) lists what to look at.
   About 15 minutes.
2. **Review the proficiency tree:** [proficiency-tree.md](proficiency-tree.md). It builds on your three branches
   (Smithing, Crafting, Alchemy). The technical director approved it so building could start (step 1 is built);
   change anything you want, especially the perk list, which is your call. About 10 minutes.
3. **Agree the blueprint contract:** [blueprint-contract.md](blueprint-contract.md). It turns your blueprint design
   into what `generateBlueprint` returns and what the game does with it. The technical director has made the four
   open decisions (section 3: learned and the scroll stays, set pieces one at a time, duplicates, the fixed list
   stays). About 15 minutes. Your real `generateBlueprint` now replaces the stand-in (contract section 6), so the
   contract only needs your sign-off.
4. **Confirm decisions F1–F3** in [frontier-systems.md](frontier-systems.md) (naming of disciplines and branches, mythic
   blueprint levels, first-pass numbers). About 5 minutes.
5. **Check the forge's per-item steps:** [forge-processes.md](forge-processes.md). Each family now has its own step
   names and choices (a chest plate is planned, raised and hardened, not sharpened), and armour choices change
   defense, health and stamina. Change any names or numbers. About 10 minutes.
6. **Enemy models for the new paths:** the nine new enemies borrow the Scavenger's, the Warden's and a construct
   rig until theirs arrive (see [frontier-stage-2.md](frontier-stage-2.md), section 3): two scavengers, three
   hounds, a glass wisp and three elites. Each needs a model and moves.
7. **Walk the three new paths** in the game once stage 2 is merged, and say what to change: zone sizes, enemy levels,
   how many deposits, the look. About 20 minutes.
8. **Tune the tool numbers** (stage 3): the risks of gathering with a tool below a node's tier, the gather times, the
   repair costs and the ten tool recipes, in [frontier-stage-3.md](frontier-stage-3.md), section 1. Herbs now need a
   sickle: say if you'd rather keep them hand-picked. About 10 minutes.
9. **Item branches** (stage 4): confirm the screens' new wording ("Disciplines" for Smithing, Crafting and Alchemy, with
   item branches under them; decision F1), the branch levels found blueprints need (Uncommon 3 … Mythic 35), and
   whether characters who already learned a rarer blueprint should keep making it while their branch catches up. See
   [frontier-stage-4.md](frontier-stage-4.md). About 10 minutes.
10. **Path blueprints** (stage 5): finds on the new paths are mostly Uncommon to Epic (the design's curve), so with
   stage 4 the deep zones' patterns need high item branches. Say whether that's right, and check the names
   ("Thornveil Mace", "Sunken Wood Axe") and the recipe bonuses. See [frontier-stage-5.md](frontier-stage-5.md).
   About 10 minutes.
11. **Choosing materials at the forge, found patterns and sets** (your design's phases 2 to 4): try it at the anvil, then
   set the family shares, the effects, the set bonuses and the names. Say too whether the looks are right, and whether a
   better core should do more for epic and rarer materials while gear is capped at level 30, and for pickaxes. See
   section 12 of [forge-rules.md](forge-rules.md). The workbench has the same for rings, necklaces and capes (section 10).
   About 35 minutes.
12. **Look over the new menus:** the bag, the proficiency tree and the Codex (press I), Orla's forge, the workbench, Bram's
   shop and the trading post. Say what still takes too long to find or read, and whether the icons chosen for the perks
   suit them. See [menus.md](menus.md). About 20 minutes.
13. **Herbs in potions** (the last of your ingredient design): brew a few from the bag, then set what each herb does, how
   strong it is and how long it lasts. See sections 1 and 5 of [alchemy.md](alchemy.md). About 15 minutes.
14. **The second quest, "Bench Marks"**: read its story and words, then change whatever you like. The stones need a model too.
   See sections 2, 3 and 6 of [bench-marks.md](bench-marks.md). About 20 minutes to read, an evening to play.
15. **Weapon skills** (38 new ones, five for each weapon, and since 7 Dec a choice of two at mastery 6, 9, 12 and 18): their
   names, words and numbers, the second habit of each pair, and the 20-coin fee for changing a choice. See sections 2 to 5 of
   [weapon-skills.md](weapon-skills.md); section 5 says what the name check found. About 25 minutes.
   - **Renamed on 11 Dec** (Neal's word): 12 of the melee skills, from the table proposed in #165. Section 5 lists them with
     what each new name says; you can still change any.
   - **Animations to make** (section 7): every skill borrows a clip for now. Of the 16 added on 7 Dec, these would gain most
     from their own: Rushing Chop (a rush with the axe overhead), Breakthrough and Bowl Over (running charges), Half-Sword
     (a hand on the blade) and Parry and Stab (a parry, then the stab). Of the first 22: the bow's and the staff's, then Murder
     Stroke, Beard Hook and Riposte.
16. **The first dungeon, the Foundry Depths**: the names and the story, then models for the Sow and its pigs. The rooms
   are plain boxes for now. See sections 1, 2 and 4 of [foundry-depths.md](foundry-depths.md). About 20 minutes to read.
17. **Six more enemies, two for each path**: their names (each a real word, with its meaning given), their numbers, and
   then models and moves. They borrow bodies until then. See sections 1, 2 and 4 of [enemies.md](enemies.md). About
   15 minutes to read.
18. **The new trees on the three paths** (your art area): Quaternius's Stylized Nature MegaKit (CC0) replaced the workshop's
   cone trees, logs and shrubs there: burnt snags in the Ashfall Rift, snowy pines on the Rimeglass pass, broad and great
   twisted trees in the Thornveil, and red-leaved twisted trees for the choppable ironwoods everywhere. Walk the paths and
   say what to change: models, sizes, leaf colours (`FRONTIER_SWAPS` in `apps/web/src/world/AuthoredScenery.ts`). Say too
   whether the first slice should swap its Meshy trees for these (open the game with `?trees=megakit` to see it). About
   15 minutes.
19. **The stations' new look** (your area: art). The forge, the workbench and Bram's shop (and, since 6 Dec, the contract
   board and the guild, friends and trade windows) now look like the technical
   director's picture of the Masterwork's first step: gold-framed panels with carved corners and, at the anvil and the
   bench, the piece live in 3D over a stone pedestal with a rune ring, lit in the colour of each step. The ornaments, the
   ring and the pedestal are drawn in code. Forge something at the anvil (Quick and Masterwork), make something at the
   workbench, look round Bram's shop, open the contract board, `/guild` and `/friends`, and say what to change: the
   ornaments, the pedestal, the light of each step, the glow of hot metal. See "The stations' look" and "Windows over the
   world" in [menus.md](menus.md). About 20 minutes.
20. **Wheal Orla, the shared mine** (your area: world art). Its adit opens in the Ironglass Quarry's west cliff (a
   timbered portal by the steam pumphouse); inside are rock-walled stopes and tunnels with timber sets, hanging lanterns, a
   ladder at each way up and a windlass over the winze. All of it is plain shapes in the workshop's materials, stand-ins for
   your models. Walk the adit (E at the portal), and say what the mouth, the stopes, the timbering and the lanterns should
   be. The Knocker, the guardian in the 100-fathom level's sump, borrows the elites' body: it needs its own (a spirit of
   the mine, said to knock near rich ore). See [mine.md](mine.md). About 15 minutes.
21. **The river** (your area: world art). It comes down falls out of the ridge north of the West gate, passes under a
   bridge on the Ashfall road, runs below the palisade past a jetty, crosses the trail to the Canopy Ruin at a ford with
   stepping stones, and ends in a mere just west of the Sunken Grove. The water is drawn in a shader (ripples, white water
   on the falls, a sheen of the sky); the bridge, the jetty and the stones are plain shapes in the workshop's timber and
   rock, stand-ins for your models. Walk it from the West gate south, and say what the falls, the water's colour, the
   bridge and the jetty should look like. Also: the river has no name yet; plain "the river" for now. See
   [rivers.md](rivers.md). About 15 minutes.
22. **The hidden ways** (your areas: world art and names). Three portals, one per path, show only to a character who
   has earned them, and lead to small caves with a chest (a blueprint and what it takes to make it). The portal (a shimmer
   in a ring between two standing stones), the caves and the chest are plain shapes, stand-ins for your models. Neal
   named them on 8 Dec: the Hornito (Ashfall), the Moulin (Rimeglass) and the Hrofsele (Deepwood), whose secret boss
   is the Merewife; [pockets.md](pockets.md) says what each name means. The Merewife borrows the elites' body tinted
   the mere's dark green: she needs her own model. About 15 minutes.
23. **The combat effects** (your area: the look of things). The Storm Arc was rebuilt on 8 Dec as a real discharge:
   - forked bolts out to its reach that strike again;
   - a flash of light;
   - a ring across the ground;
   - a branching burn that cools from blue to black;
   - an edge that crackles at rest.

   Every swing now leaves a trail that follows the blade, and hits land with hot streaks and a flash. Each of the 40
   weapon skills has its own look, grander with mastery (Felling Cut cracks the ground, Knell rings it like a bell,
   Slow Match is a fireball that explodes), and arrows and bolts have trails. Enemies' blows now land in their element:
   fire, ice, glass, grove, stone or the mere's water.

   **What to do:**
   - Try the Storm Arc (key G with an ironglass masterwork that has it), a few swings, and a few skills.
   - Fight an elite or two.
   - Say what the colours, the brightness and the sizes should be, and whether each enemy's element is right.

   They're a first pass, kept in a few tables so they're easy to change: see [combat-effects.md](combat-effects.md).
   About 10 minutes.
24. **Enemies that throw and cast** (your area: the look of things). Six enemies now attack from a distance:
   - the Glass Wisp casts bolts of glass (Cullet);
   - the Thorn Scavenger slings stones;
   - the Magma Warden casts a fan of molten gobs (Teeming);
   - the Frost Colossus hurls a block of ice (Serac);
   - the Grove Matriarch casts a fan of seeds (Elf-shot);
   - the Merewife casts a burst of water (Spate).

   Lanes on the ground show where each will fly. The Serac and the Spate burst over an area, and a circle on the ground
   marks where they'll land, at the size they hit. The technical director approved the six names on 9 Dec.

   **What to do:**
   - Fight a Glass Wisp, a Thorn Scavenger and a boss or two.
   - Say what the bolts, stones and ice should look like, their colours, the lanes and the circles.
   - The stone and the block of ice need models, and the throwing and casting need moves (they borrow clips for now).

   See [ranged-enemies.md](ranged-enemies.md). About 15 minutes.
25. **The forge's new hammering** (your area: how things look). The Masterwork board now grows with the piece: a first
   iron sword is a gentle 5×5, and finer pieces are bigger billets, up to 7×7, with squares holding up to 5 stress.
   Blacksmithing mastery teaches a new strike every 10 levels: the set hammer, the sledge, drawing out, the flatter and
   the fuller.

   **What to do:**
   - Forge a Masterwork of an iron sword, then of a found epic or legendary pattern.
   - Say how the bigger boards and the white-hot 4 and 5 squares look.
   - The strikes have plain marks for now (✚ ● • ◉ ━ ▦ ▬). Draw them their own icons, or say what each should show.

   See [forge-hand.md](forge-hand.md). About 10 minutes.
26. **Agree how a Masterwork's rarity is decided**, with the technical director (his item 15). This answers your question of 9 Dec
   (should an epic pattern make epic, or must the materials reach it?).
   - Today neither counts: the roll is hammering, the materials' quality, mastery and luck.
   - The proposal: a piece is as rare as the lesser of its pattern and its core, and the forge moves it one step either
     way.
   - Five decisions are in section 5 of [masterwork-rarity.md](masterwork-rarity.md), each with a recommendation.
     Section 6 is a build plan, if you'd like to build it yourself.

   About 15 minutes.

27. **The Hrofsele's named pieces and their abilities** (your areas: names, words, models and the look of things). The
   Deepwood's hidden way now gives one of two named pieces, the Hrofsele Greatsword or the Hrofsele Mail. Each can wake
   an ability (Hildegicel, pressed with G, and Herenet, worn) only in a Masterwork forged as its pattern's three notes
   tell.

   **What to do:**
   - The notes' words are placeholders ("Ice in the edge", "Begin at the heart"): rewrite them as the smith would have.
   - The two pieces' looks and models: the mail borrows the lamellar chest plate for now.
   - The abilities' looks: Hildegicel borrows the leaping overhead and melts in an icy burst; Herenet is a white flash.
   - The lore lines on the two patterns.

   See [awakenings.md](awakenings.md). About 20 minutes to read, longer for models.
28. **The Training Post and the grass** (your area: world art).
   - The Training Post is now a pell: a timber post and crossbar on crossed feet, and a sack stuffed with straw, tied with
     rope, with a target painted on it. It's built in code from the workshop's parts and materials (`TrainingPost.ts`), and
     rocks back on its feet when hit.
   - The village's wind grass is now the MegaKit's grass, clover and flowers (CC0), in patches: meadow, dry grass, clover,
     flowers, long grass by the paths, and the Deepwood's undergrowth. Each kind's colour, mix and size is in `PATCHES` in
     `GrassField.ts`.
   - The Emberleaf is now a clump of the kit's plants with its red-orange leaf, glowing a little (13 Dec; it was a shrub
     tinted orange). Its shape is `CLUMP` and its glow `GLOW`, in `Emberleaf.ts`.

   **What to do:**
   - Walk the village and the Ironwood Trail, and hit the post a few times.
   - Say what to change: the post's look, the Emberleaf's, and the grass's colours, sizes and how much of it there is.
   - With the technical director, pick which stand-ins to replace next from [stand-ins.md](stand-ins.md) (his item 18).

   About 15 minutes.
29. **Bodies for three townsfolk** (your areas: models and animation). Neal approved three townsfolk on 10 Dec. Their
   names are Cornish, like the mine's, and `packages/world/src/townsfolk.ts` gives each one's meaning:
   - **Pasco**, the lamplighter, tends the square's lamps.
   - **Loveday**, the water-carrier, goes from the well to two cottages' doors.
   - **Jory**, the carter, goes between the south road and the forge's yard.

   They already walk their rounds (`TOWNSFOLK` in that file), but they aren't drawn until they have bodies: no model we
   have fits without doubling Orla, Ubrella or the players' Maria.

   **What to do:** make a model for each, as you did for Ubrella. Then add it to `NPC_ANIMS` in
   `apps/web/src/entities/models/animSets.ts` (the model, its height and an idle clip), and they appear on their rounds.
   They walk with the players' walk clip, and stop to face anyone who comes near.

30. **The Moulin's named pieces and their abilities** (your areas: words, models and the look of things). The Rimeglass
   path's hidden way now gives the Moulin Staff or the Moulin Sabatons. The staff can wake Débâcle (G: a lane of
   breaking ice that shatters a chilled enemy), the sabatons Embâcle (worn: a roll through an enemy's blow chills it).

   **What to do:**
   - The notes' words are placeholders ("Stay away from the heat.", "Never the hammer's point."): rewrite them as the
     smith would have.
   - The two pieces' looks and models: they borrow the conduit staff and the sabatons, in the frostglass colours.
   - The looks of the abilities and the chill: Débâcle's slabs heaving up along the lane, the chill's pale-blue rime and
     drifting motes, the shatter's burst of shards, Embâcle's puff of frost.
   - The lore lines on the two patterns.

   See "The Moulin's pair" in [awakenings.md](awakenings.md). About 15 minutes to read, longer for models.

## Technical director (git name `Neal`)

1. **Review frontier stage 1 and the forge fix** (your area: saves and authority). New material ids are accepted by
   `isMaterialId` (inventories and saves); armour Masterwork choices now change stats in `generateItem`; and the forge
   and workbench screens only open in range. The protocol and the server's checks are unchanged. See the stage 1 pull
   request and [forge-processes.md](forge-processes.md). About 15 minutes.
2. **Review frontier stage 2** (your area: the server). The world room now runs 69 more enemies (spawned from
   `@alloy/frontier`, each with its own level) and builds the colliders with `buildGameColliders()`; enemies that are
   idle at home with nobody near skip their step. The protocol is unchanged. See
   [frontier-stage-2.md](frontier-stage-2.md). About 20 minutes.
3. **Review frontier stage 3** (your area: saves, protocol and authority). The inventory gains an optional `wear` map
   (`{ broken }` per item id, validated) and two tool slots (`tool_wood`, `tool_herb`); old saves are moved on load. A
   new `repair` action, an optional `mishap` on `actResult`, and a per-node gather pace in the world room. The server
   rolls the gather risk with a seeded `Rng`. No protocol bump. See [frontier-stage-3.md](frontier-stage-3.md),
   section 2. About 20 minutes.
4. **Review frontier stage 4** (saves and authority): an optional `progression.itemBranches` map (validated on load by
   `validItemBranches`), a `branch_too_low` refusal in `Session.forge` that skips journal replays, and an optional
   `itemBranch` on blueprint definitions. No protocol change. See [frontier-stage-4.md](frontier-stage-4.md),
   section 2. About 15 minutes.
5. **Review frontier stage 5** (the blueprint format and authority): `BlueprintArea` gains the three paths, with
   optional `context.depth` and `brew` (a sealed recipe) on found blueprints; a piece's `branch` may be `'alchemy'`,
   now checked by `validPiece` and refused by `planForge`; `Session.brew` accepts a learned recipe's id. Old blueprints
   still validate. See [frontier-stage-5.md](frontier-stage-5.md), section 2. About 20 minutes.
6. **Review the Foundry Depths' server side** (your area: the server, protocol and authority). A copy of the dungeon for
   each party, at the same coordinates. Players and enemies are sent only within one place. The position check keeps
   players in their copy and out of shut doors. There's a new `depths` message each way and an optional `mh` on enemy
   states. No protocol bump. See section 3 of [foundry-depths.md](foundry-depths.md), and section 5 for what's worth a
   look. About 30 minutes.
7. **A performance report from a slower computer** than the two development laptops, if you or the creative director have
   one. On medium: Esc → Copy performance report, once in the village and once on the Ashfall Rift. See
   [perf/2026-12-05-evaluation.md](perf/2026-12-05-evaluation.md), section 5. About 5 minutes.
8. **Review the weapon choices** (your area: saves, protocol and authority). There's an optional `progression.weaponChoices`
   (checked by `validWeaponChoices`), and a new `weaponChoice` action, refused as malformed by older servers (no protocol bump).
   `playerHit` now refuses a skill that isn't chosen (`Session.usableSkills`). Guests' cooldowns are allowed the least any
   choice could give. See section 2 of [weapon-skills.md](weapon-skills.md). About 10 minutes.
9. **Listen to the new area and battle music**, once its pull request is merged: walk through each area (the Quarry, the
   Foundry, the Depths and the three new paths) and start a fight in each. Fourteen new tracks, made on your Aitubo
   account; the AI agent chose between takes by measuring them, since it can't listen. Say which to swap or make again
   ([music.md](music.md) has each track's prompt). About 20 minutes.
   - **Decide too whether to keep the songs or make them again.** Their licence was checked on 16 Dec: Aitubo says they're
     yours, but it makes them with Suno, under accounts that aren't ours, and Suno's terms leave our right to them open.
     Making them again on a paid Suno account of our own would settle it ([music.md](music.md), section 4).
10. **Review the river's server side** (your area: the server and authority). `guardMove` now refuses a position in the
   river's deep middle (`inDeepWater`: deep water, with the feet under its surface; on a bridge or a jetty they're above
   it). The browser's colliders stop a player before that point, so it only catches a changed browser. The ground is
   lower along the river (`terrainHeight` carves it), and the walkable area takes in its banks. No protocol change; saved
   positions and the frontier plan's ids are unchanged. See section 4 of [rivers.md](rivers.md). About 10 minutes.
11. **Review the hidden ways' server side** (your areas: saves, protocol and authority). A new optional save field
   `explore` (checked by `validExplore`); a new `{t:'pocket'}` message, which older servers answer as malformed (no
   protocol bump); copies per party like the Depths' (`PocketBook`); and the `search` action opening a `secret` chest
   once. The server checks the sign-in, the condition and the distance, and rolls the chest. Part 2: each Deepwood copy
   runs its own secret boss (`stepPockets`, `spaceOf` for hits and kills), and refuses its chest while the boss stands.
   See sections 2 and 3 of [pockets.md](pockets.md). About 20 minutes.
12. **Listen to the combat effects' new sounds** (part 4 of [combat-effects.md](combat-effects.md)).
   - **What's new:**
     - the Storm Arc thunders;
     - each kind of weapon skill has its own sound: Knell rings like a bell, and Felling Cut shakes the ground;
     - arrows twang, and Slow Match explodes;
     - enemies' blows sound in their element.
   - **Why it needs you:** they're made in code. The AI agent can't listen, so it set their loudness by measuring them
     against the game's own sounds.
   - **What to do:**
     1. Play with the sound on, or open the sound board, a private page linked from the pull request.
     2. Say which sounds to change, by name, and how.
   - About 10 minutes.
13. **Enemies that throw and cast: blows and shields, then the server side** (your areas: server, protocol and
   authority).
   - **Blows and shields:** a shield now holds more of a thrown or cast attack than a weapon's guard does (section 2).
     Blows are unchanged, with both stopping 80%. Should shields stop more of a blow too?
   - **The server side** (section 4):
     - `EnemyShots` flies each shot in the world step and decides whom it hits among the players of its own place.
     - It handles single-target hits, volleys (each shot its own hit) and area bursts. An area's damage falls off with
       distance from the burst, measured to each body and blocked by walls.
     - A hit is the same `playerHit` as a blow, with an optional `attack` and `from`.
     - A new `{t:'shots'}` message tells those who can see the enemy. Older browsers ignore it, so there's no protocol
       bump.
     - As for any blow, the victim's browser applies the roll and the guard. The guard now goes by what hits (a blow, a
       thrown thing, a spell, or a burst) and whether a shield is held (`GUARD_TAKEN`).

   About 20 minutes.
14. **The forge's hand: the numbers, then the server side** (your areas: numbers, protocol and authority).
   - **The numbers** ([forge-hand.md](forge-hand.md)):
     - each tier's board size and stress, and which pieces fall in each tier;
     - the mastery that teaches each strike;
     - the strikes added for bigger boards.
     - The balance table there shows what they give.
   - **The server side:**
     - the forge's replay refuses a strike the character's own blacksmithing mastery hasn't taught;
     - the forge's evidence carries the new strikes and a way (`h` or `v`). Older browsers only send the two old
       strikes, so there's no protocol bump.

   About 15 minutes.
15. **Agree how a Masterwork's rarity is decided**, with the creative director (their item 26).
   - The design is [masterwork-rarity.md](masterwork-rarity.md).
   - The biggest choice is item 2 in its section 5: whether standard iron and ironglass gear keeps reaching epic, or
     follows its core.

   About 15 minutes.
16. **The leaderboard's server side** (your areas: the server, saves, protocol and authority). The records are read from
   signed-in characters as the server loads and saves them: `recordingStore` wraps the character store. The deepest
   level of Wheal Orla is seen in `placeMove`, as it isn't in a save. The boards are one storage row, `records`, written
   every 30 seconds while they change and on shutdown, and never written if it couldn't be read at start. There's a new
   `{t:'records'}` message each way, with no protocol bump. Check the trust note too: a character imported from a guest
   save keeps the records it brought. See "How the server keeps them" in [leaderboard.md](leaderboard.md). About 10
   minutes.
17. **Awakenings: the names, the numbers, then the server side** (your areas: names, numbers, protocol and authority).
   - **The names** Hildegicel and Herenet are proposals from *Beowulf*, with their sources in
     [awakenings.md](awakenings.md): keep them or choose others.
   - **The numbers:** a 75% bar for legendary pieces; Hildegicel's melt below 30% health at 4 times the weapon's damage,
     its 12-second hilt at half damage, its 40-second wait and 6 stamina; Herenet's quarter of your health and its
     90-second rest.
   - **The server side:**
     - the server decides Hildegicel from its own copy and enforces the hilt;
     - a new `{t:'herenet'}` message readies Hildegicel only for the awakened pair, within 1.5 s of a blow the server
       sent, once per rest;
     - the Hrofsele's chest opens once more (`pocket_thornveil@2` in `explore.looted`);
     - the chests' pick has a mixed hash, so new contracts' secret pieces change.

   About 15 minutes.
18. **Pick the next stand-ins to replace**, with the creative director (their item 28). [stand-ins.md](stand-ins.md) lists
   what's left, with the quickest way to replace each. Some take an hour from the MegaKit (CC0, already downloaded): the
   paths' gather patches and timber trees. The rest need the creative director's models. About 10
   minutes.
19. **The Moulin's pair: the names, the numbers, then the server side** (your areas: names, numbers, protocol and
   authority).
   - **The names** Débâcle and Embâcle are proposals (French river ice: the break-up and the jam), with their sources
     in [awakenings.md](awakenings.md): keep them or choose others.
   - **The numbers:** a 65% bar; Débâcle's 9 m lane at 1.3 times the weapon's damage, its shatter at 2.5, its 12-second
     wait and 5 stamina; the chill's 5 seconds, 40% slower attacks and 30% slower feet, half for elites and bosses;
     Embâcle's 8-second rest.
   - **The server side:**
     - the shatter from the server's own copy of the chill, and the pair's chill on what Débâcle doesn't shatter;
     - a new `{t:'embacle'}` message, accepted only for the awakened sabatons, within 1.5 s of a blow the server sent
       from that very enemy, within 8 m, once per rest (signed-in only, like Herenet's);
     - enemies carry `cd` (the chill left, in half-second steps), and avatars `aw` (what's awake on them, set by the
       server for signed-in players); both optional, so no protocol bump;
     - the Moulin's chest opens once more (`pocket_rimeglass@2`).

   About 15 minutes.
20. **Mixamo's longbow and magic packs** (they need your Adobe sign-in; an agent can't download them). The bow is now
   held in the left hand and drawn to the cheek, and the staff held upright and pointed to cast, but the poses are
   stand-ins made in code (see "Holding them" in [weapon-families.md](weapon-families.md)).
   - **What to do:** download Mixamo's longbow pack and its magic (staff-casting) pack as FBX, like the packs already
     used (the Pro Melee Axe pack is from the same series), and put them in `source-assets/` in the main checkout. An
     agent will convert them (`tools/asset-pipeline`) and put them in place of the stand-ins.
   - About 10 minutes.
