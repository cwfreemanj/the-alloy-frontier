// Build every character GLB + the animation library + manifest.json into apps/web/public/models.
// Usage: see README.md in this folder.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { convertCharacter } from './character.mjs';
import { writeAnims } from './anims.mjs';
import { OUT, SOURCE } from './paths.mjs';
const AF = `${SOURCE}/AF Zipped`;
fs.mkdirSync(OUT, { recursive: true });
const chars = {
  maria: { src: `${AF}/Maria WProp J J Ong.fbx`, removeMeshes: ['Maria_sword'], measureProp: 'Maria_sword', name: 'Maria', credit: 'Maria WProp (J J Ong)' },
  exo: { src: `${AF}/Exo Gray.fbx`, name: 'Exo Gray', credit: 'Exo Gray' },
  eve: { src: `${AF}/Eve By J.Gonzales.fbx`, name: 'Eve', credit: 'Eve (J. Gonzales)' },
  demon: { src: `${AF}/Demon T Wiezzorek.fbx`, name: 'Demon T', credit: 'Demon T (Wiezzorek)' },
  heraklios: { src: `${AF}/Heraklios By A. Dizon.fbx`, name: 'Heraklios', credit: 'Heraklios (A. Dizon)' },
  maw: { src: `${AF}/Maw J Laygo.fbx`, name: 'Maw J Laygo', credit: 'Maw J Laygo' },
  // Base bodies (docs/armour-lab.md): unclothed, for modular armour; loaded only where used. add-character.mjs --base
  ybot: { src: `${AF}/Y Bot.fbx`, name: 'Y Bot', credit: 'Y Bot (Mixamo)', base: true },
  xbot: { src: `${AF}/X Bot.fbx`, name: 'X Bot', credit: 'X Bot (Mixamo)', base: true },
};
const clips = {
  // Player (Maria / Exo Gray)
  p_idle: { src: ['ss', 'sword and shield idle'] },
  p_walk: { src: ['ss', 'sword and shield walk'] },
  p_run: { src: ['ss', 'sword and shield run'] },
  p_back: { src: ['axe', 'standing walk back'] },
  p_strafe_l: { src: ['ss', 'sword and shield strafe (3)'] },
  p_strafe_r: { src: ['ss', 'sword and shield strafe (4)'] },
  p_light1: { src: ['ss', 'sword and shield slash'] },
  p_light2: { src: ['ss', 'sword and shield attack (2)'] },
  p_light3: { src: ['ss', 'sword and shield attack'] },
  p_heavy: { src: ['gs', 'great sword slash'] },
  p_guardbreaker: { src: ['gs', 'great sword kick'], effector: 'RightFoot' },
  p_storm_arc: { src: ['gs', 'great sword high spin attack'] },
  p_block: { src: ['ss', 'sword and shield block idle'] },
  p_dodge: { src: ['ss', 'sword and shield crouch'] },
  p_stagger: { src: ['ss', 'sword and shield impact (3)'] },
  p_death: { src: ['ss', 'sword and shield death'] },
  p_jump: { src: ['gs', 'great sword jump (2)'] },
  chop: { src: ['axe', 'standing melee attack downward'] },
  // NPCs
  npc_happy: { src: ['af', 'Happy Idle'] },
  npc_look: { src: ['axe', 'unarmed idle looking ver. 1'] },
  // Scavenger (Heraklios)
  sc_idle: { src: ['axe', 'standing idle'] },
  sc_walk: { src: ['axe', 'standing walk forward'] },
  sc_run: { src: ['axe', 'standing run forward'] },
  sc_slash: { src: ['axe', 'standing melee attack horizontal'] },
  sc_stagger: { src: ['axe', 'standing react large gut'] },
  sc_guard: { src: ['axe', 'standing block idle'] },
  sc_death: { src: ['gs', 'two handed sword death'] },
  // Boss (Maw J Laygo)
  bo_idle: { src: ['gs', 'great sword idle'] },
  bo_walk: { src: ['gs', 'great sword walk'] },
  // "great sword run" is the pack's backward run (it travels -2.5 m a cycle): the player and the Warden moonwalked
  // with it (18 Dec 2026). "run (2)" is the forward run.
  bo_run: { src: ['gs', 'great sword run (2)'] },
  bo_sweep: { src: ['gs', 'great sword slash (5)'] },
  bo_slam: { src: ['gs', 'great sword jump attack'] },
  bo_lunge: { src: ['gs', 'great sword attack'] },
  bo_stagger: { src: ['gs', 'great sword impact'] },
  bo_death: { src: ['gs', 'two handed sword death (2)'] },
  // Creatures (Creature Pack, the mutant's moves): the hounds, the Woodwose, the Knocker and the Grove Matriarch's claws.
  mu_idle: { src: ['cr', 'mutant breathing idle'] },
  mu_walk: { src: ['cr', 'mutant walking'] },
  mu_run: { src: ['cr', 'mutant run'] },
  mu_swipe: { src: ['cr', 'mutant swiping'] },
  mu_punch: { src: ['cr', 'mutant punch'] },
  // The strike is the landing, not the crouch before the jump.
  mu_jump_attack: { src: ['cr', 'mutant jump attack'], peakWindow: [0.4, 0.7] },
  mu_leap: { src: ['cr', 'jump attack'], peakWindow: [0.4, 0.7] },
  mu_roar: { src: ['cr', 'mutant roaring'] },
  mu_death: { src: ['cr', 'mutant dying'] },
  // Casters (Magic Locomotion Pack): the Grove Matriarch and the Rime Stalker move with hands ready.
  mg_idle: { src: ['mg', 'standing idle'] },
  mg_walk: { src: ['mg', 'Standing Walk Forward'] },
  mg_run: { src: ['mg', 'Standing Run Forward'] },
  mg_back: { src: ['mg', 'Standing Walk Back'] },
  mg_left: { src: ['mg', 'Standing Walk Left'] },
  mg_right: { src: ['mg', 'Standing Walk Right'] },
  // Casting (from the packs already used): a thrown spell and a two-handed one.
  cast_throw: { src: ['ss', 'sword and shield casting'] },
  cast_big: { src: ['gs', 'spell cast'] },
  // The Universal Animation Library (Quaternius, CC0; 14 Dec 2026), driven onto a Y Bot (ual.mjs): emotes, NPC work and
  // talk, casting, hit reactions, jumps. ual_ + the clip's name in lower case. Left out for now, to keep the download down
  // (add a line to use one): A_TPose, Driving_Loop, the six Pistol_ clips, Swim_Fwd_Loop and Swim_Idle_Loop.
  ual_crouch_fwd: { src: ['ual', 'Crouch_Fwd_Loop'] },
  ual_crouch_idle: { src: ['ual', 'Crouch_Idle_Loop'] },
  ual_dance: { src: ['ual', 'Dance_Loop'] },
  ual_death01: { src: ['ual', 'Death01'] },
  ual_fixing_kneeling: { src: ['ual', 'Fixing_Kneeling'] },
  ual_hit_chest: { src: ['ual', 'Hit_Chest'] },
  ual_hit_head: { src: ['ual', 'Hit_Head'] },
  ual_idle: { src: ['ual', 'Idle_Loop'] },
  ual_idle_talking: { src: ['ual', 'Idle_Talking_Loop'] },
  ual_idle_torch: { src: ['ual', 'Idle_Torch_Loop'] },
  ual_interact: { src: ['ual', 'Interact'] },
  ual_jog_fwd: { src: ['ual', 'Jog_Fwd_Loop'] },
  ual_jump_land: { src: ['ual', 'Jump_Land'] },
  ual_jump: { src: ['ual', 'Jump_Loop'] },
  ual_jump_start: { src: ['ual', 'Jump_Start'] },
  ual_pickup_table: { src: ['ual', 'PickUp_Table'] },
  ual_punch_cross: { src: ['ual', 'Punch_Cross'], peakWindow: [0.2, 0.8] },
  ual_punch_jab: { src: ['ual', 'Punch_Jab'], peakWindow: [0.2, 0.8] },
  ual_push: { src: ['ual', 'Push_Loop'] },
  ual_roll: { src: ['ual', 'Roll'] },
  ual_sitting_enter: { src: ['ual', 'Sitting_Enter'] },
  ual_sitting_exit: { src: ['ual', 'Sitting_Exit'] },
  ual_sitting_idle: { src: ['ual', 'Sitting_Idle_Loop'] },
  ual_sitting_talking: { src: ['ual', 'Sitting_Talking_Loop'] },
  ual_spell_simple_enter: { src: ['ual', 'Spell_Simple_Enter'] },
  ual_spell_simple_exit: { src: ['ual', 'Spell_Simple_Exit'] },
  ual_spell_simple_idle: { src: ['ual', 'Spell_Simple_Idle_Loop'] },
  ual_spell_simple_shoot: { src: ['ual', 'Spell_Simple_Shoot'], peakWindow: [0.2, 0.7] },
  ual_sprint: { src: ['ual', 'Sprint_Loop'] },
  ual_sword_attack: { src: ['ual', 'Sword_Attack'], peakWindow: [0.2, 0.8] },
  ual_sword_idle: { src: ['ual', 'Sword_Idle'] },
  ual_walk_formal: { src: ['ual', 'Walk_Formal_Loop'] },
  ual_walk: { src: ['ual', 'Walk_Loop'] },
};
const hash = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 10);
// --anims-only: rebuild anims.glb and the clips in manifest.json, keeping every character as it is (the characters
// need every source pack; the clips need only the animation packs).
const animsOnly = process.argv.includes('--anims-only');
const manifest = animsOnly ? JSON.parse(fs.readFileSync(`${OUT}/manifest.json`, 'utf8')) : { version: 1, characters: {}, anims: null, clips: {} };
for (const [id, c] of Object.entries(animsOnly ? {} : chars)) {
  const out = `${OUT}/${id}.glb`;
  const m = await convertCharacter({ src: c.src, out, removeMeshes: c.removeMeshes ?? [], measureProp: c.measureProp ?? null });
  manifest.characters[id] = { file: `${id}.glb`, v: hash(out), name: c.name, heightCm: +m.heightCm.toFixed(2), hipsY: +m.hipsY.toFixed(2), handLenCm: +m.handLenCm.toFixed(2), hand: m.hand ? { grip: m.hand.grip.map((v) => +v.toFixed(3)), dir: m.hand.dir.map((v) => +v.toFixed(4)), width: m.hand.width.map((v) => +v.toFixed(4)) } : undefined, ...(c.base ? { base: true } : {}) };
  console.log(id, (m.bytes / 1024).toFixed(0), 'KB', 'height', m.heightCm.toFixed(1));
}
const { meta, bytes } = await writeAnims(clips, `${OUT}/anims.glb`);
manifest.anims = { file: 'anims.glb', v: hash(`${OUT}/anims.glb`) };
manifest.clips = meta;
console.log('anims', (bytes / 1024).toFixed(0), 'KB');
fs.writeFileSync(`${OUT}/manifest.json`, JSON.stringify(manifest, null, 1) + '\n');
