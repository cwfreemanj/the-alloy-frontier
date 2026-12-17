# Music: each area's own, and battle music

Every area of the world has calm music of its own. When a fight starts, battle music takes over, and a boss brings its
own. When the fight ends and things have been quiet for a while, the area's music eases back in. Each new path (the
Ashfall Rift, Rimeglass Hollow, Thornveil Deepwood) and the Foundry Depths have their own calm, battle and boss music,
shared by the path's zones.

## 1. How the music is chosen

The rules are in `apps/web/src/audio/music.ts` (`MusicDirector`), tested in `apps/web/test/music.test.ts`. `GameAudio`
plays what it chooses.

- **Area music.** The player's area (`zoneAt`, or the Foundry Depths when inside them) picks the calm track from
  `AREA_MUSIC`. A new area's music starts once the player has been there 1.5 s, so a step over a border and back changes
  nothing.
- **A fight starts** when an enemy within 22 m has been alerted to the player, or fighting them, for 0.6 s (so passing a
  patrol that looks round doesn't switch the music on), or straight away when an enemy's hit lands on the player
  (blocked hits count, dodged ones don't). Training dummies never count.
- **A boss** (an elite: the Foundry Warden, the Sow, the Magma Warden, the Frost Colossus, the Grove Matriarch) within
  40 m and engaged brings in boss music at once, even mid-battle.
- **The fight ends** 6 s after the last sign of it: then the area's music returns. Boss music lingers 4 s after the
  boss is beaten or left behind, then gives way to battle music if others are still fighting, or else to the calm. A
  hit the boss landed just before it fell doesn't count as a new fight.
- **The battle music is the area's where the fight began.** Running over a border mid-fight doesn't swap it; a fight
  that goes on in the new area for 8 s takes on that area's battle music (a 3 s crossfade). Boss music stays the boss's
  area's. When the fight ends, the music settles on the area the player is in by then.
- **Fades.** Battle and boss music come in quickly (1.2 s); the calm comes back slowly (4 s); one area's music to the
  next takes 3 s; boss to battle 2 s. Battle and boss music start from the top each time; calm music carries on where it
  left off.
- **Volume and silence.** Everything goes through the music volume slider (Esc, Settings). Nothing plays before the
  first click or key press (browsers require it), and never with `?noaudio`.

The game's test hook, `window.__alloy.state()`, shows `music: { mood, area, track }` (what should play) next to `audio`
(what is playing).

## 2. The tracks

All were made with AI, in the Aitubo AI Music Generator (model S5.5, instrumental) on Neal's account. Aitubo makes its songs
with Suno: each song's Suno ID is in `ASSET_PROVENANCE.md` and in the file's own tag, and section 4 has the terms. Each is
MP3 at 96 kbps, about −16 LUFS, 2 to 3 minutes, with silence trimmed from both ends so the loop has no gap.

| Track id | File | Plays in | Made |
| --- | --- | --- | --- |
| `town` | `town-mossheart-village.mp3` | Emberhold Village | Neal, 4 Oct 2026 |
| `wilds` | `wilds-whispering-grove.mp3` | Ironwood Trail | Neal, 4 Oct 2026 |
| `quarry` | `calm-ironglass-quarry.mp3` | Ironglass Quarry | Neal, 29 Nov 2026 ("Glowroot Hollow") |
| `foundry` | `calm-dormant-foundry.mp3` | Dormant Foundry | Area music pass |
| `depths` | `calm-foundry-depths.mp3` | The Foundry Depths | Area music pass |
| `ashfall` | `calm-ashfall-rift.mp3` | Ashfall Rift's three zones | Area music pass |
| `rimeglass` | `calm-rimeglass-hollow.mp3` | Rimeglass Hollow's three zones | Area music pass |
| `thornveil` | `calm-thornveil-deepwood.mp3` | Thornveil Deepwood's three zones | Area music pass |
| `combat` | `combat-goblin-banner-run.mp3` | Battles in the first slice (village, trail, quarry, foundry) | Neal, 20 Oct 2026 |
| `depthsBattle` | `battle-foundry-depths.mp3` | Battles in the Depths | Area music pass |
| `ashfallBattle` | `battle-ashfall-rift.mp3` | Battles on the Ashfall Rift | Area music pass |
| `rimeglassBattle` | `battle-rimeglass-hollow.mp3` | Battles in Rimeglass Hollow | Area music pass |
| `thornveilBattle` | `battle-thornveil-deepwood.mp3` | Battles in Thornveil Deepwood | Area music pass |
| `boss` | `boss-forge-warden.mp3` | The Foundry Warden | Neal, 28 Aug 2026 |
| `sow` | `boss-the-sow.mp3` | The Sow (Depths) | Area music pass |
| `magmaWarden` | `boss-magma-warden.mp3` | Magma Warden (Ashfall Rift) | Area music pass |
| `frostColossus` | `boss-frost-colossus.mp3` | Frost Colossus (Rimeglass Hollow) | Neal, 29 Nov 2026 ("Vaelhrim Falls") |
| `groveMatriarch` | `boss-grove-matriarch.mp3` | Grove Matriarch (Thornveil Deepwood) | Area music pass |

Boss music goes by area: each path and the Depths have one kind of elite, so the area's boss music is its boss's.

### How the area music pass made them

Each new track was one generation (250 tokens, two takes; 13 generations and 3,250 tokens in all) in Custom mode, with Instrumental on, the title below and this
style text. Of the two takes, the one kept is the one whose ends match best for looping: no long fade-out, no silence,
the level at the end close to the level at the start (measured, not listened to: see section 5).

| Title | Style text |
| --- | --- |
| Alloy Dormant Foundry | Dark fantasy RPG exploration loop, 70 BPM. Low brass drones, distant anvil strikes, slow ticking machinery, breathing bellows, low strings. Ominous, patient. Instrumental, seamless loop. |
| Alloy Foundry Depths | Dark fantasy dungeon exploration loop, 65 BPM. Deep frame drums, bowed metal, wordless low choir pads, hiss of cooling iron. Close and oppressive. Instrumental, seamless loop. |
| Alloy Ashfall Rift | Fantasy RPG exploration loop, 80 BPM, volcanic badlands. Hand drums, duduk-like reed lead, low drone, crackling heat. Dry, heavy, wary. Instrumental, seamless loop. |
| Alloy Rimeglass Hollow | Fantasy RPG exploration loop, 70 BPM, frozen pass and ice caves. Glass harmonica, celesta, airy string pads, soft wind, long rests. Cold, sparse. Instrumental, seamless loop. |
| Alloy Thornveil Deepwood | Fantasy RPG forest exploration loop, 90 BPM. Plucked strings, wooden flute lead, soft hand percussion, low strings; old ruins in deep shade. Warm but watchful. Instrumental, seamless loop. |
| Alloy Ashfall Battle | Fantasy RPG battle loop, 140 BPM, full strength from the first beat. Driving war drums, distorted low brass, fiery staccato strings. Urgent, volcanic. Instrumental, seamless loop. |
| Alloy Rimeglass Battle 2 (the first try never finished) | Fantasy RPG battle loop, 140 BPM, full strength from the first beat. Fast staccato strings, icy bells, taiko drums. Cold and tense. Instrumental, seamless loop. |
| Alloy Thornveil Battle | Fantasy RPG battle loop, 135 BPM, full strength from the first beat. Wild folk percussion, fiddle, driving low strings. A feral forest chase. Instrumental, seamless loop. |
| Alloy Depths Battle | Dark fantasy RPG battle loop, 130 BPM, full strength from the first beat. Industrial percussion, hammered metal, pounding drums, grinding strings. Instrumental, seamless loop. |
| Alloy The Sow | Dark fantasy boss battle loop, 110 BPM, instant full intensity. Huge slow crushing drums and brass, squealing metallic edge, furnace roar. Instrumental, seamless loop. |
| Alloy Magma Warden | Epic fantasy boss battle loop, 120 BPM, instant full intensity. Massive drums, wordless choir, roaring low brass; molten and relentless. Instrumental, seamless loop. |
| Alloy Grove Matriarch | Epic fantasy boss battle loop, 120 BPM, instant full intensity. Deep strings, wooden percussion, a haunting folk melody turned fierce. Instrumental, seamless loop. |

## 3. Adding or replacing a track

1. Generate it (instrumental, 2 to 3 minutes; for battle and boss music, strong from the first beat, since they restart
   every fight). Keep the take that loops best. Note the generator, its model, and whose account it was made on.
2. Convert it to what the game loads: silence trimmed from both ends, loudness to about −16 LUFS, MP3 at 96 kbps. Keep
   the tag the download carries (`made with suno; …`): it says where the song came from, and Suno's terms forbid hiding that.

   ```
   ffmpeg -i in.mp3 -map 0:a:0 -af "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,loudnorm=I=-16:TP=-1.5:LRA=11" -ar 44100 -ac 2 -b:a 96k -map_metadata 0 -id3v2_version 4 -write_id3v1 0 apps/web/public/audio/music/<file>.mp3
   ```

   The area music pass ran `loudnorm` in two passes (measure, then apply with `linear=true`), which keeps a track's
   dynamics; the one-pass command above is close enough for a single track. Commit only the converted file, never the
   download.
3. Add it to `MUSIC_TRACKS` in `apps/web/src/audio/music.ts` (`restart: false` for calm music, `true` for battle and
   boss music), and point its areas at it in `AREA_MUSIC`.
4. Add a row to `ASSET_PROVENANCE.md`: the file, what it's for, the generator and model, the song's ID, whose account,
   and the terms.
5. Run `npm test`: the music test checks that every track names a file that exists, that battle and boss tracks
   restart, that each path's music is its own, and that every track is used.

Each track adds about 2 MB to the repository. Players only download the tracks they hear, as they hear them.

## 4. Licence

Checked on 16 Dec 2026, on both sites and in Neal's library on each.

- **Where the songs come from.** All 18 are in Neal's Aitubo library, and none is in his Suno library. Aitubo makes its
  songs with Suno: every download carries Suno's tag and the song's ID. On suno.com, each ID opens our song under an account
  that isn't ours, a different one each time.
- **Aitubo says they're ours.** The questions on its [pricing page](https://aitubo.ai/pricing/) say that users own what they
  make, music included, and may use it commercially. Its [terms](https://aitubo.ai/terms/) (1 Aug 2024) don't say who owns
  it, and say that where a third party runs a feature, that party's terms apply too.
- **Suno's terms leave it open.** Its [terms](https://suno.com/terms) (3 Sep 2026) give a song's rights to the paying account
  that made it, and allow commercial use only of songs downloaded through a channel Suno approves. Neither site says whether
  Aitubo is one.
- **The contest** allows music made with AI, even before it opened, if the tool's terms let us use it
  ([rules](https://opengame.io/rules), 15 Dec 2026). Four of ours are older than 18 Nov: "Forge Warden" (28 Aug), "Mossheart
  Village" and "Whispering Grove" (4 Oct), and "Goblin Banner Run" (20 Oct).

**Decision (Neal, 17 Dec 2026): we keep these songs.** Our right to them rests on what Aitubo tells its users. If that ever
changes, they can be made again on a paid Suno account of our own: section 2 has twelve songs' descriptions, and Neal's
Aitubo library has the other six's (only style tags for "Forge Warden").

## 5. Not checked yet

Nobody has listened to the new tracks in the game: the takes were chosen by measuring their levels, and the loops by
their ends. Play through each area and a fight there, and say which to swap or regenerate.
