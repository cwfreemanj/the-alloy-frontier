# The second quest: "Bench Marks"

**Status:** built, 4 Dec 2026. The second quest chain of roadmap item 2 ([roadmap.md](roadmap.md)): after "The Edge You Make",
it leads players through the three paths to their bosses.

**The story, the words, the rewards and the stones' look are placeholders for the creative director.**

## 1. The name

A **bench mark** is a surveyor's sign: a level groove cut in stone with an arrow under it. An iron bracket set in the groove
made a "bench" for the measuring staff, so heights could be taken from it again later. The word's other meanings came from
that one. It suits the quest twice, because one of its steps is at the workbench.

Sources: [Wikipedia, Benchmark (surveying)](https://en.wikipedia.org/wiki/Benchmark_(surveying)), and the University of
Richmond's [note on the word](https://blog.richmond.edu/writing/2025/09/29/word-of-the-week-benchmark/).

## 2. The story

Before the Compact laid roads, its Survey cut nine bench marks along the three paths, all measured from Orla's anvil. Nobody has
read them since the Foundry woke. Every one now reads three fingers low. A stone can sink, but nine don't sink by the same
amount: the stones are where they were, and it's Emberhold that has risen. Something under the village is getting up.

It also leaves a question about the bosses. They weren't sitting on the last stones. They were looking after them.

The ending leads to the dungeon on the roadmap, the Foundry Depths.

## 3. The steps

It opens by itself when the first quest is done, for characters who finished it long ago too.

| Step | What to do | Pays |
| --- | --- | --- |
| 1. The Survey's Stones | Speak with Orla | |
| 2. Near Ground | Read the marks at the Cinder Steps, Frostbit Pass and Briar Gate, in any order | 120 XP |
| 3. Three Fingers Low | Tell Orla | 60 coins, and enough flax, mossbell and the rest for the next two steps |
| 4. Against the Weather | Make a ring, necklace or cape with a material you choose | 60 XP |
| 5. Something for the Road | Brew a potion with a herb in it: any potion, since Emberleaf is a herb | 60 XP |
| 6. Middle Ground | Read the marks at Slagfall Gorge, the Glasswake Caves and Thornveil Deep | 280 XP |
| 7. Six Stones, One Mistake | Tell Orla | 150 coins and a found pattern |
| 8. Harder Metal | Forge a weapon, shield or armor with a core you choose | 80 XP |
| 9. What Sits on the Stone | Read the marks at the Caldera Rim, the Glacier Crown and the Root Terrace, past the Magma Warden, the Frost Colossus and the Grove Matriarch | 700 XP |
| 10. On the Level | Tell Orla | 200 XP, 400 coins and a found pattern |

Steps without XP above give the usual 40.

- **The paths are done a third at a time,** because that's how their levels go: 3 to 8, 9 to 16, and 17 to 28 with the bosses.
- **Each part of making something uses what's new** there: choosing materials at the workbench, herbs in potions, and choosing
  a core at the anvil.
- **The potion step takes any potion** (since 10 Dec 2026). It used to count only a herb added under "Add herbs", which its
  words never said. Every potion is made of Emberleaf, which the game calls a herb everywhere else: its kind, the patches it's
  cut from with a sickle, Herbalism, and the careful brew's "Add at least one herb". So the owner brewed about 60 potions and
  the step never finished, and nothing after it could start. Orla still suggests adding mossbell.
- **Potions brewed before count,** as stones read before do: a character who has brewed (any Alchemy) passes the step when
  it's reached. A character saved at it passes when it next loads.

## 4. The stones

- **Nine, three to a path,** each on clear ground at the far side of its zone. The last of each stands where the path's boss does,
  at the end of its deepest side trail.
- **Press E at one to read it.** What it says shows on the screen for a few seconds while the game goes on, so it's safe to read
  one with something chasing you.
- **The first reading of each gives XP** (40, 80 or 120 by how far out it is), and counts even before the quest asks for it.
- **The last three can't be read until you've beaten the boss there,** at any time. Beating it in a group counts for everyone the
  game gives the kill to.
- **The sign glows on the stones the quest wants.** The minimap points to the nearest, and the tracker lists all three.

## 5. In the code

- **The quest:** `packages/game-rules/src/benchMarks.ts`. `QUEST_LINE` in `quest.ts` is every quest in order, and each opens when
  the one before is done. To add a third, add it there and give its steps ids no other quest has.
- **The potion step:** `Session.brew` sends `brew_herbs` when what went in has a herb (`hasHerb` in `@alloy/crafting`, which
  counts Emberleaf). `Session.settleStep` checks whether the current step is already done, both when it's reached and when a
  character loads. Only the server brews for a signed-in player, and no action lets a browser send `brew_herbs`.
- **The stones:** `packages/frontier/src/marks.ts` works out their places, the same on the server and in every browser. They block
  nothing, so no enemy, deposit or path moved.
- **The authority:** the action `{ k: 'mark', id }`. The server checks the player is within 2.6 m and, for the last three, that the
  character has beaten the boss. Making things counts only when the server makes them.
- **The save:** `quests` (the quests after the first, by id) and `marks` (the stones read). Both are optional, so older saves load
  unchanged. `quest` is still the first quest, and what depends on it (the forge, Bram's shop) works as before.
- **The game:** `BenchMarkStones.ts` (the stones), `Readings.ts` (what they say) and `Dialogue.ts` (Orla).

## 6. For the creative director

- The story and all its words.
- A model for the stones. They're a squared block with the sign on it.
- The rewards. The two patterns are made the way the paths' finds are, with the better odds a quest gives.
- Whether the last part should be done in a group. Nothing stops one strong player doing it alone.
