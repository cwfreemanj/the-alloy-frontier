# Armour Lab, and how our characters are rigged

Written 2026-11-30, after the owner asked:
- how the characters stay in one piece when they move (to reuse it in RigForge);
- what worn armour looks like on them.

## The Armour Lab

Open the game with `?armorlab` (for example `http://localhost:4178/?armorlab` after `npm run build && npm run preview`,
or `/?armorlab` on the live site once merged).

It shows **Maria and Exo Gray side by side, wearing a full set of the Model Workshop's body armour**:
- the pieces: helmet, chest, pauldrons, bracers, gloves, legs, greaves, boots and cape;
- the poses: T-pose, idle, walk, run, light and heavy attack, block and dodge.

You can change the seed (a new set), the rarity and which pieces are worn, and drag to orbit.

The code is in `apps/web/src/dev/ArmourLab.ts`. It's loaded only for `?armorlab`, so the game doesn't download it.

## How the characters are rigged (why nothing "breaks" when they move)

### 1. One skeleton standard
Maria, Exo Gray and the NPC and enemy models (Eve, Demon T, Heraklios, Maw) are **Mixamo-rigged**. They all use the
same named skeleton of about 65 bones:
- Hips → Spine → Spine1 → Spine2 → Neck → Head;
- Shoulder → Arm → ForeArm → Hand → fingers;
- UpLeg → Leg → Foot → Toe.

Same names, same parent-child chain, same meaning.

### 2. Skinning
- **Weights:** each body mesh is a *skinned mesh*. Every vertex is bound to up to 4 bones, with weights that add up
  to 1.
- **Bending:** when the bones turn, each vertex moves by the weighted blend of its bones. Near a joint (an elbow),
  vertices are shared between the upper arm and the forearm, so the skin stretches smoothly instead of tearing.
- **"Cohesive":** this is why the body looks like one piece. Nothing is glued on; it's one surface pulled by
  several bones at once.

### 3. A bind pose
- **The rest pose:** every model was bound in a **T-pose**. Its skeleton in that pose is stored with the mesh (the
  inverse bind matrices).
- **What animation does:** it only rotates bones away from that rest pose.

### 4. One animation library for every body
- **Rest-relative clips:** clips in `anims.glb` are stored as rotations *relative to the rest pose* of the
  skeleton they were made on. The hips' offset is in hip-heights, and forward travel is removed.
- **Retargeting:** at load, `retargetClip` (`apps/web/src/entities/models/Characters.ts`) rebuilds each clip for
  each character's own rest pose.
- **The result:** one walk drives Maria (1.75 m), Exo (1.80 m) and Maw (2.38 m) without feet sliding or limbs
  twisting.

### 5. The game decides timing; animation only follows
- **Rules decide phases:** combat rules decide the windup, active and recovery phases.
- **Animation matches them:** the animation layer maps each phase onto the clip and puts the clip's strike frame
  inside the hit window. A swing always looks in step with what it does.

**For RigForge:** the recipe is a shared bone naming and hierarchy, a T-pose bind, smooth skin weights (at most 4
bones a vertex, normalised, blended across joints), and clips stored relative to the rest pose so they can be
retargeted. Get those right and any body can wear any animation.

## How gear is put on today

| Gear | How | Status |
|---|---|---|
| Weapons, tools | Parented to the right hand, grip at the origin | In the game |
| Shield | Parented to the left forearm bone, placed from the character's T-pose skeleton | In the game |
| Helmet | Parented to the head bone, scaled to the head *as modelled* (measured from the skin's own vertices) | In the game |
| Chest, legs, pauldrons, bracers, gloves, greaves, boots, cape | No look on the character | **The Armour Lab is the first try** |

## What the lab does, and what it shows

**How it fits a piece:**
- **Built on the mannequin:** the workshop builds each piece on its Ch36 mannequin in T-pose, and every part names
  the bone it rides on.
- **Moved to the character:** the lab moves each part from the mannequin's bone to the same bone of Maria's or
  Exo's own T-pose skeleton.
- **Sized by height:** it scales the part by the height difference.
- **Rigid:** it parents the part to that bone, so it follows the animation rigidly. Torso armour is already cut
  into bands, one per spine bone, so it bends with the spine.

**What works:**
- Every piece stays on its bone through every animation, on both characters.
- Nothing flies off.
- The chest bends with the spine, and the bracers, greaves and boots follow the limbs.

**What doesn't, yet (what the lab is for finding):**
1. **Gaps and overlaps at joints.** Rigid plates don't bend. At elbows, knees and hips the body shows between
   plates, or plates cross each other.
   - Plate armour in real games hides this with overlapping lames and joint pieces (couters at the elbow, poleyns
     at the knee) on their own bones.
2. **Girth isn't fitted.** Pieces are sized by height only. Maria's chest plate is a box that doesn't follow her
   shape, and Exo's bulkier suit can poke through.
   - **The fix:** measure the body's cross-section per bone from its own skin, as the helmet already does for the
     head, and scale each part to it.
3. **Cloth is stiff.** The cape (and trousers and robes) are rigid boards: they swing as one piece and can cut
   through the legs.
   - **The fix:** *skin* these pieces. Copy the body's bone weights onto the armour mesh from the nearest body
     vertex, so cloth bends like the body under it. This is what MMOs do for most armour. The cape may also want a
     little secondary motion.
4. **Size and style.** Some generated shapes (very wide shoulder mantles, broad hat brims) are large for our
   characters. That's a creative choice for the workshop.

## Skin-weight transfer (built 2026-11-30)

`apps/web/src/entities/ArmourSkin.ts` is reusable, and is the same idea RigForge would need for clothing.

**How it works:**
1. **Read the body:** every vertex of the character's skinned meshes, taken to the rest (T-pose) in metres, with
   its up to 4 bones (by name) and weights. A 3 cm grid makes the nearest vertices quick to find.
2. **Place the armour:** each part is placed on the character as in the rigid fit (mannequin bone → the
   character's bone, scaled by height), then the piece is merged.
3. **Transfer the weights:** each armour vertex blends the weights of the **6 nearest body vertices** (closer ones
   count more), keeps the 4 strongest bones and normalises them. Blending a few rather than copying one keeps the
   weights smooth, so nothing creases where the body's weights change.
4. **Bind it:** the piece becomes a `SkinnedMesh` on the character's own skeleton with the body's bind matrix, so
   the animation that moves the body moves it the same way.

**In the lab:** the **Fit** menu switches between *Skinned (bends with the body)*, the default, and *Rigid (each
part on one bone)*.

**What it showed:**
- **Better when skinned:** soft pieces. The cape drapes and moves with the legs instead of being a stiff board.
  Chest pieces, sleeves and legs wrap around the body as it twists and bends.
- **Worse when skinned:** hard pieces. A hat's brim picked up shoulder weights and folded as the arms moved.
  - **So helmets stay rigid on the head bone** (`RIGID` in `ArmourLab.ts`). This mix is what MMOs do: soft armour
    skinned, hard bits rigid.
- **Still visible:**
  - Shoulder pieces stretch a little at the armpit when the arms swing forward. Their vertices sit between the
    shoulder, arm and chest weights.
  - Large plates (a breastplate) bend slightly with the spine instead of staying flat.
  - Girth isn't fitted yet: pieces are still sized by height only.

## Per-piece bone limits (built 2026-11-30)

- **Why:** with free skinning, an armour vertex took weights from whatever skin was nearest. A shoulder mantle
  pulled from the chest, so it stretched at the armpit. A chest plate stretched towards the arms.
- **What changed:** each bone's parts are now skinned separately, limited to the bones that piece may follow
  (`boneLimit` in `ArmourLab.ts`; `BodySkin.neighbourhood`, `mask` and `sample(…, allow, fallback)` in
  `ArmourSkin.ts`).

| Piece | May follow |
|---|---|
| Helmet | nothing: rigid on the head |
| Chest | the spine chain (Hips, Spine, Spine1, Spine2, Neck). Its sleeves follow their arm bone and the joints at each end |
| Pauldrons | the shoulder and the upper arm |
| Bracers, greaves, legs | their limb bone and the joints at each end |
| Gloves, boots | the hand or foot, every finger or toe, and the wrist or ankle |
| Cape | any bone (it hangs over the legs and should follow them) |

- **Fallback:** if no nearby skin uses the allowed bones, the vertex rides the part's own bone alone.
- **The lab's Fit menu:** *Skinned, bone-limited* is the default. The others are *Skinned, free* and *Rigid*.

**What it showed:**
- **Better:**
  - Shoulder mantles sit cleaner and stretch less at the armpit.
  - The chest follows the spine only.
  - Gloves and boots follow the fingers and toes.
  - The cape still drapes.
- **A bug found and fixed:** the first rule kept every chest part to the spine. But a chest piece's chain-mail
  sleeves name the arm bones, so they stayed stuck out in T-pose. Now torso parts follow the spine and sleeves
  follow their arm.

## Girth fitting (built 2026-11-30)

- **Why:** pieces were sized by height only, but our characters aren't built like the workshop's mannequin.
- **What it does:** `apps/web/src/entities/ArmourFit.ts` measures each body's cross-section **rings** from its own
  skin: the torso and legs slice by slice by height, the arms along the T-pose arm. It compares them with the
  mannequin's measured rings at the same place on the body, and moves each armour vertex across the limb (never
  along it) so the piece follows this body's width and depth.

**How it's measured:**
- **Which skin counts:** a region uses the skin vertices whose strongest bone is in it.
  - Torso: Hips to Neck, and the shoulders.
  - Each arm: the upper arm and forearm.
  - Each leg: the thigh and shin.
- **Slices:** 2 cm.
- **The ring:** taken at the 92nd percentile, not the extreme, so a stray vertex or a suit's plating doesn't size
  it. Rings are smoothed with their neighbours.
- **The ratio:** this body's ring over the mannequin's (scaled to height), **clamped to 0.8–1.3**.
- **Where pieces are mapped:** each vertex is mapped back to where it was on the mannequin, to read the
  mannequin's ring at the same place. The characters' model space starts at the hips and the mannequin's at the
  feet, so heights can't be compared directly.

**What's fitted:** chest, pauldrons, bracers, legs and greaves.
- **Boots are fitted to the foot** (`FootFit` in `ArmourFit.ts`): stretched along it from the ankle (the toe side
  and the heel side apart) and across it, to this body's foot below the ankle. The fit fades out over 6 cm above the
  ankle, so the shaft keeps following the leg. Boots stretch by up to 25% and shrink by at most 8% (a tight boot shows
  the foot through it). Y Bot's toes reach 4 cm further than the mannequin's, so its boots are stretched about 13%.
- **Gloves are fitted to the hand** (`FingerFit` in `ArmourFit.ts`). Their length already follows the hand (each finger
  piece rides its own finger bone). Each glove finger is thickened out from its bone line until it stands 1.5 mm
  outside that finger's skin, and the palm is widened side by side (top, underside, thumb side, little-finger side).
  Never thinner, and by at most 40%.
- **Not fitted:** capes (they hang) and helmets (they have their own skull fit, which the lab now uses too).
- **The Armour Lab:** the *Fit to body width and depth* box (on by default) switches it.

**Measured** (half width × half depth, cm; the mannequin's is scaled to each character's height):

| | Chest | Waist | Upper arm | Thigh |
|---|---|---|---|---|
| Maria | 15.6 × 13.3 (mannequin 17.3 × 12) | 11.9 × 9.1 (11.9 × 9) | 6.2 × 6 (4.1 × 5.1) | 5.5 × 6.9 (7.3 × 8) |
| Exo Gray | 15.7 × 13.2 (17.8 × 12.3) | 13.9 × 10.6 (12.3 × 9.3) | 14 × 6 (4.2 × 5.2) | 6 × 8.3 (7.5 × 8.2) |

- **The upper arm reads large** because it takes in the deltoid, and on Exo the suit's shoulder plating. The clamp
  keeps that from ballooning his bracers.

**What it showed, and what was fixed on the way:**
- **Better:** chest pieces now follow each body, narrowing at Maria's waist and following Exo's broader torso.
  Without girth they're the same straight box on both.
- **Flare below the hips (fixed):** at first, skirt plates and the cape flared out sideways. Below the hips the
  mannequin has no torso ring, so they read the body's lower slices.
  - **The fix:** the torso is now fitted from the base of the spine up. At hip height a body's ring takes in the
    pelvis and the tops of the thighs. Anything lower uses that ring, and capes aren't fitted.
- **Exo's bracers (fixed):** they grew too big while the cap was 1.5×. With 1.3× and the 92nd percentile they're
  only a little bulky.
- **Still open:** Exo's bracers are a little bulky. Plates still bend slightly with the spine.

**In the lab:** `window.__armourLab.rings()` and `summary()` print the measurements.

## Why armour on Maria and Exo can't look right: they're already dressed (2026-11-30)

The owner asked whether our characters are base bodies with gear on them, or finished models. The files answer it:

| Character | Inside the file |
|---|---|
| Maria | **One skinned mesh, one material:** her white-and-gold plate, hip plates and shoulder guards are part of the same mesh as her body |
| Exo Gray | **8 meshes:** a body, a separate full **suit** (the largest, about 9,400 vertices), head mask, eyes, teeth and brows. The suit is a whole outfit, not separate pieces |
| Eve, Heraklios (NPCs) | One mesh each, outfit included |

**What that means:**
- **Finished characters:** they are finished Mixamo characters, and their outfit is the model.
- **The conflict:** armour put on them sits over armour that's already there. Wherever the two overlap, one pokes
  through the other, and our pieces look stuck on instead of worn.
- **What the fitting work is for:** skinning, bone limits and girth fitting are the right way to attach worn gear,
  but they can only look right on an undressed body.

**How MMOs do it:**
- **A base body:** skin or a thin undersuit, on the standard skeleton, with every armour slot authored to fit it.
- **Hiding:** equipping a piece hides the body under it, so nothing can bleed through.
- **Customisation:** face, hair, skin and build live on the base body; the look comes from the gear.

**Decision (the owner, 2026-11-30): option A.** Use the Model Workshop's mannequin, which the generated armour is
built around, as our base body now. RigForge base bodies can replace it over time.
- **Not in the repo:** the mannequin's model (Mixamo "Ch36") isn't here. Only its measurements are (`body.js`).
- **Next step:** the model file has to be added first (see the PR for this work).

## Base bodies: Y Bot and X Bot, with the body tucked in (built 2026-11-30)

**Why not Ch36:** the workshop mannequin's model (Mixamo "Ch36") couldn't be found. Mixamo lists characters by
display name, and "Ch36" is only a download file name.

**What's used instead:** Mixamo's standard unclothed mannequins, **Y Bot** and **X Bot**.
- **Same skeleton:** they use the same Mixamo skeleton as every other character, so all our animations and the
  armour fitting work on them unchanged.
- **How they were added:** downloaded as FBX Binary in T-pose and converted with the new
  `tools/asset-pipeline/add-character.mjs --base`. It converts one character and adds it to the manifest without
  rebuilding the rest, which needs every original source pack.
- **Loaded only where used:** the manifest marks them `base: true`. The game loads base bodies only when asked
  (`loadCharacters(…, { bases: true })`, the Armour Lab), so the game's start-up doesn't download them.

**In the Armour Lab:** the **Bodies** menu, defaulting to *Base bodies: Y Bot and X Bot* (the other choice is
*Maria and Exo (already dressed)*), and a **Tuck the body in under armour** box.

**Tucking in** (`apps/web/src/entities/BodyTuck.ts`):
- **What it does:** the skin under each worn piece is pulled 2.5 cm inward along its normals, so armour always sits
  outside it.
  - **"Under a piece"** is the space the piece's parts take up in the rest pose (their boxes), with the tuck fading
    out over 1.5 cm outside them. It was first a list of bones per slot; see "Every slot checked" for why that
    changed.
  - **Capes** don't tuck anything: they hang clear of the body.
- **Why shrink, not cut:** shrinking was chosen over cutting holes, so nothing turns see-through where a piece
  doesn't fully cover.
- **Per character:** each character gets its own copy of its body mesh, and the original shape is kept, so taking
  a piece off puts the body back.

**Two measuring fixes the base bodies showed:**
1. **The torso:** it's now measured from **all** skin between the shoulder joints, as the mannequin's tables were.
   By bone alone, skin near the armpits follows the arm bones, so the chest read too narrow and chest pieces were
   pulled inside the body.
2. **The percentile:** rings are now taken at the **99th** percentile, not the 92nd. The mannequin's tables are
   full extents, so a lower percentile always read narrower and pulled armour into the skin. (The 92nd percentile
   was chosen for Exo's suit plating, which base bodies don't have.)

**Measured** (half width × half depth, cm; the mannequin's is scaled to height):

| | Chest | Waist | Upper arm | Thigh |
|---|---|---|---|---|
| Y Bot | 16.6 × 13.3 (17.8 × 12.3) | 15.1 × 12.9 (12.3 × 9.3) | 5.2 × 5.3 (4.2 × 5.2) | 8.2 × 10.9 (7.5 × 8.2) |
| X Bot | 13.9 × 12.6 (17 × 11.8) | 13.5 × 11.6 (11.7 × 8.9) | 4.9 × 5.2 (4 × 5) | 8.3 × 9.5 (7.2 × 7.9) |

**What it showed:**
- **Better:** armour sits on the base bodies far better than on Maria and Exo. Chest, shoulders, knee plates and
  boots stay outside the body through walking and a heavy attack, with no bleed-through.
- **What still shows** is mostly the bare mannequin where the generated pieces don't cover: an open-fronted chest
  piece, see-through chain mail, or a one-sided leg piece. (The one-sided pieces turned out to be a bug, fixed
  2026-12-01; see "Every slot checked".)
  - **The fix:** an undersuit texture on the base body (cloth or leather, not mannequin white). That's art for the
    creative director.

## Playable base bodies (2026-11-30)

- **On the title screen:** the base bodies are player characters, **Smith (broad)** (Y Bot) and **Smith (slim)**
  (X Bot), next to Maria and Exo.
- **Over the network:** other players see the body you chose, through the avatar's existing `mdl` field.
- **Loading:** base bodies now load with the other characters at start-up, about 0.77 MB more. A caller can still
  skip them with `loadCharacters(…, { bases: false })`.
- **A placeholder undersuit:** the Mixamo mannequins come untextured and white. Base bodies are now drawn in a matte
  tan undersuit (`#7a6552`) with dark joints (`#3a2f26`), chosen to read in Emberhold's evening light. The creative
  director's undersuit art replaces this.
- **Dressed as people (2026-12-14):** the undersuit gave way to a look of their own (`models/Person.ts`).
  - **The two smiths:** the broad one is bearded and dark-haired; the slim one is auburn, with her hair up.
  - **Paint:** each vertex is coloured by the bone that moves it and where it sits: skin, hair, beard, a linen shirt
    with rolled sleeves, a leather apron, belt, trousers and boots.
  - **A face and hair:** eyes, brows and a hair shell (and a bun) ride the head bone. They are hidden under a helmet.
  - **Armour fits as before:** not a vertex, bone or weight of the body changed, and nothing that measures the body
    (skull, girth, tuck) sees the new pieces, since they aren't skinned.
  - **Choosing:** Maria and Exo are no longer offered on the title screen. A browser that had chosen one plays the
    slim (Maria) or broad (Exo) smith. Their models still load, for players on an older copy.

## Worn armour in the game (2026-11-30)

- **What shows:** equipped body armour (chest, shoulders, hands, legs, feet and cape) now shows on a player who plays
  a **base body**.
  - **How it's fitted:** the same way as the lab's default (skinned, bone-limited, fitted to girth), with the body
    tucked in under it.
  - **Helmets and shields:** shown as before.
- **Maria and Exo:** they keep their own outfits. Their outfit is the model, so armour over it isn't drawn.
- **The shared module:** the fitting now lives in `apps/web/src/entities/WornArmour.ts` (`wearPiece`), shared by the
  lab and the game.
  - **On demand:** the game loads it with the armour generator only when someone wears armour, so the start-up
    download doesn't grow.
  - **The gear rack** (`Gear.ts`) wears the pieces and tucks the body in again whenever the gear changes.
- **Other players see it:** the avatar has a new optional field, `ar`, a list of `{ b, r, l? }`: blueprint id,
  rarity, and a look for found blueprints.
  - **This server checks it:** at most 8 pieces, plain ids, a known look format, and no extra keys.
  - **Older servers** relay an unknown field without checking it, so a redeploy can't break players mid-session.
  - **`WORLD_PROTOCOL` is unchanged.**
- **For tests:** a guest-only debug hook, `wear(blueprintId)`, makes an item, puts it in the bag and equips it.
  `skinnedArmour()` and `remoteArmour()` count the skinned pieces drawn on your body and on other players (one mesh each, without the smith).

## Every slot checked (2026-12-01)

Each forge piece (iron and ironglass chest, pauldrons, gauntlets, legs and sabatons, and the Emberleaf cloak) was
worn alone and all together, on both base bodies, in the T-pose and the idle, in the lab and in the game. Three bugs
turned up, all live since worn armour shipped:

1. **Only the left half of a pair was worn.** One pauldron, one gauntlet, one sabaton, one armoured leg, one mail
   sleeve.
   - **Why:** the workshop measured only the mannequin's left side, and builds the right half by mirroring it. The
     mannequin has no `Right*` bones, so every right-hand part had nowhere to go and was skipped.
   - **Fix:** `mannequinBone()` gives a `Right*` bone as its `Left*` twin mirrored across x = 0, as the workshop
     builds it.
2. **The tuck never moved the body.** Skin showed through the chest, the mail sleeves and the boot shafts.
   - **Why:** the body models store their vertex positions compressed (normalised integers). The tuck read and wrote
     those raw numbers as if they were metres, so 2.5 cm was a rounding error.
   - **Fix:** the character's own copy of its body is decoded to plain floats first.
3. **The tuck shrank the armour too.** It walked every skinned mesh under the character, and worn armour is skinned
   to the same skeleton, so pieces were pulled back into the body (the plate sank behind its own mail).
   - **Fix:** armour meshes are marked as worn, and the tuck leaves them alone.

**And one change found on the way:** tucking by bone missed skin that belongs to a neighbouring bone, such as the top
of the chest (the collarbones) and the ankles under a boot shaft (the shin). It also tucked whole bones that a piece
only partly covers. It now tucks the space the pieces take up (see "Tucking in" above).

**The lab** has a **Forge pieces** menu (iron or ironglass) that wears the game's own pieces exactly as the game
makes them, next to the seeded sets. `__armourLab.figures()` reports how many body vertices are tucked in.

**Tests:** `apps/web/test/armour-worn.test.ts` loads Y Bot in Node, checks that every bone a forge piece names has a
place on the mannequin, that both halves of each paired piece are worn, and that the tuck moves the body (by up to
2.5 cm), leaves the armour alone, and puts the body back.

**Followed up the same day:**
- **Toe tips** showed at the front of the sabatons on Y Bot: its foot is 30 cm long, the boot was built for 26.
  Boots are now fitted to the foot (see "What's fitted" above).
- **Helmets** in the lab were sized by height on the head bone, unlike the game, which sizes them to the skull as
  modelled (`Gear.helmetFit`). The lab now uses the game's fit, so what you see there is what players see. Both
  forge helmets cover the crown, sides, front and back of both base bodies' heads (tested).

## Gloves, and two body bugs under them (2026-12-01)

Close-ups of the iron gauntlets showed skin between the finger pieces, around the thumb and under the fingers, on
both bodies. Three causes:

1. **Smith (broad)'s fingers are thicker than the glove's**, by up to 4 mm at the thumb's base: gloves were the
   mannequin's thickness. Glove fingers and palms are now fitted (see "What's fitted" above).
2. **The tuck pushed fingers through themselves.** It pulled skin in by 2.5 cm, but a finger is about 1 cm thick, so
   the top of a finger came out of its underside, between the glove's finger pieces. Skin is now never pulled in
   further than half its distance from its bone (`TUCK_ROOM` in `BodyTuck.ts`). Thick parts (the torso, the thighs)
   still get the full 2.5 cm.
3. **The body's joint pieces were read in the wrong place.** Each base body is two meshes, the surface and the
   joint pieces (`Alpha_Joints`, `Beta_Joints`), bound in slightly different poses. Everything that measures the body
   (which bones armour follows, girth rings, foot and finger sizes, the tuck) read the joint pieces as if they used
   the surface's pose, which put them up to 11 cm off at the hands. `ArmourSkin.restPlacer` now takes each vertex
   from its own bind pose to the surface's, bone by bone, the way `Gear.skullOf` already measured heads.

**Tests** (`armour-worn.test.ts`, on both bodies): every finger's skin is read near its bone (none of it 11 cm off),
glove fingers stand outside their fingers, and the tuck never moves a finger more than half its distance from the
bone. Each test fails with its fix undone.

## Pauldrons, shields and weapon grips (2026-12-01)

The creative director's playthrough notes: pauldron and shield placement needed a tweak, and weapon handles should sit
in the middle of the hand. All three were measured on the bodies and fixed:

1. **Pauldrons** ride the clavicle bone (Mixamo's `*Shoulder`, whose root is near the neck) but are designed to cap the
   shoulder joint (`*Arm`). They were placed from the clavicle's root, and the clavicle's length differs from the
   mannequin's, so they sat about 2 cm in front of the joint and low, and on Smith (slim) 4-5 cm out past it. They are
   now placed from the joint (`placeFrom` in `WornArmour.ts`), as the workshop builds them, and still follow the
   clavicle.
2. **Shields** were strapped at a fixed 6.8 cm above the forearm bone, whatever the arm's thickness, which left a gap
   on slimmer arms. `Gear.forearmTop` reads the forearm's outside from the skin (as `skullOf` reads the head), and the
   shield sits on it with 1.2 cm for the strap: 4.5 cm out on Smith (slim), 4.9 cm on Smith (broad), 6.2 cm on Maria.
3. **Weapon grips:** the grip frame (measured from Maria's sword prop) put a handle's middle at the little-finger edge
   of the hand, 4-5 cm from the middle of the knuckles on every body, so the hand rode up against the guard. Each body
   now slides the grip along the handle to the middle of its own knuckle bones (`Characters.ts`).

**Tests** (`armour-worn.test.ts`, on both base bodies): pauldrons sit over the shoulder joint, a handle's middle is
the middle of the knuckles, and the forearm is measured. The pauldron and grip tests fail with their fixes undone.

## The ironglass set, and the cape's collar (2026-12-06)

The owner's screenshot of a Smith in the ironglass set (cuirass, pauldrons and legs, with a cloak) on the Character
screen. Four problems, all live since the set shipped:

1. **Stripes.** The generator alternates lamellar rows between the plate colour and the trim colour. On ironglass the
   trim is near-white against steel blue, so the chest, legs and pauldrons read as a striped jumpsuit.
2. **White shards at the hips.** Lamellar legs hang their tassets in the trim colour too.
3. **Pale bare-looking arms.** Ironglass resolves to a storm family, whose under-layer is cloth, not mail. Its sleeves
   were the compound's light cloth colour (`#79a1c1`), flat, and read as bare pale-blue arms.
4. **Flaps and spikes at the shoulders.** The cloak's collar and clasps sit in front of the back. In the cloth
   simulation (`ClothCape.ts`), every vertex that isn't a particle of the sheet followed its nearest particle, keeping
   only its offset along that particle's normal. That's right for a lining or a trim lying on the sheet. But it folded
   the collar, a band round the neck up to 30 cm from the sheet, onto the cape's top corners, and they stood up over
   the shoulders as flat flaps and spikes.

**Fixed:**
- **The generator isn't changed.** `world/workshop/equipment.js` stays the Model Workshop's file byte for byte. The
  colour fixes run on its recipe before it's built (`apps/web/src/entities/ArmourTone.ts`), wherever the game builds a
  look (worn armour, held gear and icons):
  - every lame is the plate, and every other row only 18% of the way towards the trim, so rows still read apart;
  - tassets on lamellar legs are the plate;
  - cloth under armour (the undershirt, its sleeves and shoulder caps, padding under bracers and greaves, and the
    cloth under armoured legs) keeps 60% of its saturation and 62% of its lightness, like a padded gambeson. Trousers
    and other cloth worn on its own keep their colour.
- **The collar and clasps ride the upper spine rigidly**, as the pinned top of the cape does: any piece of a cape layer
  that reaches in front of the back (`frontPieces`, `BACK_OF_SPINE` in `ClothCape.ts`).
- **They're no longer lifted with the cape.** The game lifts a cape's top 4.5 cm off the shoulders
  (`liftCapeShoulders`), so it sits on them. The collar is built 7 cm clear of the body already. Lifted as well, it
  stood out round the neck like a ring. Now it sits over the shoulders as the generator's short cowl.

**Pauldrons under a cape** (the same day, at the owner's yes). They showed through the cape's top corners and side
edges, and through the collar, standing and running (on main too):
- **Laid over in the T-pose only.** The cape was laid over the pauldrons (`layerOver`) as they are in the T-pose. With
  the arms down, or swinging, a pauldron turns about the shoulder joint into cloth that was never laid over it.
- **The cloth didn't know about them.** The cape's cloth collides with the torso and the limbs, not the pauldrons, so
  below its pinned top it slid back under them at its edges.

**What changed:**
- **`ShoulderReach`** (`CapeCloth.ts`) maps how far each pauldron reaches from its shoulder joint, in each direction
  (10° bins). The pauldron is turned with the arm from the T-pose down to hanging (0-75°) and forward and back (±30°):
  turning about the joint, it never comes nearer than that.
- **Draped when it's put on.** The cape's top is pushed out of that reach, 2 cm clear, along its line from the joint
  (`drapeOverPauldrons`), spread over 5 cm so it drapes rather than dents.
- **Kept out as cloth.** The moving cloth is kept out of the same reach on every collision pass (`ClothCape`), centred
  on where each shoulder joint is that step (it moves against the spine in a shrug or a reach).
- **No collar while pauldrons are worn.** The collar is left out and the clasps stay (`dropCollar`). Laid over the
  pauldrons, it hid them under a thick cowl; laid under them, they poked through it. Without pauldrons it's as built.

**Tests:**
- `apps/web/test/armour-tone.test.ts`: the ironglass pieces' rows, tassets and sleeves; trousers and helmets
  unchanged.
- `armour-worn.test.ts`:
  - a cape's collar keeps its shape on both bodies. Without the fix, its points moved up to 19 cm relative to each
    other;
  - on both bodies, under both forge pauldrons, standing and running, at most 6 pauldron points the cape covers show
    through it, by under 2 cm. Without the drape and the cloth's reach: 12 points, up to 5.7 cm;
  - the collar is left out over pauldrons, and the clasps kept; without pauldrons the collar is there.

**Still open:**
- **Leg armour** can show through the lower cape in a few spots (the cloth collides with the legs as capsules).
- **The bare base body** (a faceless tan head, hands and feet) shows wherever no helmet, gloves or boots are worn.
  That's the undersuit art (CD).

## Suggested next steps

1. ~~**Skin-weight transfer**~~, ~~**per-piece bone limits**~~, ~~**girth fitting**~~ and ~~**base bodies with tucking**~~
   Built (above). **Next:**
   - an undersuit look for the base bodies (CD);
   - ~~making the base bodies playable~~ (done);
   - ~~armour on them in the game~~ (done; see "Worn armour in the game");
   - ~~standard shoulders, gloves and boots~~ (done: iron and ironglass pauldrons, gauntlets and sabatons; every
     game armour slot can now be forged and shows). Greaves have no game slot (the legs slot covers them);
   - an undersuit (CD).
   - **Previously:** skin-weight transfer for worn pieces (agents), the biggest gain, fixing 1 and 3 for soft armour.
   - **What it does:** for each armour vertex, find the nearest body vertex in T-pose and copy its 4 bones and
     weights. The piece then becomes a skinned mesh on the character's own skeleton.
   - **Where it helps:** the same tool would work in RigForge for any clothing.
3. **Joint pieces in the workshop** (CD): couters, poleyns and a skirt of lames, so rigid plate covers joints.
4. **Then** turn chest, legs and the rest on in the game (Gear.ts phase 2), and send their looks to other players
   the way the shield and helmet are sent.
