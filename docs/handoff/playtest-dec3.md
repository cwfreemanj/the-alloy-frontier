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

PR 2 (branch `playtest-dec3-items`, stacked on PR 1):
- [x] Pictures for every item, blueprint, scroll and material (`ItemThumbs.picture`, `entities/MaterialModels.ts`):
      inventory, forge (blueprint cards, the showcase over the anvil, the projected result, repairs), workbench,
      trade window, trading post, quest summary. Bram's shop gets them in its overhaul (PR 3).
- [x] A materials grid of everything carried, grouped by kind (`ui/MaterialsGrid.ts`): inventory, forge, workbench.
- [x] The forge's materials and repairs share one tabbed sub-panel under the blueprints that can be dragged taller or
      shorter (`ui/Dock.ts`); the blueprint list always keeps at least 240 px.
- [x] The workbench is a list (with pictures and family filters) and a detail (picture, pictured needs, preview).

PR 3 (branch `playtest-dec3-bram`, stacked on PR 2):
- [x] Sell materials to Bram (`sellMat` action, `packages/session/src/shop.ts`), worst lots first, never above his
      selling price. (The trading post already lists material lots: its Sell tab, signed in, online.)
- [x] Each player's own shelves, growing with their standing (`bramShelves`), the next standing's shown locked;
      a second kept-aside blueprint from Trusted.
- [x] The shop's overhaul (`ui/Merchant.ts`): Buy, Sell, Blueprints and Trading post tabs, pictures throughout,
      the standing as a track. (The workbench's redesign was in PR 2.)

PR 4 (branch `playtest-dec3-social`, stacked on PR 3; docs/ground-and-inspect.md):
- [x] Look at a player and press E: their box (figure, worn gear pictured, stats from the server, social buttons).
- [x] The trade window always closes when the trade ends.
- [x] Drop items and materials; they lie on the ground (server's ground for signed-in players, the browser's for a
      guest) and can be picked up.

PR 5 (branch `playtest-dec3-log`, stacked on PR 4):
- [x] The activity log (H): every toast, system chat line and a new activity-only `log` event (forged, crafted,
      bought), sorted into kinds with filters and search, kept per character in the browser (`ui/ActivityLog.ts`).

PR 6 (branch `playtest-dec3-paths`, stacked on PR 5):
- [x] Item paths (`ui/ItemPath.ts`): click a limb of the tree to see Common → Mythic pictured, the branch level for
      each, open or locked, estimated base stats at the discipline level for that rarity, and every piece in the branch.

PR 7 (branch `playtest-dec3-weapons`, stacked on PR 6; docs/weapon-families.md):
- [x] Short sword, greatsword, dagger, axe, staff and bow: an iron and an ironglass blueprint each, forge looks,
      their own branches, two hands where they need them.
- [x] Bows shoot arrows and staves cast bolts (shot, drawn shot, bolt, blast), checked by the server (range, and the
      weapon in hand).

All items done; PRs 1–7 open for Neal (merge in order).

Still to do (later PRs): none from this list.
- [x] #39 Checked against the forge: every blueprint has a forge look (test `packages/item-gen/test/looks.test.ts`),
      every material has a picture from the forge's specimens or matching models, shop goods are forge-looked
      blueprints and real materials, and the new families use the workshop's base stats.

## Current state

PR 4: typecheck, unit tests and build pass (see the PR); checked the box with two guests on a local world server,
and dropping and picking up offline.


PR 3: typecheck, unit tests (76 files, 568) and build pass; Bram's browser test (sell a scroll and ore, buy a
blueprint, title) passes here.


PR 2: typecheck, unit tests (74 files, 561) and build pass; browser tests :277, :538, :582, the workbench (:700) and
the careful cut pass here. The two-player trade and trading-post tests (accounts.spec.ts:290, :486) time out here, and
the trading-post one times out on PR 1's code as well (two browsers on 2 CPUs).


PR 1 is pushed. Verified: `npm run typecheck`, `npm test` (74 files, 561 tests) and `npm run build` pass. On this
machine (2 CPUs, software rendering), these browser tests pass: slice.spec.ts:58, :72 and :111, plus the forge
expansion test (:538). The full-loop test (:157) and the Armour Lab test (:839) fail here on unchanged `main` as well
(gathering takes about 9 seconds of real time against the test's 5-second wait; the Armour Lab test runs out of time).

## How to verify

`npx vitest run apps/web/test/armour-worn.test.ts packages/game-rules/test/respawn.test.ts`, then play: wear a cape
and run (it should trail and flutter, staying below the hips when starting and stopping), dodge (Space while moving),
mine with the pickaxe (head forward), and block with a shield on.
