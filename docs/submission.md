# The submission: posted by Wed 16 Dec 2026

Alloy is entered in a contest. The submission is due on **Fri 18 Dec 2026**, and we'll post it on **Wed 16 Dec**, which
leaves two days for anything that goes wrong.

**Where it stands (30 Dec 2026):** entered, and being judged. The entry is the creative director's, with Neal credited as a
helper. Entries have closed, the judges play the version that was live then (1.2.2), and winners are announced on 11 Jan 2027.
The game on OpenGame can still be updated: [how](#updating-the-game-on-opengame). The rest of this page is the plan as it was.

**The plan's status: a draft.** Neal proposed it on 10 Dec. The creative director will review it; change this page when they do.

Owners, as in the [roadmap](roadmap.md):
- **TD** is the technical director (Neal).
- **CD** is the creative director (cwfreemanj, they/them).
- **Agents** are the coding agents.

## The contest's rules

Read on 13 Dec 2026. The contest is [OpenGame Game Jam #1](https://opengame.io/jam); the [full rules](https://opengame.io/rules)
decide if anything here differs. Entries close on **18 Dec, 11:59 pm Pacific**. The version live then is the one judged, and
updates count until then. Winners are announced on 11 Jan 2027.

**Judges score five things, all equally:** creativity, depth, fun ("the first minute makes you want a second"), performance
and how it looks.

| The rule | Where we are |
| --- | --- |
| One person per entry, and no teams. Helpers can be credited. The organisers may ask for the development history. | Settled on 17 Dec: the entry is the creative director's, from their own account, and Neal is credited as a helper. |
| Made during the contest, which opened on 18 Nov. Music and other assets may be older, AI-made ones too if the tool's terms allow it (rules of 15 Dec). | The first commit is from 21 Nov. Four of our 18 songs are older ([music.md](music.md), section 4). CD: confirm nothing made for this game, such as the Emberhold map, is older. |
| Never ask a player for an account or a sign-in. | The contest copy has no accounts and never mentions them ([waking.md](waking.md), "The contest copy"). |
| A complete game, not a prototype. | The title no longer says "Prototype". |
| Everything in it is ours or licensed, and credited where its licence asks. | Credits are in the game, from [CREDITS.md](../CREDITS.md). The music stays, on Aitubo's word that its users own what they make (Neal, 17 Dec; [music.md](music.md), section 4). To settle: the licence of "Chunky Knight", which the Sentinel's model is based on (CD). |
| Draws its first picture with no internet. | It does, and plays alone. |
| Playing within 10 seconds, 45 FPS at 1920×1080, under 50 MB to download first, under 1.2 GB of memory. Missing one is a warning, and costs points. | Met on the development laptop, 13 Dec (#185, live since 14 Dec, [the numbers](perf/2026-12-13-loading-and-frame-rate.md)): about 3 seconds to the title screen (about 6 on the live site), and 65 FPS or more in the village, on the trail and in the quarry, even with other programs using nearly all of the graphics chip. The thickest woods ran at 38 to 42 then. Download is 16 MB. Memory is fine: the contest counts the page's highest heap ([limits](https://docs.opengame.io/reference/limits.md)), and ours is about 0.16 GB. |
| A desktop browser, with mouse and keyboard, at sizes from 1024×640 to 3440×1440. | It fills each of them. |
| Each upload is checked automatically before it goes live: at most 5 uploads in 24 hours. | Upload a private preview by Mon 14 Dec, so there's time to fix what the check finds. |

**The game's page takes:**
- a title (3 to 40 characters), a line under it (up to 140) and a description (40 to 1,000);
- up to 10 pictures, 16:9, 1920×1080 to 3840×2160 and up to 12 MB each, and a banner of the same kind;
- up to 4 videos of 5 to 120 seconds each: 16:9, at least 1920×1080, 24 fps or more and up to 200 MB (the page's own limits
  on 17 Dec). Any music in one has to be ours or licensed.

**A separate prize for using Meshy:** many of our props were made with it. Entering takes a post on X about the game, and the
email address of the Meshy account.

## Must be true when we post

1. **A newcomer gets through the first hour alone:** Orla's quest, their own masterwork longsword by about 35 minutes,
   and the Foundry Warden by about 60 ([first-hour.md](first-hour.md)).
   - Check: two people who've never played try it on the live link by Sun 13 Dec, and whatever stops them is fixed.
   - Who: TD and CD find the players; agents fix.
2. **No known blockers on the live link:** no stuck quest step, no crash, and no lost progress, also across a server
   restart.
   - Check: a fresh account on the live link on Tue 15 Dec. The known issues hold nothing that stops play.
   - Who: agents and TD.
3. **Every unit and browser test passes on the build we post.**
   - Check: `npm run typecheck`, `npm test`, `npm run build` and the full `npm run test:e2e` on main on Tue 15 Dec.
   - Who: agents. The browser run takes over Neal's cursor, so it waits for his go.
4. **30 FPS or more on medium on the slowest computer we can find.** The contest's own target is 45 at 1920×1080 on its test
   computer. The development laptops did 60 on 5 Dec, and 30 to 60 on the morning of 13 Dec. #185 about doubled that, and
   lowers the picture's size by itself where the frame rate stays under 45.
   - Check: a performance report (Esc → Copy performance report) in the village and on the Ashfall Rift. This is TD item
     7 in [NEEDED.md](NEEDED.md).
   - Who: TD or CD.
5. **3 or 4 people play together on the live server for 30 minutes,** with a party, the Depths, chat and trading, and no
   disconnects.
   - Check: a session on Sat 12 or Sun 13 Dec.
   - Who: TD and CD.
6. **Every asset's source and licence is written down and allows a contest entry.**
   - Check: [ASSET_PROVENANCE.md](../ASSET_PROVENANCE.md) is complete. The music's terms were checked on 16 Dec,
     and Neal decided on 17 Dec to keep it ([music.md](music.md), section 4).
   - Who: CD, for the art.

## By date

**By Sat 12 Dec**
- Both: read the contest's rules and judging criteria, and change this page to match.
- CD: play the live build and send notes.
- Both: settle the open names: Hildegicel and Herenet (TD item 17). The gates were settled on 10 Dec (#163): +x is
  west, so the Ashfall Rift's gate is the West gate.

**By Mon 14 Dec: the feature freeze, at the end of the day**
- Agents: the fixes from the playtests.
- Stretch: part 3 of the forge plan, the Moulin pair. Only if it can be live by Sun 13 Dec
  ([handoff](handoff/forge-hand-and-awakenings.md)).
- CD: your most visible model or effect (the Sow and its pigs?), and the Hrofsele notes' words (CD item 27).
- Both: upload a private preview to OpenGame, to see what its check says.
- TD: decide on the always-on server for judging. It's about $7 a month; the free one takes about a minute to wake. OpenGame
  serves the contest copy itself, so judges can start playing at once, alone, and join the world when it wakes.

**Tue 15 Dec: fixes only**
- Agents: the final full test run (benchmark 3), and a fresh-account play-through on the live link.
- CD: 6 to 8 screenshots (16:9, at least 1920×1080), and a video of 60 seconds at most.
- TD: the description, the controls, the known issues and the credits.

**Wed 16 Dec: post it.** Thu 17 and Fri 18 Dec are a buffer, for blockers only.

## Updating the game on OpenGame

An entered game can be updated after the close. From OpenGame's guides on [jams](https://docs.opengame.io/guides/jams.md) and
[updates](https://docs.opengame.io/guides/updating.md), read on 30 Dec 2026:
- The judges go on playing the version that was live at the close. Everyone else gets the newest one.
- Players keep the version they have until the new one passes OpenGame's review. It then **goes live by itself**, with nothing to
  confirm, so play its private preview as soon as it's there. The preview plays alone: our server lets in only the published
  address.
- Saves carry over. At most 5 uploads in 24 hours.

**Until 11 Jan 2027 the judged version plays on our live server too:** no change to the server or its messages that 1.2.2 can't
follow.

To make an update:
1. Build main: `npm ci`, then `npm run build`. It's the same build as the live site's. The game notices by itself that it's on
   OpenGame (`apps/web/src/edition.ts`).
2. Try it the way OpenGame runs it: in a sandboxed frame at another address, without internet and with storage refused. No
   screen may mention accounts: a release was returned for that on 19 Dec.
3. For a file to hand over, zip what's inside `apps/web/dist`, with `index.html` at the top and forward slashes in the names.
   PowerShell's own zip writes backslashes.
4. The creative director uploads it from their account as a minor version, with a title and notes for players. The command
   runs on the folder with the built game (or the unpacked zip), not on the project, which the check refuses:
   `opengame deploy <folder> --minor --update-title "…" --notes-file …`. If the folder isn't linked to the game yet, run
   `opengame link <folder> --game <id>` first; `opengame games` lists the ids.

## For agents

- Until 16 Dec the benchmarks come first. Say in each pull request which one it serves.
- The contest copy may not mention accounts anywhere a player can read. `apps/web/src/edition.ts` says which copy this is, and
  `?contest` shows it on this computer. New text about signing in has to be left out there (`GUESTS_ONLY`).
- After the freeze at the end of Mon 14 Dec, only fixes go in, unless Neal says otherwise.
- When a benchmark is met, mark it here with the date and the evidence, in the pull request that meets it.
