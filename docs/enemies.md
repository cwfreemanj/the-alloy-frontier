# The second roster: two more enemies for each path

Roadmap section 7. Each path out of Emberhold had two enemies and a boss. Now each has two more, and each new one
asks the player for something the others don't. Their models are stand-ins until the creative director's arrive
(section 4).

## 1. The six

| Path | Enemy | What it asks of you | Where |
|---|---|---|---|
| Ashfall Rift | **Tuyère** | Close in from the side. It keeps its distance and fires a long, narrow blast. | one in the first two zones, two in the caldera |
| Ashfall Rift | **Ember Minotaur** (id `clinker`) | Break its guard (Guardbreaker), or wait out its slam and hit it after. It blocks most blows. | one in each of the deeper two zones |
| Rimeglass Hollow | **Frazil** | Deal with a swarm. Three small, fast, fragile slivers come together; a hammer shatters them. | a swarm of three in each zone |
| Rimeglass Hollow | **Penitent** | Watch the still figures. It doesn't move until you're close, then shatters the ground around it at once. | one in each zone |
| Thornveil Deepwood | **Woodwose** | Keep your distance from its charge, and finish it fast. Below 40% of its health it's roused: faster, with shorter windups. | one in each of the deeper two zones |
| Thornveil Deepwood | **Puckfist** | Step back from the kill. Slow and soft, but it bursts as it dies. | a pair in each zone |

26 in all, at their zones' levels. Five of them can be asked for on the contract board's hunts. The Frazil isn't, since
"kill 5 frazils" reads badly.

## 2. Their names

Following the project's naming rule: real words whose meaning tells the creature's story. The smiths of Emberhold
named the Ashfall's with their trade's words, and travellers named the others for what they look like.

- **Tuyère** (French, from *tuyau*, a pipe): the nozzle that blows air into a forge or blast furnace. This one blows
  the furnace back out. [Merriam-Webster](https://www.merriam-webster.com/dictionary/tuyere),
  [Wikipedia](https://en.wikipedia.org/wiki/Tuyere).
- **Ember Minotaur** (the creative director's name, 18 Dec 2026; it was the **Clinker**, Dutch *klinker*, from *klinken*, to ring): first a hard paving brick, then the hard, fused lumps a furnace
  leaves. It rings when struck. [Wiktionary](https://en.wiktionary.org/wiki/clinker),
  [Wikipedia](https://en.wikipedia.org/wiki/Clinker_brick).
- **Frazil** (Canadian French *frasil*, from French *fraisil*, forge cinders): the loose needle-ice that forms in water
  too cold to settle. The ice's name comes from the forge too. [Merriam-Webster](https://www.merriam-webster.com/dictionary/frazil%20ice),
  [Dictionary of Canadianisms](https://dchp.arts.ubc.ca/entries/frazil).
- **Penitent** (Spanish *nieves penitentes*, "penitent snows"): the tall blades of snow the sun carves on high passes,
  named for hooded penitents in Holy Week processions. [Wikipedia](https://en.wikipedia.org/wiki/Penitente_(snow_formation)).
- **Woodwose** (Middle English *wodewose*, from Old English *wudu*, wood, and a second part still argued over): the wild
  man of the woods in medieval carving and heraldry. [Wikipedia](https://en.wikipedia.org/wiki/Wild_man).
- **Puckfist** (Puck's fist, says the OED, though "apparently"): an old country name for the puffball, and in
  Shakespeare's day an insult for an empty braggart. [Language Hat](https://languagehat.com/word-of-the-day/),
  [YourDictionary](https://www.yourdictionary.com/puckfist).

Names are the creative director's call: change any of them freely. Ids (`tuyere`, `clinker`, `frazil`,
`penitent`, `woodwose`, `puckfist`) can stay as they are whatever the names become.

## 3. How they work

**A boss for one or for a party:** the Foundry Warden's health grows with the players fighting it (`growsWithParty`, 12 Dec
2026): 760 for one, then as much again for each other, up to five. Whoever hit it lately counts, with their party close by; a
passer-by doesn't. The share of its health that's left stays the same as it grows, and it's the plain one again once it's
calm. The Sow grows in its own fight too, by 45% for each ([foundry-depths.md](foundry-depths.md)).

Three new behaviours, in the shared rules (`packages/game-rules/src/enemy.ts`), so the server and offline play run the
same thing:

- **Keeping away** (`keepAway`, the Tuyère): closer than 6 m, it backs away while it waits to attack, still facing you.
  It holds 7.5 m out instead of closing in. Its Bellows Blast reaches 9.5 m in an 18° cone and can't be used closer than
  3 m; inside that, its Gust answers anyone who corners it. A long, narrow cone's sides are drawn on the ground too, so
  it reads as a lane.
- **An ambush** (`opener`, the Penitent): the moment someone is within 5 m, it starts its opener (Shatter, a heavy
  4.2 m ring around it) at once, without the usual alert. Once a fight; it can spring again after it has gone home.
  An attack of weight 0 is never picked in the fight itself.
- **A burst on death** (`deathBurst`, the Puckfist): the killing blow starts it. Its 3.2 m ring is marked on the ground
  around the body for 1.1 seconds, then it hits once, as a heavy blow. The server sends it as the dead enemy's
  attack (`s: 'dead'`, `a: 'burst'`), so older clients show only the death. The protocol is unchanged.

The other two use what the rules already had: the Clinker guards (60% of the time, taking a tenth while guarding, as
the Quarry Sentinel does), and the Woodwose has a second phase, as the bosses do.

**Thrown and cast attacks** (8 Dec 2026): the Glass Wisp, the Thorn Scavenger, the three path bosses and the Merewife
also attack from a distance now. Shots and spells fly, and the server decides what they hit. See
[ranged-enemies.md](ranged-enemies.md).

## 4. Their models (9 Dec 2026)

The creative director sent eight Mixamo characters, the Creature Pack (a mutant's moves) and the Magic Locomotion Pack.
Each enemy got the body that fits how it looks and fights (`apps/web/src/entities/models/animSets.ts`):

| Enemy | Model | Moves |
|---|---|---|
| Ironwood Scavenger, Ember Raider | Heraklios (unchanged: the creative director asked to keep it for the low-level ones) | Axe pack |
| Raider Captain | Ch05: a war-painted fighter in leather and fur | Axe pack, with his hatchet |
| Cinder Scavenger, Thorn Scavenger | the Survivor: skull-faced, with a bandolier and a satchel | Axe pack, with a hatchet; the Thorn Scavenger slings with its overhead chop |
| Slaghound, Bramble Beast | Ch25: a dark, long-toothed mutant, tinted for its path | Creature Pack: Bite is its swipe, Pounce its leap |
| Rime Stalker | the Vampire: pale, ice-eyed, red-hooded | Magic Locomotion to move, the Creature Pack to swipe and leap |
| Woodwose | the Pumpkinhulk | Creature Pack: Swat, Uproot (a leaping slam) and Rush (a running punch) |
| Grove Matriarch | Nightshade: a horned witch | Magic Locomotion; her sweep is a claw swipe, her slam and elf-shot are casts |
| The Knocker | the Skeleton Zombie: a dead miner in a head-rag | Creature Pack |

**Passed on for now** (no model fits): the constructs (Quarry Sentinel, Glass Wisp, Tuyère, Clinker, Frazil, the Sow and
her pigs), the Penitent (a figure of packed snow), the Puckfist (a puffball), and the Foundry Warden's kin (Magma Warden,
Frost Colossus, the Merewife), who keep Maw's body. The Peasant Girl isn't an enemy: she's **Ubrella**, the village's
herb-wife (docs/contracts.md, "Ubrella").

Attacks still to have their own moves, by id:
- Tuyère: `blast`, `gust`;
- Clinker: `bash`, `slagfall`, guard;
- Frazil: `sliver`;
- Penitent: `shatter`, `lance`, `sweep`;
- Puckfist: `puff`, and `burst` as it dies.

## 5. Code

- **Rules:** `packages/game-rules/src/frontierEnemies.ts` (the six), `enemy.ts` (the three behaviours), `adaptive.ts`
  (a burst's damage scales with level like any attack).
- **Placement:** `packages/frontier/src/roster.ts`. It runs after the plan, its scenery and the added deposits, with ids
  of its own, so nothing already standing moves. A zone's share is by depth.
- **Movement:** `packages/world/src/enemySim.ts` (backing away).
- **Browser:**
  - `apps/web/src/entities/Enemy.ts`: looks, the Clinker's slab, the burst's marking;
  - `apps/web/src/fx/Effects.ts`: narrow cones' sides;
  - `apps/web/src/ui/Codex.ts`: each path's shelf.
- **Contracts:** `packages/session/src/contracts.ts`.
- **Tests:**
  - `packages/game-rules/test/roster.test.ts`;
  - `packages/world/test/roster-sim.test.ts`;
  - `packages/frontier/test/roster.test.ts`.

## Rare enemies (15 Dec 2026)

Now and then an enemy comes back as a rarer one, in the game's own rarities and colours
(`packages/game-rules/src/enemyRarity.ts`):

| Rarity | Chance per spawn | Rating | Health | Damage | Size | XP and coins |
| --- | --- | --- | --- | --- | --- | --- |
| Uncommon (green) | 10% | +1 | ×1.35 | ×1.12 | ×1.06 | ×1.6 |
| Rare (blue) | 4.5% | +2 | ×1.8 | ×1.25 | ×1.12 | ×2.4 |
| Epic (violet) | 1.8% | +4 | ×2.5 | ×1.42 | ×1.2 | ×3.6 |
| Legendary (gold) | 0.6% | +6 | ×3.4 | ×1.65 | ×1.3 | ×5.5 |
| Mythic (violet-red) | 0.15% | +9 | ×4.8 | ×2 | ×1.42 | ×8 |

Defence and poise rise too, and its reach and body grow with its size. The world server rolls it at each spawn and
respawn and sends it as `rr` with the enemy's state (`lv` stays the area's level); offline, the browser rolls it. The
training post, the bosses that grow with the party, and the Depths', pockets' and raids' own enemies stay plain.
`ALLOY_RARE_ENEMIES=0` turns the rolls off (the unit and browser tests do); offline, automated browsers get plain
enemies unless the address has `?rare`. In the browser a rarer one wears an aura of its colour (`RarityAura.ts`: a ring
pulsing at its feet, a turning column, a glow, motes rising) and its rarity on its name bar.
