# Weapon skills: what each weapon teaches

**Status:** built, 4 Dec 2026. Item 3 of the roadmap ([roadmap.md](roadmap.md)): every kind of weapon has skills of its own.
Before this, only the longsword had any. **Choices built 7 Dec 2026** (section 2): from mastery 6, each lesson is one of two,
so two players with the same weapon can play it differently.
**Plain words, 10 Dec 2026** (Neal's notes): every skill's description says what it does in one line, the facts under its
name say "Double damage to a staggered enemy" rather than "×2 on one staggered", and habits show as **Passive**. New names
for some melee skills were proposed for Neal and the creative director to approve; none is changed until they do.

**The names, the numbers and the looks are placeholders for the creative director.**

## 1. How it works

- **Using a weapon raises your mastery of it,** as before: hits on real enemies, up to mastery 30, 1% more damage a level.
- **Mastery teaches five things,** at the same levels for all eight weapons. The first is everyone's; **the other four are
  each a choice of two:**

  | Mastery | 3 | 6 | 9 | 12 | 18 |
  | --- | --- | --- | --- | --- | --- |
  | Teaches | a skill | one of two skills | one of two passives | one of two skills | one of two passives |

- **Skills** are used with keys 1 to 4. **Each weapon has its own bar,** so changing weapon changes what the keys do, and back.
  A new skill goes on the first free key. The Skills screen (I, then Skills) moves them.
- **Passives** (habits, in the code) are small, always on, and only with that kind of weapon in hand. The Skills screen
  labels each one "Passive".
- **The Skills screen** shows any of the eight, whatever you're holding: its bar, what it has taught you, what comes next, and
  the choices.

## 2. Choices

**Why.** Until 7 Dec every weapon's lessons came in a line: everyone with a mace learned the same five things, so two players
with the same weapon played the same. That kept Builds at 4 when the target was 5 ([roadmap.md](roadmap.md), "Where we are
(7 Dec 2026)").

**What was considered.**
1. **A choice of two at some mastery levels.** Chosen: the simplest that makes builds differ. It needs 16 new skills and 16
   new habits, one screen change, one new action and one new field in the save.
2. **More skills than keys,** filling the four keys from what you've learned. Choosing four of five only leaves one out, so
   each weapon would need six or more: 24 new skills or more, not 16. And a bar changes in a moment, so it would be a loadout
   you swap before each fight rather than a way you play.
3. **A tree with points to spend,** like New World's weapon mastery. The most choice, but it needs points, a tree screen and a
   respec of many points, for five lessons a weapon. Worth it later if each weapon gets many more lessons.

**The rules.**
- **Mastery 3 teaches everyone the same first skill,** so the first hour is the same for everyone ([first-hour.md](first-hour.md)).
- **At 6 and 12 you take one of two skills; at 9 and 18, one of two passives.**
  - The two skills at a level do different jobs: a finisher or a guard-breaker, a crowd or armour, a counter or a charge.
    Whichever you take, no two of your skills do the same job (a test in `skills.test.ts` checks all four sets of each weapon).
  - The two habits at a level are the weapon's own, or a plain one. At 9 the plain one is "attacks cost 10% less stamina",
    and at 18 it is "skills are ready 12% sooner". The longsword's own habits are those two, so its plain ones are "6% faster"
    and "+5% damage". The staff's own habit at 9 is "skills sooner", so at 18 its plain one is "+4% critical hits".
  - So each weapon can be played 16 ways by mastery 18, 4 of them with different skills.
- **Until you choose, you have the first of the two,** which is what everyone had before choices. So:
  - characters from before this keep their line, with nothing to do;
  - a new skill still goes on a free key the moment it's learned, and a toast says what the other one is.
- **You choose on the Skills screen** (I → Skills), once your mastery has reached the level: "Take it instead" on the other one.
- **The first choice at a level is free. Changing it after that costs 20 coins.**
  - **Why coins, not free:** a choice you can undo for nothing before every fight is a loadout, not a build: everyone would
    carry both. 20 coins is three or four kills. That's cheap enough to try both, which matters while the numbers are a first
    pass. The coins leave the game, like the trading post's listing fee.
  - **Why the Skills screen, not a trainer:** the game has no trainer. A new one needs the creative director's model and a
    place in the village. The perks' re-pick at Orla doubles its fee each time. That suits a crafting specialisation, which
    changes what the forge makes, but here it would punish trying both halves of a weapon.
  - A new skill takes the key the old one had.
- **The server decides.**
  - It keeps the choices with the character. It refuses a skill that the character hasn't both learned and chosen:
    `playerHit` allows only `Session.usableSkills()`, which now counts the choices. That holds for duels too.
  - Choosing is an action the server checks: a weapon, a level with a choice, mastery that has reached it, one of its two, and
    the coins.
  - A guest's choices, like their mastery, aren't known to the server. Their cooldowns are allowed the shortest that any
    choice of habits could give (12% off for every weapon now).
- **Saves:** `progression.weaponChoices`, by weapon and then level: the id of the one chosen. It's optional and checked on load.
  An id the game doesn't know counts as no choice, so you get the first.
- **Protocol:** one new action, `{ k: 'weaponChoice', family, level, pick }`. Older servers refuse it as malformed.
  `WORLD_PROTOCOL` stays 3.

## 3. The skills

Damage is against one plain blow of the same weapon (Light I is ×1, Heavy Strike ×2). Every weapon gets something that the
other attacks can't do. Each skill marked *or* is the other half of the choice above it.

| Weapon | Mastery | Skill | Damage | Wait | Stamina | What it's for |
| --- | --- | --- | --- | --- | --- | --- |
| Longsword | 3 | Lunging Thrust | ×2.2 | 6 s | 3.5 | Dashes 4 m; pierces |
| | 6 | Final Slash | ×3.6 | 15 s | 5.5 | ×1.7 more on one staggered or below 30% health |
| | *or* | Thwart | ×1.8 | 8 s | 3 | Breaks a guard |
| | 12 | Moulinet | ×2.1 | 10 s | 4 | Everyone around you |
| | *or* | Half-Sword | ×2.4 | 10 s | 4 | Ignores 60% of defense; pierces |
| Short sword | 3 | Beat | ×1.4 | 7 s | 2.5 | Breaks a guard |
| | 6 | Slip Under | ×2 | 8 s | 3 | Dashes 2.6 m; pierces; ignores 40% of defense |
| | *or* | Wide Berth | ×1.7 | 8 s | 3 | Everyone in front of you |
| | 12 | Riposte | ×1.6 | 9 s | 3 | ×1.8 more on an enemy that's attacking, or just has |
| | *or* | Home Thrust | ×2 | 12 s | 3.5 | ×1.8 more on one staggered or below 30% health; pierces |
| Greatsword | 3 | Murder Stroke | ×3.2 | 9 s | 5 | Blunt; staggers hard |
| | 6 | Clear the Ground | ×2.8 | 12 s | 5 | Everyone within 3.8 m |
| | *or* | Forlorn Hope | ×2.7 | 9 s | 4.5 | Charges 4.5 m |
| | 12 | Felling Cut | ×6 | 18 s | 8 | The hardest blow there is, after nearly a second's wind-up |
| | *or* | Forestall | ×2.8 | 12 s | 5 | ×1.7 more on an enemy that's attacking, or just has |
| Axe | 3 | Beard Hook | ×1.9 | 8 s | 3.5 | Breaks a guard |
| | 6 | Hew | ×2.3 | 9 s | 4 | Everyone in front of you |
| | *or* | Kerf | ×2.4 | 9 s | 4 | Ignores 50% of defense |
| | 12 | Kindling | ×3 | 14 s | 5 | ×1.8 more on one staggered or below 35% health |
| | *or* | Springboard | ×2.9 | 11 s | 5 | Leaps 3.6 m onto one enemy |
| Mace | 3 | Stave In | ×2.4 | 9 s | 4.5 | Breaks a guard; ignores 25% of defense; staggers hard |
| | 6 | Knell | ×2.6 | 12 s | 5 | Everyone within 4 m; staggers hard |
| | *or* | Bowl Over | ×2.8 | 10 s | 4.5 | Charges 3.5 m; staggers hard |
| | 12 | Pestle | ×3 | 14 s | 5 | ×2 more on one staggered or below 20% health |
| | *or* | Mortar | ×3.8 | 15 s | 5.5 | Ignores 40% of defense; staggers hard |
| Dagger | 3 | Cutpurse | ×1.8 | 6 s | 2.5 | Dashes 4.5 m, and quick |
| | 6 | In the Gap | ×1.9 | 8 s | 3 | Ignores 75% of defense |
| | *or* | Quillon | ×1.4 | 8 s | 2.5 | ×1.9 more on an enemy that's attacking, or just has |
| | 12 | Misericorde | ×2.3 | 14 s | 4 | ×2.1 more on one staggered or below 30% health; ignores 40% of defense |
| | *or* | Rondel | ×1.4 | 9 s | 2.5 | Everyone around you |
| Staff | 3 | Besom | ×1.4 | 8 s | 3 | A swing, not a spell: everyone around you, blunt |
| | 6 | Linstock | ×1.6 | 8 s | 3 | A very fast bolt, 22 m |
| | *or* | Rammer | ×1.1 | 8 s | 2.5 | A thrust, not a spell: breaks a guard, blunt |
| | 12 | Slow Match | ×4.2 | 18 s | 7 | A second to make, a slow bolt, 18 m; staggers hard |
| | *or* | Petard | ×1.8 | 11 s | 3.5 | A bolt that ignores 60% of defense, 20 m |
| Bow | 3 | Parting Shot | ×1.2 | 8 s | 3 | Leaps back 3.6 m as it shoots, 20 m |
| | 6 | Bodkin | ×2 | 9 s | 3 | Ignores 75% of defense, 26 m |
| | *or* | Blunt | ×1.6 | 8 s | 3 | Blunt; staggers hard, 22 m |
| | 12 | Clout | ×3.4 | 14 s | 5 | 36 m, farther than anything else |
| | *or* | Broadhead | ×3 | 12 s | 4.5 | Slash, not pierce, 26 m |

**What the choices make of each weapon:**

| Weapon | At 6 | At 12 |
| --- | --- | --- |
| Longsword | finish them (Final Slash) or open their guard (Thwart) | a crowd (Moulinet) or armour (Half-Sword) |
| Short sword | in under the armour (Slip Under) or room in front (Wide Berth) | answer an attack (Riposte) or finish (Home Thrust) |
| Greatsword | clear a crowd (Clear the Ground) or charge in (Forlorn Hope) | the biggest blow (Felling Cut) or answer an attack (Forestall) |
| Axe | a crowd in front (Hew) or armour (Kerf) | finish (Kindling) or leap in (Springboard) |
| Mace | everyone around (Knell) or charge in (Bowl Over) | finish (Pestle) or crush armour (Mortar) |
| Dagger | armour (In the Gap) or answer an attack (Quillon) | finish (Misericorde) or everyone around (Rondel) |
| Staff | a fast bolt (Linstock) or a guard-breaking thrust (Rammer) | the slow great bolt (Slow Match) or armour (Petard) |
| Bow | armour (Bodkin) or a blunt arrow that staggers (Blunt) | the long shot (Clout) or a cutting arrow (Broadhead) |

**What a skill is worth.** Measured for the time and stamina it takes, against plain attacks with the same weapon (a test in
`skills.test.ts` keeps to it, for all 40):
- a skill for one enemy does clearly more damage than plain attacks would in that time;
- one that breaks a guard, or waits for its moment, does about the same until then. At its moment it does one and a half to two
  and a half times as much;
- one that hits several does about the same to each of them;
- each gets well over half of what plain attacks do with the same stamina.

The first numbers tried failed this: with every melee weapon, using the skills did less than swinging. That was true of Lunging Thrust
(×1.6 for 4 stamina) and Final Slash (×3, ×1.5 more, for 7) as they were, so those two are stronger and cheaper than before. The
16 skills added with the choices were made to pass it from the start.

In a simulated 20 seconds at mastery 12, against one enemy that never guards, staggers or attacks, using every skill of the
first line as it's ready adds 2% (mace) to 13% (greatsword) for melee weapons, 17% for a bow and 25% for a staff. Over 40 seconds
both ways run out of stamina and come out about even.

## 4. The passives (habits)

At mastery 9 and 18, one of two. The first of each pair is the weapon's own (what everyone had before choices).

| Weapon | 9 | 18 |
| --- | --- | --- |
| Longsword | Attacks cost 10% less stamina, *or* 6% faster | Skills ready 12% sooner, *or* +5% damage |
| Short sword | 6% faster, *or* attacks cost 10% less stamina | +4% critical hits, *or* skills ready 12% sooner |
| Greatsword | Staggers 20% harder, *or* attacks cost 10% less stamina | +5% damage, *or* skills ready 12% sooner |
| Axe | +5% damage, *or* attacks cost 10% less stamina | Staggers 20% harder, *or* skills ready 12% sooner |
| Mace | Ignores 12% of defense, *or* attacks cost 10% less stamina | Staggers 20% harder, *or* skills ready 12% sooner |
| Dagger | +5% critical hits, *or* attacks cost 10% less stamina | Ignores 12% of defense, *or* skills ready 12% sooner |
| Staff | Skills ready 12% sooner, *or* attacks cost 10% less stamina | +5% damage, *or* +4% critical hits |
| Bow | +4% critical hits, *or* attacks cost 10% less stamina | 6% faster, *or* skills ready 12% sooner |

## 5. The names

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

**The 16 added with the choices (7 Dec).** Each was checked against the source given. The creative director may keep or change
any of them.

| Name | What the word is | Source |
| --- | --- | --- |
| Thwart | The German longsword's *Zwerchhau*, the strike across, which breaks the guard from above. Old Norse *þvert*, "across"; it also means to foil | [Wiktionary](https://en.wiktionary.org/wiki/thwart), [Wiktenauer (Meyer)](https://wiktenauer.com/wiki/Joachim_Meyer), [ARMA](https://thearma.org/essays/mastercuts.html) |
| Half-Sword | *Halbschwert*: the off hand on the middle of the blade, to thrust into the gaps in armour | [Wikipedia](https://en.wikipedia.org/wiki/Half-sword) |
| Wide Berth | Room for a ship to lie at anchor; "give a wide berth", keep well clear | [Wiktionary](https://en.wiktionary.org/wiki/give_a_wide_berth) |
| Home Thrust | A well-aimed thrust that reaches a vital part; a remark that hits home | [Wiktionary](https://en.wiktionary.org/wiki/home_thrust) |
| Forlorn Hope | The band that led an assault. Dutch *verloren hoop*, "lost troop", not "hope". The Landsknechts' *verlorene Haufen* went into the pikes with two-handed swords, for double pay | [Wikipedia](https://en.wikipedia.org/wiki/Forlorn_hope) |
| Forestall | Old English *foresteall*, an ambush or waylaying: to meet something on its way and stop it | [Dictionary.com](https://www.dictionary.com/browse/forestall), [Wiktionary](https://en.wiktionary.org/wiki/forestall) |
| Kerf | The notch a saw or an axe cuts. Old English *cyrf*, "a cutting" | [Wiktionary](https://en.wiktionary.org/wiki/kerf), [Wordnik](https://www.wordnik.com/words/kerf) |
| Springboard | The iron-shod board a faller set in a notch cut in a great trunk, to stand on above its swollen foot | [Wordnik (Century)](https://www.wordnik.com/words/springboard), [Forestry Days](https://forestrydays.com/blog/springboards) |
| Bowl Over | To knock down, as a bowl does the pins; to astonish | [Wiktionary](https://en.wiktionary.org/wiki/bowl_over) |
| Mortar | The bowl a pestle grinds in, and the short cannon named after it, whose shells come down from high up. Latin *mortarium* | [Wiktionary](https://en.wiktionary.org/wiki/mortar), [Wikipedia](https://en.wikipedia.org/wiki/Mortar_(weapon)) |
| Quillon | One arm of a sword's or dagger's cross, which catches a blade. Middle French, from *quille*, a ninepin | [Merriam-Webster](https://www.merriam-webster.com/dictionary/quillon), [Wiktionary](https://en.wiktionary.org/wiki/quillon) |
| Rondel | The rondel dagger, a stabbing dagger named for its round guard. Old French *rondel*, "little round" | [Wikipedia](https://en.wikipedia.org/wiki/Rondel_dagger) |
| Rammer | The gunner's staff that rams the charge home | [Wiktionary](https://en.wiktionary.org/wiki/rammer) |
| Petard | A small bomb fixed to a gate to blow it in. French *péter* ("hoist with his own petard") | [Wikipedia](https://en.wikipedia.org/wiki/Petard) |
| Blunt | An arrow with an unsharpened head, to stun rather than pierce | [Wikipedia](https://en.wikipedia.org/wiki/Arrow) |
| Broadhead | The wide cutting arrowhead, as against the narrow bodkin | [Wikipedia](https://en.wikipedia.org/wiki/Arrow) |

What the check turned up, for the creative director:
- **Dropped:** *Overrun* (for Liechtenauer's *Überlaufen*) now reads as a charge, not a counter. *Main-Gauche* (the parrying
  dagger) is a stock dagger name in many games.
- **Kept with care:**
  - Rondel's skill is a circle of stabs, not cuts, because the rondel was a stabbing dagger.
  - Petard's bolt fastens and then goes off, because a petard was fixed to a gate, not fired.
  - Mortar works through the cannon, whose shells fall from high up. It's also the other half of Pestle on purpose: at mace
    mastery 12 you take the pestle or the mortar.
- **Worth knowing:**
  - *Half Sword* is also the name of an indie game.
  - "Thwart" is Jeffrey Forgeng's rendering of *Zwerchhau*; other translators say "crosswise".

## 6. How it's built

- **`packages/game-rules/src/skills.ts` has everything:** one row a skill (its words, cost, attack and extra rules), the
  habits, the lessons and choices, and the bars. `ATTACKS` and the stamina costs take the skills from there, so a new one is
  one row, its id, and its move in the browser.
- **Lessons:** `lessonsOf(family)` gives the five, each with one option or two; `chosenOption` is the one in effect (the first
  until a choice is made). `learnedSkills`, `habitsAt` and `cooldownAt` take the choices; `leastCooldown` is the shortest wait
  any choice could give, for guests. `chooseLesson` checks a choice and says what it costs.
- **What a skill adds to an attack:** `finisher` (staggered or badly hurt), `opening` (attacking, or just has) and
  `ignoreDefense`. `targetMultiplier` and `damageAgainst` work them out, for the server and for guests.
- **The habits are in `characterStats`,** so the character screen, the browser and the server agree. `Session.cooldownOf` gives
  a skill's wait with them.
- **The server checks** what it did before: the skill is learned and chosen, the weapon is in its own copy of your hands, the
  enemy is in reach, and the wait is over. Also:
  - one use hits each enemy once (a shot, one enemy), where before a changed browser could send the same hit several times
    in its first second;
  - a staff's Besom and Rammer are swings it accepts; sword swings with a staff are still refused;
  - a guest's mastery and choices aren't known to the server, so for them it allows the shortest wait a habit could give.
- **`Session.chooseWeaponLesson`** makes a choice: free the first time at a level, `CHOICE_FEE` (20) coins after. The new
  skill takes the old one's key (or the first free key), and the stats are sent again.
- **Saves:** `progression.skillBars`, a bar for each weapon, and `progression.weaponChoices`, both optional and checked on
  load. A weapon without a bar has its skills in order. The longsword's starts from the single `skillBar` older saves have,
  which is read and no longer written.
- **The protocol version is the same.** `skillbar` has an optional `family`, for emptying a key of a weapon that isn't in hand,
  and `weaponChoice` is new.
- **In the browser:** `entities/models/skillMoves.ts` says which of eleven moves each skill is, and a move is an existing clip, a
  pose, a flash (`fx/skillEffects.ts`) and an icon. The screen is `ui/SkillsScreen.ts`.

## 7. For the creative director

1. **The names and words** (section 5 and `skills.ts`): keep, change or replace any.
2. **The numbers** (sections 3 and 4): nobody has fought through a path with them yet. Neither have the levels been tried: a hit
   gives 1 to 10 mastery XP by its damage, so mastery 12 (2,420 XP) takes some 800 hits of 30 damage, or 240 of 135 or more.
   The choice fee (20 coins) is a first number too.
3. **Animations.** Every skill borrows a clip the library had: Murder Stroke looks like a heavy strike, and a bow's shots hold
   up their arms. The ones that would gain most from their own are the bow's and the staff's, then Murder Stroke, Beard Hook
   and Riposte. Of the 16 new ones: Springboard (a leap with the axe overhead), Forlorn Hope and Bowl Over (running charges),
   Half-Sword (a hand on the blade) and Quillon (a parry, then the stab).
   A new clip is a line in `animSets.ts` or `skillMoves.ts`.

## 8. Not done

- Spears and shields, which the roadmap lists, aren't weapon families the game has.
- Skills that move an enemy (a real hook or knock-back), poison, bleeding or slowing: the enemies have no such states yet.
- Mastery 18 to 30 still only adds damage.
- A tree with more lessons a weapon (section 2, option 3), or a third choice at mastery 24 or 30.
