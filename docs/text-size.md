# How big the text is

Since 30 Dec 2026 the interface grows with the window, and the player can pick a text size. The first player's note from
outside the team (27 Dec, on a desktop computer) asked for larger text and a cleaner character screen. The text was the same
number of pixels on every monitor, so the bigger the monitor, the smaller it looked.

## What a player sees

- **The interface grows with the window.** Everything is drawn 1.2 times its design size at 1920 × 1080, 1.6 times at
  2560 × 1440 and 2.4 times at 3840 × 2160. It's never drawn smaller than 1, which is what a window of 1600 × 760 or less
  gets.
- **Text size**, in the pause menu (Esc): small, normal, large, very large. It takes effect at once, the menus grow with
  it, and it's kept in the browser with the other settings.
- **A larger size stops growing where the screens would no longer fit.** At 1280 × 720 "large" and "very large" are the
  same, 1.085 times.

| Window | small | normal | large | very large |
|---|---|---|---|---|
| 1100 × 680 | 0.85 | 1 | 1 | 1 |
| 1280 × 720 | 0.85 | 1 | 1.085 | 1.085 |
| 1366 × 768 | 0.85 | 1 | 1.15 | 1.158 |
| 1536 × 864 | 0.85 | 1 | 1.15 | 1.3 |
| 1920 × 1080 | 1.02 | 1.2 | 1.38 | 1.56 |
| 2560 × 1440 | 1.36 | 1.6 | 1.84 | 2.08 |
| 3840 × 2160 | 2.04 | 2.4 | 2.76 | 3.12 |

The browser's own zoom changes nothing until it passes the interface's own scale (120% at 1920 × 1080, 160% at
2560 × 1440): it makes the window smaller in the page's pixels, and the interface shrinks to fit. The setting is the way to
larger text.

**Before and after,** the share of letters on screen under 14 px, at 1920 × 1080:

| Screen | Before | After |
|---|---|---|
| Playing | 94% | 0% |
| Inventory | 89% | 0% |
| Skills | 67% | 0% |
| Character | 22% | 0% |
| Proficiencies | 6% | 0% |

What must be read while playing (the quest, chat, messages, names, what a key does) is 18 px there, the least that
Microsoft's guideline for games on a PC asks for. The smallest text anywhere is 14.4 px; it was 8.4.

The Character screen's numbers use the room that stood empty under them: 21 px at 1920 × 1080 (they were 18) and 28 px at
2560 × 1440 (they were 19).

## How it works

- **A px in a style sheet is a design pixel:** the thing's size at scale 1. The build turns every px into `rem`
  (`apps/web/designPx.ts`, a PostCSS step in `vite.config.ts`), and `apps/web/src/ui/textSize.ts` sets the page's font size
  from the window and the text size. Style sheets are still written, and read, in px.
- **Hairlines stay.** A line of 1px or less is one pixel of the screen at every size.
- **Text sized by the window** (`0.9vw`) already grows with it. The build multiplies it by the picked text size
  (`--text-size`).
- **In code,** `rem(6)` is what 6px is in a style sheet. `uiScale()` is the screen's pixels to a design pixel, for what's
  drawn on a canvas (the map) or measured from the mouse.
- **The play screen** (`Hud.ts`) is written to every frame, and a line only when it changes (`write`, `setText`): the same
  text written again still costs the browser a new layout.
- **Things placed over the 3D world** (names, damage numbers) are placed in the screen's pixels, and only their text and
  boxes grow.

## Rules for new screens

1. **No text under 12px,** and 15px or more for what's read while playing.
2. **For small windows, ask the room there is:** `@container page (max-width: 1250px)`, never `@media (max-width: …)`. The
   window's own pixels know nothing of the text size. A rule about something other than the window's size, such as
   `prefers-reduced-motion`, is still `@media`.
3. **Every screen has to work with 1180 × 640 design pixels.** That's the least a larger text size leaves
   (`LEAST_ROOM`).
4. **No sizes in px in code.** Use `rem()`.
5. **What's under something that can grow starts where it ends,** not at a fixed distance from the top. On the left of the play
   screen, `tellHeight` (`apps/web/src/ui/dom.ts`) keeps how tall the vitals and a party's list are for the style sheet.

`apps/web/test/text-size.test.ts` checks the first two in every style sheet, and the sizes above. The browser tests check
the sizes in the running game, that the setting is kept, and that the stations fit four windows.

## What moved to make room

- **The Masterwork's "Hint" and "Restart"** are beside the last strike. They used to be under the work, where at 1366 × 768
  and smaller Orla's advice covered them.
- **The forge and the shop** have slightly wider side columns, and a long name goes on to a second line instead of ending in
  dots. In low windows the forge's four gauges sit two to a row.
- **Contract cards** leave out their own time left when they're narrow. The heading over the row gives it.
- **The players online** get two lines each: who they are, then what you can do.
- **Chat while a window is open** moves to the foot of the screen, each line on a dark strip.
- **The activity log** stops above the chat in a low window.

## Not done

- **Names over people's heads** still run past the edge of the window when someone stands there, as before.
- **Phones and tablets:** the game needs a keyboard and a mouse, and nothing here changes that.
