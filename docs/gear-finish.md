# The finish on gear, and the two smiths

Written 2026-12-22. Neal asked, on moving to Claude Opus 5.6, for an analysis of what's built and for the swords, armour
and players to be taken a level up. This is that first step: every weapon, shield, helmet and piece of armour the forge
makes is worked up from its recipe into a finished thing, and the two playable smiths are people in clothes instead of
paint on a mannequin.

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
| `gearKind` | which swatch, how metallic, how rough, how strong the swatch is |
| `gearWear` | how exposed the spot is, how open to the light, whether it's a stone, how much the welded layers show |

- **The swatches** (`swatches.ts`) are 14 small tiles drawn from height fields in code: steel, hammered, cast, leather, wood,
  weave, mail, wrap, bone, welded, twist, plain, skin and hair. No image files. A worker draws them while the game loads.
- **The room** (`room.ts`) is what metal mirrors in the menus: a dim workshop with a few strong lights.
- **Out in the world, gear mirrors the world.** `EmberholdWorld.render` hands the material the sky's colour, the haze's, the
  sun's direction and how bright it is there, so plate is warm at dusk and dim in the mine (`worldAmbient`).
- **Two limits keep metal from glaring:** the sun on a flat blade, and the brightest reflection. Both are in `SHADE`.
- **Metals keep their colour in warm light.** Ground steel stays grey and blued plate stays blue under an evening sky; without
  that, blades went cream and the ironglass set went brown (`gearGround` and `gearCool`).
- **A thin bright line fades into the steel** once it's narrower than a pixel. It used to break up into dots down a blade.
- **Change `customProgramCacheKey` whenever the shader changes.** Browsers would otherwise go on using the old one.

**Everything read from the corners is clamped to 0..1.** On high graphics (MSAA) a triangle's edge reads its corners'
values a little beyond them. A colour below 0 raised to a power isn't a number, and the bloom spread one such pixel over the
whole screen: high graphics went blank. `gear-material.test.ts` holds that line.

## Colours are the creative director's

The finish works a metal; it doesn't choose its colour. `finish/stuff.ts` says how each of the workshop's materials is
worked, and has the few numbers that touch a colour:

- **`RUSSET` (0.28) and `RUSSET_LIFT` (1.2): the red iron.** Emberhold's iron is "dense red iron" in the workshop's
  catalogue. A flat red read as leather, so it's worked as russet steel: a red-brown skin of oxide, gilt at the rims, bare
  where it rubs. `RUSSET` is how far the red is drawn toward grey steel. **The shade is the creative director's to settle.**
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

## What the tests hold

| File (`apps/web/test/`) | Holds |
| --- | --- |
| `gear-designs.test.ts` | Every design but the capes, in two blends each: sound numbers, 400 to 40,000 triangles, near the workshop's own size; shield faces on their curve; no gap in a sword |
| `gear-plates.test.ts` | A plate is one smooth surface with a crease at the foot of its rolled edge; sleeves close at a bent elbow; a gauntlet's stone stays on its knuckles |
| `gear-material.test.ts` | Each piece of the shader finds its place in three's; corner values are read within 0 to 1; gear takes the world's light out in the world and the room's in the menus |
| `smiths.test.ts` | The files match the code; the mannequin is untouched; clothes give way to armour and come back; no gap at the wrist, belt, elbow or shin; nothing comes out through plates, sleeves, leg armour or the apron |
| `armour-worn.test.ts` | Armour on the body, and a cape clear of the breastplate under it, standing and running |

## What it costs

Measured on 22 Dec 2026 on Neal's laptop (Intel Arc 140V), headless Chrome at 1920×1080 on medium, frame limit off, one
player, two rounds of each version in turn:

| | Before | Now |
| --- | --- | --- |
| Village, starting gear | 80 and 77 fps, 1,166 draws | 79 and 74 fps, 1,155 draws |
| Village, full iron set | 73 and 70 fps, 1,423 draws | 77 and 74 fps, 1,169 draws |
| Quarry, full iron set | 131 and 127 fps, 1,476 draws | 137 and 137 fps, 1,222 draws |
| Loading to the title (middle of five) | 2.71 s | 2.80 s |
| Models to download | 28.4 MB | 29.2 MB |

- **More triangles, far fewer draw calls.** A sword is 6,500 to 12,000 triangles instead of 700 to 3,000, in one draw
  instead of four to six.
- **The longest pause as a piece goes on** is shorter for a shield (168 ms to 104 ms) and a helmet (41 ms to 30 ms), and
  longer for pauldrons (45 ms to 118 ms), platelegs (83 ms to 116 ms) and a longsword (23 ms to 52 ms). A character who arrives fully dressed still builds everything in one
  go, about half a second, as before.

## Still open

- **The cape** is now the plainest thing on a smith. Its cloth is the workshop's and its drape was settled on 18 Dec, so any
  change is the creative director's call.
- **Maria and Exo Gray** are Mixamo characters with their own painted armour, and are as they were.
- **Small faults:** mail over the shoulder stretches a little when no pauldrons are worn; the slim smith's parting and the
  broad smith's temple each have a slightly discoloured patch close up; in a block, the lowest shoulder lame stands off the
  arm; at a run, a raised thigh comes over the front of a breastplate's hem when no leg armour is worn.
- **The village's fires** are about half of its draw calls (576 of 1,160). It has nothing to do with gear, and is a small
  fix of its own (`fx/Vfx.ts`).
