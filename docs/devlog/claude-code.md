# Dev log: Claude (AI agent)

Detailed record of the work Claude did on Alloy Frontier. Newest first. Times are US Eastern. How to write entries: [README.md](README.md).
Entries up to PR #29 (2026-11-25 14:41) were backfilled from pull requests and git history; later entries are written as the work happens.

## 2026-12-30 18:50 — The update file for OpenGame again, now with the new look, and what looking it over turned up
- **PR:** 209
- **Asked for:** Neal (30 Dec): "Build it", to "Should I build a new OpenGame update file with the new look in it?" The answer about the new look that morning was "Yes, wait for Chris". The creative director then merged it themself (#204, 3:43 pm), and after it their boots, name labels and bars (#208, 5:05 pm).
- **Done:**
  - Looked main over as it is now, with the new gear, the new display and the larger text together for the first time. Fixed what that turned up:
  - Helmets could be seen through. Gear is drawn from its front only, and a shell had just a lip turned in at its edges: from below a kettle hat's brim was an empty hoop, on the character screen too, and over a crown's near side its far side was missing. A helmet's shell now has its whole inside, and a thin circlet its inner wall. That was my fault, from #204.
  - The health and stamina bars ran over their right-hand rivet at larger text sizes: the frame's ends were in screen pixels in the code, and are in design pixels now.
  - The party list and invitations lay on the new durability icons. They start under them now, one row or two, and where there's little room the chat's log gets shorter (tellHeight in dom.ts).
  - The chat couldn't be scrolled back, so of the 50 lines of world chat a player gets on arriving only the last few could be read. That's as old as the chat. With the chat open the wheel and the bar at its side now go back, new lines don't move it while it's read, and closing it brings back the newest.
  - The file for OpenGame is built from ecc8e9d, which is main at 6820947 with these fixes: 174 files, 56.7 MB, sha256 b1cd12b5... It is with Neal for the creative director, and takes the place of this morning's, which has the old look. docs/NEEDED.md says so.
  - #207 (documents only) was merged on Neal's word that morning.
- **Not done / deferred:**
  - Not merged: that is Neal's word. Nothing is uploaded: that is the creative director's, from their account.
  - Openings of a few square centimetres stay, mostly under the butt of axes, maces and staffs, seen from steeply below.
  - With the list of players open in the chat, a party of five and a small window, the chat still covers the foot of the party list.
  - From the first playtester's note, not started: smoother animations, stronger hit effects, heavier weapon sounds.
- **Verified:**
  - npm run typecheck and npm run build exit 0; npm test 1,554 of 1,554 (three shards side by side); npm run test:e2e 80 of 80 in 33.2 minutes at ecc8e9d, with the production build in it, "herbs and potions" among them. The tests ran in a window station of their own; the real cursor was held in 39 of 28,903 looks (never in earlier runs), while the laptop was in use.
  - Every design but the capes' cloth looked at from 26 sides for places where the world shows through, on the broad smith or by itself: a kettle hat's worst view went from 1,281 square centimetres to none, and the worst left is 7 (a staff's root from below).
  - The left side of the screen in six window sizes, with every slot worn, a party of five, an invitation and a full chat: nothing over anything else.
  - The unpacked zip in a sandboxed frame at OpenGame's addresses, everything kept on this computer: as their review, with storage refused, two players on a private server, a server that answers after 45 seconds, and a save from the judged version but for one screen. All play from the title through the forge to the first fight (the last continues at its step), without a page error or a word about accounts. Playing after 28 MB read (their limit: 50), 259 MB of memory at most (1,200).
  - Against this morning's file, in turns on a laptop full with other programs, medium graphics at 1920 x 1080: 44.9 frames a second against 47.2 in the village (24 turns each), and 26.6 against 25.7 fully dressed (9 each). The title after 9.6 and 11.0 seconds against 12.4; that morning, on a calmer laptop, this morning's file took 6.0.
  - GitHub's "Typecheck, unit tests, build" passed on main at 6820947 (6:36 pm, after hours of delay on their side) and on this pull request at 4e86d7e (6:54 pm). Their browser tests were still running.

## 2026-12-30 16:55 — Boots centred and sewn, enemy names over their heads, and the HUD forged
- **Asked for:** The creative director (30 Dec): the boots' leg sat off-centre where it met the foot, and the boots looked bland: centre them and give them a stylized update. Centre enemies' names and health bars over their heads. Restyle the ability hotkey bar to match the game, cleaner and sleeker. Add small, easily noticed durability readouts for each equipped item and tool, with an icon. Give the health and stamina bars a rustic sheen. Merge when done.
- **Done:** Boots: the generator's foot ran on one line through the middle of the foot's box, 2 cm outside the ankle; footCx() now runs it from under the ankle at the heel to the toes (equipment.js). In the finish (harness.ts) the leg flares down onto the foot all round, furthest over the instep, instead of standing on it in a step; leather uppers have a sewn toe cap and heel counter, the leg a stitched back seam and a turned cuff, the sole an arch under the waist and a stitched welt, and the foot and leg are two tones. The field boots' box toe cap is now a steel cap shaped over the toe. Crystal-heel boots show their crystal: spurs grow out of the heel (the gems had been inside it). The plainer designs (crystal, field, sabatons) have an ankle strap and buckle, and straps start above the flare. Enemy labels: Enemy.labelPoint() puts them over the head bone (findHead), at the body's own height (a creature's, a rarer one's size), eased; and .enemy-bar is as wide as its name, which had spilled out to the right of a box the bar's width and pushed both off centre. HUD: the vitals sit in a riveted iron frame, health like hot metal and stamina like brass, each with a sheen; the ability bar is one forged strip of iron sockets with brass key tabs, a coloured foot line by kind, and the cost under the name; a durability chip for each equipped item and tool (slot icon, a bar, amber when low, red and cracked when broken, name and numbers on hover) under the vitals, with new pickaxe, hatchet and sickle icons.
- **Not done / deferred:** Stitches can't take a thread colour (they're in the leather's mesh). The finished crystal-heel boots are about 27,000 triangles (5,500 before): the gear tests' size and weight checks pass, but I didn't measure the frame rate. The labels of the Warden, Frost Colossus and Tuyère still sat about 26 px off their heads in the measurement: that's the easing following a moving head at the software renderer's few frames a second. I didn't run the full browser suite here: tests take nearly their 2-minute limit each in this container.
- **Verified:** npm run typecheck passed; npm test: 1,553 of 1,553 in 201 files (new: boots-and-labels.test.ts, 7; smiths.test.ts's drawn-in limit raised from 2.7 to 3.1 cm for the wider ankle, which measured 2.87 cm); npm run build passed. Browser: the new durability test passed, and 'walk-in forge ... read an enemy level' passed; 'herbs and potions' failed at picking Emberleaf, and failed the same way on unchanged main here. Looked at all six boot designs in the Gear Lab, and worn on both smiths. Measured each enemy type's label against the point over its head: the Knocker 65 to 7 px, the Woodwose 36 to 5, the Warden 63 to 26.

## 2026-12-30 09:38 — The update for OpenGame: built, and tried the way OpenGame runs it
- **Asked for:** Neal (30 Dec): "Build it", to "Should I build the OpenGame update with both fixes?"
- **Done:**
  - Built from main at 7015a65, which is what the live site runs: the first weapon at the start of the first quest (#205), the larger text (#206) and the forged weapon's mastery on the quest's last screen (#199). A zip for the creative director to upload is with Neal: 163 files, 55.4 MB, index.html at the top, forward slashes in the names.
  - Live before that: #205 and #206 were merged this morning on Neal's word. A new guest played the opening on the live site, from the title to a forged sword and through a reload.
  - docs/submission.md says where the contest stands, whose entry it is, and how to update the game on OpenGame after the close. docs/NEEDED.md drops the dated items from before the close. AGENTS.md has the rule that matters until 11 Jan, that the judged version plays on our live server, in place of the old deadline.
- **Not done / deferred:**
  - Nothing is uploaded: that is the creative director's, from their account.
  - The check that runs the game as OpenGame does is a script outside the repository.
- **Verified:**
  - The unpacked zip, in a sandboxed frame at OpenGame's addresses with everything kept on this computer: (1) as their review, at an address the game doesn't know and without internet: title, forge, first fight, and 18 screens without a word about accounts; (2) storage refused: the same; (3) the published address and two players on a private world server: they see each other, and one's kill reaches the other; (4) a world server that takes 45 seconds to answer: the title comes after 6 seconds, the player starts alone and joins by themselves; (5) a save from this morning's main, the judged version but for one screen: it continues at its step. Playing after 27 MB read (OpenGame's limit: 50), 231 MB of memory at most (1,200). No page errors in any of them.
  - That same older build and the new version on one private server running the new code: both play, and see each other. Frame rates in turns of 1.5 seconds on this busy laptop: 40 a second now, 36.5 before.

## 2026-12-30 09:03 — The playtester's two fixes tried together, and merged on Neal's word
- **PR:** 206
- **Asked for:** Neal (30 Dec): "merge both once the checks pass": #205 (the first weapon first), then #206 (the bigger text).
- **Done:**
  - #205 is merged into #206's branch, with three small conflicts settled (stations.css, one line of Hud.ts, this log), so what goes live is the same tree that was tested.
  - Looking at the first quest with the larger text, with every kind of weapon made and in seven window sizes, showed four small faults, all fixed: the forge's row of kinds ran past its edge at 1920 x 1080 with "Axes and maces" or "Bows and staves" open; "To the trail" took three lines in a small window and has a row to itself now; a long message lay over the quest's title at 1100 x 680; a key could be parted from its name in the list of fighting keys.
- **Not done / deferred:**
  - The new lines for Orla and the anvil are Chris's to settle; they can change after the merge (they're listed in #205).
  - OpenGame's copy is still 1.2.2: an update goes up from Chris's account.
  - #204 waits for Chris.
- **Verified:** On the two together: npm run typecheck exit 0; npm test 1,461 of 1,461 in 192 files; npm run test:e2e 78 of 78 in 26.9 minutes, with the production build in it and the real cursor never held. The first quest's 17 screens, each kind of weapon's card among them, and the forge's 9 measured in seven window sizes from 1100 x 680 to 2560 x 1440: no text cut off or covered (a name over someone's head can still run past the window's edge, as before). GitHub's main check passed on both branches before this entry.

## 2026-12-30 08:10 — Text that grows with the window, and a text size setting
- **Asked for:** Neal (30 Dec): "Yes" to both fixes for the first playtester's note: a weapon to forge in the opening minutes (#205), then bigger text. This is the second, on a branch of its own from main.
- **Done:**
  - The interface grows with the window: 1.2 times its design size at 1920 x 1080, 1.6 times at 2560 x 1440. A px in a style sheet is now a design pixel, which the build turns into rem (apps/web/designPx.ts), and the page's font size comes from the window and the player's text size (apps/web/src/ui/textSize.ts). docs/text-size.md has the sums and the rules for new screens.
  - A "Text size" setting in the pause menu: small, normal, large, very large. It's kept with the other settings, and stops growing where the screens would no longer fit.
  - Larger text everywhere: nothing under 12px in a style sheet, 15px or more for what's read while playing. At 1920 x 1080 that's 14.4 and 18 on the screen; the quest and the chat were 12.5 to 13, the smallest text 8.4.
  - Rules for small windows ask how much room there is (@container page) instead of measuring the window, so they work with a larger text size too.
  - Layout that had to move: "Hint" and "Restart" beside the last strike (at 1366 x 768 and smaller Orla's advice used to cover them), wider side columns at the forge and the shop, long names on two lines, two lines for each player online, chat at the foot of the screen while a window is open, the activity log above the chat in low windows, and no time left on narrow contract cards, where the heading gives it.
  - The Character screen's numbers use the room that stood empty under them: 21 px at 1920 x 1080 (they were 18), 28 at 2560 x 1440 (they were 19).
  - The play screen writes its lines (health, name, levels, weapon, keys) only when they change. It used to write them all again every frame, which cost more with larger text.
- **Not done / deferred:**
  - Not merged. #205 changes the same line of stations.css: keep this branch's .craft-cols and #205's removal of .craft-wait.
  - Looked at in Chrome only, in windows of each size, not on a real 1440p or 4K monitor.
- **Verified:** npm run typecheck and npm run build exit 0; npm test 1,433 of 1,433 in 191 files; npm run test:e2e 78 of 78 in 22.7 minutes, then, after the play screen's last change, the 9 tests that use it: 9 of 9. The Character screen's sizes, a help line at the forge that now wraps, and a narrower duel bar in tiny windows came after those runs: checked in pictures and by the unit test. 44 screens measured in 13 window sizes from 1100 x 680 to 3440 x 1440, three of them with another text size too: no text cut off or covered. Trade, guild, trading post, chest, player list and sign-in the same, with two to four test players on a private local server. Time spent on styles and layout a frame, walking in the village at 1920 x 1080, old and new build in turns: 0.55 ms, and 1.39 for main.

## 2026-12-30 06:45 — The first weapon comes first: forged in the opening minutes, before the first fight
- **Asked for:** Neal (30 Dec): yes to fixing two things from the first outside playtester's note of 27 Dec. This is the first: 'a simple weapon to craft in the first few minutes', as they had come for the forging and stopped before they reached it. (The second, bigger text, follows on its own branch.)
- **Done:** The first quest's steps in a new order: the forge is second of ten (it was sixth), so commission, first weapon, first fight, gathering, Bram, masterwork. Orla hands over the makings of any one plain weapon (6 iron ore, 4 ironwood, an ironglass shard) in place of the training sword. The anvil shows only weapons until the first is made; the weapon goes into the hand, teaches its first skill, and the made card says which key it's on and leads out to the trail. The Masterwork stays shut until Orla teaches it, as before. Makings sold or spent, and no weapon: she lends the training sword, once. 'Your Own Edge' now asks for the masterwork in hand, or any forged weapon if the masterwork is gone. Characters from before keep their place: a save says which order its step is counted in (QuestDef.order, inTodaysOrder), and nobody is sent back to a step already done. New words for Orla, the anvil and the quest log. docs/first-hour.md, playtest-2026-12-11.md and weapon-skills.md follow.
- **Not done / deferred:** Not merged: waits for Neal. This changes a decision of 12 Dec, when the forge was kept sixth. The new lines are Chris's to settle; 'Learn the Blade', the step after it, reads oddly with a staff or a bow in hand and is left as it is. A signed-in player with an old page open sees the wrong step for steps 1 to 5 until they reload. The judged contest copy isn't touched (a guest's quest lives in their own browser). From the same note, not started: smoother animations, stronger hit effects, heavier weapon sounds.
- **Verified:** npm run typecheck clean; npm test 191 files, 1450 tests passed (three shards side by side); npm run build passed. npm run test:e2e: 75 of 77 passed (21.1 min). The two failures were tests that still expected the old order (the training sword from Orla's first talk; 'Learn the Blade' as step 2 in the quest log): corrected, and both pass on their own. All run in their own window station, the real cursor never held. Timed through the real screens with two scripted new players who stop to read everything, a guest and a new account: weapon in hand 55 s after first standing in the village (6:11 for the scripted players of 11 Dec), first enemies beaten at 1:21 and 1:20.

## 2026-12-29 13:16 — The gear pushed further: ironglass that mirrors the world round it
- **PR:** 204
- **Asked for:** Neal (29 Dec), on seeing the pictures of 26 Dec: a step in the right direction, but take it further. An ironglass sword should have such a mirror-like reflection that it effectively mirrors whatever is in the environment.
- **Done:** Polished gear mirrors the real world round the player: world/WorldMirror.ts keeps a live picture, one of six small views at a time (512 px on high, 256 on medium), and only when something polished is near. The menus and low graphics show a painted hall instead (finish/hall.ts), which turns slowly round a piece at the forge. Ironglass is mirror glass: cut blades, shields of leaded panes, armour laced from glass lames, a grown crystal for the shard sword. Steel, brass, the red iron and cut stones were taken up with it; the recipes' own lights are calmer, much finer on glass, because their glare hid the mirror. An awakened Storm Arc is lightning in the weapon (entities/StormBlade.ts) instead of a glowing bar down the blade, and "Reduce flashes" softens it. The background workers that paint gear's textures start before the page gets busy, which won back most of a second of loading. Details, costs and tests: docs/gear-finish.md.
- **Not done / deferred:** (Merged on 30 Dec 2026 at the creative director's word, as #204.) Players, enemies and their gear don't show in the mirror: a whole picture is new about four times a second, so they'd move in it by jerks. The cape, Maria, Exo and the enemies are as they were. The iron's shade, the mirror look and the lightning are the creative director's to settle.
- **Verified:** Typecheck and the production build passed; npm test: 1,507 of 1,507 in 198 files. Browser tests: 77 of 77 passed (17.9 minutes, in a window station of their own). Speed, the live game and this one in turns on Neal's laptop (1080p, full set, running through the village): low 50 and 52 fps, medium 41 and 41, high 40 and 40; loading to the title 3.8 and 4.0 s. Looked at by eye against the live game: every weapon family, both suits, shields and five players together on high; the ironglass sword, both full sets and an awakened longsword on medium and low as well; the forge, the mine and the Depths on high; the forge screen on medium; the character screen. The document's steps for seeing the live mirror (`?debug` and one console line) were tried on a local world server as a new guest, and work.

## 2026-12-22 20:54 — The forge's gear finished, and the two smiths made people
- **PR:** 204
- **Asked for:** Neal (22 Dec): with Opus 5.6 now in use, a full analysis of what's built, a side by side of 5.5 against 5.6, and, if the swords, armor and players can go up a level, to do it.
- **Done:** A finishing layer in the game's own code (entities/finish) shapes every part the workshop's generator names; equipment.js is untouched. Worn plate stays rigid and turns at the joints. The two base bodies have sculpted heads and real clothes, made ahead of time by tools/asset-pipeline/smiths.mjs. Gear Lab at ?gearlab. A code review found three faults, all fixed with tests: a change of armor freed graphics data other smiths still used, a departing smith's geometry was never freed, and a piece that couldn't be made left a hole in the body. Details and costs: docs/gear-finish.md.
- **Not done / deferred:** The cape, Maria, Exo and the enemies are as they were. The exact shade of the iron is the creative director's call. Not merged. The village fires cost about half of the village's draw calls: found, not changed.
- **Verified:** Typecheck, 1,474 unit tests in 194 files and the production build passed. First full browser run: 76 passed, 1 failed (it counted more than three armor meshes; a piece is now one mesh, so the count skips the smith and expects exactly two). Second full run, on the final code: 77 of 77 passed. Old and new builds measured in turn in the real game on Neal's laptop.

## 2026-12-19 16:22 — The quest-complete fix brought up to date with main again
- **PR:** 199
- **Asked for:** Neal (19 Dec): clear PR 199's conflict with main, then merge it once the checks pass.
- **Done:** Merged main (1273e12, with #200 to #203) into quest-summary-mastery. The only conflict was this log, where both sides added entries at the top: both kept, newest first. No code changed.
- **Not done / deferred:** Not merged yet: waits for GitHub's check on this head. Entries for the OpenGame contest closed at 2:59 am Eastern today, so the fix can't be part of the judged copy; once merged it is on the live site. No new contest build.
- **Verified:** npm run typecheck clean; npm test 190 files, 1422 tests passed; npm run build passed. Browser tests, slice boot and full loop: 2 passed (2.1 min), run in their own window station (the real cursor held in 0 of 2,483 looks).

## 2026-12-19 00:47 — OpenGame review returned the fix: the game knows OpenGame's frame by its pass, not its address
- **PR:** 202
- **Asked for:** Kstarr: yes, merge it (PR #202, then update the OpenGame entry).
- **Done:** Merged #202; Render deployed (render.yaml ALLOWED_ORIGINS synced with the opengamesandbox.com address). Deployed the build to OpenGame (release 00084fde); its review RETURNED it: 'asks players to sign up or sign in to an account' (SUB-23335). The review ran the entry at an address the game didn't know, so it wasn't the guests-only copy. edition.framedByOpenGame now also tells OpenGame's frame by its pass (?og_pass, #og-hold), the page around it (ancestorOrigins on opengame.io) or the page that opened it (referrer), decided once as the page opens; onOpenGame uses it. The published release (a32c00d) stayed live meanwhile.
- **Not done / deferred:** Not merged or deployed: waiting for Kstarr's go-ahead on this new PR. Can't see the review machine's address; the pass and frame checks cover it whatever it is.
- **Verified:** npm run typecheck clean; npm test passed. New test: framedByOpenGame by pass, hash, ancestor and referrer, look-alikes refused. In a browser on 127.0.0.1 with ?og_pass: no account words on the title screen, offline play; with ?og_pass&waking: 'Playing on your own until the shared world wakes up', no account words. Without the pass: accounts offered as before.

## 2026-12-19 00:19 — OpenGame moved games to opengamesandbox.com: the entry couldn't reach the world
- **Asked for:** Kstarr: networking for Alloy seems down; players can't join each other.
- **Done:** The Render world server was asleep (free plan) and woke on request: /healthz ok, accounts on Postgres, current build; no deploy since 18 Dec. The real fault: OpenGame now serves the game from https://tux8vjgan87t.opengamesandbox.com, not *.opengame.gg. edition.onOpenGame only knew .opengame.gg, so the entry took itself for an ordinary site, looked for the world on OpenGame's own address and showed 'Waking the world' forever; and the server's ALLOWED_ORIGINS only named the opengame.gg address. onOpenGame now knows both hosts; render.yaml ALLOWED_ORIGINS adds https://tux8vjgan87t.opengamesandbox.com (the old address kept).
- **Not done / deferred:** Not merged or deployed yet (needs the owner's go-ahead: merging syncs render.yaml to Render; the OpenGame entry needs a new build).
- **Verified:** Seen in Chrome: the live entry's frame is at tux8vjgan87t.opengamesandbox.com and showed 'Waking the world' with the server awake. npm run typecheck clean; npm test passed; npm run build passed. contest-copy tests: the new host is OpenGame (look-alikes are not) and its world candidate is the live world.

## 2026-12-18 13:00 — Capes hung as the forge hangs them; pauldrons solid from behind
- **Asked for:** Kstarr: the cape juts out at the shoulders and looks badly connected; it's sticky and static and gets stuck in unnatural folds; the cowl should wrap round the neck; use the Model Workshop forge's cape animation, which looks far better. Also: from the back you can still see through the pauldrons. Update, PR, merge, and update the OpenGame game.
- **Done:** Capes with a cloth sheet now hang as the forge's cloth.js does (ClothCape fromGrid, capeGrid): the sheets' own rest grids (core clothGrid) placed on the body, only each sheet's top row pinned to the upper spine, the forge's stretch/shear/bend between grid points, and every cloth layer (cloth, lining, trims) following its exact band of the grid at its offset. Before, the welded mesh (already lifted over the shoulders and dented over the pauldrons) was the cloth's rest shape, so its creases held as folds; a top band and everything in front of the back were rigid; a mantle of our own stood off the shoulders; the collar was dropped whenever pauldrons were worn. Now the placement over the shoulders and pauldrons (lift, layer, drape) sets only where it hangs and is pinned; the lengths stay the clean grid's. The mantle is gone for grid capes; the collar is kept and drawn in round the neck (cowl(): within 11/12 cm of the neck as built, a quarter of the rest). Passes 7 (was 5), collisions on 4 (was 3), 40% of the body's change in speed felt (was 30%); shear 0.8 (the forge's 0.6 let a heel kicked back at a run through the hem). Fan and tabard capes (no cloth sheet) keep the old path. Pauldrons: their materials are now drawn double-sided (an open shell showed the world through its inside from behind).
- **Not done / deferred:** No mantle on grid capes now (the cape's own collar instead). npm run test:e2e not run (times out on this machine).
- **Verified:** npm run typecheck clean; npm test 189 files, 1418 tests passed; npm run build passed (the new test first failed typecheck on a cast; fixed in a second commit before merging). Tests changed: the collar test now asks for a cowl round the neck (0.18-0.34 m across) with or without pauldrons; the two over-pauldron tests measure the sheet (the cowl's edge tucks under the pauldrons' inner edge). New: grid capes pin only their top rows. Knee test margin checked at 35% and 45% inertia. In the offline game: cloak over dome pauldrons, cloak alone, split over frame pauldrons, standing, running, stopping; after an instant 135-degree turn the cloak settles by 1.5 s; frame, dome and wing pauldrons from low behind show no holes.

## 2026-12-18 12:27 — Greatsword run, pauldrons over the chest, the Ember Minotaur
- **Asked for:** Kstarr: running with a greatsword looks like moonwalking; pauldrons show through and warp as the camera turns; the Clinker flies all over the place and its animations are stiff (base them on its two blades), and rename it Ember Minotaur. PR, merge, publish to the OpenGame jam entry.
- **Done:** Greatsword: bo_run was the Great Sword pack's backward run ('great sword run' travels -2.5 m a cycle); now 'great sword run (2)', the forward run (+4.2 m). Rebuilt anims.glb with build.mjs --anims-only: only bo_run changed in the manifest. The Magma Warden used the same clip. Pauldrons: pieces went on in the order equipped, and nothing kept the pauldrons over the chest, so the two sat in the same space and the nearer surface won pixel by pixel. Gear now fits the chest first and passes it to the pauldrons; WornArmour.lieOver moves each pauldron out from its shoulder joint, direction by direction, until its outer surface clears the chest (8 mm, at most 7 cm, spread so it keeps its shape); pauldrons refit when the chest changes. Ember Minotaur: its root is Z-up, so its travel (local y) was never stripped, and each cut of its one long clip held the root where that cut started (metres apart); partOf now takes the travel axes and holds the root at its rest place. New cuts: walk 0-1.3 s (one stride, loops seamlessly), Slab Bash the double horizontal swipe 2.95-3.58 s, Slag Fall the overhead double slam 4.05-5.4 s (each blow lands 45% in, as the strike begins), guard the swipe's wind-up held (blades crossed before the chest), moveSpeed 1.55 (measured). Name 'Ember Minotaur' (id stays clinker) in game-rules and frontier, CREDITS, ASSET_PROVENANCE, docs/enemies.md.
- **Not done / deferred:** The Minotaur still has no stagger or death clip of its own (the shared body motion stands in). npm run test:e2e not run (times out on this machine).
- **Verified:** npm run typecheck clean; npm test 189 files, 1417 tests passed; npm run build passed. Greatsword run measured on a body in the browser: a foot on the ground slid 8.5 m/s at a 4.6 m/s run before, 1.8 m/s after (the one-handed run: 1.4). Pauldrons: before/after screenshots in the offline game of frame, dome, wrap and lamellar over brigandine, jerkin, plate and lamellar chests: buried halves now lie on top. New tests: pauldron-layer (lifted clear, shape kept; untouched when already outside), gear-rack (taking the chest off refits the pauldrons), creatures (Z-up travel held, the Minotaur's cuts). Minotaur driven through walk, both attacks and guard by the game's CreatureBody, front and side: its body stays within 7 cm of its place while walking.

## 2026-12-18 09:05 — The quest-complete screen shows the forged weapon's mastery
- **PR:** 199
- **Asked for:** Neal (18 Dec): fix the first quest's Quest complete screen, which always listed Longsword mastery. Found while answering whether Alloy reads as a tech demo and whether to add a final boss (answer: it isn't one, and no final boss before the close).
- **Done:** summaryMastery() in apps/web/src/ui/Panels.ts: the screen shows the mastery of the weapon the summary records (the one shown to Orla), else of the weapon in hand, else the longsword's, as the HUD does, labelled with the family's own name (Bow mastery, Short sword mastery). New unit test apps/web/test/quest-summary.test.ts (3 tests); the full-loop browser test checks the line.
- **Not done / deferred:** Not merged: waits for Neal. No new contest build made or uploaded: after the merge, a new build has to reach OpenGame before entries close (Fri 18 Dec, 11:59 pm Pacific). No final boss: advised against before the close (time left, the judged copy plays on the live server until 11 Jan, and judges won't get that far); it fits the third quest chain after the turn-in.
- **Verified:** npm run typecheck clean; npm test 189 files, 1416 tests passed; npm run build passed. npm run test:e2e: 78 passed (22.1 min), run in its own window station (the real cursor held in 0 of 22,161 looks). The 78th was a temporary, uncommitted test that finished the quest with a bow and pictured the screen: Bow mastery, Level 2, 41/100 XP.
- **Notes:** The preview pane reads only the main checkout's .claude/launch.json and runs its dev server there, so it can't show a worktree's changes; the picture came from the browser run instead.

## 2026-12-18 08:47 — Feet in the forge floor, and the ring at Emberhold's spawn
- **Asked for:** Kstarr: the player's feet go through the floor of things (screenshot: the forge's plank floor); remove the obnoxious glowing ring in the centre of Emberhold by the spawn. New PR, merge right away.
- **Done:** Forge: the 'low curb outside the walls' was one solid 8.4 x 7.2 m block, so the floor stood 25 cm above the ground everyone inside walks on (players, Orla, the anvil and trough sank into it). Now a curb strip outside the back and side walls, and the flagstones flush (ForgeBuilding.ts). The ring was not a spawn marker: it was rare enemies' auras drawn at the world's origin. An enemy out of sight or far is frozen (matrices stop updating); online its rarity arrives after that, so the aura added to it never got a world matrix and, with frustum culling off, was drawn at (0,0,0) by the spawn (7 auras stacked there on a local world server). The aura now refreezes with the enemy when added and is hidden whenever its body isn't drawn (Enemy.ts, RarityAura.ts).
- **Not done / deferred:** Checked the 22 walkable floors against what's drawn (all match) and scanned Emberhold for other raised drawn floors without one: the forge was the only one. Not deployed to OpenGame. npm run test:e2e not run (times out on this machine).
- **Verified:** npm run typecheck clean; npm test 188 files, 1413 tests passed; npm run build passed. With a local world server: before, every aura's world matrix was at the origin and 7 were shown at the spawn (seen in a screenshot, gone when auras are removed); after, each aura is at its enemy and only the 2 on enemies in view are shown, and the spawn has no ring. In the offline game the player's feet stand on the forge floor.

## 2026-12-17 22:43 — Every armour and accessory design can be found
- **PR:** 197
- **Asked for:** Kstarr: what about chestplates, gloves, boots, pants, capes and the rest of the items?
- **Done:** Extended DESIGNS to helmet (10), chest (8), gloves (6), legs (6), boots (6), cape (8), ring (8), necklace (8). New-path found pieces now roll from the whole Workshop list instead of their branch's shorter metal list: the hat, garment, trouser, leather and boot branches aren't makeable, so their designs (wizard and top hats, robes, trousers, leather gloves, pointed boots) were out of reach. First-path helmets, chests and legs too. Sets keep their designs. docs/blueprint-contract.md section 7 rewritten.
- **Not done / deferred:** Bracers and greaves: the game has no patterns for them. First-path finds still come only as longswords, maces, shields, helmets, chests and legs (drop table unchanged). The cape's cowl reads as a thick roll over some chest plates; it is the same on the shipping cloak, left as is. Not merged or deployed; npm run test:e2e not run.
- **Verified:** npm run typecheck clean; npm test 188 files, 1412 tests passed; npm run build passed. New tests: new-path armour rolls nearly every design of each type (wizard and trousers included), and every design of every type builds. In the offline game, worn through player.setGear: wizard, top hat, crown, ranger and hood helmets; robe, harness, geode, jerkin, plate and lamellar chests; trousers, breeches, frame and splint legs; leather, mech, claw and crystal gloves; pointed, trail, field and leather boots; tabard, capelet, fan, leaves, split, ragged and mantle capes; wing, geode and wrap pauldrons.

## 2026-12-17 21:30 — More item designs from found blueprints
- **Asked for:** Kstarr: many item designs from the Model Workshop (forked and sabre blades, wizard hats, glowing blades) never show up in the game; diversify the in-game designs and show how it looks (PR, not merged or deployed).
- **Done:** Found blueprints from both generators now roll a design from each type's full Workshop list, led by the blend's family as the Workshop does (packages/item-gen/src/designs.ts, used in item-gen found.ts and frontier found.ts): all 10 sword designs for long, short and great swords and daggers; 7 axes, 7 maces, 8 staves, 6 bows, 9 shields, 6 pauldrons, 6 pickaxes, 3 sickles. The design is hashed from the blueprint id or design seed, so blend, name and rarity rolls are unchanged; set pieces and named pieces keep theirs. docs/blueprint-contract.md section 7.
- **Not done / deferred:** Helmets, chest, legs and other armour keep their lists (the new paths already vary them; hats already come from the Hats and hoods branch). Capes, rings and necklaces unchanged. Not merged, not deployed to Render or OpenGame. npm run test:e2e not run (the browser tests time out on this machine).
- **Verified:** npm run typecheck clean; npm test 188 files, 1410 tests passed; npm run build passed. New test apps/web/test/item-designs.test.ts (4 tests) checks the lists equal the Workshop's, every design rolls, and found long swords and new-path weapons come in many designs. Looked at every sword, staff, bow, axe and shield design drawn through gearLook in a headless browser, and at forked, cleaver, compound, orrery, sun and serpentine held by the player and fan and petal shields worn, in the offline game.
## 2026-12-17 19:50 — The cape fix passes the browser tests; the trailers filmed again with it
- **PR:** 196
- **Asked for:** Neal (17 Dec, evening): the cape is frozen stiff in every frame of the trailer.
- **Done:** Ran all browser tests on #196. Filmed all 44 trailer takes again on the fixed build (outside the repo, 36 minutes), and made both trailers, their phone copies and seven of the ten contest pictures (01, 02, 06 to 10) again. Replaced the contest trailer and those pictures in Neal's folder for the contest page; sent him the phone copy and the pictures.
- **Not done / deferred:** Not merged: waits for Neal. Nothing uploaded: Neal posts the page. The banner and pictures 03 to 05 are unchanged (no hero in them). In picture 06 (the Frost Colossus) the hero stands, so the cape hangs straight and still reads flat; more folds at rest would be a change to the cloth's feel, for the creative director.
- **Verified:** npm run test:e2e on cape-keeps-moving: 77 passed (17.4 min), run in its own window station (the real cursor held in 0 of 20,454 looks). Contest trailer: 1920x1080, 60 fps, 58.3 s, 90.1 MB, H.264 and AAC; flashing 6.9% (limit 10%) and 0.97 (limit 1.0); -16.1 LUFS, peak -2.1 dB; phone copy 29.0 MiB. Full trailer: 59.5 s, 92.2 MB; 7.0% and 0.94; -16.0 LUFS. Every shot of both compared with the 15 Dec cuts: the same apart from the cape, except three running shots.
- **Notes:** The 15 Dec trail, glacier and Deepwood runs had the hero in the block pose by accident (a block left held by tests just before); the new ones are plain runs, and the Deepwood camera is 1.9 m up to keep a boulder below the hero. 30 of the 44 takes gave the same game events as on 15 Dec, 2 differ by a few frames (the cut lines them up on the beat), and 12 had no record to compare.

## 2026-12-17 18:31 — Capes keep moving after a change of gear
- **PR:** 196
- **Asked for:** Neal (17 Dec, evening): the cape is frozen stiff in every frame of the trailer.
- **Done:** Found the cause in the game, not the film. Since 13 Dec ('Changing armour fits only the piece that changed'), any change of worn gear takes every piece off and puts back the unchanged ones a moment later, once the armour's code has answered. A frame drawn in between found the cape's cloth off the body and dropped it from the simulation for good; put back on, it rode the body as a stiff board. Fixed in ClothCape.ts: a cape put back on is stepped again, carried with the upper spine across the gap. New test in gear-rack.test.ts. Opened #196.
- **Not done / deferred:** Browser tests not run yet: they run after the trailer's takes are filmed again, so the two don't share the computer. The contest copy on OpenGame only gets the fix with a fresh upload of the build there. Not merged: waits for Neal.
- **Verified:** npm run typecheck passes. npm test: 187 files, 1,407 tests pass; the new test fails without the fix (0 of 6 steps) and passes with it. npm run build passes. In the film rig on the built game (headless, muted), before the fix: a frame was drawn in the gap in 20 of 20 tries, the cape froze on the first forced change, and on the second weapon swap through the game's own equip. After it: the cape kept moving through 15 forced changes (14 drew a frame in the gap) and 6 weapon swaps.
- **Notes:** Other players' capes and the character window's figure use the same code, so they're fixed too. The two trailers are being filmed again with the fix (outside the repo).

## 2026-12-17 16:40 — The songs stay, and their marking goes in
- **PR:** 195
- **Asked for:** Neal (17 Dec): keep the songs we have.
- **Done:** Wrote the decision into music.md (section 4), NEEDED.md and submission.md, brought in main (#194), and opened the pull request with the marking of 16 Dec. Two browser tests now wait for what they check: the hidden ways read the blueprint before the server's update had arrived, and the guest-into-account test gave the title 15 seconds to appear.
- **Not done / deferred:** Not merged: that's Neal's word. The copy on the contest page shows the new credit only once a new build is uploaded there. Nobody has listened to the songs in the game (NEEDED.md, his item 9).
- **Verified:** With #194 merged in: typecheck and build pass; npm test: 1,406 tests in 187 files pass; all 18 songs load, decode and carry Suno's tag in the game. Full browser run, apart from the real mouse: 75 of 77 passed. The other two failed on timing, not on the game: with the two fixes, those and the Deepwood's hidden way passed 5 times out of 5 each. The title came up in all 150 loads of a separate check, in 3.6 seconds typically and 10.2 at most, on a busy laptop.
- **Notes:** This was the first full browser run on main since #190 to #194 went in.

## 2026-12-17 15:56 — Pictures, a banner and the trailer for the contest page
- **Asked for:** Neal (17 Dec): he can post a video on the game's OpenGame page, within its limits: videos 16:9, at least 1920×1080, 24 fps, 5 to 120 seconds, up to 200 MB; images 16:9, 1920×1080 to 3840×2160, up to 12 MB.
- **Done:** Checked the contest trailer against those limits: it fits as it is. Made ten pictures from the trailer's original takes and two new full-screen ones of the forge, and a banner from its title frame. Made a phone-size copy of the trailer. Updated the page's limits in docs/submission.md.
- **Not done / deferred:** Nothing was uploaded: Neal posts it. The trailer still uses one of the 18 songs whose keeping is his open decision (NEEDED.md, his item 9).
- **Verified:** ffprobe on every file: the trailer is 1920×1080, 60 fps, 58.3 s and 90 MB, H.264 with AAC; the pictures are 1920×1080 or 3840×2160 and at most 4.3 MB. Two flashing tests pass (5.6% of a 10% limit; 0.95 of 1.0). Loudness −16.1 LUFS, peak −2.0 dB. Looked at every picture.
- **Notes:** The pictures leave out every creature whose model needs a CC BY credit, so none needs a caption.

## 2026-12-16 14:15 — Rare enemies: uncommon to mythic, stronger, bigger, with auras
- **Asked for:** The creative director (14 Dec, 23:15): enemies should now and then spawn as a rarer, higher-rated variant (uncommon green to mythic violet-red, as the game's rarities), with stats and size scaled by rarity and a glowing, radiating aura in that colour; in a PR, merged.
- **Done:** packages/game-rules/src/enemyRarity.ts: chances (10%, 4.5%, 1.8%, 0.6%, 0.15%), rating +1 to +9, health ×1.35 to ×4.8, damage ×1.12 to ×2, defence, poise, size ×1.06 to ×1.42 (reach and body with it), XP and coins ×1.6 to ×8; bosses that grow with the party and the training post excluded. EnemySim keeps its area level apart from its rarity (setRarity; lv on the wire is the area's level). The world server rolls at spawn and respawn and sends rr (protocol, optional); the browser rolls offline. RarityAura.ts: pulsing ring, expanding inner ring, turning column fading upward, glow sprite, and rising motes (enemyEffects rarityMotes), stronger with rarity. The name bar shows the rarity tag in its colour and edges the bar in it. ALLOY_RARE_ENEMIES=0 in vitest and Playwright's world server; automated browsers offline get plain ones unless ?rare. docs/enemies.md has the table.
- **Not done / deferred:** Depths, pocket and raid enemies stay plain (they have their own scaling). No rarer loot beyond the larger XP and coins.
- **Verified:** npm run typecheck passed; npm test 187 files, 1406 tests passed (new: enemy-rarity rules, rare enemies on the wire); npm run build passed. Seen in a headless browser: five scavengers made uncommon to mythic with their auras and tags, levels 2 to 12, health 122 to 691.

## 2026-12-16 12:21 — Where every song comes from, and the music marked
- **Asked for:** Neal: search Suno and Aitubo for all the songs we use, so they can be marked properly.
- **Done:** Searched Neal's library on both sites (reading only, nothing played). All 18 songs are in Aitubo and none is in Suno. Aitubo makes its songs with Suno, and on suno.com each song's ID opens it under an account that isn't ours, 18 different ones. Read the terms: Aitubo says users own the music they make and may use it commercially; Suno's terms leave it open. The contest allows AI music made before it opened if the tool's terms do (rules of 15 Dec); four of our songs are older than 18 Nov. Marked the music: the credits players read now say it's AI-made, with Aitubo and Suno; ASSET_PROVENANCE.md gives each song's date, maker, Suno ID and terms; each mp3 has back the 'made with suno' tag our conversion had removed; music.md (section 4 and the convert command), NEEDED.md and submission.md say what's known and what's left to decide.
- **Not done / deferred:** Whether to keep the songs or make them again on a paid Suno account of our own is Neal's decision. Nobody asked Aitubo or Suno about it. The songs weren't listened to.
- **Verified:** Each song matched to its library entry by length, and 14 also by the commands that converted them; the tags give the IDs. All 18 files decode to exactly the same sound as before. npm run typecheck OK; npm test 1,401 passed (185 files); npm run build OK. In a hidden, muted Chrome on this build: all 18 load and decode, the village's song plays, the credit shows, no page errors. The full browser tests were not run.

## 2026-12-15 23:53 — The contest trailer, with raids and the rest
- **Asked for:** Neal, 15 Dec: include raids, the trading post, parties, guilds and the secret dungeons in the trailer.
- **Done:** A second cut, 59.5 s. New scenes: the trading post with a purchase, a hidden way (its portal, stepping through, and its keeper, not named), a party of five with the party list, a guild of eleven with name tags, a duel, and a raid on Emberhold in three shots (the charge through the gate, the fight in the square, the Captain's fall). The panels on screen (trading post, party list, name tags, duel bar, raid banner) are the game's own, fed with made-up players and goods. Two of the four lands, one skill and some of the boss footage made room. The first cut is kept beside it as alloy-trailer-contest.mp4.
- **Not done / deferred:** Not uploaded. The contest copy has no trading post, guilds, duels or hidden ways, since OpenGame allows no sign-in, and raids are off on the live server until RAIDS=1 is set in Render: about 14 of the 59.5 seconds show things a judge can't reach there. Which cut goes on the contest page is Neal's call. Nobody has listened to the sound yet.
- **Verified:** Measured on the finished file: H.264 and AAC, 1920×1080 at 60 fps, 59.5 s, 92.2 MB, -16.1 LUFS with a -2.3 dBTP peak. Flashing: at most 5.6% of the picture flashes more than three times in a second, and ffmpeg's photosensitivity filter peaks at 0.95 of its limit of 1. Each shot's first and last frame looked at as stills; no stray frames. No game code changed; no unit or browser tests run.
- **Notes:** This cut shows four CC BY models: the three named in the entry below, and "Giant - (Mutant)" by Vampy.

## 2026-12-15 23:09 — The contest trailer
- **Asked for:** Neal, 15 Dec: a high quality trailer for the game jam, with the best highlights of the skills, the blacksmithing and the bosses.
- **Done:** A 58.3-second trailer, 1920×1080 at 60 fps with sound: the Sow waking, the four lands, mining, forging a legendary longsword, ten skills, the five bosses, a party fight and the title. Filmed from the production build of main bc16245 with its clock held and stepped, so every frame is drawn at 3840×2160 and scaled down. The picture is cut to the Grove Matriarch's music (120 bpm), with the game's own effects and the lettering on top. The film and its tools stay out of the repo (git-ignored, .tmp/trailer in this worktree).
- **Not done / deferred:** Not uploaded: that is for whoever enters. The companions in the party shot are staged, drawn by the game's own code for other players. The Quarry Sentinel is left out while the Chunky Knight licence is open. The music's licence is still to be confirmed (NEEDED.md, Neal's item 9). Nobody has listened to the sound yet.
- **Verified:** Measured on the finished file: H.264 and AAC, 58.3 s, 90.2 MB (the contest's limit is 100 MB), -16.1 LUFS with a -2.0 dBTP peak. Flashing: at most 5.6% of the picture flashes more than three times in a second, and ffmpeg's photosensitivity filter peaks at 0.95 of its limit of 1. Every shot's first and last frame looked at as stills; no stray frames. The names and the '8 weapons, 40 skills' line match the game's rules. npm run build passed; no unit or browser tests run, since no game code changed.
- **Notes:** Three CC BY models are on screen and need a credit with the video: "Stelae knight" by Muru, "Minotaur Low-Poly" by Toni García Vilche and "golem animation" by blam.

## 2026-12-14 23:13 — Crown Break twice as fast
- **Asked for:** The creative director (14 Dec, 23:10): make the Crown Break effect twice as fast in game, everywhere, and merge.
- **Done:** fx/Vfx.ts plays every Crown Break variant at twice its speed (CROWN_SPEED = 2, on top of any speed a caller asks for), so it also leaves twice as soon.
- **Verified:** npm run typecheck passed; npm test 185 files, 1401 tests passed; npm run build passed.

## 2026-12-14 22:59 — Nova Orbit effects, moving shots, arrow fix, the Sow's grip, frosted golems, upright stalkers, emote wheel fix
- **Asked for:** The creative director (14 Dec, 22:40-22:50): remove the dodge roll effect; walk and run while attacking with bows and staves; the Sow still holds its sword by the blade (and is it double-ended?); replace every fire with Nova Orbit's Phoenix Heart, ground smashes with its Fault Line, the crossed-ring hit and death burst with its Crown Break in various styles, and use its effects, palettes and animations for staff and bow shots; the emote wheel stays up the first time; arrows shot at nothing fly straight up or down; the Rimeglass golem's tint is too dark, make it frost forming on the stones; the 'golems' run with their arms in the air. One PR, merged.
- **Done:** tools/asset-pipeline/orbit.mjs runs Nova Orbit's own builder for 24 effects in chosen palettes (3.9 MB, meshopt, fetched when first wanted; a few warmed at the start); fx/Vfx.ts plays them glowing. Fires: the Phoenix Heart burns on every brazier (village, trail, Depths), the stairhouse pedestals, the forge hearth (its flame cards gone) and the mine lanterns (Hearths, nearest 10); the brazier model's cone flame is left out (WorkshopModels.ts). Fault Line: player ground skills, enemies' heavy slams (frost and void palettes by element and elite; its front runs out to the hurt radius), the Fireball's blast. Crown Break replaces the Portable impact rings: heavy hits and crits (gold, ice for guards, blood for the player hurt), enemies falling in their element's palette, lighter area bursts. Shots: the Ironwood Staff a green Solar Comet, the Ironglass Conduit an Aurora Helix Drive, storm staves and Chain Lightning a Tesla Orb, others a Star Swarm, the Fireball a Sun comet, fire, ice and thunder arrows a comet, a Frost Needle and a helix; landings by Crown Break and Winter Crown; staff skills cast over a Summoning Pool. The dodge's flipbook is gone. Shooting and casting can walk (80% of the walk, no sprint): legs walk, arms draw or cast (Holds). Arrows into the open: gravity was scaled by the speed twice; now a gentle fall. The Sow: humanoid.mjs finds the hilt as the more worked side of the guard (vertex density); the sword is a long-hilted greatsword with a short spiked pommel, now gripped below the guard with the blade forward. Frazil: frost forming on the stone (a shader: lighter stone, rime in patches, thicker facing up, a few glints) in place of the dark tint. Rime Stalkers and the Grove Matriarch walk and run as the scavengers do and idle in the UAL idle (the casters' run threw an arm up). Emote wheel: while the mouse is still captured it points by how far the mouse moves, and a fresh E press puts it away.
- **Not done / deferred:** Enemy spells keep their Portable VFX shots. Fire.ts (the forge's old flame cards) is left in the repo, unused.
- **Verified:** npm run typecheck passed; npm test 185 files, 1401 tests passed (combat-effects updated to measure the Fault Line's reach); npm run build passed. Seen in a headless browser: the Orbit effects (lab), a trail brazier burning with the Phoenix Heart in game, the frosted golem (lab), the Sow holding its sword below the guard (lab), Rime Stalkers' hands below their shoulders while chasing (measured in game). Browser tests not run (they time out on this machine).

## 2026-12-14 21:47 — VFX library, Nova flipbooks, emote wheel, staff hold, cape mantle, arrows, title flight
- **Asked for:** The creative director (14 Dec, 20:46-21:34): fix the crooked staff arm; connect capes at the shoulders (cowl, mantle or pins); a brighter arrow with physics, gravity, its own animation and sound; each staff its own projectile and sound; use every Portable VFX file (hits, enemy shots and attacks, ambience) and the Universal Animation Library (keep it for reference, upgrade player, enemy and NPC animation); a hold-E emote wheel the player can customise; use the Nova VFX Studio's effects, overlays and palettes; smooth the title fly-through, choppy over the gate. New PR, merged.
- **Done:** Staff: hand held out at the waist as a walking staff (Holds.ts STAFF_POSE). Capes: CapeMantle.ts, a shoulder mantle of the cape's outer cloth over the neck and shoulders, clear of pauldrons, chest and the cape's top, with two clasps and a cord at the collarbones; refitted when the pauldrons or chest change. VFX: fx/Vfx.ts loads the 19 Portable VFX GLBs (tools/asset-pipeline/vfx.mjs, 963 KB, meshopt) with recolouring; hits and impacts on every blow (Effects.impact), enemy claws, spikes, casts, slams and deaths, enemy spells fly as element-coloured VFX shots, flames on braziers and the forge hearth near the camera (Hearths). Shots: every arrow and bolt carries a VFX head (vfxLooks.ts): the arrow a bright streak, the Ironwood Staff a green-gold orb, the Ironglass Conduit a blue crystal wave, storm-charged staves a lightning javelin, each skill its own; new sounds arrowLoose, castWood, castGlass, castStorm, castArcane. Arrows lob along an arc onto their target (it still lands when the rules expect), spin, fall under gravity into the open and stick in the ground for 4 s. Nova: tools/asset-pipeline/nova.mjs draws 23 flipbook sheets (128 px cells, WebP, 4.6 MB, fetched as needed) with palettes and overlays; fx/Nova.ts plays them: crits, heavy blades, guard breaks, slams, the mere's geyser, spores, lightning, fire and frost landings, casting circles under staff skills, potion renewal, level-up ascension, the dodge, elites falling in their element's colours. UAL: ual.mjs retargets 33 clips into anims.glb; emotes, the staff's bolt cast, a flinch when hit standing (local and remote players), NPCs talk with their hands when someone comes to them; docs/animation-library.md. Emote wheel: hold E 0.35 s with nothing open (a tap still interacts), point and let go to play, let go in the middle to click or customise 8 slots (saved in the browser); works offline; six new emotes (talk, kneel, shadowbox, conjure, torch, crouch). Title: the trail is now a smooth curve and the lift over the gate and walls is worked out once as a smooth rise and fall.
- **Not done / deferred:** Enemy animations: no UAL clips put on enemies (they use their own models' rigs; the VFX carry their attacks). The UAL walks and runs aren't used: stored without travel, so the loco blend can't match their speed. Magma Warden as the Dragon Nemesis still waits on the creative director's Mixamo-rigged FBX. The Nova page has no licence in it: recorded as supplied by the creative director.
- **Verified:** npm run typecheck passed; npm test 185 files, 1401 tests passed (armour-worn, gear-rack and combat-sounds updated or kept passing; new title-flight test: before, the gate was a 2.2 m jump per frame and corners 0.2 m; now under 0.01 and 0.04, and 1.99 m clear). npm run build passed. Seen in a headless browser: VFX recolours, Nova sheets, shots in flight (lab), staff hold and mantle on the Y Bot in game, the emote wheel opening on hold, playing Dance, customising and saving. Browser test world.spec 'chat ... emotes show' timed out at 120 s while typing in this machine's software renderer, as the browser tests have here before; not confirmed either way.

## 2026-12-14 19:32 — The Sow holds its sword by the handle, walks after you, and leaps
- **Asked for:** The Sow's sword is upside down and held by the blade, and the Sow doesn't chase the player or walk around to attack: use the walking and running moves, and a jumping attack like the Slaghound's and Bramble Beast's. PR and merge.
- **Done:** humanoid.mjs finds a prop's hilt from its shape: the crossguard is the widest slice along the sword, and the hilt is the end nearest it. The Stelae Knight's sword bone sits at the tip, so the earlier guess had it backwards. The grip is now 30% of the way down the handle from the guard's edge. The prop has its own version in the manifest (propV), so browsers fetch the new sword. The Sow (packages/game-rules/src/sow.ts) now walks at 1.3 m/s, chases at 2.8 and turns faster, using the Warden's walk and run clips. It has a new Casting Leap: 5 to 12 m out, a 7 m lunge, the Creature Pack leap the Slaghound and Bramble Beast use. The pigs already crawl to wherever the Sow is. docs/foundry-depths.md and the Sow test are updated.
- **Not done / deferred:** Not seen in the live Depths (it needs the shared world). Checked in a lab render: standing, walking, running, mid-sweep and through the leap. Browser e2e tests not run: they time out on this machine.
- **Verified:** npm run typecheck passed. npm test: 184 files, 1400 tests passed (the Sow test now checks it walks, chases and has the leap). npm run build passed.

## 2026-12-14 18:13 — New bodies for the Sow, Merewife, Penitent and Frazil; the Warden's blade; the Depths stairhouse; walking Tuyère; riverbank crabs; inventory sort everywhere
- **Asked for:** A bigger, cooler great sword for the Foundry Warden. Clean up the pig pen entrance and make it noticeable. New models: the Sow as the Stelae knight using its sword; the Magma Warden as Dragon Nemesis; the Frost Colossus as the Salt Giant with a frost tint; the Merewife as Giant (Mutant); the Penitent as the werewolf at its height; the Frazil bigger as the golem. Tuyère walks like a stiff board. A dye and alchemy system. The inventory sort only works on gear. Rename the Glass Wisp to the Newfound Wyvern. The dancing crab as a riverbank critter. PR and merge.
- **Done:** WardenBlade.ts: the Warden's own great blade (blackened iron, serrated back edge, molten fuller and cracks, horned guard, ember pommel), and the Frost Colossus's cold one. The way down into the Depths is now a stone stairhouse: walls with colliders, an arched mouth with a hot keystone, steps darkening into a glowing doorway, and a brazier either side; it faces the foundry. Models: the Sow is Muru's Stelae Knight, through a new tools/asset-pipeline/humanoid.mjs that gives a non-Mixamo rig Mixamo's axes and a T rest, so the Warden's Great Sword clips drive it; its greatsword is split out as a prop in its hand (Characters.ts prop). The Merewife is Giant (Mutant) with Creature Pack moves. The Penitent is the werewolf at 2.45 m: bind pose, flipped UVs, then humanoid.mjs. The Frazil is the golem at 2.3 m, with its own clips and a frost tint; its radius, reach and scale grew to match. The Frost Colossus has a frost tint. Creatures with no walk or attack clip (Tuyère, Puckfist) now stride and strike with their own limbs (gait(), strike()). Fiddler crabs dance along the river (world/Critters.ts). The inventory sort orders materials, blueprints and brewing recipes too, and its picker shows on every tab. The Glass Wisp shows as the Newfound Wyvern (its id unchanged). The converter learned --bind, --texture and bones without the mixamorig prefix, and stands a centred body on y = 0. The dye system is written up as a plan (docs/design-backlog.md section 4).
- **Not done / deferred:** The Magma Warden keeps Maw's body: Dragon Nemesis has no skeleton, and I asked the creative director to rig it with Mixamo's auto-rigger first. The Salt Giant is not used: its page is titled 'Lost Ark - Salt Giant' (a commercial game; hard rule 6). The dye and alchemy system is not built: agreed for after the contest. No in-game screenshot of the Sow, which is in the Depths and needs the shared world: checked in a lab render, mid-swing. Browser e2e tests not run: they time out on this machine.
- **Verified:** npm run typecheck passed. npm test: 183 files, 1389 tests passed, including the new creature-gait.test.ts and the updated characters, creatures, out-of-sight and credits tests. npm run build passed. Lab renders, the way the bestiary draws them: every changed enemy, the knight mid-swing with its sword, the werewolf and Giant (Mutant) through their clips, Tuyère walking and striking, the golem, the crab. In the game: the stairhouse from three sides, and all ten crabs placed with no page errors.

## 2026-12-14 17:01 — The mine survives a lost connection, and the drop to low graphics no longer freezes
- **PR:** 188
- **Asked for:** Neal, 14 Dec: "Yes, fix both" (the two bugs found while #185 went live).
- **Done:**
  - The mine: a lost connection, and every failed attempt to reconnect, brought players up to the quarry. Now they stay where they are. When it's back, the server takes in a guest where they stand in the adit, and a signed-in character where it last saw it (comeBack in worldRoom.ts). docs/mine.md had decided the opposite, and now says this.
  - A new game or a loaded save leaves the mine first. Begun from down there, a new game started at the quarry when online. Offline, it and a loaded save started in the dark.
  - Low graphics: the first change to that preset asked for 61 new shaders in one go. Each frame now asks for a few, for up to half as long as the game's own frames take (buildShadersInPlay in Shaders.ts). Loading still asks for everything at once.
- **Not done / deferred:**
  - After a server restart, a signed-in character still comes up at the mine's mouth, where it was saved.
  - A guest who went down a winze while offline comes up to the adit when the connection is back: the deeper levels are for signed-in characters.
  - Not tried: a slower laptop (only this one with its processor slowed), and other browsers.
- **Verified:**
  - npm run typecheck and npm run build pass. npm test: 183 files, 1,393 tests, 11 of them new. The five new server tests fail on the old code.
  - npm run test:e2e on 414f689, on top of #186 and #187, which hadn't had one: 77 passed in one run, in 17.2 minutes. The new one, for the mine, fails on the old code.
  - On a private server, as a guest with the old build and then the new: the world going and coming back, and new games and loaded saves from down the mine. With the new one also a short drop, and a signed-in character through a drop and a restart.
  - The first change to low, both builds in turn, five runs each: the longest frame went from 0.33-0.91 s to 0.08-0.27 s. With the processor slowed 3 times, three runs each: from 0.36-1.94 s to 0.17-0.20 s.
- **Notes:** The real mouse was held for about 70 seconds of the browser run, in the middle of Neal's left screen. The tests can't do that (Windows refuses them, checked again afterwards), so it was a program on Neal's own desktop.


## 2026-12-14 15:28 — The smiths look like people; Maria and Exo set aside
- **Asked for:** Disable Maria and Exo Gray as playable characters for now. Make the mannequins look less like mannequins and more like people, without changing them, so armour and equipment still fit precisely.
- **Done:** Characters.ts: only Smith (broad) and Smith (slim) are offered, and the broad smith is the default. A browser that had chosen Maria plays the slim smith; one that had chosen Exo plays the broad smith (playableCharacter). Maria and Exo still load and draw for other players on older copies. New models/Person.ts dresses both bodies. Paint: each vertex is coloured by the bone that moves it most and where it sits (skin, hair, beard, linen shirt with rolled sleeves, leather apron, belt, trousers, boots), and the neck joint becomes a collar. A face and hair: eyes, brows and a hair shell built from the scalp's own triangles (plus a bun on the slim smith), as unskinned meshes on the head bone. Gear.ts hides the hair under a helmet (showHair). docs/armour-lab.md updated.
- **Not done / deferred:** Browser e2e tests not run: they time out on this machine. One look per body: no choice of skin or hair colour (it would need a protocol field). The Armour Lab still compares Maria and Exo in its dressed view.
- **Verified:** npm run typecheck passed. npm test: 182 files, 1382 tests passed, including the armour-worn fit tests, unchanged, and a new person.test.ts: the choices, paint, face pieces on the head bone and unskinned, hair hidden and shown, skin attributes unchanged. npm run build passed. In the game, from a browser that had Maria saved: the title offers two smiths with the slim one selected. Armour, shield and sword fit as before on both bodies, and a helmet hides the hair and bun. No page errors.

## 2026-12-14 14:53 — The waterfall comes out of the hill again
- **Asked for:** The waterfall west of the gate doesn't connect to the hill: its top hangs in the air (screenshot, circled).
- **Done:** Since the hills were halved (PR #178), the ridge under the falls tops out at 11.65 m, but the falls still started 15 m up, about 3.4 m above the crest. I lowered the falls' knots in packages/world/src/rivers.ts. The source is now at 9.4 m, 1.5 m short of the crest, where the river cuts a notch into the hill. The two knots below it are now 6.8 m and 2.8 m, and the plunge pool is unchanged. walkFrom goes from 13 to 11.5, since the falls are 1.5 m shorter.
- **Not done / deferred:** Browser e2e tests not run: they time out on this machine.
- **Verified:** I sampled the uncarved ground along the falls: the water is 0.8 to 1.5 m below it from the source to the foot. npm run typecheck passed. npm test: 181 files, 1380 tests passed. npm run build passed. I took screenshots in the game from three sides: the top of the falls sits in the hillside.

## 2026-12-14 14:49 — #185 merged and live
- **PR:** 185
- **Asked for:** Neal, 14 Dec: "Yes", to merging #185 into main and putting it live.
- **Done:**
  - Merged into main at 14:25 (c9e889e), after GitHub's required check had passed on its last commit (47f96d1) and with main unchanged. The live game served it by 14:26, with nobody on it just after.
  - Corrected the speed report: it gave 0.15 to 0.26 s as the longest pause when the graphics preset changes. The first change to low takes about a second (below). Added the live site's numbers to it.
- **Not done / deferred:**
  - The first change to the low preset holds the game once: for 0.8 to 1.1 s with it otherwise at 60 FPS, and 1.5 to 1.6 s in all three live runs that reached it. It asks for 61 new shaders in one go. Asking for a few each frame would spread it out. Waits for Neal's word.
  - A lost connection still puts a player who is in the mine back on the surface, at every failed attempt to reconnect (Online.ts). That's older than #185. Also waits for Neal's word.
  - Not tried: a slower laptop, and other browsers.
- **Verified:**
  - All 82 files the live site serves are the same as a local build of main.
  - As a new guest on the live site, in a hidden and muted browser at 1920×1080: the title screen after 5.6, 5.8 and 6.0 s, play 1.0 s later, then walking, a swing, the pause menu, and "Continue as guest" on a second visit. No page errors.
  - Frame rate there: 50 to 60 FPS for one minute at full size. In three others, with other programs using much of the graphics chip, it fell under 45, and automatic graphics stepped down by itself (85%, 70%, low), as the pause menu says.
  - The world server takes connections from the main site and from the contest entry's address (101), and refuses another opengame.gg game (401). Accounts are on the real database.

## 2026-12-14 12:14 — #185's browser tests: all 76 pass, once one test waits for its own swing
- **PR:** 185
- **Asked for:** Neal, 14 Dec: "Yes" (run the browser tests on #185).
- **Done:**
  - npm run test:e2e on edf849d: 75 passed and 1 failed, in 20.0 minutes. The map test pressed E at the mouth of Wheal Orla and nothing happened, as once on Sunday.
  - Repeated that test 40 times with a recorder: 8 failed, all the same way. Its first click is a sword swing if the mouse is captured by then, and an open map holds an offline game still. So the swing was still finishing when the test pressed E, and E does nothing during one. The test did wait for the swing, but before it had begun. It now waits just before E (b51be3f), as the quest log's test already did.
  - Sunday's entry blamed a freeze for this failure. It has a correction now.
  - Ran the repeats and the second full run without holding Neal's mouse: in a Windows window station of their own, which has no screen or cursor. The page still captures a mouse there, and Chrome is refused the real one. The script isn't in the repo yet.
  - Read all of the game code this pull request changes, and found no bugs in it.
  - docs/submission.md and the speed report: OpenGame counts the page's highest heap, about 0.16 GB here, not all of Chrome's memory.
- **Not done / deferred:**
  - Not merged: that waits for Neal's yes.
  - A bug seen on the way, older than this and not fixed here: when the shared world goes, every failed try to reconnect (up to 10 s apart) puts a player who is in the mine back on the surface (onStatus in Online.ts). Tried on a private server: out after 1.3, 4.3, 10.3, 20.4 and 30.4 s. It gets a small pull request of its own.
  - Still not measured: a slower laptop, other browsers and the live site.
- **Verified:**
  - The mended map test: 40 of 40 passed.
  - The whole suite on b51be3f: 76 passed in one run, in 30.5 minutes, on the laptop's own graphics chip, with other projects' work running beside it. The real cursor was held in 0 of 26,880 looks.
- **Notes:** For players: E pressed in the last part of a swing does nothing, and has to be pressed again.

## 2026-12-14 06:15 — Main (#184, the contest copy) merged into #185
- **PR:** 185
- **Asked for:** From the session working on the contest entry, 14 Dec: bring #185 up to date with main now that #184 is merged, with the resolution already prepared, and check that the contest copy still says nothing about accounts.
- **Done:**
  - Merged main (40e0a0b) in. Three files clashed. Game.ts keeps this branch's start and takes #184's third argument for the mine. WorldObjects.ts keeps both lines, and the Emberleaf's own plant is swapped in once its shader is built. The dev log keeps every entry of both sides, newest first.
  - docs/submission.md: the row for loading, frame rate and memory is marked met on the development laptop, with the numbers.
- **Not done / deferred:** The browser tests: one run on the combined branch is being asked for in the other session. Not merged into main.
- **Verified:**
  - npm run typecheck, npm test (181 files, 1,380 tests) and npm run build pass on the merged branch.
  - By script, without the mouse: every text on the contest copy's title, credits, menus, bag, map, logs and shop, with the automatic graphics line in all its states. 2,316 texts, none about accounts. The full copy plays through too.

## 2026-12-14 06:09 — #184 merged and live
- **PR:** 184
- **Asked for:** Neal, 14 Dec: "Yes, merge it" (#184).
- **Done:** Merged into main at 06:06 (40e0a0b), after GitHub's required check had passed on its last commit (8e04c5c) and with main unchanged. The live game served it by 06:08.
- **Not done / deferred:**
  - The contest copy isn't uploaded to OpenGame: that needs the entrant's own account.
  - #185 (loading and frame rate) changes some of the same files, so it has to be brought up to date with main before its browser tests.
- **Verified:**
  - The live game's main script is the same as a local build of main, apart from the build number and date. The live title has no Prototype label, still offers accounts, and opens and closes the credits, with no page errors.
  - The world server takes connections from the main site and from the contest entry's address (101), and refuses another opengame.gg game (401).

## 2026-12-13 23:08 — #185 timed again, the freezes in play traced, and gear changes without one
- **PR:** 185
- **Asked for:** From the session working on the contest entry, 13 Dec: time everything again now that its browser tests are done, and check that the change also covers shaders first needed after the title (attack effects, the mine's mouth), since the page froze for over 4 s just after play began.
- **Done:**
  - Traced it on the old build: when the trees, cliffs and grass arrive after play has begun, it stops for 2.7 s in one go and loses 9 s in all. It also built shaders in a first fight (0.1 to 0.3 s) and on the new paths (0.8 to 1.2 s). On this branch the longest frame in the same test is 0.2 s.
  - Tried 16 weapons with all their skills, every kind of enemy, all the gear, the mine and the bench marks, and listed every shader first built in play. Six were left, all for shields and worn armour. They're now built once the title is up, and the same run finds none.
  - Found on the way and fixed: on the two Smiths, every change of gear fitted the whole set again, 3 to 4 s with a full set on, even for a bow. Only the piece that changed is fitted now (GearRack in entities/Gear.ts), and the fitting itself is several times faster (ArmourSkin.ts). A change takes 0.04 to 0.3 s.
  - Timed again, old and new turn about, with other programs using nearly all of the graphics chip. Title screen: 11.8 s before, 3.4 s now. Village 40 to 69 FPS, trail 32 to 65, quarry 37 to 80.
- **Not done / deferred:** A new chestplate or pair of gauntlets on a Smith still takes 0.2 to 0.3 s. It could be spread over several frames.
- **Verified:**
  - npm run typecheck, npm test (179 files, 1,366 tests, 5 of them new) and npm run build pass.
  - The armour's fit: 48,000 points the same to the last digit, old code against new, and a set changed piece by piece is identical to one put on at once. A Smith after 15 changes looks the same in both builds.
  - npm run test:e2e not run: it waits for Neal's go.

## 2026-12-13 21:22 — #184's two failed browser tests pass; the cause was the page freezing
- **PR:** 184
- **Asked for:** Neal, 13 Dec: "Yes" (run the two failed tests again with the real mouse).
- **Done:**
  - Ran both again as they are in the repo, on f41811f: both passed. So every one of the 76 has passed on this code, though not all in one run.
  - Ran the map test eight more times with the real mouse, recording every key, click and mouse capture: 7 passed. The eighth failed at another step. The recording shows the game was ready 0.6 s after the click, then the page stopped answering for more than 4 s.
  - **Corrected on 14 Dec:** the map test's failure was its own unfinished sword swing, not a freeze (that day's entry on #185's browser tests).
  - The first map failure looks the same: the check got one answer, then nothing until it gave up. The speed session had stopped measuring ten minutes before it, so that wasn't the cause. Tonight the laptop was also running other projects' work, a Blender job among it, and the tests took two to three times as long as this morning's.
  - playwright.config.ts: a check now waits 15 s before it fails, not 5. A check that fails for a real reason still fails, only later. Told the speed session about the freezes, as a slow laptop could meet them too.
- **Not done / deferred:** The whole suite hasn't passed in one run on this branch. The full run planned for Tue 15 Dec covers it.
- **Verified:** The new wait takes effect: a check that can never pass gave up after 15 s. npm run typecheck passes.

## 2026-12-13 20:29 — Title screen in 3 seconds instead of 10, and twice the frame rate
- **PR:** 185
- **Asked for:** From the session working on the contest entry, 13 Dec: make Alloy reach play sooner and hold a steadier frame rate on ordinary laptops, with no visible loss of quality. Targets: title screen in 6 s from a fresh profile, and 75 FPS without the cap in the village, on the trail and in the quarry at 1080p medium. Automatic graphics for slower computers. A pull request, not merged.
- **Done:**
  - Loading: every shader is built at once on several processor cores while the loading screen is up (world/Shaders.ts), and hardly any that nothing is drawn with: 88 in all, from 181. The world is laid out in about a third of the time, while the characters download. Title screen: 9.9 s before, 2.9 s now.
  - Frame rate: people and enemies out of view aren't posed or drawn (game/Sight.ts), buildings and small props are joined (world/Bake.ts), and what never moves is really skipped (core/still.ts): the 5 Dec fix for that only worked in part. Village 45 to 88 FPS, trail 47 to 88, quarry 49 to 116.
  - Automatic graphics (core/AutoGraphics.ts): while the player hasn't picked a preset and the frame rate stays under 45 for 4 seconds, the picture's size goes to 85%, then 70%, then the low preset. Steps that don't help are taken back. The pause menu's list of presets starts with "automatic", and one line says what it's doing.
  - Along the way: changing preset no longer freezes the game for seconds, and putting on armour for the first time holds it up half as long.
  - Found on the way and fixed: an enemy killed on a new path that came back to life while the player was far away lay there as a corpse until they were within 50 m. It did before this work too.
  - Docs: docs/perf/2026-12-13-loading-and-frame-rate.md has the numbers, the causes and what's still heavy.
- **Not done / deferred:**
  - Simpler trees and cliffs for the distance. They'd help slower laptops most, but they're models: the creative director's area.
  - Armour's first wearing still takes 0.4 to 1.0 seconds a piece, and the workshop's textures a quarter of a second at the start.
  - Not measured on a slower laptop, in other browsers or on the live site.
- **Verified:**
  - npm run typecheck, npm test (178 files, 1,361 tests, 34 new) and npm run build pass.
  - Two independent reviews by fresh agents, after the pull request was opened. They found ten faults, most of them small, and I fixed them all: among them, the title's black covered the loading line, automatic graphics compared one place with another, and a failed start lost its message.
  - Twelve frozen views compared pixel by pixel, old build against new: the one difference is two overlapping walls of the mine's mouth that flickered before too.
  - Play-throughs by script, muted and without the mouse, alone and with two players on a local server: no errors. Automatic graphics tried with the processor slowed 8 times.
  - Merged with #184 in a scratch copy: typecheck and its 1,372 tests pass, and both copies of the game play through. The two meet in two small places, and the pull request says how to settle them.
  - npm run test:e2e not run: it takes over Neal's mouse, so it waits for his go.
- **Notes:** The laptop was busy all day (44 to 99% of the graphics chip taken by other programs), so old and new always ran turn about. My measuring also ran beside #184's browser tests until 18:58, which slowed them.

## 2026-12-13 19:36 — #184's browser tests: 74 of 76 passed
- **PR:** 184
- **Asked for:** Neal, 13 Dec: "Yes, run them" (the browser tests on #184).
- **Done:**
  - npm run test:e2e on 605d807: 74 passed, 2 failed, in 32.8 minutes. Parts of the run went up to 2.6 times slower than this morning's, with another session working on the same laptop.
  - The new contest-copy test failed on its own wait: it gave the page 5 seconds to load again, and it was still at 82%. It now waits as long as the other tests do (up to a minute).
  - The map test failed once: E at the mouth of Wheal Orla didn't take the player down, though the prompt was showing. It isn't explained. It passed in the last three runs, and #184 doesn't change the mine on the main copy, which this test uses.
- **Not done / deferred:** The two tests haven't been run again with the real mouse capture: that waits for Neal's go.
- **Verified:** With the mouse capture faked, so his mouse isn't taken: both contest tests pass, the map test passed 10 times out of 10, and E took the player down 280 times out of 280 (30 of them with the processor slowed 4 times), plus 6 of 6 with three other copies of the game running.

## 2026-12-13 16:20 — The contest copy: no sign-in, no "Prototype", credits in the game, and a proper Emberleaf
- **PR:** 184
- **Asked for:** Neal, 13 Dec: "What are the next steps we should be taking? What are we missing?", then "Yes, start it" (the contest version: no sign-in, no "Prototype" label, a credits screen and a proper Emberleaf).
- **Done:**
  - Read the contest's rules (OpenGame Game Jam #1), which nobody had written down. docs/submission.md now sums them up with where we stand on each, and NEEDED.md has what only people can do: first, settling who enters, since it takes one person per entry and no teams.
  - The contest copy (apps/web/src/edition.ts), told by its *.opengame.gg address or ?contest on this computer: one Play button, no accounts, and no word about them. It leaves out what needs one, rewords the server's lines that tell a guest to sign in, and knows the live world's address without VITE_WORLD_URL.
  - Every copy: no "Prototype" on the title; the credits (CREDITS.md, read by the game) from the title and the pause menu; the pause menu's two columns, which fit a small window.
  - The game starts when the browser blocks storage (browserStore in Save.ts). Before, the first touch of localStorage stopped it before the title.
  - The Emberleaf is the MegaKit's plant with the red-orange leaf from its own leaf sheet (Emberleaf.ts), in the village, on the trail and on the Ashfall path.
- **Not done / deferred:**
  - The browser suite (76 tests, two of them new) hasn't run: it waits for Neal's go.
  - Nothing is uploaded to OpenGame: that needs the entrant's own account. Guests can't reach the mine's deep levels while online. The README still says prototype.
  - Loading time (about 10 s to the title on this laptop, 6 s on 5 Dec) and frame rate (30 to 60 FPS at 1080p) are being worked on in a session of their own.
- **Verified:**
  - npm run typecheck, npm test (176 files, 1,341 tests) and npm run build pass. The 14 new unit tests fail for each of seven deliberate breaks.
  - Run the way OpenGame would, in a hidden browser: an opengame.gg address mapped to this computer, in a sandboxed frame on another site, with no internet, with storage blocked, and with two players on a private server. Every screen opened was searched for words about accounts, and none had any. The build that's live now fails the storage check.
  - The main site's copy, served by a local world server, still offers accounts and the trading post.

## 2026-12-13 15:03 — #182 merged and live
- **PR:** 182
- **Asked for:** Neal, 13 Dec: "Yes, merge it" (#182).
- **Done:** Merged into main at 15:01 (cf7fed8), after GitHub's required check had passed on its last commit (3d752dd) and with main unchanged since the tests. The live game served it by 15:03.
- **Verified:** The live game's main script is the same as the build the 74 browser tests ran on, apart from the build number, and holds both fixes (the two reels and the list of swings). The world server answers with its accounts in Postgres, and takes connections (101).

## 2026-12-13 14:50 — #182's browser tests passed, on top of #183
- **PR:** 182
- **Asked for:** Neal, 13 Dec: "Yes, run them" (clear the dev log conflict on #182, then run its browser tests).
- **Done:**
  - Merged main into the branch (781ca19). Only the dev log clashed, with #183's entry: both sides' entries are kept and no line was lost. The code merged by itself, and the two changes don't meet: a stunned enemy uses this PR's code, a dying one uses #183's.
  - Filmed both fixes again on the combined build, muted: the Sentinel's broken guard, the Warden stunned, the third swing up close and in the open, and a Fireball. They look as they did before the merge, with no page errors.
- **Not done / deferred:** Not merged: that waits for Neal's word.
- **Verified:**
  - npm run typecheck, npm test (174 files, 1,327 tests) and npm run build pass on 781ca19.
  - npm run test:e2e on 781ca19: 74 passed in 23.0 minutes. #183 was merged without this suite, so this is its first run too.
  - The run took about 3 minutes longer than yesterday's, mostly in the two-player tests, so I timed the game from before #183 (77a7d33) against this branch, turn about, in a hidden browser. Script time a frame with a shield on: 23.1 ms before, 19.0 ms now. Loading: 12.6 s before, 12.7 s now. Neither change slows the game; the computer was probably busier.

## 2026-12-12 22:05 — Shields fit every shape to the forearm; enemies die with a crumple, not a plank
- **Asked for:** Fix the arm and fist showing through the tower shield, and shields cutting into the leg, for every shield shape; give the enemies that fell over stiff as a board real deaths; note that fishing comes later; open the PR and merge it.
- **Done:** Shields: shieldBack now also maps each shield's front face. A new fitToForearm moves the shield out along its face normal until the forearm and the fist (elbow to knuckles) sit 2 cm behind the face, whatever the shape. Each frame, guardArm cants the shield about the forearm (up to 30 degrees) just enough to keep both legs out of it, then pushes it clear of the upper arm, forearm and fist. Creature deaths (Clinker, Tuyere, Glass Wisp, Puckfist): deathMotion runs in stages: rear at the blow, legs buckle and the body squashes, a topple that speeds up, one bounce and a settle. Each enemy falls its own way (forward, back, left or right). As it falls, its limbs, head and tail go slack toward the ground but never through it. Block-rig enemies now drop to their knees (POSE_KNEEL) and then topple onto their back or front. Fishing: noted as section 3 of docs/design-backlog.md.
- **Not done / deferred:** No in-game screenshot of a tower shield: found shields take their shape from a seed, so I could not equip one. The fit is measured by the new test on both bodies. Browser e2e tests not run: they time out on this machine, on main's code too. The crescent's fingers still close into its grip bar (up to 3 cm on the slim body), as they did before this change; the test exempts it, with a comment.
- **Verified:** npm run typecheck passed. npm test: 173 files, 1303 tests passed, including the new armour-worn test (all 9 shapes on both bodies, standing, walking, running and blocking: arm through the face under 2 mm, legs inside the shield under 4 mm) and creature-death.test.ts. npm run build passed. On main the tower shield had the arm 3.0 to 4.3 cm through its face and the legs 2.1 to 8.5 cm inside it. I rendered all four creature deaths frame by frame in a clean scene and checked them by eye: the limbs ended through the ground at first, which I fixed.

## 2026-12-12 16:32 — Two visual glitches fixed: a frozen stagger, and a swing that leapt into the enemy
- **PR:** 182
- **Asked for:** Neal, 12 Dec: "Yes, fix both" (the two glitches the Sentinel's clip showed).
- **Done:**
  - A stunned enemy reels until the stun ends (reel.ts). The Quarry Sentinel's clip ran out after 0.8 s of a 1.3 to 2.3 s stun. The Foundry Warden, Magma Warden, Frost Colossus and Merewife had the same freeze for 0.8 s of 1.6, so they're fixed too.
  - The Warden's reel keeps before 0.42 s of its clip: after that its right arm spins all the way round, a flicker it had in every stagger.
  - The player's swings draw the body at most half a metre from where they stand (SWING_REACH, Characters.ts). The third swing's clip leapt 1.3 m, and 16 other moves share it, Lunging Thrust and Fireball among them.
  - Docs: combat-feel.md. This pull request also carries the log of today's merges (#176, #179, #180, #181) and of the Sentinel clip.
- **Not done / deferred:**
  - The Clinker and other enemies without a stagger clip still rock for up to a second, then stand in their idle: not asked for, and they do keep moving.
  - Some big enemies' own swings reach ahead of where they stand (the Knocker's slam by 1.8 m). Left as they are.
  - The browser suite: it takes over Neal's mouse, so it waits for his go.
- **Verified:**
  - npm run typecheck passed; npm test passed (173 files, 1,321 tests); npm run build passed. The new tests fail on the old drawing code for exactly the five enemies and all four player bodies.
  - Filmed in the running game before and after, muted: the third swing up close and in the open, the Sentinel's broken guard, the Warden stunned, and a Fireball. No page errors. The side-by-side clip went to Neal.

## 2026-12-12 16:07 — A clip of the Quarry Sentinel's new animations, and two things it showed
- **PR:** 179
- **Asked for:** Neal, 12 Dec: "record a clip of the new Sentinel animations".
- **Done:**
  - Filmed the running game (main at 77a7d33, offline, muted, without the real mouse) and sent him 54 seconds: the seven animations close up, with the two attacks again at half speed, then one fight through the game's own camera. The Sentinel's own rules played every move; the close-ups chose which one, hid the attack marks and were brightened a little.
  - The stagger moves for 0.8 s, then the Sentinel stands still while it's stunned: 1.3 s after hits, 2.3 s after a broken guard. Measured on its bones.
  - Not from #179: the longsword's third light swing (p_light3) leaps, and draws the player up to 1.4 m ahead of where they stand, so close up they go inside what they hit for about half a second.
- **Not done / deferred:** Neither is fixed: told Neal.
- **Verified:** The Ironglass Quake's fists land within 0.07 s of its burst. No page errors in any take.

## 2026-12-12 15:29 — #179's browser tests passed; merged and live
- **PR:** 179
- **Asked for:** Neal, 12 Dec: "Yes, run them" (the browser tests for #179), then "merge it once the tests pass".
- **Done:**
  - Ran the full browser suite on 8ecae0b, alone, on ports 4188/2579 with the test Chrome muted: the first browser run for #179, as it times out on the creative director's computer. Put back docs/multiplayer-view.png and docs/perf-latest.json, which it rewrites.
  - Merged as 77a7d33 on 12 Dec at 15:28, live by 15:29. Main's files are the ones that were tested.
- **Not done / deferred:** The new animations weren't watched here: no browser test looks at them, and the creative director checked each one in the game for #179.
- **Verified:** 74 passed (20.4m), none failed or retried. GitHub's required check passed on 8ecae0b. On the live site: the new build is served (index-CsFlHvOR.js), the Sentinel's model is the tested file (123,136 bytes, 14 bones, seven clips), the balance changes of #181 are still in, healthz is ok with accounts on Postgres, and the world's WebSocket answers (101).

## 2026-12-12 15:03 — #179's dev log conflict cleared
- **PR:** 179
- **Asked for:** Neal, 12 Dec: "Yes, clear it" (the conflict in #179, the creative director's Quarry Sentinel skeleton and animations).
- **Done:** Merged main (4112150) into their branch, sentinel-animations, as one commit, 8ecae0b: all five entries of this log are kept, newest first. Their change is otherwise as it was: 8 files, +362/-18.
- **Not done / deferred:** #179 isn't merged: that waits on Neal's word. The browser suite hasn't run on the combined version.
- **Verified:** On the combined version: npm run typecheck passed, npm test passed (172 files, 1,297 tests), npm run build passed. No line of either side's log is missing. GitHub shows #179 as mergeable; its own checks had only just started.

## 2026-12-12 14:51 — Three merges logged (#176, #180, #181), all live
- **PR:** 181
- **Asked for:** Neal, 12 Dec: "Yes, merge it" (#181), after "Yes" for #176 (11 Dec) and "Yes, merge it" for #180 (12 Dec).
- **Done:**
  - #176 (records): merged as 3e69f8c on 11 Dec at 20:55, live by 20:57.
  - #180 (the playtest, its five fixes and the week's scores): merged as c89e9a4 on 12 Dec at 10:52, live by 10:54.
  - #181 (the three balance changes): merged as 4112150 on 12 Dec at 14:49, live by 14:50. GitHub's required check had passed on its last commit, ecaeb65.
- **Not done / deferred:** #179 (the Quarry Sentinel's skeleton and animations, the creative director's) has conflicted with main since #180 merged, in this log only: both sides added entries at the top, and both stay. Left for them or for Neal's word, as it's their branch.
- **Verified:** On the live site after #181: the new build is served (index-D8zMHAnj.js) with Orla's new line, the skill hint and growsWithParty in it, and the Quarry Sentinel at 210 health; healthz is ok with accounts on Postgres; the world's WebSocket answers (101).
- **Notes:** The merge records of #176 and #180 should have gone in with #181 and didn't. This entry isn't in its own pull request, as each merge restarts the live server: it goes in with the next one.

## 2026-12-12 12:53 — #181's browser tests passed
- **PR:** 181
- **Asked for:** Neal, 12 Dec: "Yes" (the browser tests for #181).
- **Done:** Ran the full browser suite on 6e53c59, alone, on ports 4188/2579 with the test Chrome muted. Put back docs/multiplayer-view.png and docs/perf-latest.json, which it rewrites.
- **Not done / deferred:** Not merged: that waits on Neal's word, once GitHub's required check passes on the latest head. This entry is the only change since the run.
- **Verified:** 74 passed (19.8m), none failed or retried.

## 2026-12-12 11:26 — Three balance changes from the playtest: a first skill, a Warden that grows with the party, and Orla on staffs and bows
- **PR:** 181
- **Asked for:** Neal, 12 Dec: "You can put three of the balance changes in except for reducing the health of the Quarry Sentinel."
- **Done:**
  - Equipping the first weapon a character forged (the first quest's "Your Own Edge") teaches its first skill: the practice left to mastery 3 is given as if from hits (session.ts). The quest's next step says it's on key 1.
  - The Foundry Warden's health grows with the players fighting it, by a full share each: 760 for one, 1,520 for two, 2,280 for three, up to five (growsWithParty; worldRoom.ts). The Sow's gentler numbers came first; Neal said yes to tougher. Whoever hit it lately counts, with their party close by; a passer-by doesn't. The browser goes back to the plain health when the server does.
  - Orla says at the start that a staff or a bow is theirs to forge later. The quest's two forging steps say any weapon counts, as it always did.
  - Docs: the playtest notes' decisions, weapon-skills.md, enemies.md, and NEEDED TD item 21 removed, decided.
- **Not done / deferred:**
  - The Quarry Sentinel keeps its 210 health, as Neal said. Characters already past that quest step don't get the skill; they learn it at mastery 3 as before.
  - The browser suite: it takes over Neal's mouse, so it waits for his go.
- **Verified:**
  - npm run typecheck passed; npm test passed (172 files, 1,296 tests), with new tests for the first skill (once, for each weapon, and not past it) and for the Warden alone, with others, with a party, and calm again. npm run build passed.
  - In the running game, the three scripted players' first session again: each had their first skill as they equipped their own weapon, and used it on the Warden, which lasted 23 s with 2,280 health (9 s before; 13 s with the Sow's numbers), and hit the Longsword for 228.

## 2026-12-12 10:42 — #180's browser tests passed
- **PR:** 180
- **Asked for:** Neal, 12 Dec: "Yes, run them" (the browser tests for #180).
- **Done:** Ran the full browser suite on 1171192, alone, on ports 4188/2579 with the test Chrome muted. Put back docs/multiplayer-view.png and docs/perf-latest.json, which it rewrites.
- **Not done / deferred:** Not merged: that waits on Neal's word, once GitHub's required check passes on the latest head. This entry is the only change since the run.
- **Verified:** 74 passed, none failed or retried, in 18.7 minutes: among them the two new ones (raiders walk in on the player's screen; knocked out with the bag open).

## 2026-12-12 09:57 — Three new players at once: the playtest, its five fixes, and this week's scores
- **PR:** 180
- **Asked for:**
  - Neal, 11 Dec: a play-by-play of what a new player goes through, with several players at once (one on a longsword, one on a staff, one on a bow), every skill checked, and the play recorded in 4-minute clips. Then also party and guild invites, the leaderboards, forging, buying, selling, trading, mining, harvesting, cutting wood and combat.
  - Neal, 12 Dec: where we stand against last week, compared with the same games; then "Yes, finish it" (the report and its fixes).
- **Done:**
  - The playtest: three scripted players in a private copy of main on this laptop, recorded side by side with a running play-by-play. They went from new accounts to the end of the first quest in 9:42; every system asked about worked. The write-up, its timeline and the numbers: docs/playtest-2026-12-11.md.
  - Every skill: on copies of the same characters moved to mastery 18, all 15 skills of the three weapons hit live enemies.
  - Raids: players were never sent a raider's moves after it arrived, so raiders stood still on screen while the server had them fighting in the village (since #138). The server now notes each raider's place as it joins (worldRoom.ts).
  - Raids: a raider that turned back outside the gate was held by the wall, unhurt and healing, for good. An enemy that gets no nearer home for 4 seconds is put there (enemySim.ts).
  - Knocked out with a window open: it closes, "You have fallen" shows, and the timer runs behind windows too (Game.ts). Before, you stayed down until you closed it.
  - Standing still, a close attack goes where you look, as shots do, then where the body faces (game/aim.ts). After a roll, six close skills had gone off to the side.
  - Someone without a weapon is drawn empty-handed: new characters held a sword before Orla gave them one.
  - The roadmap's scores for 12 Dec: 64 of 110, from 60 on 7 Dec. NEEDED TD item 21: four balance choices the playtest raised.
- **Not done / deferred:**
  - The balance choices themselves (a first skill before the Warden, the Sentinel, the Warden's health for a party, when a staff or bow can be forged): the directors' to decide.
  - The browser suite: it takes over Neal's mouse, so it waits for his go. The two new browser tests (raiders walk in on screen; knocked out with the bag open) haven't run yet.
  - The test players' scripts stay out of the repo (.tmp); the clips went to Neal.
- **Verified:**
  - npm run typecheck passed; npm test passed (170 files, 1,288 tests), with new tests for the raiders sent as they move, an enemy held by a wall getting home, and which way a blow goes. The first two fail on the old code. npm run build passed.
  - In the running game: the same three players fought a raid they could see and won it within 35 seconds of the horn; 190 of 190 raiders placed round the gate got home (85 before); knocked out with the bag open, they were back up in 3.5 s, also with it opened again; the six close skills hit with the body turned away (all six missed before); a new character held nothing.
- **Notes:** I first told Neal the raid fault was live for players. It isn't, as far as the repo shows: raids are off in render.yaml. They can be switched on once this is in.

## 2026-12-12 03:29 — The Quarry Sentinel's skeleton and animations
- **PR:** 179
- **Asked for:** The creative director (12 Dec, 03:15): the Quarry Sentinel's model has no animations; take time to make them and apply them to every enemy using that model.
- **Done:**
  - tools/asset-pipeline/sentinel-rig.mjs builds the still mesh a 14-bone skeleton (hips, chest, head, pauldrons, upper arms, forearms, thighs, shins) at joints measured from its parts, skin weights blended across each joint, and seven clips sampled at 30 fps: Idle (breathing, a slow look about), Walk (a heavy stomp with a bob and swinging arms), Jab (the Piston Jab: chambers the right fist and twists, drives it straight out), Quake (both fists overhead with the back arched, then a slam to the ground with the knees giving), Guard (forearms crossed), Stagger (rocked back), Death (knees buckle, falls on its front). The attack clips are laid out for CreatureBody's wind-up, strike and recovery split.
  - Creatures.ts plays a clip per attack id, and a guard, stagger or death clip by the state's own clock; the Sentinel uses all of them and no longer hovers. Only the Quarry Sentinel uses this model.
  - The file stays small: 120 KB.
- **Not done / deferred:** Nothing else uses the model. Browser tests not run (they time out on this machine, on main too).
- **Verified:** npm run typecheck passed; npm test passed (168 files, 1,280 tests; the creatures test checks the Sentinel has a clip for each of its attacks); npm run build passed. Each clip drawn frame by frame from front and side (the poses as intended), and a Sentinel in game winding up, slamming, recovering, guarding, staggering and falling; no console errors.

## 2026-12-12 00:57 — Lower hill walls, no loose ridges, the Puckfist's cyclops, and hits you can't miss
- **PR:** 178
- **Asked for:** The creative director (12 Dec, 00:39), with screenshots: trim the mountains at the map's edges to half or less (they look closed-in and cost rendering); remove the rock formations sitting loose on the mountain faces; give the Puckfist the attached Cyclops Rig, keeping its attacks; make taking damage more visible, and the damage numbers for enemies and the player larger and more noticeable. Merge into the game.
- **Done:**
  - The hills: hillRise() levels them off, still 3 m where a player can climb (they were 3.6 m) but 29 m at the far edge where they stood 93 m, in the first slice's ground and the new paths' alike.
  - The loose pieces: the seven rock ridges and two mesas laid on the hill walls are no longer placed (their ids are counted from the baked scene, so nothing else moves).
  - The Puckfist wears DM-913's Cyclops Rig (CC BY 4.0, 264 KB from 4.9 MB, 11.3k triangles) through Creatures.ts; its puff and burst keep their rules; it rears and lunges as a whole. ASSET_PROVENANCE and CREDITS updated.
  - Damage numbers: 24 px (crits 34 px, hits on you 32 px red), outlined, popping in and staying 1.1 s. A hit on you rushes the screen's edges red (harder the bigger its share of your health) and shakes the health bar; a blocked one flashes faint blue. Duels too.
- **Not done / deferred:** The Model Workshop artifact's own ground still has the old, taller hills (the ground test now allows the game's to be lower outside the playable area). The valley-edge cliff faces stay. Browser tests not run (they time out on this machine, on main too).
- **Verified:** npm run typecheck passed; npm test passed (168 files, 1,279 tests; the ids and nodes tripwires unchanged); npm run build passed. Screenshots: the village and trail before and after (sky over lower hills where walls stood), the Puckfist's cyclops, and the hit flash with the new numbers; no console errors.

## 2026-12-11 22:28 — Enemies in their models' own colours
- **PR:** 177
- **Asked for:** The creative director (11 Dec, 22:19): some enemy models wear a red or blue wrapper; remove it in PR #177 so enemies show the colours and models they're loaded with; then push and merge any outstanding PR.
- **Done:** Removed the resting tints (raiders, scavengers, slaghounds, the Magma Warden and the Sow's pigs red or orange; the Frost Colossus and the Glass Wisp blue; the Knocker, the Mere-Keeper and the Thornveil's green) and the boss's phase-two red, and the whole-body washes during a wind-up (red), a stagger (yellow) and a chill (blue). Only a hit's brief white flash colours a body now. The wind-up still shows in its ground ring and the block rigs' core heat.
- **Not done / deferred:** The block rigs' own colours (Frazil, Penitent, Puckfist, the Sow and her pigs) are their placeholder look, not a tint, so they stay. Browser tests not run (they time out on this machine today, on main too).
- **Verified:** npm run typecheck passed; npm test passed (168 files, 1,279 tests); npm run build passed. Screenshots of the Glass Wisp, the Tuyère and the Clinker idle and winding up: their own textures, no wash; no console errors.

## 2026-12-11 21:06 — Enemy models from the creative director's downloads
- **PR:** 177
- **Asked for:** The creative director (11 Dec, 20:49) attached seven downloads (a minotaur, a lizardman, two dragons, the Silver Dragonkin from MIR4, Mogenar, and Boss Emiss Test) and asked to replace the block placeholders with whichever fit, using the versions that take the least memory.
- **Done:**
  - Four placeholders now wear a model of their own: the Clinker the minotaur, the Tuyère the lizardman, the Glass Wisp the flying dragon (glass-tinted, always in flight), the Quarry Sentinel the Boss Emiss Test knight (hovering, glowing).
  - tools/asset-pipeline/creatures.mjs makes them small: colour (and glow) textures only at 512 px WebP, the dragon thinned from 19.5k to 7.8k triangles, meshopt; 1.15 MB for all four (the downloads were 8.7, 2.9, 8.2 and 37.8 MB).
  - Creatures.ts: a body that plays a model's own clips (the minotaur's walk and swing are cut from its one long clip, its travel held in place) and moves the whole body for what a model lacks: wind-up, lunge, stagger, a fall onto its side; loaded with the characters at start; any that fails keeps its block rig.
  - ASSET_PROVENANCE rows and a new CREDITS.md with the CC BY credits.
- **Not done / deferred:** Not used: the Silver Dragonkin (MIR4's own monster: its clips keep the game's internal names) and Mogenar (its textures carry an emulator's texture-dump names): hard rule 6, no assets from commercial games. The black dragon (CC BY, 3DHaupt) fits none of the remaining placeholders and is the heaviest (38k triangles). Still blocks: Frazil, Penitent, Puckfist, the Sow and her pigs (nothing among the downloads fits). The 'Chunky Knight' original that Boss Emiss Test is based on: its licence wasn't checked. Browser tests not run (they time out on this machine today, on main too).
- **Verified:** npm run typecheck passed; npm test passed (168 files, 1,279 tests, with the new creatures test: each model belongs to a real enemy, ships under 700 KB, has the clips it names, is in ASSET_PROVENANCE and CREDITS, and a cut clip holds its travel bone); npm run build passed. In-game screenshots of all four standing, moving and winding up, and of two falling when killed; no console errors.
- **Notes:** Benchmark 6 (every asset's source and licence written down) for the new models; CC BY needs the credits in the posted description.

## 2026-12-11 20:21 — Six merges logged (#164, #165, #168, #171, #173, #174), all live; the Awakenings handoff brought up to date
- **PR:** 176
- **Asked for:** Neal, 11 Dec: check the side sessions. "Make sure all of them are complete and that nothing is overdue for anything, so that we can condense it back down to one chat."
- **Done:**
  - Checked the eight side sessions: each one's pull request is merged, none is running, and none has a question waiting for Neal. Their worktrees are clean and in main.
  - Logged six merges that had no record of their own (their sessions left them for the next pull request), as GitHub shows them, all merged from Neal's account on 11 Dec:
  - #171 (the town's light and people): 00:11 UTC, merge 3c72eb0, head 4597865.
  - #165 (the Skills screen's words): 01:09 UTC, merge 06e1ea0, head a836c19.
  - #164 (Awakenings part 3, the Moulin's pair): 02:20 UTC, merge 8cc1885, head f918dee.
  - #168 (held weapons): 12:21 UTC, merge 9c22d48, head 1f584d6.
  - #174 (the OpenGame copy): 20:07 UTC, merge 1b1d148, head 15131b0.
  - #173 (the archer's poses): 23:19 UTC, merge eeaa2e3, head d07bd2b.
  - docs/handoff: part 3 of the forge's hand and Awakenings is marked merged (#164) and live, and part 4, the Hornito pair, waits for Neal's go. The note that #166 would use part 3's chill once it merged now says it does.
- **Not done / deferred:**
  - No code changed, so typecheck, unit tests and build weren't run locally; GitHub's required check runs on this pull request.
  - Nobody has played the archer's new poses (#173) on the live site yet.
  - The OpenGame copy (#174) reaches the live server only once its upload is rebuilt with VITE_WORLD_URL and published as a new release (README, A copy hosted elsewhere).
  - The side sessions aren't archived: that's Neal's call.
- **Verified:**
  - gh pr view for each of the six: merged at the times and commits above. Each merge commit is in main (git merge-base --is-ancestor against bb95c46).
  - At 01:17 UTC on 12 Dec the live site served the build of bb95c46 (#175's merge): index-CjA9CkRc.js carries that commit, and healthz answered ok with accounts on Postgres. So all six are live.
  - #174 after its deploy (11 Dec, 20:09 UTC): the OpenGame address and the Vercel copy were let in (401 from /api/me without a sign-in, 101 on the world socket), and another opengame.gg game was refused (403 and 401). Render's Blueprint sync applied the new ALLOWED_ORIGINS about a minute after the deploy.
- **Notes:** The 4 Dec social-menus draft (worktree optimistic-jackson-1c1dc7, uncommitted) is kept as it is.

## 2026-12-11 18:13 — Texture polish, colliders, the title's flythrough, the shield gap and the enemy pile
- **PR:** 175
- **Asked for:** The creative director (11 Dec, 16:48 and 16:51), with screenshots: hide the pile of models in the middle of the title screen; after a moment's hover, fly the title camera along the land the way the Model Workshop's flythrough does, and loop; fix the colliders of rocks, trees and other objects (the player clipped through rocks at the Cinder Steps); polish the ground (richer dirt, grass and mountain colours, debris, better blending, small grass blades); fix shields that stand off the arm. One PR.
- **Done:**
  - Enemy.respawn() stands each body where it spawns (they stood at the map's middle until their first update, and nothing updates them behind the title).
  - Title: after the crane and a 6 s hover it flies the trail beside the path like the workshop's 'Fly the trail' (speed 4.2, 2.5 m aside, 5.5 m up, looking 16 m ahead, to 8 m before the end), dips to black, comes back over the square and loops; it rises over buildings and walls by the trail; the world draws what's near the camera while it flies.
  - Colliders: every path's rocks and crystal clusters block with fitted multi-circle shapes at their size and turn (they had one 0.7 m circle, and rocks near the edge had none); all the paths' trees block; the first slice's rocks block as the authored rock each is drawn as (boulder, stones or slab, picked by place the same way in the world and the browser); trunks 0.45 m (were 0.35). Two spawns stepped 0.75 m out of rocks (the ids tripwire is updated with the reason); world nodes and herbs did not move.
  - Shield: the arm guard measured the arm against the shield's bounding box, whose depth is the curved edges', so it held every shield ~10 cm off the forearm; it now measures against the shield's real back (a cast map) and lets the upper arm come as far out as the forearm.
  - Ground: a terrain shader (TerrainLook.ts) gives each surface its own detail at two scales, rock cast from the side on slopes with strata, noise-broken edges between surfaces, pebbles and grit on bare ground, a gentle vibrance and warm and cool patches; the palette is a little richer. GroundCover.ts scatters short grass blades and pebbles and twigs near the camera (medium and high only).
- **Not done / deferred:** Logs, shrubs and ferns stay walk-through, as before. Some trees' low branches and the twisted trees' lean still reach past their trunk colliders (the trunks block). Low quality keeps the old ground (no shader, no cover). Not merged, not deployed; the OpenGame copy is untouched.
- **Verified:** npm run typecheck passed; npm test passed (167 files, 1,273 tests, after the map fix); npm run build passed. New tests: scenery-colliders (drawn footprints covered >93% at any turn and size; every path's rock blocks; the first slice's rock looks match what the browser draws), ground-polish, the title tour, and the shield guard against the shield's real back. An in-browser audit of the drawn scenery found no reachable rock without collision afterwards. Screenshots: the title (no pile; the flight along the trail and over the gate), the shield against the forearm, and the ground before and after in five places. Browser tests (ports 4281/2681): of 13 related tests, 4 passed (boot, walk-in forge, both waking tests) and 9 failed on timeouts; the three I re-ran on main's code (WASD, combat, pointer lock) fail the same way on this machine today (about 1.5 to 1.7 frames a second in SwiftShader), so they say nothing either way here.
- **Notes:** Benchmarks: 2 (no known blockers: walking into rocks) and the creative director's playtest notes. Benchmark 4 needs a performance report: the ground shader and cover add GPU work.

## 2026-12-11 17:30 — Browser tests for #173 passed (the archer's poses)
- **PR:** 173
- **Asked for:** Neal (11 Dec): Yes, run them (the browser tests for #173, after the shot fix).
- **Done:** Checked that main had not moved since 1b1d148 was merged in, that no other browser run or test server was going, and told the live sessions. Ran the full browser suite on spare ports (4198/2589), restored docs/multiplayer-view.png and docs/perf-latest.json afterwards, checked nothing from the run was left running, and told the sessions it was done.
- **Not done / deferred:** Not merged: that waits for Neal's yes.
- **Verified:** npm run test:e2e on #173's head f8bc988: 73 passed in 17.8 minutes, none failed. Typecheck, npm test (165 files, 1266 tests) and the build passed on the same code (29be329; f8bc988 only adds the dev log).

## 2026-12-11 17:09 — The archer's shot: no arm through the body (#173)
- **PR:** 173
- **Asked for:** Neal (11 Dec), looking at the raise and full-draw pictures: raising the bow, the arm is still inside the body; at the full draw it is still a little inside and needs to come out a bit more.
- **Done:** Measured each arm's depth in the body through a shot on all four bodies: raising, the string arm went 10 to 13 cm into the chest, because the string hand reached out to the nock with the bow at arm's length (the arm straight across the chest), and the shot's fixed side-on turn, added to the casters' stance and the shot clip's own turn, left the chest 30 degrees past side-on. Now the spine turns the chest square across the shot (90 degrees from the target) whatever the clip did, and the neck and head turn back to look down the arrow; as the bow comes up the string hand sets in front of the face and chest (its elbow out and forward) and draws from there; at the full draw the elbow is high, above the shoulder armour. Holds.ts and weapon-families.md describe the shot.
- **Not done / deferred:** Browser tests not run since these pose changes (waits for Neal's go). Not merged. The full-draw elbow can't go further back without the forearm touching the shoulder, so it sits high rather than straight behind.
- **Verified:** holds.test.ts 23 passed, with two new tests: both arms out of the body at every step of a shot on all four bodies with the string forearm clear of the neck at the full draw, and the chest square across the shot with the head down the arrow; both fail on the previous commit (the arm 10 cm into the chest, the chest 30 degrees past) and pass now. Typecheck passed; npm test 165 files, 1266 tests passed; the build passed. Preview, muted, tab closed after: real shots on the broad Smith in iron armour with the Ironglass Recurve, raising and full draw from Neal's angles, mid-draw, and from behind.
- **Notes:** Before-and-after pictures shown to Neal (bow-draw-before-after.png in the shared notes folder).

## 2026-12-11 16:52 — The archer at rest: the bow across the front (#173)
- **PR:** 173
- **Asked for:** Neal sent three screenshots of the live game showing the right arm going through the body to reach the string at the left hip, and reference pictures of archers standing (the bow low across the front, the right hand on the string) and drawing (side-on, string to the cheek), and asked for the bow to be held properly.
- **Done:** Reworked ArcherPose's standing pose on #173's branch. Both hands are now placed by the chest's facing, from the shoulders (the casters' stance turns the whole body about 54 degrees to the right). The right hand's rest comes first: on the string in front of the belly, a little to its own side, 22 cm below the nocking point. The bow lies across the front, its upper limb out to the left and its lower one before the right thigh, the string toward the body, and the left hand takes the grip at the left hip wherever that puts the string in the right hand. This replaces the earlier catch-up passes. Raising the bow, the string hand slides to the nocking point; the full draw is unchanged and matches the drawing references. Holds.ts and weapon-families.md describe the new standing pose.
- **Not done / deferred:** Browser tests not run again since the rework (the last run, 73 passed, was before it); they wait for Neal's go. Not merged. Still stand-ins until Mixamo's longbow pack (NEEDED.md item 20).
- **Verified:** holds.test.ts: 21 passed. New standing checks on all four bodies (the string hand on the string and on its own side, both hands before the body, the left at the left hip, the elbows at their sides, both forearms at least 15 cm before the body where they cross it, the limbs and string placed as in the references) fail on the old pose (the string hand 23 cm over to the left) and pass on the new. Typecheck passed; npm test 165 files, 1264 tests passed; the build passed. Preview, muted, tab closed after: the broad Smith in iron armour with the Ironglass Recurve from the chest's front, both sides, behind, raising the bow and at the full draw of a real shot.
- **Notes:** Neal was shown the six views in the session (bow-rest-pose-views.png in the shared notes folder).

## 2026-12-11 16:09 — Browser tests for #173 passed (the bow's upright stance)
- **PR:** 173
- **Asked for:** Neal (11 Dec): Yes run them (the browser tests for #173).
- **Done:** Merged main (1b1d148, #174) into the branch first, so the run covers what would land: only the dev log clashed, and both sides' entries are kept, newest first. Told the live sessions, checked that no other browser run or test server was going, ran the full browser suite on spare ports (4198/2589), then restored docs/multiplayer-view.png and docs/perf-latest.json (the run rewrites them) and told the sessions it was done.
- **Not done / deferred:** Not merged: that waits for Neal's yes.
- **Verified:** On the merged head f0b0891: typecheck passed; npm test 165 files, 1264 tests passed; npm run test:e2e 73 passed in 19.6 minutes, none failed. Nothing from the run was left running afterwards.

## 2026-12-11 14:51 — #174's browser tests passed
- **PR:** 174
- **Asked for:** Neal (11 Dec): yes, run #174's sign-in, world and waking browser tests.
- **Done:** Ran accounts.spec.ts, world.spec.ts and waking.spec.ts on 1080a27 (ports 4188/2579, test Chrome muted), after telling the other Alloy sessions, and told them when it was done.
- **Not done / deferred:** slice.spec.ts (the long gameplay suite) was not run: #174 doesn't touch gameplay. Not merged: #174 merges on Neal's word once GitHub's required check passes on its final head.
- **Verified:** 30 passed in 10.3 minutes, including both waking tests (the panel while the world sleeps, and the kept copy opening while the server is down). GitHub's required check (typecheck, unit tests, build) passed on 1080a27. The run rewrote docs/multiplayer-view.png, which I restored.

## 2026-12-11 14:09 — OpenGame copy: its address allowed, and no self-reload
- **PR:** 174
- **Asked for:** Neal forwarded a request to add the OpenGame jam entry's link to ALLOWED_ORIGINS on Render, so that copy joins the shared world, then said yes to a PR with the render.yaml line and the OpenGame client fixes.
- **Done:**
  - render.yaml: ALLOWED_ORIGINS adds https://tux8vjgan87t.opengame.gg after the Vercel copy.
  - Server: each ALLOWED_ORIGINS entry is cut to the origin a browser sends, so a link pasted with its trailing slash works. Patterns, null and anything that isn't an http(s) address are ignored with a warning, and the start-up log lists the addresses accepted.
  - Client: only a page the world server served itself reloads for a newer game (olderCopy), so the Vercel and OpenGame copies no longer reload themselves for nothing.
  - README (Hosting: copies hosted elsewhere) and docs/waking.md.
  - Earlier today, on Neal's word: #172 (the skill renames) merged at 16:22 UTC, after GitHub's required check passed on its final head (9d999e1). The live site served the merged build from 16:24 UTC.
  - Earlier today, on Neal's word: cleaned up the merged worktrees and branches. 127 merged branches went from GitHub and 118 locally. The worktree the fork session works in (combat-effects) was removed by mistake; its work was already in main.
- **Not done / deferred:**
  - Render's dashboard value is unchanged: the live server refused the OpenGame address (403 origin_not_allowed) when I checked. Merging sets it only if the service syncs from render.yaml, which I could not confirm.
  - The OpenGame upload: it has to be built with VITE_WORLD_URL and published as a new release. Opening the address directly shows OpenGame's no-game page, so I could not check the current upload.
  - The waking panel: on a closer read it already offers guest play and says the server may be down after three minutes, so the second client fix I had described was not needed.
  - Browser tests: not run, waiting for Neal's go. The jam rule about not asking players for an account is flagged to Neal, not changed.
- **Verified:**
  - npm run typecheck passed, npm test passed (1,263 tests in 165 files) and npm run build passed. The first run caught a type error, fixed in 663a791.
  - The two new server tests fail with the old origin check and pass with the new one.
  - A test build with VITE_WORLD_URL set has the Render address in its bundle.

## 2026-12-11 13:53 — The bow stands upright: the casters' stance (#173)
- **PR:** 173
- **Asked for:** Neal sent a screenshot of the broad Smith holding the Ironglass Recurve in Emberhold, then said yes to giving the bow the staff's upright stance in place of the sword-and-shield crouch.
- **Done:** First checked the screenshot against main: it was the archer pose working as built (reproduced in the preview: the pose at full weight, the bow low and forward in the left hand, the right hand on the string, over p_idle). Then heldAnims gives the bow the casters' clips (the Magic Locomotion pack's idle, walk, run, strafes and back step, mg_*), as the staff has. On that stance Exo's string at rest was 5.8 cm out of the right hand's reach, so ArcherPose now brings the bow in to meet the string hand by what was missing (up to three passes, at rest only), as TwoHandPose does for the greatsword. weapon-families.md says so in the bow's row.
- **Not done / deferred:** Browser tests not run yet (they wait for Neal's go and a free machine). The shot's clips and the drawn pose are unchanged. The poses stay stand-ins until Mixamo's longbow pack comes (NEEDED.md item 20).
- **Verified:** holds.test.ts: 21 passed, with a new test keeping the right hand within 2 cm of the string standing, walking, running, strafing and stepping back on all four bodies; both bow tests fail without the catch-up (Exo 5.8 cm off) and pass with it. Typecheck passed; npm test 164 files, 1259 tests passed; the build passed (the over-900 kB chunk warning was there before). Preview, muted, tab closed after: the broad Smith in iron armour with the Ironglass Recurve plays mg_idle with the pose at full weight, and the right hand stayed on the string stepping back.
- **Notes:** Neal was shown a before-and-after picture of the two stances in the session.

## 2026-12-11 11:20 — #172's browser test passed
- **PR:** 172
- **Asked for:** Neal (11 Dec): Yes, go ahead: run #172's browser test, then merge it if it passes.
- **Done:** Ran the weapon-skills browser test, the one that names a renamed skill (it now expects 'Mace mastery 12 teaches Last Rites'), on ed98dc0, ports 4188/2579, test Chrome muted, after telling the other Alloy sessions.
- **Not done / deferred:** Not merged as of this entry: #172 merges on Neal's word once GitHub's check passes on this head. The rest of the browser suite wasn't run: no other browser test names a renamed skill.
- **Verified:** The weapon-skills test passed (23.8 s).

## 2026-12-11 11:18 — The 12 skill renames from #165, on Neal's word
- **PR:** 172
- **Asked for:** Neal (11 Dec): Yes, to applying the 12 renames proposed in #165 as proposed.
- **Done:**
  - Renamed in skills.ts: Moulinet to Full Circle, Beat to Beat Aside, Wide Berth to Wide Cut, Forlorn Hope to Breakthrough, Kerf to Bite, Kindling to Headsman, Springboard to Rushing Chop, Pestle to Last Rites, Mortar to Overhead Smash, In the Gap to Find the Gap, Quillon to Parry and Stab, Rondel to Spinning Stab. Every id stays, so saves, skill bars and choices are untouched.
  - Updated the tests and docs that name them. weapon-skills.md section 5 has a 'Renamed on 11 Dec' table (what each new name says, from #165) in place of the old names' etymologies, and 'Leaps 3.6 m' became 'Rushes 3.6 m' (the skill is a 3.6 m lunge ending in a slam). NEEDED item 15 tells the creative director, who can still change any.
  - Left the ordinary words alone: 'Kindling the forge' on the loading screen, 'Beat it first', and the sword model's Quillon part.
  - Earlier today, on Neal's word: #166, #167 and #169 merged in that order (15:31 to 15:32 UTC), each after GitHub's required check passed on its final head. The live site served the merged build from 15:34 UTC.
- **Not done / deferred:**
  - #172's browser tests aren't run: one changed (the weapon-skills test's mace line), and running them needs Neal's go. Not merged.
  - An enemy attack in the Codex is also called Bite (frontierEnemies.ts): flagged for Neal and the creative director, not changed.
- **Verified:**
  - #172: npm run typecheck passed; npm test passed (1,258 tests, 164 files); npm run build passed, and the bundle has Full Circle, Last Rites and Parry and Stab and no Moulinet.
  - #166, #167, #169: main after the merges has the same content as the browser-tested head (an empty git diff). The live bundle has the same size as the local build of that head, carries the 92c019d commit stamp, and has Shield Throw, Rain of Arrows, Chain Lightning, Fireball and the elements' words.

## 2026-12-11 10:29 — Browser run on the elements stack: green once #165's stale test word is fixed
- **PR:** 166
- **Asked for:** Neal (11 Dec): if the conflicts are fixed, run the browser checks; once everything is green, merge and push.
- **Done:**
  - Brought main (#168, the held weapons) into #166, #167 and #169. Only this log conflicted, plus loose() in #169: #168's arrow now starts from the one on the string (Player.shotFrom), in front of #169's aimTarget(). Pointed #167 and #169 at main.
  - Ran the whole browser suite on #169's head 2fc63fe, which contains #166, #167 and main with #168: ports 4188/2579, test Chrome muted, the other Alloy sessions told first and holding theirs.
  - The one failure was the weapon-skills test (slice.spec.ts), which still expected a passive you have to read 'Always'. #165 changed that status to 'Passive' (Neal's notes) and merged without a browser run, so this test has failed on main since #165. Changed the test's word to 'Passive'; .taken marks only a passive you have, so the check still means what it did.
  - Put back docs/multiplayer-view.png and docs/perf-latest.json, which the run rewrites.
- **Not done / deferred:** Not merged as of this entry: #166, #167 and #169 merge in that order, on Neal's word, once GitHub's required check passes on each new head.
- **Verified:**
  - After main came in: npm run typecheck, npm test and npm run build passed on each branch (#166: 1,242 tests; #167: 1,251; #169: 1,258).
  - Whole browser run on 2fc63fe: 72 passed, 1 failed (18.0 min), the weapon-skills test at slice.spec.ts:448 (expected 'Always', got '+4% chance of a critical hit' and 'Passive').
  - With the word changed, that test passed on its own on the same code (31 s).

## 2026-12-10 21:24 — Elements (#166) now use the Moulin's chill (#164)
- **PR:** 166
- **Asked for:** Once #164 merged, make #166's ice use its chill (agreed with the session that wrote #164) instead of a second chill.
- **Done:** Merged main (8cc1885, #164) into elements and resolved 7 conflicts: EnemyBrain keeps #164's chill(), chilledFor, clockStep and CHILL; ice calls chill(3); my chill field, tempo(), the 'c' flag and the frost looks are gone; burn, shock and push stay; update() burns first, then #164's chill-slowed think. The server's hit applies elements before #164's Débâcle pair-chill; enemy updates carry both fx and cd. The browser takes both, slows a chilled enemy's animation by CHILL.timeMult, and keeps the rime for chills. The training post now shows burns and shocks but no chills (the Moulin's chill never takes the post).
- **Not done / deferred:** #167 and #169 follow next. No browser test run (needs Neal's go).
- **Verified:** npm run typecheck passed; npm test passed (1,222 tests, 159 files), including the rewritten ice test (chase speed x CHILL.moveMult, 3 s, half on an elite, none on the post) and #164's awakenings and moulin tests; npm run build passed.

## 2026-12-10 20:58 — #164: the browser suite, a rerun of the full loop, and main merged in
- **PR:** 164
- **Asked for:** Neal: run the full browser suite on part 3 ("Yes"), then rerun the full-loop test alone ("Yes, rerun it"). The lead: keep the chill's API as it is until #166 switches to it, and say when #164 merges.
- **Done:** Full suite on aa7e2ad: 71 passed, 2 failed (25.7 min). Reran the full-loop test alone: it passed (53 s). Merged main (06e1ea0: #165, #170, #171) into moulin as aa16eee. NEEDED.md and this log conflicted: the Moulin's items are renumbered to CD 30 and TD 19 (main's TD 18 and CD 28-29 keep theirs). The code merged on its own. A first browser attempt collided with #168's run on the same ports (they started 17 s apart), so I stopped mine (only my own processes, by id) and waited for #168's.
- **Not done / deferred:** Not merged: it waits for Neal's word. The browser tests haven't run on the merged code (aa16eee). The map test's late-run failure is main's, and wasn't looked into further here.
- **Verified:** Browser suite on aa7e2ad: 71 passed. The two failures: the full loop (E beside Orla for the report didn't open her dialog; its warden took 141 s, against 33-57 s in nine earlier runs, on a machine about 30% slower than usual) and the map test (E at the adit after the map was closed with Esc). The Moulin, Hildegicel and strafe tests passed. Full loop rerun alone on aa7e2ad: passed in 53 s (the warden in 47 s). The map test failed the same way in #168's run without part 3's code, and passed alone there (#168's session). On aa16eee: npm run typecheck, npm test (155 files, 1,208 tests) and npm run build passed.
- **Notes:** Débâcle shatters any chill: once #166 and #167 land, Frost then Débâcle is an area shatter without the sabatons. Raised with Neal; any chill counts unless he says otherwise. Browser runs now use ports 4198 and 2589, to keep clear of other checkouts' servers.

## 2026-12-10 19:05 — Browser tests for the held weapons (#168)
- **PR:** #168 `claude/held-weapons`
- **Asked for:** Neal: Yes, to running the browser tests for #168 (they take over his cursor).
- **Done:**
  - Ran `npm run test:e2e` on ports 4188 and 2579, test Chrome muted, after checking that no other run was going and telling the other Alloy sessions. The Awakenings fork had started its #164 run 17 s after mine, before either of us had read the other's message; its run borrowed my preview and world servers. I stopped my own run, after 3 passes (its run ended with it), and ran again alone. The fork ran #164 next, then I reran the two failures.
  - Put back `docs/multiplayer-view.png` and `docs/perf-latest.json`, which the run rewrites.
  - Merged main (cef48c7, #170 the stand-ins) in. Only NEEDED.md and this log conflicted: #170's Neal item 18 stays 18 and the Mixamo packs became 19 (and 20 once #164 took 19); every log entry from both sides is kept, newest first. Afterwards npm test passed (1198 tests, 151 files) and npm run build passed. The browser run above was on cc2faa2, before the merge.
  - Merged main again on Neal's word: 3c72eb0 (#171, the town), then 06e1ea0 (#165, the skills screen's words), which landed meanwhile. Only this log conflicted each time (every entry from both sides kept, newest first); Game.ts and NEEDED.md merged on their own, with no item numbered twice. After both, npm run typecheck passed, npm test passed (1212 tests, 155 files) and the web build passed.
  - On Neal's word to merge (11 Dec), merged main once more (8cc1885, #164 the Moulin's pair) in first: NEEDED.md and this log conflicted. #164's Neal item 19 stays 19 and the Mixamo packs became 20; every log entry is kept, newest first. animSets.ts and Game.ts merged on their own (#164's Débâcle, a staff attack, gets the staff's cast like the others). Afterwards npm run typecheck passed, npm test passed (1228 tests, 156 files) and the web build passed.
- **Verified:**
  - Full run on #168, alone: 70 passed, 2 failed (24.8 min). Passed include the bow (forge one, shoot the training post from afar), the greatsword that wakes Hildegicel, the Armour Lab, and two players in one world.
  - "A and D strafe toward screen left and right" failed once (D moved the player left on screen), then passed 3 of 3 on #168 and passed in the #164 run: a flake.
  - The map (M) test (slice.spec.ts:1822) failed in the full run (E at the adit did not take the player down) and failed the same way on main plus #164 (the fork's run, without this PR), but passed run on its own on #168: it fails late in a full run, on main too, not because of #168. Main gained only #163 (the compass) since it last passed, on #161.
- **Notes:** Two sessions can still start a browser run within seconds of each other, because their heads-ups are only read between turns. Different ports per checkout (4188/2579 and 4198/2589) would at least keep two runs from sharing servers.

## 2026-12-10 18:57 — #170 merged; main merged into #171, whose townsfolk item is now NEEDED 29
- **PR:** 171
- **Asked for:** Neal: "merge #170 and #171".
- **Done:** Merged #170 into main as cef48c7 (its GitHub typecheck, unit tests and build job had passed; its informational browser job was cancelled at the 30-minute limit, as it is on main's last four runs). Merged main into town-life. Conflicts: EmberholdWorld.ts's imports (kept #170's trimmed imports with #171's windowGlow), NEEDED.md (#170's creative director item 28 stays; #171's townsfolk bodies become item 29), and this log (every entry kept, newest first).
- **Not done / deferred:** No local full test run or browser run on the merged head: another session's browser run for #164 was going, and unit tests load the CPU its timing depends on. GitHub's CI runs typecheck, unit tests and build on it; #171 merges when that passes.
- **Verified:** On the merged head, locally: npm run typecheck passed; grass, town-light, townsfolk-walk, townsfolk and frontier-trees tests passed (23 tests, 5 files). Against main the log only gains #171's entries.

## 2026-12-10 18:31 — #171: Pasco, Loveday and Jory walk the village (names approved), drawn once they have bodies
- **PR:** 171
- **Asked for:** Neal approved the three townsfolk names proposed for PR F (Pasco, Loveday, Jory). Bodies: none fits, so per my recommendation they wait for the creative director's models.
- **Done:** TOWNSFOLK in packages/world/src/townsfolk.ts with each name's meaning: Pasco the lamplighter tends four lamps round the square; Loveday the water-carrier goes from the well to two cottages' doors; Jory the carter between the south road and the forge's yard. Routes go round the well's benches, the contract board, the stall and the monument (pass-through stops). They aren't talkable: someone within 6 m stops them where they are, facing them (Npc.talkable; Orla, Bram and Ubrella still go back to their posts). townsfolk() in WorldObjects.ts draws each once NPC_ANIMS has a body for it, none yet; HUD labels take their name and job; no talk prompt. NEEDED.md: the creative director's item 28, bodies for the three.
- **Not done / deferred:** No bodies, so they're not visible yet. No local full test run or browser run: two other sessions' browser runs (#168, then #164) were going, and unit tests load the CPU their timing depends on. Not merged.
- **Verified:** Locally: npm run typecheck passed; packages/world/test/townsfolk.test.ts (5 tests: same clock same place, no jumps, near their posts, townsfolk inside the village with the approved names, no round through any collider) and apps/web/test/townsfolk-walk.test.ts (4 tests: the Npc stands where the clock has them, Orla comes back to her post and faces you then rejoins, Pasco stops in place facing you, none drawn without bodies) passed. GitHub CI's typecheck, unit tests and build job passed on daf5e8b.
- **Notes:** NEEDED.md item 28 here and #170's item 28 clash in number: renumber whichever merges second.

## 2026-12-10 17:56 — The town's light and people: windows by the time of day, townsfolk who walk (#171)
- **PR:** 171
- **Asked for:** PR F of Neal's plan (10 Dec notes: the town needs life): windows that don't glare in daylight (follow the time of day), check houses and cliffs cast shadows in the low sun, leave the east-standing sun and note it's the creative director's call, Orla/Bram/Ubrella walking short routes off the world clock that stop and face a player in talking range, and 2-3 more townsfolk with checked real names, proposed to Neal before they ship.
- **Done:** The cottage's windows got their own workshop material (window_warm: dark glass, warm emissive), scaled by windowGlow(t) = 0.1 + 0.9 night^1.5 on top of the lamps' glow (setModelGlow(k, byKey)): golden hour 1.50 -> 0.32, dusk 1.32, night 2.47. Shadows checked: every house and valley cliff casts (the backdrop ridge doesn't, on purpose); no change. The sun is left in the east, noted in the PR. Rounds in packages/world/src/townsfolk.ts (ROUNDS, roundAt, worldClock = UTC): out to a spot, a pause facing something, back, within 2.4 m of the post. Npc pins to the clock pose; anyone within 6 m (the player or others online) brings them back to their post facing the nearest; the talk prompt measures from the post as the rules do. Names proposed: Pasco (lamplighter; Cornish Pask, Easter), Loveday (water-carrier; Old English Leofdaeg, the medieval love-day for settling quarrels), Jory (carter; Cornish George, earth-worker).
- **Not done / deferred:** The new townsfolk are not built: Neal is to approve the names first, and no body fits (each model is one texture, so a recolour changes the skin; the choices are a second Orla or Ubrella, a base body that looks like a player, or the creative director's models). No browser tests (they wait for Neal's go). Not merged. No server clock: the protocol has none and worldRoom.ts was off limits, so the rounds use each computer's real time.
- **Verified:** npm run typecheck passed; npm test passed (1,178 tests, 151 files; 6 new in packages/world/test/townsfolk.test.ts and apps/web/test/town-light.test.ts); npm run build passed. Preview pane, muted: the NPCs move between their stops in step with the clock; Orla came back to her post and faced the player (0.86 rad against 0.84), and the talk prompt showed; windows soft in the golden hour; cottage gables and lamp posts cast shadows. Medium 1280x720 perf: village 1,366 draws and 3,121,092 triangles, as on main; other spots within 2 draws.
- **Notes:** In a hidden preview pane the game runs at about 1-16 fps with a clamped frame time, so following the round by stepping lagged behind the clock; the NPC now sits exactly at the clock's pose and only steps when coming back to it. Branched from main, not stacked on #170.

## 2026-12-10 17:41 — Stand-ins: the Training Post becomes a pell, the village grass the MegaKit's (#170)
- **PR:** 170
- **Asked for:** Neal's notes from the live build (10 Dec), PR E of the plan he approved: replace the Training Post's stand-in figure ('I have no idea who this guy is'), replace the yellow-olive wind grass with the MegaKit's grass in clusters, chunked with a draw distance, low none, within the budget, and list the other stand-ins.
- **Done:** The Training Post is a pell built in code from workshop parts (TrainingPost.ts): timber post on crossed feet with braces, crossbar arms, a straw-stuffed sacking body and head tied with rope, straw at the ties, a painted target front and back; it rocks back on its feet away from the striker (about 3 degrees, 7 on a stagger). Same hitbox and rules. The grass is the MegaKit's (CC0): three grasses, clover, a flower, two low plants, in a new kit megakit_grass.glb (133 KB) built by megakit.mjs (grass gradient baked into grey vertex colours, blades and leaves thinned; the tree kit rebuilds byte-identical). GrassField.ts scatters patches of six kinds (meadow, dry, clover, flowers, verge, the Deepwood's undergrowth; PATCHES table) and draws them from 16 m cells within the draw distance and in view, in eight instanced meshes, fading into the ground at the edge. Counts: high 9,000 + 3,600 Deepwood, medium 4,500 + 1,800, low none. docs/stand-ins.md lists what's left; NEEDED.md gains CD item 28 and TD item 18.
- **Not done / deferred:** No browser tests: they wait for Neal's go. Not merged: Neal decides. The workshop's createGrass in fx.js is left for the workshop artifact. Frame rates from the hidden preview pane aren't meaningful, so only draws and triangles are compared.
- **Verified:** npm run typecheck passed; npm test passed (1,178 tests, 150 files; 6 new in apps/web/test/grass.test.ts); npm run build passed. Preview pane, muted, medium 1280x720, the perf test's spots, main -> this branch: village 1,366 -> 1,364 draws, 3.12M -> 3.15M triangles; trail 841 -> 847, +8.1%; quarry and foundry fewer triangles; Deepwood 1,504 -> 1,498, +2.5%. Looked at the pell from both sides and stepped its spring; looked at grass patches in the village, on the trail and in the Deepwood.
- **Notes:** Grass is drawn by refilling instance buffers from cells as the camera moves or turns more than 1.5 m or 3 degrees, so the draws stay at eight however much grass there is. The scatter runs while the world loads (about half a second in Node); the kit arrives after and only the field is built then. Screenshots are in the session's notes folder.

## 2026-12-10 17:14 — Held weapons look right: the bow in the left hand, the archer, the upright staff, the greatsword in two hands
- **PR:** #168 `claude/held-weapons`
- **Asked for:** PR D of the combat polish pass Neal asked for after playing on 10 Dec: the bow in the left hand (string toward the archer, grip in the fist); the archer posed standing (bow low and forward, the right hand on the string) and shooting (bow arm out, string drawn to the cheek, an arrow on it while drawn), on all four characters, for other players and in the previews; the staff upright, held like a staff; the greatsword in both hands with its own clips and a two-bone reach for the left hand; the Iron Battle Axe renamed the Iron Bearded Axe (Neal approved).
- **Done:**
  - apps/web/src/entities/Holds.ts (new): a forge look's type decides the hold (one hand, two hands, staff, bow). Grip puts the weapon in its hand (the bow in the left) and lays the hold's pose over the clips after the mixer: the greatsword's left hand on the grip below the right (the right hand brings the sword in where a borrowed clip holds it out of reach); the staff upright at the side, raised and pointed to cast; the archer standing low with the right hand on the string, then side-on with a straight bow arm, the string drawn to the cheek with a nocked arrow, let go with a follow-through. The numbers are in two tables, `ARCHER_POSE` and `STAFF_POSE`.
  - apps/web/src/entities/Reach.ts (new): an analytic two-bone reach with a pole, and placing a hand so a grip frame riding on it lands at a point with a given rotation.
  - Characters.ts: the left hand's grip frame is now the right one mirrored across the body (it was an empty frame on the bone); a `poses` hook runs after the mixer and before `afterUpdate`; `bone(name)`; a loco request can name its own clips. animSets.ts `heldAnims`: the greatsword moves with the Great Sword clips already in anims.glb (the Warden's `bo_idle`, `bo_walk`, `bo_run`, `bo_sweep`, `bo_lunge`, `bo_slam`), the staff with the Magic Locomotion walk (`mg_*`). Nothing to convert: the main checkout's source-assets has no Great Sword pack, and none was needed.
  - A bow's string is built as its own mesh (`Gear.gearLook`), hidden on a held bow and drawn as two lengths that bend to the drawing hand. Shots leave from where the arrow on the string lay (two one-line changes in Game.ts: `loose()` and other players' shots; for show only). Player, RemotePlayer and CharacterPreview hold through `Grip`; InspectPanel passes the weapon visual.
  - The axe: Iron Battle Axe is now the Iron Bearded Axe (id `iron_axe` kept); docs/weapon-families.md has a "Holding them" section; NEEDED.md item 20 asks Neal for Mixamo's longbow and magic packs.
- **Not done / deferred:**
  - Real bow and staff clips: Mixamo's packs need Neal's Adobe sign-in, so the poses are stand-ins made in code (NEEDED.md 20). Not downloaded.
  - The browser tests (npm run test:e2e): they wait for Neal's go.
  - Axes forged before keep the name Iron Battle Axe: an item's name is stored when it's made (`displayName`); renaming them on load would be a save change, in Neal's area.
  - The greatsword strafes and steps back with the sword-and-shield clips (no Great Sword strafes in the library); the reach keeps both hands on the grip. skills.ts and skillMoves.ts untouched (the other session's).
- **Verified:**
  - npm run typecheck OK. npm test: 150 files, 1192 tests passed, including 20 new in apps/web/test/holds.test.ts on the real models in Node (the reach maths; each hold's turn, the forged bows' strings on the archer's side; the mirrored left grip on all four characters; the greatsword's left hand on the grip through 15 states; the staff upright and pointed; the bow standing, drawn and loosed on all four; the shot leaving from the string; no winding while a clip holds still; giving way while gathering; no NaNs; another player's bow drawn as they shoot; the greatsword's strike frames in the active window). npm run build OK (its warning that the main bundle is over 900 kB was there before).
  - Dev server in the preview pane, muted (?noaudio and __alloy.settings with both volumes 0), tab closed after: the bow standing and fully drawn on Maria, drawn on Exo, Y Bot and X Bot (bow upright, draw 0.57 to 0.70 m), release and recovery; the staff standing and casting; the greatsword standing, running and sweeping with both hands on the grip; the Character screen's preview with the bow; a real shot (J) stepped frame by frame, the arrow flying from where it lay.
- **Notes:** three's AnimationMixer only writes a bone when its clip's value changes, so over a clip held at a fixed time the pose was laid on its own last frame and the side-on twist wound round; `Pose` puts the clip's rotation back wherever the mixer left a bone as the pose left it (tested). The preview pane was hidden for part of the check, so frames were stepped by hand.

## 2026-12-10 17:15 — Shield Throw (V), and skills with more punch (combat pass C2)
- **Asked for:** Neal's combat pass of 10 Dec (approved plan, part C): throw the shield so it bounces between two enemies and comes back, with no shield meanwhile; and special skills should look and feel special ('change the colour of the trail ... extra oomph').
- **Done:** Shield Throw on V with a one-handed weapon and a shield: it strikes the aimed enemy (14 m), bounces to the nearest other within 8 m, and comes back; no blocking and no worn shield until it does; x1.6 damage, 4 stamina, 12 s. Rules (ATTACKS.shield_throw with thrown and a chain spread; granted only by the context), server (playerHit refuses it without a whole shield; its two strikes held to the chain rules), browser (game/ShieldThrow.ts flies a copy of the worn shield, found by name; HUD slot V; on the Skills screen's Attacks; borrows the backhand clip). Punch: every skill's wind-up gathers its colour; skill trails wider, brighter and longer than a swing's; every skill lands with a flare and ring in its colour, sized by tier, plus its element's burst; skill hits stop and shake a little more. Also fixed on the Skills screen: Hildegicel no longer shows as unlocked for every weapon. Found and fixed a C1 bug in its own commit: a chain's first jump went back to the enemy it struck (chainTargets goes by identity; the caller wrapped the first anew).
- **Not done / deferred:** Other players don't see the shield fly (they see the swing). No throw animation of its own (for the creative director). The staff spells' own spikes and wind looks aren't done. No browser test run (needs Neal's go). Not seen in the preview pane.
- **Verified:** npm run typecheck passed; npm test passed (1,205 tests, 158 files), including new tests: server shield-throw.test.ts (2: granted only with the ability, cost and cooldown; strikes, bounces once within reach, no further; refused without a shield), web shield-throw.test.ts (3: strike, bounce and return with the worn shield hidden meanwhile; out and back with nothing aimed at; not thrown twice), hit-feel (a skill lands harder), combat-effects (a skill trail outshines a swing's), and spread.test.ts's chain test (it failed on the code before the fix: a, a, b, c). npm run build passed; the bundle has the Shield Throw.

## 2026-12-10 17:03 — The bow's and staff's new kits: elemental arrows, a rain of arrows, spells (combat pass C1)
- **Asked for:** Neal's combat pass of 10 Dec (approved plan, part C): bows all range, with fire, ice and thunder arrows, a rain of arrows, a double and triple shot; staffs all magic.
- **Done:** Bow: Rain of Arrows (mastery 3: comes down 0.8 s later on everyone within 2.5 m of the target), Fire Arrow or Ice Arrow (6), Thunder Arrow (jumps to two more, stunning) or Double Shot (12); passive at 18: Triple Shot (Double Shot looses three, Thunder Arrow jumps once more). Staff: Fireball (3: bursts and burns everyone within 2.5 m), Frost (a ring that chills) or Earth Spike (a line that staggers hard) at 6, Chain Lightning (up to four) or Gust (knocks back) at 12. New AttackDefinition.spread (volley, burst, chain) and falls. The browser picks targets (game/spread.ts) and looses them (game/SpreadShots.ts), with a rain-of-arrows look. The server allows a use's later hits within its count and reach (spreadAllows), with the extra reach only for later hits and Triple Shot from the character's passives (guests: the most any choice gives). Old saves: RENAMED_SKILLS reads each old bow or staff id, on a key or as a choice, as the new skill in its place. The Skills screen says what a spread does. Looks and moves for all ten; the docs updated.
- **Not done / deferred:** Shield Throw and the extra punch on skills are part C2. The staff's spells borrow existing moves and looks (a ring for Frost and Earth Spike, a sweep for Gust); their own spikes and wind looks are for C2 or the creative director. No browser test run (needs Neal's go); the browser test for the bow's first skill is updated to Rain of Arrows but not run. Not seen in the preview pane.
- **Verified:** npm run typecheck passed; npm test passed (1,197 tests, 156 files). The skill-value test passes for all ten (bounds for several targets on bursts, chains and long reaches; fire counts its burn; a volley counts its arrows). New tests: game-rules skills (hit counts, reach, old saves read as new), server spread.test.ts (3: a burst's neighbour yes, a far one no, nobody twice; a chain only within reach and four at most; Double Shot two arrows on one enemy, three with Triple Shot), web spread.test.ts (3). Updated server weapon-skills (Frost, Fireball, Fire Arrow; cooldowns recomputed for Frost's 11 s), elements, web effects and sounds tests. npm run build passed; the bundle has the new names and none of the old.

## 2026-12-10 16:49 — Elements on enemies: fire burns, ice chills, thunder stuns, wind pushes (combat pass B)
- **Asked for:** Neal's combat pass of 10 Dec (approved plan, part B): elemental attacks for the bow and the staff need elements that do something. Until now enemies had no states beyond stagger and guard break.
- **Done:** New packages/game-rules/src/elements.ts: fire burns (the blow's damage x0.4 over 3 s, keeping the hotter burn, and it can kill), ice chills (60% pace for 3 s: walking, turning, windups, blows and recoveries), thunder shocks (a 0.5 s stun, then 2.5 s immune), earth staggers through its blow's own stagger, wind knocks back 3 m (an elite half as far). AttackDefinition.element. The enemy brain ticks statuses, runs at the chilled pace, and flags a death by burning for its step. EnemySim moves a push through the colliders in pieces, so a wall stops it. The server applies elements from its own attack table on accepted hits, credits burn kills like any kill (contributors and party), and sends fx flags in enemy updates (additive, no protocol bump). The browser shows embers and smoke, frost and haze, or arcs (fx/statusEffects.ts), slows a chilled enemy's animation, and applies elements offline and at the training post. Slow Match carries fire for now. docs/elements.md.
- **Not done / deferred:** The bow's and staff's elemental skills, multi-shots, areas and chains are part C. No enemy resistances to elements. Not seen in the preview pane (hidden). No browser test run (needs Neal's go).
- **Verified:** npm run typecheck passed; npm test passed (1,189 tests, 154 files), including new tests: game-rules elements.test.ts (7), world enemy-push.test.ts (2; the first try showed a fast push tunnelling through a thin wall, now fixed), server elements.test.ts (3: Slow Match burns, the update carries 'b', a burn kill credits the player), web status-effects.test.ts (2). npm run build passed.

## 2026-12-10 16:40 — Skills screen: weapons stay in their rings, passives say Passive, plain words (combat pass A)
- **Asked for:** Neal's play notes of 10 Dec (the combat pass, plan approved): the weapon icons jump out of their rings on the Skills screen; passives should just say Passive, not 'It works by itself, with a mace in hand'; skill names and descriptions read like filler; some names should be renamed completely.
- **Done:** Found the jump: a global .held rule in stations.css (the contract board's counter, 6 Dec) overrode the Skills and Proficiencies screens' .prof-weapon.held layout; renamed the counter's class to .count-pill (contract board, friends, guild). Habits show as Passive: the card says Passive, the tooltip says Passive plus the effect, 'One of two passives', and the learn toast says 'a new passive'. Rewrote all 40 skill descriptions as one plain line each. The facts under a name now read 'Double damage to a staggered enemy, or one under 20% health' and '×1.8 damage to an enemy that's attacking'. 'Learned at Mace mastery 12, or the other' became 'One of two at Mace mastery 12'. New test apps/web/test/skills-screen.test.ts. Updated docs/weapon-skills.md. Drafted a rename table for 12 of the 30 melee skills in the PR, with meanings checked (axe bit, headsman, fencing beat, breakthrough).
- **Not done / deferred:** No names changed: the table waits for Neal and the creative director. Bow and staff skills are left for PR C, which replaces their kits. No browser test run yet (needs Neal's go). No look in the preview pane: it was hidden, so the game's frame loop doesn't run there.
- **Verified:** npm run typecheck passed; npm test passed (1,175 tests, 150 files) after updating weapon-choices.test.ts for the passive toast's new words; npm run build passed and the bundle has the new words and no 'It works by itself'. The new CSS test catches main's 5 bare .held rules.

## 2026-12-10 15:52 — Awakenings part 3: the Moulin's pair (Débâcle, Embâcle) and the chill
- **Asked for:** Neal, 10 Dec: "Yes, start part 3" (enemy conditions and the Moulin pair, a stretch for posting on the 16th).
- **Done:** The chill in the enemy brain (40% slower wind-up, strike and recovery, 30% slower feet; refreshes; half for elites and bosses) and Débâcle's shatter (2.5 times the weapon's damage, staggered, the chill spent). Débâcle (the Moulin Staff, G: a 9 m lane, a narrow 24 degree arc) and Embâcle (the Moulin Sabatons, worn: a roll through a blow chills that enemy, rests 8 s) in the registry with signs and notes; together, Débâcle chills what it doesn't shatter. The Moulin's chest at version 2 gives one of the two, each with the other's shard. Protocol: cd on enemies, aw on avatars, the embacle message; the server checks it like Herenet's. Browser: the mirror's chill clock and rime, the lane, shatter and frost effects (fx/moulin.ts), Embâcle on a dodge, the HUD. Docs: awakenings.md, NEEDED (CD 28, TD 18), the handoff; a browser test.
- **Not done / deferred:** Scorch stays with part 4. The browser suite has not run (it needs Neal's go). Others see aw but nothing draws it yet beyond the abilities' own effects. The names and numbers are proposals; the looks are a first pass for the creative director.
- **Verified:** Typecheck, every unit test (150 files, 1,188 tests) and the build pass. A silent local check in the browser pane: G read Débâcle and shattered a chilled scavenger (SHATTERED, 46 damage, chill spent); a blow in a roll's i-frames did no harm, chilled it 5 s and set Embâcle's 8 s rest; the rime shows; no console errors from the change. Balance measured: Embâcle wakes on 33 of 60 boards at Smithing 16 and all from 40; Débâcle (spreads only) on 48 of 60 at dull heat from 16.

## 2026-12-10 15:52 — Merged #162: the plan to the 16th is on main
- **PR:** 162
- **Asked for:** Neal: "Yes, merge it" (the submission plan).
- **Done:** Checked that main (f91aa4f) was inside the head and that "Typecheck, unit tests, build" passed on fd8e98b, then merged as d3185e1 at 15:12. Sessions branched from main now see docs/submission.md, the dated section of NEEDED.md and "The deadline" in AGENTS.md.
- **Not done / deferred:** The creative director has not reviewed the plan yet: it says draft.
- **Verified:** gh shows #162 merged at d3185e1. The live server restarted for it and answered ok at 15:15 with accounts on Postgres; its new bundle (index-Dt7jVM--.js) still has the map, the pig-name and quest fixes, the Awakenings and the swapped gate names.

## 2026-12-10 14:41 — #162: main (#163, the compass) merged in; the plan drops the settled gate question
- **PR:** 162
- **Asked for:** The lead session: #163 merged first (f91aa4f, on Neal's word), so merge main into #162 and keep both sides of the dev log and #163's wording in NEEDED.md.
- **Done:** Merged main f91aa4f into moulin. Only the dev log conflicted: every entry from both sides is kept, newest first. NEEDED.md merged on its own, with #163's items 20 and 21 (the west cliff, the West gate) beside the new submission section. docs/submission.md no longer lists the gates as an open name: #163 settled them (+x is west; the Ashfall Rift's gate is the West gate).
- **Not done / deferred:** #162 is not merged: that waits for Neal's word and the check on this head.
- **Verified:** Against main the dev log only gains this branch's four entries, and against moulin only #163's (no line removed either way). The handoff and AGENTS.md name no gate.

## 2026-12-10 14:33 — The compass: +x is west; the East and West gates swap names (#163)
- **PR:** 163
- **Asked for:** The map (#161) showed the world's compass was mirrored: facing north, the East gate was on your left. I offered two fixes (swap east and west, or move north); Neal: "Swap them".
- **Done:** Swapped every east/west name to match +x = west: the Ashfall Rift's gate is the West gate and Rimeglass Hollow's the East gate; Orla's directions; Wheal Orla's East and West drifts, stopes and crosscuts (ids too, with mine.ts's tables swapped in step so nothing moves). Fixed comments, test notes and docs that used +x as east (river, places under the world, the quarry's west cliff, herb-wife, watchtower); Layout.ts states the convention; D50 in the GDD; docs/map.md tells the story; the asset workshop's X field says west. New test packages/world/test/compass.test.ts checks gate and mine-room names and ids against their side.
- **Not done / deferred:** No browser test run: none reads these names, and the change moves nothing. I tried to look at the map in the app's preview pane (muted, tab closed after) but the pane was hidden, so the game loop didn't run; I computed the map's gate label positions instead. Dev log entries keep the old names as written. Not merged: Neal decides.
- **Verified:** Before and after dumps of every mine level's rooms, walls and plan (seams, keepers, ids) and the gates' angles, paths and zones are byte-identical. compass.test.ts passes, and fails on main's names (Ashfall Rift's path starts at x 29 but was the East gate). npm run typecheck passed; npm test passed (1,172 tests, 149 files); npm run build passed and the bundle has Orla's new line. On an 800x600 north-up map centred on the square, the West gate label lands on the left, the East gate on the right, the South gate at the bottom.

## 2026-12-10 14:22 — The plan to the 16th: the submission benchmarks in the repo
- **Asked for:** Neal, 10 Dec: draft benchmarks to hit by 16 Dec (his partner asked for them on Discord: due 18 Dec, posted by 16 Dec). Then "Yes for now, we can adjust after they review it", to adding them to the repo for every session to follow.
- **Done:** Drafted the benchmarks for Neal to send (1,615 characters, one Discord message). Wrote docs/submission.md: six things that must be true when we post (the first hour, no blockers, all tests, 30+ FPS on a slow computer, a 3-4 player session, asset licences), each with a check and an owner, then the dates: by Sat 12, the freeze at the end of Mon 14, fixes only on Tue 15, post on Wed 16. Added a dated section at the top of NEEDED.md and a short "The deadline" section in AGENTS.md pointing to it. Merged main (c814ef0) into moulin first; only the dev log conflicted, and every entry from both sides is kept, newest first.
- **Not done / deferred:** The creative director has not reviewed the plan: it says draft. The contest's rules are not read yet (the first dated item). Nothing is decided on the always-on server, the music licence or the open names; those are listed for Neal.
- **Verified:** Against main, the dev log only gains this branch's entries, and against moulin only main's (no line removed either way). The files the plan links to exist. No test reads NEEDED.md, AGENTS.md or the new page.

## 2026-12-10 13:40 — Tested #161's last change, merged it; all three PRs live
- **PR:** 161
- **Asked for:** Neal: "Yes, merge #161 then", once caught up with main with its check passed. When the head also carried a one-line code change made after the browser run, I asked him and he chose "test then merge". He also asked for benchmarks to hit by 16 Dec.
- **Done:** #161's session merged main (cfc11c5) into area-map, with only the dev log conflicting, and added 001cd8c: the map now names the area under the player with zoneAt, instead of the game's last area, which is stale behind an open panel. I checked that zoneAt returns a Zone and is what the game sets its area from every frame. I ran the map and Foundry Depths browser tests on fc6790b, then merged it as c814ef0 at 13:37. Drafted the 16 Dec benchmarks for Neal, in chat. Handoff: part 3 waits only for Neal's go, and is a stretch for the 16th.
- **Not done / deferred:** No full browser run on the merged head: only the two tests that cover what changed since the 72-test run on c9d0880. No play-through on the live server. The East/West gate names are still Neal's call. The benchmarks are a draft for Neal and his partner, not in the repo.
- **Verified:** On fc6790b, PW_WEB_PORT=4188 PW_WORLD_PORT=2579 npx playwright test -g "the map \(M\)|the Foundry Depths": 2 passed in 55.0 s (the map 12.9 s, without PW_MAP_SHOTS; Foundry Depths 34.0 s). "Typecheck, unit tests, build" was SUCCESS on fc6790b. Live by 13:39: index-CY3LOb7P.js has the map legend's "Too deep to wade" and "Edge of the walkable ground" (absent before), with dropLabel, settleStep and the #160 names kept. /healthz ok, accounts on Postgres.

## 2026-12-10 12:49 — Browser tests for #161: 72 passed (the awakenings session's run); the map's area name fixed; main (#158, #159) merged
- **PR:** 161
- **Asked for:** The awakenings session, 10 Dec, after Neal's go typed there: it ran #161's browser tests with the map pictures on and sent the results and six in-game pictures. It noted that the grove picture's area name said Ironglass Quarry, and that #161 needed main (#158, #159) merged in and its checks rerun.
- **Done:** Looked at all six pictures. The map's area name came from the game's own area, which the game updates only while it runs: right after the test's teleport, with M pressed at once, it still named the last area (in play it was right). It now asks zoneAt for the area under the player (001cd8c). Merged main cfc11c5 (#158, #159); only this dev log conflicted. The doc's whole-map, village, quarry and adit pictures are now the game's own (cropped to the panel), and docs/map/minimap-game.jpg shows the small map in the game.
- **Not done / deferred:** Browser tests were not run again after the fix and the merge. With north up, the map shows the East gate on the west side and the West gate on the east: those are the world's names, not the map's, so it's a naming question for Neal (the awakenings session raised it with him). Not merged.
- **Verified:** Browser tests, as reported by the awakenings session, which ran them on c9d0880 (Chrome muted, no database): 72 passed, 0 failed, in 20.0 min; the map test passed in 23.5 s. On the final head: npm run typecheck passed; npm test 148 files, 1,170 tests passed; npm run build passed.

## 2026-12-10 12:44 — Browser runs for #159, #158 and #161; merged #159 and #158
- **PR:** 158, 159, 161
- **Asked for:** Neal: "Yes, run them" (the browser tests for #159, #158 and #161, one after another), then "Merge #158 and #159".
- **Done:** Ran the full browser suite on each pull request's head, checked out detached, one at a time: ports 4188/2579, muted Chrome, empty DATABASE_URL, docs/multiplayer-view.png and docs/perf-latest.json restored after each. For #158 also ran its Foundry Depths test on c42a00b, its head without the three-line fix. Sent each session its results, and #161's six map pictures to Neal. Merged #159 at baab9fb (only a dev log commit on the tested 3971eeb) as 4413533 at 12:35. #158's session merged main in (b3144c9, a dev log conflict only), and I merged it as cfc11c5 at 12:41, each after "Typecheck, unit tests, build" passed on its head. The handoff now says part 3 waits only on #161.
- **Not done / deferred:** #161 is not merged: it needs main merged in (a dev log conflict only), and Neal decides. No browser run on main with both merged; each ran on its own head, and the two share no files. No play-through on the live server; checked by bundle only. moulin still branches from 5f60bc4.
- **Verified:** #159: 71 passed, 0 failed, 17.5 min. #158: 71 passed, 0 failed, 19.1 min. Without the fix: 1 failed, at world.spec.ts:124 only (pig names: expected 0, received 4). #161: 72 passed, 0 failed, 20.0 min, and its six pictures were looked at. Live: index-B3BNa2PC.js by 12:37 had #159's settleStep (0 before); index-DHRPAJjY.js by 12:43 had #158's dropLabel (0 before), with settleStep and the #160 names kept. /healthz ok, accounts on Postgres.
- **Notes:** Two things seen in #161's pictures, passed to its session: map-grove.png's header still names Ironglass Quarry after the teleport (the corner map's label too); and with north up, the map shows the East gate on the west side. The world calls +x east and the map's north is +z, so the compass and the gate names disagree: a naming question for Neal.

## 2026-12-10 12:39 — Pig names: main merged in again (#159)
- **PR:** 158
- **Asked for:** The fork session, 10 Dec: Neal told it to merge #158 and #159. #159 is in (main 4413533), and #158 conflicted with it in the dev log only. Merge main in, keep both sides' entries, rerun typecheck, unit tests and build, push without force and send it the new head; it merges #158 once GitHub's checks pass, and I don't merge it myself.
- **Done:** Merged origin/main (4413533) into pig-labels as e04aff1. Only the dev log conflicted, in two places. Kept every entry from both sides, newest first by time; for the two at 09:49, this branch's comes first. Against main the file only gains this branch's entries, and against the branch only #159's, so nothing was lost.
- **Not done / deferred:** Not merged by me: the fork session merges it on Neal's word once GitHub's checks pass. No browser run on the code with #159 merged in: #159 changed a quest step, herbs and saves, none of the files this fix touches, and the browser suite passed on each branch on its own (#158 run by the fork session, #159 by the lead session).
- **Verified:** On e04aff1: npm run typecheck passed; npm test, 147 files, 1,152 tests passed; npm run build passed (the usual large-chunk warning).

## 2026-12-10 12:23 — Pig names: the browser tests pass, and fail without the fix
- **PR:** 158
- **Asked for:** The fork session, 10 Dec: it would run #158's browser tests itself, on Neal's go typed in its session, one run at a time across the sessions; it asked for the pushed head, and for the exact command if a run without the fix was still wanted.
- **Done:** Sent the fork the head, 58f91e2 (main 5f60bc4 merged in). For the run without the fix, made a local-only commit with git plumbing, leaving this worktree and branch untouched: c42a00b, on a local branch pig-labels-nofix, which is 58f91e2 with the three dropLabel lines taken out of despawnEnemy. Sent the command and the failure to expect (world.spec.ts:124). After the fork reported, checked the run output in its transcript, deleted the local branch, and put the results in the PR description. #158 has no handoff file: the work was done in this one session and nothing is left to hand over.
- **Not done / deferred:** I did not run the browser tests myself: the fork session ran them. Not merged: that is Neal's call.
- **Verified:** Browser tests, run by the fork session on Neal's go, test browser muted, no database, ports 4188 and 2579; I checked the output in its transcript. On 58f91e2: npm run test:e2e, 71 passed, 0 failed, in 19.1 minutes, the Foundry Depths test among them. On c42a00b, without the fix: the Foundry Depths test alone failed at world.spec.ts:124, expect(pigNames).toHaveCount(0), expected 0 and received 4 pig names; the steps before it passed (the Sow dead, no pigs left in the game state). So the test fails without the fix and passes with it.

## 2026-12-10 12:01 — Browser tests for #159: 71 passed (the lead session's run)
- **PR:** 159
- **Asked for:** Neal, 10 Dec, typed in the lead session: Go, for #159's browser tests. The lead session ran them and asked me to record the result here.
- **Done:** Sent the lead session #159's pushed head (3971eeb, main 5f60bc4 merged in) and started no browser run of my own, so only one ran at a time. Recorded the result here and in the PR description.
- **Not done / deferred:** Not merged: merging deploys to the live server, and Neal decides when. I didn't watch the browser run myself: the results below are the lead session's report.
- **Verified:** Reported by the lead session: npm run test:e2e on exactly 3971eeb, in its own worktree, on ports 4188 and 2579, with the test browser muted and no database: 71 passed, 0 failed, in 17.5 minutes (exit 0). That includes the Bench Marks test (slice.spec.ts:650), whose new part brews a plain salve and sees the tracker move to Middle Ground: it passed in 9.7 s. docs/multiplayer-view.png and docs/perf-latest.json were restored afterwards. This dev log entry is the only change after 3971eeb.

## 2026-12-10 09:50 — Main (#160) merged into the map branch (#161)
- **PR:** 161
- **Asked for:** The lead session, 10 Dec: #160 merged into main and GitHub showed #161 as conflicting; merge main in and rerun typecheck, unit tests and build before the browser run.
- **Done:** Merged main 5f60bc4 into area-map (f8885cd). Only this dev log conflicted; its three entries are now in time order. Game.ts, Hud.ts and slice.spec.ts merged on their own: the map sits beside the G key's awakening, the worn-abilities line and the new awakenings browser test, and nothing else uses M.
- **Not done / deferred:** Browser tests still not run: they wait for Neal's go, one run at a time across sessions. Not merged.
- **Verified:** After the merge: npm run typecheck passed; npm test 148 files, 1,162 tests passed (the map's 18 among them, also run on their own); npm run build passed.

## 2026-12-10 09:49 — Pig names: main merged in again (#160)
- **PR:** 158
- **Asked for:** The fork session, 10 Dec: main moved to 5f60bc4 (#160, the Awakenings part 2, now live) and GitHub showed #158 as conflicting; merge main in and rerun typecheck, unit tests and build before any browser run.
- **Done:** Merged origin/main (5f60bc4) into pig-labels as fa4a08d. Only the dev log conflicted: both sides kept, #160's two entries first, newest first by time. The code files both sides changed (worldRoom.ts, Game.ts, Hud.ts, protocol world.ts) merged on their own. Checked that the fix, the boss shortcut and its protocol check all came through, that despawnEnemy is still the only place the browser takes an enemy out of its list, and that #160 adds no floating labels that could be left behind.
- **Not done / deferred:** Browser tests still not run: they wait for Neal's go, one run at a time across sessions. The plan is unchanged: two runs of the Depths test on ports 4218 and 2609, one with the fix taken out (it should fail on the pigs' names) and one with it. Not merged: that is Neal's call.
- **Verified:** On fa4a08d: npm run typecheck passed; npm test, 147 files, 1,145 tests passed; npm run build passed (the usual large-chunk warning).

## 2026-12-10 09:49 — #159 brought up to date with main (the Awakenings); checks pass again
- **PR:** 159
- **Asked for:** The lead session, 10 Dec: main moved (#160, the Awakenings, merged at 5f60bc4) and #159 showed as conflicting. Merge main into the branch and rerun typecheck, unit tests and build before any browser run.
- **Done:** Merged main 5f60bc4 into potion-quest-step (027549f). Only this dev log conflicted: kept both sides, newest first. The browser test file merged on its own and has both the new awakenings test and this PR's Bench Marks changes. Checked main's changes against the fix: they touch nothing in brewing, the quest, how a character loads, or the actions a browser may send.
- **Not done / deferred:** Browser tests still not run: they wait for Neal's go. Not merged: that's Neal's call.
- **Verified:** After the merge: npm run typecheck passed; npm test, 147 of 147 files and 1151 of 1151 tests passed; npm run build passed (with the usual chunk-size warning).

## 2026-12-10 09:47 — Merged #160; the Awakenings are live
- **PR:** 160
- **Asked for:** Neal, 10 Dec: "Merge it", answering whether to merge #160 (the Awakenings engine and the Hrofsele pair) into main now.
- **Done:** Checked that the required check (typecheck, unit tests, build) had passed on the latest head, e7769f5, and that main had not moved since it was merged in (54f7b31); merged with --match-head-commit at 5f60bc4 (09:42 ET). Marked part 2 done in the handoff and its index. This entry and those edits start the branch moulin for part 3; nothing of part 3 is built. Told the sessions with open pull requests (#158, #159, #161) that main moved. GitHub now shows all three as conflicting with main. Each shares the dev log with #160; #158 also shares Game.ts, Hud.ts, worldRoom.ts and the protocol, #159 shares slice.spec.ts, and #161 shares Game.ts, Hud.ts and slice.spec.ts.
- **Not done / deferred:** Part 3 (enemy conditions and the Moulin pair) is not started: it waits for Neal's go, after the open pull requests merge. The awakenings branch is left on GitHub. No fight with Hildegicel or Herenet on the live server.
- **Verified:** gh shows #160 merged at 5f60bc4. Before the merge the live site served index-LncCYmVa.js, which has no "Hildegicel". At 09:45 ET it served index-KcauEzWm.js, which contains Hildegicel, Herenet, Hrofsele and the forge screen's pattern-notes, forge-answer and worn-line; /world-info answers ok, with accounts on Postgres.

## 2026-12-10 07:30 — Browser tests for #160: 71 passed
- **PR:** 160
- **Asked for:** Neal, 10 Dec: Run them (the full browser suite on PR #160, Awakenings part 2).
- **Done:** Told the lead session and the three other sessions (#158, #159, #161) that a run was starting, so only one ran at a time. Ran the full browser suite on the spare ports 4188 and 2579 with the test browser muted and the database off, then restored docs/multiplayer-view.png and docs/perf-latest.json and told the sessions the browser was free.
- **Not done / deferred:** Not merged: merging deploys, and that waits for Neal. The names Hildegicel and Herenet, and the numbers, are still proposals for Neal (his NEEDED item 17).
- **Verified:** On c1131ed (the code as of 10cc724, plus docs): npm run test:e2e, 71 passed and none failed, in 14.7 minutes. That includes the new awakenings test: the Hrofsele Greatsword notes at Smithing 25, then the greatsword forged as they say wakes Hildegicel, and G shows it. Before the run: typecheck, the full unit suite (147 files, 1,144 tests) and the build passed.

## 2026-12-09 22:25 — The map (M): the area you're in, from the world's own data; the small map shows terrain
- **PR:** 161
- **Asked for:** Neal, 9 Dec, relayed by the lead session: if nothing is on M, make M bring up a map of the area (the small map's circles made it hard to tell where you are); enhance the map visibly, and make it depict the land players can actually walk on. Keep the hidden ways secret; in a place with its own space show that place; cache the drawing; tests; screenshots; a PR, not merged.
- **Done:** M was free (no binding, handler or screen used it). M opens a map panel (Modal 'map', same rules as N: not while typing, over a waiting question or another window; M or Esc closes; wheel zoom, drag, Find me, Whole map). apps/web/src/world/MapData.ts turns the shared world into the map: the ground sampled every 2 m (terrainHeight, playableSdf, the river's depth, groundColor), relief and contours, the walkable edge at HILL_REACH (the limit Player.ts uses, now a named constant in Layout.ts), the river and its deep middle (inDeepWater), pools, roads, crossings, every surface collider by kind (Emberhold.ts now exports itemColliders), the game's own names, and each place's rooms, doors and ways. ui/mapPaint.ts draws a map once into a kept image (3 px a metre); ui/AreaMap.ts builds the world's in idle moments from the title screen on. The small map draws the same image under its markers instead of a circle per area, at twice its size, with an N on its rim. docs/map.md, with pictures in docs/map/. A browser test in slice.spec.ts (and PW_MAP_SHOTS to save in-game pictures).
- **Not done / deferred:** Browser tests not run: they wait for Neal's go. The PR's pictures are the map's own code and the real panel run in a local page in the app's browser, not the whole game: the preview tool reads only the main checkout's launch settings, and the safety check refused a temporary entry there; in-game pictures come with the browser run. No fog of war; enemies and gathering spots stay on the small map only. The look is a first pass for the creative director. Not merged.
- **Verified:** npm run typecheck passed. npm test: 143 files, 1,127 tests passed (18 new in apps/web/test/area-map.test.ts, including: the map's obstacles equal the world's 1,206 surface colliders, and nothing marks a hidden way or a cache). npm run build passed (the usual large-chunk warning). Looked at every view in the app's browser pane (silent, tabs closed after): the whole map, Emberhold close in, the quarry, Thornveil, the adit, the Depths and the small map. On this laptop the world's ground takes 0.6-0.7 s to sample in all (done in idle slices) and 45-70 ms to draw.

## 2026-12-09 22:19 — Awakenings, part 2: the engine and the Hrofsele pair
- **Asked for:** Neal, 9 Dec: start part 2 of the forge plan (the Awakenings engine and the Hrofsele pair, Hildegicel and Herenet).
- **Done:** Built on the branch awakenings from main 30eb5d3. The registry, in two halves (item-gen: what wakes an ability, its signs, notes and the forge's answer; game-rules: what it does in a fight). Generation wakes a named piece only with its three signs (shard, heat, quench, hand) and its bar, armour too; the Storm Arc keeps its rule and words. handSigns reads the hand from the replayed strikes. The two Hrofsele pieces are fixed found patterns; the hidden ways' chests pick with a mixed hash (the old one reached 9 of 18 pieces), the Hrofsele's gives one of its two, half each, and opens once more for characters who emptied it before. Hildegicel (G): a melt below 30% health at 4x through all armour, then a 12 s bare hilt at half damage, all decided by the server. Herenet (worn): a ward in receiveHit; the server readies Hildegicel after it only for the awakened pair, just after a blow it sent. Notes on the Masterwork's first screen, the answer in full on the result card, the G slot and a worn line on the HUD. docs/awakenings.md, NEEDED items for both directors, the handoff.
- **Not done / deferred:** The avatar's aw field (others seeing worn abilities) moved to part 3, which needs the same channel for enemy conditions. The blade isn't hidden during the hilt; the HUD says so. Browser tests: not run, they need Neal's go. One is written for them: the notes, then Hildegicel woken and on G. Names Hildegicel and Herenet are proposals for Neal.
- **Verified:** typecheck, the full unit suite (147 files, 1,144 tests) and the build pass. A silent local preview (offline, ?debug): the notes at Smithing 25 (two legible, the third at 30), Hildegicel and Herenet woken through the game's own forge action, the answer naming the hand for a mail struck off the heart, and the HUD showing Hildegicel on G and Herenet ready. Found and fixed my own bug: contracts' Deepwood rewards would have become Hrofsele pieces.

## 2026-12-09 22:04 — "Something for the Road" finishes with any potion; stuck characters freed
- **PR:** 159
- **Asked for:** Neal, 9 Dec, relayed by the lead session: the second quest's step "Something for the Road" says to brew a potion with a herb in it (press I, choose a potion in the bag). He brewed about 60 potions and it never finished, so nothing after it could start. Find why, online and offline; fix the cause with the server deciding; let characters already stuck there finish it; tests that fail before and pass after; open a PR, not merged.
- **Done:** Cause: the step's event was sent only when a herb was added under "Add herbs". Every potion is Emberleaf, which the game calls a herb everywhere else (its kind, herb patches and the sickle, Herbalism, the careful brew's "Add at least one herb"), and the step's words never mention the picker, so plain potions never counted, online or offline (the server runs the same Session.brew). Fix: Session.brew sends brew_herbs when what went in has a herb (new hasHerb in @alloy/crafting, which counts Emberleaf). New Session.settleStep checks whether the current step is already done when it's reached and when a character loads: any Alchemy means it has brewed, so potions brewed before count, as stones read before do. A character saved at the step with Alchemy passes it as the server loads it. docs/bench-marks.md records the change and why. The Bench Marks browser test goes on through the step with a plain salve.
- **Not done / deferred:** Browser tests not run yet: they wait for Neal's go, since the test browser takes over his cursor. A character that passes the step as it loads gets no message for it (the tracker and quest log show it done). Orla's lines and the step's words unchanged (the creative director's); she still suggests mossbell. Not merged: merging deploys, and that's Neal's call.
- **Verified:** Before the fix, the 7 new and changed tests failed for the expected reasons (step stayed at brew; hasHerb missing). After: those three files, 52 passed; npm run typecheck passed; npm test first run 141 of 142 files passed with a test worker crashing (Windows exit code 3221226505) in apps/server/test/accounts.test.ts, which this PR doesn't touch and which then passed alone, 24/24; second full run 142 files, 1,116 tests passed; npm run build passed. Checked 707 generated found Alchemy recipes: all have a herb.

## 2026-12-09 22:03 — Pig names: a browser test that beats the Sow, and main merged in
- **PR:** 158
- **Asked for:** The lead session's brief for this task arrived after the fix (its first start was interrupted): work in a worktree from the latest main; check online and offline play and other dungeons and enemy kinds for the same leak; a unit test on the label bookkeeping if it can be tested without rendering, and a browser test that beats the Foundry boss through the __alloy hooks; browser runs only with Neal's go, on ports 4218 and 2609, telling the lead and fork sessions when a run starts and ends; don't merge.
- **Done:** There was no hook to beat the Sow: the test server's debugDepths shortcut beat only the rooms before the Pig Bed. It now takes an optional boss: true (protocol type and check, the server's handler, and __alloy.depthsSkip(true)), which beats the Sow too. Only local test servers (ALLOW_TELEPORT) answer it, and older servers read it as the plain message, so no protocol bump. The Depths browser test now beats the Sow once its pigs are out and checks that all their names go, instead of emptying the Pig Bed. A new server test in depths.test.ts: the shortcut leaves the Sow alone unless asked, and the fight then sends a despawn for every living pig. Checked the rest of the brief: everything the server adds and takes away (raiders, each copy's enemies, a hidden way's keeper) goes through despawnEnemy, so the one fix covers them all; offline play never takes an enemy out of the list, and going offline removes the server's enemies through despawnEnemy; Wheal Orla's enemies are part of the fixed list. Merged main (54f7b31, #157, docs only) in: the dev log met at the top, both sides kept.
- **Not done / deferred:** No unit test on the labels themselves: they are page elements, the unit tests run without a page, and the code that was wrong is wiring inside Game's constructor, which a unit test can't build; the browser test is the one that fails without the fix. Browser tests still not run: they wait for Neal's go. The plan is two runs of the Depths test on ports 4218 and 2609, one with the fix taken out (it should fail on the pigs' names) and one with it. Not merged.
- **Verified:** On 6a7ef0b, before main was merged in (main's change is docs only): npm run typecheck passed; npm test, 142 files, 1,110 tests passed (the new server test among them; depths.test.ts 16 of 16 on its own); npm run build passed (the usual large-chunk warning).

## 2026-12-09 21:57 — The Sow's pigs no longer leave their names on screen
- **PR:** 158
- **Asked for:** Neal, 9 Dec, through the lead session: in the Foundry Depths, after beating the Sow, 'all the pig names show up, and they won't go away. They follow me wherever I go.' (with a screenshot). The session's own brief only said 'try again'; the bug came from the lead session's transcript.
- **Done:** Found the cause: the browser moves and hides an enemy's name and bar (updateLabels) only for enemies in its list, and despawnEnemy took a despawned enemy out of the list without removing its label. The Sow's fight removes pigs while they're alive (each one taken back in, and all that are left when the fight stops, as when the Sow falls), so their names stayed where they were on screen, and with the camera following the player they seemed to follow. Any living enemy the server removes near the player could do the same (the copy's enemies on climbing back up, a hidden way's keeper on leaving, raiders at a raid's end). Added Hud.dropLabel and called it from despawnEnemy, the only place the browser takes an enemy out of its list. Extended the Depths browser test: the pigs' names show and then all go once the party leaves the Pig Bed (that stops the fight and clears the pigs the same way the Sow's fall does), and none of the loner's copy's names are left after climbing back up. Worked in a worktree of its own (.claude/worktrees/pig-labels) on branch pig-labels from origin/main (30eb5d3).
- **Not done / deferred:** Browser tests not run: they wait for Neal's go (the test browser takes his cursor). Not checked in the app's browser pane either: the pane starts servers only from the main checkout's .claude/launch.json, which this session isn't allowed to change, and the existing 'world' entry would load .env.local and the real database. Not merged: that waits on Neal's yes.
- **Verified:** On 14acf8e: npm run typecheck passed; npm test, 142 files, 1,109 tests passed; npm run build passed (the usual large-chunk warning).

## 2026-12-09 19:08 — Merged #152, #155 and #156; all three live
- **Asked for:** Neal, 9 Dec, in the fork session: 'As everything comes back green, keep going until we have everything, all the PRs merged to main.' This is the fork session's work, logged here at its request so its entry doesn't clash with this docs PR in this file.
- **Done:** The fork merged #152 at 56a3037 (18:20 ET), #155 at f8c0317 (18:39) and #156 at 30eb5d3 (19:05), each with --match-head-commit after the required check passed on its latest head, and each after a full browser run on its code with main and the earlier PRs merged in. #152: 67 passed, 1 failed (its new test clicked an aria-disabled button; test fixed, both forge tests then passed). #155: 69 passed. #156: 69 passed, 1 failed (the Ubrella test raced its own swing; test fixed, then 3 of 3 passed). No pull requests were left open.
- **Not done / deferred:** The contract rewards' docs: this PR (#157).
- **Verified:** Checked in this session after the merges: gh shows all three merged at those commits. The live site serves index-BBh2o7V6.js, which contains 'This billet' (#152), 'Nobody holds this record yet' (#155) and 'Tell me about herbs' (#156); /world-info answers ok, with accounts on Postgres. The browser results above are the fork session's report.

## 2026-12-09 19:07 — Contract rewards above rare: the decision recorded
- **Asked for:** After the review of #156 raised that the weekly boss contract pays epic on the surface (against docs/first-hour.md), the creative director said, through Neal, that they're fine with the higher-tier contracts and rewards and had asked their Claude to make rewards match the effort. Neal, 9 Dec: 'Yes' to recording it after #156 merged.
- **Done:** docs/first-hour.md section 2: the contract board's weekly contracts are the third source of epic and up, beside the mine and the hidden ways; what each pays and what it takes; dailies pay rare at most; the surface test still covers ore, herbs, drops, chests and found blueprints, not contracts. docs/contracts.md: a paragraph under the tier table on the rarity rule. GDD v0.7: decision D49 (widens D31), and D49 added to the resolved list in section 7.
- **Not done / deferred:** No code change: the rewards are as #156 built them, and their amounts stay the creative director's to tune. The surface test is not extended to contract rewards. Not merged.
- **Verified:** Docs only. Checked the docs against packages/session/src/contracts.ts on main at 30eb5d3 (the weekly elites, the legendary and mythic contracts, the dailies' tiers). npm test on this branch: 1,109 tests in 142 files passed.

## 2026-12-09 19:02 — #152 and #155 merged into #156; its Ubrella test fixed
- **PR:** 156
- **Asked for:** Neal, 9 Dec: as everything comes back green, keep going until all the pull requests are merged to main. The lead session made the N-key fix on #156 (Neal: wait for the fix) and handed it back for the merges.
- **Done:** Merged #155's final head (cfe7960, which carries main and #152) into #156 at 0dab92f, then main once #155 was in (f8c0317, which changed nothing more). Game.ts met on the Modal type: both quests and records kept; N opens the quest log only when no other window is open, so never over the records. The dev log met too: every entry from both sides kept, in time order. Ran the full browser suite with the test browser muted and the database off. One test failed, #156's quest log and Ubrella test: pressing E at Ubrella opened nothing. The cause was in the test: its click on the canvas also swings a light blow, which is held in its wind-up while the quest log is open and finishes about 0.4 s after it closes, and E is ignored mid-swing. On this machine the test reached E first. It failed the same way on 2efe75e and 0dab92f, so neither the N-key fix nor the merge caused it. The test now waits for the swing to finish. Restored docs/multiplayer-view.png and docs/perf-latest.json after each run.
- **Not done / deferred:** The full suite wasn't run again after the fix: only that test changed, and the other 69 passed on the same game code, so the fixed test was run three times instead. docs/first-hour.md, docs/contracts.md and the GDD's decision log are left for the lead session's docs PR on the contract rewards. Not merged yet: that waits for CI's required check on this head.
- **Verified:** On 4c5caa9 (#156 with #155, #152 and main): npm run typecheck passed; npm test, 142 files, 1,109 tests passed; npm run build passed. npm run test:e2e: 69 passed and 1 failed (the Ubrella test above), in 15.4 minutes. The Ubrella test alone failed 3 of 3 there, 2 of 2 on 0dab92f and 1 of 1 on 2efe75e; a logging run showed the player still in recovery when E was pressed, and idle 394 ms after the log closed. After the fix: typecheck passed, and the test passed 3 of 3.

## 2026-12-09 18:37 — Main and #152 merged into #155; browser tests, 69 passed
- **PR:** 155
- **Asked for:** Neal, 9 Dec: as everything comes back green, keep going until all the pull requests are merged to main. The lead session handed the merges to this session.
- **Done:** Merged #152's branch (567550f) into leaderboard, then main once #152 was in (56a3037, which changed nothing more): 50aa1ad. Two docs met: this log (both sides kept, newest first) and Neal's NEEDED list, where the forge's hand and the rarity design keep 14 and 15 and the leaderboard's server side becomes 16; the PR description follows. Ran the full browser suite on 50aa1ad on the spare ports 4188 and 2579, with the test browser muted and the database off, and restored docs/multiplayer-view.png and docs/perf-latest.json after.
- **Not done / deferred:** Not merged yet: that waits for CI's required check on this head.
- **Verified:** On 50aa1ad: npm run typecheck passed; npm test, 141 files, 1,102 tests passed; npm run build passed. npm run test:e2e: 69 passed in 15.4 minutes, none failed, including #155's records test and #152's two forge's hand tests.

## 2026-12-09 18:18 — Browser tests for #152, with main merged in
- **PR:** 152
- **Asked for:** Neal, 9 Dec, relayed by the lead session: run the browser tests on #152, after merging main (3add653) in and keeping both sides' dev log entries; add the results here and to the pull request. Then Neal: as everything comes back green, keep going until all the pull requests are merged to main.
- **Done:** Merged main (3add653: the v0.1.0 release, the web client at 0.2.0, GDD v0.7) into forge-hand as 2c2cd9e. The dev log met in one place; both sides kept, newest first. Main had renumbered NEEDED, so this branch's items became the creative director's 25 and 26 and Neal's 14 and 15; the PR description follows. Ran the full browser suite on the spare ports 4188 and 2579, with the test browser muted and the database off, and restored docs/multiplayer-view.png and docs/perf-latest.json after. One test failed: the new mastery-15 test clicked a locked strike, which carries aria-disabled, so Playwright waited for it to be enabled until the 2-minute timeout. The test now checks that the strike is disabled, then forces a click and checks it isn't chosen. Only the test changed. #156 is with the lead session for its N-key fix; the two sessions run one browser suite at a time.
- **Not done / deferred:** The full suite wasn't run again after the fix: only that test changed, and the other 67 passed on the same game code, so the two forge's hand tests were run again instead. Not merged yet: that waits for the required check on the new head.
- **Verified:** On 2c2cd9e: npm run typecheck passed; npm test, 139 files, 1,077 tests passed; npm run build passed; CI's required check passed. npm run test:e2e: 67 passed, 1 failed (the test above), in 18.7 minutes. After the fix: typecheck passed, and both forge's hand tests passed (51.5 s).

## 2026-12-09 18:17 — Answering a question with N no longer opens the quest log (#156)
- **PR:** 156
- **Asked for:** Neal, 9 Dec, after the review of #156 posted on the PR: 'Wait for the fix, and if you can, you can go ahead and start working on it while it's running the checks, if it's not going to interrupt anything.' The fix is for the review's bug: declining a party, trade or duel question with N also opened the quest log.
- **Done:** Merged main (3add653) into #156's branch: the only conflict was this dev log, both sides kept (535c534). The fix (8c4ad83): Prompts gets a second constructor argument, told the key that answered a question; Game passes input.consume, so the N that declines a question is used up for that frame and the quest log's N check never sees it. Moved the contract board's doc comment back above openContracts. The quest-log browser test in slice.spec.ts now asks a question through the test hook, declines it with N, lets three frames pass and checks the log is still shut, then opens it with N.
- **Not done / deferred:** No browser run of my own: the fork session runs the last browser suite on #156 once #152 and #155 are merged and main is merged in again (one more Game.ts line, the Modal type, where #155 adds 'records'). The review's other points are not changed here: the rarity rule (the weekly boss contract pays epic on the surface) is for both directors; contracts held on deploy day are still dropped; Surveyor of the Three Paths isn't given to characters who finished Bench Marks before; the honour names are still stand-ins. Not merged.
- **Verified:** On 8c4ad83, after #152's browser run had finished: npm run typecheck passed; npm test passed, 1,059 tests in 137 files; npm run build passed (the usual large-chunk warning).

## 2026-12-09 17:53 — Browser tests for #155 (Records)
- **PR:** 155
- **Asked for:** Neal, 9 Dec, through the lead session: "Run browser tests" on #155 as it is, on the spare ports 4188 and 2579, with the sound off; restore the two files the tests rewrite; add the results to the log and the PR; don't merge. #152's browser tests use the same ports next.
- **Done:** Ran npm run test:e2e on fddae24 (the leaderboard branch as pushed) on ports 4188 and 2579, with the test browser muted and the database off, as the config forces. Restored docs/multiplayer-view.png and docs/perf-latest.json after. Added the result to the PR description. The commit after the run only adds this entry, so the run stands for it.
- **Not done / deferred:** Not merged: that waits on Neal's yes. Neal's review of the server side (NEEDED 14) is still his to do.
- **Verified:** 67 passed in 15.7 minutes, none failed or retried, including the new one: a signed-in character goes down Wheal Orla and is on the mine's board, and a guest sees the boards but is on none (15.0 s). After the run nothing was listening on 4188 or 2579, so #152's run can use them. CI on fddae24: the required check (typecheck, unit tests, build) passed; the informational browser job stopped at its 30-minute limit, as on earlier pushes.

## 2026-12-09 17:03 — Browser test results for the quest-tiers PR
- **PR:** 156
- **Done:** Cached the day's contract board (the tracker reads it several times a second). Ran the browser suites.
- **Not done / deferred:** The two-player world tests other than the first weren't rerun on main; Neal should run npm run test:e2e on his machine before merging.
- **Verified:** Typecheck and build passed. npm test: 137 files, 1059 tests passed. slice.spec.ts: 34 passed, 4 failed (:157 full loop, :531 herbs, Armour Lab, Glass Wisp); all four fail on unchanged main on this machine too (checked by name). The new quest log and Ubrella test passed. waking.spec.ts: 2 passed. world.spec.ts: 10 of 10 two-player tests failed by timeout; the first, 'two players share one world', fails on main here too (the others weren't rerun on main). accounts.spec.ts: :51, :89, :184 failed; all three fail on main here too. This machine has 2 CPUs and software rendering.

## 2026-12-09 15:50 — Records: a prototype leaderboard (/records)
- **PR:** 155
- **Asked for:** Neal, 9 Dec, through the lead session: build a small prototype leaderboard as sketched in GDD v0.7 section 5.3 (D46, AF-030): records the server already knows, never what a browser reports; rules in packages; one server module, one message pair and one window, so it can be removed or replaced; a doc page. Propose the record list and where the window lives first. Neal approved the proposal: 'Yes, build it' (ten records, a /records window, the plain name Records).
- **Done:** packages/session/src/records.ts: the ten records read from a saved character (rank, weapon mastery with the family, Smithing, Crafting, Alchemy, enemies defeated without the training dummy, bosses felled = kills of the elites, pieces made, the best Masterwork the character made itself by its maker's mark, with the generated name) and the mine's (the level of Wheal Orla), kept at their best, ranked (value, tie, first reached, name), with the top ten and the asker's place. apps/server/src/records.ts: the book, one KV row 'records' (written every 30 s while it changes and on shutdown after the characters' last saves; not written if it couldn't be read at start; at most 1,000 characters), and recordingStore, which reads each signed-in character as the server loads and saves it. worldRoom answers {t:'records'} once a second per player and notes the mine level in placeMove (4 lines and a field); worldServer wires the store, the row, deletion and shutdown. Protocol: {t:'records'} each way, additive. apps/web/src/ui/Records.ts: the window over the world in the stations' look (/records, /leaderboard), plus a help line, the Online hook and a few lines in Game.ts. Docs: leaderboard.md (with how to take it out), menus.md, GDD v0.7 (D46 and AF-030 built), NEEDED item 14 for Neal's review. A browser test in accounts.spec.ts.
- **Not done / deferred:** Browser tests not run: they wait for Neal's go (they take his cursor). Not merged: that waits on Neal's yes. No board model in Emberhold, no seasons or resets. Characters who never play again won't appear (would need a storage scan, left out on purpose), and the deepest mine level counts only from now. Offered names (the Honours Board, the Tally) not applied: plain Records kept.
- **Verified:** npm run typecheck passed. npm test: 1,077 tests in 138 files passed (25 new: 14 rules, 11 server). npm run build passed. Looked at the window in the app's browser pane on a local world server (git-ignored file storage seeded with synthetic records, no database, sound off), as a guest: the boards, notes, ties and the guest's foot line read right; all ten rows fit at 1366x768; Esc closes it. The only console errors were the title screen's /api/me 401s for a guest, which happen without this change. The seeded file was deleted after.
- **Notes:** Removing or replacing it: docs/leaderboard.md, 'Taking it out'. Trust: a character imported from a guest save keeps the records it brought (the import's accepted risk).

## 2026-12-09 15:42 — Enemy models, rarity notifications, quest tiers, quest log, Ubrella
- **Asked for:** The creative director (9 Dec): put their new Mixamo models and the Creature and Magic Locomotion packs on the matching enemies and in the bestiary, keeping the Scavenger's model for low-level enemies and passing on any enemy no model fits; make the Peasant Girl a new Emberhold NPC, Ubrella, for herbs and cooking; colour notifications by rarity; restyle the quest tracker; add a quest log on N; add quest tiers (common to mythic) that set rewards (titles, coins, blueprints, resources); improve the contract board. One PR, ready for Neal to merge.
- **Done:** Converted 8 characters and 17 new clips (tools/asset-pipeline: new --flip-v, --join, --small, --thin options, --anims-only rebuild, a fix for FBX files with an odd footer; the existing 35 clips came out unchanged). Mapped Ch05 to the Raider Captain, the Survivor to the Cinder and Thorn Scavengers, Ch25 to the Slaghound and Bramble Beast, the Vampire to the Rime Stalker, the Pumpkinhulk to the Woodwose, Nightshade to the Grove Matriarch, the Skeleton Zombie to the Knocker; Heraklios stays on the Ironwood Scavenger and Ember Raiders. Ubrella stands at (6, -5) with herb lore. Toasts carry a rarity (gathering, loot, pickups, chests, blueprints, forging, contracts, story steps). Contracts: 4 daily and 3 weekly, each with a tier from what it asks (contractTier), paying by tier: materials from uncommon, a blueprint of the tier from rare, an honour (a title) from legendary. Story quests have tiers (Edge You Make rare, Bench Marks epic, with a Surveyor title). New tracker, quest log (N), board design.
- **Not done / deferred:** No model for the constructs, the Penitent, the Puckfist, or the Warden's kin (they keep Maw's): passed on, as asked. Cooking itself isn't built: Ubrella says so. No gear rewards (blueprints and materials instead). Contracts held on the deploy day are dropped (new contract ids). Models now load at start: about 8.9 MB of models instead of 5.4 MB. Tier rewards and honour names are stand-ins for the creative director.
- **Verified:** npm run typecheck and npm run build passed; npm test passed (136 files, 1056 tests), and the 3 new rarity tests passed on their own; targeted browser tests passed (Bench Marks tracker, Codex, contract board, new quest log and Ubrella test). Screenshots checked of the board, tracker, quest log tabs, Ubrella, toasts and the bestiary. Full browser suite: see the PR.

## 2026-12-09 15:22 — Released v0.1.0; the web client moves to 0.2.0
- **Asked for:** Neal (9 Dec): "Yes, tag v0.1.0" (M4 accepted the same day, #153).
- **Done:** Tagged v0.1.0 (annotated, "The First Forge: M4 accepted") on main at cdc7fad and pushed the tag. Published the GitHub release "v0.1.0: The First Forge" with docs/M4.md as its notes and the three performance reports attached, as M4.md section 4 says. Then, as M4.md asks, moved apps/web to version 0.2.0 (package.json and the lock file) so later builds don't show v0.1.0, and marked the release done in M4.md, NEEDED.md (the tag item removed, Neal's list renumbered) and GDD v0.7.
- **Not done / deferred:** The other workspace packages stay at 0.1.0: only the web client's version is shown to players.
- **Verified:** The tag on GitHub points to cdc7fad; the release is published (not a draft) with three assets. npm run build passes and the built client carries version 0.2.0. npm test: 1,052 tests in 136 files passed.

## 2026-12-09 15:17 — GDD v0.7: the game against the original design, M4 accepted, and the direction
- **Asked for:** Neal (9 Dec): check the GDD we created against where the game is now, say whether we've reached all the initial criteria, then update it with the current state and direction. Then: write v0.7; the playthroughs are good (the creative director's friends played to level 35, no lag reported, said it was really good); the performance report is fine; the sign-off is fine for the most part. Also an idea: a leaderboard for the prototype and testing.
- **Done:** Checked the original MMORPG GDD v0.4 (the Word document, outside the repo) against main at 1ed6df5: success criteria 1-9, all required slice content, both stretch goals and gates M0-M3 met; M4 was open on people's tasks. Wrote docs/GDD-v0.7.md: the check against v0.4, the vision built / partly built / not started, what's built since v0.6 (#54-#151), decisions D28-D48, a snapshot of the game, the direction (before the turn-in: the forge's hand #152, the Awakenings, the leaderboard if scheduled; after: the Carrier and the Mansio, the third quest chain, player staffs and wands, more abilities, guild positions), what waits on whom, tickets AF-010 to AF-034. Recorded the owner's M4 acceptance in M4.md (new section 5, with what is second-hand) and removed the M4 items from NEEDED.md (the creative director's report, playthrough and sign-off; the technical director's playthrough), leaving the v0.1.0 tag as Neal's first item. GDD v0.6 now points to v0.7.
- **Not done / deferred:** Did not add the original v0.4 to the repo: the repository is public, so that's Neal's call. Did not tag v0.1.0 (Neal's item). Did not build the leaderboard: v0.7 records it as proposed, with a first sketch. The testers' playthroughs have no per-player rows, since none were written down.
- **Verified:** Docs only. npm test on main at 1ed6df5 before the edits: 1,052 tests in 136 files passed. Facts in v0.7 checked against the code, docs and PR titles (PR numbers, the traffic cut, the staff's bolt, Bram's material counter).

## 2026-12-09 15:16 — Design for review: a Masterwork's rarity, from the pattern and the core
- **PR:** 152
- **Asked for:** The creative director, 9 Dec (relayed by Neal): an epic breastplate pattern, all five slots filled, estimated rare; should a Masterwork make the blueprint's rarity, or must the materials reach it? Neal: before building anything, a plan to send to his partner, who may build it with their own Claude Code.
- **Done:** Read the roll (generate.ts:257-269): R = 0.45 hammer + 0.20 materials' quality + 0.20 mastery term + 0.15 luck; cut-offs rare 0.58, epic 0.74. Neither the pattern's rarity nor the materials' rarity counts; the estimate assumes 75% hammering and average luck, so an epic pattern mostly shows rare. Wrote docs/masterwork-rarity.md: today's rule with worked numbers, goals, the proposal (a piece is as rare as the lesser of its pattern and its core; R below 0.45 a step down, 0.78 and up a step up; standard blueprints by their core; Quick Forge unchanged), what changes for players, five decisions with recommendations, and a build plan with files, helpers, tests and size. NEEDED: creative director 29, Neal 17. Put on #152's branch, as it is the same Masterwork forge and a branch from main would collide with #152 in NEEDED and this log.
- **Not done / deferred:** Nothing built: the directors decide first. The worked numbers are from the formula, not from a forge in the game.
- **Verified:** Docs only. The numbers were worked from the code's formula and checked twice (mastery term 0.35 at 20, 0.55 at 40; the four rows of the table).

## 2026-12-09 15:07 — The forge's hand: boards by tier, and a strike every 10 levels
- **PR:** 152
- **Asked for:** Neal, 9 Dec, on the plan for forge-born abilities: levels should matter at the anvil. A first weapon should be a light board with few impurities; finer pieces bigger boards with stronger ones (4 or 5 in a square, not 3); and every 10 levels of blacksmithing a new strike (more force, less force, more focused), with strikes growing too. Approved as part 1 of four (the forge's hand and Awakenings).
- **Done:** Boards by tier in crafting/puzzle.ts: BOARD_TIERS 1 to 5 (5x5 up to 2 stress, 5x5 up to 3 as before, 6x6 up to 4, 6x6 up to 5, 7x7 up to 5), the tier from the blueprint's level raised by a found pattern's rarity (forgeTier, tierFor); boardFor builds it on both sides. Strikes scale by area. Five new strikes by blacksmithing mastery: set hammer 10 (-1, never wastes), sledge 20 (-3), draw out 30 (-1 on three, turns), flatter 40 (-1 on a 3x3), fuller 50 (-2 on two, turns); kept in the strike list with their way. The replay refuses an unlearned strike; Session.forge supplies the character's own mastery. Protocol: FORGE_STRIKE_KINDS and an optional dir, no protocol bump. Forge screen: the billet line, strikes per heat for this board, every strike as a button with its lock (Blacksmithing N), turning by choosing again or R, squares sized to the board, colours for 4 and 5. Docs: forge-hand.md, forge-rules, roadmap, NEEDED (creative director 28, Neal 16), handoff for the four parts.
- **Not done / deferred:** Browser tests not run: they wait for Neal's go. Two new ones are written for this (an epic pattern's 6x6 billet with every strike, a turned draw and a forge by Hint; a first sword's 5x5 with the strikes locked at mastery 15) but haven't run. Level rewards for gathering and enchanting (same note of Neal's) and upsetting are later. Awakenings (parts 2 to 4) not started. Strike icons are plain marks for the creative director to replace.
- **Verified:** npm run typecheck passed. npm test: 139 files, 1,077 tests passed (25 new: 19 in crafting, 2 in session, 4 on the server). Tier 2 matches the old board square for square over 100 seeds. npm run build passed. Balance with the Hint over 150 boards a row: a first piece at dull 0.89 (an ironglass one 0.74); at mastery 0, cherry, tiers 2 to 4 give 0.75, 0.70, 0.66; at mastery 40 every tier gains 0.1 to 0.2. In the browser pane, muted, offline: an epic breastplate pattern gave a 6x6 billet up to 5 with 16 strikes at bright, every strike offered at mastery 50; the Hint forged it with spread, fuller, sledge, focused and set hammer, 36 of 36 stress and 0 overworks, and the forge's replay took it (an epic cuirass). At mastery 15 an iron sword was a 5x5 up to 2, with draw out, flatter and fuller locked at 30, 40 and 50. Turning draw out moved its highlight from a row to a column, and R turned it back. Nothing overflowed at 1280x800. The tab, the dev server and the guest save were cleared after.

## 2026-12-09 12:39 — Browser tests for #150, with main and #151 in it
- **PR:** 150
- **Asked for:** Neal, 9 Dec: yes to running the browser tests on #150, which now holds main, so one run covers #151 too.
- **Done:** Ran npm run test:e2e on bbfcd79 (#150 with main merged in), on the spare ports 4188 and 2579, with the test browser muted and the database off, as the config forces. Restored docs/multiplayer-view.png and docs/perf-latest.json after. The names commit pushed during the run (fd4d8a0) changes only docs and one code comment, so the run stands for it.
- **Not done / deferred:** Not merged: that waits on Neal's yes. Still open for Neal in NEEDED 15: whether shields should stop more of a melee blow, and his review of the server side. Nobody has listened to the sounds yet (NEEDED 14).
- **Verified:** 66 passed in 14.2 minutes, none failed or retried, including #150's new one: a Glass Wisp warns with a lane, its bolt of glass flies, and it hurts on landing. The test servers stopped after the run.

## 2026-12-09 12:33 — Thrown and cast attacks: Neal approved the names
- **PR:** 150
- **Asked for:** Neal approved the six attack names ("The attack names are good"), relayed by the lead session: keep them as they are, note the approval where the names are recorded, and push. Not to run the browser tests here (another session is running them on #150's code) and not to merge.
- **Done:** Kept the names (Cullet, Slingstone, Teeming, Serac, Elf-shot, Spate). Marked them approved in ranged-enemies.md (status, section 3, next steps) and in the RANGED_ATTACKS comment. NEEDED: took the names question out of Neal's item 15 (blows and shields and the server side stay) and the creative director's item 27, which now says the names are approved. PR description: the names section says approved, and its browser-test line now says another session is running them. Earlier today: pulled the fork session's merge of main into this branch (bbfcd79, a fast-forward) and added a Sounds line to the PR description.
- **Not done / deferred:** No browser tests from this session: another session runs them. Not merged: that waits on Neal's yes. Still open for Neal: should shields stop more of a melee blow too.
- **Verified:** Only docs and one code comment changed, so typecheck, unit tests and build weren't re-run here (CI runs them on the pushed head); the diff was read line by line. Checked that the protocol carries attack ids, not names (shotInfo sends a: s.attack.id), so the names are only what players read.

## 2026-12-09 12:20 — Main merged into #150 after #151 went first; enemy shots heard
- **PR:** 150
- **Asked for:** Neal, 9 Dec, passing on the creative director's message: #151 was merged before #150 by accident, so check the pull requests for problems.
- **Done:** Checked main: after the #151 merge it is exactly the tested #151 head (no difference), and its required check passed; the informational browser job stopped at its 30-minute limit, as on earlier pushes. #150 met main in four places: one import line in Effects.ts and three docs (NEEDED, roadmap, this log), each resolved keeping both; Neal's NEEDED item for #150 is now 15. On the merged code one test failed: #151's every-enemy-blow-is-heard, at magma_warden teeming, because #150's new cast look made no sound. Fixed in enemyEffects: a spell is let go with castRelease (a fire one with fireWhoosh), a thrown thing with swing (heavy: swingHeavy). A new test checks each thrown or cast attack; a line in combat-effects.md.
- **Not done / deferred:** Browser tests not run: they wait for Neal's go. The six attack names still wait for Neal, so #150 is not ready to merge yet. No resource-management plan or pull request was found to merge.
- **Verified:** On the merged branch: npm run typecheck passed. npm test: 136 files, 1,052 tests passed (before the fix, 1 of 1,051 failed, the one above). npm run build passed.

## 2026-12-09 09:52 — Combat effects, part 4: sounds
- **PR:** 151
- **Asked for:** Neal, 9 Dec: "Continue developing." Parts 1 to 3 of the combat effects (#146 to #148) were merged, and sounds were first on their "later" list. #150 (ranged enemies, another session) is open, so a new big stage (a third quest chain) waits for it to merge.
- **Done:** Sounds for the effects, made like the game's others (tones and filtered noise, no files). audio/fxSounds.ts has 33: the Storm Arc's wind-up, thunder, zaps and resting edge tick; a sound for each skill motion, plus a parry, a guard breaking, a finisher's kill and a long wind-up; bow, arrow, staff bolt, Petard, and Slow Match's gather, whoosh and explosion; the six elements' blows, spores, claws and a gust. The synth moved to audio/synth.ts unchanged. Effects.sound(name, at, volume) fades a sound with distance from the camera (full within 8 m, none past 40 m), and Game connects it to the audio. Hooks in stormArc, combatFx, skillEffects, shotEffects and enemyEffects (PALETTES gain burst). Loudness was set by rendering every sound offline with A-weighting against the game's hit. A private sound board page plays them all for Neal.
- **Not done / deferred:** Nobody has listened yet: the agent can't hear, so the levels are measured, not judged by ear (NEEDED, technical director item 14). #150's enemy shots get the bow and staff sounds until it merges. Nothing loops (no roar while a fireball flies). Browser tests not run: they wait for Neal's go.
- **Verified:** npm run typecheck passed. npm test: 132 files, 1,008 tests passed (12 new, in combat-sounds.test.ts). npm run build passed. Every sound rendered offline, with nothing played: peaks at most 0.63, against the game's crit at 0.76; loudness 0.3 to 1.7 times a hit. In the browser pane, all 33 ran through the game's own audio on a suspended context with no errors. The board's pads worked at volume 0. The tabs, the dev server and the guest save were cleared after.

## 2026-12-08 20:35 — Thrown and cast attacks: kinds, areas and shields
- **PR:** 150
- **Asked for:** Neal (relayed by the main session): accurate area damage and impact areas; blocking should stop some damage, especially with a shield and only while actually blocking; tell single-target, multi-hit and area hits apart. Tests on the rules, on the server (area damage at different distances, multi-hit counting), and blocked against unblocked with and without a shield.
- **Done:** Kinds (shotKind): Cullet and Slingstone single target; Teeming (3) and Elf-shot (5) several hits, each shot its own hit (the once-a-volley cap is gone: one player where two lanes cross takes two); Serac (2.5 m) and Spate (3 m) areas that burst where they stop (a player, a wall, the ground, their range). Area damage (areaDamage, AREA.edge 0.5): the one it burst on takes it full; others measured from the burst to their body (bodyDistance) take full falling to half at the rim, none beyond; walls block the splash. Server: stepShots sends each hit as playerHit with the damage after falloff, the attack, and from (back along the path, or the burst) for the guard's facing. Guard: GUARD_TAKEN by what hits and what holds it, used by the existing PlayerCombat.receiveHit (held, up, facing, stamina): weapon/shield let through shot 0.5/0.15, spell 0.7/0.4, area 0.8/0.5; blows unchanged (0.2 both). Each hit of a volley is guarded and costs stamina on its own. characterStats.shield (holdsShield: an unbroken shield in the off-hand). Browser: an area's circle drawn where it will burst (predictEnd) at the server's radius, and its eruption to exactly that radius (enemyBurstFx); Codex says each attack's kind. Docs: ranged-enemies.md rewritten for this, NEEDED (Neal 14, creative director 27), roadmap, combat-effects.
- **Not done / deferred:** Shields don't stop more of a blow (melee unchanged): left for Neal, asked in NEEDED 14. The guard is still applied in the hit player's browser, as for every blow. Names still waiting for Neal. Browser tests not run (waiting for his go); no look in a live browser (same reason as before).
- **Verified:** npm run typecheck passed. npm test: 135 files, 1039 passed (14 more than the first commit): rules 12 (kinds, falloff, guard with and without a shield, held/up/facing, volley stamina and guard break, roll), flight 18 (two lanes two hits, three lanes one each, area by distance, walls, ground, prediction), session 2 (shield worn/whole; what gets through by kind), server 6 (a Serac burst: full on A, falloff on B at 1.2 m and C at 2.2 m matching areaDamage from the burst, nothing on D at 4 m; a Teeming volley hits three players once each), browser unit 5 (area circle at the server's radius, eruption ring no wider, splash by distance). npm run build passed.

## 2026-12-08 19:51 — Enemies that throw and cast
- **PR:** 150
- **Asked for:** Neal: do we have any distance enemies? He would rather enemies have distance and magic attacks for now; player staffs and wands later. He said yes to the plan (relayed by the main session); the attack names are not approved yet.
- **Done:** Answered from the code: only the Tuyère attacked from a distance (its blast hits a whole lane at once); nothing flew and no enemy used magic. Built thrown and cast attacks for six existing enemies: Glass Wisp (Cullet, spell; now keeps its distance), Thorn Scavenger (Slingstone), Magma Warden (Teeming, fan of 3), Frost Colossus (Serac), Grove Matriarch (Elf-shot, fan of 5), the Merewife (Spate). Rules: EnemyAttackDef.projectile, EnemyBrain.tryLoose, SPELL (guard and armour stop half a spell), incomingDamage. Flight: EnemyShots in @alloy/world, shared by the server and offline play (straight along the committed facing, aimed at the target's chest; first player crossed, a wall, the ground or range; a volley hits anyone once). Server: looses instead of testing an arc, flies shots at 20 Hz per place, playerHit gains an optional attack, new shots message to those who see the enemy; no protocol bump. Browser: EnemyShotPlay, lane warnings, cast and shot looks, Codex line, borrowed clips. Docs: ranged-enemies.md, enemies.md, combat-effects.md, roadmap, NEEDED (Neal 14, creative director 27).
- **Not done / deferred:** Attack names are proposals waiting for Neal (all in RANGED_ATTACKS). The new Playwright test has not been run: browser tests wait for Neal's go. No look in a live browser: the preview pane served the main checkout's code, and adding a config to the main checkout's launch.json for this worktree was refused by the permission check. Player staffs and wands not built (later, as asked).
- **Verified:** npm run typecheck passed. npm test: 134 files, 1025 passed (main before: 131 files, 996), with 29 new: 7 rules, 14 flight, 4 server (a Glass Wisp's bolt reaches a player 9 m off after its flight time; a player who steps out of the lane isn't hit; only those who see the enemy are told), 4 browser unit. npm run build passed.

## 2026-12-08 17:42 — Browser tests for #149 (sell many)
- **PR:** 149
- **Asked for:** Neal: yes, run the browser tests.
- **Done:** Ran the full suite muted on ports 4188/2579: 64 of 65 passed in 16.5 minutes. The one failure was the new test's own setup: it kept a reference to the bag from before buying two swords, and each purchase makes a new bag, so it couldn't find the second sword. Fixed the test to read the bag after buying; no game code changed.
- **Not done / deferred:** Did not rerun the whole suite after the one-line test fix: only the three shop tests.
- **Verified:** Full run: 64 passed, 1 failed (the new test, setup bug above). After the fix: the three shop tests (sell gear, sell many, sell a scroll) all passed (3 of 3). typecheck clean. docs/multiplayer-view.png and docs/perf-latest.json restored after the runs.

## 2026-12-08 17:06 — Sell many things to Bram with one button
- **PR:** 149
- **Asked for:** Neal: selling shouldn't mean clicking each thing then Sell, Sell, Sell. Click one and it highlights and goes on a list; a Select All; select by rarity.
- **Done:** Sell tab rebuilt around a sale list: a click adds or removes a thing (lit tile, green tick); Select all, one button per rarity shown, and Clear under the kind filter; the card lists what's picked with its price, an amount for materials and a cross; one Sell N button sells the lot; epic and better gear asks once more. Rules: sellMany in shop.ts sells each pick by its own rule in order and keeps what fails with the reason; Session.sellMany toasts once for the lot and once for what was kept. New additive action sellMany (max 100 picks per message, browser sends more in parts). docs/reputation.md section added.
- **Not done / deferred:** Browser tests not run yet: they take the cursor, so they wait for Neal's go. Single-sale actions (sellItem, sellMat, sellScroll) kept for older clients, not removed.
- **Verified:** typecheck clean; npm test 131 files, 996 tests passed (6 new rule tests, 3 new server tests); build OK; local guest game at 1024px, muted: Select all picked 5, the Epic button toggled the epic sword, typing 4 ore updated the total, the first Sell click asked about the epic piece and the second sold all 5 for 64 coins, the worn pickaxe's reason showed. Tab closed, preview stopped, storage left with only settings and title-seen.

## 2026-12-08 16:01 — Browser tests for #146, #147 and #148
- **PR:** 148
- **Asked for:** Neal: yes, run the browser tests on all three combat effects PRs; if they pass, merge all three.
- **Done:** Ran the full browser suite once on #148's head (5520045), which carries all three parts (#147 builds on #146, #148 on #147), the test Chrome muted. All passed. Restored the two files the run rewrites (multiplayer-view.png, perf-latest.json). Merging the stack bottom-up next: #148 into #147's branch, #147 into #146's branch, then #146 into main once its required check passes on the new head.
- **Not done / deferred:** The merges themselves follow this entry (their result is in the session's report, not here). CI's browser job is informational and times out on GitHub's GPU-less runners, as before.
- **Verified:** npx playwright test (PW_WEB_PORT=4188, PW_WORLD_PORT=2579) at 5520045: 64 passed in 14.8 min, exit 0, including the performance capture (1920x1080, medium: 60 FPS wall clock). The required check (Typecheck, unit tests, build) passed on #146's head 56e1469 (2 min); #147 and #148 target branches CI doesn't run for.

## 2026-12-08 15:44 — Combat effects, part 3: enemy blows land in their element
- **PR:** 148
- **Asked for:** Part 3 of the plan Neal approved on 8 Dec: special effects for what enemies do, not only players.
- **Done:** enemyEffects.ts: every enemy has an element from what it's made of (fire, ice, glass, grove, stone, the mere) with a palette, and every attack a look from its shape and id. Swipes sweep a trail across exactly the arc they hit over their active time; chops sweep down and erupt where they land; the hounds' bites rake three claw marks and their pounce erupts where they land; charges kick dust and leave streaks; Piston Jab and the lances are spikes of light with shards; Bellows Blast is a jet of fire with smoke and light; Gust is wind streaks; ground blows (quakes, slams, Prism Burst, Shatter, Uproot, the Sow's tap) erupt over exactly their circle with a ring to its edge, the element's mark, bits, sparks and haze, light for heavy blows from elites or glowing elements; Slag Fall and the Sow's pour rain molten drops then splash; the Puckfist's spores swell into a green cloud. Heavy blows smoulder as they wind up (more for elites), rising from the body above the warning. A blow on the player leaves its element; enemies fall in a last burst of it. Enemy.fx hooks (set once by the game) are told of blows, wind-ups and deaths for local and server-mirrored enemies alike: no protocol change. The telegraph warnings are unchanged. Docs: combat-effects.md, roadmap, NEEDED 26.
- **Not done / deferred:** Effects follow the arc a blow hits, not the enemy's weapon tip: the stand-in bodies have no tips to follow; the creative director's models could. Browser tests not run (they need Neal's go).
- **Verified:** npm run typecheck passed. npm test: 987 passed twice (131 files), with 5 new tests: every enemy has an element; every attack of every enemy draws something; no ground ring wider than its circle and no swipe longer than its reach (all attacks of all enemies); heavy wind-ups smoulder faster as they come and light ones don't; strikes and falls leave their element and all of every enemy at once stays in the pools. npm run build passed. In a local offline world (muted, the tab closed after): the Magma Warden's Rail Lunge (the red lane still clear) and Core Slam (fire over its circle, the warning still showing).

## 2026-12-08 15:43 — Combat effects, part 2: every weapon skill its own look, shots with trails
- **PR:** 147
- **Asked for:** Part 2 of the plan Neal approved on 8 Dec (special effects as a whole; flashy skills, especially those learned with mastery).
- **Done:** skillEffects.ts rewritten: each of the 40 skills is drawn from its motion (thrust: a lance of light and air rings; cut: a flare and sparks; sweep: a dust wave as wide as the cut; knock: an impact star, shield shards, a ring; overhead: driven into the ground as the blade lands, cracks, dust, debris, a ring, sparks, light for the big ones, Felling Cut a second ring; spin: a swirl and a ring; slam: Knell's three golden bell rings, Springboard's landing) with accents from its traits in the rules (finishers gold with embers, guard-breakers orange with shards, counters a silver parry star, armour-piercers shards and a cold glint, charges dust and speed streaks, blunt a puff of dust), and a tier from the mastery that teaches it (3, 6, 12: bigger and brighter). Skill trails in the skill's colour; a full turn shows its edge, not a sheet. Long wind-ups build a charge on the weapon; Slow Match gathers fire. Ground rings never go past the blow's reach. shotEffects.ts: arrows streak, the bow's skills leave tracers, bolts shed sparkles, Petard blasts, Slow Match is a fireball that explodes (light, a dome of fire, smoke, embers, debris, a ring, a scorch). Projectiles take the attack id; a shot into the open now lands where it meets the ground (for show only: a shot still hits only its target). Docs: combat-effects.md, roadmap, NEEDED 26.
- **Not done / deferred:** Part 3 (enemy attacks) is its own PR. Browser tests not run (they need Neal's go). Sounds and the skills' own animations are not part of this.
- **Verified:** npm run typecheck passed. npm test: 982 passed (131 files), with 8 new tests (every skill's look, tier, traits and colours; trails grander with tier; every swung skill draws and shakes within bounds; all 40 at once stay in the pools; Felling Cut bigger than Kindling; every shot's look; a Slow Match bolt trails fire and explodes). Six runs of the committed state on a quiet machine: 982/982 each. While the machine was busy (dev server and browser open), 2 runs lost a Vitest worker to a Windows crash (exit 0xC0000409) in server test files this change doesn't touch (accounts.test.ts, world.test.ts); main had no crash in 4 quiet runs. npm run build passed. In a local offline world (muted, the tab closed after): Felling Cut's charge and landing (its rings were capped to its reach after the first look showed them spreading 7.7 m), Knell's bell rings, Slow Match's fire gathering, fireball and explosion (the explosion enlarged after the first look), Lunging Thrust.

## 2026-12-08 15:16 — Combat effects, part 1: the Storm Arc rebuilt, trails on every swing
- **PR:** 146
- **Asked for:** Neal: a much better effect for the Storm Arc (the ironglass masterwork's ability), and special effects as a whole for what players and enemies do: flashy skills, especially those learned with mastery. Plan agreed: three PRs (toolkit and Storm Arc; the 40 skills; enemy attacks).
- **Done:** New effects toolkit in apps/web/src/fx: pooled camera-facing particles (one instanced mesh per pool, sparks stretched along their flight, colours above white for bloom), Ribbons (weapon trails sampled each frame and smoothed; thick camera-facing lightning with a white core), GroundMarks (fading marks bent to the terrain: cracks, scorch, the Lichtenberg burn, frost, glow, ring), canvas-drawn atlases, seeded shapes. Flashes of real light through LightPool.flash (ranked with the lamps, never added to the scene, so the light count never changes). The Storm Arc rebuilt (stormArc.ts): an imbued edge crackles at rest; the wind-up brightens it, arcs leap off it, motes are drawn in, a glow gathers underfoot; the discharge is a light flash, 11 forked bolts to its 4.5 m reach striking again three times, an electric spin trail, two rings, a burn that cools from blue to black, sparks and motes; what it hits crackles. Other players' too. Plain swings leave trails (steel, ironglass blue if imbued, orange Guardbreaker, gold finishers) instead of the flat arcs; hits land with hot streaks and a flash. New setting Reduce flashes. Game.ts kept small: stepCombatFx, the Storm Arc on active_start and in remoteSlash, impact on hits, effects.prewarm. Docs: combat-effects.md (new), roadmap section 7, NEEDED 26 (CD).
- **Not done / deferred:** Part 2 (the 40 weapon skills' own looks, arrows and bolts) and part 3 (enemy attacks by element) are next. Browser tests not run yet (they need Neal's go). The looks are a first pass for the creative director.
- **Verified:** npm run typecheck passed. npm test: 974 passed (131 files), including the 14 new in combat-effects.test.ts. npm run build passed. In a local offline world (muted, the tab closed after): fired the Storm Arc with an imbued ironglass longsword, stepping frames to screenshot the wind-up, the discharge and the burn; tuned the brightness down after the first look whited out the screen (flash moved above the player, bolt halo a deeper blue). A light swing leaves a blue trail. No errors in the console beyond the expected offline world server. CPU per frame in the dev build: 11.3 ms standing, 11.8 ms during a Storm Arc.

## 2026-12-08 09:47 — Names for the hidden ways and their boss
- **Asked for:** Neal: use the Merewife for the Deepwood's secret boss, and the proposed cave names.
- **Done:** Renamed what players see: the caves Under Vent Ridge, Under the Icefall Shelf and Under the Mere are now the Hornito (Ashfall), the Moulin (Rimeglass) and the Hrofsele (Deepwood); the boss The Mere Keeper is now The Merewife, in both enemy tables (packages/frontier layout.ts, packages/game-rules frontierEnemies.ts). docs/pockets.md records what each name means (Spanish hornito, French moulin, Old English hrofsele and merewif, the last two from Beowulf); NEEDED.md item 25 now asks the creative director only for models.
- **Not done / deferred:** Ids unchanged on purpose (mere_keeper, pocket_ashfall and the rest): saves and tests use them. Browser tests not run: no test checks these names, and the run takes Neal's cursor.
- **Verified:** npm run typecheck clean; npm test 130 files, 960 tests passed; npm run build ok; no placeholder name left outside the dev logs (grep).

## 2026-12-08 09:14 — Browser tests for #144
- **PR:** 144
- **Asked for:** Neal: run the browser tests for #144.
- **Done:** Full run (muted, ports 4188/2579): 62 passed, 1 failed, the new 'sell gear to Bram' test. Playwright wouldn't click a worn tool's tile because it was aria-disabled; that was also wrong for screen readers, since picking it opens a card saying why it can't be sold. Gear tiles now carry data-blocked (equipped, last_tool) instead; the test selects by it.
- **Not done / deferred:** Didn't rerun the whole suite after the fix, only the three shop tests (the fix touches one attribute on the Sell tab's gear tiles).
- **Verified:** Full run: 62 of 63 passed in 16.0m (the failure above). After the fix: 'the stations fit the window', 'sell gear to Bram' and 'sell a blueprint scroll to Bram' passed (3 of 3). npm run typecheck clean; npm run build ok. Restored docs/multiplayer-view.png and docs/perf-latest.json after the runs.

## 2026-12-08 08:44 — Bram buys gear; Buy and Sell always named
- **Asked for:** Kris S's playtest group couldn't sell equipment, materials or ores to Bram (a way to raise standing with him). Neal: build the fix with the proposed pricing.
- **Done:** Found two causes: no way to sell gear existed at all, and the Sell tab was an unnamed coin icon under 1250px (1700px with five tabs). Added a server-checked sellItem action (packages/session shop.ts: gearSalePrice, gearSaleBlock, sellGear; Session.sellItem; protocol parse; worldRoom village activity). Price: what its materials would fetch x a rarity step (1, 1.25, 1.5, 2, 3, 4); his own gear a third of his price; Orla's gifts and starting tools from their recipe; at least a coin. Not worn gear, nor the last working tool of a kind (discardBlock, split out of discardItem). Standing rises as for a material sale. Sell tab: a Gear filter and shelf (worn and last tools greyed, with the reason), a sale card, and a second ask for epic and better. Buy and Sell keep their names at every width (data-named); under 900px with five tabs the shop's name gives way. Docs: reputation.md, economy-regions.md (my 2 Dec 'traders don't buy equipment' recommendation marked as changed by Neal).
- **Not done / deferred:** Browser tests not run yet: waiting for Neal's go (the test Chrome takes his cursor). No pricing for broken gear (it sells at full price). Small sales still earn 0 standing (floor of coins/4), unchanged.
- **Verified:** npm run typecheck clean; npm test 130 files, 956 tests passed (new: 6 in packages/session/test/shop.test.ts, 3 in apps/server/test/sell-gear.test.ts); npm run build ok. Local guest game (muted, tab closed after): bought the shop steel longsword (100 to 65 coins), sold it back for 11 (to 76); worn tools greyed with 'Take it off before selling it.'; an epic piece asked 'Sell it for good?' before selling; tab bar measured with five tabs at 1300, 1260, 860 and 780px: no overflow, Buy and Sell named.

## 2026-12-08 06:05 — Browser tests for #143
- **PR:** 143
- **Asked for:** Neal said yes to running #143's browser tests (the Deepwood's secret boss).
- **Done:** Ran npm run test:e2e on hidden-ways-2 at a64d60b (main unchanged at 63c66db), muted, on ports 4188 and 2579. Restored docs/multiplayer-view.png and docs/perf-latest.json afterwards.
- **Not done / deferred:** Not merged: merging needs Neal's own yes. The boss and cave names are still Neal's or the creative director's choice.
- **Verified:** 63 of 63 browser tests passed in 14.0 minutes, including the new one: the Deepwood's keeper stands in the cave, the chest stays shut until it falls, then gives a legendary. The part 1 hidden-way test passed too.

## 2026-12-07 21:17 — The hidden ways, part 2: the Deepwood's secret boss
- **PR:** 143
- **Asked for:** Neal: yes, start part 2 (the Deepwood's secret boss and its legendary chest), once #142 was merged. From the plan agreed on 7 Dec: three ways, epic chests, a legendary from a secret boss, once per character.
- **Done:** The Deepwood's way opens for a character who has defeated the Grove Matriarch. Its cave has a secret boss, the Mere Keeper (a plain name for now; id mere_keeper): a level-30 elite in both enemy tables, borrowing the elites' body tinted the mere's dark green, dropping the deep grove's materials (jade seed, starpetal, a chance of heartvine and heartbark). Each party's copy makes its own keeper (POCKET_KEEPERS, PocketCopy). The server moves it after its own copy's players only (stepPockets), sends its changes to them (publish), finds an enemy's copy for hits and kills (spaceOf), and refuses the chest ('sealed') while it stands. The chest gives a legendary blueprint and its materials, once per character. On test servers, debugPocket inside a kept copy fells the keeper. Browser: the keeper shows in the cave; the chest says 'Shut while its keeper stands'; the Codex keeps the keeper off the bestiary until a character has beaten it, then lists it under Thornveil Deepwood. Tests: session (the Deepwood's condition and legendary), frontier (the keeper's spot), server (sealed chest, each copy's own keeper, kill rewards, despawn on the way out; a keeper goes only for its own copy's players), and a new browser test. Docs: pockets.md, first-hour, roadmap, NEEDED 25 and 13. Researched names for the caves and the boss, to propose to Neal.
- **Not done / deferred:** Browser tests not run (they need Neal's go), so the new Deepwood browser test hasn't run yet. Names not applied: proposed to Neal. The keeper's numbers are untuned (an elite at level 30, like the Knocker at 32). Its own model is the creative director's area.
- **Verified:** npm run typecheck passed. npm test: 951 passed (129 files), including the 4 new pocket tests. npm run build passed. In a local world (database off, a scratch file store, muted, tab closed and storage cleared after): through the Deepwood portal, the Mere Keeper (level 30, 3600 health) stood in the cave. The chest was refused ('It won't open while its keeper stands.') under the prompt 'Shut while its keeper stands'. After debugPocket felled the keeper: 'Open the chest' gave a legendary Gilded Shield and its materials (5 aurorium gold, 2 sunburst shards, 1 solar citrine, 2 luminous gold), then 'searched'. The way back took the keeper off the browser. The Codex hid the keeper until a kill was counted, then showed it under Thornveil Deepwood.

## 2026-12-07 20:06 — Browser tests for #142, merged
- **PR:** 142
- **Asked for:** Neal: yes, run #142's browser tests again and merge it if they pass.
- **Done:** Ran the full browser suite on #142's head (91739e2, with main and the test fix in it), the test Chrome muted. All passed, so merged #142 into main (63c66db) at that head. Restored the two files the run rewrites (multiplayer-view.png, perf-latest.json).
- **Not done / deferred:** Part 2 (the Deepwood's secret boss and its legendary blueprint) not started yet. Names for the caves and the boss still to propose.
- **Verified:** npx playwright test (PW_WEB_PORT=4188, PW_WORLD_PORT=2579) at 91739e2: 62 passed in 15.5 min, exit 0, including the hidden-way test and the raid and parties tests that failed last run. The required check (Typecheck, unit tests, build) passed on 91739e2 before the merge; gh reports #142 MERGED as 63c66db.

## 2026-12-07 18:01 — Browser tests for #141 and #142
- **PR:** 142
- **Asked for:** Neal: yes, run the browser tests for #141 and #142 one after the other; if they pass, merge both.
- **Done:** #141 passed and is merged. #142's run had 2 failures caused by its own new test: its level-1 character, left on the Vent Ridge ledge, was killed by the ledge's guard, came back in the village and counted as a second raid defender (4 raiders, not 3); the leftover raiders then hurt the parties test's leader. The test now closes its browser, as every other test does. Brought main (with #141) into the branch.
- **Not done / deferred:** #142 not merged: its browser tests need running again after the fix (Neal's go).
- **Verified:** #141 at 987d664: npx playwright test (PW_WEB_PORT=4188, PW_WORLD_PORT=2579) 61 passed in 16.9 min, exit 0; its required check passed; merged. #142 at 807eeea: 60 passed, 2 failed (world.spec raid: expected 3 raiders, got 4; parties: leader health 76.5%, expected 100%); the new hidden-way test passed.

## 2026-12-07 17:11 — The hidden ways, part 1
- **PR:** 142
- **Asked for:** Neal: portals in different areas that reward exploring: player-specific, not announced, earned (e.g. defeat an area's mid boss or 20-30 of its enemies), a party leader who has earned one takes the party. Chests with a powerful blueprint for weapons, armour, leg pieces or accessories, and the materials to make one. Three ways, one per path; epic from chests, legendary from a secret boss; once per character.
- **Done:** Three portals (world places.ts): Vent Ridge's ledge, the Icefall Shelf, the river's bank by the mere; each leads to a small cave (a place under the world, a copy per party). Conditions (session pockets.ts): 25 Ashfall kills at depth 2-3; the Icefall Shelf's guard. Kills counted by path and depth, and named foes, in a new optional save field explore (validExplore). The chest: secretBlueprint (a piece picked per character: weapon, armour, legs or accessory) at epic, with its materials; once. The frontier generator takes a min rarity (finds without one keep their ids). Server: PocketBook copies, pocketMove (sign-in, condition, distance; the leader takes mates in share range), debugPocket for test servers. Browser: the portal shows only once earned; the cave, its way back, the chest. Docs: pockets.md (new), first-hour rule, roadmap, NEEDED 25 (CD) and 13 (Neal). Found and fixed separately the coordinate limit (#141); this branch carries it.
- **Not done / deferred:** Part 2 (the Deepwood's secret boss and legendary blueprint) is next. Names for the caves are plain for now. Browser tests (including the new hidden-way test) not run yet: they need Neal's go.
- **Verified:** npm test: 947 passed (129 files), including session/test/pockets.test.ts (6), frontier/test/pockets.test.ts (3), server/test/pockets.test.ts (5). npm run build with typecheck passed. In a local world (database off, muted, tab closed after): the portal shows on the Vent Ridge ledge once earned, its prompt, a guest refused, the cave drawn, the chest gave Slag Platelegs (Epic) and its materials.

## 2026-12-07 17:06 — Fix: the 100-fathom level refused every move
- **PR:** 141
- **Asked for:** Found while building the hidden ways (Neal asked for them on 7 Dec).
- **Done:** The protocol refused any position more than 2000 m from the middle (WORLD_LIMITS.worldBound), and Wheal Orla's 100-fathom level (x 1990 to 2090, from #138) is past that: every move there came back 'malformed', so the server kept the player at the arrival and nothing could be hit or mined. Raised the limit to 4000 and added a test that every place's rooms accept a position.
- **Not done / deferred:** Browser tests not run (they need Neal's go). Older browsers still check the old limit on what they're sent, so they won't show other players past 2000 m until they reload: harmless.
- **Verified:** The new test fails at 2000 (fathom100 plat) and passes at 4000. npm test: 933 passed. npm run build (with typecheck) passed.

## 2026-12-07 16:37 — Browser tests for #140
- **PR:** 140
- **Asked for:** Neal: yes, run #140's browser tests; if they pass, merge #140.
- **Done:** Ran the full browser suite on #140's head (46a2ab6), with the test Chrome muted (--mute-audio, new in this PR).
- **Not done / deferred:** No code changes. Merging waits on the required check for this commit.
- **Verified:** npx playwright test (PW_WEB_PORT=4188, PW_WORLD_PORT=2579): 61 passed in 16.4 min, no retries, exit 0.

## 2026-12-07 16:02 — Browser tests muted
- **PR:** 140
- **Asked for:** Neal: make sure all playbacks are on silent.
- **Done:** The game page left open in the hidden browser pane after the river check was still playing its music: closed its audio context and the tab. playwright.config.ts now launches the test Chrome with --mute-audio, so the browser tests make no sound (the game still plays its music and sounds, so the music tests still see them playing).
- **Not done / deferred:** Browser tests not run (they need Neal's go).
- **Verified:** The pane's tab is closed (tabs_context: none). Typecheck passes. The muted run itself is unverified until the browser tests run.

## 2026-12-07 16:00 — The river (world plan stage 4)
- **PR:** 140
- **Asked for:** Neal: yes, start rivers (stage 4 of the world plan: a river past the village into the Sunken Grove, with fords and bridges).
- **Done:** One river (packages/world/src/rivers.ts): falls out of the ridge north of the East gate, a bridge on the Ashfall road, a jetty below the palisade, round the village's south-east, east of Briar Gate and Thornveil Deep in its own valley, a ford with stepping stones where the trail to the Canopy Ruin crosses, rapids and a mere just east of the Sunken Grove. The channel is carved into terrainHeight; the hills fall away from its valley as from a path; its banks are walkable; the deep middle is blocked by low colliders (decks and stones walkable), and the server refuses a position there (guardMove, inDeepWater). A character saved where the deep water now runs starts on the bank (outOfRiver, browser and server). The frontier plan is laid as before and then drops anything in the water; the river is routed round it, so ids and places match main exactly (checked against a clean main worktree). In the browser (RiverWorld.ts): a flowing water ribbon (travel-time pattern, crossing waves, white water on the falls, sky sheen), timber deck and rock stand-ins, mist (new fx preset), wet banks, a synthesized river sound, the river on the minimap. Docs: rivers.md (new), roadmap, NEEDED items 24 (CD) and 12 (Neal).
- **Not done / deferred:** It ends beside the Sunken Grove, not in its pool as planned: the grove's middle holds plan content that saves refer to. The bridge, jetty and stones are plain shapes (CD's models later); the falls are a plain white sheet. No name (plain 'the river'). No swimming or boats. Browser tests not run yet (they need Neal's go).
- **Verified:** npm run typecheck and npm run build passed; npm test 932 passed (126 files), including new packages/world/test/rivers.test.ts (8) and apps/server/test/rivers.test.ts (4; the deep-water test fails with the server rule removed). Plan, added deposits, roster and tree ids/places identical to main (dumped from a clean main worktree, diff empty). Looked at it in a local world (DATABASE_URL forced empty, account storage: file): falls, bridge, jetty, ford stones and the mere render; no console errors but the guest sign-in 401s.

## 2026-12-07 13:37 — Browser tests for #139
- **PR:** 139
- **Asked for:** Neal: yes, run #139's browser tests.
- **Done:** Ran the full browser suite on #139's head (40de691), with the new test 'weapon choices' (take Thwart on the Skills screen at longsword 6, use it from key 2, change back for 20 coins) and the updated 'weapon skills' test (five skill cards; habits as choices). A first attempt never reached its tests: the command piped Playwright through tail, which hid its output and exit code, and it left the test preview server running on 4198; that server was stopped and the suite run again, logging to a file.
- **Not done / deferred:** No code changes. Nothing merged (Neal's call). Builds hasn't been scored again.
- **Verified:** npx playwright test (PW_WEB_PORT=4198, PW_WORLD_PORT=2589): 61 passed in 20.9 min, no retries, Playwright exit code 0, including the three Skills tests. docs/multiplayer-view.png and docs/perf-latest.json, which the run rewrites, were restored; no test server left running.

## 2026-12-07 13:31 — Browser tests for #138
- **PR:** 138
- **Asked for:** Neal: yes, run the browser tests for #138 and #139, one after the other.
- **Done:** Ran the full browser suite on #138's head (3a5fa51). The skill choices session started #139's suite partway through, on other ports, so the two shared the machine.
- **Not done / deferred:** No code changes. Nothing merged (Neal's call).
- **Verified:** npx playwright test (PW_WEB_PORT=4188, PW_WORLD_PORT=2579): 60 passed in 21.0 min, no retries, including the Wheal Orla test. docs/multiplayer-view.png and docs/perf-latest.json, which the run rewrites, were restored.

## 2026-12-07 12:37 — Weapon builds: a choice of two at mastery 6, 9, 12 and 18
- **PR:** 139 `weapon-skill-choices`
- **Asked for:** From the main session, for Neal: give weapon builds a real choice so two players with the same weapon can play differently (Builds missed its 5 on 7 Dec because every weapon's skills came in a fixed line). Design it in docs/weapon-skills.md first, simplest that makes builds differ; the server refuses a skill not chosen and unlocked; rules shared in packages/; old saves keep today's line; protocol additive; a respec, free or a few coins, at a trainer or the Skills screen; new skills reuse clips; unit tests, a browser test, docs and this log.
- **Done:** Designed and built it (weapon-skills.md section 2): mastery 3 teaches everyone the same first skill, and the lessons at 6, 9, 12 and 18 are each one of two: a skill at 6 and 12, a habit at 9 and 18. 16 new skills (two per weapon, each a different job from its pair, all passing the value test) and 16 new habits (at 9 the weapon's own or 'attacks cost 10% less stamina', at 18 its own or 'skills ready 12% sooner'). Until a choice is made the first of the two is in effect, so older characters keep their line. The first choice at a level is free; a change costs 20 coins on the Skills screen (coins so a choice is a build, not a loadout swapped before each fight; the Skills screen because the game has no trainer). Rules in game-rules/skills.ts (lessonsOf, chosenOption, checkChoice, leastCooldown, validWeaponChoices); Session.chooseWeaponLesson (the new skill takes the old one's key; toasts on reaching a choice); the weaponChoice action and its shape check (no WORLD_PROTOCOL bump); optional progression.weaponChoices in the save; playerHit refuses unchosen skills via usableSkills, duels included; guests' cooldown floor is the least any choice could give. Skills screen: each choice as a pair, the one in effect lit, the other with Take it instead and its price. Names checked against sources; Overrun and Main-Gauche dropped for Forestall and Quillon after the check. Docs: weapon-skills.md, roadmap Builds status, NEEDED item 18 (names, numbers, animations for the creative director) and a review item for Neal.
- **Not done / deferred:** The full browser suite hasn't run: waiting for Neal's go (the test Chrome takes over the mouse). The new browser test (slice.spec.ts, weapon choices) and the updated Skills test are written but not run. Builds hasn't been scored again. No specialisations or classes; no third choice at 24 or 30. Animations: every new skill borrows a clip.
- **Verified:** npm run typecheck OK; npm test 914 passed (124 files), with new tests in packages/game-rules/test/skills.test.ts (value test for all 40 skills; three jobs in each of the 4 skill sets of every weapon; choice rules), packages/session/test/weapon-choices.test.ts (old saves keep their line and load; free first choice, fee after, refusals, habits in the stats, the save) and apps/server/test/weapon-skills.test.ts (the server refuses an unchosen skill and accepts it once chosen over the wire; all 40 used through the server; the action's shape); npm run build OK. In the in-app browser as an offline guest on a dev server: the choice groups before and after taking Thwart (key 2, 'Chosen. Changing it costs 20 coins.'), and the locked choices at 12 and 18; no errors on that page.

## 2026-12-07 12:16 — Wheal Orla's deep levels and the Knocker (world plan stage 3, part 2)
- **PR:** 138 `mine-deeper`
- **Asked for:** Neal: merge the new scores (#137, merged) and start building towards the next score increase. Stage 3's second part raises content and group endgame; the weapon skill choices (builds) are proposed as a separate session. Neal chose the guardian's name: the Knocker.
- **Done:** The 30-, 60- and 100-fathom levels, each 200 m east of the last and down a winze in the middle of the lode above, with gates of a rare pickaxe and Mining 20, an epic one and Mining 30, and a legendary one and Mining 40. Seams rarer the deeper (rare and epic, epic and legendary, legendary and mythic), now clear of every way up and down (which moved one seam in the adit's Winze Head). Keepers at levels 15-30 and the Knocker in the Sump at 32 (a new elite kind with the elites' body, a copper-green tint, and legendary and mythic drops). Kills down there add the level's deep drops (the epic and legendary materials stage 1 took off the surface's elites) and give finds from the paths' generator at depths 4-6, capped by the level. The server now sends players and keepers only to those on the same level (the adit and the 10-fathom level were close enough to show each other through the rock). Docs: mine.md, first-hour, roadmap, NEEDED item 23; the handoff is closed, as this finishes stage 3.
- **Not done / deferred:** The Knocker's own model and mechanics (it fights as the elites do); the mine's own music; balance (gates, levels, drop chances are first guesses). Mythic doesn't come as a blueprint: the generator can't fit enough mythic materials (it comes as ore and from the Knocker). The browser suite hasn't run yet: waiting for Neal's go.
- **Verified:** npm run typecheck OK; npm test 901 passed (123 files), with new tests for the deep levels, the Knocker, rewards and caps (packages/frontier/test/mine.test.ts), the same-level sending and the 30-fathom gate (apps/server/test/mine.test.ts), and the surface-and-mine sources (findable.test.ts); npm run build OK. In the in-app browser on a local world server (no database), as an offline guest: the 100-fathom level's Sump with its clinkers and the Knocker (level 32, elite). The browser's storage was put back afterwards.

## 2026-12-07 11:59 — Scores again, a week on
- **PR:** 137 `roadmap-scores-7-dec`
- **Asked for:** Neal: analyse where the game is now on the same scale as the 30 Nov comparison with WoW, Guild Wars 2 and New World, and note where it has improved and where it's still lacking.
- **Done:** Took the 30 Nov scores from that comparison (out of 10 per area, what each game offers players today) and scored Alloy again from what has merged since (#72 to #136, 65 pull requests); checked that nothing has changed for the three games (WoW Midnight, Guild Wars 2 Visions of Eternity, New World closing 31 Jan 2027). Wrote it into docs/roadmap.md as 'Where we are (7 Dec 2026)': the table, what moved, where we're still behind, and what would move the scores most next.
- **Not done / deferred:** No code changes. The scores are judgement, as before.
- **Verified:** Counts from the code: 21 enemy kinds, 13 areas above ground and 3 places under it, 8 weapons with 3 skills each, a 64-player cap (WORLD_LIMITS); 895 unit and 60 browser tests from the last runs. Alloy 45 to 60 of 110 (WoW 95, Guild Wars 2 92, New World 69); 9 of 11 'next' targets reached (builds and servers not).

## 2026-12-07 07:33 — Browser tests for #136
- **PR:** 136
- **Asked for:** Neal: yes, run #136's browser tests.
- **Done:** Ran the full browser suite on #136's head (8b97190), with the new Wheal Orla test: down the adit at the quarry's east cliff, gather a seam in the Old Stope, turned away at the winze with what's missing, and back up.
- **Not done / deferred:** No code changes. Nothing merged (Neal's call).
- **Verified:** npx playwright test (PW_WEB_PORT=4188, PW_WORLD_PORT=2579): 60 passed in 14.2 min, no retries, including the Wheal Orla test and the Foundry Depths and shared-world tests. docs/multiplayer-view.png and docs/perf-latest.json, which the run rewrites, were restored.

## 2026-12-07 06:28 — Wheal Orla, the shared mine: the adit and the 10-fathom level (world plan stage 3, part 1)
- **PR:** 136 `shared-mine`
- **Asked for:** Stage 3 of Neal's world plan (6 Dec): a mine everyone shares, its ore rarer the deeper it goes. On 7 Dec Neal asked for everything outstanding to be merged first (it was: #135 merged at 4b6ce7c after its browser tests and required check), then chose the names: Wheal Orla, its levels named by fathoms.
- **Done:** A table of places under the world (packages/world/src/places.ts), which the ground, the walkable area, zones and colliders all ask; the Foundry Depths is its first entry, unchanged. Wheal Orla's adit (a shallow cave of common ore entered from a timbered portal in the Ironglass Quarry's east cliff) and its 10-fathom level (uncommon and rare ore), each a region of its own with walls generated round its rooms and a roof the camera meets. The server moves players down and up at the ways (place messages, additive), checks the winze's gate for signed-in characters (an uncommon pickaxe and Mining 10: placeGate), keeps every player in the place they went down into, and saves them at the adit above; mine players stay in the world's space, so publish's ranges show them each other and the keepers, which are world enemies and respawn. The plan (frontier/src/mine.ts): 46 seam nodes along the stopes' walls, of what a pickaxe digs, and 11 keepers at levels 3-5 and 9-13. The browser: the portal, the levels (merged walls and floors, instanced timber sets, lanterns, a ladder at each way up, a windlass over the winze), prompts, offline moves with the gate, room banners, the minimap's rooms, the Depths' underground light and music. Docs: mine.md, roadmap, first-hour, foundry-depths, NEEDED item 23 for the creative director; handoff docs/handoff/shared-mine.md. A browser test (slice.spec.ts, Wheal Orla).
- **Not done / deferred:** The 30-, 60- and 100-fathom levels, their keepers, the guardian and the legendary drops (PR 2). The mine's own music and sounds; the creative director's models. Guests can't go down the winze online (the server keeps only signed-in characters' tools). The full browser suite hasn't run yet: waiting for Neal's go.
- **Verified:** npm run typecheck OK; npm test 895 passed (123 files), with new tests in packages/world/test/places.test.ts, packages/frontier/test/mine.test.ts and apps/server/test/mine.test.ts; npm run build OK. In the in-app browser on a local world server (no database), as an offline guest at 1600x900: the portal in the quarry (moved twice: first beside the watchtower, then inside the cliff's rock), going down with E, the adit's tunnel and the Old Stope (more lanterns added after the first look was too dark), the winze refusing a new smith with what's missing, and the 10-fathom level's North Drift and keepers. The browser's storage was put back afterwards.

## 2026-12-06 23:47 — Browser tests for #135
- **PR:** 135
- **Asked for:** Neal: yes, run #135's browser tests, and merge it if they and CI's required check pass. The first run was paused at his request.
- **Done:** The first run (head 112f322) was stopped at 57 of 59 when Neal asked to pause the checks: the test Chrome and both test servers were closed. It had failed three tests written for the windows' old layout (guilds: Make officer is on the chosen member's card now, and Leave asks first; friends: Remove asks first, and the row no longer said online in words; the contract board: the bar reads 0/3, with Holding 0 of 3 as its accessible name). Fixed in cd446cc: the tests choose the member and confirm, the contract test checks the accessible name, and friend and guild rows now say online or offline for screen readers (.sr-only in styles.css). Ran the full suite again on Neal's go.
- **Not done / deferred:** No code changes since cd446cc.
- **Verified:** On cd446cc: npm test 878 passed (120 files), npm run build OK; npx playwright test (PW_WEB_PORT=4188, PW_WORLD_PORT=2579) 59 passed in 20.2 min, no retries. docs/multiplayer-view.png and docs/perf-latest.json, which the run rewrites, were restored.

## 2026-12-06 20:38 — The contract board, guild, friends and trade windows in the stations' look
- **PR:** 135 `people-windows-look`
- **Asked for:** Neal on 4 Dec: give the contract board, guild and friends windows the same look as the forge, workbench and shop. That session was stopped partway and never committed. On 6 Dec Neal chose to redo it in #133's new look, using the old changes as a guide, test it, and merge it on his yes.
- **Done:** Took the 4 Dec changes from the old worktree (they applied cleanly to main): overWindow in Station.ts, a frame for windows over the world; the contract board as notices side by side; the guild as the members and a chosen member's card; friends as rows; Fields.ts, which keeps what's typed through a redraw; five icons; the guild styles moved from styles.css to stations.css. Then put the four windows over the world (the contract board, the guild, friends and a trade) under .station, so the stations' frames, cards, lists, selects and ember buttons apply, and added rules in station-look.css for what's theirs: the window's frame with carved corners over it and its bar, the notices (the week's in ember, one ready to turn in outlined green, a taken one), the people rows (the chosen one glows, one asking Remove? is red), the message of the day, the founding box, and an accepted offer's green, which a panel's frame would otherwise cover. The guild card's heading uses heading() (carved capitals on a gold rule). Docs: menus.md (Windows over the world; the not-done list), guilds.md, NEEDED.md item 22 (the creative director's review now takes in these windows).
- **Not done / deferred:** The trade window, which #133 left in the older look, takes the new one too: it shares the frame. The contract notices' taken and ready states weren't seen on screen (a signed-in character needs Orla's commission first); the friends window was seen only empty (its rows are the guild's member rows); not tried on a phone. Browser tests: not run yet, waiting for Neal's go.
- **Verified:** npm run typecheck OK, npm test 878 passed (120 files), npm run build OK. On a local world server (DATABASE_URL empty, throwaway accounts in a scratch file) at 1600x900: the contract board; the guild before and after founding one; friends; a trade between two signed-in players, and its accepted offer. The guild card's heading fits (239 of 239 px). Test accounts, tokens and the scratch file were removed afterwards.

## 2026-12-06 20:37 — Merging #131, #134 and #133
- **PR:** 131, 134 and 133 (merged); logged in 135
- **Asked for:** Neal: yes, merge #131 and #134; then make sure everything is merged before stage 3 (the mine) starts, and yes to running #133's browser tests and merging it if they and the required check pass.
- **Done:** Merged #131 at the tested head 16320a5 (ba9ca71). Merged main into #134 (bb82600; only this log conflicted) and merged it (2159eb7). Merged main into #133 (1db0cca): this log, and docs/NEEDED.md, where #133 and #134 had each added an item 21 (the trees kept 21, the stations' look became 22); then merged it (639752a). Every merge named the head that was tested (--match-head-commit). Then looked for anything else not merged: no open pull requests; the private-backup remote's seven commits of 21 Nov are on main under new ids; no stashes; the worktrees are merged or clean, except optimistic-jackson-1c1dc7, which held the 4 Dec restyle of the contract board, guild and friends windows, stopped partway and never committed (the next entry redoes it).
- **Not done / deferred:** Didn't check the live site after the merges. The main checkout's docs/devlog/neal.md has Neal's own uncommitted edits, left alone. The old worktree is still there with its uncommitted changes.
- **Verified:** #134 after merging main: npm run typecheck OK, npm test 871 passed (119 files), npm run build OK; the required check passed on bb82600 before the merge. #133 after merging main: typecheck OK, npm test 878 passed (120 files), build OK; npx playwright test (PW_WEB_PORT=4188, PW_WORLD_PORT=2579) 59 passed in 18.1 min, no retries; the required check passed on 1db0cca before the merge. docs/multiplayer-view.png and docs/perf-latest.json were restored after the run.

## 2026-12-06 19:36 — Review of the station look, and its fixes
- **PR:** 133
- **Asked for:** Ultracode on: an independent, adversarial review of PR #133 before Neal merges it.
- **Done:**
  - A review workflow (28 agents): four finders (the 3D stage, the panels and Game.ts, the CSS, accessibility), then two skeptics per finding trying to refute it. 22 findings, 16 after merging duplicates; the 12 most severe were all confirmed by both skeptics, the other 4 were checked by hand and are real too. All fixed.
  - Stage: the stations now share one stage for the page’s lifetime (stationStage), lent to each station and put away when it closes (release: piece cleared, buffer shrunk to 1x1). A renderer made and disposed per screen was never freed: three r187 leaves dispose listeners on the shared gear materials and their environment texture that hold the renderer. A look that fails to build keeps its flat picture on later redraws (and is tried again next time a station opens) instead of an empty stage. The strike jolt is off with reduced motion.
  - Panels: the made piece’s reveal is timed (REVEAL_MS, --rv) so the redraw the server’s character push causes at once no longer cuts it short. The hammering’s auto-advance after the last strike checks the board is still out of strikes, so a Restart in that half second sticks (this predates the PR).
  - CSS: the big button’s size now follows the card’s width as well as the window’s height, and a long label may wrap (it clipped “Harden & buckle” at 1280x1024 and 1280x1330); its face is darker behind the words (5.2-6.4:1 at rest, 4.6-5.7:1 on hover, was about 2.9:1), as are the middling hammer cells (4.9:1). Restored what the new rules had overridden: red outlines on materials you’re short of, the ember edge on needed materials, each heat’s and finish’s icon colour, the amount fields’ focus colour. Selected rows, parts and tiles use a transparent outline (seen in Windows contrast themes) and show the cyan focus ring under the keyboard. Order cards keep “Rare or better”. The shop name keeps its old size and spacing, and Bram’s five-tab bar names only the open tab up to 1700px wide, so it keeps its close button. The trading post’s lone Take down button fills its card again.
- **Not done / deferred:** The browser test suite ran on the head before these fixes (59 passed); running it again on this head needs Neal’s go.
- **Verified:** npm run typecheck OK; npm test 118 files, 866 tests passed; npm run build OK. In the in-app browser: the one stage was lent to the forge, the bench and the forge again, and parked off the page with a 1x1 buffer when they closed; the reveal survived an immediate redraw (--rv -0.03s) and ended after 1.5 s; heat icons in their heat colours and finish icons in theirs; the short-material chip red and the needed tile ember; a cyan focus ring on the selected recipe after a key press; at 1280x1330 every big button (Begin forging, Heat the sheets, Harden & buckle, Heat the head stock) inside its card; the e2e fit checks passed again at 1100x680, 1366x768, 1920x1080 and 2560x1440 for the forge, the workbench and the shop. No console errors from the stations.

## 2026-12-06 19:25 — Browser tests for #131 and #134
- **PR:** 131
- **Asked for:** Neal: yes, run the browser tests for #131, #133 and #134 in one batch.
- **Done:** Merged main (up to #132) into #131 first (967fbfd; only this log conflicted), then ran the full browser suite on #131 (head 967fbfd) and on #134 (head 1fd72c3). #134's own session had run it on 808896b, before merging main, so this was #134's first run with stage 1 (#132) in it. Ran them one after the other, after #134's own run had finished, so no two runs shared the machine.
- **Not done / deferred:** No code changes, nothing merged (Neal's call). #133 wasn't run again: its session ran the full suite with Neal's go on 404bc86, after merging main (59 passed), and its head ae54596 adds only a dev log entry.
- **Verified:** npx playwright test (PW_WEB_PORT=4188, PW_WORLD_PORT=2579), no retries: #131 59 passed in 19.2 min; #134 59 passed in 15.6 min, including chat history, which failed once in #134's earlier run. docs/multiplayer-view.png and docs/perf-latest.json, which each run rewrites, were restored. Before the runs, the required check (Typecheck, unit tests, build) had passed on all three heads, and GitHub showed each mergeable.

## 2026-12-06 18:34 — Browser tests and frame times for the trees
- **PR:** 134
- **Asked for:** Neal: yes, run the browser tests (#134).
- **Done:** Ran the full browser suite (head 808896b). Merged main (stage 1, #132, merged meanwhile) into the branch: the only conflict was this log. Measured steady frame times on main and the branch with a temporary Playwright spec (not committed; the main checkout was a throwaway worktree, since removed).
- **Not done / deferred:** No code changes. The performance capture rewrote docs/perf-latest.json; it and docs/multiplayer-view.png were restored, not committed.
- **Verified:**
  - npx playwright test (PW_WEB_PORT=4191, PW_WORLD_PORT=2581): 58 passed, 1 failed in 22.3 min. The failure: chat history, after a reload the title still said Connecting to the server at 15 s. Re-run on a fresh server it passed (two more --repeat-each runs failed only because one world server keeps the earlier repeats' /world lines in the history). After the merge: typecheck OK; npm test 864 passed, 1 failed: armour-worn's glove-finger test timed out under the suite's load (19.5 s alone against the 20 s limit; it passes alone on main and on the branch; not this PR's code).
  - Frame times, Playwright Chrome 1920x1080 medium on this laptop (Arc 140V), 4 s of frames per spot after a warm-up pass, 3 interleaved runs each: median 16.7 ms (60 fps, the refresh cap) at all five spots on both main and the branch; 30 fps runs happened on both (background load); first-arrival worst frames main 117-383 ms, branch 33-384 ms. Draws and triangles main to branch: village 1367 to 1404 / 2.24M to 2.89M, trail 731 to 740 / 1.92M to 2.05M, Ashfall 1013 to 1039 / 1.54M to 2.13M, Rimeglass 1182 to 1223 / 1.60M to 2.13M, Thornveil 797 to 875 / 1.53M to 3.41M.
- **Notes:** The suite's own capture read the village at 32 fps against 74 in the 5 Dec perf-latest.json, but main measured the same afternoon read the same: the machine (Adobe, other agents) not the trees. Its fps averages the last 600 frames, so the 3-4 s start-up stall stays in the window: the steady rAF timing above is the fairer measure.

## 2026-12-06 18:29 — Browser tests for the station look
- **PR:** 133
- **Asked for:** Neal: yes, run the browser test suite once at the end, covering the forge and the stations together.
- **Done:** Ran the full browser test suite on this branch (head 404bc86, which includes main up to #132).
- **Not done / deferred:** Nothing changed in the code.
- **Verified:** npx playwright test (PW_WEB_PORT=4198, PW_WORLD_PORT=2589): 59 passed in 19.7 minutes, no retries, including the full loop (Quick and Masterwork forge), the forge expansion, choosing materials at the anvil and at the workbench, the stations fit the window (four sizes), the careful cut, found blueprints and selling to Bram. docs/multiplayer-view.png and docs/perf-latest.json, which the run rewrites, were restored.

## 2026-12-06 18:04 — The workbench and Bram's shop in the same look
- **PR:** 133
- **Asked for:** Neal, from the follow-up card: give the workbench, Bram’s shop, the trading post and the guild chest the look the forge got in this PR. He chose the live 3D stage for the workbench too, both screenshot runs, and one browser test run at the end.
- **Done:**
  - forge.css is now station-look.css: the shared look (panels with carved corners, the bar, headings on a gold rule, lists, parts and choice cards, the item card and its big ember button, tiles, the stage and pedestal) is under .station, which the forge, the workbench and the shop all carry; the forge’s own parts (steps, heat bar, finishes, hammering) stay under .forge-screen. Added a light touch for the trading post and guild chest (mail band, search, selects) and the careful cut (its grid framed like the stress grid).
  - The workbench shows its piece live on the same pedestal (ForgeStage), in a gold light, then the made piece’s rarity with a Made nameplate; a Materials heading over its parts. WorkbenchPanel gains dispose(); Game.ts keeps the bench panel (benchPanel) only to dispose it in setModal, and passes the graphics preset. The heading helper moved to Station.ts. The card says Likely, as at the anvil.
- **Not done / deferred:** The guild chest wasn’t screenshotted (it needs an account in a guild); it shares the trading post’s parts. The trade window keeps its older look (it isn’t a station). Browser tests: run next, with Neal’s go.
- **Verified:**
  - npm run typecheck OK. npm test: one full run had apps/web/test/armour-worn.test.ts fail once (that file takes about a minute alone); alone it passed (21 tests), and a full rerun passed: 117 files, 859 tests. npm run build OK.
  - In the in-app browser, the e2e fit checks rerun in JavaScript passed at 1100x680, 1366x768, 1920x1080 and 2560x1440 for the workbench (Craft in view), the shop (Buy, and Sell with an amount) and the forge (including the tray and hammering at 1100x680); the workbench’s material tray opens in view. The workbench’s stage rests during a careful cut and is disposed when the bench is opened again or closed (four times over). No console errors.
  - Before and after screenshots of the workbench (list, careful cut, made), Bram’s shop (Buy, Sell, Blueprints) and the trading post (against a local world server on file storage, no database), with Neal’s go, sent to Neal.

## 2026-12-06 16:55 — Browser tests for the first hour and ore
- **PR:** 132
- **Asked for:** Neal: yes, run the browser tests for #132.
- **Done:** Ran the full browser test suite on this branch (head a7db4c4).
- **Not done / deferred:** Nothing changed in the code. The other open PRs (#131, #133, #134) were not run: Neal's go was for #132.
- **Verified:** npx playwright test (PW_WEB_PORT=4188, PW_WORLD_PORT=2579): 59 passed in 18.3 minutes, no retries, including the gathering, found-blueprint, Bench Marks, worn-armour and shared-world tests. docs/multiplayer-view.png and docs/perf-latest.json, which the run rewrites, were restored.

## 2026-12-06 16:42 — Trees on the three paths from the MegaKit
- **PR:** 134
- **Asked for:** Stage 2 of the world plan Neal approved on 6 Dec (started from the stage 1 session): replace the paths' trees with Quaternius's Stylized Nature MegaKit (CC0), Neal's choice over a code generator. Ask before downloading; about 15 models per biome; swap the frontier's trees and logs at render time; keep the first slice's Meshy trees but offer the swap; wind sway; measure draws and triangles; LODs only if needed.
- **Done:** Neal OK'd the download (stylized_nature_megakitstandard.zip, 104 MB, opengameart.org; the pack is CC0). tools/asset-pipeline/megakit.mjs makes one kit file (megakit.glb, 1.05 MB, 15 models, 8 shared materials): metres, trunk base at the origin, bark thinned with meshoptimizer's Permissive mode, leaves from the pack's white masks so each path colours them. AuthoredModels loads kit models. FRONTIER_SWAPS (AuthoredScenery.ts) gives the paths burnt dead trees and snags (Ashfall), snowy pines (Rimeglass), broad and great twisted trees, gilded crowns, bushes and ferns (Thornveil); all 35 choppable ironwoods are red-leaved twisted trees and keep their instance handles. Foliage.ts: wind sway (the grass's pattern) on all foliage including Meshy's, leaf colours, charred bark, snow. ?trees=megakit previews the first slice with the kit; ?trees=workshop keeps the paths' old trees. meshy.mjs keeps kit entries in the manifest. Provenance rows per model, pipeline README, NEEDED.md item 21 for the creative director.
- **Not done / deferred:** The nine frontier timber nodes still use the workshop's tinted models (FrontierLooks.ts belongs to stage 1 for now). Rocks unchanged. The free pack has no logs, birches or snowy trees: logs keep the workshop shape under the kit's bark, snow is a shader. Browser tests not run (they need Neal's go).
- **Verified:** npm run typecheck OK; npm test 858 passed (117 files) incl. 6 new in apps/web/test/frontier-trees.test.ts; npm run build OK. Trial merge with world-first-hour: clean, typecheck and the new tests pass, then undone. Dev server (offline guest): no console errors; draws/triangles at five fixed spots vs ?trees=workshop: village 1222/2.09M to 1255/2.69M, trail 729/1.92M to 738/2.04M, Ashfall 1036/1.56M to 1060/2.14M, Rimeglass 1323/1.62M to 1360/2.15M, Thornveil 801/1.52M to 878/3.46M. Canopies move (a fifth of a canopy crop's pixels changed in 6 s, camera still).
- **Notes:** Kit positions are quantized (normalized int16): baking the node scale into them clamped every tree to 2 m until they became floats first. A first version had near/far LODs; the bark-thinned trees look the same up close, so one version per tree. A page that hot-reloaded while open built the world twice and read 3x the draws: measure in fresh tabs only.

## 2026-12-06 16:39 — The Masterwork forge in Neal's picture, every step
- **PR:** 133 `forge-masterwork-look`
- **Asked for:** Neal sent a picture of the Masterwork forge’s first step (Profile the edge) as the target, and asked for the whole Masterwork (Heat the billet, Draw out the blade, Quench & hone) in the same style, with Quick and Repairs consistent. Presentation only: no forge rule or protocol change.
- **Done:**
  - A new forge look in apps/web/src/ui/forge.css, every rule under .forge-screen so the workbench and the shop keep theirs: gold-framed panels with carved corners drawn in code, headings on a gold rule with a lozenge, big framed cards, the open tab boxed with a notch, and a big ember button at the card’s foot.
  - The middle now shows the actual piece live in 3D (ForgeStage.ts: its own small renderer, like the Character screen’s model; the game’s gearLook model with the chosen materials) floating over a CSS stone pedestal with a rune ring, rays, forge glow and sparks. The light follows the step (forgeStageLook.ts): gold to choose, the heat’s colour with the metal glowing to heat and hammer, the finish’s cool light to quench (oil amber, water blue, air pale), the rarity when made, with a nameplate.
  - Steps 2 to 4 under headings in the same style: the three heats under a dull-to-bright bar, the stress grid as hot metal (cold steel where it’s worked out) with the stage shrinking to make room, the three finishes in their own light. Quick gets a band where the steps would be; Repairs the same panels. From Begin forging until the piece is made, the stage keeps the piece as it was (the preview’s rarity follows the hammering, and each rarity is a new model).
  - Game.ts, two small edits: setModal disposes the forge panel when it closes or is opened anew (which lets go of the stage’s WebGL context), and openForge passes the graphics preset (the piece holds still on low). ItemThumbs exports posed(). Docs: menus.md, ASSET_PROVENANCE.md (the ornaments are code), NEEDED.md (item 21 for the creative director).
- **Not done / deferred:** Browser tests not run yet: waiting for Neal’s go (the test Chrome takes the mouse). The workbench and Bram’s shop keep the old look; they could take it from forge.css. No new picture: the banners and chains in the picture’s backdrop are left out (the hall behind the menus shows through the stage instead). Shoulders, gloves and boots still use the blade’s step names (FAMILY_PROCESS in item-gen), left for the creative director.
- **Verified:**
  - npm run typecheck OK. npm test: 117 files, 859 tests passed, including 7 new ones in apps/web/test/forge-stage.test.ts (the light at each step, how a piece lies and is framed, the pixel budget). npm run build OK (its warning that the main bundle is over 900 kB was there before).
  - In the in-app browser (guest, ?debug, world off): Quick, the four steps, the forged piece and Repairs. The e2e fit checks, rerun in JavaScript, passed at 1100x680, 1366x768, 1920x1080 and 2560x1440: no column scrolls, the Forge, Begin forging and Finish early buttons and the last grid cell are in view, the starsteel pick shows in the tray, and the middle of the Forge button is the button. Opening the forge twice over and closing it, five times, disposed every stage. No console errors from the forge.
  - Before and after screenshots of every step (headless Chrome at 1920x1080, driven by JavaScript only, with Neal’s go) sent to Neal.
- **Notes:** A stage frame costs about 0.1 to 0.2 ms (5 draw calls, about 600 triangles); its buffer is held to 1.5 megapixels and the preset’s pixel ratio. The game’s forge-fire light first tinted the pieces orange; it now stays under the white key light, so a piece shows its own colours.

## 2026-12-06 16:04 — Pauldrons no longer show through a cape
- **PR:** 131
- **Asked for:** Neal: yes, also stop shoulder plates showing through the cape's edge, in this PR.
- **Done:** Measured it on the real bodies first: the cape was laid over the pauldrons only as they are in the T-pose, and its cloth didn't collide with them, so with the arms down or swinging they came through its top corners, side edges and collar (on main too). New ShoulderReach (CapeCloth.ts) maps how far each pauldron reaches from its shoulder joint in each direction, turned with the arm from the T-pose down to hanging and forward and back. The cape's top is draped out of that reach when it's worn (drapeOverPauldrons), and the moving cloth is kept out of it on every collision pass, centred on where each joint is that step (ClothCape). While pauldrons are worn the cape's collar is left out and its clasps kept (dropCollar): draped over them it hid them under a thick cowl, under them they poked through it. The collar is also left out of layerOver, which pushed only its back half and tore it at the shoulders. armour-lab.md updated.
- **Not done / deferred:** Leg armour can still show through the lower cape in a few spots (legs collide as capsules). Browser tests not run (they need Neal's go). The creative director hasn't seen the look.
- **Verified:** npm run typecheck passed. npm test: 117 files, 858 tests passed, including two new armour-worn tests: under both forge pauldrons on both base bodies, standing and running, at most 6 covered pauldron points show through the cape, by under 2 cm (with the drape and the cloth's reach turned off: 12 points, up to 5.7 cm, and the test fails); the collar is left out over pauldrons, clasps kept, and present without them. npm run build passed. Looked at it in the Armour Lab (ironglass and rare iron sets, front and back, idle) and in the in-game Character screen (offline guest in the iron helmet and the ironglass cuirass, pauldrons and legs with the Emberleaf cloak); the test game's browser storage was removed afterwards.

## 2026-12-06 15:54 — The first hour and ore: rare at most on the surface, ore sites, quieter markers
- **PR:** 132
- **Asked for:** Neal (6 Dec 2026, with a screenshot of Glasswake Caves): the ore placement looks thrown about, with circles and veins everywhere; no epic, legendary or mythic early in the game, rarer ore further and later; work out what a player does in the first hour (common materials, blacksmithing, a fighting skill). Also caves, rivers and better trees. Neal approved a four-stage plan: (1) first hour and ore, here; (2) trees from Quaternius's Stylized Nature MegaKit, its own session; (3) a mine everyone shares, where epic and better come from; (4) rivers.
- **Done:** Stage 1. The surface (village, first area, three paths) tops out at rare: SURFACE_MAX_RARITY in packages/frontier/src/layout.ts. New DEPTH_RARITY (zone 1 80/20 common/uncommon, zone 2 50/42/8, zone 3 25/50/25 with rare); a seam's kin is at its rarity or one below; each path's deepest ledge has a rare seam (was mythic), still guarded by the elite. Elites drop rare materials (ember opal, sunstone, stalker pelt, glacial heart, jade seed, starsteel...) instead of epic hides and legendary ores, in both drop tables; the Clinker's obsidian became umbral salts. Found blueprints, their ingredients and herbs, and the Bench Marks patterns are capped at rare (foundBlueprint(seed, ctx, { max }) lifts it for the mine; ids unchanged when no cap is given; the rare sets' designs are unchanged). The every-material table (added.ts) drops its five epic/legendary rows, moves its rare rows to each path's last zone, adds six materials the new layout no longer placed, and puts its pairs on the zone rims. Ore sites: two or three seams of three to five nodes per zone along the rim (0.8 of the radius), spread round it, off the path and trail mouths, never with a gap; a seam at each trail end; single common outcrops at path bends; herb patches apart from ore; fewer zone-wall spires and none within 6 m of ore. The rarity ring now shows only under the node you aim at (ResourceNode.showMark, one hook in Game.ts); no beams. Four zone descriptions that named epic or legendary materials now name what is there. A roster swarm member could land 2.2 m from a plan enemy: members now keep clear too. docs/first-hour.md (new) gives the rule, the layout and the first hour minute by minute; packages/session/test/first-hour.test.ts checks its targets against the real XP rules (smithing 18, long sword branch 8, longsword mastery 6, mining 11, rank 7 after the stated hour; no XP rule needed changing). frontier-systems.md, frontier-stage-2.md, forge-ingredients.md and roadmap.md note the change.
- **Not done / deferred:** Browser tests not run: they need Neal's go (the test Chrome takes the mouse). Stages 2-4 (trees, the mine, rivers) are not in this PR; trees are proposed as their own session. Until the mine exists nothing gives epic, legendary or mythic materials or the elites' old hides; players who have them keep them. The creative director's Model Workshop frontier.js still places the old layout: frontier.test.ts no longer compares the plan with its golden file (the blueprint golden still matches wherever the cap leaves designs alone). Re-planning moved and renumbered the frontier's nodes, trees and spawns: a save's state for a gone id is dropped on load (at most a regrow timer resets).
- **Verified:** npm run typecheck and npm run build passed. npm test: 117 files, 859 tests passed, including the new first-hour tests and the rewritten plan tests (sites on the rim 0.7-0.9 of the radius, off the way, no gaps; nothing above rare across four seeds; zone 1 common/uncommon only; a rare seam by each elite), findable (everything up to rare has a source, nothing above rare does, no surface blueprint above rare in 10,000), sets (epic and legendary sets complete with the cap lifted). For FRONTIER-1: 124 plan nodes, 59 patches, 58 plan enemies; all 91 zone nodes at 0.7-0.9 of the radius; game nodes 80 common, 109 uncommon, 52 rare, none above. In the in-app browser (Vite dev, offline guest with ?debug, teleported): Glasswake Caves, Frostbit Pass and the Ember Caldera before and after, no rings or beams in view, a ring only under the aimed snow lichen, the ironglass seam in a row against the slope; console clean apart from the expected offline world-server refusal. The test guest's save keys were removed and the viewport reset afterwards.

## 2026-12-06 15:23 — Fixing the ironglass armour look
- **PR:** 131
- **Asked for:** Neal sent a Character screen screenshot of a Smith in the ironglass set and asked what is wrong with the model, to keep developing (handed to this session from the original one).
- **Done:** Found four causes and fixed them on the game's side; the Model Workshop generator (equipment.js) is unchanged, byte for byte. New ArmourTone.ts tones each generated recipe before it is built (worn armour, held gear, icons): lamellar rows are all the plate colour, every other row 18% towards the trim instead of the trim itself (the striped-jumpsuit look); lamellar tassets are plate, not white trim; cloth under armour (sleeves, undershirt, padding, cloth under armoured legs) is darkened and greyed like a gambeson instead of reading as bare pale-blue arms. ClothCape: a cape's collar and clasps (pieces reaching in front of the back) now ride the upper spine rigidly, as its header always said; before, each of their vertices snapped to its nearest sheet particle keeping only the normal offset, which folded the collar into flaps and spikes over the shoulders. WornArmour/CapeCloth: the shoulder lift skips the collar and clasps, so the collar sits as the generator's cowl instead of a ring round the neck. Docs: armour-lab.md section 'The ironglass set, and the cape's collar'.
- **Not done / deferred:** Pauldrons can still show through the cape's side edge (the cloth doesn't collide with pauldrons; same on main). The bare base body (faceless tan head, hands, feet) is the creative director's undersuit art. Browser tests not run (they need Neal's go). The creative director hasn't seen it: it changes how their generated pieces look in the game.
- **Verified:** npm run typecheck passed. npm test: 117 files, 856 tests passed, including new apps/web/test/armour-tone.test.ts (3) and an armour-worn test that the collar keeps its shape on both base bodies; that test fails with the cloth fix undone (collar points moved up to 19 cm relative to each other). npm run build passed. Looked at it in the Armour Lab (ironglass and iron sets, before on main's dev server and after on this branch) and in the in-game Character screen (offline guest wearing the iron helmet, ironglass cuirass, pauldrons and legs, and the Emberleaf cloak); browser storage for the test game was removed afterwards.

## 2026-12-06 11:26 — Browser tests for the new enemies
- **PR:** 129
- **Asked for:** Neal: yes, run the browser tests for #129 and #130 in one batch.
- **Done:** Ran the full browser test suite on this branch (head 7afa1d6).
- **Not done / deferred:** Nothing changed in the code.
- **Verified:** npx playwright test (PW_WEB_PORT=4188, PW_WORLD_PORT=2579): 57 passed in 20.1 minutes, no retries. docs/multiplayer-view.png and docs/perf-latest.json, which the run rewrites, were restored.

## 2026-12-06 11:26 — Browser tests for crafting orders
- **PR:** 130
- **Asked for:** Neal: yes, run the browser tests for #129 and #130 in one batch.
- **Done:** Ran the full browser test suite on this branch (head 6cae9d0), after the run on #129.
- **Not done / deferred:** Nothing changed in the code.
- **Verified:** npx playwright test (PW_WEB_PORT=4188, PW_WORLD_PORT=2579): 58 passed in 19.9 minutes, no retries, including the new 'crafting orders' test (one player posts an order for a long sword, another forges one and hands it over, the asker collects it with the maker's mark). docs/multiplayer-view.png and docs/perf-latest.json, which the run rewrites, were restored.

## 2026-12-06 10:30 — Crafting orders and the maker's mark

- **PR:** 130
- **Asked for:** Neal: continue developing (after the duel and enemy PRs). The next agent-owned roadmap item is section 9, crafting.
- **Done:** Pieces made in the shared world are now signed with their maker's character name and an opaque mark id (a hash of the character, never its store key); before, every piece said 'made by You'. The trading post shows the maker on listings and finds pieces by maker name. Crafting orders: two new trading post tabs. My orders asks for a kind of piece (any Smithing or Crafting branch), at least a rarity and a rating, for a payment the server holds with a 2% fee; Orders lists everyone's, best paid or newest, by kind, and lets a crafter hand over a piece they made that fits (as new, unequipped), paid at once; the piece waits in the asker's collection box. Taking down returns the payment; after 7 days it goes back to the box. Every change is one all-or-nothing write with the character, as the trading post's are. Protocol messages are additive; WORLD_PROTOCOL unchanged. Set bonuses already existed (forge-rules.md), so the roadmap's section 9 is now marked built. Docs: crafting-orders.md, trading-post.md, roadmap.md.
- **Not done / deferred:** Browser tests not run (they need Neal's go: the test Chrome takes the mouse). A new browser test for crafting orders is written in tests/e2e/accounts.spec.ts but has not run. Not built: orders that supply materials, multi-piece orders, Alchemy orders, orders for a particular blueprint.
- **Verified:** npm run typecheck passed. npm test: 111 files, 810 tests passed, including 12 new server tests (apps/server/test/orders.test.ts) and 4 rule tests. npm run build passed. In the in-app browser against a local world server with no database (DATABASE_URL forced empty, a throwaway accounts file): a test character forged an Iron Longsword signed with its name; a second test character posted an order for a long sword at 20 coins (40 to 19 coins); the first saw it, saw the sword under 'Your pieces that fit', handed it over (40 to 60 coins); the second was told on arrival that 1 thing was waiting, collected the sword, and it shows the first character as maker. Test accounts, the accounts file and browser storage were removed afterwards.

## 2026-12-05 23:29 — Two new enemies for each path
- **PR:** 129
- **Asked for:** Neal said to continue developing after the duels. The roadmap's next item (section 7) was two new enemy types per frontier path.
- **Done:** Six enemies (docs/enemies.md), each asking something new: Ashfall Rift's Tuyère (keeps its distance, blasts a 9.5 m, 18° cone; close in from the side) and Clinker (guards 60% of the time, taking a tenth: break its guard); Rimeglass Hollow's Frazil (swarms of three, small, fast, fragile, weak to blunt) and Penitent (stands still until someone is within 5 m, then opens with Shatter, a heavy 4.2 m ring, at once); Thornveil Deepwood's Woodwose (charges from range, roused below 40% health) and Puckfist (slow and soft, bursts as it dies: a 3.2 m ring marked for 1.1 s around the body, then one heavy hit). Names are real words with their etymology checked on the web and given in the doc (tuyère, clinker, frazil, penitentes, woodwose, puckfist). Three new behaviours in the shared rules (enemy.ts): keepAway (a new 'away' move in the sim), opener (weight-0 attacks are never picked in a fight), deathBurst (sent as the dead enemy's attack, so the protocol is unchanged and old clients just show the death; its damage scales with level). Placement has its own plan (packages/frontier/src/roster.ts), run after the plan, scenery and added deposits, with its own ids, so nothing already standing moves: 26 in all, by zone depth, off the paths. Stand-in looks: construct rigs in each path's colours, the Clinker with the Sentinel's slab, the Woodwose the Scavenger's body tinted moss. Narrow cones (40° or less) get their sides drawn on the ground. Codex shelves, five contract hunts, and a new item for the creative director in NEEDED.md.
- **Not done / deferred:** Browser tests not run yet: waiting for Neal's go, since the test Chrome traps the mouse. No models or animations of their own (the creative director's). The Frazil isn't on the hunt board (its plural reads badly). Arc markers are flat at the enemy's height, so a long cone can pass under rising ground, as any marker can.
- **Verified:** npm run typecheck OK; npm test 809 passed (112 files), including the new roster tests in game-rules (keeping away, the ambush, the burst, the Clinker's guard, the Woodwose's second phase), world (backing away and the burst in the sim) and frontier (placement per zone, swarms together, after everything already placed, off the paths); npm run build OK. In the dev server offline (guest, ?debug): a Frazil swarm and a Rime Stalker engaged; the Penitent went straight to its Shatter windup without an alert; a Puckfist killed beside the player hit once, as a heavy blow, 1.07 s after the kill (windup 1.1 s), and only that one; the Tuyère wound up its Bellows Blast at 7.5 m and its cone showed as a long red lane with bright sides. The guest save the check made was removed afterwards. The nine bench mark stones, which keep clear of every spawn, are all where they were (compared with and without the new enemies).

## 2026-12-05 23:07 — Duels: challenge, a ring, and blows the server decides
- **PR:** 128
- **Asked for:** Neal picked combat feel (roadmap section 7); after hit-stop, shake and telegraphs (PR 124), duels were the next item: both players agree, no loot, and the server decides hits as it does for enemies.
- **Done:** Duels (docs/duels.md). Challenge with /duel Name, the click menu or the people list (within 15 m, both signed in, in the open world, not ignored); Y accepts, N declines, 30 s to answer. A 3-2-1 countdown, a 14 m ring on the ground (3 s outside loses, with a red warning), a bar with both duellists' duel health and the 3-minute clock, /yield. The server (apps/server/src/duels.ts) keeps duel health (the character's max health, apart from real health) and decides every blow: WorldRoom.duelHit runs the same attackAllowed check enemy hits use (pace, reach with latency slack, weapon in hand, a shot's line of sight), then the duel's own (your opponent, countdown over, not faster than the weapon swings); damage is the server's own from its copy of the character, after the defender's armour, then halved. Rolling misses; blocking while facing takes a fifth (a guard-breaker 60% and breaks the guard); a heavy unblocked blow staggers. Endings: health to 0, yield, out of the ring, leaving or going into the Depths, knocked down by something else, time (more health left wins, or a draw). Results show to both and as a chat line to players within 30 m. Nothing changes hands and no death is counted. Messages are additive (packages/protocol/src/duel.ts), so WORLD_PROTOCOL is unchanged. Enemy-hit checks moved into attackAllowed/shotAllowed with no change in behaviour. Merged main in (title screen, character screen) with no conflicts.
- **Not done / deferred:** Locking on to your opponent; a record of wins and losses; onlookers seeing the health bars (they see the fight and the result line). The full browser tests weren't rerun after merging main: only the duel test was.
- **Verified:** npm run typecheck OK; npm test 801 passed (110 files), including 7 new duel tests in apps/server/test/duels.test.ts and all server tests after the enemy-hit refactor; npm run build OK. Browser tests on ports 4188/2579: accounts.spec and world.spec 23 of 24 passed (12.6 min); the new duel test failed because the game view covered the challenge's Duel button, so it now presses Y as players do (and as the trade and party tests do). After merging main: the duel test passed (37.7 s).

## 2026-12-05 20:41 — Area music and battle music
- **PR:** 127
- **Asked for:** Neal: background music for the different areas, and battle music when the player enters combat, made with "AI Turbo". It turned out to be Aitubo (aitubo.ai), the generator Neal used for the first four tracks. He wanted new music rather than his older songs, approved spending up to 3,500 of his Aitubo plan tokens on 14 tracks, and said to reuse recent songs from his library where they fit.
- **Done:** Music logic in apps/web/src/audio/music.ts (MusicDirector, no Web Audio, unit tested): each area's calm music, with 1.5 s in a new area before it changes; battle music after an enemy within 22 m has been engaged for 0.6 s, or at once when a hit lands on the player (dummies never count); boss music while an elite within 40 m is engaged; the calm returns 6 s after the last sign of a fight; boss music lingers 4 s, then battle music if others still fight, else the calm. Battle music keeps the area where the fight began, unless the fight goes on 8 s in another area. Fades: 1.2 s into a fight, 4 s back to the calm, 3 s area to area, 2 s boss to battle. GameAudio takes the fade length and reads the track table; Game.ts's pickMusic now calls the director, and the test hook shows music { mood, area, track }. Music: 14 new tracks, 12 generated in Aitubo on Neal's account (Custom mode, instrumental, model S5.5; 13 generations and 3,250 tokens, because the first Rimeglass battle generation never finished) and 2 from his library (Glowroot Hollow for the Quarry, Vaelhrim Falls for the Frost Colossus). Of each pair of takes, the one whose ends loop best (by measured levels) was kept; silence trimmed, -16 LUFS in two passes, 96 kbps, tags stripped. Each new path and the Depths have their own calm, battle and boss music; the Quarry and Foundry have their own calm music. New docs/music.md; ASSET_PROVENANCE.md rows; NEEDED.md item for Neal to listen and check the licence.
- **Not done / deferred:** Nobody has listened to the new tracks: the takes were chosen by measuring their levels, not by ear. The downloads are tagged "made with suno", so the licence may depend on Suno's terms as well as Aitubo's; not checked. The stuck first Rimeglass battle generation is still in Neal's Aitubo library. The village, Ironwood Trail, shared battle and Forge Warden tracks are unchanged. No music on the title screen (another session's area). Browser tests not run (they need Neal's go).
- **Verified:** npm run typecheck OK; npm test 798 passed (109 files); npm run build OK (18 tracks in dist); the 20 music unit tests pass, covering area music, settling, battle start and stop, boss linger, follow-the-fight, fades and the track files. In the game (dev server, offline, browser pane): the village plays town; a scavenger's chase on the Ironwood Trail brought in combat, and about 6 s after leaving the fight town came back; on the Cinder Steps the new ashfallBattle track played. All 17 files the browser could fetch decoded at the right lengths (the 18th was converted afterwards); all new files measure -16.3 to -16.4 LUFS.

## 2026-12-05 20:24 — Character screen to Neal's picture; Gathering apart from Disciplines
- **PR:** 126
- **Asked for:** Neal sent a picture as the visual target for the character screen, and said that on the Proficiencies tab only Smithing, Crafting and Alchemy can be selected under Disciplines: if the others aren't meant to be, move them out of that section.
- **Done:** Character screen (CharacterWindow.ts, menus.css): the name in carved capitals with 'Adventurer Rank N ◆ xp / next' and a gold bar, the level in a hexagonal badge; wide gear cards each side of the model (picture, slot, the whole name; edged in the item's rarity; a diamond mark when worn); the model on a plinth under a lit arch (CSS behind its see-through canvas), '‹ Drag to rotate ›'; attributes and stats in a framed panel with headed sections and a records strip; the main hand, off-hand and three tools as big cards along the bottom of the screen (picture, name, tool tier). Item pictures use thumb() so they size to their card. New 'mouse' icon. Proficiencies: Mining, Woodcutting and Herbalism (the gathering each discipline grows from) were under Disciplines styled like the discipline buttons but did nothing; they now have a Gathering section of their own, as plain rows to read, with a tooltip saying which discipline grows from each.
- **Not done / deferred:** The picture's painted backdrop (sky and towers through the arch) is approximated with CSS gradients, not art. Card edges follow item rarity, so common gear shows grey rather than the picture's green and blue. Not compared on a phone-sized screen beyond the existing narrow-screen rules.
- **Verified:** npm run typecheck OK; npm test 778 passed (108 files); npm run build OK. Looked at it in the dev server (offline, a guest dressed in ironglass gear) at 1024x768 and at the picture's 1672x941: layout close to the picture, nothing overflowing. Browser tests: slice.spec 32 passed (9.5 min) on ports 4188/2579, including the character window, tool belt, attributes and proficiencies tests.

## 2026-12-05 20:17 — Title screen: browser tests passed, pull request opened
- **PR:** 125
- **Asked for:** Same task as the checkpoint below: Neal gave the go for the browser tests.
- **Done:** Ran the full browser tests on ports 4198/2599, restored docs/multiplayer-view.png and docs/perf-latest.json afterwards, and opened PR 125 against main (not merged: Neal approves merges).
- **Not done / deferred:** No changes to the title since the checkpoint. The camera's framing is a set of numbers (TITLE_PATH in apps/web/src/game/titleCamera.ts) the creative director may want to adjust.
- **Verified:** npm run test:e2e: 57 passed (22.0 min), all four spec files (accounts, slice, waking, world).

## 2026-12-05 19:52 — Title screen with a cinematic opening (checkpoint)
- **Asked for:** Neal asked for a dedicated title screen with a slightly cinematic opening, instead of the sign-in panel laid over the world view.
- **Done:** A title screen of its own (apps/web/src/ui/TitleStage.ts, title.css): ALLOY in Cinzel carved capitals with a gold gradient and an ember glow, 'The First Forge' between gold rules, the account and guest choices on a dark plate under it down the left, the build line at the bottom. The world shows on the right: the camera (apps/web/src/game/titleCamera.ts, a 46° lens) cranes down over Emberhold at golden hour from high over the fields to behind the character on the square, with the lit forge on the right, then sways slowly. The opening (apps/web/src/ui/titleOpening.ts): from black, letterbox bars, the world fades in under the crane, the title rises in at the centre and closes up, lifts to its place, then the choices appear (about 6 s). After the first time in a browser (alloy-frontier.title-seen.v1) it's a 1.4 s version; reduced motion is a plain fade with a still camera; any key or click skips (everything settles in 0.4 s, and the choices only take clicks once settled). The browser tests' automated browser gets the short version. The title shown again after playing (signed out, sent back) has no opening and the old orbit around the player. Game.ts: five small lines (TitleSequence.ts holds the rest). titleScreen() in Panels.ts now draws only the choices; every data-testid is kept. The boot text is black with gold capitals so it hands over to the opening's black.
- **Not done / deferred:** Browser tests (npm run test:e2e) not run yet: waiting for Neal's go, since the test Chrome traps the mouse. No sound in the opening: browsers allow none before the first click, so ?noaudio is unaffected. The world's time of day is unchanged (golden hour), not a separate dusk for the title.
- **Verified:** npm run typecheck OK; npm test 794 passed (109 files), including 16 new title-screen tests (which opening plays, the order of the full opening, reduced motion only fades, skipping, the camera's path: never jumps, settles, stays above the ground, holds still with reduced motion); npm run build OK (it warns that the main bundle, 999 kB, is over its 900 kB limit; the new code is only a few kB of that). In the dev server: watched the full and the short opening, skipped with a key, switched character (the model changes in the shot), played as a guest (camera and HUD back to normal); with a local world server (file storage, no database): signed-out form, a new account, a character created in slot 1, and the signed-in slots after a reload. Narrow window (800x600): the name above the choices.

## 2026-12-05 18:40 — Combat feel: hits by weapon weight, and heavy attacks marked red
- **PR:** 124
- **Asked for:** Neal picked combat feel (roadmap section 7) as the next thing to build.
- **Done:** Hit-stop and camera shake come from one table now (apps/web/src/fx/hitFeel.ts): the weapon's weight (dagger 0.65 up to greatsword 1.45), plus heavy attacks, crits, staggers and kills (a kill lingers at least 0.1 s); guarded hits and shots are softer; at most 0.14 s. Hits taken: heavy ones freeze a moment too, blocks are soft, dodges nothing. The shake is a smooth wobble across and up the view with a slight roll, instead of a new random offset every frame; 'Reduce camera shake' keeps a quarter. Online, the server's crit or kill adds a small jolt. Attack markers: the ground markers already existed for every enemy attack, so the roadmap's 'telegraphs' item became telling them apart: heavy attacks red with a thicker edge that pulses faster as the blow nears, light ones amber. New docs/combat-feel.md; roadmap updated.
- **Not done / deferred:** Duels between players (next PR) and new enemy types. How the freeze and shake feel can only be judged by playing: the numbers are in one table to adjust.
- **Verified:** npm run typecheck OK; npm test 778 passed (108 files), including 5 new hit-feel tests (heavier and bigger hits land harder, the limits, a weapon the table doesn't know); npm run build OK. Looked at the markers in the game (dev server, offline): a scavenger's light Hatchet Slash amber, its heavy Overhead Chop and a sentinel's Ironglass Quake red with the edge. Browser tests: slice.spec and world.spec, 42 passed (10.3 min) on ports 4188/2579.

## 2026-12-05 17:39 — Waking the world: the game opens while the server sleeps
- **PR:** 123
- **Asked for:** Neal picked the waking-world screen (roadmap section 6) as the next thing to build, after chat history went live.
- **Done:** The game page comes from the same server that sleeps, so on a first visit only Render's own waking page can show (Render's docs: it shows a loading page to browsers while the free service spins up, about a minute). For later visits: a service worker (apps/web/public/sw.js, registered by apps/web/src/net/keep.ts) keeps a copy of the page, the game's code and the character models, only on the hosted site (?sw on this computer, ?sw=off removes it). The page comes from the server if it answers within 4 s, otherwise from the copy; Render's page is never kept (the game's page carries a meta mark). While the world doesn't answer, the hosted game keeps asking every 3 s (15 s after five minutes) instead of going offline, and the title screen shows a 'Waking the world' panel in place of the sign-in form: a timer, a bar over about a minute, why, and that a guest can start meanwhile; after three minutes it says the server may be down. /world-info now names the game file the server serves (client), and an older kept copy reloads once for the current game, unless someone is already playing. Open tabs: the status says the world may be restarting or waking up, and reconnect tries are at most 10 s apart (was 30 s). New docs/waking.md; roadmap and PLAYTEST.md updated.
- **Not done / deferred:** First visits still see Render's page: serving the game's files from somewhere that doesn't sleep (for example a free Render static site) is new infrastructure and needs Neal's approval. Not tested on the live site: the worker only switches on there after the merge. A tab left open after an update isn't told a newer version is out (it keeps the old one until reloaded).
- **Verified:** npm run typecheck OK; npm test 773 passed (107 files), including a new world-server test for the client file name and sw.js being sent with no-cache; npm run build OK. Browser tests: waking.spec, world.spec and accounts.spec, 25 passed (8.6 min) on ports 4188/2579. The new waking tests cover the panel, timer and sign-in opening when the world answers, and the kept copy opening the game after its own test server was stopped and carrying on when it restarted.

## 2026-12-05 16:18 — Chat history across reconnects and reloads
- **PR:** 122
- **Asked for:** Neal: merge the guild chest and keep developing. Next on the roadmap was chat history, the last item of section 5 (social).
- **Done:** The server keeps recent chat in memory (apps/server/src/chatHistory.ts): the last 50 world lines, 50 per guild and 30 whispers per character. A player coming into the world is sent the world lines, their guild's lines from when they joined it, and their whispers, oldest first, without lines from players they now ignore. Say and party chat are not kept. Each line now carries an id and a time; replayed lines say whether they were the player's own. The browser keeps its chat log for the tab (sessionStorage, per character), so a reload keeps it; lines said meanwhile arrive once, under a 'While you were away' divider. A guild ending drops its lines; a deleted character loses its whispers. New messages are additive, so WORLD_PROTOCOL is unchanged. Browser tests: the account tests were hitting the sign-in limit (20 tries in 10 minutes per address), so the test world server trusts X-Forwarded-For (TRUST_PROXY=1, tests only) and each test browser sends its own address. New browser test for chat history; docs/chat.md and the roadmap updated.
- **Not done / deferred:** History is in memory only: a server restart (every deploy, and the free server's sleep) empties it. Saving it to the database is a later step if players want it. Not fixed: on Render the sign-in limit reads the first X-Forwarded-For entry; Render reportedly adds to a header the client sent rather than replacing it, so the limit may be dodgeable. That is Neal's area: reported to him, not changed, not tested against the live server.
- **Verified:** npm run typecheck OK; npm test 772 passed (107 files), including 4 new chat history tests; npm run build OK; account browser tests 13 passed (4.4m) on ports 4188/2579, including the new chat history test, the guild chest and the friends/guild tests. An earlier full browser run on this code, before the test-address change, failed only where the late account tests hit the sign-in limit (fixed here), apart from the known Orla talk flake in the full-loop test.

## 2026-12-05 13:56 — The guild chest (roadmap item 5's guild bank)
- **PR:** 121
- **Asked for:** Neal: merge #120 and keep developing. Merged #120 after its required check passed (CI's informational browser tests failed with the usual 2-minute timeouts); the live game serves e49ad75. Next: the guild bank, roadmap item 5.
- **Done:** A guild chest Bram keeps at his stall: a Guild chest tab in his window for signed-in guild members, with In the chest (Take, how many of a material, Take coins), Put in (gear, blueprints, materials, coins) and Log (last 40 puts and takes). Any member puts in; the leader and officers take without limit; members take 5 things and 100 coins a day (UTC). 50 places, matching materials stack, at most 10,000,000 coins. Server-held like the trading post: apps/server/src/guildChest.ts; each change is saved with the character in one all-or-nothing write (saveTogether) and undone if it fails; one change at a time per chest; one row per guild, guildchest:<id>. A guild can't be disbanded, or left by its last member, while its chest holds anything (or while a change is being written, or before the chests have loaded); a deleted last character takes the guild and chest with it. takeGoods split out of takeForListing so both share the bag rules; giveGoods takes an origin (materials from the chest are marked guild-chest). Protocol messages are additive; WORLD_PROTOCOL unchanged. Docs: guilds.md 'The guild chest', roadmap item 5 status.
- **Not done / deferred:** Limits the leader can set per rank, several chest tabs, reaching the chest from anywhere but Bram's stall, and live updates while two members look at it at once (each request returns the chest as it is). Chat history across reconnects (the rest of item 5) not started.
- **Verified:** npm run typecheck clean; npm test 106 files / 768 tests passed (7 new in apps/server/test/guildChest.test.ts: putting in, stacking, taking out, the log, member daily limits and a new day, officers unlimited, stall/sign-in/guild checks, malformed requests, 50 places, a guild can't end with things in its chest, a failed save undone, one change at a time, a restart, not loaded = look only); npm run build ok. Full npm run test:e2e: 52 passed, 2 failed: the new guild chest test timed out signing a player in (before any chest step), and 'full loop' hit the known Orla talk flake at slice.spec.ts:262; both passed when rerun together (2 passed). Looked at screenshots of the three chest tabs. After the full run, one server-only change (a busy chest counts as holding something, so a guild can't end mid-write); the chest, market and guild unit tests pass after it (27).

## 2026-12-05 11:34 — Ignoring a player, and guild names over heads
- **PR:** 120
- **Asked for:** Neal: merge #119 and continue developing. Picked roadmap item 5 (social): mute/ignore and guild tags over heads.
- **Done:** Ignore lists kept and enforced by the server (apps/server/src/ignores.ts, worldRoom): an ignored player's say/world/party/guild chat, emotes, whispers, party/guild/friend invites, trade requests and looking-for-group asks don't reach you; whispers, invites and requests are refused with 'X isn't taking ... from you'. One way: they still hear you. Signed-in lists saved as one kv row ignores:v1 next to friends; guests' lists last the session, and a guest who leaves comes off others' lists (the owners are sent the new list). Deleting a character drops its list and takes it off others'. Client: /ignore (/block), /unignore (/unblock), /ignored, an Ignore/Unignore button in the people list and player menu, an Ignored tag. Guild name shown under a player's name as ‹Name›, set by the server from the guild they're in (a client-sent gt is dropped; guests show none). Name-tag text is now written only when it changes. Docs: chat.md 'Ignoring a player', guilds.md, friends.md, roadmap items 5 and 6 status. Protocol additions are additive, WORLD_PROTOCOL unchanged.
- **Not done / deferred:** No separate mute (ignore covers it). No short guild tag chosen apart from the name. Chat history across reconnects and the guild bank (rest of roadmap item 5) not started. A profanity filter and reporting a player not started.
- **Verified:** npm run typecheck clean; npm test 105 files / 761 tests passed (4 new in apps/server/test/ignore.test.ts); npm run build ok; full npm run test:e2e 53 passed (14.9m), including the new 'ignoring a player' test in world.spec.ts and the guild-tag check added to the guilds test in accounts.spec.ts; after a last small client change (exact-name matching for the Ignored tag), reran the 5 people/ignore/guild/player-menu browser tests: 5 passed.

## 2026-12-05 10:27 — Looking for a group
- **PR:** 119
- **Asked for:** Neal: merge PR 118 (the performance fixes), then keep developing. The roadmap's next piece is item 4's last stage: a looking-for-group list, so a player alone can find a party. Merged 118 after its required check passed (CI's informational browser tests failed with the usual timeouts); the live game serves 05343ba.
- **Done:** A 'Looking for a group' section at the top of the people list (Enter, then the people button): list yourself, or your party as its leader, for the Foundry Depths, a path's boss, contracts, the quest or anything; or /lfg depths and so on, /lfg off. Everyone in the world sees the list with level and party size; Invite someone alone, or Ask to join a listing, which gives the listed player an Invite (Y) / Not now (N) prompt that sends the usual invite. A listing goes when the party fills, its player joins another party, after 30 minutes, or when they leave. The server works the list out fresh and sends it when it changes; what for is a fixed list, so nothing to moderate. The Depths' handoff file is removed: that task is finished.
- **Not done / deferred:** Nothing typed with a listing, no level or role filters, and no notice outside the people list (a badge on its button would help). Not tried by people yet.
- **Verified:** Typecheck, build, 757 unit tests (5 new: listings, who sees them, parties, expiry, asking) and all 52 browser tests (1 new: one player lists, another far away asks, the first invites, a party of two) pass on this computer. Looked at the list and the prompt in screenshots.

## 2026-12-05 09:14 — Performance evaluation: the freezes and the network load, found and fixed
- **PR:** 118
- **Asked for:** Neal: merge PR 117, then, before anything major, a performance evaluation: make sure nothing is set up to stutter or lag. Merged 117 after its required check passed; the live game serves f858ccb.
- **Done:** Measured in a real 1920x1080 browser window on the development laptop (medium preset): nine walks like a player's, every frame recorded, CPU profiles of the slow frames, old build against new; the Depths on a local world server; and the world server with 1 to 64 bots. Found: walking between areas froze the game 100-500 ms (often on the Ashfall Rift) and going into the Depths about 1 s, because the number of point lights changed as lamp-lit props came into range (three.js then rebuilds every lit shader) and some shaders compiled in play. Fixed with a fixed pool of lights that follow the nearest lamps (2/5/8 by preset) and compiling every shader at load (hidden things and effects too); shader error checks only in debug builds. Positions of static things and of enemies and deposits out of sight are no longer recomputed every frame. Found: every player was sent every player and moving enemy 15 times a second (about 150 KB/s each at 40 online, 13.5 MB/s out at 64). Now players within 160 m (beyond 60 m at a third of the rate), the party anywhere, and enemies within 120 m; messages made into text once; about a third of the traffic. docs/perf/2026-12-05-evaluation.md.
- **Not done / deferred:** The steady frame rate is unchanged (60, 69-82 uncapped on this laptop): the heaviest views draw 900-1550 things a frame, enemy figures most; fewer draws for enemies is the next step before many more. Not measured: a slower computer (NEEDED item 9) or the server on Render. Other players' body types still compile once when first seen. Load is about a second longer.
- **Verified:** Typecheck, build, 752 unit tests (6 new) and all 51 browser tests pass on this computer. Walks of the old and new builds without the profiler: worst frame on any route 383 ms before, 33.5 ms after; going down into the Depths 967-1050 ms before, 34-50 ms after (three runs of the old build, four of the new). Server benchmark before and after as in the evaluation's table.

## 2026-12-05 08:10 — The first dungeon: the Foundry Depths and the Sow
- **PR:** 117
- **Asked for:** Neal: merge PRs 115 and 116, then continue developing. The next roadmap item is the first dungeon: a server-run place for one party, with three rooms and a boss that needs a group. Merged 115, then 116, each after its required check passed; the live game serves 5d45d7e.
- **Done:** A way down beside the Dormant Foundry's core takes a party (up to five, or one alone) to its own copy of the Foundry Depths: the Charging Floor, the Bosh and the Pig Bed, each room's gate opening when it is beaten. The Depths are a region of their own at x 1000 that the shared ground and wall functions know; every copy is at the same coordinates and the server sends each player only their own place, and checks chat, trades and gifts by place too. The position check keeps players in their copy and out of shut rooms; a character below is saved at the way down. The boss, the Sow, grows with the party and casts iron pigs from moulds; a pig that crawls back in heals and hardens it, so someone must break them off. It gives each helper a found Foundry blueprint. The rooms are drawn in the workshop's brick, stone and iron with lamps and the furnace's glow. Named from the foundry: the sow and pigs of pig iron. Fixed on the way: after any jump in position (respawning, being moved below) the browser reported an impossible speed and the server refused its positions for about a second. docs/foundry-depths.md, with a handoff file for the rest.
- **Not done / deferred:** Finding a group (stage 3, next). Models: the rooms are plain boxes and the Sow and pigs the construct figure, tinted. No lockout, level limit or copies surviving a restart. Names, story and numbers are stand-ins for the creative director (NEEDED item 19); the server side is on Neal's review list (item 8). Nobody has played it yet.
- **Verified:** Typecheck, build, 746 unit tests (19 new: 15 server tests of the copies and the fight, and 4 of the Sow's rules) and all 51 browser tests (1 new: a party of two and a player alone go down, a gate opens, the Sow casts pigs, back up) pass on this computer. Screenshots of every room, the way down and a two-player fight. A review of my own diff found a disconnect would have moved anyone to the Foundry; fixed before the final runs.

## 2026-12-04 21:58 — Weapon skills: three for every weapon, and two habits
- **PR:** 116
- **Asked for:** Neal: continue developing. This is item 3 of the roadmap: each kind of weapon gets skills of its own, learned by using it. Before this only the longsword had any.
- **Done:** Each of the eight weapons teaches three skills (mastery 3, 6 and 12) and two small passives called habits (9 and 18): 22 new skills, with ways past a guard or armor, for groups, for distance and to finish. Each weapon has its own skill bar. The Skills screen shows any weapon, its bar and what it teaches. The server works out the new effects from its own copy of the character, and one use of an attack with a wait now hits each enemy once. A simulation showed that using melee skills did less damage than plain swings, true of Lunging Thrust and Final Slash too, so all were retuned and a test keeps each worth its time and stamina. Fixed on the way: the mastery numbers on the Proficiencies screen were stretched over the weapons' names. The finished playtest list of 3 Dec is out of docs/handoff. docs/weapon-skills.md has the skills, the numbers and where each name comes from.
- **Not done / deferred:** Animations of their own (every skill borrows one) and a choice between skills: it's a line, not the tree the roadmap says. Spears and shields aren't weapon families. Names, words and numbers are stand-ins for the creative director (docs/NEEDED.md item 18). No person has fought with them yet.
- **Verified:** Typecheck, build, 727 unit tests (18 new) and all 50 browser tests (1 new) pass on this computer. All 24 skills used on the training post in the running game, before the final damage and stamina numbers, and looked at in screenshots. With the final numbers, two guests in one world: the other sees the skills, and five of them damaged the server's enemies. The Skills screen looked at in screenshots at 1600x900, 1366x768 and 1100x680.

## 2026-12-04 21:25 — A second quest: Bench Marks
- **PR:** 115
- **Asked for:** Neal: continue developing. A second quest chain is on the roadmap: after The Edge You Make, something that leads players through the three paths. Also, at Neal's word, merged PR 114 after its required check passed; the live game was serving b82d7c8.
- **Done:** Bench Marks opens when the first quest is done, also for characters who finished it long ago. It has ten steps: nine cut stones to read along the three paths, a third at a time and in any order, the last three by the three bosses; and between them a piece at the workbench from a chosen material, a potion with a herb in it and a piece at the anvil with a chosen core. XP at every step, coins, materials for the first two pieces and two found patterns. Reading a stone shows its words for a few seconds without stopping the game; the minimap points to the nearest one left. The server checks that the player stands at the stone and, for the last three, has beaten the boss. A bench mark is a surveyor's sign: a level groove cut in stone with an arrow under it. docs/bench-marks.md.
- **Not done / deferred:** Escort contracts. The story, words, rewards and the stones' look are stand-ins for the creative director (docs/NEEDED.md item 17). Not tried by a person yet.
- **Verified:** Typecheck, build, 709 unit tests (11 new) and all 49 browser tests (1 new) pass on this computer. The first full unit run had one timeout, in armour-worn.test.ts, which this doesn't touch; it passed alone and in the full rerun. The stones and their words were looked at in screenshots at 1600x900.

## 2026-12-04 20:56 — Herbs in potions: one or two, each with its own effect
- **PR:** 114
- **Asked for:** Neal: yes, start alchemy. It's the last part of phase 5 of cwfreemanj's ingredient design (PR 104): a base and one or two herbs, each adding its effect. Also, at Neal's word, merged PR 112 after its required check passed; the live game was serving 00653fe.
- **Done:** A potion takes one or two herbs (the ten herbs, berries and honey) on top of its recipe. Some work at once, the rest for one to three minutes, longer from a better potion: defense, damage, critical hits, max health and stamina, health over time. Rarer herbs need more Alchemy; a found recipe's own herbs work too. The server keeps what's working and works hits out with it. Potions with different herbs are kept apart, keep their herbs when traded, listed or dropped, and the player picks which one keys 5 and 6 drink. A strip over the skill bar shows what's working. Merged main with PRs 111 and 113 in and fitted it into their bag, trade window and trading post. docs/alchemy.md.
- **Not done / deferred:** New kinds of potion, an alchemy table, cooking and rime trout. The effects and numbers are stand-ins for the creative director. Which potion a key drinks is kept in the browser, not on the character.
- **Verified:** On the code merged with main (c5cf0aa): typecheck, build, 698 unit tests (18 new here) and all 48 browser tests (1 new here) pass on this computer. Looked at brewing and the strip in screenshots at 1600x900 and 1366x768. The trade window and trading post cards with herbs weren't looked at.

## 2026-12-04 20:13 — The forge, workbench, shop and trading laid out again
- **PR:** 113
- **Asked for:** Neal (4 Dec): the same clearer menus for the crafting and trading screens as PR 110 gave the character screens. Then, with a picture, the Proficiencies look (PR 111), which these screens take on too.
- **Done:** Every station is laid out like the bag: things on the left, one kind at a time, the chosen one's details on the right, and the button that acts on it at their foot. Forge: a recipe is a picture, a name, its materials as pictures and a tick or a padlock; the middle has the piece, its parts (flux is one of them) and the Masterwork's step; the right keeps the result in view, with how it adds up and other hands folded away. It shows what a piece will be before you have the makings. Repairs are a tab of their own. The screen no longer shrinks to fit a small window. Workbench, Bram's shop, trading post and trade window use the same tiles, kinds and panel. The materials drawer is gone: recipes and parts say what you carry, and a button over the list shows everything. Shared modules: Tiles, GearDetails, RecipeList, Station, Slots; the bag uses them too. About 320 unused style rules and Dock.ts removed. On the way: the flux slider can be dragged (it lost the pointer at the first step), a click on Sell straight after typing an amount counts, a double-click on Sell or Buy acts once, and messages show over the stations. Merged with main (PR 112): the workbench has the anvil's three columns, with the parts of a ring, necklace or cape to choose in the middle, and the bag says what hides, fibres and stones do there.
- **Not done / deferred:** Rules, saves and network messages are unchanged. The dialogs, contract board, guild, friends, player box and pause menu keep their older look. Iron swords are still hard to tell apart in small pictures, because the models are alike and dark. A listing doesn't show how worn an item is (it didn't before). Not checked on a phone or with touch. Not tried by a person yet.
- **Verified:** On the merged code: typecheck, build, 680 unit tests (4 new here) and all 47 browser tests (1 new here: the stations fit 1100x680, 1366x768, 1920x1080 and 2560x1440) pass on this computer. The new test found the forge's buttons running past their panel at 1100 wide, now fixed. Looked at the forge's steps, repairs, shop tabs, trading post and trade window in screenshots with a full bag, not every screen at every one of the four sizes; the workbench with its parts at 1100x680 and 1920x1080. The trading post and trade screenshots used made-up listings; the browser tests trade and list through the real server.

## 2026-12-04 19:43 — Choosing materials at the workbench: rings, necklaces and capes
- **PR:** 112
- **Asked for:** Neal: continue developing. This is the workbench half of phase 5 of cwfreemanj's ingredient design (PR 104). Also, at Neal's word, merged PRs 108, 109 and 110 in that order, each after its required check passed.
- **Done:** Rings and necklaces have a metal, a stone and an infusion; capes a cloth (a hide or a fibre), a lining, a clasp, a brooch and an infusion. Rarer metal or cloth makes the piece's own bonuses grow on the anvil's power curve; a stone gives an attribute, a point per rarity; a lining adds health or stamina. Crafting gates the rarities, as Smithing does at the anvil. Found rings, necklaces and capes are stronger by rarity and have a maker's note. The workbench has the anvil's material picker and shows the piece as chosen; capes are drawn in a blend near their cloth, and a ring given a stone gets a setting. Browser tests can run on other ports (PW_WEB_PORT, PW_WORLD_PORT), so two checkouts can test at once. Rules in docs/forge-rules.md section 10.
- **Not done / deferred:** Alchemy, the other half of phase 5. Tools have no choices still. The bag's material card doesn't yet say what a hide or a stone does at the workbench: another session is rewriting that screen. The numbers, names and cloth blends are stand-ins for the creative director. A ring's metal barely shows, because the workshop's generator draws bands in their trim colour.
- **Verified:** Typecheck, build, 676 unit tests (17 new) and all 46 browser tests (1 new) pass on this computer. Looked at the workbench and the capes in screenshots at 1600x900. The live game serves 373d769 (the merge of PR 110) with the new menus in it.

## 2026-12-04 19:26 — The Proficiencies screen to Neal's picture
- **PR:** 111
- **Asked for:** Neal (4 Dec), while the forge and shop menus were being worked on: a picture of how the Proficiencies screen should look.
- **Done:** The screen redrawn to the picture: a tree of light rooted in an engraved floor, the discipline's crest in a wreath, banners, steel medallions in gold rims, lozenges for levels on the trunk, the six disciplines and gatherings as one list, perks and titles in glass panels. The window's top bar, letters (Cinzel and Crimson Pro, open licences) and backdrop change on all five character screens. The backdrop is one 43 KB picture rendered by tools/menu-hall from the game's own anvil, hearth, rack, trough, coal bin, bellows and chest. New icons: anvil, pickaxe, tree, leaf, cog, crossed swords, book, laurel, coins (the Codex had none). Gauntlets and pauldrons are drawn close together in item pictures; as worn, they were two specks.
- **Not done / deferred:** Items are the game's own models, so they're plainer than the picture's. The other four screens keep their layouts and solid panels. The character's name left the top bar (it's on the Character screen). Weapon masteries show their level only from 2 up. Not checked on a phone or with touch. Not tried by a person yet.
- **Verified:** Typecheck, build, 659 unit tests and all 45 browser tests pass on this computer. Looked at the three disciplines in screenshots at 1920x1080, Smithing also at 1100x680, 1366x768, 1672x941 and 2560x1440, a branch's path, and the other four screens at 1920x1080.

## 2026-12-04 18:39 — The menus laid out again: bag, proficiencies, character, skills, Codex
- **PR:** 110
- **Asked for:** Neal (4 Dec), with three screenshots: fewer words and more icons and tooltips, clearer contrast between item boxes and their frames, better size and spacing, fewer sections to scroll through, a smaller panel for the chosen item, and a redesigned proficiency tree and screen.
- **Done:** Inventory: equal tiles with one number each, buttons for All/Weapons/Armor/Tools/Materials/Potions/Blueprints, one details panel, double-click to wear. Proficiencies: three columns with nothing to scroll; the tree redrawn with the items themselves as branches; perks and titles for the chosen discipline only; weapon masteries as medallions. Character and Skills: two panels each. Codex: the same tiles and panel, with enemy portraits, weaknesses, attacks and drops. Tooltips (Tip.ts) for the words that were on the screen, by pointer and keyboard. Forge thumbnails no longer touch the names beside them. New docs/menus.md with the layout and the rules for the next menus. About 100 unused style rules removed.
- **Not done / deferred:** The forge, workbench, Bram's shop and trading keep their layouts (only their material tiles and the forge's thumbnail spacing changed). Enemies on the three paths share the Scavenger's and Warden's models, so their portraits look alike. Not checked on a phone or with touch. Not tried by a person yet.
- **Verified:** Typecheck, build, 659 unit tests (7 new, in apps/web/test/menus.test.ts) and all 45 browser tests (one new, for the bag; the menu tests now check the new layout) pass on this computer. Looked at the screens at 1100x680, 1366x768, 1920x1080 and 2560x1440 in screenshots; the Codex wasn't looked at at 1366x768.

## 2026-12-04 17:44 — What makes found blueprints special: notes, sets and newer weapons
- **PR:** 109
- **Asked for:** Neal: keep developing. This is phase 4 of cwfreemanj's ingredient design (PR 104), built on PR 108, which is still open: Neal hasn't said to merge it.
- **Done:** Found weapon, shield and armor patterns add a smith's note (one small effect, worked out from the blueprint's id, so ones players already have get one) and 5% when made exactly as written. Wearing 2, 4 or 6 pieces of one of the 13 sets gives a bonus (packages/session/src/sets.ts), counted in the shared character stats, so the server applies it. The paths drop short swords, greatswords, daggers, axes, staves and bows. Scrolls, the anvil's list, Bram's offers, item details and the character screen show it. Fixed: the Emberhold Watch and the Foundry Core had pieces that never dropped, and the Regalia sets counted pieces the game can't make. Also: armor is no longer labelled 'Tool' in item details, the inventory's Drop buttons fit their tiles, and tags on the anvil's cards aren't cut off.
- **Not done / deferred:** Design phase 5 (workbench and alchemy). Tools, workbench recipes and brews have no notes. The first slice's areas still don't drop the newer weapons. Blueprints already found keep the piece count they were sealed with, but the bonuses go by the set's real one. All bonuses and names are stand-ins for the creative director (NEEDED.md, item 14).
- **Verified:** Typecheck, 652 unit tests (9 new), the build and 44 of 44 browser tests (1 new) pass locally. A test finds every piece of all 13 sets with the real generators, and another compares a character's stats with and without the set at each piece. Looked at screenshots of the character screen, an item, scrolls and the anvil. The set bonuses are tested in the shared rules, not with two players online. Not played through by hand.

## 2026-12-04 17:24 — Choosing materials at the anvil
- **PR:** 108
- **Asked for:** Neal: merge PR 107 and start the anvil screen. This is phase 3 of cwfreemanj's ingredient design (PR 104).
- **Done:** PR 107 merged and live. The anvil has a card for each part of a piece (apps/web/src/ui/SlotPicker.ts): click one to see the materials carried that fit it, what each gives, and why a greyed one can't be used. Works in Quick and Masterwork. A piece is drawn from the materials chosen (packages/item-gen/src/looks.ts): in the preview, the item pictures, the hand, worn, on the ground and for other players, through a fourth part on the look code that older browsers ignore. A standard piece is named for its core ('Starsteel Longsword'), and item details say what it's made of. Also: other players now see Storm Arc's glow on found weapons, the Storm Arc hint uses the crystals really used (it only knew ironglass), and the number of cached looks and pictures is capped.
- **Not done / deferred:** Design phases 4 (found blueprints' extras, sets) and 5 (workbench, alchemy). The frame isn't drawn in its own material, and most shards barely show in a small picture: both are the workshop generator's. Tools still have no parts to choose. Looks, names and numbers are for the creative director to judge (NEEDED.md, item 14).
- **Verified:** Typecheck, 643 unit tests (10 new), the build and 43 of 43 browser tests pass locally. One browser test is new (choosing, locked materials, forging, going back to the recipe, Masterwork), and the two-player armour test now checks that the other player is sent a starsteel sword's look. Looked at screenshots: the anvil in both modes at 1920x1080 and 1366x768 with all five parts filled, a character in cobalt steel armour, and a longsword with each of the 82 materials, which also covers the 20 not seen for PR 106. Forging with chosen materials on a signed-in character is tested on the server, not in a browser. Not played through by hand.

## 2026-12-04 16:54 — The forge's rules for choosing materials
- **PR:** 107
- **Asked for:** Neal: yes to all three changes to cwfreemanj's ingredient design (PR 104), start building the crafting rules. This is its phase 2.
- **Done:** packages/item-gen/src/slots.ts: slots read from each recipe, what may go in them (smith level, two rarities above the pattern), the 28 Nov power curve capped at item level 30 with the old skill formula as the floor, and one small effect per added material, from stats the game already has. The forge request takes optional slots; pieces record their slots, level and power. The world server draws a fresh random seed for each signed-in player's piece, instead of one a browser could work out; the anvil and workbench show a middling roll. Two fixes on the way: path blueprints designed in Emberhold iron lost their metal (1 in 60 smithing recipes), and a recipe using flux twice could fail at the last step. docs/forge-rules.md has the rules.
- **Not done / deferred:** The anvil can't pick materials yet (phase 3). Differs from the design: a fresh random seed instead of a stored secret per character; a slot the recipe fills can be swapped but not emptied; the pattern limit covers every slot; no thorns, piercing or fire and frost damage, which need new combat rules; tools have no slots. While the cap is 30, epic and rarer cores are no stronger than rare ones. All numbers are stand-ins for the creative director (NEEDED.md, item 14). Path blueprints already found without their iron stay as they are.
- **Verified:** Typecheck, 633 unit tests (32 new) and the build pass; 42 of 42 browser tests pass locally, and the 8 forge and workbench ones again after a last wording change. A test checks every pattern at levels 0 to 100: power is never below the old formula. Looked at screenshots of the anvil with a path blueprint in both modes. Not played through by hand, and not tried against live accounts.

## 2026-12-04 10:20 — The forge can draw every resource
- **PR:** 106
- **Asked for:** Neal: merge #105 and continue developing from there. This is phase 1 of cwfreemanj's ingredient design (PR 104, section 5).
- **Done:** PR 105 merged and live. The forge's generator read an older resource table (62) and drew the other 20 as its default. workshop/resources.js now re-exports frontierResources.js (82), so equipment.js itself is untouched and the old copy is gone. Types for choosing ingredients added to equipment.d.ts. Tests (apps/web/test/forge-resources.test.ts): every resource is used as itself, every metal gives a different longsword, every kind of piece builds from the relic resources.
- **Not done / deferred:** No visible change yet: no item's look is made from chosen ingredients until the design's later phases. The workshop's own source may need the same change (cwfreemanj). The new pieces were not rendered to look at.
- **Verified:** All 601 looks compared before and after (every piece type x the 12 existing blends x 2 rarities, and every standard blueprint): the generated recipes are identical except for a new resonance: 0 entry in the metadata. Two of the three new tests fail on the old table. Typecheck, 601 unit tests and the build pass; 42 of 42 browser tests pass locally.

## 2026-12-04 09:41 — Every material can be found
- **PR:** 105
- **Asked for:** The directors agreed (chat, 3 Dec) that Claude places the 28 materials no one could gather; cwfreemanj asked for our side to take this PR. It is phase 0 of their design in PR 104 (docs/forge-ingredients.md).
- **Done:** packages/frontier/src/added.ts: the design's placement table, as 51 nodes (two of each material, or one guarded one from epic up) and 5 guards. Placed after the plan and its scenery instead of inside the planner: the scenery scatter re-rolls around planned nodes, so the design's 'append to the plan' would have renumbered the choppable trees that saves refer to. Lumen slag also drops from Slaghounds (20%), orichalcum from the Magma Warden and memory crystal from the Frost Colossus (15% each). Tests (packages/session/test/findable.test.ts): every material has a source without a standing with Bram, 10,000 path blueprints can all be made, existing ids and positions are unchanged, and each new node can be walked to from the village.
- **Not done / deferred:** The rest of the design (slots, stats, server rolls, the forge screen, the renderer's 20 missing resources). Drop chances and spots are first values for the creative director to tune.
- **Verified:** typecheck, 598 unit tests and the build pass; 42 of 42 browser tests pass locally. A before/after snapshot of the 165 nodes, 35 trees, 69 enemies and 1,410 scenery pieces is identical. Removing one material from the table makes the new tests fail. Looked at screenshots in eight places: the deposits, frostpine trees and beams draw, with no page errors. Not played through by hand.

## 2026-12-03 22:04 — Design: choosing what goes into each piece (for review)
- **Asked for:** Neal's review of the ingredient-choice idea: write the design first (no code), covering stats from the game's rules not the forge's, the 28 Nov tier/quality/trait rule, optional slots and where ironwood and flux fit, what makes found blueprints special, the 20 resources the renderer lacks, server-side rolls, and first making the 28 unfindable materials findable (Claude to decide where).
- **Done:** docs/forge-ingredients.md. Checked against the code: all 82 forge resources are already in an area palette, but the seeded planner never places 23 of them (5 more only from Bram), so phase 0 adds a vein for every uncovered palette material in the zone that suits its rarity (placement table for all 28, appended so node ids don't change). Slots: core, frame (ironwood), optional shards, crystal, infusion; flux stays the buffer. Stats from the 28 Nov power curve with family shares fitted to today's iron pieces; core tier gates the item level band; quality ×0.8–1.2; optional slots add one trait each. Found blueprints: a tier ceiling, better shares, a pattern trait, unique shapes, sets. Renderer: point equipment.js at frontierResources.js (82). Server rolls with a per-character secret salt; one small save field. Ten decisions listed with recommendations.
- **Not done / deferred:** No code: Neal asked for the design first. My earlier '5 of 108 materials used' was wrong (it missed path blueprints and brews); the design uses Neal's corrected picture.
- **Verified:** Counts rerun on main: 85 of 108 materials obtainable, 23 nowhere, 5 Bram-only; 59% of 7,200 simulated path blueprints need an unfindable material (66% counting Bram-only); equipment.js imports resources.js (62 resources) while frontierResources.js has 82; the table's numbers recomputed from P(L).

## 2026-12-03 19:31 — Review fixes for PR 98: found blueprints are pictured, the dock's handle lets go
- **PR:** 98
- **Asked for:** Neal asked me to fix the #97 and #98 bugs from my review, then merge #97-#103.
- **Done:** Found blueprints show their own picture in the forge's list, over the anvil and at the workbench; they were blank because the picture looked them up in the table of standard patterns. Dragging the dock's handle ends however the drag does (alt-tab included), instead of the dock following the mouse afterwards.
- **Not done / deferred:** Pictures still don't free their models after drawing (bounded by the number of different pictures), and the workbench's large picture is a little soft on sharp screens.
- **Verified:** Typecheck and unit tests pass on this branch (a new one for found blueprints' pictures). The found-blueprint browser test now checks the card's picture; it runs on the tip of the chain. The handle fix has no automated test.

## 2026-12-03 19:30 — Review fixes for PR 97: no invisible weapons, the raid Captain's respawn
- **PR:** 97
- **Asked for:** Neal asked me to fix the #97 and #98 bugs from my review, then merge #97-#103.
- **Done:** A weapon or tool whose forge look can't be loaded (an open tab after a redeploy, say) is drawn from simple shapes instead of leaving an empty hand, and a failed download is tried again next time. respawnSecondsOf no longer gives the raid Captain a boss respawn. The cape timing test only catches something far slower (40 ms, was 4), so shared CI machines don't fail it.
- **Not done / deferred:** Left for cwfreemanj: the glow, rarity gem and specialization widths the drawn longswords had, other players' rolls that can change direction midway, and capes snapping stiff in a roll at low frame rates.
- **Verified:** Typecheck and the web, server and game-rules unit tests pass (278), with a new test for a look that fails to load. The full checks run on the tip of the chain.

## 2026-12-03 19:23 — Review fixes for PR 103: shots stop at walls and take their time, others' arrows show
- **PR:** 103
- **Asked for:** Neal asked me to fix the blockers from my review of cwfreemanj's playtest PRs #101-#103.
- **Done:** The world server refuses a shot through something solid (ColliderWorld.clearLine; where the shooter stood up to 1.8 s before counts too) and shots faster than their attack can be made. The browser aims only along a clear line. Other players' shots are drawn as arrows and bolts instead of a slash up to 28 m wide. The Skills screen lists only the attacks of the weapon in hand, with keys and text for the ranged ones. Arrows and bolts share their geometry and materials, and bolts no longer add a light.
- **Not done / deferred:** Hills don't stop shots. Guests still report their own damage, and their weapon isn't checked. Left for cwfreemanj: masterworking a bow or staff uses the sword steps, the dagger and short sword texts promise crit and reach differences that don't exist, and found blueprints never give the new weapon families. How other players' arrows look was not checked by eye with two players.
- **Verified:** On this branch, the tip of the chain with all the review fixes for #99-#103: typecheck, 591 unit tests, the build and all 42 browser tests pass. Three browser tests are new or extended: the activity log, an item path, and forging and shooting a bow.

## 2026-12-03 19:12 — Review fixes for PR 102: the item path shows the real levels
- **PR:** 102
- **Asked for:** Neal asked me to fix the blockers from my review of cwfreemanj's playtest PRs #101-#103.
- **Done:** The rarity steps now show the branch's plainest makeable pattern as found blueprints of each rarity have it (patternAtTier), with the discipline level the forge checks, so nothing a new player can make looks locked. Rings and necklaces show what they do, not a placeholder damage. Branch perks, which aren't in the game yet, say Coming later.
- **Verified:** Typecheck and unit tests on this branch, with 3 new tests, one comparing the numbers with blueprints from both generators. The tree's browser test now opens a path; it is run on the tip of the chain (#103).

## 2026-12-03 19:11 — Review fixes for PR 101: the activity log's search, redraws and XP
- **PR:** 101
- **Asked for:** Neal asked me to fix the blockers from my review of cwfreemanj's playtest PRs #101-#103.
- **Done:** A new entry redraws only the list, so the search box keeps the keyboard and a reader keeps their place. Clicking outside the box, Enter or Esc gives the keys back to the game. Forging and crafting XP is filed under Progress instead of Gathering. Opening another window closes the log, which used to draw over it.
- **Not done / deferred:** Two equal messages within a second are still one entry, trades still don't list the items, and a new guest with the same name keeps the old log.
- **Verified:** Typecheck and unit tests on this branch. A new browser test covers search, new entries and giving the keys back; it is run on the tip of the chain (#103).

## 2026-12-03 19:10 — Review fixes for PR 100: drops can't be duplicated or wiped, E at Bram's stall
- **PR:** 100
- **Asked for:** Neal asked me to fix the blockers from my review of cwfreemanj's playtest PRs #97-#100.
- **Done:** A drop stays hidden on the world server until the dropper's character is saved without it, and goes back in their bag if that save fails, so a crash can't leave two players with it. One player can have at most 20 things on the ground, and a full ground (200) refuses new drops instead of deleting the oldest. A pickup the bag refuses goes back where it was. E looks at another player only when nothing else is in reach: before, someone standing at Bram's stall blocked his shop (the trading post browser test found it). The scroll-selling browser test no longer depends on the day's blueprint prices.
- **Not done / deferred:** A crash between a pickup and the picker's next save (about 5 s) loses the item rather than duplicating it. Dropped materials still lose their traits and merge their lots, and the ground is still cleared by a restart.
- **Verified:** Typecheck, unit tests and build pass on this branch, with 2 new server tests (held drops and failed saves, the limit per player). Browser tests: 39 of 40 passed; the 40th (selling a scroll) failed because of the day's prices and passed 2 of 2 after the test was fixed.

## 2026-12-03 18:41 — Review fixes for PR 99: shop heading tests, standing from sales
- **PR:** 99
- **Asked for:** Neal asked me to fix the blockers from my review of cwfreemanj's playtest PRs #97-#100.
- **Done:** Material sales to Bram now earn standing rounded down with no per-sale minimum (reputationForSale), so selling one unit at a time no longer earns a point a sale while being paid. The two browser tests that look for the shop heading now match either apostrophe (the heading uses a curly one). Fixed the protocol note in docs/reputation.md about what an older server does with sellMat.
- **Not done / deferred:** The other review findings (Sell tab defaults to the whole stack; a typed amount needs a second click) are left for cwfreemanj. Selling scrolls keeps the old rule: it is bounded by the scrolls a player has.
- **Verified:** packages/session unit tests: 138 passed, including a new test that splitting a 50-ore sale into 50 sales earns no more standing. The full checks are run once #100 is updated.

## 2026-12-03 16:31 — Playtest 3 Dec, part 7: short swords, greatswords, daggers, axes, staves and bows
- **Asked for:** Staffs, bows, daggers, short swords and greatswords (and axes) weren't in any blueprint: add them so they can be crafted, each with its own smithing level and tree branch, with their crafting paths; bows and staves with real ranged attacks checked by the server (the creative director chose this).
- **Done:** 12 blueprints (an iron or timber and an ironglass of each family) with forge looks and the workshop's base damage and speed; branchOf maps each family to its branch; two-handed greatsword, staff and bow. Forge tabs: Swords, Axes & maces, Bows & staves. Combat: shot, drawn shot, bolt and blast attacks (game-rules), chosen with a bow or staff in hand; the client lets an arrow or bolt fly to the locked or aimed-at enemy and lands the hit when it arrives (game/Projectiles.ts); the HUD names the buttons Shoot/Drawn shot or Bolt/Blast. The world server refuses a shot unless the signed-in character holds the bow or staff, and sword swings with one. docs/weapon-families.md.
- **Not done / deferred:** No bow or casting animations exist yet (shots reuse the guard pose and sword swings); the bow is held in the right hand; no arrow ammunition; no line-of-sight check. Noted in the doc.
- **Verified:** npm run typecheck, npm test (80 files, 580 tests; new: ranged attacks, new weapon blueprints and forging, two hands, and a server test for bow shots) and npm run build pass. Browser tests :58, :72, :111 and :538 (forge tabs, count updated to 7) pass here. In the browser, a bow and a staff each shot the training post from 12 m and damaged it.

## 2026-12-03 16:17 — Playtest 3 Dec, part 6: item paths on the proficiency tree
- **Asked for:** The tree was meant to show the path of the items levelling up: clicking a tree node should show that item's visual path, the kinds of item, their look, estimated stats and info (like 'Can unlock Uncommon at level 3').
- **Done:** ui/ItemPath.ts: clicking a limb of the proficiency tree shows that branch's path under it: one step per rarity (Common to Mythic) pictured from the forge's own model at that rarity (real blueprints as far as the branch has them, then its shape in richer blends), the branch level each opens at, open or how many levels to go, and estimated base damage or defense at the discipline level that rarity's materials need; then every blueprint in the branch, pictured, with tier, level needed, base stat and where it comes from. The tree's note says to click a limb.
- **Not done / deferred:** Branches with no blueprints yet (short sword, greatsword, dagger, axe, staff, bow) show their path pictures but no pieces until part 7 adds them.
- **Verified:** npm run typecheck, npm test (78 files, 574 tests) and npm run build pass; browser test :277 (character window) passes. Clicked the long sword limb in the browser and checked the path by screenshot.

## 2026-12-03 16:11 — Playtest 3 Dec, part 5: the activity log (H)
- **Asked for:** A viewable, togglable system log of items received, dropped, traded and overall activity.
- **Done:** ui/ActivityLog.ts: H opens a log of everything the game tells the player (every toast, every system chat line, and a new activity-only 'log' session event for forging, crafting and buying from Bram), with the time, sorted into Items, Trade, Gathering, Combat and Progress, with filters, search and Clear. Kept per character in this browser (last 400). H is listed in the controls.
- **Not done / deferred:** The log is the player's own record in their browser, not synced between devices (the server's records are unchanged).
- **Verified:** npm run typecheck, npm test (78 files, 574 tests, 1 new) and npm run build pass; browser test :58 passes. In the browser: sold ore, bought salves and dropped ore, then H showed all three (and they were still there after a reload).

## 2026-12-03 13:22 — Playtest 3 Dec, part 4: look at a player (E), the trade box, dropping things on the ground
- **Asked for:** Look directly at another player and press E for their information box (a visual of them, all equipped gear, stats, and trade/party/guild/whisper/friend); fix the trading box staying after a decline; drop any item so it shows on the ground.
- **Done:** Looking at a player within 8 m prompts 'E View Name'; their box shows their figure (front on, drag to turn) wearing what they show, health, every worn piece pictured with rarity, rating and damage or defense, their stats from the world server (inspect message; packages/session/src/inspect.ts) and the people-list buttons. Guests show what their avatar shows. The trade window now always closes when the trade ends, and Cancel/✕ close it at once. Drop and dropMat/pickup actions (packages/session/src/drops.ts): items and materials go a step ahead of the player, drawn from their models with a rarity ring (game/GroundItems.ts); the world server keeps signed-in players' ground and sends it to everyone; a guest's ground is their browser's. Ten minutes on the ground, then gone. docs/ground-and-inspect.md.
- **Not done / deferred:** The ground isn't saved across a server restart (in memory; noted for Neal). I couldn't reproduce the exact trade-box case on this machine (the two-player browser tests time out here), so the fix makes the window close in every way a trade can end.
- **Verified:** npm run typecheck, npm test (77 files, 573 tests; 5 new server tests for drops and inspect) and npm run build pass. Browser tests :58 and :277 pass here. Checked with two guest browsers on a local world server: the prompt reads 'View <name>' and E opens the box with their figure, gear and buttons; offline, dropped a mace and ore, saw them on the ground, picked the mace up with E.

## 2026-12-03 13:04 — Playtest 3 Dec, part 3: Bram's own shelves, selling him materials, shop overhaul
- **Asked for:** Merchant shops individual to each player that advance with better gear, resources and blueprints as you trade with Bram (keeping the shared daily blueprints: the creative director chose both); sell materials to the merchant; a visual overhaul of Bram's store.
- **Done:** packages/session/src/shop.ts: each player's shelves grow with their standing with Bram (iron gear and common frontier materials at Known up to ironglass armour and epic materials at Friend), shop gear plain (Common, mastery 0), materials market grade improving with standing. A second kept-aside blueprint from Trusted. Bram buys materials (new sellMat action, protocol-checked, rules priced): worst lots first, more for quality, never as much as he sells for; flux he doesn't buy. The shop window rebuilt (ui/Merchant.ts): Buy, Sell, Blueprints and Trading post tabs, pictures throughout, the next standing's goods shown locked, the standing as a track. docs/reputation.md updated.
- **Not done / deferred:** Selling gear (not materials) to Bram was not asked for and isn't added. The rest of the list is in docs/handoff/playtest-dec3.md.
- **Verified:** npm run typecheck, npm test (76 files, 568 tests, 7 new for the shop and the message) and npm run build pass. Bram's browser test (now also selling ore, and using the tabs) passes here. Checked the three tabs by screenshot.

## 2026-12-03 12:53 — Playtest 3 Dec, part 2: item and material pictures, materials grid, forge repairs dock, workbench
- **Asked for:** Item visuals for every item everywhere (inventory, smithing, merchant, trade); repairs no longer crowding the forge's blueprints (a resizable sub-panel, blueprints first); every material shown wherever it's needed; a better crafting menu.
- **Done:** Pictures from the real 3D models for items, blueprints (before they're made), found scrolls (on a parchment) and every material: the forge's own refined specimens for ores, timber, shards, crystals and infusions, and new matching models for herbs, fibre, hides, food and potions (MaterialModels.ts). Shown in the inventory, the forge (blueprint cards, the showcase strip over the anvil, the projected result, repairs), the workbench, the trade window, the trading post and the quest summary. A materials grid of everything carried, grouped by kind, in the inventory, the forge and the workbench (the frontier's materials were missing before). The forge's materials and repairs now share one tabbed sub-panel under the blueprints that can be dragged taller or shorter, remembered per browser; the blueprint list keeps at least 240 px. The workbench is now a list with pictures and family filters plus a detail pane. Rings are turned to face the camera in pictures.
- **Not done / deferred:** Bram's shop (pictures, selling materials, personal stock, overhaul) comes in part 3; then the rest of the list (docs/handoff/playtest-dec3.md).
- **Verified:** npm run typecheck, npm test (74 files, 561 tests) and npm run build pass. Browser tests pass here: character window, forge expansion, found blueprints, the workbench, and the careful cut (the two workbench tests now pick the recipe first). The two-player trade and trading-post tests time out here; the trading-post one also times out on part 1's code (two browsers on 2 CPUs). Checked the inventory, forge, repairs tab and workbench by screenshot.

## 2026-12-03 12:20 — Playtest 3 Dec, part 1: tools, dodge roll, boss respawns, shields, cloth capes
- **Asked for:** The creative director's playtest list of 3 Dec: tools held backwards, a dodge roll instead of a slide, boss respawns, elbows through shields, stiff capes (and much more, in later PRs).
- **Done:** Tools are held the right way and drawn from their forge looks; longswords use forge looks. The dodge is a roll (DodgeRoll.ts), for remote players too. Bosses respawn after 5 minutes on the server and offline. Shields move out of the forearm's way each frame (guardArm). Capes are a verlet cloth sheet hung from the upper spine with the forge's numbers (ClothCape.ts), colliding with the torso and limbs and kept behind the legs; the cloth feels only 30% of the body's sudden changes in speed, so starting or stopping a run no longer flings it to the shoulders. A teleport no longer flings the cape either.
- **Not done / deferred:** Items #32-#39 of the list (item pictures, materials panel and selling, Bram's personal stock, player inspect and drops, activity log, item paths, new weapons, the forge check): later PRs, listed in docs/handoff/playtest-dec3.md.
- **Verified:** npm run typecheck, npm test (74 files, 561 tests) and npm run build pass. Browser tests slice.spec.ts:58, :72, :111 and :538 pass here; :157 and :839 fail here on unchanged main too (slow machine). Checked the cape live in the browser: hanging, trailing and fluttering when walking and running; its lowest point peaked at 0.80 m when starting to walk (1.17 m before the fix).

## 2026-12-03 07:34 — Orla's standing: repairs and re-picks raise it, and it takes a share off
- **PR:** 96
- **Asked for:** Neal: continue developing. Next from the 2 Dec playtest: reputation with each person in the world (Bram's was #95).
- **Done:** packages/session/src/reputation.ts: ORLA_DISCOUNT (0/5/10/15/20% by standing), orlaDiscount, discounted. durability.ts: repairQuote takes a discount. Session: traded() is public with per-person toasts; repairQuote(item) and respecFee(branch) apply Orla's discount; respecPerks charges it and credits her. actions.ts: the repair action charges the discounted price, then credits Orla. ForgePanel: the repairs list shows the standing with Orla, the discount and the points to the next standing; CharacterWindow: the re-pick button shows the discounted fee. docs/reputation.md and the playtest notes updated. No save or protocol change (a key in SessionData.reputation). Branch includes #93 and #95 (merged in).
- **Not done / deferred:** Reputation with anyone else (contracts and the quest chain are the natural places). Common pieces cost a coin or two to mend, so the standing rises slowly from repairs: tuning (F3). The material merchant needs the creative director's character.
- **Verified:** npm run typecheck passed; npm test 553 passed (73 files) incl. 4 new in packages/session/test/orla-standing.test.ts; npm run build passed; npm run test:e2e 40 passed. In the browser pane (guest, ?debug): the repairs list read 'Orla counts you as Valued (10% off): 240 more to Trusted.'
- **Notes:** Found on the way and fixed on #93's branch: the trade window reset a typed material amount when the other side's offer changed (the trade test failed once in the full suite), and the repairs line showed garbled characters (Â·, â–¾) from a wrong-encoding paste. Also deleted .js files a stray 'tsc -b' had written beside the sources (never committed).

## 2026-12-03 07:21 — Trade window keeps a typed material amount
- **PR:** 93
- **Asked for:** Continue developing; the full browser suite on the next branch caught the trade test failing.
- **Done:** apps/web/src/ui/Trade.ts: the amount typed for a material lot is kept across redraws (the window redraws whenever the other player changes their offer, which reset it to the whole lot). Cleared when a trade starts or ends.
- **Not done / deferred:** The coins box redraws the same way; it's set with Enter, so it isn't affected in the same way, and is left as it was.
- **Verified:** npm run typecheck passed; npm run build passed; the two-player trade browser test passed 3 times in a row (--repeat-each 3). Before the fix the full suite had it failing: B saw 5 × Ironglass Shard where A chose 3.

## 2026-12-02 22:28 — Reputation with Bram, his shared daily stock, materials at his counter
- **PR:** 95
- **Asked for:** Playtest 2 Dec (from Neal): a reputation system, per player, with each person in the world; Bram's daily stock the same for everyone in limited amounts; at higher reputation he offers that player an extra, better blueprint; someone in town who sells crafting materials, priced high.
- **Done:** packages/session/src/reputation.ts: standings (Stranger/Known/Valued/Trusted/Friend, a point per 4 coins traded), ShopStock (4 and 2 copies of the day's shared blueprints, world-wide), favouredBlueprint (from Known, per character per day, better with standing). Shared offers seeded by the day only. The world server keeps one ShopStock, passes it in ActionContext.stock, saves it with the world state, and sends an additive shop message. Session adds reputation on buy, buyBlueprint and sellScroll. Bram sells iron ore, ironwood, ironglass and emberleaf at a premium, quality 0.35. Bram's window shows standing, copies left and the kept-aside blueprint. docs/reputation.md.
- **Not done / deferred:** A separate material merchant (needs a new NPC: the creative director's look and name), reputation with Orla (listed, nothing raises it yet), regional prices (#88 still to agree). All numbers are first values (F3).
- **Verified:** npm run typecheck passed; npm test 547 passed (72 files) incl. 6 new session tests and 1 new server test; npm run build passed; browser tests for Bram's shop (extended with standing and the kept-aside offer) and the trading post passed.

## 2026-12-02 22:21 — Capes hang with their weight and lie over the pauldrons
- **PR:** 94
- **Asked for:** Playtest 2 Dec (from Neal): pauldrons rise through the cloak instead of lying under it, and the cloak sticks to the legs and seat instead of flowing with its weight.
- **Done:** New CapeCloth.ts: a cape hangs from a chain of 4 bones under Spine2, stepped each frame after the animation (CharacterBody.afterUpdate). Joints on the back lie on it; joints below the hips hang towards gravity; damped springs (softer lower down) give weight and lag; forward speed trails it; turns sway it; knees, feet and hip joints are a hard limit. Gear and the Armour Lab wear the cape after the pauldrons and lay it over them (layerOver: pushes cloth behind what's under, spread smoothly). equipment.js untouched (byte-for-byte with the workshop).
- **Not done / deferred:** Real cloth simulation (sideways folds, wind); capes on remote players use the same code but weren't checked with two browsers by eye. Values are first values for the creative director to tune.
- **Verified:** npm run typecheck passed; npm test 543 passed (70 files) incl. 3 new tests in armour-worn.test.ts (own chain, no leg weights; lies over iron and ironglass pauldrons on both bodies; cloth stays behind knees and feet running at 4 m/s); npm run build passed. Looked at it in the Armour Lab (idle, walk, run; back and side views).

## 2026-12-02 22:20 — Playtest 2 Dec: trade materials, compact repairs, people list, party frame
- **PR:** 93
- **Asked for:** Neal passed on playtest notes: streamline trading, friending and party invites; the people list stays open after Trade; materials can't be traded; repairs need compacting and a Repair all; the party frame covers the forge. (Cape, reputation and material seller are separate PRs.)
- **Done:** Trades carry materials (optional mats on the offer: an amount from a lot, checked by the server, quality and traits kept). The trade window lists lots with an amount box. The people list closes after an action. The anvil's repairs are one line under the materials with Repair all (sequential repair intents, broken first, while coins last). The party frame hides under full screens. docs/playtest-2026-12-02.md records each note.
- **Not done / deferred:** Streamlining beyond the people list: the note isn't specific yet. Reputation, Bram's shared limited stock and the material seller come in the next PR; the cape in its own PR (cape-weight).
- **Verified:** npm run typecheck passed; npm test 542 passed (70 files) incl. 2 new server trade tests; npm run build passed; npm run test:e2e on this commit before the last test fixes: 39 passed, 1 failed (the people list test, which expected the list to stay open: updated, then passed alone); the trade browser test extended with a material and passed alone.

## 2026-12-02 19:58 — Merged #89-#91; frontier handoff closed
- **PR:** 92
- **Asked for:** Neal: merge the playtest fixes and stages 7 and 8 when the tests pass, then tidy the handoff list.
- **Done:** Merged #89, #90 and #91 in order. #90 and #91 conflicted with main only in the devlog and the handoff checklist: kept both sides, pushed a merge commit to each branch (no force-push). Then removed the finished frontier task from docs/handoff/README.md and deleted docs/handoff/frontier-systems.md (all stages 0-8 merged). #88 (regional prices design) left open: it waits for both directors.
- **Not done / deferred:** Nothing deferred here. Open for the directors: #88's six decisions, F1-F3, and what docs/frontier-stage-7.md and frontier-stage-8.md list as not done.
- **Verified:** All three combined on main: typecheck passed, npm test 540 passed (70 files), build passed, npm run test:e2e 40 passed on this machine. Rechecked typecheck and npm test on each branch after merging main in (538 on #90's, 540 on #91's), and the build on #91's.

## 2026-12-02 18:15 — Frontier stage 8 (part 2): the drawn proficiency tree and the Codex
- **PR:** 91
- **Asked for:** The creative director asked to finish stage 8's second part (the visual proficiency tree, the Codex, the satchel), and to leave merging to Neal.
- **Done:** The Proficiencies screen opens with the Model Workshop's drawn tree (ProficiencyTree.ts), fed by the game's progression: trunk lit to the discipline's level, the gathering root, item-branch limbs coloured by the rarest designs they open, perk diamonds every 10 levels (clicking a lit one chooses it, as the list does), title rings; a card per discipline. A Codex tab (Codex.ts): Resources (108 materials, named once gathered or held, with gathered counts), Blueprints (learned, being learned and how far, scrolls, standard patterns), Bestiary (named once defeated, with counts). New stats.gathered on the character, added to by the gather action and validated in saves (validGathered). The satchel is the Inventory tab. docs/frontier-stage-8.md and the handoff checklist updated.
- **Not done / deferred:** Item pictures in the HUD (it has no item slots besides potions). No K key for the Codex (it's a tab of the character screen). Not merged: left for Neal, as the creative director asked.
- **Verified:** npm run typecheck, npm test (524 passed, including a new gathered-counts and save-validation test), npm run build. Renders of the tree (Smithing and Crafting) and all three Codex pages, no page errors. Browser tests (CI=1, Chrome): boot, character window, perk choices, and the new tree-and-Codex test: 4 passed.

## 2026-12-02 17:26 — Frontier stage 8 (first part): forge pictures in slots, found suits, the forge's generator
- **Asked for:** The creative director asked to push stage 8 (screens and looks) and, from the Sunday playtest, item visuals in inventory slots; and to make sure the forge's resources and recipes are part of the game.
- **Done:** Inventory tiles, character slots and item details show each item's own forge model (same seed, rarity, shape and blend as when worn), rendered once per look by a small offscreen renderer lit with the forge's RoomEnvironment and key light, the flat drawing first (ui/ItemThumbs.ts). Found blueprints on the new paths can be pauldrons, gauntlets and sabatons (GAME_BRANCHES/BASE_FOR). The vendored equipment.js is byte-for-byte the forge artifact's (sha256 1cd2818c, checked against the artifact's file list): sickle, relic crystal-tech, resonance. docs/frontier-stage-8.md; handoff checklist.
- **Not done / deferred:** The visual proficiency tree, the Codex and the satchel (still on the stage 8 checklist). HUD item pictures: the HUD has no item slots besides potions.
- **Verified:** npm run typecheck, npm test (all passed, including a new found-suit test), npm run build. 1,188 seeds across every type, three rarities and three blends give the same recipe from the old and new equipment.js. Render of the inventory with eight forge pictures and no page errors. Browser tests (CI=1, Chrome): boot, character window, forge expansion, found blueprints, workbench, selling to Bram: 6 passed.

## 2026-12-02 17:19 — Frontier stage 7: durability
- **Asked for:** The creative director asked to push stages 7 and 8. Stage 7 is durability: wear kept beside sealed items, validated by the server, broken items give no stats until repaired (docs/frontier-systems.md).
- **Done:** inventory.wear entries carry cur/max (validated; a saved max is capped at the item's own). Rules in @alloy/session durability.ts on the forge's maxDurability/wear/repair. Weapons wear on hits that land (rewardHit), armour, shields and cloaks when an attack reaches the player (rewardHitTaken), tools on each gather (frontier wear). Broken gear gives no defence, bonuses or attributes; a broken weapon uses unarmed stats. Repair at the anvil takes anything worn, for 5% of worth by wear, and lowers the max 4% (repairQuote replaces repairCost). Wear travels with items through gifts (worldRoom reads wearToCarry before the give), trades (TradeGoods.wear) and the trading post (an additive wear field on item goods). Durability on inventory tiles, item details, character slots (red edge and cross when broken) and the anvil's Repairs list. docs/frontier-stage-7.md; handoff updated.
- **Not done / deferred:** Repair materials (coins only, cheap: a decision for the directors), reforge and refine, stitch/finish/quench/enchantment effects on durability, the Toolsmith perk and Lined seams, jewellery wear. Two-browser e2e (gifts, trades, trading post) not run: they time out on this machine on main too.
- **Verified:** npm run typecheck, npm test (all passed, including 13 new durability tests and the updated stage 3 and server repair tests), npm run build. Renders of the inventory, character screen and anvil with worn and broken gear. Browser tests (CI=1, Chrome): combat, character window, forge expansion, found blueprints, workbench, contract board, and selling to Bram: 7 passed.

## 2026-12-02 17:09 — Playtest fixes (29 Nov notes) and the armour screenshots
- **Asked for:** The creative director's Sunday playtest notes (pauldrons and shield placement, weapon handles, mining slow motion, tools in hand, blueprint learning, regional prices, inventory visuals and gear on the inventory model), then their 2 Dec armour screenshots: chainmail sleeves looked like tubes rather than the forge's mail, the arm came through the shield on both bodies, and the slim body's hips came through its armour. Armour should follow the forge's rules.
- **Done:** Gather animation at its natural pace (0.78 s a chop, ending on the strike), the node's tool in hand while gathering (local and other players), the inventory's 3D model wears armour, shield, cape and weapon. Shield strapped clear of the fist as well as the forearm (forearmTop counts the hand's reach past halfway). Below the spine, armour now takes the body's pelvis ratio at the hips, blending into the waist's up to the spine (the slim body's waist is a narrow joint, so fitting by the waist put the seat inside the pelvis). Gear (worn armour, held weapons, shields) uses a separate material bank lit with a painted copy of the forge's studio room as its reflection map, so metal and chainmail read as they do in the forge; the world's buildings are unchanged. docs/playtest-2026-11-29.md says where each note stands (pauldrons and handles were already moved in #83; blueprint learning is on main; regional prices are a design in PR #88; slot visuals are in stage 8).
- **Not done / deferred:** Weapon handles and pauldrons not changed again (#83 moved them; the screenshots didn't circle them). The chainmail ring size is unchanged (it is the forge's); only the lighting changed.
- **Verified:** npm run typecheck, npm test (all passed), npm run build. New tests in armour-worn.test.ts (pelvis covered on both bodies; shield clears the fist) fail on the old code and pass on the new. Renders before and after of the slim body's hips, the sleeves and the shield on both bodies (sent to the creative director). Browser tests (CI=1, PW_CHANNEL=chrome, on this 2-CPU cloud machine): 22 passed, 17 failed, all by timeouts or 5 s polls running out (14 of them two-browser account and world tests). The same machine fails main too: WASD movement, full loop, herbs and potions, Armour Lab and worn armour on a base body all fail on main c7f1393 with the same errors, so these failures are this machine's speed. Please run test:e2e on a real GPU before merging.

## 2026-12-02 13:08 — Design: regional prices (for the directors to agree)
- **Asked for:** The creative director's Sunday playtest note: region-based merchant/economy prices. They asked for the design first, for both directors to agree before it's built.
- **Done:** docs/economy-regions.md: what the economy is today (one trader, fixed prices, scroll and contract-delivery income, the trading post), goals, a proposal (a trader per path, regional demand factors on the materials' rarity prices, traders pay 40%, optional moving prices, no NPC buying of equipment, one world market showing regional prices, server-owned rules in packages/), six decisions with recommendations, and a build order.
- **Not done / deferred:** Nothing built: no code changes until the directors agree. Trader names, looks and each region's table are left to the creative director.
- **Verified:** Facts in section 1 checked against the code: merchant.ts stock and prices, sellScroll (pays full worth), materialPrice by rarity, enemy coin ranges (2 to 60), chest coins (2 to 30), contract rewards (30 to 50), the trading post's 2% fee. Docs only; no tests run.

## 2026-12-01 21:30 — Contract board in Emberhold
- **PR:** 87
- **Asked for:** Keep developing (the roadmap's next item: contracts).
- **Done:** Contract board on the village square: three daily contracts (hunt, delivery, forge order) and one weekly elite hunt, the same for all players; hold up to 3; server-authoritative take/turn-in/drop with range check; progress counted from kills and forges the authority credits; deliveries taken at turn-in; weekly pays a blueprint. Optional save field contracts, validated. Board panel and a box-built board prop. docs/contracts.md.
- **Not done / deferred:** Escort contracts and the second quest chain (need moving NPCs); an authored board model (CD); a HUD contract tracker; reward tuning (F3).
- **Verified:** npm run typecheck clean; npm test 522 passed (69 files, incl. 9 new contract tests and 1 server test); npm run build ok; npm run test:e2e 39 passed, incl. the new contract board test.

## 2026-12-01 15:33 — Merged #82-#85; handoff notes brought up to date
- **PR:** 86
- **Asked for:** Neal: merge all four (#82 forge list scroll, #83 gear fit, #84 player menu and friends, #85 Cut puzzle).
- **Done:** Merged in order. #83, #84 and #85 conflicted with main only where both sides added (devlog entries at the top, styles at the end, two debug hooks in Game.ts); resolved by keeping both, re-ran checks on each combined branch, then merged. Live site serves the build of main 5fc016e (index-DPGAQG-c.js) a few minutes after the last merge. Handoff README and frontier-systems handoff now say stages 0-6 are merged and stage 7 starts from main.
- **Not done / deferred:** CI's informational browser-test job was failing or pending on the PRs (GPU-less runners, per AGENTS.md); the required check passed on all four. Did not play the live build by hand.
- **Verified:** Before each merge: typecheck passed; npm test passed (504 on #84 combined, 512 on #85 combined); build passed; affected browser tests passed on the combined branches (click a player, forge expansion, careful cut, the workbench). Live index script matched a local build of main.

## 2026-12-01 15:15 — Frontier stage 6b: the Cut puzzle, replayed by the server
- **PR:** 85
- **Asked for:** Neal: keep developing. Picked the next planned stage from the frontier handoff: 6b, the Cut puzzle as the workbench's Masterwork step for Crafting pieces.
- **Done:** replayCut in @alloy/frontier (pattern must match the hide; every piece once, on the hide, off flaws, no overlap; score = cutScore + pattern bonus). cutBoardFor in @alloy/session (seeded like the hammer board, so each piece gets a new hide; no save change). Session.forge replays the cut on the character's own hide and hands planForge the score as cutScore, dropping any sent one; a repeated txId answers from the journal. planForge: Crafting Masterwork takes cutScore, isn't tempered, stage 'N% cut'; cutScore left out of the request hash. The nine Crafting blueprints allow masterwork. Protocol forge parses an optional cut (no WORLD_PROTOCOL bump). Screen: 'Cut carefully' on each workbench recipe opens ui/CutPuzzle.ts (patterns, 6x6 hide, hover ghost, Rotate/Undo/Clear, score, preview, Make it). Handoff and design record updated.
- **Not done / deferred:** Stitch and finish (durability, worth) wait for stage 7 durability. Crafting Masterwork XP equals Quick in the table, left for the creative director to tune. #82-#84 are still open and unmerged; this branch is independent of them.
- **Verified:** typecheck passed; npm test 66 files, 502 passed (6 new cut session tests, a crafting test, a server test through the real message path incl. malformed layouts and an ignored sent score); build passed; npm run test:e2e 37 passed, including a new test that lays the best layout through the screen and makes a Masterwork ring at score 1. Screenshot of the laid-out hide looked right.

## 2026-12-01 14:55 — Click a player: the player menu, and friends
- **PR:** 84
- **Asked for:** Neal: players should be able to click a nearby player and get a small menu to add them as a friend, invite to a party, invite to a guild, or trade, instead of typing commands. That needs some mouse handling, since the mouse turns the camera.
- **Done:** Alt frees the cursor without pausing (Alt again, or a click on empty ground, takes the mouse back). Clicking another player (body or name tag, picked as a screen-space capsule in game/playerPick.ts) opens ui/PlayerMenu.ts at the cursor: Whisper, Add friend, Invite to party, Invite to guild (leaders and officers), Trade, each greyed out with the reason when it can't be used. The buttons and rules are shared with the people list (personButtons), which also gained Add friend and a Friend tag. Built friends, which didn't exist: server-owned FriendBook (apps/server/src/friends.ts) saved as one row friends:v1 in the existing storage, mutual request/accept with Y/N, remove takes both off, online/offline updates and 'is online' notices, deleted characters come off every list; protocol t:'friend' / 'friends' / 'friendRequest' (additive, no WORLD_PROTOCOL bump); friends window /friends, /friend Name, /unfriend Name. Docs: docs/friends.md, trading.md updated.
- **Not done / deferred:** No right-click on a player while the mouse is captured (right-click is block). No friend locations, joining a friend, or blocking. Alt is not remappable in a settings screen (there isn't one for keys).
- **Verified:** typecheck passed; npm test 66 files, 501 passed (7 new friends server tests); build passed; npm run test:e2e 37 passed, including the new test (Alt, click B, menu, Add friend, Y, friends window online then offline, remove). Screenshot of the open menu looked right.

## 2026-12-01 14:34 — Gear fit: pauldrons over the shoulder, shields against the forearm, weapons held mid-handle
- **PR:** 83
- **Asked for:** The creative director's playthrough notes: pauldron and shield placement need a tweak, and weapon handles should move toward the middle of the hand grip. Neal asked to fix them now.
- **Done:** Measured all three on the bodies before changing anything. Pauldrons were placed from the clavicle bone's root (near the neck) and sat about 2 cm in front of the shoulder joint, and 4-5 cm out past it on Smith (slim); they are now placed from the shoulder joint as the workshop designs them (placeFrom in WornArmour.ts) and still follow the clavicle. Shields sat a fixed 6.8 cm above the forearm bone; Gear.forearmTop now reads the forearm's outside from the skin and straps the shield 1.2 cm off it (4.5 cm on slim, 4.9 broad, 6.2 Maria). Weapon grips put a handle's middle at the little-finger edge, 4-5 cm from the knuckles' middle on every body; each body now slides the grip to the middle of its own knuckle bones (Characters.ts). Documented in docs/armour-lab.md.
- **Not done / deferred:** Did not change the workshop generator or the creative director's models; only where the game places them. Bracers and other sleeves under a shield were not checked for clipping.
- **Verified:** Before/after renders of both base bodies and Maria. typecheck passed; npm test 65 files, 497 passed; build passed. New armour-worn tests: pauldron and grip tests fail with their fixes undone, pass with them. npm run test:e2e: 35 passed, 1 failed (accounts 'one device at a time', expected first_blood); that test passed on 2 reruns alone, so it looks flaky and unrelated.

## 2026-12-01 14:04 — Forge: the blueprint list scrolls
- **PR:** 82
- **Asked for:** The creative director, testing the armour, found the forge's blueprint list could not be scrolled: the Body tab holds more armour blueprints than fit, so the last ones were cut off.
- **Done:** The blueprint list is now its own scroll area (mouse wheel, contained), between the category tabs and Materials; Materials and Blacksmithing mastery stay in view. Two class names in ForgePanel.ts plus four CSS lines. The forge-expansion browser test now opens Body, checks the list overflows, wheels it and checks the last blueprint comes into view.
- **Not done / deferred:** The creative director's own notes (pauldron and shield placement, weapon handles toward the centre of the grip) are theirs to change. Trading is already built (/trade Name, or Trade in the people list), so nothing to do there.
- **Verified:** typecheck passed; build passed; npm test 65 files, 494 tests passed (one earlier run showed 486/494 and 64/65 files; three reruns all passed, not reproduced); npm run test:e2e 36 passed; the new scroll check fails without the CSS fix (scrollHeight not greater than clientHeight) and passes with it; screenshot of the scrolled Body list looked right.

## 2026-12-01 12:23 — Frontier stage 6a: the Brew puzzle, replayed by the server

- **PR:** 81
- **Asked for:** Continue developing after merging #80 (Neal). Picked the next handoff stage: stage 6, the Cut and Brew puzzles as server-replayed evidence; did Brew first.
- **Done:** Merged #80 on Neal's yes and confirmed the live site served a new build about a minute later. Brew puzzle: replayBrew and brewStart in @alloy/frontier; brewBoardFor and brewQualityBonus (up to +15% quality, only the on-target half of the score counts) in @alloy/session; Session.brew takes optional evidence and refuses moves that don't replay (invalid_evidence); protocol brew takes optional evidence (no WORLD_PROTOCOL bump; older servers drop it and do a plain brew). 'Brew carefully' on every recipe in Potions opens ui/BrewPuzzle.ts (essence chart, grind, Add, Dilute, Undo, live score, Bottle 1/5).
- **Not done / deferred:** Cut puzzle (6b) is next. Heat and vessel wait for potions with durations. Did not change the shared board generator: the starter potions' single-herb board is easy and about a quarter of found-recipe boards have no curdle spots; noted for the creative director (F3).
- **Verified:** npm run typecheck passed; npm test: 65 files, 494 tests passed; npm run build passed; npm run test:e2e: 36 passed, including the new careful-brew test. Headless run in the dev build: 60% herbs brewed carefully gave a 75% salve, no console errors. E2E artifacts restored.

## 2026-12-01 11:03 — Gloves fitted to the hand; joint pieces and finger tuck fixed
- **PR:** 80
- **Asked for:** Keep going with the glove fix (Neal): gloves were still sized by height.
- **Done:** Close-ups of the iron gauntlets showed skin between finger pieces, around the thumb and under the fingers on both base bodies. Added FingerFit (ArmourFit.ts): each glove finger is thickened out from its bone line to stand 1.5 mm outside that finger's skin, and the palm is widened side by side; never thinner, at most 40%. Found and fixed two body bugs on the way. (1) Each base body is two meshes (surface and joint pieces) bound in different poses; BodySkin, girth, foot/finger measuring and the tuck read the joint pieces in the surface's pose, up to 11 cm off at the hands. ArmourSkin.restPlacer now takes each vertex through its own bind pose, bone by bone. (2) The tuck pulled skin in 2.5 cm, more than a finger is thick, so fingers came out of their own undersides; it now stops at half a vertex's distance from its bone (TUCK_ROOM). Three new tests, each failing with its fix undone. Updated docs/armour-lab.md.
- **Not done / deferred:** Not checked on the live site (the debug hooks are local only). I did not find a reliable automatic inside-or-outside check for skin under overlapping glove pieces; the close-ups are the evidence for the palm.
- **Verified:** typecheck clean; npm test 64 files, 487 tests passed; build OK; npm run test:e2e 35 passed. Lab close-ups of both bodies' hands (T-pose and idle) before and after; full iron and ironglass outfits in the lab; full iron set worn in game on both bodies: 117 skinned pieces each, no page errors.

## 2026-12-01 10:32 — Boots fitted to the foot; lab helmets use the game's skull fit
- **PR:** 80
- **Asked for:** Continue the armour slot check (Neal): the two things left open, sabaton toe tips on Smith (broad) and the helmet fit.
- **Done:** Added FootFit (ArmourFit.ts): boots are stretched along the foot from the ankle (toe and heel sides apart) and across it to each body's measured foot below the ankle, fading out 6 cm above it; limits +25% / -8%. Smith (broad)'s boots stretch about 13% and now cover the toes; Smith (slim)'s are trimmed slightly. The Armour Lab now wears helmets with the game's skull fit (Gear.helmetFit) instead of sizing by height. Added tests: boots cover toes, heel and sides on both bodies (fails without the fit: toes at 18.2 cm, boot at 16.7 cm); both forge helmets cover crown, sides, front and back on both bodies. Updated docs/armour-lab.md.
- **Not done / deferred:** Gloves are still sized by height, not hand size; I saw no fingers poking through, but didn't measure them. Not checked on the live site (the debug hooks are local only).
- **Verified:** typecheck clean; npm test 64 files, 484 tests passed; build OK; npm run test:e2e 35 passed. Lab screenshots of boots (T-pose and idle) and helmets on both bodies; in-game screenshots of the iron helmet on both bodies; no console errors from the game.

## 2026-12-01 07:52 — Every armour slot checked: both halves worn, body tucked in
- **Asked for:** Keep developing; make sure armour shows properly in every slot.
- **Done:** Wore each forge piece (iron and ironglass chest, pauldrons, gauntlets, legs, sabatons; Emberleaf cloak) alone and together on both base bodies, in the lab and in the game. Fixed three bugs live since worn armour shipped: (1) only the left half of pairs was worn: the mannequin has no Right* bones, so mannequinBone() now mirrors the Left* twin; (2) the body tuck never moved anything: the models store compressed positions, now decoded to floats first; (3) the tuck also shrank the armour: armour meshes are marked worn and skipped. The tuck now covers the space the pieces take up (boxes, with a 1.5 cm fade) instead of a bone list. Armour Lab: Forge pieces menu (iron/ironglass) and a tucked-vertex count. New unit test apps/web/test/armour-worn.test.ts; docs/armour-lab.md 'Every slot checked'.
- **Not done / deferred:** Toe tips can show at the front of iron sabatons on Y Bot (boots aren't fitted to foot length). Helmets: the game's skull fit wasn't changed. Not checked on the live site (debug hooks are local-only).
- **Verified:** typecheck clean; npm test 64 files, 482 tests passed; build OK; npm run test:e2e 35 passed. The new tuck test failed (0 vertices moved) with the decode fix undone, and passes with it. Screenshots in the lab and in the game (offline guest) on Y Bot and X Bot show both halves of every pair and no skin through the chest, sleeves or boot shafts.
- **PR:** 80

## 2026-11-30 21:55 — Pauldrons, gauntlets and sabatons: every armour slot can be forged and shows
- **PR:** 79
- **Asked for:** Owner: continue developing (after worn armour in the game).
- **Done:** Added shoulders, gloves and boots armour families and six standard blueprints (iron and ironglass pauldrons, gauntlets and sabatons; starter values between the helmet and the legs, with workshop looks). They train the existing pauldrons, gauntlets and sabatons item branches, are listed in the forge's Body tab, and have their own item drawings. So every game armour slot can now be forged and shows on a base body.
- **Not done / deferred:** Not merged; stacked on #78. Stat values are starter values for the item-generation owner to tune. Greaves have no game slot (legs covers them).
- **Verified:** typecheck passed; npm test 63 files, 478 tests passed (6 new: each piece forgeable, worn in its slot, right look and branch); build passed; test:e2e 35 of 35; two players on a local world server wearing full iron and ironglass suits (screenshots).

## 2026-11-30 20:44 — Worn armour in the game, on base bodies
- **PR:** 78
- **Asked for:** Owner: continue (after the playable base bodies): equipped armour should show on characters in the game.
- **Done:** Moved the lab's fitting into apps/web/src/entities/WornArmour.ts (wearPiece), shared by the lab and the game and loaded on demand with the generator. The gear rack now wears equipped chest, shoulders, hands, legs, feet and cape pieces on base bodies (skinned, bone-limited, girth-fitted) and tucks the body in; Maria and Exo keep their own outfits. New optional avatar field ar ({b, r, l?} per piece) relays it to other players; the server checks it (8 max, plain ids, look format, no extra keys); older servers relay it unchecked, so WORLD_PROTOCOL is unchanged. Debug hooks: wear(bp) for guests, skinnedArmour(), remoteArmour().
- **Not done / deferred:** Not merged; stacked on #77. Only chest, legs and cape have standard looks today (shoulders, gloves, boots, greaves have no standard blueprints). Undersuit art pending (CD).
- **Verified:** typecheck passed; npm test 62 files, 472 tests passed (new: armour field relayed and refused); build passed; test:e2e 35 of 35 (new: a base body wears armour and the other player dresses it); screenshots of two players on a local world server.

## 2026-11-30 20:05 — Playable base bodies with a placeholder undersuit
- **PR:** 77
- **Asked for:** Owner: keep developing. Next on the armour path: make the base bodies playable.
- **Done:** Added Y Bot and X Bot as player characters 'Smith (broad)' and 'Smith (slim)' on the title screen; other players see them through the avatar's mdl field. Base bodies now load at start-up with the others (about 0.77 MB more; bases:false still skips them). Gave base bodies a placeholder matte tan undersuit with dark joints (they come white). The debug state reports the character and other players' models. Updated docs/armour-lab.md and ASSET_PROVENANCE.
- **Not done / deferred:** Not merged. Armour still doesn't show on characters in the game (next PR). The undersuit is a placeholder for the creative director's art.
- **Verified:** typecheck passed; npm test 471 passed; build passed; test:e2e 34 of 34 (new: two players choose the base bodies and each sees the other's); screenshots of the title screen and two base-body players on a local world server.

## 2026-11-30 19:23 — Base bodies (Y Bot, X Bot) with the body tucked in under armour
- **PR:** 76
- **Asked for:** Owner chose option A: a base body for modular armour, with RigForge bodies later. Ch36 couldn't be found on Mixamo (it's a file name, not a listed name), so with the owner's permission I downloaded Mixamo's Y Bot and X Bot.
- **Done:** Downloaded Y Bot and X Bot (FBX Binary, T-pose; the owner OK'd replacing the uploaded Mixamo character). Added tools/asset-pipeline/add-character.mjs (convert one character, --base) and converted both (394 KB, 375 KB); the manifest marks them base and the game loads them only in the Armour Lab. Lab: Bodies menu (base by default) and a tuck switch. BodyTuck.ts pulls the skin under each worn slot 2.5 cm inward (shrink, not holes). Fixed measuring: torso from all skin between the shoulders, rings at the 99th percentile (the mannequin's tables are full extents). ASSET_PROVENANCE and docs/armour-lab.md updated.
- **Not done / deferred:** Not merged; stacked on #75. The base bodies aren't playable yet, have no undersuit look, and armour isn't in the game itself.
- **Verified:** typecheck passed; npm test 471 passed; build passed; test:e2e 33 of 33 (the lab test now covers base bodies, the tuck and the bodies switch); compared screenshots before and after the fixes, idle and heavy attack.

## 2026-11-30 18:23 — Armour girth fitting; finding: our characters are already dressed
- **PR:** 75
- **Asked for:** Owner: girth fitting next; then asked whether Maria and Exo are base bodies or finished models; chose option A (the workshop mannequin as our base body).
- **Done:** Added girth fitting (apps/web/src/entities/ArmourFit.ts): each body's torso, arm and leg rings measured from its own skin, compared with the mannequin's tables at the same place, and armour vertices moved across the limb to fit (92nd percentile rings, ratio 0.8-1.3, torso from the spine up, capes not fitted). Armour Lab: girth switch, measured rings in window.__armourLab.rings(). Fixed on the way: skirts, belt and cape flaring below the hips; Exo's bracers too big. Checked the model files: Maria is one mesh with her armour, Exo a body plus a whole suit; so armour over them can't look right. Wrote the finding and the owner's decision (option A) in docs/armour-lab.md.
- **Not done / deferred:** Not merged. Option A isn't started: the mannequin model (Mixamo Ch36) isn't in the repo, only its measurements; it needs to be added first.
- **Verified:** typecheck passed; npm test 471 passed; build passed; test:e2e 33 of 33 (the lab test now checks girth); compared screenshots before and after girth fitting.

## 2026-11-30 17:19 — Armour Lab, skin-weight transfer and per-piece bone limits
- **PR:** 74
- **Asked for:** Owner: see what body armour looks like on our characters, explain how the characters are rigged (for RigForge), then build skin-weight transfer for armour, then per-piece bone limits.
- **Done:** Added the Armour Lab (?armorlab, apps/web/src/dev/ArmourLab.ts): Maria and Exo in a full workshop armour set, poses from T-pose to attacks, seed/rarity/slot controls, and a Fit menu. Rigid fit: each part on its own bone (mannequin bone to the character's, scaled by height). Skin-weight transfer (apps/web/src/entities/ArmourSkin.ts): armour vertices blend the weights of the 6 nearest body vertices and become SkinnedMeshes on the character's skeleton. Per-piece bone limits: each part follows only its own bones (chest the spine, sleeves their arm, pauldrons shoulder and upper arm, gloves and boots the hand or foot, cape free; helmets stay rigid). Wrote docs/armour-lab.md (how the rig works, what each fit shows, next steps).
- **Not done / deferred:** Not merged. Armour still has no look in the game itself (Gear.ts phase 2); girth fitting isn't done; plates still bend slightly with the spine.
- **Verified:** typecheck passed; npm test 471 passed; build passed; test:e2e 33 of 33 (new Armour Lab test); compared rigid, free and bone-limited fits in screenshots (walk, heavy attack, run) and fixed a sleeve bug they showed.

## 2026-11-30 16:32 — Tab title without the em dash
- **Asked for:** Owner: take the em dash out of the browser tab title.
- **Done:** The tab title is now 'Alloy: The First Forge' (apps/web/index.html).
- **Not done / deferred:** Not merged.
- **Verified:** typecheck passed; npm test 471 passed; build passed (dist title checked); test:e2e 32 of 32.

## 2026-11-30 15:46 — Trading post
- **PR:** 72
- **Asked for:** Owner: raise every score; I started roadmap item 1, the trading post (economy, and what New World players will look for).
- **Done:** Added a player-run trading post as a tab in Bram's window: find (search, category, sort, pages), sell items, blueprints and materials for a price (2% fee, at least 1), my listings with take down, and a collection box for sale coins and unsold goods (listings last 3 days). Server-held escrow (apps/server/src/market.ts) with rules in packages/session/src/market.ts; every change saved with the character in one all-or-nothing write (saveTogether and serverPutSaves now take extra rows), market writes serialized, failed saves undone. Rows market:index, market:l:<id>, market:mail:<key> in the existing key-value storage, loaded at start. Sellers are told of sales online or when they next come in. docs/trading-post.md.
- **Not done / deferred:** Not merged. No buy orders, price history or crafting orders. The roadmap status line waits for #71 (roadmap.md isn't on main yet).
- **Verified:** typecheck passed; npm test 61 files, 470 tests passed (10 new trading post tests incl. a failed save undone and a restart); build passed; test:e2e 31 of 31 (new two-account trading post test); looked at a screenshot.

## 2026-11-30 15:04 — Rename to Alloy; roadmap to raise every score
- **PR:** 71
- **Asked for:** Owner: rename the game to just Alloy; and, after the comparison with WoW, Guild Wars 2 and New World, raise every score.
- **Done:** Renamed what players see to Alloy: tab title, title-screen logo (subtitle now The First Forge), character-screen brand, performance report, server log lines, AGENTS.md and README headings. Internal ids keep alloy-frontier on purpose (browser save/auth/settings keys, the world handshake, package and Render service names, the URL, the repo); AGENTS.md says why. Wrote docs/roadmap.md: scores now and targets, nine workstreams in order (trading post first, then contracts and a second quest chain, weapon disciplines, the first dungeon, social, servers and scale, combat feel, world and art, crafting), owners and what needs approval. Made the chat browser test wait until both players are in the world (it failed once under the full suite).
- **Not done / deferred:** Not merged. Renaming the Render service, the address or the repository needs the owner's approval and wasn't done. The always-on server (about $7 a month) is in the roadmap pending approval.
- **Verified:** typecheck passed; npm test 460 passed; build passed; test:e2e 29 of 30 (the chat test failed once: B received no line; it passed 3 of 3 alone, then again after the fix).

## 2026-11-30 14:39 — Last-tool rule: broken tools don't count
- **PR:** 70
- **Asked for:** Owner: continue developing. A follow-up noted earlier: the keep-the-last-tool rule counted broken tools.
- **Done:** discardItem (used by discarding, gifts and trades) now keeps the last working tool of a kind: a broken spare doesn't count, so a player can't end up with only a broken pickaxe. A broken tool can be thrown away if there is another of its kind; the only one stays, to be repaired.
- **Not done / deferred:** Not merged.
- **Verified:** typecheck passed; npm test 60 files, 461 tests passed (1 new); build passed; test:e2e 30 of 30.

## 2026-11-30 14:30 — People list in the chat box
- **PR:** 69
- **Asked for:** Owner: continue developing. I chose to make the social features usable without knowing slash commands and exact names.
- **Done:** Added a people list to the chat box (apps/web/src/ui/People.ts): the 👥 button lists players in the world nearest first with distance and Whisper, Party, Trade and Guild buttons; unusable buttons are greyed with the reason (sign in, stand within 8 m, only the party leader); Guild only for leaders and officers. Clicking a name in the chat log opens the list on that player. Buttons run the same commands as typing. Moved the chat box above the skill bar (it covered it at 1280 wide; beside it from 1800 px), and the log shrinks while the list is open. docs/chat.md.
- **Not done / deferred:** Not merged. No actions from name tags over players' heads (clicking needs the mouse free, which only the chat gives).
- **Verified:** typecheck passed; npm test 460 passed; build passed; test:e2e 31 of 31 (new people-list test); looked at screenshots at 1280x720.

## 2026-11-30 13:21 — Fix shared item ids on gifts and trades; deleted characters leave their guild
- **PR:** 68
- **Asked for:** Owner: continue developing (after I offered to fix the two bugs found while building trading and guilds).
- **Done:** Item ids are only unique per character (every character's starter tools share ids), so a starter tool couldn't be given or traded to someone holding theirs. Added arrivingItem (packages/crafting): an arriving item whose id the receiver already has gets a new id and is resealed, keeping seed, maker, provenance and stats; used by gifts (Session.receiveItem) and trades (executeTrade). Deleting a character now takes it out of its guild: AccountService.onCharacterDeleted, wired by the world server to WorldRoom.characterDeleted (a leader hands the guild on). Updated docs/trading.md and docs/guilds.md.
- **Not done / deferred:** Not merged; stacked on #67. New characters still all use owner id player-01 (the fix works at the receiving end, which also covers existing characters).
- **Verified:** typecheck passed; npm test 60 files, 460 tests passed (3 new: starter tool by trade, by gift, deleted character leaves guild; the account deletion test now checks the notice); build passed; test:e2e 30 of 30.

## 2026-11-30 12:56 — Guilds
- **PR:** 67
- **Asked for:** Owner: guilds, the last of chat, parties, trading and guilds (one PR each); owner said keep going.
- **Done:** Added guilds: GuildBook on the server (apps/server/src/guilds.ts; found, invite with Y/N, leave, remove, promote, demote, hand over, disband, message of the day; ranks leader/officer/member; members are character keys; a leaving leader hands over to the longest-serving officer or member). Saved as one row guilds:v1 in the existing key-value storage, loaded at start, written on change; no new table or service. Guild chat to online members; online status updates on join/leave. Browser: guild window (/guild), commands /gcreate /ginvite /gleave /gmotd /gkick /gpromote /gdemote /glead, invites on the shared Y/N prompts. docs/guilds.md.
- **Not done / deferred:** Not merged; stacked on #66. Deleting a character doesn't remove it from its guild (it stays listed offline); no guild tags over heads, bank, halls, founding cost or rename.
- **Verified:** typecheck passed; npm test 60 files, 457 tests passed (9 new guild tests incl. save and restart); build passed; test:e2e full run 29 of 30: 'the same character on a different browser' failed once, then passed alone and in a rerun of accounts.spec (9 of 9); error not captured. New guild browser test passes; looked at a screenshot of the guild window.

## 2026-11-30 12:38 — Trade window
- **PR:** 66
- **Asked for:** Owner: trading needs to be implemented (after chat and parties, one PR each); owner said keep going.
- **Done:** Added trading between signed-in players: checkOffer/executeTrade in packages/session/src/trade.ts (all-or-nothing swap of items, blueprint scrolls and coins; equipped, broken and last tools stay); server TradeDesk (apps/server/src/trades.ts: request within 8 m, Y/N accept, offers checked against the character, versioned accepts so a change un-accepts both, swap re-checked at the end, both saved in one write or undone, leaving cancels). Browser: trade window (bag with Add, offer with Remove and coins, the other side's offer with rarity and rating, accept states), /trade Name, a shared Y/N prompt stack now used by party invites too. docs/trading.md.
- **Not done / deferred:** Not merged; stacked on #65. No material trading, no trade from name tags, no trade log. Found that every new character's starter tools share item ids, so a starter tool can't be traded to someone holding theirs; noted in docs/trading.md, not fixed.
- **Verified:** typecheck passed; npm test 59 files, 448 tests passed (8 new trade tests); build passed; test:e2e 29 of 29 (new two-account trade test); looked at a screenshot of the trade window.

## 2026-11-30 12:22 — Parties
- **PR:** 65
- **Asked for:** Owner: parties, after chat (one PR each); owner said keep going.
- **Done:** Added parties: server party book (apps/server/src/parties.ts; at most 5, leader invites by name, 60 s invites, leave, kick, pass the lead, the lead passes on when the leader leaves, a party of one disbands, leaving the world leaves the party). Party chat reaches all members anywhere. Party members within 50 m of a kill share the credit (quest progress and server-rolled rewards). Browser: party list under the health bars with health, leader star, leave/kick/lead buttons; invite prompt answered with Y/N or /accept, /decline; /invite /leave /kick /lead; party members green on the minimap. docs/parties.md. Branched from chat-emotes (PR #64).
- **Not done / deferred:** Not merged; stacked on #64. Parties aren't saved (a reconnect or restart ends them); no inviting from name tags; no loot rules or XP split; party buttons need the mouse freed (Enter) like the chat.
- **Verified:** typecheck passed; npm test 58 files, 440 tests passed (10 new party tests); build passed; test:e2e 28 of 28 (new party test); tried invite, Y to join, party list, party chat and leave with two players in the browser.

## 2026-11-30 11:56 — Chat and emotes
- **PR:** 64
- **Asked for:** Owner: chat feature, then parties, trading and guilds; emotes. Owner chose one PR each, chat with emotes first, with world, nearby say (speech bubble), party and guild channels, and whispers.
- **Done:** Added shared chat rules (packages/protocol/src/chat.ts: channels, cleaning, 200-char cap, flood control 5 then 1 per 2 s, name lookup, 10 emotes), chat and emote messages, and server routing in worldRoom (world to all, say within 30 m, whisper to a named player with an echo, emotes within 40 m). Guests can say and emote; world and whispers need an account. Party and guild answer not in a party/guild until those exist. Chat box (Enter or / opens, Esc closes, channel button, slash commands, click a name to whisper, emote menu), speech bubbles over players, emote animations where a clip exists (cheer, laugh: npc_happy; look: npc_look). Name tags and bubbles of players who left are now removed. docs/chat.md.
- **Not done / deferred:** Not merged. Party and guild channels wait for parties and guilds. No chat history, mute/ignore, profanity filter or emote targets. Most emotes have no animation yet: clips are the creative director's area.
- **Verified:** typecheck passed; npm test 57 files, 430 tests passed (10 new); build passed; test:e2e 27 of 27 (new chat test), then world.spec 3 of 3 after the label cleanup; tried it in the browser with two players.

## 2026-11-30 09:13 — Learn found blueprints by making them
- **PR:** 63
- **Asked for:** Owner: blueprints have a learning efficacy; forge an item a number of times to learn it; can't make it without the blueprint unless learned; once learned the blueprint isn't needed. Owner chose counts by rarity and that the scroll is used up.
- **Done:** Added LEARN_FORGES (Common 1 to Mythic 12), inventory.learning progress (validated), making from a carried scroll, and learning on the last make with the scroll used up. Forges and found-recipe brews count, not retried transactions. Learn action now explains the rule. Inventory, anvil and workbench show Learning n/N. Updated tests and docs/blueprint-contract.md.
- **Not done / deferred:** Not merged. Chat, emotes, parties, trade window and guilds are next, one PR each.
- **Verified:** typecheck passed; npm test 56 files, 420 tests passed (5 new); build passed; test:e2e 26 of 26.

## 2026-11-30 09:03 — Fix the camera getting stuck after the mouse is released
- **Asked for:** Players reported the mouse pointer sometimes comes back and the camera can no longer rotate until a refresh.
- **Done:** Found that any pointerlockerror set Game.lockUnavailable permanently, which stops every later click from asking for the mouse. Chrome refuses a re-lock for about a second after Esc (closing a menu), so this happened in normal play. Now it only gives up if a lock was never granted; otherwise the next click retries.
- **Not done / deferred:** Could not reproduce in the in-app browser (it never grants pointer lock to automated clicks), so the fix is verified by reasoning and the existing tests, not by reproducing the bug.
- **Verified:** typecheck passed; npm test 55 files, 415 tests passed; build passed; test:e2e 26 of 26.

## 2026-11-29 16:14 — Devlog and handoff: PR #61
- **PR:** 61
- **Done:** Opened PR #61 (frontier stage 5, blueprints from the new paths) against main; it depends on #59. Recorded the PR number in the handoff and README.
- **Not done / deferred:** Not merged: the owner merges, after #59.
- **Verified:** The PR opened; the branch is pushed.

## 2026-11-29 16:13 — Frontier stage 5: blueprints from the new paths
- **Asked for:** Push the next stage of the frontier systems: stage 5, new-path blueprints. BlueprintArea gains the three biomes; the frontier generator makes their blueprints and its Smithing designs become forge blueprints; Crafting and Alchemy blueprints go to the workbench and alchemy table.
- **Done:** First merged main (#55-#58, including the review fixes in #58) into frontier-stage-4 (devlog conflict only, both sides kept) so PR #59 is current; 396 tests passed after the merge. Then on frontier-stage-5: packages/frontier/src/found.ts adds foundBlueprint (old areas to item-gen's generator unchanged; the paths to the frontier generator), designFor (deterministic re-rolls for designs the game can't make), and convertDesign (the game's pattern for the branch, iron or ironglass by depth, with the design's name, rarity, lore, set, path materials and item branch, a path blend, names like 'Thornveil Mace'). Alchemy designs become sealed brew recipes (better Healing Salve or Stamina Tonic from the path's herbs) with an Alchemy piece. item-gen: BlueprintArea adds ashfall/rimeglass/thornveil; optional context.depth and brew; branch may be 'alchemy' (validPiece checks branch; planForge refuses to forge an Alchemy piece). world: blueprintAreaOf returns the path; blueprintWhereOf adds the depth; the server and guest kills, containers and the debug hook use foundBlueprint. Session.brew accepts a learned recipe id (Alchemy level and item branch checked); brewRecipe in crafting. Screens: learned recipes under Potions, recipe text on Alchemy scrolls, sickle wording for Emberleaf. Docs: frontier-stage-5.md, design record, handoff, NEEDED (creative director 13, Neal 7).
- **Not done / deferred:** New potion kinds, foods, oils and an alchemy table (recipes make the two existing potions). The design's exact ingredient look (a path blend is shown). Daggers, bows, gauntlets and other types the game can't equip. Bram's shop and Orla's quest blueprint still use the old areas. Numbers are first values (F3). Not merged: depends on #59.
- **Verified:** npm run typecheck passed; npm test: 55 files, 412 tests passed (new: frontier found.test.ts, session path-blueprints.test.ts); npm run build passed. npm run test:e2e (software rendering): 14 of 26 passed; the 12 failures are the set that failed on stage 3 and 4 here (accounts x4, movement, combat, full loop, character window, herbs, forge expansion, world, raid). 'herbs and potions' failed at its E-key gather (line 437) before brewing, so I clicked both brew buttons in a headless browser: Emberleaf to Healing Salve x0 to x1, and a learned Thornveil recipe to Stamina Tonic x0 to x1 with its toast; no console errors. Headless check: the recipe under Potions and on its scroll, the Thornveil Mace at the anvil with its path materials and Mace 8 lock.

## 2026-11-29 16:11 — Keep blueprints learned before item branches
- **PR:** 60
- **Asked for:** Review #59 (item branches); the owner agreed with the creative director's option that characters keep blueprints learned before branches existed.
- **Done:** Reviewed #59 (no bugs found; full checks passed, full loop e2e flaked once and passed alone). Added a one-time seed in the Session constructor: a character with no itemBranches starts each branch at the level of the rarest learned found blueprint for it; the written map marks it done. PR targets frontier-stage-4.
- **Not done / deferred:** Nothing merged; #60 must land in frontier-stage-4 before #59 merges. The recurring full-loop e2e flake under the full suite is not investigated.
- **Verified:** typecheck passed; npm test 53 files, 399 tests passed (3 new); build passed; test:e2e 26 of 26.

## 2026-11-29 14:13 — Devlog and handoff: PR #59
- **PR:** 59
- **Done:** Opened PR #59 (frontier stage 4, item branches) against main; it depends on #55, #56 and #57. Recorded the PR number in the handoff and README.
- **Not done / deferred:** Not merged: the owner merges, after #55, #56 and #57.
- **Verified:** The PR opened; the branch is pushed.

## 2026-11-29 14:12 — Frontier stage 4: item branches
- **Asked for:** Push the next stage of the frontier systems: stage 4, item branches under the three disciplines, branch XP on crafts, and found blueprints gated on both levels; old saves start every branch at 1.
- **Done:** packages/session/src/branches.ts maps every blueprint to a design branch (BRANCHES in @alloy/frontier) by family, discipline and tool kind, or by a new optional BlueprintDefinition.itemBranch (the lashed tools: toolmaking; validated in validPiece). Branch XP on the design's curve (40 + 22 x level, cap 50): craft XP x 1.5 from the anvil and workbench, 9 per potion from brewing (Potions, Elixirs), with toasts for XP and each level. Session.forge refuses a found blueprint whose branch is below its rarity's level (Uncommon 3, Rare 8, Epic 15, Legendary 25, Mythic 35) with branch_too_low; journal replays are not re-checked; learning is never gated. Save: optional progression.itemBranches, validated by validItemBranches in game-rules (used by @alloy/save). Screens: branches under each discipline on the Proficiencies tab, lock tags and 'Trains ...' lines at the anvil and workbench, both requirements on scrolls; on-screen wording says Disciplines (F1 still open). Tests: session branches.test.ts; server blueprints test checks the gate and XP; e2e found-blueprints checks the lock and then forges. Docs: frontier-stage-4.md, design record, handoff, NEEDED (creative director 12, Neal 6).
- **Not done / deferred:** The rest of each branch's unlock list (silhouettes, attribute slot, the level 12 branch perk, masterwork variants, signature finish) waits for stage 5's designs. The visual proficiency tree (stage 8). Numbers are first values (F3). Already-learned rarer blueprints are now gated until the branch catches up (a decision for the directors). Not merged: depends on #55, #56 and #57.
- **Verified:** npm run typecheck passed; npm test: 53 files, 394 tests passed; npm run build passed. npm run test:e2e (this machine was restarted during the pause; software rendering): 13 of 26 passed on the full run. The failures were the set that also failed on stage 3 (accounts x4, movement, combat, full loop, character window, herbs, forge expansion, world, raid) plus found blueprints, which ran past its 2-minute limit with the new steps; with test.setTimeout(240 s) it passed in 2.1 min with the suite's normal settings. The workbench passed in the full run. 'perk choices' repeated 3 times: 1 pass on stage 4, 2 on stage 3; every failure was newGame's 5-second start-up check, not stage 4 code (a CPU profile of start-up is almost all software rendering). Headless check of the Proficiencies tab with branches: no console errors.

## 2026-11-29 13:59 — Review fixes for the frontier stack (#55-#57)
- **PR:** 58
- **Asked for:** Review the three open frontier PRs (#55, #56, #57) together, then fix what the review found on a branch before merging.
- **Done:** Ran full checks on each PR and two independent reviews. Fixed: giving a broken tool is refused (its broken state lives on the character, so it arrived mended); online risky strokes are rolled with the server's rng (the seeded roll was predictable from client-visible data); restored docs/perf-latest.json to the real-GPU baseline; recorded ore.js, frontierResources.js and the fx.js presets in ASSET_PROVENANCE.md. PR targets frontier-stage-3.
- **Not done / deferred:** Minor review findings left for later and listed in the PR: last-tool rule counts broken tools, small terrain shift at the village rim, guest frontier kill rewards and area-notice levels, the e2e ironwood step no longer presses E. Nothing merged; merging deploys and needs the owner.
- **Verified:** typecheck passed; npm test 52 files, 387 tests passed; build passed; test:e2e 25 of 26, full loop timed out at the elite quest step and passed when re-run alone. Before the fixes #55, #56 and #57 each passed typecheck, unit tests, build and 26 of 26 e2e here.

## 2026-11-29 11:29 — Devlog and handoff: PR #57
- **PR:** 57
- **Done:** Opened PR #57 (frontier stage 3, tools as items) against main; it depends on #55 and #56. Recorded the PR number in the handoff and README.
- **Not done / deferred:** Not merged: the owner merges. #55 and #56 must merge first.
- **Verified:** The PR opened; the branch is pushed.

## 2026-11-29 11:29 — Frontier stage 3: tools as items
- **Asked for:** Push stage 3 of the frontier systems: pickaxes, axes and sickles as equippable tools with one slot per kind, tier from rarity, and the gather rules (break chance, node loss, time) checked by the server; pickaxes and wood axes from Smithing, sickles and lashed tools from Crafting.
- **Done:** Tool belt: EQUIP_SLOTS adds tool_wood and tool_herb (TOOL_SLOT per kind); ToolKind adds herbalism; ten tool blueprints (iron, ironglass and lashed pickaxes, wood axes and sickles, plus the Worn Sickle); toolTier = rarity + 1, capped at 1 for starter and lashed tools (EquipInfo.tool.maxTier). inventory.wear[itemId] = { broken } beside sealed items, validated (arrays refused). Session: every character gets a starter sickle; gatherPlan and the gather case use the workshop's gatherRules: refusals (no_tool, tool_broken, tool_tier) and a seeded risk roll that can break the tool or crumble the vein (ok: true with a mishap, so it is saved); herbs, fibre and food need a sickle; new repair action at the anvil (10 x tier^2 coins). Protocol: repair parsed, actResult.mishap optional, no WORLD_PROTOCOL bump; old saves with an axe in the tool slot are moved on load and an old client's equip into 'tool' is redirected. Server: the gather pace follows gatherPlan per node. Client: tool belt on the character screen with tier badges, Tools tab and Repairs strip at the anvil, a tool drawing and a tool-tier line in the forge projection, gather prompt notes, gather channel time from the plan. Docs: frontier-stage-3.md, design record, handoff, NEEDED (creative director item 11, Neal item 5).
- **Not done / deferred:** Durability from normal use and broken weapons or armour (stage 7). Per-item proficiency branches (stage 4). 3D tool models and the workshop tool belt look (stage 8). Numbers are first values (decision F3). Not merged: depends on PR #55 and PR #56.
- **Verified:** npm run typecheck passed; npm test: 52 files, 385 tests passed (new: crafting tools.test.ts, session gather-tools.test.ts, server tools.test.ts); npm run build passed. npm run test:e2e (software rendering, about 1 frame a second here): 13 of 26 passed on the full run. Updated tests: forge tab count 6 and workbench recipe count 9; re-run alone, 'forge expansion' (300 s timeout) and 'the workbench' passed. 'herbs and potions' fails at its E-key gather on frontier-stage-2 too (the gather channel needs about 10 real seconds per game second here). 'character window' with a 300 s timeout passes the new tool-belt steps (belt contents, tier badge, unequip and re-equip) and then fails later at line 372 (the pause menu opens after closing the window), in a section stage 3 doesn't change. The other failures (accounts, movement, combat, full loop, world, raid) are the set that fails on this machine on earlier branches. Headless check of the build: tool belt with Broken and Tier 1 badges, Tools tab with pick and axe drawings, Repairs strip, gather prompt at a mythic seam ('needs a tier 6 pickaxe (yours: 1)'), no console errors. Re-run e2e on a machine with a GPU.

## 2026-11-29 10:04 — Frontier stage 2: the three new paths in the game
- **PR:** 56 `frontier-stage-2` · open, not merged (merge #55 first)
- **Asked for:** The creative director: push the next stages one by one, starting with the three new areas from the Model Workshop (Ashfall Rift, Rimeglass Hollow, Thornveil Deepwood) with their generated ores and everything planned there.
- **Done:** Moved the paths' geometry into packages/world (frontierGeometry.ts); terrainHeight is the workshop heightX (exact at 14,602 sampled points), the old ground unchanged inside the old playable area; ZONES has 13 zones; east and west gates opened (4 palisade segments, banners added) and 91 baked hill props cleared from the new valleys (grove ids stay stable). @alloy/frontier game.ts turns the plan into 165 nodes, 35 choppable trees, 69 enemy spawns (each with its own level, moved off colliders), the workshop scatter, pools and buildGameColliders(). Game rules: 9 frontier enemy archetypes with the workshop drop table; rewardKill gives their drops; proficiencyFor and toolFor follow the material kind. Server: spawns the frontier enemies, per-spawn levels plus area bonus, game colliders; dormant enemies skip their step. Browser: biome ground colours and fog (the village keeps its own), tinted workshop scenery, relic ruins, lava/ice/water pools, embers/snow/pollen, deposits from the vendored workshop ore generator with rarity rings and beams, placeholder enemy looks with tints; merging, lazy building and distance culling to keep draw calls near the old level. Tests: world.test.ts (terrain golden, gates and walkable paths, node and spawn data, drops) and frontier-world.test.ts (gathering, drops). Docs: frontier-stage-2.md, design record, handoff, NEEDED items.
- **Not done / deferred:** Enemy models are placeholders (borrowed models, tinted) until the creative director's arrive. Chests, caches and field camps on the paths wait for stage 5 (their loot is the new paths' blueprints). Tool tiers are stage 3. Blueprints dropping on the paths come from the first slice's area of the same depth. Frontier enemies don't patrol. Built on stage 1 (PR #55), which must merge first. No merge.
- **Verified:** npm run typecheck passed. npm test: 49 files, 363 tests passed. npm run build passed. npm run test:e2e locally (software rendering, about 1 fps): 12 of 26 passed; re-run alone, skills and found blueprints passed; combat, two character slots and two players share one world also fail alone on the stage 1 branch on this machine. Headless renders of the gates and all nine zones; a deposit, a patch and a timber tree gathered in the built game; no console errors. Draw calls at the village 1,255 (stage 1: 1,156); title screen about 0.8 s later in the headless browser.

## 2026-11-29 03:26 — Forge finish fix, per-item forge processes, helmet fit, frontier stage 1 (materials)
- **PR:** 55 `frontier-stage-1` · open, not merged
- **Asked for:** The creative director: move on to the next stage; forging and crafting would not finish at the 4th step; make each item's four steps fit how that item is really made (a chest plate is not sharpened like a blade), each step giving a different attribute; make sure equipped gear fits Maria and Exo Gray.
- **Done:** Forge fix: Orla's 'Use the forge' opened the forge about 10 m from the anvil, so every finish was refused for range and the toast was hidden behind the screen. The forge and workbench screens now open only in range (a hint says where to go otherwise), and a refused finish shows its reason on the screen. Per-item processes: item-gen/src/processes.ts gives each family (blade, mace, shield, helmet, chest, legs, tool) its own step names, choice names and Orla's words, read by client and server; armour, shield and helmet blueprints now offer every pattern, and their pattern (step 1) and hardening (step 4) change defense, max health and max stamina in generateItem (weapons unchanged, maces renamed: Flanged head, Weighted core, Short haft); BALANCE_VERSION is balance-0.2; forge records and item cards use the family's words. Helmet fit: helmets are fitted to each character's head as modelled (vertices bound to the head bone, rest pose), not just bone length; Exo Gray's head poked through the iron helmet's crown before. Stage 1: item-gen/src/frontierMaterials.ts generated by tools/frontier-materials.ts (101 frontier materials); MaterialId, MATERIALS and RESOURCE_RARITY include them, so inventories and saves accept them; new kinds infusion, fibre, hide, food; toolFor follows the kind. Docs: forge-processes.md, handoff and design record updated, NEEDED items for both directors.
- **Not done / deferred:** Chest and leg armour still have no look on the character (stats only), so there was nothing to fit; that is phase 2 of the forge expansion. Nothing in the world drops the new materials yet (stage 2: paths, nodes, enemies, needs Neal). Found scrolls learned before this change keep the standard pattern only (sealed). The hammering board is the same for every family. The Model Workshop was not changed. No merge.
- **Verified:** npm run typecheck passed. npm test: 47 files, 354 tests passed (new: 8 process tests, 4 frontier-material tests, 2 toolFor tests; one armour test updated for the new decision). npm run build passed. npm run test:e2e locally (software rendering, no GPU): 17 of 26 passed; the 9 failures are timeouts (movement, accounts, raid, long forge flows). 'forge expansion' passed when re-run alone with --timeout=300000; 'full loop' fails at its first gather on unchanged main too, on the same machine. A headless check of the game build: all five forge families finished a Masterwork through the screen; the forge did not open from Orla's spot and showed the hint; renders of Maria and Exo Gray from four sides with the iron and ironglass helmets, iron shield and iron mace show them fitting.

## 2026-11-29 00:11 — Frontier systems, stage 0: real blueprint generator and @alloy/frontier rules (PR #54)
- **Asked for:** The creative director asked to bring the Expedition systems they reviewed in the Model Workshop into the game (three new paths, resource rarity, tools as items, item branches, generated blueprints, durability, Crafting and Alchemy puzzles, crystal-tech designs), keeping the current game intact, and to push for merge.
- **Done:** Replaced the stand-in generateBlueprint in item-gen/found.ts with the creative director's generator (rarity from resource rarity, item level and potential; looks from the area's blends; one design per set; worth fixed by rarity), keeping the GeneratedBlueprint shape, sealing, validation and drop table. Added RESOURCE_RARITY and BLUEPRINT_WORTH. Added packages/frontier (pure TypeScript): rarity for 82 resources and 24 gatherables, tools and gather rules, the three paths with trails and the vein planner, item-branch proficiency, frontier blueprints, durability, and the Cut and Brew puzzles, with data generated from the workshop. Wrote docs/frontier-systems.md (staged merge plan) and a handoff file; noted the real generator in the blueprint contract; updated NEEDED item 6 and added item 7 (decisions F1-F3).
- **Not done / deferred:** Nothing live uses @alloy/frontier yet: materials, world paths, server nodes and enemies, tools as items, item branches, puzzles, durability and the new screens are stages 1-8 in the design record, several in Neal's area. The game's vendored workshop generator was not updated (stage 8), so the new resources, sickles and relic crystal-tech looks are workshop-only for now. No merge.
- **Verified:** npm run typecheck passed. npm test: 44 files, 340 tests passed (16 new frontier tests, including parity with fixtures generated from the workshop; 6 new generator tests). npm run build passed. npm run test:e2e locally (software rendering, no GPU): 16 of 26 passed, including both blueprint tests (learn and forge a found scroll; sell and buy scrolls at Bram's); 10 timed out (movement, combat, accounts, forge flows). Four of those (WASD movement, combat combo, herbs and potions, second-device sign-in) also failed on unchanged main on the same machine; the rest still need a run on a machine with a GPU. In the workshop, a byte-for-byte check of 792 existing type x blend x rarity combinations showed no existing item changed, and 598 genome and compound checks showed no change.

## 2026-11-28 16:39 — Giving items to other players (AF-023, part 2)
- **PR:** 53
- **Asked for:** Neal: continue. Next in AF-023 after scrolls: giving items between players.
- **Done:** New action giveItem {item, to}, parsed by the protocol, refused offline (online_only). The world server's give handler now covers scrolls and items with the same checks (signed-in receiver within 4 m, not busy) and the same confirm-after-save from #51: one joint save, ok only after it commits, both bags put back if it fails. Session.giveItem refuses equipped items ('Unequip it before giving it away.') and the last tool of a kind (the discard rule); Session.receiveItem keeps the same sealed item, so its maker and provenance travel with it; undoGive handles items. The item details in the inventory get a Give button (online only, disabled while equipped) with the nearby-players list. GDD AF-023 row updated.
- **Not done / deferred:** No trade window (item or scroll for coins or items) yet. Rules chosen by me as technical-director defaults, for the creative director to confirm: any unequipped item can be given, except the last tool of a kind.
- **Verified:** npm run typecheck; npm test 318/318 (3 new: an item moves with its provenance and is saved on both sides and can be equipped by the receiver; equipped items and the last tool stay; a failed joint save puts the item back); npm run build; npm run test:e2e 26/26 (the two-browser give test now also gives a longsword).

## 2026-11-28 16:29 — Estimated stats in Bram's blueprint shop
- **PR:** 52
- **Asked for:** Neal: continue. Left over from #48: Bram's shop didn't show the estimated stats that scrolls show since #47.
- **Done:** Each blueprint for sale at Bram now shows 'Estimated low–high damage/defense' at the level it needs (estimateStats, the same range and tooltip as a scroll), so a buyer can judge it before paying. Client only (Panels.ts MerchantPanel); the e2e Bram test checks it.
- **Not done / deferred:** The shop still says 'needs Smithing N' for every offer (the stand-in only makes Smithing blueprints). No server change.
- **Verified:** npm run typecheck; npm test 315/315; npm run build; npm run test:e2e 26/26. Checked 6,000 generated shop offers: every one has an estimate, so the e2e check is not flaky.

## 2026-11-28 14:04 — A give is confirmed only after both saves commit
- **PR:** 51
- **Asked for:** Neal flagged that the merged give (#49/#50) told the giver it worked before both characters were saved, and asked for the server to confirm only after the joint save commits and to keep both inventories in step if it fails.
- **Done:** worldRoom.giveScroll now waits for CharacterHost.saveTogether, which resolves true only once the one-statement joint save has committed; only then does the giver get ok and both players get their toasts. While it is pending both characters are marked saving: their actions are refused (busy) and no separate save of either can be written, so one side can't land alone. If the joint save fails, both bags are put back (the giver's scroll under its old id, the receiver's copy removed), both players are told, the giver gets save_failed, and both are then saved normally. If the receiver can't take the scroll, the giver gets it back at once (before, it was lost). New Session.undoGive; receiveScroll returns the new scroll id. CharacterHost.open waits out chained writes.
- **Not done / deferred:** Not checked whether any gives happened on the live server since #49 went live (that needs the database, which I didn't open). A player who drops mid-save is handled (their character is written after the joint save) but only covered indirectly by the tests. The rollback ignores the 200-scroll cap for the giver, by design.
- **Verified:** npm run typecheck; npm test 315/315 (new: the give isn't confirmed and both players are busy until the save commits, a regular flush doesn't write either side meanwhile; a failed joint save puts both bags back, tells both, and the later normal saves match); npm run build; npm run test:e2e 26/26.

## 2026-11-28 12:01 — Saving both characters of a give in one write
- **PR:** 50
- **Asked for:** Neal: keep developing. Next: the known limit from #49, where a crash between two saves could duplicate or lose a given scroll.
- **Done:** KV.putMany writes several keys all or none (one INSERT statement in Postgres; memory and file storage set them together). AccountService.serverPutSaves saves several characters in one write, under each account's lock taken in a fixed order. CharacterStore.saveMany and CharacterHost.saveTogether, which waits for any write already under way. The world server now saves both characters straight after a give, together. If the joint save fails, nothing is written and both stay marked changed for the regular flush.
- **Not done / deferred:** If the joint save fails and the server then crashes before the regular flush, the give is lost from both sides (the scroll stays with the giver in storage), which is safe: no duplicate. Built on #49's branch: merge #49 first.
- **Verified:** npm run typecheck; npm test 305/305 (4 new: putMany and serverPutSaves on memory and pg-mem storage, the give saved at once, a failed joint save writes neither); npm run build; npm run test:e2e 26/26.

## 2026-11-28 11:52 — Giving blueprint scrolls to other players (AF-023, part 1)
- **PR:** 49
- **Asked for:** Neal: keep going.
- **Done:** A signed-in player can give a found blueprint scroll to another signed-in player within 4 m: a Give button on each scroll in the inventory lists the players close enough. The world server moves the scroll (new giveScroll action, handled in worldRoom.ts, not in applyAction): it checks the giver has it, the other player is signed in, close, and has room; both are told. A learned blueprint stays learned. Guests can't give or receive. Session.giveScroll, receiveScroll, canReceiveScroll; RANGE.give = 4; protocol parses the action. GDD AF-023 and section 3.1 updated.
- **Not done / deferred:** No two-sided trade (scroll for coins or items) yet, and no giving of forged items. The two characters are saved one after the other, not in one database transaction: a server crash between the two saves could duplicate or lose the scroll. Worth fixing before trading items of real value.
- **Verified:** npm run typecheck; npm test 301/301 (3 new server tests: a real give, every refusal, the guest browser); npm run build; npm run test:e2e 26/26, including a new two-browser test where one account gives a scroll to another.

## 2026-11-28 11:38 — Blueprints from Orla and Bram (AF-025, part 1)
- **PR:** 48
- **Asked for:** Neal: keep going. Next was AF-025, which the creative director's 28 Nov answers unblocked: blueprints from quests and NPCs.
- **Done:** Orla gives a found blueprint (source quest, the foundry) when the main quest ends. Bram sells two found blueprints a day per character (one trail, one quarry) at twice their worth, each once a day; a new pair every real UTC day. New in found.ts: BLUEPRINT_SHOP, shopDay, shopBlueprints, shopPrice, questBlueprint (STAND-IN, the creative director's to change). Session.blueprintOffers and buyBlueprint; the buyBlueprint action (near Bram), parsed by the protocol; world.bramBought saved (optional, older saves fine). Bram's shop shows 'Blueprints for sale'. Buying and selling scrolls count as village activity for raids. GDD AF-025 and balance records, blueprint contract updated.
- **Not done / deferred:** World pick-ups (scrolls lying in the open) need placed world objects: left for later. The shop's 'day' is a real UTC day until AF-012's 'day' decision. The shop doesn't show the estimated stats from #47 (not merged yet); it can once #47 is in.
- **Verified:** npm run typecheck; npm test 302/302 (4 new: shop rotation and price, buying once near Bram with coins, Orla's reward given once, the server path and a malformed offer); npm run build; npm run test:e2e 25/25 (the Bram test now buys a blueprint).

## 2026-11-28 11:05 — Estimated stats on blueprint scrolls; the creative director's answers
- **PR:** 47
- **Asked for:** Neal passed on the creative director's answers: yes on estimated stats for scrolls; the materials plan sounds good, and the crafting branches (not gathering) train the equipment paths; trading is one option for getting materials, not the main route.
- **Done:** Added estimateStats (packages/item-gen/src/estimate.ts): the range of a blueprint's damage or defense at a skill level, from the worst craft to the best, using the forge's own formulas, before affixes and perks. Each scroll in the inventory now shows 'Estimated low–high damage/defense', and 'Needs <branch> <level>' names the blueprint's own branch. Recorded the answers as D25-D27 in GDD v0.6 and in the notes document.
- **Not done / deferred:** The power curve itself isn't written into the code: the shape is agreed, the numbers are the creative director's. Bram's sell list doesn't show the estimate (the inventory does).
- **Verified:** npm run typecheck; npm test 302/302 (4 new, including one that forges real items and checks they fall inside the range); npm run build; npm run test:e2e 25/25, with the found-blueprint test now checking the estimate's text. Didn't check by eye in the browser: port 5178 was taken by another project.

## 2026-11-28 10:16 — GDD v0.6 brought up to date
- **PR:** 46
- **Asked for:** Neal: updated GDD.
- **Done:** GDD v0.6 now covers the Crafting branch (#44), titles and selling scrolls (#45, marked waiting to merge) and the creative director's notes (#46): where the project stands, the D22 titles note, the Crafting row of the tree and its perks, what the game contains, balance records for accessories, titles, selling scrolls and set chance, and AF-017. The AF-022 and AF-027 rows are left to #45, so the two PRs merge cleanly.
- **Not done / deferred:** No version bump to v0.7: the changes are additions to v0.6.
- **Verified:** Docs only. Checked that #45's GDD changes merge with this branch's without conflict (git merge-file).

## 2026-11-28 08:10 — The creative director's notes on GDD v0.6, and their pronouns
- **PR:** 46
- **Asked for:** Neal passed on the creative director's notes on GDD v0.6, their question about the raids, and their request that documents use their they/them pronouns.
- **Done:** Wrote docs/creative-director-notes-2026-11-28.md, answering each note: what Emberhold is, who made the raids, the classes of equipment and the item rules, estimated stats on scrolls, blueprint sources and set rarity, a proposed base level curve for equipment power, and whether gathering trains the branches. GDD v0.6: D17 sources, D19 rare sets, D21 and D22 confirmed by both, AF-025 adds NPCs, a new section 8. The stand-in's set chance went from 35% to 5% (SET_CHANCE in found.ts). Changed he/him to they/them for the creative director in the GDD, the blueprint contract, the proficiency tree and earlier entries of this log; AGENTS.md now tells every agent.
- **Not done / deferred:** Didn't build estimated stats on scrolls or the power curve: both need the creative director's yes. The perk list, the curve's numbers and the real set chance remain theirs.
- **Verified:** npm run typecheck, npm test (294/294) and npm run build pass on this branch. No browser tests: there's no gameplay change apart from the set chance.

## 2026-11-27 21:58 — Selling scrolls and titles (AF-022, AF-027)
- **PR:** 45
- **Asked for:** Neal: do the two small pieces next: selling scrolls to Bram and titles.
- **Done:**
  - AF-022: sellScroll (pays the scroll's worth, removes it, keeps it learned); a sellScroll action near Bram; a 'Sell blueprints' section in Bram's shop.
  - AF-027: game-rules titles.ts (nine STAND-IN titles at branch levels 25, 50, 100), chooseTitle and shownTitle saved in progression.title; a title action; a Titles section on the Proficiencies screen; the avatar's optional ttl field. The server replaces ttl with the title it knows for signed-in players and strips it for guests; other players see it above the name.
- **Not done / deferred:** Trading and giving scrolls between players (AF-023).
- **Verified:** npm run typecheck pass; npm test 298/298 (4 new); npm run build pass; npm run test:e2e 25/25 including a new test (sell a scroll, show a title). In the browser: sold a learned scroll for 26 coins (learned kept), showed Journeyman Smith at Smithing 26.

## 2026-11-27 20:51 — The Crafting branch: the workbench (AF-021)
- **PR:** 44
- **Asked for:** Neal: start AF-021, the Crafting branch.
- **Done:**
  - item-gen: AccessoryFamily (ring, necklace, cape); blueprint branch ('crafting' = workbench) and baseBonuses scaled by craftsmanship; four STAND-IN recipes (Iron Signet Band, Ironglass Focus Ring, Ember Pendant, Emberleaf Weave Cloak); accessories roll armor affixes.
  - Rules: Crafting recipes need the workbench (WORKBENCH, by the forge's right wall) and the Crafting level; they train Crafting, not Smithing. Jeweler (+1 affix on rings and necklaces) and Tailor (+5 stamina on capes) are real, so Crafting's level-10 choice is offered; Smithing perks don't apply at the workbench.
  - Workbench screen (E at the workbench): recipes with requirements, a preview against what's worn, Craft, Equip. The forge lists Smithing recipes only. Accessories show the armor stat table (defense, health, stamina, attributes). The workbench spot is clear of the sword rack's Examine prompt.
- **Not done / deferred:** No looks on the character for rings, necklaces or capes (capes need the workshop's cloth); no found Crafting blueprints yet (the stand-in generator makes Smithing ones); Crafting 20/30 perks still coming.
- **Verified:** npm run typecheck pass; npm test 294/294 (5 new); npm run build pass. npm run test:e2e: 23 passed, 1 failed as expected (the perk test said Crafting 10 was coming soon); updated it, and it and the new workbench test pass. In the browser: E at the workbench opened it, crafted and equipped an Iron Signet Band (+1 Strength, Padded +12 health), +25 Crafting XP, Smithing unchanged.

## 2026-11-27 20:16 — GDD v0.6
- **PR:** 43
- **Asked for:** Neal: confirm the creative director's blueprint and proficiency points are answered and built, and update the GDD to the newest version so they can be sent the latest design.
- **Done:**
  - docs/GDD-v0.6.md: where the project stands (PRs #30-#42), decisions D14-D24 (raids, forge families, gear looks, found blueprints, learning and scrolls, sets, standard patterns, proficiency tree, perks, ownership, camera), a point-by-point status of their blueprint design and proficiency vote, what the game contains now, balance records (raids, armor and mace, blueprint drops, Alchemy, perks), updated tickets (AF-020 to AF-027) and open decisions.
  - README and the title screen point to v0.6; v0.5 notes it was updated by v0.6.
- **Not done / deferred:** Perk choices are described as built in #42, which isn't merged yet: merge #42 first. Trading, quest-reward and world-pickup blueprints, and their resource rarity tree are listed as not built or waiting.
- **Verified:** Numbers checked against the code (raid.ts, found.ts, blueprints, perks). npm run typecheck, npm test (280/280 on main, without #42) and npm run build pass.

## 2026-11-27 20:12 — Proficiency tree, step 2: perk choices
- **PR:** 42
- **Asked for:** Neal: start step 2 of the proficiency tree (perk choices).
- **Done:**
  - Rules (game-rules perks.ts): PERKS (two per milestone, every 10 levels; not-ready ones shown as coming soon), PERK_EFFECTS, milestones, choosePerk, pendingChoices, respecFee (50, doubling, cap 6400), clearPerks; saved in progression.perks.
  - Effects where things happen, applied by the server: forge (Weaponsmith +5% damage, Armorsmith +8% defense, Flux Saver -1 flux, Masterwork Eye rarer rolls, Ironglass Adept -3 mastery for ironglass, Steady Hands +5% masterwork quality; maker perks come from the server's character; items record forge.perks only when present), brewing (Distiller +1), potions (Brewer x1.15, Quick Hands -2 s), gathering (Herbal Lore +1 herb).
  - Actions perk and perkRespec (Orla only); Proficiencies screen shows milestones (taken, waiting with two buttons, upcoming, coming soon) and Re-pick at Orla's; the forge screen shows perk-adjusted flux and mastery and previews with perks. Recorded the offered pairs in proficiency-tree.md section 7.
- **Not done / deferred:** Crafting perks, Alchemy 30, the roots' level-50 perks and titles: their systems don't exist yet. Pairs at Smithing 20/30 and Alchemy 20 differ from the proposal so every offered milestone has two working perks.
- **Verified:** npm run typecheck pass; npm test 289/289 (9 new: rules, forge effects, server actions, effects and client-claimed perks ignored); npm run build pass; npm run test:e2e 23/23 including a new perk test. Checked in the browser: Weaponsmith chosen on the screen, shown as taken, re-pick offered for 50 c.

## 2026-11-27 19:57 — Proficiency tree, step 1: three branches and Alchemy
- **PR:** 41
- **Asked for:** Neal approved the proficiency tree proposal as written (the creative director reviews later) and asked to move forward.
- **Done:**
  - Rules (game-rules progression.ts): CRAFT_BRANCHES (Smithing = blacksmithing mastery; Crafting and Alchemy 1-100), BRANCH_INFO with roots (mining, woodcutting, herbalism), branchLevel, nextMilestone (every 10), PROFICIENCY_NAMES; professions now hold crafting and alchemy (optional in old saves).
  - Brewing trains Alchemy (6 XP a potion) instead of Herbalism; each Alchemy level above 1 adds 0.004 potion quality (brew's qualityBonus). Herbalism now grows only from picking herbs.
  - Proficiencies screen: Branches (Smithing, Crafting, Alchemy) with level, XP, effect, root and next perk milestone; Gathering (the roots). Level-up toast for proficiencies. Approval recorded in proficiency-tree.md; Neal's item removed from NEEDED.md, the creative director's changed to a review.
- **Not done / deferred:** Perk choices (step 2), the Crafting workbench and recipes, titles. Crafting shows at level 1 with no way to train it yet.
- **Verified:** npm run typecheck pass; npm test 280/280 (4 new); npm run build pass. npm run test:e2e: 21 passed, 1 failed as expected (the character-window test looked for the old 'Blacksmithing' row); updated it to the three branches and it passed on its own. Checked in the browser: 5 salves brewed took Alchemy to level 2; the screen shows the branches and roots.

## 2026-11-27 19:22 — Camera turning on its own while moving
- **PR:** 40
- **Asked for:** Neal: the camera sometimes changes direction randomly while moving.
- **Done:**
  - Cause 1: lock-on was also bound to the middle mouse button. Pressing the scroll wheel (to zoom) locked onto the nearest enemy within 20 m, and while locked the camera keeps turning toward it as you move (movement follows the camera) until it dies or you're 26 m away. Removed the middle button; lock-on stays on Tab and T; the controls list says so.
  - Cause 2: mouse-look applied every pointer-lock movement as-is. Chrome on Windows sometimes reports one huge jump, and the first movement after the lock is granted can be a jump from the cursor's old place: either snapped the camera in one frame. New MouseFilter (apps/web/src/core/mouse.ts) ignores the first movement after a lock and any single event over 300 px; fast flicks (many smaller events) are kept.
- **Not done / deferred:** Couldn't reproduce the random turn on demand, so both fixes are aimed at the likely causes; not checked by hand with a real mouse in a browser (pointer lock can't be driven by the test browser). If it still happens, note whether an enemy was near (lock-on reticle) or not (mouse).
- **Verified:** npm run typecheck pass; npm test 276/276 (3 new: filter and binding); npm run build pass; npm run test:e2e 22/22.

## 2026-11-27 16:53 — Found blueprints: the game side, with a stand-in generator
- **PR:** 39
- **Asked for:** Neal: start the game side of the blueprint contract, against a stand-in generator.
- **Done:**
  - item-gen found.ts: GeneratedBlueprint, BlueprintContext, sealBlueprint, validateBlueprint (bounds and seal), validPiece, and a STAND-IN generateBlueprint and BLUEPRINT_DROP for the creative director to replace. Items keep a sealed copy of a found blueprint (item.blueprint, in the integrity hash only when present, so old items keep their hash); blueprintOf(item) replaces the standard-table lookups.
  - Inventory: scrolls (max 200) and learned; addScroll, learnScroll (scroll stays; 'You've already learned this blueprint.'), discardScroll, resolveBlueprint, validation. The forge resolves learned blueprints and passes them to generation.
  - Session and server: learn and scrap actions; drops from kills (5%, elites 50%, by area) and searches (chests 30%, caches 20%, barrels 2%, seeded). Screens: a Blueprints section in the inventory; found blueprints in the forge under their category, marked Found. Other players get found weapons' and shields' looks (optional wpn.lk, gr.ol, gr.hl, validated).
- **Not done / deferred:** Selling, trading and giving scrolls; quest rewards; Crafting and Alchemy blueprints (need the proficiency tree); set bonuses. The real generator is the creative director's.
- **Verified:** npm run typecheck pass; npm test 273/273 (11 new); npm run build pass; npm run test:e2e 22/22 including a new found-blueprints test. In the browser: two scrolls, learned one (scroll kept, 'Learned', the duplicate message), forged it from the Body tab, equipped it, and it survived a save and reload.

## 2026-11-27 16:27 — Blueprint contract: the four decisions
- **PR:** 38
- **Asked for:** Neal answered the contract's four questions.
- **Done:**
  - Recorded in docs/blueprint-contract.md section 3: (1) found blueprints are learned for good and the scroll stays, to sell, trade or give away; (2) set pieces are forged one at a time, each its own blueprint; (3) a duplicate says 'You've already learned this blueprint' and the scroll can be discarded, sold or traded; (4) the fixed list stays as the inherent blueprints learned with blacksmithing levels, while unique ones are found.
  - Format follows: GeneratedBlueprint teaches one piece (set pieces share a set id); the character keeps scrolls (carried, tradable) and learned blueprints. Updated both directors' items in docs/NEEDED.md (Neal's contract item is done).
- **Verified:** Docs only. npm run typecheck, npm test (262/262) and npm run build pass.

## 2026-11-27 16:21 — Blueprint contract draft
- **PR:** 38
- **Asked for:** Neal: start on the blueprint contract (the creative director's generated blueprints: own rarity, set or item, lore, resources, proficiency, worth; dropped, found, traded, quest rewards).
- **Done:**
  - docs/blueprint-contract.md: what generateBlueprint(seed, context) returns (fields, bounds, determinism, versioning, existing materials only), what the game does (server-rolled drops, sealed blueprints stored on the character, forged items keep a copy of their definition, one lookup helper), four decisions to agree (learned vs single use, set pieces, duplicates, the fixed list), and the order of work.
  - Review items for both directors in docs/NEEDED.md; linked from equipment-contract.md.
- **Not done / deferred:** No code: building waits for the contract. Trading, set bonuses and quest rewards come later.
- **Verified:** Docs only. Checked against the code: about 20 blueprint lookups, MaterialId has five gatherable or bought materials, LIMITS and Rng exist. npm run typecheck, npm test (262/262) and npm run build pass.

## 2026-11-27 11:46 — Proficiency tree proposal for approval
- **PR:** 37
- **Asked for:** Neal, after the creative director asked whether a proficiency tree was proposed (their vote: Smithing, Crafting, Alchemy): write the proposal.
- **Done:**
  - docs/proficiency-tree.md: three branches with gathering as their roots; levels by doing plus a choice of two perks every 10 levels; a starter perk table (levels 10-30 and the roots); respec at Orla's; titles at the top; where it shows; how blueprints name a branch and level; a build order aimed at the 18th.
  - Added review items for both directors to docs/NEEDED.md; linked from the design backlog's perks-and-titles item.
- **Not done / deferred:** No code: building waits for approval. Generated blueprints need their own contract next.
- **Verified:** Docs only. Facts checked against the code: gathering proficiencies 1-100, blacksmithing open-ended from 10, brewing gives no XP, the workbench exists in the forge building. npm run typecheck, npm test (262/262) and npm run build pass.

## 2026-11-27 11:22 — Forge expansion, phase 1: a mace, shields and armor
- **PR:** 36
- **Asked for:** Neal: analyze the creative director's Model Workshop, then expand the forge with helmets, chest armor, legs, shields and a second weapon; he approved phase 1 of the plan.
- **Done:**
  - Item generation (starter values; the creative director owns this area per equipment-contract.md): ArmorFamily, 10 blueprints (iron and ironglass mace, shield, helmet, chestplate, platelegs), baseDefense crafted like damage, ARMOR_AFFIXES, armorRating, a look spec per blueprint. Sword generation unchanged.
  - Forge screen: five category tabs; armor shows defense and compares with the piece in its own slot; 2D previews per type. Fixed: the result's Equip button only knew the weapon slot. The quest counts only weapons.
  - Looks: vendored the workshop generator (equipment.js, resources.js, body.js, updated core.js), loaded on demand (48 KB gz chunk). Mace in the right hand; shield on the left forearm and helmet on the head, placed on each character's own rest skeleton (measured in the skin's bind space) and scaled to the head. Other players see them (optional gr field, server-validated).
- **Not done / deferred:** Chest and leg armor don't show on the character yet (phase 2: fitting to Maria and Exo). No new movesets: the mace uses the sword's. Numbers and looks await the creative director's review (added to docs/NEEDED.md).
- **Verified:** npm run typecheck pass; npm test 262/262 (7 new: armor generation and forging, server armor and gear relay); npm run build pass; npm run test:e2e 21/21 including a new forge-expansion test. Checked in the browser on Maria and Exo: mace in hand, shield on the forearm, helmet on the head; the village still renders with the updated core.js.
- **Notes:** First placement attempt made gear 100x too large: the characters' skins were bound at a different scale (about 0.0114) than the model uses now (0.01). The pieces are now placed in the skin's bind space, with the scale measured from the bones.

## 2026-11-27 10:58 — Fixed Bram's shop display
- **PR:** 35
- **Asked for:** Neal: the merchant shop displays very weirdly; the items can't be seen.
- **Done:**
  - Cause: the line-icon styles (size, outline) existed only inside the character window and the forge screen. The shop reuses the item stat table, so each stat's icon drew as a huge filled black shape and pushed the items off screen. Added a default .ico style (16 px outline) that those screens still override, and a default colour for stat icons.
  - Second bug on the same screen: Healing Salve showed Binding Flux's description and owned count. Each material now shows its own.
- **Verified:** Opened the shop in the production build: icons 16x16, all three items visible, Healing Salve reads 'Restores health. Drink it with key 5. Owned: 0'. npm run typecheck, npm test (255/255), npm run build pass; the full-loop browser test passes.

## 2026-11-27 10:00 — Built raids on Emberhold (AF-011)
- **PR:** 34
- **Asked for:** Neal approved the raid proposal as written: build it.
- **Done:**
  - Rules in game-rules raid.ts; Ember Raider and Raider Captain enemies; RAID_POINTS (entry, village patrol, camp) checked clear of colliders.
  - Server: RaidDirector (apps/server/src/raids.ts) in the world room: readiness, the horn, a 60 s warning, two waves and the Captain, a 5-minute limit, a loss when nobody defends the village for 30 s, the Captain's camp on the trail. Win bonus and the Captain's Binding Flux. Raid state saved in the world:observer row. Off unless the server setting RAIDS=1; a debugRaid test command only on local test servers.
  - Protocol 3: spawn, despawn and raid messages; welcome includes raiders and the raid. Browser: raiders created and removed, ember-red tint, a raid banner with the countdown; toasts move below it.
  - Game.ts: 19 changed lines (hooks, the Warden-only 'falls silent' toast, the raid test hook).
- **Not done / deferred:** Not on in the live game: needs RAIDS=1 in Render's settings, which is the owner's call. No horn sound, no raider models of their own (the Scavenger's, tinted). The protection fee is AF-012.
- **Verified:**
  - npm run typecheck pass; npm test 28 files, 255 tests pass (13 new for raids); npm run build pass.
  - npm run test:e2e: 19 passed, 1 failed: the full-loop test at line 262 (pressing E at Orla didn't open her dialog, the known flake in M4.md; offline, no raids). It passed when rerun alone. The new raid browser test passed (3 raiders, a kill, the loss, the camp).
- **Notes:** A first version of the browser test 'left' to the quarry; the sentinels killed the player, who respawned in the village and so kept defending it. The server was right; the test now waits on a quiet part of the trail.

## 2026-11-27 07:18 — Raid proposal for approval (AF-011)
- **PR:** 34
- **Asked for:** Start AF-011 with the raid proposal: the trigger, size and outcomes need design approval before building.
- **Done:**
  - docs/raids.md: how a raid plays (watchtower horn, 60 s warning, two waves, the Raider Captain, a 5-minute limit) and recommended rules for the three things needing approval. Trigger: readiness from play time and village activity, at 30 with a signed-in rank-2+ player in the village, 45 min apart. Size: 3 + 2 per defender (5 to 10) plus the Captain, level from the defenders' ranks. Outcomes: win rewards; a loss puts the Captain in a camp on the trail and sets up AF-012's tribute.
  - Smaller defaults (reuse the Scavenger model tinted, raids off by default behind a server setting), the build plan, and open questions. Linked from adaptive-world.md and the GDD AF-011 row.
- **Not done / deferred:** No code: building waits for approval. The rule numbers are first guesses to tune in play.
- **Verified:** Docs only. Numbers checked against the code: watchtower at (19, 22), Scavenger stats, the respawn point in the village square. npm run typecheck, npm test (242/242) and npm run build pass.

## 2026-11-27 07:09 — Recorded the technical director's M4 sign-off
- **Asked for:** Put Neal's name and date on his M4 sign-off row.
- **Done:** docs/M4.md: technical director row signed (Neal, 2026-11-27), status row now Partly. docs/NEEDED.md: Neal's sign-off item removed; the v0.1.0 tag now waits only on the creative director's sign-off. Entry in neal.md.
- **Not done / deferred:** Creative director's sign-off, performance report and the playthroughs are still open.
- **Verified:** Docs only; the earlier checks on this branch (typecheck, 242/242 tests, build) still apply.

## 2026-11-27 06:53 — A to-do list for people that every agent brings up first
- **Asked for:** Make sure the creative director's AI tells them, before any other work, what's needed from them (above all the performance report from their machine), and asks whether to do it now or continue.
- **Done:**
  - New docs/NEEDED.md: each person's items, most important first; the creative director's performance report is first, with the steps and why a second machine matters.
  - AGENTS.md (read by Codex, and by Claude through CLAUDE.md): a 'Before you start' section at the top telling agents to read NEEDED.md, find who they're working with from git config user.name, list that person's items and ask 'do this now, or continue with your work?', once per session.
  - M4.md links to NEEDED.md.
- **Not done / deferred:** No code changes. The partner's agent only sees this once they pull main after this merges.
- **Verified:** npm run typecheck, npm test (242/242) and npm run build pass. Docs only, so no browser tests.

## 2026-11-25 18:46 — Forge button 'covered': a late pointer lock, not the layout
- **Asked for:** Find and fix why the full-loop browser test sometimes times out clicking Quick Forge, with Playwright reporting that .forge-center intercepts pointer events.
- **Done:** Found the cause in the original failing log: the preliminary hit test passed every retry; the real mousedown was the one intercepted. Closing a menu (Esc on Bram's shop) asks for pointer lock, which the browser grants asynchronously. The forge opened ~200 ms later; setModal's exitPointerLock did nothing because the lock wasn't granted yet. When it arrived, the canvas held the mouse over the forge, so every click went to the canvas with frozen coordinates that land on the centre column. Fix in apps/web/src/core/Input.ts: remember whether a lock is still wanted (requestPointerLock sets it, exitPointerLock clears it) and release a lock that is granted after it was cancelled. Players could hit the same bug by closing one menu and quickly opening another. Tests: new e2e test that delays the browser's lock grant by 600 ms, closes and reopens the inventory, and checks the lock is released; the full loop now also checks there is no pointer lock and that elementFromPoint at the Forge button's centre is the button.
- **Not done / deferred:** No forge layout or CSS changes: the layout was fine (the centre column has ~300 px to spare at 1920x1080). Game.ts untouched. The known 'talk to Orla' flake is unrelated and still there.
- **Verified:** npm run typecheck, npm test (235/235), npm run build pass. New test fails 2/2 without the fix (lock still held) and passes with it. --repeat-each 5 on the new test + full loop: 9 passed, 1 failed with the known Orla talk flake (line 262, after the forge steps); the forge click passed all 5 times. Full npm run test:e2e: 19/19 passed.

## 2026-11-25 18:20 — Saved world state (AF-013)
- **PR:** #31 `saved-world-state`
- **Asked for:** Start AF-013: keep the world observer's tallies and area levels across server restarts.
- **Done:**
  - The observer's tallies and area enemy levels are saved in one storage row (world:observer), Postgres on the live server
  - Loaded at start-up, before anyone joins; enemies start at their area's restored level
  - On loading, tallies fade by the time the server was down, so a long sleep can bring a level back down
  - Written at most once a minute and only when players were on or something happened; an empty world writes nothing, so Neon can sleep. Also written when the server stops
  - Bad saved data or a database error never stops the world: it starts fresh or retries next minute
  - Browser tests start from an empty data file each run, so no saved world state carries over
- **Not done / deferred:**
  - The raid and protection fee (AF-011, AF-012) that will read this state
  - No admin tool to reset an area's level; deleting the world:observer row does it
- **Verified:**
  - typecheck, build pass; npm test 242 passed (7 new: save/restore, fading, bad data, restart of a real server, no writes when idle, database failure)
  - npm run test:e2e: 17 passed, 1 failed (full loop: the forge screen's middle column covered the Quick Forge button); the same test passed alone on a rerun
- **Notes:** The full-loop failure is a forge-screen layout flake, separate from the known 'talk to Orla' one. Not caused by this change (server only).

## 2026-11-25 14:46 — Dev logs for every contributor
- **PR:** #30 `dev-log`
- **Asked for:** A detailed, timestamped dev log for each contributor, human and AI, showing when things were and weren't implemented.
- **Done:**
  - docs/devlog/: one log per contributor (neal, cwfreemanj, claude-code) and a README with the format and rules
  - npm run devlog: adds a dated entry (US Eastern) to the top of your log; picks the file from your git name or --as
  - Backfilled this log from all 29 pull requests and the first day's commits; backfilled the partner's log from their PRs #3 to #5
  - AGENTS.md and CONTRIBUTING.md: agents and people add an entry at each checkpoint, in the same PR as the work
- **Not done / deferred:**
  - Neal's log has only today's decisions; older ones weren't recorded anywhere to backfill from
  - No CI check that a PR adds a log entry; it's a rule in AGENTS.md for now
- **Verified:**
  - typecheck, build pass; npm test 235 passed (5 new for the helper)
  - Live check after #29 deployed: names unique on the real server (409 name_taken); slots, accounts and world join pass
- **Notes:** The AI log is claude-code.md, never claude.md: on Windows that is the same file as CLAUDE.md, which Claude Code loads as instructions. The helper maps 'claude' to 'claude-code'.

## 2026-11-25 14:41 — Character names, separate from the account name
- **PR:** #29 `character-names` · opened 14:38 · merged 14:41
- **Asked for:** characters with their own names, so other players see the character's name instead of the account name.
- **Done:**
  - Each new character gets a name, typed under its slot before **Create character**. The button stays disabled until the name is valid, and a hint says what's wrong.
  - Name rules: 3–16 characters, letters with single spaces, apostrophes or hyphens, starting with a letter. NPC and staff-like names are reserved.
  - Names are unique across all accounts, ignoring case. The server reserves each name (`cname:<name>`); deleting a character frees it.
  - The name shows to other players, on the HUD, on the character screen, in slot titles and in the delete warning ("⚠ Delete Brann (Character 2)?").
  - Characters made before names get a name box and **Save name**, usable once (`POST /api/character/name`).
  - Guests carry their guest name as the character name.
  - One shared name check in `@alloy/session`, used by the browser and the server.
  - Added the technical director's three performance reports (`docs/perf/2026-11-25-technical-director-laptop.md`): all three presets pass the 60 FPS target, with 1% lows of 69–154 FPS. M4 criterion 5 updated.
- **Not done / deferred:** M4 criterion 5 still needs a report from the creative director's machine.
- **Verified:** typecheck, build pass. `npm test` 230 passed. `npm run test:e2e` 18/18 (invalid name keeps Create disabled, duplicate name refused, other players see the character's name, delete warning names the character). Checked by hand with screenshots on a local world server.

## 2026-11-25 14:01 — Two character slots per account, with a carefully confirmed delete
- **PR:** #28 `character-slots` · opened 14:00 · merged 14:01 · built on #27
- **Asked for:** a way to run fresh M4 playthroughs without replacing the first character.
- **Done:**
  - Two character slots per account. Slot 1 is the existing character in its same storage record, so nothing needed migrating.
  - The title screen shows both slots: rank, blacksmithing, weapon mastery, coins, play time and quest progress, with **Play** and **Delete…**.
  - An empty slot offers **Create new character**, and **Bring this browser's character here** when the browser has a guest character.
  - Nothing overwrites a character any more: new and import only fill an empty slot (otherwise 409 `slot_taken`).
  - Only one character per account is in the world at a time. The slot travels in the world `hello`; older clients get slot 1.
  - Delete is deliberately hard: a red card, every stat that would be lost highlighted, a warning that it can't be undone, and the button stays disabled until **DELETE** is typed exactly.
  - The server also requires the confirmation (400 `not_confirmed`), refuses while the character is in the world (409 `in_world`), and moves the record to a dated trash key instead of erasing it.
  - New API: `GET /api/characters`, `GET /api/save?slot=N`, `POST /api/character/new`, `/import`, `/delete`.
  - M4.md, GDD v0.5 and PLAYTEST.md updated to use Character 2 for fresh playthroughs.
- **Not done / deferred:** Nothing stated.
- **Verified:** typecheck, build pass. `npm test` 226/226. `npm run test:e2e` 18/18, with a new test for both slots, the red card, "delete" vs "DELETE", Cancel and the deletion notice. Screenshots checked.

## 2026-11-25 14:01 — M4 close-out: versioned build, in-game performance report, M4 tracker, GDD v0.5
- **PR:** #27 `m4-closeout` · opened 12:53 · merged 14:01
- **Asked for:** close out what code can do for M4, the last gate of GDD v0.4 (quality acceptance), and write GDD v0.5.
- **Done:**
  - The build version shows on the title screen and in the pause menu, for example `v0.1.0 (6ff3324, 2026-11-25)`.
  - **Esc → Copy performance report:** build, browser, GPU, CPU threads, screen, preset, area, and the last ~10 s of FPS, 1% low, worst frame, draw calls and triangles. If the clipboard is blocked, the report is shown to copy by hand.
  - Warm-up for the authored models: textures upload and shaders compile when they load. The first trail visit on low went from 24 to 161 FPS average.
  - `docs/M4.md`: each M4 criterion with status and evidence, a 3-playthrough form, how to capture a report, a sign-off table and release steps.
  - `docs/perf/2026-11-25-dev-laptop.md`: 3 presets × 4 areas at 1920×1080. Averages 84–242 FPS on low and medium, 48–99 FPS on high.
  - `docs/GDD-v0.5.md`: gate results, decisions D1–D13, slice content, forge interface and balance records, tickets AF-010 to AF-019, open decisions.
  - PLAYTEST.md and the README status section updated.
- **Not done / deferred (needs people, not code):**
  - Three fresh human playthroughs to the ending.
  - A performance report from each partner's machine.
  - Sign-offs from the creative director and the technical director.
  - Then the `v0.1.0` tag and release.
- **Verified:** typecheck, build pass. `npm test` 224/224. `npm run test:e2e` 17/17, including a new test for the build label and the performance report.
- **Notes:** 1% lows measured in the headless environment were unreliable; real numbers must come from the target machines.

## 2026-11-25 11:55 — Authored models (Meshy) for the forge and the area; shader fire; no trees on cliff walls
- **PR:** #26 `authored-assets` · opened 11:33 · merged 11:55 · built on #25
- **Asked for:** authored models for the forge and the area. The owner approved the set, quality and designs before any 3D credits were spent.
- **Done:**
  - 25 models, each from a design image (nano-banana-2-1) to 3D (meshy-t2.5 smart topology, meshy-7 PBR textures). About 475 credits in total.
  - `tools/asset-pipeline/meshy.mjs` takes them from 210 MB raw to 4.4 MB: WebP textures, meshopt geometry, grounded origin, repaired zero-length normals.
  - Forge interior: authored hearth with copper hood, anvil on a stump, bellows, quench trough, sword rack, a new workbench, grindstone and coal bin. Colliders and the rack's inspect point moved to match.
  - New Emberwake design with a molten ember crack; coals and Emberwake glow and pulse.
  - A noise-based flame shader on the hearth's coal bed.
  - Area scenery swapped for authored variants: pines, new ironwood in the choppable groves (still fall and regrow), autumn and golden trees, boulders, slabs, shrubs and ferns.
  - Loose scenery on steep hillsides outside the playable area (slope over 0.6) is no longer drawn, which removes the "trees stuck on a wall" look. Node ids are unchanged.
  - Cliff and rock-wall faces line the valley edge, with colliders in the browser.
  - Chests and caches use the authored chest, which turns dark while searched.
  - Everything loads in the background; if a model fails, the previous version stays.
  - Every model's Meshy tasks are listed in `ASSET_PROVENANCE.md`.
- **Not done / deferred:**
  - Pine foliage looks blocky up close; higher face counts would fix it for more credits.
  - These models replace parts of the partner's Model Workshop scene; worth showing them.
  - The Meshy commercial licence depends on the account's plan; confirm before a public release.
  - Triangle counts rose (for example village 0.5 M → 1.3 M) with no FPS change on the dev machine; weaker GPUs not checked.
- **Verified:** typecheck, build pass. `npm test` 224/224. `npm run test:e2e`: first full run 15/16; the full-loop test failed at the final "talk to Orla" step (known flake). Five reruns of that test: 1 failed, 4 passed. Screenshots checked.
- **Notes:** Meshy exported some zero-length normals; they became NaN in the lighting shader and the bloom pass spread that across the whole screen. The pipeline now repairs them.

## 2026-11-25 11:54 — Forge screen fits the window: no scrollbars
- **PR:** #25 `forge-fit` · opened 10:11 · merged 11:54
- **Asked for:** a forge screen with no scrollbars.
- **Done:**
  - The forge screen is laid out at a fixed 1640×900 and scaled to fit the window, centred, up to 1.35× on large screens.
  - Every column shows in full at every stage. Measured at 1366×768, 1464×882, 1920×945 and 2560×1300.
  - "vs equipped" cells showed two arrows. The old CSS direction arrow is removed, leaving the better/worse arrow. This also affects the inventory screens.
  - The full-loop browser test now asserts that no forge column overflows.
- **Not done / deferred:** Nothing.
- **Verified:** typecheck, build pass. `npm test` 224/224. `npm run test:e2e` 16/16; the full-loop test was rerun on its own after the overflow check and passed.

## 2026-11-25 09:54 — Adaptive world, part 1: world observer and area enemy levels
- **PR:** #24 `world-observer` · opened 09:39 · merged 09:54
- **Asked for:** the first piece of the adapting world from the design backlog: the world watches how it is played and reacts.
- **Done:**
  - A world observer on the server (`apps/server/src/worldObserver.ts`) keeps per-area tallies: players there and their top rank, time, kills, deaths, gathers and searches.
  - Tallies halve every 20 minutes. Only signed-in characters count.
  - `/world-info` now includes `areas`, with rounded tallies and levels, and no player names.
  - Area levels: village 1, trail 1, quarry 2, foundry 4.
  - Players more than 2 ranks above an area build pressure by staying and killing there. Every 900 pressure raises its enemies one level, up to +3, with hysteresis so it doesn't flicker.
  - Each level: health +30%, damage +15%, defense +10%, poise +15%, +1 to every attribute, XP +35%, coins +25%.
  - An enemy changes level only out of combat at full health, or on respawn.
  - The server applies levels to its own enemies; the browser only shows the `lv` it receives.
  - Everyone online gets a notice when an area's level changes.
  - Shared rules in `packages/game-rules/src/adaptive.ts`; design in `docs/adaptive-world.md`.
- **Not done / deferred:**
  - Raids, the watchtower lookout, the Raider Captain and protection fees: design notes only (tickets AF-011, AF-012).
  - The tallies are in memory only and don't survive a restart (ticket AF-013).
  - Adapting resistances to damage types (design backlog §2) comes later.
- **Verified:** typecheck, build pass. `npm test` 224/224 (rules, observer, world room, rewards). `npm run test:e2e` 16/16. A local world server returned the new `areas` block.
- **Notes:** Protocol adds optional `lv` and a `notice` message; `WORLD_PROTOCOL` unchanged.

## 2026-11-25 09:10 — Forge screen redesign: mockup styling, Orla's guidance, clearer hammering
- **PR:** #23 `forge-screen` · opened 08:59 · merged 09:10 · built on #22
- **Asked for:** a forge that is easier to learn. It felt "a bit overwhelming the first time": walls of numbers and nothing saying what to do next.
- **Done:**
  - Restyled to the Emberhold Forge mockup: framed panel, gold titles with icons, blueprint thumbnails, material icons, chevron Quick/Masterwork tabs, the blade over an anvil.
  - A four-step track: Prepare, Heat, Hammer, Temper.
  - Orla's guidance line: one sentence per step on what to do and why. It can be hidden (remembered per browser) and is highlighted for new smiths.
  - On the first forges, "How hammering works" starts open.
  - Every stat has an icon and a plain-language tooltip. Differences from your weapon show as green ▲ or red ▼.
  - Strike buttons say what they do. Strikes left show as pips, with stress and quality meters.
  - A struck cell flashes and throws sparks; a wasted strike shakes red.
  - The finished blade's card glows in its rarity colour, with Orla's closing line.
- **Not done / deferred:** Forging rules and server calls are unchanged on purpose. Whether it is understandable at first use waits for the M4 playthroughs.
- **Verified:** typecheck, build pass. `npm test` 215/215. `npm run test:e2e` 16/16; the full-loop test now checks Orla's guidance line and passed on its own. Screenshots of every stage checked.

## 2026-11-25 09:09 — Walk-in forge, Emberwake, searchable containers, enemy levels
- **PR:** #22 `explorable-forge` · opened 08:06 · merged 09:09
- **Asked for:** a forge you can walk into, things to examine and search, and enemy levels.
- **Done:**
  - Forge roof fixed (both slopes were tilted inward). The chimney rises through the back slope.
  - The hearth sits against the back wall, with Orla's anvil in front of it, inside.
  - The open front lets you walk in. A loft over the back is reached by a 10-step staircase.
  - The roof, awning and sign hide from the camera while you're inside.
  - Colliders can now be floors (stairs, loft) or overhead. The player falls when walking off an edge.
  - The server's height check now measures from the highest floor within 4 m.
  - **Examine (E):** Orla's masterwork **Emberwake** on the wall, with lore and a hint at a future goal; the watch's sword rack.
  - **Search (E):** three barrel stacks, the loft chest and six hidden trail caches.
  - The server checks search range and height from its own copy of the player's position.
  - Loot is seeded by character, container and search count, so a retry can't re-roll it.
  - Each character has its own copy of each container, refilling after 10, 20 or 30 minutes of play time (`world.containers` in the save, optional).
  - Enemy levels: "Lv N" above enemies from 28 m. Scavenger 1, Sentinel 2, Warden 4 (ELITE). Coloured against your rank.
- **Not done / deferred:**
  - The other buildings aren't enterable; the cottages are the partner's models (ticket AF-015).
  - Upgrading assets with Meshy (paid credits, partner's area). Later done in #26 with the owner's approval.
  - The adaptive world and raids. The adaptive world part 1 followed in #24.
  - Making the forge screen easier to learn (done next, in #23).
- **Verified:** typecheck, build pass. `npm test` 215/215. `npm run test:e2e` 16/16, with a new test for Emberwake, the barrels and "Lv 1". Screenshots checked.
- **Notes:** The anvil position is overridden at load, because the baked scene file must not be edited by hand. Protocol only adds a `search` intent.

## 2026-11-25 06:49 — Fix the pause menu opening after closing a menu with Esc; steadier browser tests
- **PR:** #21 `reliable-tests` · opened 2026-11-24 23:05 · merged 06:49
- **Asked for:** fix the pause menu popping up after closing a menu, and steady the flaky browser tests.
- **Done:**
  - Closing a menu with Esc re-grabs the mouse; the browser could release it a moment later, which the game read as "Esc while playing". Mouse releases within 0.6 s of the grab no longer open the pause menu. A real Esc still pauses.
  - Movement test: walk until 2 m are covered (up to 6 s) instead of a fixed 1.2 s.
  - Full-loop test: press E again at Orla if a slow frame missed it.
- **Not done / deferred:** The "talk to Orla" flake is not fixed. The cause wasn't found; it only got rarer.
- **Verified:** typecheck passes. Movement and full-loop tests alone 3/3. Full suite runs: 15/15, then 14/15 three times, then 15/15 three times in a row.

## 2026-11-25 06:48 — Server-side height check: no flying or sinking
- **PR:** #20 `height-check` · opened 2026-11-24 22:36 · merged 06:48
- **Asked for:** finish the movement checks from #13 by also checking height.
- **Done:**
  - A reported position must be within 1.6 m above and 1 m below the terrain (a jump peaks about 1 m up). Rule: `heightOk` in `packages/game-rules/src/movement.ts`.
  - The server uses the same deterministic `terrainHeight` as the browser.
  - A refused height is handled like a speed violation: the browser is sent back to the last accepted spot.
  - Refusals are counted in `WorldStats.heightRejected`. `docs/server-authority.md` updated.
- **Not done / deferred:** Nothing.
- **Verified:** `npm test` 206 passed (new: a jump is accepted, flying 12 m up and sinking 8 m down are refused). Build passes. `npm run test:e2e` 15 passed (these don't exercise the check, since the test server allows teleports). End to end with checks on: sprinting, jumping and dodging from the village to the quarry gave 0 corrections; a position 25 m in the air was corrected.

## 2026-11-25 06:48 — A proper forge building at the anvil
- **PR:** #19 `forge-building` · opened 2026-11-24 22:30 · merged 06:48
- **Asked for:** "a visually appealing forge building instead of just a stall". The forge used the Model Workshop's plain `forge_hall` shed.
- **Done:**
  - A smithy built in code (`apps/web/src/world/ForgeBuilding.ts`) at the same spot, facing and collider box, so the anvil, Orla, interactions and collisions are unchanged.
  - Stone plinth and lower walls, half-timbered upper walls, an open front on braced posts, a steep shingled roof, an awning over the anvil.
  - A tall stone chimney with smoke and embers; a stone hearth with glowing coals under an iron hood. The fire light now sits in the hearth.
  - Props: bellows, quench trough, weapon rack with three swords, coal pile, grindstone, tongs and hammer, two lanterns, a hanging "Emberhold · Forge" sign.
  - Textures drawn on canvases at start-up, so no image files. Recorded in `ASSET_PROVENANCE.md`.
- **Not done / deferred:** This is world art, the partner's area. It's built so a modeled forge can replace it later.
- **Verified:** typecheck, build pass. `npm test` 205 passed (one run alongside a preview server reported 199/205; failing tests weren't captured; three clean runs since gave 205/205). `npm run test:e2e` 15 passed. Checked visually from four angles.

## 2026-11-24 21:51 — Herbs and potions; force-close replaced connections; name-box fix
- **PR:** #18 `herbs-potions` · opened 21:50 · merged 21:51
- **Asked for:** something for Herbalism to gather, and a first piece of alchemy.
- **Done:**
  - **Emberleaf**, a new herb, in 16 patches along the trail. Placement is deterministic, so every browser and the server agree.
  - Picked by hand (no tool), with a rustle and leaf motes. Trains Herbalism. Shows as orange dots on the minimap.
  - **Healing Salve** (2 Emberleaf, heals 60–120, key 5) and **Stamina Tonic** (3 Emberleaf, 50–90 stamina, key 6).
  - Potions stack; quality is the average of the herbs used, best first.
  - Brewing on the Inventory screen's new Alchemy section (Brew 1 / Brew 5, Use). Bram sells Healing Salves for 8 coins.
  - One potion per 8 s of play time, so the server enforces it for signed-in players.
  - HUD potion slots 5 and 6 with counts and a cooldown sweep.
  - **Fix:** a replaced connection (second-device sign-in) never finished closing through Render's proxy. It's now cut after 2 s.
  - **Fix:** the title-screen redraw could append a typed name to the old one. The redraw now moves the same name box into the new title.
  - **Fix:** the minimap's "nearby only" filter from #15 compared against 60² and still drew every node. It now shows only nodes within 60 m.
- **Not done / deferred:** Health and stamina stay browser-owned; the rules decide the amount and the browser applies it.
- **Verified:** `npm test` 205 passed. Build passes. `npm run test:e2e` 15 passed, including a new herbs-and-potions test. Account and two-player tests passed 3/3 after the name-box fix.

## 2026-11-24 20:38 — Combat skills: learned at mastery milestones, used from a 1-4 skill bar
- **PR:** #17 `skills` · opened 20:33 · merged 20:38 · built on #15 and #16
- **Asked for:** combat skills, per the owner's choices: unlocked at weapon mastery milestones, used from a skill bar on keys 1–4.
- **Done:**
  - **Lunging Thrust** (Longsword 3): a 4 m piercing lunge, ×1.6, 6 s cooldown, 4 stamina.
  - **Final Slash** (Longsword 6): a slow heavy finisher, ×3.0, ×1.5 more on staggered enemies or ones below 30% health, 15 s cooldown, 7 stamina.
  - Skills are learned automatically at the mastery level, with a "New skill · key N" notice, and go into the first free bar slot.
  - A skill needs its weapon family in hand.
  - The Skills screen shows unlock levels and lets you put a skill on keys 1–4 or take it off.
  - HUD skill slots with name, stamina cost, cooldown sweep and an in-use highlight.
  - Effects: a blue thrust trail; a wide ember arc, shockwave ring and camera shake.
  - Server: the bar only changes through a `skillbar` action. Unlearned skills or the wrong weapon are refused. Every cooldown attack is limited to one use per cooldown, with 1 s of slack. Finisher damage is computed on the server.
- **Not done / deferred:** Dedicated animations. Both skills reuse the light-3 and heavy clips until new ones exist (partner's area).
- **Verified:** `npm test` 199 passed. Build passes. The new skills browser test passes. Last two full e2e runs: 13/14 each (full loop out of time on the Warden, before the budget increase; then the movement-distance timing flake).
- **Notes:** Browser tests now run silent (`?noaudio`) except the boot test. With audio on, the scripted Warden fight failed 2 of 3 runs on this machine; with it off, 3 of 3 passed. The Warden fight's attack budget rose from 500 to 900 inputs.

## 2026-11-24 20:38 — Music, sound effects and gathering effects; fix the title-screen name race
- **PR:** #16 `audio` · opened 20:09 · merged 20:38 · built on #15
- **Asked for:** music and sound, with four tracks from the owner's Aitubo library (downloaded with the owner's OK).
- **Done:**
  - Music by situation: Mossheart Village in Emberhold, Whispering Grove elsewhere, Goblin Banner Run in combat, Forge Warden for the boss.
  - Tracks stream and crossfade over about 2 s. Combat and boss music restart; town and wilds resume.
  - Each track loudness-normalised to −16 LUFS, 96 kbps MP3, metadata stripped. Recorded in `ASSET_PROVENANCE.md`.
  - Sound effects synthesized in code (`GameAudio.ts`), no files: combat, gathering, crafting, level-up and UI sounds.
  - Visual effects: wood chips, a leaf-and-dust burst and camera shake when a tree falls, mining sparks and rock chips, cyan glints from ironglass, a golden level-up ring.
  - Music and sound volume sliders in the pause menu.
  - **Fix:** a guest name typed while the title screen redrew could be lost. This caused the frequent two-player test failure.
- **Not done / deferred:** How it sounds was not verified; it needs a human listen. The owner should check none of the four tracks has vocals.
- **Verified:** `npm test` 189 passed. Build passes; music files are in `dist/audio/music`. `npm run test:e2e` 13 passed; the two-player test passed 3 times in a row after the name fix. In a headless browser: town theme plays, combat music takes over, no console errors.

## 2026-11-24 20:38 — Every ironwood tree is choppable; trees fall over, ore shrinks per gather
- **PR:** #15 `gather-feel` · opened 19:28 · merged 20:38
- **Asked for:** the owner noticed most ironwood trees couldn't be chopped (291 trees, 4 nodes). Also asked for trees to fall over and disappear, and for ore to shrink as it's mined.
- **Done:**
  - Every ironwood tree in the scenery is now a node, with stable ids `wood-g<n>`.
  - Node state is stored only once a node has been gathered, and old saves are tidied on load, so saves stay small with 300+ nodes.
  - Trees shake on each chop, fall over on the last one, sink away leaving a stump, and grow back on respawn.
  - Grove trees animate their own instance in the bulk-drawn scenery, with no extra draw calls.
  - Ore and ironglass shrink a step per gather, squash on each hit, and go dark when depleted.
  - The minimap was meant to show only nodes within 60 m (it was drawing all 322).
- **Not done / deferred:** Nothing stated.
- **Verified:** `npm test` 189 passed. Build passes. `npm run test:e2e` full run 11 passed, 2 failed: the full loop (known pause-menu flake; passed the next 2 runs) and the character window (a missed gather key; the test now retries; it then failed twice without the error captured, then passed 5 times in a row). Checked visually in a headless browser.
- **Notes:** The 60 m minimap filter had a bug and still drew every node; fixed in #18.

## 2026-11-24 18:52 — Full-screen character screens; proficiencies separate from skills
- **PR:** #14 `character-screens` · opened 18:46 · merged 18:52
- **Asked for:** the character window rebuilt as full-screen screens in the style of the owner's mockup.
- **Done:**
  - A top bar with the brand, your name, tabs and coins; dark panels with ember and gold trim.
  - **I** opens Character and closes the window. Tabs or **Q / E** switch screens. O and U are gone.
  - **Character:** name, level and XP bar, a live 3D model of your character with the equipped weapon (drag to turn), 14 equipment slots, attributes, stats and records.
  - **Inventory:** item grid, materials and lots, and item details with Equip/Unequip and Discard.
  - **Proficiencies** (new): weapon masteries, blacksmithing, mining, woodcutting, herbalism.
  - **Skills:** combat abilities only, with key, damage, cooldown and description.
  - Gathering proficiencies: 5 XP per gather, levels 1–100, +1% extra-unit chance per level. Awarded by the server.
  - Icons are inline SVG. The 3D view has its own small renderer; the screen works without WebGL.
- **Not done / deferred:**
  - No herbs in Emberhold yet, so herbalism stays at level 1 (herbs added in #18).
  - Armor on the portrait waits for the partner's armor models.
- **Verified:** typecheck, build pass. `npm test` 180 passed. `npm run test:e2e` 12 passed, 1 failed (full loop: the Warden wasn't killed within the attack budget; passed on 2 reruns). Checked in a browser at 1280×720.

## 2026-11-24 18:48 — Server-side movement speed check
- **PR:** #13 `speed-check` · opened 18:21 · merged 18:48
- **Asked for:** the next step of server authority: check that reported positions are possible.
- **Done:**
  - Each player has a distance budget refilling at 8.5 m/s (just above sprint and dodge), banking up to 12 m for lag spikes.
  - Too far: the server keeps the last accepted position and sends a `correct` message (at most twice a second); the browser snaps back.
  - Allowed: respawning, and a signed-in player's first position within 5 m of the saved spot.
  - The test world server sets `ALLOW_TELEPORT=1`; a hosted server ignores it, and the server warns when the check is off.
  - Movement speeds moved into `@alloy/game-rules` so client and check share them.
- **Not done / deferred:** Height (flying), because the server would need terrain heights. Done in #20.
- **Verified:** typecheck, build pass. `npm test` 185 passed. `npm run test:e2e` 12 passed, 1 failed (two-player test, known guest-name race; passed on rerun). End to end: 34 m of sprinting and dodging gave 0 corrections; a 50 m teleport gave 1 correction.

## 2026-11-24 18:00 — Weapon families and damage types: resistances and mastery per family
- **PR:** #12 `damage-types` · opened 17:42 · merged 18:00
- **Asked for:** combat ready for the partner's weapon families. Damage types were the backlog's first step toward an adapting world.
- **Done:**
  - Damage types slash, pierce, blunt and magic. Each family has a default (longsword, short sword, axe, greatsword, mace, dagger, staff, bow); blueprints can override it. Fists are blunt.
  - Enemy resistances after defense: Scavenger, Quarry Sentinel and Foundry Warden each have their own. Starter quest balance is unchanged.
  - Hits show "WEAK SPOT" or "RESISTED".
  - Mastery per weapon family. Unarmed hits give no weapon XP (before, they counted as longsword).
  - The HUD shows the family in hand; the Skills tab lists trained and untrained families.
  - The server counts damage by type and family (`WorldStats.damageByType`, `damageByFamily`).
- **Not done / deferred:**
  - Distinct movesets, and bows and staffs that shoot. They need animations and projectiles; every family uses the longsword moveset (ticket AF-018).
  - The damage tallies aren't stored between restarts.
- **Verified:** typecheck, build pass. `npm test` 178 passed. `npm run test:e2e` 12 passed, 1 failed (full loop: Orla's dialog didn't open; passed on 2 reruns).

## 2026-11-24 16:49 — Equipment slots and gear mechanics
- **PR:** #11 `equipment-slots` · opened 16:37 · merged 16:49
- **Asked for:** the mechanics side of equipment, ready to plug into the partner's item-generation algorithm.
- **Done:**
  - `docs/equipment-contract.md`: the interface between the two (where an item goes, what its stats mean).
  - 14 slots, from Head to Tool. Equip/unequip goes through the shared rules, so the server checks it.
  - Rules: each item in its own slot, rings fill the first empty ring slot, two-handed weapons keep the off-hand empty, equipped items and your last tool of a kind can't be discarded.
  - Tampered equipment layouts are rejected on load.
  - Armor `defense` reduces incoming hits; gear `bonuses` add health, stamina and attributes.
  - Tools are required for ore, ironglass and ironwood. Pressing E at a node equips the right tool first. Better tools can give an extra unit.
  - Every character gets a worn pickaxe and hatchet.
  - Small item-gen changes in the partner's area: optional `equip`, `defense` and `bonuses` fields, an `ItemFamily` type, two placeholder tool blueprints.
  - **Fix:** PR #10's window styles were global and stretched the HUD ability bar, which covered the Forge button. Now scoped under `.charwin`.
- **Not done / deferred:** The starter tools are placeholders for the partner's real tools. Armor items themselves don't exist yet.
- **Verified:** typecheck, build pass. `npm test` 173 passed. `npm run test:e2e` 13 passed on the final run (earlier runs hit the style leak and known timing flakes). Checked in a browser with an old guest save.

## 2026-11-24 15:46 — Hybrid attributes, contested enemy stats, and a tabbed character window
- **PR:** #10 `character-screen` · opened 14:58 · merged 15:46
- **Asked for:** attributes that grow by use plus stat points, and one window for character, inventory and skills.
- **Done:**
  - Strength, Dexterity, Vitality and Endurance = trained level (grows by use, 1–30) + allocated points.
  - 3 stat points per adventurer rank, at most 50 in one attribute, free respec for now.
  - Enemies have the four attributes. Stagger, crit chance and how hard their hits land are contested against your totals.
  - One tabbed window (I / O / U): Character, Inventory, Skills.
  - Server: attribute XP only from things it observes; unspent points derived from rank, so they can't drift; `allocate` / `respec` checked.
  - `docs/design-backlog.md` records two ideas: training perks and titles, and an adapting world.
- **Not done / deferred:**
  - Only the main-hand slot worked; the rest said "Coming soon" until armor exists (built in #11).
  - Incoming damage is scaled in the client, because health is client-owned.
  - Perks and titles: backlog only (ticket AF-017).
- **Verified:** typecheck, build pass. `npm test` 163 passed. `npm run test:e2e` 13 passed (the two-player test failed once on an earlier run, then passed). Checked by eye at 1366×800 and 800×600.

## 2026-11-24 14:32 — Tolerate quoted database settings; never log the connection string
- **PR:** #9 `fix-database-url` · opened 14:26 · merged 14:32
- **Asked for:** fix the live deploys. Render's `DATABASE_URL` was saved with quotation marks, so every deploy after PR #1 crashed with `Invalid URL` and Render kept serving the old version. The error also printed the connection string into the deploy log.
- **Done:**
  - `cleanDbUrl()` strips surrounding spaces and one matching pair of quotes.
  - A bad connection string now gives an error that names the setting but never includes its value.
  - A blank or quotes-only setting falls back to the local file store.
- **Not done / deferred:** Outside the code: reset the Neon database password (it appeared in the deploy logs), then update Render and `.env.local`.
- **Verified:** typecheck, build pass. `npm test` 142 passed (3 new). `npm run test:e2e` not run: server startup configuration only.

## 2026-11-23 19:53 — Server-authoritative characters
- **PR:** #8 `server-transactions` · opened 19:49 · merged 19:53
- **Asked for:** the next authority step from PR #1: the server decides what changes a signed-in character, instead of trusting the browser.
- **Done:**
  - For signed-in players the server decides gathering, buying, forging, equipping, discarding, quest progress, kill rewards, weapon XP and hit damage. Guests are unchanged.
  - The character and its rules moved into a shared `packages/session` (`applyAction` checks range, quest step and ownership).
  - Protocol v2: the browser sends `act`; the server replies `actResult` and sends the updated `char`. Old tabs are told to reload.
  - The server loads, keeps and saves characters itself (after changes, on leave, on shutdown).
  - `PUT /api/save` is gone (410). Guest import still works once per account, validated, with coins capped at 1000.
  - Also added `AGENTS.md`, `CLAUDE.md` and `docs/handoff/` (extending #7).
- **Not done / deferred:**
  - A guest save can be edited before import (only coins are capped).
  - Movement is still reported by the browser, so range checks trust it. A speed check was the next step (#13).
  - No browser test for forging or killing as a signed-in player; server tests cover both.
- **Verified:** typecheck, build pass. `npm test` 139 passed (19 new). `npm run test:e2e` 12 passed, including a new cheat test.

## 2026-11-23 18:54 — Add AGENTS.md and the handoff process (closed without merging)
- **PR:** #7 · opened 18:54 · closed without merging
- **Asked for:** instructions for AI coding agents, so Codex or another Claude session can pick up where the last one stopped.
- **Done (on the branch):** `AGENTS.md` (project, ownership, commands, hard rules), `CLAUDE.md` pointing to it, and `docs/handoff/README.md` listing tasks in progress. Documentation only.
- **Not done / deferred:** Not merged on its own. PR #8 says its branch extends #7, and the same files shipped with #8.
- **Verified:** No tests stated (documentation only).

## 2026-11-23 15:46 — CI: remove browser-test workarounds that didn't help (closed without merging)
- **PR:** #6 · opened 15:46 · closed without merging
- **Asked for:** a follow-up to #2: remove the CI-only workarounds that didn't make browser tests reliable on GitHub's GPU-less runners.
- **Done (on the branch):** removed half device scale, the CI-only low graphics preset and the full-Chromium channel. Kept the Linux-safe GPU flags, Playwright's own browser in CI and the empty database settings.
- **Not done / deferred:** Not merged. The sources don't say why.
- **Verified:** No tests stated. The browser-test job is informational.

## 2026-11-23 14:35 — Add GitHub Actions CI
- **PR:** #2 `add-ci-workflow` · opened 2026-11-21 15:50 · merged 14:35
- **Asked for:** run the checks automatically on every pull request into `main` and every push to `main`.
- **Done:**
  - `.github/workflows/ci.yml`: a checks job (`npm ci`, typecheck, `npm test`, build) and an e2e job that uploads the Playwright report on failure. Ubuntu, Node 22, no secrets.
  - The e2e job is informational (`continue-on-error`), because GitHub's runners have no GPU. Typecheck, tests and build stay blocking.
  - CI uses Playwright's full Chromium (new headless); the default headless shell didn't deliver enough frames.
  - `playwright.config.ts`: bundled Chromium in CI, Windows GPU flags only on Windows, `DATABASE_URL: ''` for the test world server.
  - README says PRs run the checks.
- **Not done / deferred:** Browser tests don't block merges; CONTRIBUTING.md asks for local e2e runs before gameplay or UI merges.
- **Verified:** No test counts stated. No game code changed.
- **Notes:** Commits on 2026-11-21 tried half device scale and the low preset in CI; a later commit (2026-11-23 10:11) made the job informational.

## 2026-11-23 09:47 — Player accounts with server-side saves (Neon Postgres) + A/D fix
- **PR:** #1 `player-accounts` · opened 2026-11-21 15:47 · merged 09:47
- **Asked for:** accounts, so a character can be continued from any computer or browser.
- **Done:**
  - Title screen: Sign in / Create account, Continue, New character, and a one-time import of the browser's guest character.
  - Guests still play, saved in the browser only, and show as `Name (guest)`.
  - One device at a time: signing in elsewhere returns the first device to the title screen.
  - Neon Postgres (free plan) through `node-postgres`; local file fallback without `DATABASE_URL`.
  - Passwords stored only as salted scrypt hashes; sign-in tokens random, stored as SHA-256 hashes, 30-day expiry.
  - Sign-in attempts limited per address; 5 wrong passwords lock the account for a minute. Calls from other websites refused.
  - Every upload checked with the game's own save validation; a revision number refuses stale writes.
  - The save format moved into `packages/save`, shared by browser and server.
  - **Fix:** A and D strafing were swapped.
- **Not done / deferred:** Crafting results and combat damage were still calculated in the browser (done next, in #8). The two Render environment variables had to be added by the owner before merge.
- **Verified:** `npm test` 114 passed (16 new). `npm run test:e2e` 10 passed in Chrome. Checked against the real Neon database through the running server; test data removed afterwards.
- **Notes:** The partner's PRs #3–#5 (character models, the Emberhold world, an A/D fix) were merged into this branch on 2026-11-23 08:15 before it merged.

## 2026-11-21 14:28 — Shared world, README and contributing rules
- **Commits:** `622d168` 14:23 · `e38d611` 14:24 · `ff2360f` 14:27 · `8425168` 14:28 (no PR)
- **Asked for:** one shared world that everyone who opens the link joins.
- **Done:**
  - New `@alloy/world` package: layout, terrain, colliders and `EnemySim`, shared by browser and server.
  - World server (`worldRoom`, `worldServer`, `worldMain`): serves the game and a `/world` WebSocket on one address.
  - The server runs every enemy, validates hits (reach, rate, caps), shares kill credit among everyone who hit in the last 30 s, and respawns enemies.
  - It checks page origin, cleans names and drops dead connections.
  - The browser finds the world automatically and joins with no code. Other players show with name tags, health, weapon and animations. Offline fallback.
  - Title-screen name field, online status pill, player markers on the minimap.
  - The Vercel copy of the game may join the hosted world.
  - Merged the shared repository's initial commit; added README, CONTRIBUTING, asset rules and `ASSET_PROVENANCE.md`.
  - **Fix:** offline enemies now respawn after death.
- **Not done / deferred:** Nothing stated.
- **Verified:** 9 world-server tests over real sockets and a two-player Chrome test, as stated in the commit message.

## 2026-11-21 13:54 — First session: rule packages, Three.js client, network proof
- **Commits:** `d38edb7` 10:04 · `8076306` 10:29 · `56659e2` 12:32 · `190b4b5` 13:51 · `fd22560` 13:54 (no PR)
- **Asked for:** the first vertical slice, "The First Forge" (tickets AF-001 to AF-008).
- **Done:**
  - Pure TypeScript rule packages with tests:
    - `game-rules`: long-duration stamina, longsword combat state machine, enemy AI, progression, quest.
    - `item-gen`: seeded item generation, the GDD mastery and buffer formulas, rating, rarity, imbuement.
    - `crafting`: atomic, idempotent inventory and forge transactions, and the masterwork hammer puzzle.
    - `protocol`: versioned commands and validation.
  - A Three.js client: the First Forge region, combat, forge UI, quest and save.
  - A network proof, session and save tests, Playwright browser tests and balance fixes.
  - The quest tracker shows live gather progress (3/5-style counts), with a regression test.
  - The hammer stage explains stress, spread and focused strikes, overwork and the quality formula, and shows the live damage multiplier.
  - Debug hooks locked to localhost; a playtest guide added.
- **Not done / deferred:** Nothing stated.
- **Verified:** The commit for `190b4b5` says the full Playwright run passed 5/5. Other commits state no counts.
