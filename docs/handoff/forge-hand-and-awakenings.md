# Handoff: the forge's hand and Awakenings

**Approved by Neal on 9 Dec 2026.** Four pull requests, built one after another: they share the forge screen, the
puzzle and the protocol, so they can't run in parallel. Part 1's page is [../forge-hand.md](../forge-hand.md); parts
2 to 4 will have `../awakenings.md`.

## The goal

**Neal's words, 9 Dec:**
- Many more forge-born abilities, and a lot more for armour.
- Start with the secret areas' blueprints: unique and sought after, at most two items able to awaken each ability.
- Clues as short notes on the blueprint, on the master forge's first screen ("Stay away from the heat", "That final
  smash"), with how the piece was hammered part of the secret.
- Levels should matter at the anvil: bigger, harder boards for finer pieces, and a new strike every 10 levels.

## Decisions already made (don't re-open without a reason)

**Part 1, the forge's hand:**
- **Boards by tier:** from the blueprint's level, raised by a found pattern's rarity. Tier 2 is the old board, square
  for square.
- **Strikes:**
  - set hammer at mastery 10, sledge at 20, draw out at 30, flatter at 40, fuller at 50;
  - draw out and the fuller turn (`dir`, `h` or `v`);
  - the server's replay refuses a strike the character's mastery hasn't taught.

**Awakenings (parts 2 to 4):**
- **Named pieces:** each hidden way's chest gives one of two named pieces, a weapon or an armour piece, half the time
  each. The pick uses a properly mixed hash; the old `secretPiece` hash bug let only 9 of its 18 pieces drop.
  Characters may open each chest once more.
- **Awakening:**
  - a piece awakens only with its three signs right: shard element, heat, quench, or hand (how it was struck, read from
    the strike list);
  - plus a resonance bar: 65% epic, 75% legendary;
  - the forge names which signs answered.
- **Notes:** three per piece, legible from Smithing levels (the piece's, then +5, then +10).
- **The six:**

  | Way | Weapon (G) | Armour (worn) |
  |---|---|---|
  | The Hrofsele | Hildegicel (greatsword) | Herenet (mail) |
  | The Moulin | Débâcle (staff) | Embâcle (sabatons) |
  | The Hornito | Malpaís (mace) | Reventón (gauntlets) |

  - Each pair joins when both pieces are worn.
  - The names are proposals: Neal picks.
  - The numbers, signs and notes are in the approved plan, `C:\Users\lynse\.claude\plans\merry-sproutinfork7863-of-467cfcce-0fcf-41cc-81f7-2b4352365555.md`.
- **New rules:** enemy conditions `chilled` and `scorched` (`packages/game-rules`), shared by the server and offline play.
- **Who decides:**
  - the server decides Malpaís, Débâcle and Hildegicel, and counts Reventón's pressure;
  - it accepts Embâcle only after a blow it sent;
  - Herenet is the browser's, as armour and guard are.

## Stages

- [x] **1. The forge's hand** (merged as #152 on 9 Dec, live): tiered boards, the five new strikes, the server's replay,
  the protocol, the screen, tests, docs.
- [x] **2. The Awakenings engine and the Hrofsele pair** (merged as #160 on 10 Dec, live). Design record:
  [../awakenings.md](../awakenings.md).
  - [x] the registry, in two halves (below);
  - [x] signs and `handSigns`, notes, the forge's answer, armour awakening;
  - [x] Hildegicel and Herenet: rules, server, browser, HUD (the G slot from the registry, the worn line);
  - [x] the chests' hash fix, the Hrofsele's chest switched to its pair, opening once more;
  - [ ] the protocol's `aw` (others seeing worn abilities): moved to part 3, which needs the same channel for enemy
    conditions;
  - [x] a browser test for the notes and an awakened Hildegicel (`slice.spec.ts`, "awakenings: …");
  - [x] the browser suite on this branch (Neal's go, 10 Dec): 71 passed, none failed, on c1131ed.
- [ ] **3. Enemy conditions and the Moulin pair** (Embâcle, Débâcle; chill and shatter), the protocol's `aw`, and its
  chest. Started 10 Dec on Neal's go, on branch `moulin`; a stretch for posting on 16 Dec, so live by Sun 13 or after.
  - [x] the chill and shatter in the enemy's brain (`CHILL`, `chill`, `clockStep`, `receiveHit`'s `shatter`); scorch
    stays with part 4, which uses it;
  - [x] Débâcle and Embâcle: the registry (signs, notes), the rules (`DEBACLE`, `EMBACLE`, `shatters`), the attack;
  - [x] the Moulin's named pieces (the staff and the sabatons) and its chest at version 2;
  - [x] the protocol (`cd` on enemies, `aw` on avatars, `{t:'embacle'}`) and the server (shatter, the pair's chill,
    Embâcle's report, `aw` from its own copy);
  - [x] the browser: the mirror's chill clock and rime (`Enemy.ts`), Débâcle's lane and shatter, Embâcle on a dodge
    (`Game.ts`, `fx/moulin.ts`), the HUD (from the registry), and the browser's own `aw`;
  - [x] docs (awakenings.md: the pair, the chill, who decides, the names, the balance; NEEDED: CD 30, TD 19), and a
    browser test (`slice.spec.ts`, "awakenings: the Moulin's pair …");
  - [x] the browser suite on Neal's go (10 Dec): 71 passed and 2 failed on a busy machine. The full-loop test passed
    when rerun alone, and the map test's failure is main's (below);
  - [x] main merged in (aa16eee: #165, #170, #171), with the typecheck, unit tests and build passing;
  - [ ] the pull request's merge on Neal's word.
- [ ] **4. The Hornito pair** (Malpaís, Reventón; scorch), and its chest.

## Current state

**Part 1 merged as #152 on 9 Dec, and part 2 as #160 on 10 Dec (merge 5f60bc4); both are live. Part 3 started on 10 Dec
on Neal's go ("Yes, start part 3"), on `moulin` from main d3185e1 (#162, the submission plan, merged first). It's a
stretch for posting on 16 Dec ([submission.md](../submission.md)): live by Sun 13 or it waits.**

Part 3 so far (10 Dec): built, with unit tests, docs and a browser test. The browser suite has run, and main is merged
in. It waits for Neal's word to merge.
- **Checks:** typecheck, every unit test (150 files, 1,188 tests) and the build pass.
- **A silent local check** (offline, `?debug&world=off&noaudio`, the browser pane): with the abilities on a worn staff
  and boots, G read "Débâcle", the worn line "Embâcle ready"; G on a chilled scavenger showed SHATTERED (46 damage, the
  chill spent, staggered); a blow taken in a roll's i-frames did no harm, chilled it for 5 s and set "Embâcle rests 8s";
  a chilled scavenger shows pale blue. No console errors from the change.
- **Balance, measured:** both of the Moulin's pieces can be woken from the Smithing that makes them (awakenings.md).
- **Browser tests** (Neal's go, 10 Dec): the full suite on aa7e2ad, 71 passed and 2 failed in 25.7 minutes. The machine
  was busy with other sessions' work: the run was about 30% slower than #161's. The new Moulin test passed, as did the
  Hildegicel and strafe tests.
  - The full-loop test failed at its end: E beside Orla didn't open her dialog for the report. Its warden fight took
    141 s, against 33 to 57 s in nine earlier runs. Rerun alone (Neal's go), it passed in 53 s, the warden in 47 s.
  - The map test fails at its last step, late in a full run, on main too. #168's run failed it the same way without
    part 3's code, and it passes run alone there. The lead found that #163 changed no behaviour. It isn't part 3's.
  - The first attempt collided with #168's run on the same ports (they started 17 s apart) and was stopped. Runs since
    use ports 4198 and 2589.
- **Main merged in** (aa16eee: #165, #170, #171). Only NEEDED.md and the dev log conflicted. The Moulin's items are now
  NEEDED CD 30 and TD 19. On the merged code, the typecheck, every unit test (155 files, 1,208 tests) and the build
  pass. The browser tests haven't run on the merged code.
- **The lead's #166 (elements) will use this chill** once part 3 is on main.
  - Until then, keep `chill()`, `chilledFor`, `chilled`, `clockStep` and `CHILL` as they are, and tell the lead's
    session when part 3 merges.
  - Débâcle shatters any chill, so #167's Frost then Débâcle is an area shatter. This was raised with Neal on 10 Dec;
    any chill counts unless he says otherwise.

Decisions on the way:
- **The lane is a narrow arc** (24°, 9 m): `inArc` widens by the target's body near the caster, so it's a lane close in
  too, and the browser's hit code and the server's reach check need nothing new.
- **Each Moulin chest holds the other piece's shard** (rime flint with the sabatons, frostglass with the staff): neither
  answers its own piece, and the pair is worth trading for.
- **Embâcle is signed-in only online**, like Herenet's report: the server can't see a guest's gear. Offline, the browser
  runs it by the same rules.
- **The chill is sent in half-second steps** (`cd.ch`), so a refreshed chill reaches browsers within half a second.

Part 2's notes, as merged:

- **A decision changed, and why:** the plan's single registry in `packages/game-rules` couldn't work, because
  `item-gen` can't import `game-rules` and generation has to check the signs. So it's in two halves: what wakes an
  ability (`packages/item-gen/src/awakenings.ts`, with `IMBUEMENTS` and the ratings built from it) and what it does in a
  fight (`packages/game-rules/src/awakenings.ts`).
- **A bug found and fixed on the way:** picking the named pieces inside `secretBlueprint` also turned the Deepwood's
  weekly contract rewards into Hrofsele pieces. The pick is now `chestBlueprint`, used only by the hidden ways' chests,
  and a test keeps contracts' pieces unnamed.
- **Checks:** typecheck, every unit test (147 files, 1,144 tests) and the build pass, including the new awakening
  tests in item-gen, crafting, frontier, session, game-rules and the server.
- **A silent local check** (offline, `?debug`):
  - the notes at Smithing 25: two legible, the third "A hand too old to read: Smithing 30";
  - Hildegicel and Herenet woken through the game's own forge action;
  - the answer naming the hand for a mail whose first blow missed the heart;
  - the HUD: "⚡ Hildegicel" by the weapon, the G slot named Hildegicel, and "Herenet ready".
- **Browser tests** (Neal's go, 10 Dec): the full suite on c1131ed, 71 passed and none failed in 14.7 minutes,
  including the new awakenings test.
- **Live** (10 Dec, 09:45 ET): the site serves index-KcauEzWm.js, which contains Hildegicel, Herenet, Hrofsele and the
  forge screen's notes and answer; `/world-info` answers ok, with accounts on Postgres.
- **Not checked yet:** a fight with Hildegicel and Herenet in the browser or on the live server (the server and unit
  tests cover their rules).
- **Next: part 3,** on Neal's go: enemy conditions (chill, scorch, shatter), the avatar's `aw`, and the Moulin's pair
  (Embâcle, Débâcle) with its chest at version 2.

## How to verify

- **Full checks:** `npm run typecheck`, `npm test` and `npm run build`.
- **The balance:** checked in `packages/crafting/test/forge-hand.test.ts` ("the balance, measured with the hint as the
  smith"). The table in `forge-hand.md` came from the same loop run over 150 boards per row.
