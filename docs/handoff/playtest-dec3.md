# Handoff: playtest list of 3 December 2026

The creative director (cwfreemanj, they/them) sent a playtest list on 3 Dec. It is being done in several pull
requests from one task, each opened for Neal to review; **don't merge them yourself**.

## Decisions already made (by the creative director, 3 Dec)

- **Bows and staves get real ranged attacks:** bows shoot arrows and staves cast bolts, and the server checks the hits.
- **Bram's shop keeps both kinds of stock:** the shared daily blueprints (#95) stay, and each player also gets a
  personal stock (gear, materials and blueprints) that moves up tiers with their standing.
- Repairs stay cheap (an earlier question went unanswered; assumed).

## Checklist

PR 1 (branch `playtest-dec3-fixes`):
- [x] Tools held the right way round for every tool, and drawn from their forge looks (pickaxe, hatchet, sickle
      and the lashed and iron ones); longswords drawn from forge looks too.
- [x] The dodge is a forward (or backward) roll instead of a crouch slide, for you and for other players.
- [x] Bosses respawn: the elite and the Warden after 5 minutes (`BOSS_RESPAWN_SECONDS`), on the server and offline;
      a boss stops waiting for players to leave once it has waited twice that long.
- [x] Elbows no longer go through shields: the worn shield moves out of the forearm's way each frame (`guardArm`).
- [x] Capes are cloth: a verlet sheet hung from the upper spine with the forge's numbers (`ClothCape.ts`), colliding
      with the torso and limbs; it keeps behind the legs, and starting or stopping doesn't fling it up.

Still to do (later PRs):
- [ ] #32 Item pictures for every item in every menu (inventory, forge, workbench, merchant, trade, trading post),
      materials included; repairs in a resizable sub-panel that gives the blueprints priority.
- [ ] #33 A materials panel wherever it's needed; sell materials to Bram; list them at the trading post (server-checked).
- [ ] #34 Bram's personal stock by standing tier; a visual overhaul of the shop and of the workbench menu.
- [ ] #35 Look at a player and press E: an inspect box (their figure, equipment, stats, trade, party, guild, whisper,
      friend); fix the trade box staying open after a decline; drop items so they show on the ground (server-owned).
- [ ] #36 A togglable activity log (items received, dropped, traded, and so on).
- [ ] #37 Item paths: clicking a proficiency-tree node shows that branch's path (levels, rarity unlocks, pictures,
      estimated stats).
- [ ] #38 New weapons: short sword, greatsword, dagger, axe, staff and bow. Blueprints, branches, crafting and combat
      (ranged attacks for the bow and staff).
- [ ] #39 Check everything against the forge.

## Current state

PR 1 is pushed. Verified: `npm run typecheck`, `npm test` (74 files, 561 tests) and `npm run build` pass. On this
machine (2 CPUs, software rendering), these browser tests pass: slice.spec.ts:58, :72 and :111, plus the forge
expansion test (:538). The full-loop test (:157) and the Armour Lab test (:839) fail here on unchanged `main` as well
(gathering takes about 9 seconds of real time against the test's 5-second wait; the Armour Lab test runs out of time).

## How to verify

`npx vitest run apps/web/test/armour-worn.test.ts packages/game-rules/test/respawn.test.ts`, then play: wear a cape
and run (it should trail and flutter, staying below the hips when starting and stopping), dodge (Space while moving),
mine with the pickaxe (head forward), and block with a shield on.
