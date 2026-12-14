# Wheal Orla: the mine everyone shares

World plan stage 3 ([roadmap.md](roadmap.md), section 8): a mine under the Ironglass Quarry, shared by every player, where
ore gets rarer the deeper you go. The surface tops out at rare ([first-hour.md](first-hour.md)); epic, legendary and
mythic ore come from the mine's deep levels, five levels down to the sump, where the Knocker keeps the richest ore.

**The name** (Neal, 7 Dec 2026). *Wheal* is Cornish *hwel*, "mine, workings": Cornish mines paired it with a person's
name (Wheal James) or a word for the place (Wheal Owles, "cliff"). This one is named for Orla, the smith its ore goes to.
Its entrance is an **adit** (Latin *aditus*, "an approach, an entrance"; in English since about 1600 for a mine's level
entrance). Its levels are named as Cornish mines named theirs, by depth below the adit in fathoms.

## Getting there

- **The adit's mouth** is a timbered portal in the Ironglass Quarry's west cliff, beside the steam pumphouse. Press E there
  to go down.
- **The adit** is a shallow cave of common ore, part of the first hour:
  - the entrance tunnel;
  - the Old Stope and the Old Workings, with seams on their walls;
  - the Crosscut between them;
  - the Winze Head at the back, where a windlass stands over the winze.
- **The 10-fathom level** is down the winze. It has:
  - the Plat, where you arrive;
  - drifts west and east to two stopes;
  - the North Drift to the Lode.
- **The deep levels**, each down a winze in the middle of the lode above: the 30-fathom level (crosscuts to two stopes,
  and the Caunter Lode), the 60-fathom level (an incline to the Crossing, two stopes, and the Great Lode), and the
  100-fathom level, the bottom (two stopes, and the Sump).
- **Each winze's gate** asks for a better pickaxe and more Mining. The tier alone isn't enough: a lucky masterwork can roll
  a high-tier pickaxe from iron. A refusal says what's missing ("The 10-Fathom Level needs a pickaxe that's uncommon
  (tier 2) or better (yours is common (tier 1)) and Mining 10 (you have 8).").
- E at the ladder where you came down takes you back up a level: from the adit to the quarry, and from each level to the
  winze above it.

| Level | Ore | Keepers | To go down |
|---|---|---|---|
| The adit | common (iron, copper, bronze, flux) | scavengers and a wisp, levels 3–5 | nothing |
| The 10-fathom level | uncommon and rare | slaghounds, a cinder scavenger, a wisp, sentinels, levels 9–13 | uncommon pickaxe (tier 2), Mining 10 |
| The 30-fathom level | rare and epic | clinkers, penitents, woodwoses, a tuyère, levels 15–20 | rare pickaxe (tier 3), Mining 20 |
| The 60-fathom level | epic and legendary | the same kinds and slaghounds, levels 21–24, and a Frost Colossus at 25 | epic pickaxe (tier 4), Mining 30 |
| The 100-fathom level | legendary and mythic | levels 27–30, and **the Knocker** at 32 in the Sump | legendary pickaxe (tier 5), Mining 40 |

**The Knocker** (Neal, 7 Dec 2026). Cornish miners said the knockers, the mines' spirits, knocked louder near a rich vein:
this one keeps the Sump and the mine's legendary and mythic seams. It's an elite at level 32, for a group, and drops
aurorium gold, dusk ruby, memory crystal and, a third of the time, abyss amethyst. For now it has the elites' body and
blows (the Warden's great blade), tinted the green of copper.

**Deep drops and finds.** A kill on a deep level adds that level's own drops to the enemy's: the epic and legendary
materials stage 1 took off the surface's elites (obsidian alloy, magma scale, colossus hide, orichalcum, heartbark...),
rarer the deeper, and mythic abyss amethyst at the bottom. Its blueprints come from the paths' generator at depths past the
paths' own and are capped by the level: up to epic at 30 fathoms, legendary below. Mythic doesn't come as a blueprint (the
generator can't fit enough mythic materials to make one): it comes as ore, and from the Knocker.

## How it works

- **Places under the world** (`packages/world/src/places.ts`).
  - Each place is a region of its own far west of the world, like the Foundry Depths. The Depths are now the table's
    first entry, unchanged.
  - Each place has its floor, rooms and tunnels, walls, roof, ways down and up, the area it counts as (the quarry, for
    levels and finds), its gate, and whether everyone shares it.
  - The ground (`terrainHeight`), the walkable area (`playableSdf`), zones and the world's colliders all ask the table.
  - Levels sit side by side, not one under another: the ground is a heightfield, and gathering and hits are measured on
    the ground plane.
- **Walls and roof.**
  - Walls are generated round the rooms on a metre grid (`wallsAround`).
  - The roof is a slab that players walk under and the camera meets (`roofOf`): a collider with `bottom` set.
  - The rock round the adit's mouth has colliders too.
- **The server** (`apps/server/src/worldRoom.ts`, `placeMove`).
  - It moves a player down at a way down, after checking the gate for signed-in characters (`placeGate`,
    `packages/session/src/places.ts`), and up at a way up.
  - Its movement check keeps every player in the place they went down into: nobody reaches a level or leaves it but by
    its ways.
  - Characters down the mine are saved at the adit's mouth, so after the server restarts a signed-in one starts there.
  - Players down the mine stay in the world's own space, and are sent only the players and keepers on their own level:
    neighbouring levels are near enough for the range alone to show them through the rock.
  - The keepers are world enemies, and respawn as the world's do.
- **Protocol.** The browser sends `{ t: 'place', op: 'down' | 'up' }`; the server answers `{ t: 'place', id, at }`. Both
  are additive (`WORLD_PROTOCOL` unchanged).
- **Offline.** A guest's character is the browser's, so the browser moves them and checks the gate itself.
- **When the connection goes** (Neal, 14 Dec 2026), players stay where they are. Before, it brought everyone up, and so did
  every failed attempt to reconnect.
  - The browser goes on with the mine alone. Only the hidden ways bring a player up, as their copies are the server's.
  - When the connection is back, the server looks at the first position it's sent (`comeBack`):
    - a guest in the adit goes on where they stand;
    - a signed-in character goes on from where the server last saw it, so reconnecting isn't a way to get about;
    - a guest whose own browser let them down a winze comes up to the adit, as the deeper levels are for signed-in
      characters;
    - after a restart the server has seen nobody, so a signed-in character starts where it was saved.
  - A new game, or a loaded save, starts above ground even if the one before was left down there.
- **The ore** (`packages/frontier/src/mine.ts`).
  - Seams run along each stope's walls, 3 m apart, graded along their length, clear of doorways and of the ways up and
    down.
  - The material is anything on the three paths that's dug with a pickaxe and isn't alive (metals, shards, crystals,
    salts, copper), at the level's rarities.
  - Ids are `m<level>_<n>`. Node state is per character, as everywhere.
  - Each level's deep drops (`MINE_DROPS`) and finds' cap (`MINE_FIND_MAX`) come from `mineReward`, which the server and
    the browser add to a kill down there.
- **The look** (`apps/web/src/world/MineWorld.ts`, `apps/web/src/game/Mine.ts`).
  - Rock walls and roof, dirt floors, timber sets along the tunnels, hanging lanterns, a ladder at each way up, and a
    windlass over the winze.
  - Walls and floors are merged and the timber instanced, so a level is a few draw calls.
  - Only the level you're in is drawn, under the Depths' underground light and music.
  - Rooms are named as you walk in, and the minimap shows the level's rooms.
  - The shapes are stand-ins for the creative director.

## Tests

- `packages/world/test/places.test.ts`:
  - regions apart;
  - ways in and out where a player stands;
  - walls round the rooms and not across them;
  - the roof;
  - the Depths unchanged.
- `packages/frontier/test/mine.test.ts`:
  - seams on stope walls, clear of doorways and of each other;
  - rarities per level;
  - only pickaxe materials;
  - keepers' rooms and levels;
  - seams clear of the ways;
  - the Knocker in the Sump;
  - each level's reward, and deep finds up to their cap;
  - the mouth on clear ground in the quarry.
- `apps/server/test/mine.test.ts`:
  - down and up, and only at the ways;
  - the winze's gate;
  - the guard;
  - saves above;
  - keepers sent only to players down there, and only on their own level;
  - who goes on down there after a lost connection or a restart, and who comes up;
  - each winze asking more (the 30-fathom one: a rare pickaxe and Mining 20).
- `packages/session/test/findable.test.ts`: nothing above rare on the surface, and epic to mythic down the mine.
- `apps/web/test/mine-alone.test.ts`: every level goes on without a connection, and no hidden way does.
- `tests/e2e/slice.spec.ts`, "Wheal Orla": down the adit, gather a seam, turned away at the winze, and back up.
- `tests/e2e/world.spec.ts`, "down Wheal Orla when the connection goes": it drops and returns, and a new game starts above.

## Not done yet

- The Knocker's own model and mechanics (it fights as the elites do), the mine's own music (it borrows the Depths'),
  sounds, and the creative director's models for the rest.
- The deep levels' balance hasn't been played: the gates, the keepers' levels and the drop chances are first guesses.
- Guests can't go down the winze online: the server keeps only signed-in characters' tools and skills.
