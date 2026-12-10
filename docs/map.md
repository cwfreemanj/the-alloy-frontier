# The map (M) and the small map

Neal asked on 9 Dec 2026: if nothing is on the M key, M should bring up a map of the area, because it was hard to tell
where you are from the small map's circles; and the map should look better and show the land players can actually walk on.

M was free (`apps/web/src/core/Input.ts` had nothing on it, and no screen used the key), so it now opens the map.

![The whole map, from the Dormant Foundry (top) to the Sunken Grove](map/map-whole.jpg)

![Emberhold, close in: the palisade and its gates, the buildings, the forge, the people, the river, bridge and jetty](map/map-village.jpg)

These pictures are from the game itself: the map's browser test in `tests/e2e/slice.spec.ts` saves them when `PW_MAP_SHOTS` names a folder.

## What it shows

**In the world above**, the whole area, north up, with you on it:

- **The ground and its height:** the ground's own colours (the same `groundColor` the 3D ground is painted with), lit from
  the top left so slopes and hollows show, with a contour line every metre of height (a darker one every five).
- **Where you can walk:** the walkable ground is bright. A dark line marks its edge, where the hills stop you
  (`playableSdf` at `HILL_REACH`, the same limit `Player.ts` uses). The hills beyond are grey and dim.
- **Water:** the river (its banks from the river's own samples), its deep middle that nobody can wade (found with
  `inDeepWater`), the falls, the mere it ends in, and the paths' pools (lava, the frozen pool, the grove's dark water).
- **What blocks:** every solid thing on the surface, drawn from the same shapes the colliders are built from: buildings
  with their roofs, the forge's walls round its floor, the palisade and gatehouses, the quarry's cliff walls, trees (a
  dot for the trunk, under a crown), rocks, crystal, ruins, posts and lamps. A unit test checks the map has exactly the
  world's colliders, so anything added to the world shows up (or the test says so).
- **Roads:** the trail north, the three paths out of the gates, and the side trails up to the ledges (dashed).
- **Crossings:** the bridge, the jetty and the ford's stepping stones.
- **Names:** the areas, with their enemy levels; the ledges; the gates; the ways down into the Foundry Depths and Wheal
  Orla; Master Smith Orla, Bram and Ubrella; the forge, the contract board and the training post; the bridge, the jetty
  and the ford. All are names the game already uses, or plain words. Names that would cover another wait until you zoom
  in.
- **You:** a cyan dot with an arrow the way you face, and a ring that pulses. **Where to go next:** the quest's orange
  marker, as on the small map. **Your party:** members in the same area, in green, with their names.
- A north arrow and a scale bar.

**In a place with its own space** (the Foundry Depths, a level of Wheal Orla, or a hidden way you're in), the map is of
that place instead: its rooms and tunnels with their names, its walls, the way up and the winze down, and in the Depths
its doors (red while shut, green once open).

![Wheal Orla's adit](map/map-adit.jpg)

The wheel zooms, dragging moves the map, double-click zooms in. **Find me** closes in on you; **Whole map** shows it
all. **M** or **Esc** closes it. Like the quest log (N), it doesn't open while you're typing in chat, while a question is
waiting, or over another window.

## Secrets stay secret

The hidden ways (the Hornito, the Moulin, the Hrofsele, docs/pockets.md) are never on the world map: not their portals,
not their names. Their ledges are named (anyone can see and walk them), but nothing marks the portal at the back. A hidden
way's own map shows only to someone standing inside it. The caches off the trail and the paths' chests aren't marked
either. The unit tests check all of this.

## The small map

![The small map in the village, the Ironglass Quarry and by the river](map/minimap.jpg)

![The small map in the game, in the Ironglass Quarry](map/minimap-game.jpg)

The small map in the corner keeps its size, its turning with the camera and its markers, but its ground is now the same
picture as the map's: the walkable ground, hills, water, roads, buildings and trees, instead of a circle for each area.
It's drawn at twice its size so it stays sharp on high-density screens, its markers have a dark rim, and an **N** on its
rim shows where north is as it turns. In the Depths and the mine it shows the place's rooms.

## How it's drawn (performance)

- `apps/web/src/world/MapData.ts` turns the world's data into the map's: sampling the ground (every 2 m), what blocks,
  water, roads, names, places, and the view's maths. It draws nothing and is unit-tested (`apps/web/test/area-map.test.ts`).
- `apps/web/src/ui/mapPaint.ts` draws a map **once** into an image (3 pixels a metre; 1080 x 1470 for the world) and keeps
  it. Each frame, the small map draws a piece of that image and a few dots; the map panel draws the image, the names and
  the markers.
- `apps/web/src/ui/AreaMap.ts` builds the world's image in spare moments from the title screen on, a few milliseconds at
  a go (it takes about 0.7 s in all on a development laptop), so nothing stutters. If M is pressed before it's done, the
  map says so and finishes it quickly. A place's image is small and drawn when first wanted.

## The look

A first pass: the colours, lines and lettering are the creative director's to restyle (`MAP_STYLE` in mapPaint.ts, and
`apps/web/src/ui/map.css` for the panel, in the quest log's dress).

## North, east and west

North is up, and the world's +x is on the left, because that is how the world looks from above. +x is west
(`packages/world/src/Layout.ts`), so the map reads as any map does: facing north, toward the Dormant Foundry, west is
on your left.

Until 10 Dec 2026 the world called +x east, so facing north the "East gate" was on your left: the compass was
mirrored, and this map, drawn true, showed it. Neal chose to swap the names rather than move north ("Swap them",
D50 in the GDD). The Ashfall Rift's gate is now the West gate and Rimeglass Hollow's the East gate; the gate
directions in the dialogue and the mine's East and West rooms swapped with them. Nothing in the world moved.

## Not done

- No fog of war: the whole map shows from the start (the secrets above excepted).
- Enemies and gathering spots are not on the big map; the small map still shows those near you.
- The map draws only an N arrow, no E or W.
