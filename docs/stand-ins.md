# The stand-ins still in the game

Neal played the live build on 10 Dec 2026 and asked for the prototype stand-ins to be replaced with better assets. PR E
replaced two of them:
- **The Training Post** is now a pell: a timber post and crossbar, a sack stuffed with straw and a painted target. It is
  built in code (`apps/web/src/entities/TrainingPost.ts`).
- **The village's wind grass** is now the MegaKit's grass, clover and flowers, in patches
  (`apps/web/src/world/GrassField.ts`).

Since then, on 13 Dec, **the Emberleaf** became a clump of the MegaKit's plants with its red-orange leaf
(`apps/web/src/entities/Emberleaf.ts`). It was the Meshy shrub tinted orange, and read as an orange blob.

And on 22 Dec, **the two smiths' undersuits** gave way to real clothes and faces ([gear-finish.md](gear-finish.md)).

This page lists what is left, for Neal and the creative director to choose from. Each entry says:
- what it is now;
- where it is in the code;
- the quickest way to replace it.

"Pack" means a CC0 model that is already downloaded: Quaternius's Stylized Nature MegaKit, in the git-ignored
`source-assets/megakit/`. "CD" means it needs the creative director's own model.

## Enemies

| What | Now | Where | Quickest replacement |
| --- | --- | --- | --- |
| Quarry Sentinel, Glass Wisp, Tuyère, Clinker, Frazil, Penitent, Puckfist | The procedural figure (`Rig`), in each one's colours | `STYLES` in `apps/web/src/entities/Enemy.ts`; `animSets.ts` lists them as "passed on for now" | CD: a model each (docs/enemies.md) |
| The Sow and her pigs (the Foundry Depths) | The procedural figure, tinted furnace-hot | the same | CD (docs/foundry-depths.md, section 4) |
| Magma Warden, Frost Colossus, the Merewife | The Foundry Warden's body (Maw), tinted | `animSets.ts` | CD: their own bodies (NEEDED.md, items 6 and 22) |
| The thrown stone (Thorn Scavenger) and the block of ice (Frost Colossus) | Code-made shapes | `thrown` in `apps/web/src/game/EnemyShotPlay.ts` | CD, or a pack rock for the stone (NEEDED.md, item 24) |

## Gathering

| What | Now | Where | Quickest replacement |
| --- | --- | --- | --- |
| The three paths' herb, fibre and berry patches, and the ice-fishing hole | The workshop's plant generator | `plantMesh` in `apps/web/src/world/FrontierLooks.ts` | Pack: its plants, flowers and mushrooms |
| The nine timber trees on the paths | The workshop's trees | `treeMesh` in `FrontierLooks.ts` | Pack: the twisted, pine and dead trees already in `megakit.glb`, tinted for each wood |

## The world

| What | Now | Where | Quickest replacement |
| --- | --- | --- | --- |
| The contract board on the square | Boxes | `apps/web/src/world/ContractBoardProp.ts` | CD |
| The Survey's bench marks | Simple shapes | `apps/web/src/world/BenchMarkStones.ts` | CD (docs/bench-marks.md, section 6) |
| The river's bridge, jetty and stepping stones | Plain shapes in the workshop's timber and rock | `apps/web/src/world/RiverWorld.ts` | CD (NEEDED.md, item 21) |
| Wheal Orla: its mouth, stopes, timbering, lanterns, ladders and windlass | Plain shapes | `apps/web/src/world/MineWorld.ts` | CD (NEEDED.md, item 20) |
| The Foundry Depths' rooms | Plain shapes in the workshop's materials | `apps/web/src/world/DepthsWorld.ts` | CD (docs/foundry-depths.md) |
| The hidden ways' portals, caves and chests | Plain shapes | `MineWorld.ts` (the portal); `docs/pockets.md` | CD (NEEDED.md, item 22) |
| Trail caches | A code-built chest | `buildChest` in `apps/web/src/world/ContainerProps.ts` | CD, or a pack crate |

## Characters and gear

| What | Now | Where | Quickest replacement |
| --- | --- | --- | --- |
| Maria and Exo Gray's own armour | Painted on the Mixamo bodies; forged armour doesn't show on them | `apps/web/public/models/` | CD, or the smiths' way ([gear-finish.md](gear-finish.md)) |
| The cape | A flat board of cloth, now the plainest thing on a smith | `world/workshop/equipment.js`; its drape is `apps/web/src/entities/ClothCape.ts` | CD: a cut and a cloth of its own |
| The Hrofsele Mail | The lamellar chest plate | docs/awakenings.md | CD (NEEDED.md, item 27) |
| Weapon skills and Hildegicel | Clips borrowed from other moves | `apps/web/src/entities/models/skillMoves.ts`, `animSets.ts` | CD: the list in docs/weapon-skills.md, section 7 |

## Words and icons

| What | Now | Where | Quickest replacement |
| --- | --- | --- | --- |
| The forge's strike marks | Plain characters (✚ ● • ◉ ━ ▦ ▬) | docs/forge-hand.md | CD: icons (NEEDED.md, item 25) |
| NPC dialogue and the bench marks' readings | Placeholder text | `apps/web/src/game/Dialogue.ts`, `Readings.ts` | CD |

Not stand-ins: the buildings, ore deposits and rocks come from the creative director's Model Workshop generators. The
sounds are made in code on purpose (ASSET_PROVENANCE.md).
