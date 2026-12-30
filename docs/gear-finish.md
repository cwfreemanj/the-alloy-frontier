# The finish on gear, and the two smiths

Written 2026-12-22. Neal asked, on moving to Claude Opus 5.6, for an analysis of what's built and for the swords, armour
and players to be taken a level up. This is that first step: every weapon, shield, helmet and piece of armour the forge
makes is worked up from its recipe into a finished thing, and the two playable smiths are people in clothes instead of
paint on a mannequin.

Taken further on 2026-12-29, when Neal had seen it and asked for more: an ironglass sword should "effectively mirror whatever
is in the environment". Polished gear now mirrors the real world round the player ([The mirror](#the-mirror)), ironglass is
a true mirror glass ([Mirror glass](#mirror-glass)), and steel, brass and cut stones were taken up with them.

![Ironglass, before above and now below: a sword, a shield, and a sword whose Storm Arc has awakened](gear-finish/mirror.jpg)

**The Model Workshop still designs everything.** `world/workshop/equipment.js` is the creative director's generator, byte
for byte. It says what parts a piece has, where, how big and in what colours. The finish takes that recipe and gives each
part its real form and stuff. A new shape, size or colour belongs in the workshop, and the finish follows it.

![The same five players before the finish, above, and with it, below](gear-finish/party.jpg)

## What changed

| | Before | Now |
| --- | --- | --- |
| **Blades** | A flat bar with a groove drawn on it | Ground: a honed edge, a hollow bevel up to a shoulder, a real fuller, a curved point |
| **Hilts** | Boxes and cylinders | A forged guard, a wound grip with its binding, a turned pommel, peened over the tang |
| **Plate** | Rings of metal round the body | A breastplate and backplate with rolled, gilt edges, strapped at the sides; lames that ride over each other |
| **What metal mirrors** | A painted room, the same everywhere | The village, the mine or the forge round the player, as it is at that moment |
| **Ironglass** | A blue bar with a bright edge | Blades of mirror glass, shields of leaded panes, armour laced from glass lames |
| **Gems and crystals** | A bright colour | Cut stones with an inside: broken back faces, veins, colour that deepens with thickness |
| **Mail, leather, wood, cloth** | A colour with a little noise | Riveted rings, grained leather, planed wood, woven cloth, close up |
| **Wear** | None | Bare steel where edges rub, dirt in the corners, contact shadow |
| **The smiths** | Skin, shirt, apron and beard painted on a mannequin | A sculpted face with real eyes, hair and beard laid lock by lock, a linen shirt, wool trousers, a leather apron and boots |
| **Drawing a smith in full iron** | 131 draw calls, shield and helmet apart | 7 |

## How a piece is made

1. **The recipe** comes from the workshop, toned by `ArmourTone.ts` as before.
2. **Each part gets its form** (`entities/finish/parts.ts` for what's held, `harness.ts` for what's worn). A box called a
   crossguard becomes a crossguard; a box called a fuller becomes the groove itself. Sizes and places stay the recipe's, so
   grips, reaches and fits don't move. A part with no maker of its own gets a plain finish: curves with enough facets and
   eased edges.
   **A sword is one piece from pommel to point.** In the recipe, blades stand 1 to 5 cm above a crescent guard, and a winged
   guard stops just short of its blade. The finish seats both in a forged block. A tower shield's face, one flat sheet between
   its corners there, follows the shield's curve, so its boss, stones and straps lie on it.
   **A helmet has its inside too** (`lined` in `shellLoft`). Gear is drawn from its front only, so the world shows through a
   shell seen from behind. Other shells have only a lip turned in at their edges: nothing else shows more of its inside.
3. **It's shaded by its own form** (`shade.ts`): how open each point is to the light, worked out once. A plate is one
   smooth surface, ridges and all, and its rolled edge another (`Billet.surfaces`); everything else creases by its angle.
4. **It's joined** into one mesh drawn with one material (`mergeFinished`), whatever the piece is made of.

`entities/GearBuild.ts` is the one door: everything that shows gear (held, worn, on the ground, in the menus, on other
players) builds it there, with `buildGear` and `mergeGear`. `setGearFinish(false)` gives the workshop's own build back, for
comparing.

**Left to the workshop's own materials:** a cape's cloth, lining, trim and sigil, and the pressure gauge's printed face.

## The material

One material draws all finished gear (`finish/GearMaterial.ts`). What a spot is made of travels with its vertices:

| Attribute | Holds |
| --- | --- |
| `gearTint` | the colour, and its own light |
| `gearKind` | which swatch, how metallic (mirror glass: how silvered), how rough, how strong the swatch is (a cut stone: how thick it is) |
| `gearWear` | how exposed the spot is, how open to the light, 1 for a cut stone and a half for mirror glass, how much the welded layers show |

- **The swatches** (`swatches.ts`) are 15 small tiles drawn from height fields in code: steel, hammered, cast, leather, wood,
  weave, mail, wrap, bone, welded, twist, plain, skin, hair, and what's seen inside a cut stone. No image files. A background
  worker draws them while the game loads, and another the hall (`grain.ts`). A worker can only start while its page is free,
  so both are started before the page gets busy raising the world (`grainStarted`), and are done by the time it stands.
- **The hall** (`hall.ts`, `room.ts`) is what metal mirrors where there's no world round it: in the menus, at the forge and on
  low graphics. It's a smith's hall in the evening, painted in code: tall leaded windows, posts and beams on stone, a lit
  hearth, rafters with a skylight. At the forge it turns slowly round the piece on show, so light runs along a blade
  (`ForgeStage.ts`; it stands still on low graphics, or if the player asks for less motion).
- **Out in the world, gear takes the world's light.** `EmberholdWorld.render` hands the material the sky's colour, the haze's,
  the sun's direction and how bright it is there, so plate is warm at dusk and dim in the mine (`worldAmbient`).
- **Two limits keep metal from glaring:** the sun on a flat blade, and the brightest reflection. Both are in `SHADE`.
- **A stone has an inside** (`AMBIENT`). The look bends as it goes in and lands on broken back faces, each throwing forward its
  own piece of the surroundings, with veils between; the colour deepens with the stone's thickness. Each facet is laid out by
  the way it lies (`windows` in `index.ts`), so nothing in it is stretched.
- **Metals keep their colour in warm light.** Ground steel stays grey and blued plate stays blue under an evening sky; without
  that, blades went cream and the ironglass set went brown (`gearGround` and `gearCool`).
- **A thin bright line fades into the steel** once it's narrower than a pixel. It used to break up into dots down a blade.
- **Change `customProgramCacheKey` whenever the shader changes.** Browsers would otherwise go on using the old one.
- **Keep it short.** A graphics card's shader compiler copies every function out at every place it's called, and this one is
  built again for each graphics preset (each has its own number of lamps). Work out once what's the same for every look, and
  look in a loop. The game builds it in the background after the title comes up, and again after a preset is changed
  (`Game.buildGearLooks`); if it isn't ready when a piece goes on, the picture stops for as long as it takes.

**Everything read from the corners is clamped to 0..1.** On high graphics (MSAA) a triangle's edge reads its corners'
values a little beyond them. A colour below 0 raised to a power isn't a number, and the bloom spread one such pixel over the
whole screen: high graphics went blank. `gear-material.test.ts` holds that line.

## The mirror

`world/WorldMirror.ts` keeps a live picture of everything round the player, and polished gear shows it.

- **Six small views** (ahead, behind, left, right, up and down) make one picture, taken from the player's chest. One view is
  drawn at a time, 24 a second at the most, after the frame's own picture, so the sun's shadows are already there. A new
  picture is begun when the player has walked 40 cm, or every 2 seconds while they stand. The last two are kept, and the
  older fades into the newer.
- **It's 512 pixels a side on high and 256 on medium.** Low has none and shows the painted hall.
- **It costs nothing when nothing shines.** Gear says when something polished was drawn within 32 m (`GEAR_SEEN`), and
  without that no view is made.
- **Things stand where they stand.** A reflection is looked up from the spot on the sword, not from the middle of the picture:
  near things (about `reach` metres off) and the ground under the player are where they should be (`gearThere`).
- **What's in it:** whatever `showInMirrors` was called on: houses, terrain, rock, water, the forge with its roof on, the mine,
  the Depths, the sky, the lamps, trees within 55 m, and each fire as a plain glowing tongue.
- **What isn't:** grass, shrubs, far trees, sparks, people and their gear. They cost more than they'd show.
- **Something new in the world** that should show in a blade needs `showInMirrors(root)` once. **Every lamp must be in it**
  too: three makes different shaders for a different number of lamps, and would build them all again for each view.
- **A rough surface is blurred to match,** with five looks round the reflection, or the picture's pixels would show.
- **A held blade is turned toward the skyline.** The way people hold a sword, its flat side mirrors the empty sky over their
  heads. So what it mirrors is turned down, as if it were held a little more upright, and it fills with roofs, trees and
  fires (`VERTEX_MAIN`). The whole of a thing turns by the same, so the picture isn't bent. Round things and worn armour turn
  a little at each point instead, down from the empty sky and up from the bare ground.
- **A suit's plates keep some of the hall where they look down** (`gearDull`). Half of a breastplate and all of a skirt of
  lames look at the ground, which is one flat brown out in the square, and flat brown in blue glass was a dead grey. There, the
  hall's light and dark bands show through, as bright as the place is. Blades and panes show only what's really there.
- **The menus never see it.** Each has a renderer of its own, so the picture is lent to the gear while the world is drawn, and
  taken back after.
- **Clothes don't mirror.** Outdoors their light is the same from every side but the sun's; the hall's dark floor had put a
  black fold under the arm.

## Mirror glass

Ironglass is "cyan quarry glass that grows through iron. Clean prisms and cold light" in the workshop's catalogue. What's made
of it is now silvered glass, a mirror with a cool tint that keeps a little of what's behind it.

- **Which gear has it** (`Smith.glazed` in `parts.ts`): whatever's made with more than a fifth of ironglass. In the game that's
  the `quarry_glass` blend. Emberhold's own iron has 14 parts in 100, in its gems, and stays iron.
- **Where:** what a thing cuts with (`CUTS`), a shield's face, and the plates an ironglass suit is laced from (`GLAZED`). The
  maces but the flanged and spiked, all the staffs but the trident, the bows, the helmets and the armour that isn't laced
  from plates have no such part in their recipes: they're polished blue steel with cut stones.
- **Blades are cut, not forged** (`cutGlass`). They keep their recipe's outline and groove. The "shard" sword is a grown crystal,
  with six sides and a broken point (`prism` in `blade.ts`).
- **A shield is leaded panes** (`panes.ts`): a table round the boss and a ring of facets out to the rim, in an iron lattice with
  a stud at each joint. A crescent's are laid in sectors, so no pane crosses its hollow.
- **Each facet is bowed a little** (`mirrorFacets` in `index.ts`), as hand-poured glass is. A dead flat mirror as narrow as a
  blade shows one spot of the world; bowed, it shows sky, roofs and ground along its length. Ground steel is, too.
- **An ironglass suit is glass laid over iron,** so its plates have a little blue of their own (`gearGlaze`), and one that
  mirrors brown ground still reads as ironglass. A blade or a pane is silvered, and takes its colours from the world.
- **The lights in weapons are the recipes' own** (light fuller, heat seam, edge glow, limb inlay, light rail and seam). On glass
  they're thin and dim: any more, and their glare was all there was to see of the blade. On steel they're calmer than they were
  too (`calm` in `parts.ts`).
- **An awakened weapon has lightning in it** (`entities/StormBlade.ts`). Only ironglass can awaken the Storm Arc, so the best
  ironglass swords had a glowing bar through the middle that hid the mirror. Now thin arcs strike along the weapon and fade, and
  it's a clear mirror between them; as the Storm Arc winds up they're everywhere and it blazes. It's the weapon's own shape
  drawn once more, so it fits every design.

## Colours are the creative director's

The finish works a metal; it doesn't choose its colour. `finish/stuff.ts` says how each of the workshop's materials is
worked, and has the few numbers that touch a colour:

- **`RUSSET` (0.28) and `RUSSET_LIFT` (1.3): the red iron.** Emberhold's iron is "dense red iron" in the workshop's
  catalogue. A flat red read as leather, so it's worked as russet steel: a red-brown skin of oxide, gilt at the rims, bare
  where it rubs, and since 29 Dec polished like a parade suit. `RUSSET` is how far the red is drawn toward grey steel. **The
  shade is the creative director's to settle.**
- **Rarer gear is polished finer** (`stuffOf`): a common blade still shows its grinding, a legendary one hardly any.
- **Blades are clean steel** whatever the plate is, as before, and a fuller's floor is the workshop's own dark colour for it.

## On the body

- **Plate doesn't bend with the skin.** Each plate rides its limb's bone, a shoulder's lames each turn a little further
  down the arm, a knee cop sits halfway between thigh and shin, and a breastplate leans with the spine (`hangOf` in
  `WornArmour.ts`). Mail, straps and cloth take the body's own weights.
- **Some parts ride one bone and nothing else** (`STIFF`): a pouch, and a gauntlet's knuckles with the stone set in them.
- **A forearm's sleeve goes on up inside the upper arm's**, so a bent elbow doesn't open a gap between the two.
- **A cape is kept off what's really worn under it.** It used to allow a fixed 5.8 cm, and a breastplate's hem came through
  the cloth, in the live game as well. `ClothCape` now measures the piece, or the smith's shirt when there's no breastplate.
  A cape that ends above the hips stands clear of the shirt's sleeves too; a longer one isn't pushed out for them, because
  that swung it sideways at a run. The cape's own drape is unchanged: it's the forge's, as the creative director asked on
  18 Dec.

## The smiths

"Smith (broad)" and "Smith (slim)" were a mannequin with clothes painted on. The rule from 14 Dec stands: *less mannequin
and more like a person, without changing the mannequin, so armour and equipment still fit*. So **the mannequin is still there,
every point, bone and weight of it**. Armour, helmets and shields are measured on it. It just isn't drawn.

- **They're made once**, on a developer's machine, by `entities/person/make/`: the head is sculpted, the clothes are cut a
  little loose and dropped on the body until they lie still, and the hair is laid in locks. None of that code is in the game.
- **The game loads one small file each** (`public/models/smiths/`, 445 KB and 392 KB, zipped) and draws one mesh.
- **Clothes come off under armour**, slot by slot (`UNDER` in `person/index.ts`). Two slots are there for what stops short:
  the shirt's sleeves come out from under a jerkin's, and knitted hose show in boots cut lower than the smith's own.
- **What still shows gives way to the armour beside it** (`person/plateOver.ts`), and ends at least 4 mm inside it. A box
  round a piece takes in too much (a shoulder plate's holds the collar and half the chest), so cloth looks for the piece
  itself: `PlateOver` outward from the shoulder's joint, and `ShellOver` outward from the middle of a trunk, an arm, a shin
  or a boot. `MINDS` says which of them each piece of clothing gives way to.
- **Cloth under leather bends as the leather does.** The trousers take the apron's weights where the thigh bends; on their
  own they creased out through it. The apron is cut away between the legs, round at the top, as a farrier's is.
- **Without the file** (or in a browser too old to unzip it), the body keeps its paint (`models/Person.ts`).

After any change in `entities/person/make/`:

```
node tools/asset-pipeline/smiths.mjs          both smiths, about 25 seconds
```

`smiths.test.ts` fails until that's done.

## Looking at it

Open the game with **`?gearlab`** (with `npm run dev`, or on any build). It shows any forge piece or a dressed smith, as the
workshop builds it, with the finish, or both side by side, in the game's own light. Everything on the panel can also be put
in the address, for example:

```
?gearlab&item=iron_longsword&rarity=rare&finish=both&light=golden
?gearlab&body=ybot&set=iron&item=iron_longsword&pose=p_block&helmet=0
?gearlab&item=greatsword:serpentine:ironwood_ranger
?gearlab&body=xbot&set=none&wear=chest:jerkin:ironwood_ranger,iron_pauldrons
```

Found blueprints roll any of the workshop's designs, so `item` and `wear` also take a design by name: type, shape and blend
(`packages/item-gen/src/designs.ts`). `wear` is a list, and goes on over the set.

The Gear Lab's pieces mirror the painted hall. To see the live mirror, a hero has to stand in the world: `npm run world`, open
**http://localhost:2568/?debug**, play as a guest, and type this in the browser's console (F12). It works on your own computer
only.

```
for (const id of ['ironglass_longsword', 'ironglass_shield', 'ironglass_helmet', 'ironglass_chestplate']) await __alloy.wear(id)
```

`iron_longsword`, `iron_shield`, `iron_helmet` and `iron_chestplate` put on the red iron. Low graphics have no live mirror
(Settings, Graphics).

## What the tests hold

| File (`apps/web/test/`) | Holds |
| --- | --- |
| `gear-designs.test.ts` | Every design but the capes, in two blends each: sound numbers, 400 to 40,000 triangles, near the workshop's own size; shield faces on their curve; no gap in a sword; a helmet with all of its inside |
| `gear-plates.test.ts` | A plate is one smooth surface with a crease at the foot of its rolled edge; sleeves close at a bent elbow; a gauntlet's stone stays on its knuckles |
| `gear-material.test.ts` | Each piece of the shader finds its place in three's; corner values are read within 0 to 1; gear takes the world's light out in the world and the room's in the menus; only something polished and near calls for a mirror |
| `gear-glass.test.ts` | Glass in every design cut from ironglass, and in none with only a crumb of it; a grown crystal closed all round; panes that fill every shape of shield; every facet of a blade bowed; nothing stretched inside a stone |
| `gear-grain.test.ts` | The background workers have started before the page gets busy; what they paint is used; the page does it if they don't |
| `world-mirror.test.ts` | Views drawn one at a time, only when something shines, no faster than they should be, and with the renderer left as it was; the older picture giving way to the newer; the hall's light |
| `storm-blade.test.ts` | An awakened weapon is its own shape with lightning in it and nothing laid over it; "Reduce flashes" reaches it |
| `smiths.test.ts` | The files match the code; the mannequin is untouched; clothes give way to armour and come back; no gap at the wrist, belt, elbow or shin; nothing comes out through plates, sleeves, leg armour or the apron |
| `armour-worn.test.ts` | Armour on the body, and a cape clear of the breastplate under it, standing and running |

## What it costs

Measured on 29 Dec 2026 on Neal's laptop (Intel Arc 140V) in headless Chrome at 1920×1080, frame limit off, one player. The
laptop was busy with other programs, so the live game and this one ran side by side and took turns every two seconds: read
each row across.

| Full set, running through the village | Live game | Now |
| --- | --- | --- |
| Low, ironglass (no live mirror) | 50 fps | 52 fps |
| Medium, iron | 41 fps, graphics chip 19.6 ms a frame | 41 fps, 17.5 ms |
| High, ironglass | 40 fps, 23.5 ms | 40 fps, 23.2 ms |
| Pieces drawn | 1,423 | 1,168 |
| Loading to the title (middle of seven) | 3.8 s | 4.0 s |
| Loading in a browser just started (three each) | 6.9 to 7.4 s | 6.7 to 8.2 s |
| Models to download | 28.4 MB | 29.2 MB |

- **More triangles, far fewer draw calls.** A sword is 6,500 to 12,000 triangles instead of 700 to 3,000, in one draw
  instead of four to six. That pays for the mirror.
- **One view of the mirror** takes the graphics chip 0.4 to 1.1 ms with nothing else running, 1 to 3 ms on the busy laptop, on
  top of the time in the table and only on frames that draw one.
- **The longest pause as a piece goes on** is shorter for a shield (210 to 150 ms), and longer for pauldrons (70 to 155 ms),
  platelegs (110 to 175 ms) and a longsword (30 to 55 ms). A character who arrives fully dressed still builds everything in one
  go, about half a second, as before.
- **After a change of preset** the first set of gear can hold the picture for about a second while its shader is built, as in the
  live game. The game now builds gear's shaders again by itself after a change, so it's rarely met.

## Still open

- **The cape** is now the plainest thing on a smith. Its cloth is the workshop's and its drape was settled on 18 Dec, so any
  change is the creative director's call.
- **Maria and Exo Gray** are Mixamo characters with their own painted armour, and are as they were.
- **Small faults:** mail over the shoulder stretches a little when no pauldrons are worn; the slim smith's parting and the
  broad smith's temple each have a slightly discoloured patch close up; in a block, the lowest shoulder lame stands off the
  arm; at a run, a raised thigh comes over the front of a breastplate's hem when no leg armour is worn.
- **Nobody shows in the mirror.** It holds the world, the sky and the lights, not players, enemies or their gear. A whole picture
  takes six views, so it's new about four times a second at best: plenty for houses and hills, but people would move in it by
  jerks. To show them well it would have to be drawn several times as often.
- **On low, very close up,** the thin line of light down a sword breaks into dots.
- **The village's fires** are about half of its draw calls (576 of 1,160). It has nothing to do with gear, and is a small
  fix of its own (`fx/Vfx.ts`).
