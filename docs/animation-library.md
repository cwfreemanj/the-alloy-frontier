# The Universal Animation Library

Quaternius's **Universal Animation Library** (Standard, CC0) came with the creative director's pack on 14 Dec 2026. It's
kept for future use: its clips are retargeted onto the game's Mixamo skeleton and baked into `models/anims.glb` with the
other clips, as `ual_<name>` (lower case, without `_Loop`).

- Raw pack: `source-assets/Universal_Animation_Library/UAL1_Standard.glb` (git-ignored, with its `License.txt`).
- Retargeting: `tools/asset-pipeline/ual.mjs`. It samples each clip on a virtual Y Bot: UAL bones map to Mixamo ones
  (`pelvis` → `Hips`, `spine_01..03` → `Spine..Spine2`, `clavicle_l` → `LeftShoulder`, fingers too). Each bone is
  turned in the world as the UAL bone turns from its own T-pose, and the hips' offset is taken in hip-heights.
- Rebuild: `cd tools/asset-pipeline && node build.mjs --anims-only`.
- Which clips go in: the `ual_*` list in `tools/asset-pipeline/build.mjs`. Left out: the T-pose, driving, the six
  pistol clips and swimming. Add a name there to bring in another.

## In the game now

| Clip | Used for |
| --- | --- |
| `ual_dance`, `ual_sitting_idle`, `ual_idle_talking`, `ual_fixing_kneeling`, `ual_punch_cross`, `ual_spell_simple_idle`, `ual_idle_torch`, `ual_crouch_idle` | Emotes (`EMOTE_CLIPS`, animSets.ts; the emote wheel, ui/EmoteWheel.ts) |
| `ual_spell_simple_shoot` | A staff's bolt (`PLAYER_ATTACKS.bolt`) |
| `ual_hit_chest` | The player's flinch when a blow lands while standing (Player.ts `hurt`) |
| `ual_idle_talking` | Orla, Bram and Ubrella when someone comes to talk |

## In the library, ready to use

Crouch walk, death, the hit to the head, idle, interact, jog, jump (start, loop, land), pick up from a table, the jab,
push, roll, sitting (enter, exit, talking), the spell's enter, idle and exit, sprint, the sword idle and attack, and two
walks (plain and formal). The locomotion clips are stored without their travel, so the game's loco blending can't yet
match their feet to a speed; give them a measured speed before using them to walk or run.
