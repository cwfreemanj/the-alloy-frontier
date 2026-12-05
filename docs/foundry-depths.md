# The first dungeon: the Foundry Depths

**Status:** being built, 5 Dec 2026 (branch `foundry-depths`; progress in [handoff/foundry-depths.md](handoff/foundry-depths.md)).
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

- **The Sow lies along the end of the Pig Bed,** too heavy to move. It fights with what's in reach: a sweep, and a pour that
  marks a circle on the ground first.
- **Every so often it casts pigs:** small iron things that come out of the moulds along both walls and crawl to it.
- **A pig that reaches the Sow is taken back in:** the Sow heals, and takes less damage for a while.
- **So someone has to break the pigs off** while others fight. They're weak, but there are more of them than one player can
  catch and fight the Sow too. That's what needs a group.
- **Its strength is set by how many go in,** so two players can do it with care, and five without hurry.

## 3. How it's built

### Where it is

- **A region of its own, far east of the world:** x 1000, about 120 m long, with a flat floor at height 0. `terrainHeight` gives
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

## 4. Stages

1. **The place and the copies:** the region, the rooms and their colliders, going down and up, falling, and keeping copies
   apart. Two rooms with enemies.
2. **The Sow:** the third room, its fight and its pigs, and the rewards.
3. **Finding a group:** a list in the people window of players looking for one (the roadmap's "looking for group").

Stages 1 and 2 are one pull request: a dungeon without its boss shouldn't go live. Stage 3 is its own.
