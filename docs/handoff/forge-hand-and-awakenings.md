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

- [x] **1. The forge's hand** (branch `forge-hand`): tiered boards, the five new strikes, the server's replay, the
  protocol, the screen, tests, docs.
- [ ] **2. The Awakenings engine and the Hrofsele pair:**
  - the registry (`packages/game-rules/src/awakenings.ts`);
  - signs and `handSigns`, notes, the forge's answer, armour awakening;
  - worn abilities, the G slot from the registry, the protocol's `aw`;
  - the chests' hash fix, and the Hrofsele's chest switched to its pair.
- [ ] **3. Enemy conditions and the Moulin pair** (Embâcle, Débâcle; chill and shatter), and its chest.
- [ ] **4. The Hornito pair** (Malpaís, Reventón; scorch), and its chest.

## Current state

**Part 1 is built on `forge-hand`, with main (3add653) merged in.**
- **Checks:** typecheck, every unit test (139 files, 1,077 tests), and the build pass on the merge (2c2cd9e). That
  includes the new `forge-hand` tests in crafting, session and the server.
- **Browser tests** (Neal's go, 9 Dec):
  - the full suite on 2c2cd9e: 67 passed and 1 failed;
  - the failure was the new mastery-15 test's own mistake: it clicked a locked strike, which carries `aria-disabled`,
    so Playwright waited for it to be enabled until the test timed out;
  - the test now checks that the strike is disabled and that a forced click doesn't choose it;
  - both forge's hand tests then passed on their own. The game's code didn't change.
- **A muted local check of the screen:**
  - an epic pattern gave a 6×6 billet with squares up to 5, and every strike was offered;
  - the Hint forged it with five kinds of strike and 0 overwork;
  - at mastery 15 the locked strikes showed their levels.
- **The pull request:** #152.

## How to verify

- **Full checks:** `npm run typecheck`, `npm test` and `npm run build`.
- **The balance:** checked in `packages/crafting/test/forge-hand.test.ts` ("the balance, measured with the hint as the
  smith"). The table in `forge-hand.md` came from the same loop run over 150 boards per row.
