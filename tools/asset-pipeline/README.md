# Asset pipeline: Mixamo packs → game models

Turns the raw Mixamo downloads into what the game loads from `apps/web/public/models/`:

- one `.glb` per character: single skeleton, plain bone names (`Hips`, `RightHand`…), WebP textures
  at 1024 px, meshopt-compressed geometry (about 0.4–1.4 MB each instead of 11–32 MB)
- `anims.glb`: every clip the game uses, stored relative to the rest pose it was authored on
  (rotation deltas, hips offset in hip-heights, forward travel removed so the game drives movement)
- `manifest.json`: heights, hand grip frame, each clip's duration / strike frame / travel speed,
  and content hashes (the game requests `file.glb?v=<hash>`, so updates are never stale-cached)

The game rebuilds each clip for each character's own rest pose at load
(`apps/web/src/entities/models/Characters.ts`), so any Mixamo character can use any clip.

## Run it

1. Put the raw packs in `source-assets/` at the repo root (git ignores it). Layout:
   ```
   source-assets/
     AF Zipped/               Maria WProp J J Ong.fbx, Exo Gray.fbx, Eve By J.Gonzales.fbx, ...
     Sword_and_Shield_Pack/   *.fbx
     Great_Sword_Pack/        *.dae (Mixamo's zipped .dae files are fine) + Y Bot.dae
     Pro_Melee_Axe_Pack/      *.dae + Ch50_nonPBR.dae
     Creature_Pack/           *.fbx (the mutant's moves; Ch05_nonPBR.fbx not needed)
     Magic_Locomotion_Pack/   *.fbx
     New/                     the 9 Dec 2026 characters (Peasant_Girl.fbx, Nightshade_J_Friedrich.fbx, ...)
   ```
   Or point `SOURCE_ASSETS=/path/to/packs` at another folder with that layout.
2. `cd tools/asset-pipeline && npm install && npm run build`
3. Commit the changed files in `apps/web/public/models/` and add a row to `ASSET_PROVENANCE.md`.

## Adding or swapping things

- **Only the clips:** `node --max-old-space-size=6000 build.mjs --anims-only` rebuilds `anims.glb` and the clips in
  `manifest.json` and leaves every character as it is (rebuilding the characters needs every source pack).
- **One character:** `node add-character.mjs <id> "<file>" "<name>" --dir=New --flip-v --join [--small] [--thin=0.5]`.
  - `--flip-v`: the newer Mixamo downloads (the 9 Dec 2026 ones) come out with their pictures on the wrong parts of the
    body unless their texture coordinates are turned over. Check a new download against Blender's import if unsure.
  - `--join`: puts each material's faces together (Ch25 had 458 runs of faces, each its own draw call).
  - `--small`: 512 px textures (enemies, seen from a distance); `--thin=<ratio>`: fewer triangles for dense downloads.
- **Odd FBX endings:** a few downloads (the Creature Pack's two jump attacks) end in a footer three's FBXLoader reads as
  one more node; `lib.mjs` cuts the file at its last node and tries again.

- **A clip:** add it to `clips` in `build.mjs` (id → `[pack, file name without extension]`;
  set `effector: 'RightFoot'` for kicks so the strike frame is found on the foot), rebuild, then
  reference the id in `apps/web/src/entities/models/animSets.ts`.
- **A character:** add it to `chars` in `build.mjs`, rebuild, then use its id in `animSets.ts`.
- **Timing feel:** attack clips are fitted to the rules' windup/active/recovery with the `shape`
  numbers in `animSets.ts` (how many seconds of clip before/after the strike frame each phase
  shows). Hit timing itself lives in `packages/game-rules` and is unaffected.

## Notes

- DAE packs store a mid-animation frame as their rest pose, so they're retargeted against the
  pack's own T-pose character (`Y Bot.dae`, `Ch50_nonPBR.dae`). FBX packs carry a T-pose rest.
- A few Sword & Shield FBX files fail in three's FBXLoader ("Unknown property type"):
  kick, slash (3), impact, walk (2), strafe (2), crouching, crouching (2), death (2), sheath 1.
  Re-download them as FBX 2013/2014 or DAE if you want them.
- `render.mjs` can draw CPU-skinned contact sheets of a character playing clips (no GPU needed),
  handy for checking poses and the sword grip.

## World bake (Model Workshop → game)

The Emberhold first area is authored in the Model Workshop's World view. `workshop/world.js` and
`workshop/terrain.js` are the workshop's scene + generator sources; the model recipes, materials and
atmosphere kit the game renders with live in `apps/web/src/world/workshop/` (`core.js`, `fx.js`).

```
node tools/asset-pipeline/workshop/bake-world.mjs              # bake the default scene
node tools/asset-pipeline/workshop/bake-world.mjs scene.json   # bake a scene exported from the World view
```

This regenerates `packages/world/src/emberholdData.ts` (every placement and generated tree, rock,
shrub and ore seam). The browser renders it (`apps/web/src/world/EmberholdWorld.ts`) and both the
browser and the world server build their colliders from it (`packages/world/src/Emberhold.ts`), so
they always agree. Gameplay positions (NPCs, quest nodes, enemy spawns and patrols, the anvil) stay
in `packages/world/src/Layout.ts`; the generator keeps scatter clear of them.

## Authored models (Meshy)

`meshy.mjs` turns raw Meshy downloads into what the game loads from
`apps/web/public/models/authored/`:

- **Input:** put the raw GLBs in `source-assets/meshy/<id>.glb` (git-ignored).
  `ASSET_PROVENANCE.md` lists the Meshy task for each model.
- **Run:** `cd tools/asset-pipeline && npm install && node meshy.mjs`.
- **What it does to each model:**
  - welds it and joins it into one mesh per material;
  - **repairs zero-length normals**: Meshy exports some, and they turn into NaN in the
    lighting shader, which the bloom pass spreads over the whole screen;
  - puts the footprint centre at the origin and the lowest point at y = 0;
  - converts textures to WebP: 1024 px for close-up props, 512 px for scenery;
  - meshopt-compresses the geometry.
- **Output:** `manifest.json` with each model's size and a content hash (the game requests
  `id.glb?v=<hash>`).
- **In the game:** `apps/web/src/world/AuthoredModels.ts` loads the models after the world is built.
  `ForgeBuilding.ts`, `ContainerProps.ts` and `AuthoredScenery.ts` say what each model replaces;
  until a model loads, the code-built or Model Workshop version stays.
- `meshy.mjs` keeps the kits' entries in `manifest.json` (below) when it rewrites it.

## Trees and grass from Quaternius's Stylized Nature MegaKit

`megakit.mjs` turns the free Standard pack (CC0) into two kit files the game loads, with an entry per model in
`manifest.json`: `apps/web/public/models/authored/megakit.glb` (`"kit": "megakit"`: trees, bushes and a fern) and
`megakit_grass.glb` (`"kit": "megakit_grass"`: grass, clover, a flower and two low plants). `node megakit.mjs megakit_grass`
rebuilds one kit and leaves the other alone:

- **Input:** the pack, unzipped so its glTF folder is `source-assets/megakit/standard/glTF` (git-ignored; `MEGAKIT_SRC` to use
  another folder). `ASSET_PROVENANCE.md` says where the zip came from.
- **Run:** `cd tools/asset-pipeline && npm install && node megakit.mjs` (the set of models and how much of each one's bark is
  kept are in `MODELS` at the top).
- **What it does:**
  - keeps the models in metres, with the trunk's base at the origin (a felled tree tips over around its origin);
  - puts every model under one node named by its id, sharing the pack's materials and textures;
  - makes the bark opaque and thins it (meshoptimizer, allowed to collapse across UV seams): most of a tree's triangles are
    bark hidden in the canopy, so a leafy tree keeps a fifth and looks the same up close;
  - draws the leaves from the pack's white leaf masks, with the authored colour as the material's colour, so the game can
    colour them per area; spreads the leaf colour into the transparent texels so far-off leaves have no fringe;
  - WebP textures (512 px, normal maps 256 px) and meshopt-compressed geometry.
- **Choosing:** `MEGAKIT_ALL=1 MEGAKIT_OUT=<file.glb> node megakit.mjs` converts every tree, bush and fern into a separate file
  without touching the manifest.
- **The grass kit** (`GRASS` at the top): the grass's colour is a strip of a small gradient texture, so its lightness is baked
  into grey vertex colours and the texture dropped (the game colours each patch); the blades and the plants' leaves are thinned
  (they stand knee-high in the game). `GrassField.ts` scatters them in patches and draws them near the camera.
- **In the game:** `AuthoredScenery.ts` says which model, size and look (`Foliage.ts`: leaf colour, charred bark, snow) each tree,
  log and shrub of the three paths gets (`FRONTIER_SWAPS`); `EmberholdWorld.upgradeFrontier` draws them. `?trees=megakit` shows
  the first slice with them too (a preview), and `?trees=workshop` keeps the paths' old trees, for comparing.

