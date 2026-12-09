# The forge's hand: boards that grow with the piece, and strikes that come with mastery

**Status (9 Dec 2026):** built, waiting for review. This is part 1 of the plan Neal approved on 9 Dec, "The forge's
hand and Awakenings". Parts 2 to 4 forge abilities into the hidden ways' named pieces, and they'll have their own page,
`awakenings.md`.

## Why

**Neal, 9 Dec 2026:**
- Levelling blacksmithing brought little: at the anvil there were two strikes, spread and focused, from the first sword
  to the last.
- A first weapon shouldn't have many impurities. A finer piece should be a bigger board with stronger ones (4 or 5 in a
  square, not 3).
- Every 10 levels of blacksmithing should teach a new strike, "more force, less force, more focused", and strikes should
  grow too.

**Before this:**
- **One board for everything:** 5×5, each square 0 to 3 stress, at least 18 in all.
- **Two strikes.**
- **Mastery's only effect:** one more strike per 25 levels.

## What players get

### Boards by tier

| Tier | Pieces | Board | Most in a square | Least in all |
|---|---|---|---|---|
| 1 | the first pieces: blueprint level 0 to 3, mostly iron | 5×5 | 2 | 12 |
| 2 | level 4 to 9: ironglass, and uncommon patterns | 5×5 | 3 | 18 (the board everything had before) |
| 3 | level 10 to 14, and rare patterns | 6×6 | 4 | 30 |
| 4 | level 15 to 19, and epic patterns | 6×6 | 5 | 36 |
| 5 | level 20 and up, legendary and mythic patterns | 7×7 | 5 | 50 |

- **The tier:** comes from the blueprint's level, raised by a found pattern's rarity.
- **The first step of a Masterwork says which:** "This billet: 6×6, up to 5 stress in a square."
- **Strikes grow with the board:** the heats' strikes (dull 6, cherry 8, bright 10) are for a 5×5. A 6×6 gets ×1.44 and
  a 7×7 ×1.96, rounded. Mastery still adds one per 25 levels.
- **Scoring hasn't changed:** the stress left, plus each overwork times the heat's price, against what there was.
- **Tier 2 is unchanged:** it's the same board, square for square, that every piece had before. A test checks it
  against the old code.

### A strike every 10 levels of blacksmithing mastery

| Mastery | Strike | What it does |
|---|---|---|
| from the start | **Spread** | −1 on a square and the 4 beside it |
| from the start | **Focused** | −2 on one square |
| 10 | **Set hammer** (less force) | −1 on one square. It never overworks: a tap on eased metal does nothing |
| 20 | **Sledge** (more force) | −3 on one square. Overworks if the square holds less than 3 |
| 30 | **Draw out** | −1 on three squares in a row, or down a column |
| 40 | **Flatter** | −1 on each square of a 3×3 block. Overworks each eased square in it |
| 50 | **Fuller** (more focused) | −2 on two squares side by side, or one above the other |

**How the screen shows them:**
- Every strike is on the Masterwork screen, two to a row.
- An unlearned one is dimmed, with the mastery that teaches it ("Blacksmithing 30").
- Draw out and the fuller turn: choose one again, or press R while the board has focus. The highlight shows where it
  falls.
- The Hint knows every strike the smith does, each way it can lie.

**The names are the smith's own words:**
- **Set hammer:** a small flatter, for finishing in tight spots.
- **Sledge:** the heavy two-handed hammer a striker swings.
- **Drawing out:** lengthening a bar under the hammer.
- **Flatter:** a flat-faced tool for smoothing a broad face.
- **Fuller:** the grooving tool that necks the metal down.

Sources: [FAO, forging tools](https://www.fao.org/4/ah637e/AH637E05.htm),
[Penn State, blacksmith techniques](https://engr.psu.edu/MTAH/articles/techniques_blacksmith.htm),
[Storm the Castle, terms](https://stormthecastle.com/blacksmithing/blacksmithing-terms-and-definitions.htm).

### The balance

Measured with the Hint playing every strike, over many boards. It looks one strike ahead, so a player who plans does
better.

| | Mastery 0 | Mastery 40 |
|---|---|---|
| Tier 1, dull | 0.89 | 1.00 |
| Tier 2, cherry | 0.75 | 0.88 |
| Tier 3, cherry | 0.70 | 0.85 |
| Tier 4, cherry | 0.66 | 0.82 |
| Tier 5, bright | 0.72 | 0.90 |

- **A first piece is gentler** than an ironglass one.
- **At the same mastery, a finer piece is never easier.**
- **Mastery pays:** the new strikes lift a master's work by 0.1 to 0.2 on every tier.
- **Dull heat:** at mastery 40 and up, the flatter makes dull very strong, since its overwork is free there. The heat
  still matters to the pieces whose secret asks for one (part 2).

## How it's built

- **`packages/crafting/src/puzzle.ts`:**
  - `BOARD_TIERS` and `forgeTier`;
  - `createHammerBoard(seed, tier)`;
  - `STRIKES` and `strikesKnown`;
  - `strikeTargets`, `strikeOn` and `applyStrike` for every strike;
  - `strikesAllowed` by area;
  - `suggestStrike` over every known strike and way;
  - `evaluateHammerEvidence`, which refuses a strike the smith hasn't learned.
  - A strike that turns is kept in the strike list with its way (`dir`).
- **`packages/crafting/src/forge.ts`:**
  - `tierFor(inv, blueprintId)`;
  - `boardFor`, which builds the piece's own tier. The browser and the server both call it, so they build the same
    board.
- **The server:**
  - `Session.forge` gives the forge the character's own blacksmithing mastery, so a strike the character hasn't
    learned is refused, whatever the browser sends.
  - The protocol's forge evidence accepts the new strikes and a way, `h` or `v` (`FORGE_STRIKE_KINDS`,
    `packages/protocol/src/world.ts`). It's a test, not shared code, that keeps it the same list as the anvil's.
  - `WORLD_PROTOCOL` doesn't change: older browsers only ever send the two old strikes.
- **The screen** (`apps/web/src/ui/ForgePanel.ts`, `stations.css`, `station-look.css`):
  - the billet line;
  - the heats' strikes for this board;
  - one button per strike, with locks, and turning;
  - squares sized to the board, so a 7×7 fits where a 5×5 did and a 5×5 looks as it always did;
  - colours for stress 4 and 5.

## Tests

- **`packages/crafting/test/forge-hand.test.ts`:**
  - each tier's size, most stress and least stress;
  - tier 2 the same as the old board;
  - the tier from level and rarity;
  - strikes by area;
  - each strike's squares and overwork, with turning;
  - unlearned strikes refused in play and in the replay;
  - the Hint choosing a turned draw;
  - a forge with an unlearned strike refused, with nothing taken;
  - the balance: first pieces gentler, finer ones never easier, and mastery paying on every tier.
- **`packages/session/test/forge-hand.test.ts`:** a character of mastery 15 can't forge with a sledge, and one of 20
  can.
- **`apps/server/test/forge-hand.test.ts`:**
  - the protocol and the anvil know the same strikes;
  - new strikes and their way are read whole;
  - unknown strikes and ways are refused;
  - an older browser's strikes read as before.

## Not done yet

- **Level rewards for gathering and enchanting,** from the same note of Neal's. They'll be their own plan.
- **Upsetting:** a strike that moves stress rather than removing it, for a later level.
- **The browser tests haven't been run with this.** They wait for Neal's go. Two new ones are written for it, in
  `tests/e2e/slice.spec.ts`, but haven't run yet:
  - an epic pattern's 6×6 billet, every strike at mastery 50, a turned draw, and a forge with the Hint;
  - a first iron sword's gentle 5×5, and the strikes locked at mastery 15.
  - A muted local check of the same is in the dev log.
- **For the creative director:** the strikes' icons (plain marks for now: ✚ ● • ◉ ━ ▦ ▬), and how the bigger boards and
  the stress-4 and stress-5 squares look.
