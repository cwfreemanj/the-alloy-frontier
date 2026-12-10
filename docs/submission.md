# The submission: posted by Wed 16 Dec 2026

Alloy is entered in a contest. The submission is due on **Fri 18 Dec 2026**, and we'll post it on **Wed 16 Dec**, which
leaves two days for anything that goes wrong.

**Status: a draft.** Neal proposed it on 10 Dec. The creative director will review it; change this page when they do.

Owners, as in the [roadmap](roadmap.md):
- **TD** is the technical director (Neal).
- **CD** is the creative director (cwfreemanj, they/them).
- **Agents** are the coding agents.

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
4. **30 FPS or more on medium on the slowest computer we can find.** The development laptops do 60.
   - Check: a performance report (Esc → Copy performance report) in the village and on the Ashfall Rift. This is TD item
     7 in [NEEDED.md](NEEDED.md).
   - Who: TD or CD.
5. **3 or 4 people play together on the live server for 30 minutes,** with a party, the Depths, chat and trading, and no
   disconnects.
   - Check: a session on Sat 12 or Sun 13 Dec.
   - Who: TD and CD.
6. **Every asset's source and licence is written down and allows a contest entry.**
   - Check: [ASSET_PROVENANCE.md](../ASSET_PROVENANCE.md) is complete. The music's terms (Aitubo's and Suno's, TD item 9)
     allow it.
   - Who: TD for the music, CD for the art.

## By date

**By Sat 12 Dec**
- Both: read the contest's rules and judging criteria, and change this page to match.
- CD: play the live build and send notes.
- Both: settle the open names.
  - Hildegicel and Herenet (TD item 17).
  - The East and West gates: with north at the top, the map shows the East gate on the west side.

**By Mon 14 Dec: the feature freeze, at the end of the day**
- Agents: the fixes from the playtests.
- Stretch: part 3 of the forge plan, the Moulin pair. Only if it can be live by Sun 13 Dec
  ([handoff](handoff/forge-hand-and-awakenings.md)).
- CD: your most visible model or effect (the Sow and its pigs?), and the Hrofsele notes' words (CD item 27).
- TD: decide on the always-on server for judging. It's about $7 a month; the free one takes about a minute to wake.

**Tue 15 Dec: fixes only**
- Agents: the final full test run (benchmark 3), and a fresh-account play-through on the live link.
- CD: 6 to 8 screenshots, and a video of 60 to 90 seconds.
- TD: the description, the controls, the known issues and the credits.

**Wed 16 Dec: post it.** Thu 17 and Fri 18 Dec are a buffer, for blockers only.

## For agents

- Until 16 Dec the benchmarks come first. Say in each pull request which one it serves.
- After the freeze at the end of Mon 14 Dec, only fixes go in, unless Neal says otherwise.
- When a benchmark is met, mark it here with the date and the evidence, in the pull request that meets it.
