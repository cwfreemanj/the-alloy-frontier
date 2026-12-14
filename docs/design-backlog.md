# Design backlog

Ideas the owner wants, written down so they aren't lost. These are not tasks in progress. Before one
is started, it gets a design pass with the owner and, if it spans sessions, a handoff file
(see `AGENTS.md`).

## 1. Training perks and titles ("separate effects")

**Update 2026-11-27:** perks and titles are part of the proficiency tree proposal,
[proficiency-tree.md](proficiency-tree.md) (perk choices at branch milestones, titles at the top).

**Owner's intent (2026-11-24):** reward players for doing more than the normal path. Today,
trained levels and allocated stat points add up to one total (decided for now). Later, trained
growth should also unlock things points can't buy.

What exists to build on:
- Trained levels per attribute (`progression.attributes`), separate from allocated points
  (`progression.allocated`). The split is kept in the data, so perks can read it.
- Records in `SessionData.stats` (kills by enemy type, items forged, deaths, play time).

Open questions for the owner:
- Perks: passive bonuses (e.g. trained Strength 15 → heavy attacks cost less stamina), new
  actions, or both? Are they automatic or chosen?
- Titles: cosmetic only (shown above the name to other players), or with small effects?
- Which feats count: trained-level milestones, records (100 scavengers, 50 forges), first kills,
  doing things the hard way (masterwork only, no deaths)?

Implementation notes:
- Rules in `packages/game-rules` (a perk table keyed by condition) and awarded by the server,
  like attribute XP: only from things the server observes.
- Titles would need a field in `AvatarState` (protocol) so other players see them.

## 2. An adapting world

**Owner's intent (2026-11-24):** the world watches how players play and adapts. For example, if
lots of players farm one area with longswords, its enemies gain armor against that. If they
switch to axes or magic, the world shifts again.

What exists to build on:
- The server already observes every accepted hit: attack id, damage, and which enemy
  (`worldRoom.ts`, `hit`), plus kills per enemy and area (spawns in `packages/world`).
- Enemies now have attributes (`EnemyArchetype.attributes`) that contests compare against the
  player's, which gives the adaptation a set of values to adjust.

What's missing first:
- **Damage types and resistances.** Today there is only one weapon family (longsword) and no
  magic, so there is nothing to adapt *between*. A first step would add a damage type to
  attacks (slash / blunt / pierce / arcane...) and resistances to enemies.
- **Per-area enemy state that persists** (in Postgres, like characters), so adaptation survives
  restarts.

Sketch of the algorithm (to discuss):
1. For each area, keep a decaying tally of damage dealt by type, weapon family and attack
   (e.g. a 24-hour exponential moving average), and of kill rates.
2. Once a day (or every N kills), shift that area's enemy resistances and attributes a small
   step toward whatever is dominant, within bounds, and drift back toward the baseline when
   the pressure stops.
3. Show it in the world: a notice ("The scavengers of the Quarry have taken to wearing iron
   plates"), a visible armor variant (needs models from the partner), and new drops that
   reward the counter-strategy.

Risks to decide on:
- Griefing: a few players could deliberately push an area's adaptation. Weight by distinct
  players, and cap the step size.
- Fairness for new players: adapt per area, keep starter areas fixed, or scale by player level.
- Explainability: players should be able to see why the world changed.

## 3. Fishing

**Owner's intent (12 Dec 2026):** "We're going to implement fishing later." Noted here so it isn't lost; nothing is
built, and it stays out until after the contest (feature freeze is the end of Mon 14 Dec).

What exists to build on:
- Rivers and water in the world ([rivers.md](rivers.md)).
- Gathering (`POSE_GATHER`, gathered materials going into the inventory), which a cast and a catch could follow.

Open questions for the owner:
- What is it for: food and potions (alchemy), materials for the forge (a fish-scale or bone material), trade goods, or
  a calm pastime with records and rare catches?
- How does it play: a timing catch (a bite, then a tug), or something closer to the forge's hand-work?
- A rod as a tool you craft, and does its material matter?

Implementation notes:
- Rules in `packages/game-rules`, catches decided by the server (hard rule 5), like gathering.

## 4. Dyes, tints and lacquers: matching sets (planned for after the contest)

**Owner's intent (14 Dec 2026):** a purely cosmetic palette for anything made (weapons, armour, capes, tools): "change
the entire color palette of the item being crafted and basically over-ride any of the colors that item ... is currently
using", as a **trim**, a **tint** and a **laminate/shine**, so players can make whole sets that match. Agreed with the
creative director to build it after the contest closes (18 Dec), since it needs new items, a new station, a minigame
and saves, and the feature freeze ended on 14 Dec.

### What players do

1. **Make a colourant at the Apothecary table**, a new alchemy station beside Ubrella:
   - Grind minerals and herbs from the trails in a mortar minigame, timed and rhythmic like the forge's hammer work.
   - What goes in sets the colour; how well it's ground sets its quality.
   - Kinds: **dye** (the main colour), **toner** (trim and metal accents), **tint** (a translucent wash) and **lacquer**
     (the finish: matte, satin, gloss, pearl).
2. **Apply one, two ways:**
   - **While making the item:** a palette panel during smithing, crafting and brewing. The colourant is spent with the
     other materials.
   - **Later, at the Apothecary table:** on any weapon or armour piece owned, spending one **binding flux** (a buffer
     made at the same table).
3. **Matching sets:** a piece remembers its palette, and the inventory shows it, so a set can be built to match.

### Rules to settle with the creative director

- Exactly which minerals and herbs make which colours (a table in `packages/crafting`), and how rare the bright ones are.
- Whether a palette can be stripped back to the material's own colours (probably yes, for a flux).
- Rarity colours stay on item names and frames, so a dyed piece still shows its rarity.

### How it would be built

- **Item data:** a `palette` on `ItemInstance`, the colourant's recorded result: base, trim, tint, finish, quality. It
  goes in the save format (`packages/save`, a version bump) and the world protocol, kept backward-tolerant (hard rule 7).
- **Server authority (hard rule 5):** the client sends "apply colourant X to item Y". The server checks both are owned,
  spends the colourant and flux, and writes the palette. The Apothecary minigame is scored the way forge sessions are
  (evidence replayed, `packages/crafting`).
- **Drawing:** the item's meshes already split into parts (blade, guard, grip; plate, trim, straps):
  - the dye takes the main parts;
  - the toner the trim;
  - the tint multiplies over everything;
  - the lacquer sets roughness and metalness, and a sheen for pearl.
  Worn armour (`WornArmour.ts`) and held weapons (`Weapons.ts`) read the same `palette`.
- **UI:** a palette panel in the forge, crafting and brewing screens (only when a colourant is owned), and an Apothecary
  screen with the mortar minigame and an "apply to owned gear" list.
- **Owners:** the server, save and protocol parts are Neal's area.
