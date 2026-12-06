# Weapon skills: what each weapon teaches

**Status:** built, 4 Dec 2026. Item 3 of the roadmap ([roadmap.md](roadmap.md)): every kind of weapon has skills of its own.
Before this, only the longsword had any.

**The names, the numbers and the looks are placeholders for the creative director.**

## 1. How it works

- **Using a weapon raises your mastery of it,** as before: hits on real enemies, up to mastery 30, 1% more damage a level.
- **Mastery teaches five things,** at the same levels for all eight weapons:

  | Mastery | 3 | 6 | 9 | 12 | 18 |
  | --- | --- | --- | --- | --- | --- |
  | Teaches | a skill | a skill | a habit | a skill | a habit |

- **Skills** are used with keys 1 to 4. **Each weapon has its own bar,** so changing weapon changes what the keys do, and back.
  A new skill goes on the first free key. The Skills screen (I, then Skills) moves them.
- **Habits** are small, always on, and only with that kind of weapon in hand.
- **The Skills screen** shows any of the eight, whatever you're holding: its bar, what it has taught you, and what comes next.

## 2. The skills

Damage is against one plain blow of the same weapon (Light I is ×1, Heavy Strike ×2). Every weapon gets something that the
other attacks can't do, and no two of its skills do the same job.

| Weapon | Mastery | Skill | Damage | Wait | Stamina | What it's for |
| --- | --- | --- | --- | --- | --- | --- |
| Longsword | 3 | Lunging Thrust | ×2.2 | 6 s | 3.5 | Dashes 4 m; pierces |
| | 6 | Final Slash | ×3.6 | 15 s | 5.5 | ×1.7 more on one staggered or below 30% health |
| | 12 | Moulinet | ×2.1 | 10 s | 4 | Everyone around you |
| Short sword | 3 | Beat | ×1.4 | 7 s | 2.5 | Breaks a guard |
| | 6 | Slip Under | ×2 | 8 s | 3 | Dashes 2.6 m; pierces; ignores 40% of defense |
| | 12 | Riposte | ×1.6 | 9 s | 3 | ×1.8 more on an enemy that's attacking, or just has |
| Greatsword | 3 | Murder Stroke | ×3.2 | 9 s | 5 | Blunt; staggers hard |
| | 6 | Clear the Ground | ×2.8 | 12 s | 5 | Everyone within 3.8 m |
| | 12 | Felling Cut | ×6 | 18 s | 8 | The hardest blow there is, after nearly a second's wind-up |
| Axe | 3 | Beard Hook | ×1.9 | 8 s | 3.5 | Breaks a guard |
| | 6 | Hew | ×2.3 | 9 s | 4 | Everyone in front of you |
| | 12 | Kindling | ×3 | 14 s | 5 | ×1.8 more on one staggered or below 35% health |
| Mace | 3 | Stave In | ×2.4 | 9 s | 4.5 | Breaks a guard; ignores 25% of defense; staggers hard |
| | 6 | Knell | ×2.6 | 12 s | 5 | Everyone within 4 m; staggers hard |
| | 12 | Pestle | ×3 | 14 s | 5 | ×2 more on one staggered or below 20% health |
| Dagger | 3 | Cutpurse | ×1.8 | 6 s | 2.5 | Dashes 4.5 m, and quick |
| | 6 | In the Gap | ×1.9 | 8 s | 3 | Ignores 75% of defense |
| | 12 | Misericorde | ×2.3 | 14 s | 4 | ×2.1 more on one staggered or below 30% health; ignores 40% of defense |
| Staff | 3 | Besom | ×1.4 | 8 s | 3 | A swing, not a spell: everyone around you, blunt |
| | 6 | Linstock | ×1.6 | 8 s | 3 | A very fast bolt, 22 m |
| | 12 | Slow Match | ×4.2 | 18 s | 7 | A second to make, a slow bolt, 18 m; staggers hard |
| Bow | 3 | Parting Shot | ×1.2 | 8 s | 3 | Leaps back 3.6 m as it shoots, 20 m |
| | 6 | Bodkin | ×2 | 9 s | 3 | Ignores 75% of defense, 26 m |
| | 12 | Clout | ×3.4 | 14 s | 5 | 36 m, farther than anything else |

**What a skill is worth.** Measured for the time and stamina it takes, against plain attacks with the same weapon (a test in
`skills.test.ts` keeps to it):
- a skill for one enemy does clearly more damage than plain attacks would in that time;
- one that breaks a guard, or waits for its moment, does about the same until then. At its moment it does one and a half to two
  and a half times as much;
- one that hits several does about the same to each of them;
- each gets well over half of what plain attacks do with the same stamina.

The first numbers tried failed this: with every melee weapon, using the skills did less than swinging. That was true of Lunging Thrust
(×1.6 for 4 stamina) and Final Slash (×3, ×1.5 more, for 7) as they were, so those two are stronger and cheaper than before.

In a simulated 20 seconds at mastery 12, against one enemy that never guards, staggers or attacks, using every skill as it's
ready adds 2% (mace) to 13% (greatsword) for melee weapons, 17% for a bow and 25% for a staff. Over 40 seconds both ways run out
of stamina and come out about even.

**The habits,** at mastery 9 and 18:

| Weapon | 9 | 18 |
| --- | --- | --- |
| Longsword | Attacks cost 10% less stamina | Skills ready 12% sooner |
| Short sword | 6% faster | +4% critical hits |
| Greatsword | Staggers 20% harder | +5% damage |
| Axe | +5% damage | Staggers 20% harder |
| Mace | Ignores 12% of defense | Staggers 20% harder |
| Dagger | +5% critical hits | Ignores 12% of defense |
| Staff | Skills ready 12% sooner | +5% damage |
| Bow | +4% critical hits | 6% faster |

## 3. The names

Real words, most of them from the trade or the fighting manuals the weapon comes from. Lunging Thrust and Final Slash had
their names already.

| Name | What the word is | Source |
| --- | --- | --- |
| Moulinet | A circular cut. French, "little mill" | [Wiktionary](https://en.wiktionary.org/wiki/moulinet) |
| Beat | A sharp knock on the other blade to open a way in | [Glossary of fencing](https://en.wikipedia.org/wiki/Glossary_of_fencing) |
| Riposte | The answer to an attack. Italian *risposta*, "reply" | [Merriam-Webster](https://www.merriam-webster.com/dictionary/riposte) |
| Murder Stroke | German *Mordhau*: the sword held by its blade, to strike with the hilt | [Wikipedia](https://en.wikipedia.org/wiki/Mordhau_(weaponry)) |
| Beard Hook | The "beard" is the axe blade's long lower edge, used to hook a shield down | [Wikipedia](https://en.wikipedia.org/wiki/Bearded_axe) |
| Stave In | To break in the staves of a cask | [Merriam-Webster](https://www.merriam-webster.com/dictionary/stave) |
| Knell | The sound of a struck bell. Old English *cnyll*, from striking | [Dictionary.com](https://www.dictionary.com/browse/knell) |
| Cutpurse | A thief who cut the strap a purse hung by | [A.Word.A.Day](https://wordsmith.org/words/cutpurse.html) |
| Misericorde | The thin dagger for the mortally wounded. French, "mercy" | [Wikipedia](https://en.wikipedia.org/wiki/Misericorde_(weapon)) |
| Besom | A broom of twigs. Old English *besma* | [Merriam-Webster](https://www.merriam-webster.com/dictionary/besom) |
| Linstock | A gunner's staff that held the match to fire a cannon. Dutch *lont* "match" + *stok* "stick" | [Merriam-Webster](https://www.merriam-webster.com/dictionary/linstock) |
| Slow Match | The slow-burning cord a linstock held | [Wikipedia](https://en.wikipedia.org/wiki/Slow_match) |
| Bodkin | A narrow arrowhead; an older word for a dagger | [Wikipedia](https://en.wikipedia.org/wiki/Bodkin_point) |
| Clout | Long-range archery at a mark on the ground. Old English *clūt*, a piece of cloth | [Wikipedia](https://en.wikipedia.org/wiki/Clout_archery) |

Slip Under, Clear the Ground, Felling Cut, Hew, Kindling, Pestle, In the Gap and Parting Shot are plain English for what they do.

## 4. How it's built

- **`packages/game-rules/src/skills.ts` has everything:** one row a skill (its words, cost, attack and extra rules), the
  habits, and the bars. `ATTACKS` and the stamina costs take the skills from there, so a new one is one row, its id, and its
  move in the browser.
- **What a skill adds to an attack:** `finisher` (staggered or badly hurt), `opening` (attacking, or just has) and
  `ignoreDefense`. `targetMultiplier` and `damageAgainst` work them out, for the server and for guests.
- **The habits are in `characterStats`,** so the character screen, the browser and the server agree. `Session.cooldownOf` gives
  a skill's wait with them.
- **The server checks** what it did before: the skill is learned, the weapon is in its own copy of your hands, the enemy is in
  reach, and the wait is over. New here:
  - one use hits each enemy once (a shot, one enemy), where before a changed browser could send the same hit several times
    in its first second;
  - a staff's Besom is a swing it accepts; sword swings with a staff are still refused;
  - a guest's mastery isn't known to the server, so for them it allows the shortest wait a habit could give.
- **Saves:** `progression.skillBars`, a bar for each weapon, optional and checked on load. A weapon without one has its skills in
  order. The longsword's starts from the single `skillBar` older saves have, which is read and no longer written.
- **The protocol version is the same.** `skillbar` has an optional `family`, for emptying a key of a weapon that isn't in hand.
- **In the browser:** `entities/models/skillMoves.ts` says which of eleven moves each skill is, and a move is an existing clip, a
  pose, a flash (`fx/skillEffects.ts`) and an icon. The screen is `ui/SkillsScreen.ts`.

## 5. For the creative director

1. **The names and words** (section 3 and `skills.ts`): keep, change or replace any.
2. **The numbers** (section 2): nobody has fought through a path with them yet. Neither have the levels been tried: a hit gives 1 to 10
   mastery XP by its damage, so mastery 12 (2,420 XP) takes some 800 hits of 30 damage, or 240 of 135 or more.
3. **Animations.** Every skill borrows a clip the library had: Murder Stroke looks like a heavy strike, and a bow's shots hold
   up their arms. The ones that would gain most from their own are the bow's and the staff's, then Murder Stroke, Beard Hook
   and Riposte.
   A new clip is a line in `animSets.ts` or `skillMoves.ts`.
4. **More choice.** The roadmap says a "tree". This is a line: everyone with a mace learns the same five things. A choice between
   two at some levels, as the disciplines' perks have, could come next.

## 6. Not done

- Spears and shields, which the roadmap lists, aren't weapon families the game has.
- Skills that move an enemy (a real hook or knock-back), poison, bleeding or slowing: the enemies have no such states yet.
- Mastery 18 to 30 still only adds damage.
