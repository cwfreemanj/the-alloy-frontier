# The first dungeon: the Foundry Depths

**Status:** built, 5 Dec 2026. Finding a group for it is in [parties.md](parties.md) ("Looking for a group").
Item 4 of the roadmap ([roadmap.md](roadmap.md)): a server-run place for one party, with three rooms and a boss that needs a
group. "Bench Marks" ends by pointing here ([bench-marks.md](bench-marks.md), section 2).

**The names, the story, the numbers and the looks are placeholders for the creative director.**

## 1. What players get

- **A way down in the Dormant Foundry,** behind the old core. Press E there to go down with your party: up to five, or alone.
- **Each party gets its own copy.** Nobody else is in it, and what one party does doesn't change another's.
- **Three rooms, one after the other.** A room's door opens when everything in it is beaten.
  1. **The Charging Floor:** where ore was fed in. Slaghounds and constructs.
  2. **The Bosh:** the furnace's wide middle. A warden and the constructs that serve it.
  3. **The Pig Bed:** where the iron was cast. The boss, the Sow.
- **Falling** sends you back to the bottom of the stairs, inside, while anyone in your party is still down there.
- **Leaving** is by the stairs. A copy stays for five minutes after the last of its party leaves, as they left it.
- **The Sow drops a found blueprint for everyone who helped,** of the Foundry's own, made at a high level.

## 2. The boss: the Sow

Molten iron ran from the furnace down one main channel, the **sow**, into rows of side moulds, the **pigs**. Hence "pig iron":
the moulds looked like piglets feeding. Sources: [Wikipedia, Pig iron](https://en.wikipedia.org/wiki/Pig_iron) and
[Etymonline](https://www.etymonline.com/word/pig%20iron), which also gives *sow* for a mass of metal from the 1400s.

- **The Sow waits at the end of the Pig Bed,** a giant knight with a greatsword (Muru's Stelae Knight, since 14 Dec 2026).
  Once the fight starts it walks the Pig Bed and comes after whoever it's fighting (it stood still until 14 Dec 2026).
  It fights with:
  - a wide sweep;
  - a pour that marks a circle on the ground nine metres ahead first;
  - tapping the hearth, a ring around itself;
  - a casting leap from 5 to 12 m off, like the hounds' pounce.
- **Every so often it casts pigs:** small iron things that come out of the moulds along both walls and crawl to it.
- **A pig that reaches the Sow is taken back in:** the Sow heals, and takes less damage for a while.
- **So someone has to break the pigs off** while others fight. They're weak, but there are more of them than one player can
  catch and fight the Sow too. That's what needs a group.
- **Its strength is set by how many go in,** so two players can do it with care, and five without hurry.

| | Stand-in value |
| --- | --- |
| Level, health | 22; 5,200 alone, ×1.45 for two, up to ×2.8 for five |
| A cast | the first 7 s into the fight, then every 15 s: 2 pigs more than the players in the room (3 to 7) |
| A pig | 150 health, crawls at 1.5 m/s (about 10 s from the walls), gives nothing when broken |
| A pig that gets in | heals 3% of the Sow's health, and +30% defense for 20 s (up to six at once) |
| Its reward | the usual for an elite, and for each player who helped, a found blueprint of the Foundry's at the highest level |

- **The fight starts** when someone walks into the Pig Bed. It **stops** when nobody living is left there: the pigs go back in
  and the Sow settles, healed.
- **The other rooms' enemies** are the paths' own at levels 18 to 20: three Slaghounds and two Sentinels, then a Warden with
  two Sentinels.

## 3. How it's built

### Where it is

Since 7 Dec 2026 the Depths are the first entry in the table of places under the world (`packages/world/src/places.ts`,
[mine.md](mine.md)), which Wheal Orla's levels share; nothing about them changed.

- **A region of its own, far west of the world:** x 1000, about 120 m long, with a flat floor at height 0. `terrainHeight` gives
  that floor there and `playableSdf` the rooms' walls, so the browser, the server's height check and the enemies all treat it
  like any other ground. No terrain is drawn there, and the world is past the camera's reach.
- **Every copy is at the same place.** The server keeps them apart: a player is sent only the players and enemies of their own
  copy. That's the first piece of the roadmap's "interest management" (item 6), by place rather than by distance.

### The server

- **`apps/server/src/depths.ts`** keeps the copies: whose party each is for, who's in it, its enemies, which doors are open,
  and the Sow's fight. The world room calls it.
- **Going down:** a `depths` message (enter or leave). The server checks the player stands at the way down, finds or makes
  their party's copy, moves them to the bottom of the stairs, and tells them where they are.
- **What changes in the world room:**
  - Each player has a place: the world, or a copy.
  - Enemies chase, hit and are hit only by players in their own place.
  - The position check knows the stairs and the doors: a closed door can't be walked through.
  - Players and enemies are sent only to those in the same place.
  - A signed-in character in the Depths is saved as standing at the way down, so a restart never leaves anyone in a copy
    that's gone.
- **Enemies of a copy** are `EnemySim`s like any others, with their own colliders (the doors are in them). They chase only
  players in their own room, and don't come back once beaten.

### The browser

- **`world/DepthsWorld.ts`** draws the rooms: stone, iron, the furnace's glow and the moulds. It's made of plain shapes, for
  the creative director to replace.
- **Going down** shows the rooms and hides the world's sky and lights; coming up does the reverse.
- **The doors** are colliders the browser adds and takes away as the server opens them.

### Protocol and saves

- New: the `depths` message each way, and the server's view of the copy (doors, rooms, the Sow). Old browsers ignore them.
- `left` gains an optional `away`, for a player who went somewhere others can't see, so nobody is told they "left the world".
- The protocol version is the same. Saves are unchanged.

## 4. For the creative director

1. **The names and the story.** The way down, the rooms, the Sow and the pigs are named from the foundry's own words. The
   Sow's place in Bench Marks' story (something under the village is getting up) is yours to write.
2. **The look.** The rooms are plain boxes in the workshop's brick, stone and iron. The Sow and its pigs are the construct
   figure, tinted. Both want models, and the Sow wants animations of its own, the pour above all.
3. **The numbers** in section 2 are stand-ins. Nobody has fought it yet.

## 5. For the technical director

The server changes are in your area. Worth a look:
- the per-place filtering in `publish`, `toSpace`, `near` and trades;
- the position check's new rules for the Depths;
- the copies' lifetime: five minutes empty, sixteen at most;
- the `debugDepths` message, which only a server with `ALLOW_TELEPORT` answers.

## 6. Not done

- **Unique blueprints:** the Sow drops the Foundry's found blueprints at their highest level, not designs of its own.
- **No lockout:** a party can go down again and again.
- **No limit on going down:** anyone can, at any level. The enemies are levels 18 to 22.
- **Nothing survives a restart:** a copy is gone when the server restarts. Its players come up at the way down.

## 7. Stages

1. **The place and the copies** (built): the region, the rooms and their colliders, going down and up, falling, and keeping
   copies apart. Two rooms with enemies.
2. **The Sow** (built): the third room, its fight and its pigs, and the rewards.
3. **Finding a group** (built): a list at the top of the people list of players looking for one, with what for. See
   [parties.md](parties.md).

Stages 1 and 2 went out in one pull request (117), stage 3 in its own.
