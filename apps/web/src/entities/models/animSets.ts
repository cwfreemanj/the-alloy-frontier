/**
 * Which clip each game state uses, per character role, and how attack clips are fitted to the
 * rules' windup/active/recovery timing. Tune the PhaseShape numbers to change how much of a clip
 * plays in each phase; the rules timing itself (and so the hit window) never changes here.
 * Clip ids are the keys of apps/web/public/models/manifest.json "clips".
 */
import type { CharacterId, LocoSet, PhaseShape } from './Characters';
import { SKILL_CLIPS } from './skillMoves';

export interface AttackAnim {
  clip: string;
  shape?: Partial<PhaseShape>;
}

export interface RoleAnims {
  model: CharacterId;
  heightM: number;
  loco: LocoSet;
  attacks: Record<string, AttackAnim>;
  stagger?: string;
  /** Seconds of the stagger clip (most rocked back, half) it sways between, where it's stunned for longer than that (reel.ts). */
  reel?: [number, number];
  death?: string;
  guard?: string;
  block?: string;
  dodge?: string;
  jump?: string;
  gather?: string;
  idleLoop?: string;
}

const PLAYER_LOCO: LocoSet = { idle: 'p_idle', walk: 'p_walk', run: 'p_run', back: 'p_back', left: 'p_strafe_l', right: 'p_strafe_r' };

/** Player attacks keyed by @alloy/game-rules AttackId. */
const PLAYER_ATTACKS: Record<string, AttackAnim> = {
  light1: { clip: 'p_light1', shape: { lead: 0.35, after: 0.12, tail: 0.45 } }, // forehand diagonal
  light2: { clip: 'p_light2', shape: { lead: 0.35, after: 0.12, tail: 0.4 } }, // backhand return
  light3: { clip: 'p_light3', shape: { lead: 0.6, after: 0.12, tail: 0.55 } }, // leaping overhead finisher
  heavy: { clip: 'p_heavy', shape: { lead: 0.5, after: 0.12, tail: 0.5 } }, // two-handed great-sword slash
  guardbreaker: { clip: 'p_guardbreaker', shape: { lead: 0.45, after: 0.12, tail: 0.6 } }, // shield-breaking kick
  storm_arc: { clip: 'p_storm_arc', shape: { lead: 0.8, before: 0.1, after: 0.2, tail: 0.5 } }, // 360° spin
  // Hildegicel (docs/awakenings.md) borrows the leaping overhead until it has its own.
  hildegicel: { clip: 'p_light3', shape: { lead: 0.6, after: 0.12, tail: 0.55 } },
  // Débâcle brings the staff down as a blast does, until it has its own.
  debacle: { clip: 'p_light3', shape: { lead: 0.7, after: 0.12, tail: 0.5 } },
  // The Shield Throw (Neal's combat pass, 10 Dec 2026) borrows the backhand, the nearest to a throw, until it has its own.
  shield_throw: { clip: 'p_light2', shape: { lead: 0.5, after: 0.12, tail: 0.45 } },
  // Weapon skills reuse these clips until they have their own (skillMoves.ts says which).
  ...SKILL_CLIPS,
  // Ranged (playtest 3 Dec) reuse clips until bow and casting animations exist: arms raised forward to loose an arrow,
  // a forward thrust for a bolt, the overhead finisher for a blast.
  shot: { clip: 'p_block', shape: { lead: 0.7, after: 0.1, tail: 0.4 } },
  power_shot: { clip: 'p_block', shape: { lead: 0.8, after: 0.1, tail: 0.45 } },
  // A staff's bolt: the Universal Animation Library's cast (14 Dec 2026), the staff arm posed over it (Holds.ts).
  bolt: { clip: 'ual_spell_simple_shoot', shape: { lead: 0.3, after: 0.12, tail: 0.5 } },
  blast: { clip: 'p_light3', shape: { lead: 0.7, after: 0.12, tail: 0.5 } },
};

/**
 * Emote animations (docs/chat.md), keyed by emote id. Only clips the library already has are used; an emote
 * without one shows in chat and as a speech bubble only. Add a clip to the library and map it here.
 */
export const EMOTE_CLIPS: Record<string, string> = {
  cheer: 'npc_happy',
  laugh: 'npc_happy',
  look: 'npc_look',
  // The Universal Animation Library (Quaternius, CC0; 14 Dec 2026).
  dance: 'ual_dance',
  sit: 'ual_sitting_idle',
  talk: 'ual_idle_talking',
  kneel: 'ual_fixing_kneeling',
  shadowbox: 'ual_punch_cross',
  conjure: 'ual_spell_simple_idle',
  torch: 'ual_idle_torch',
  crouch: 'ual_crouch_idle',
};

/** Player heights (m). The base bodies are scaled to these. */
export const PLAYER_HEIGHT: Record<'maria' | 'exo' | 'ybot' | 'xbot', number> = { maria: 1.75, exo: 1.8, ybot: 1.8, xbot: 1.72 };

export function playerAnims(model: 'maria' | 'exo' | 'ybot' | 'xbot'): RoleAnims {
  return {
    model,
    heightM: PLAYER_HEIGHT[model],
    loco: PLAYER_LOCO,
    attacks: PLAYER_ATTACKS,
    stagger: 'p_stagger',
    death: 'p_death',
    block: 'p_block',
    dodge: 'p_dodge',
    jump: 'p_jump',
    gather: 'chop',
  };
}

/**
 * A greatsword in both hands (playtest 10 Dec): the Great Sword pack's own stance, walk, run and swings (the Warden's
 * clips). Strafing, stepping back and the skills keep the player's; the left hand takes the grip either way (Holds.ts).
 */
const GREATSWORD_LOCO: LocoSet = { ...PLAYER_LOCO, idle: 'bo_idle', walk: 'bo_walk', run: 'bo_run' };
const GREATSWORD_ATTACKS: Record<string, AttackAnim> = {
  light1: { clip: 'bo_sweep', shape: { lead: 0.35, after: 0.15, tail: 0.6 } }, // a wide slash
  light2: { clip: 'bo_lunge', shape: { lead: 0.4, before: 0.08, after: 0.15, tail: 0.55 } }, // a driving cut
  light3: { clip: 'bo_slam', shape: { lead: 0.8, after: 0.15, tail: 0.7 } }, // the leaping overhead finisher
};
/** A staff: the casters' walk (the Magic Locomotion pack), the free hand ready; the staff hand is posed (Holds.ts). */
const STAFF_LOCO: LocoSet = { idle: 'mg_idle', walk: 'mg_walk', run: 'mg_run', back: 'mg_back', left: 'mg_left', right: 'mg_right' };
/**
 * A bow (Neal, 11 Dec): the casters' upright stance and walk too, in place of the sword-and-shield crouch, until Mixamo's
 * longbow pack comes (NEEDED.md). Both arms are posed over them (Holds.ts ArcherPose), so only the legs are the clips'.
 */
const BOW_LOCO: LocoSet = STAFF_LOCO;

/** The player's clips for how they hold their weapon (Holds.ts Hold): a greatsword, a staff and a bow move their own way. */
export function heldAnims(model: 'maria' | 'exo' | 'ybot' | 'xbot', hold: string | undefined): RoleAnims {
  const a = playerAnims(model);
  if (hold === 'two_hand') return { ...a, loco: GREATSWORD_LOCO, attacks: { ...a.attacks, ...GREATSWORD_ATTACKS } };
  if (hold === 'staff') return { ...a, loco: STAFF_LOCO };
  if (hold === 'bow') return { ...a, loco: BOW_LOCO };
  return a;
}

/** Enemies keyed by EnemySpawn.type; types not listed keep their procedural rig. */
export const ENEMY_ANIMS: Partial<Record<string, RoleAnims>> = {
  scavenger: {
    model: 'heraklios',
    heightM: 1.9,
    loco: { idle: 'sc_idle', walk: 'sc_walk', run: 'sc_run' },
    attacks: {
      slash: { clip: 'sc_slash', shape: { lead: 0.8, after: 0.12, tail: 0.9 } },
      overhead: { clip: 'chop', shape: { lead: 0.8, after: 0.12, tail: 0.9 } },
    },
    stagger: 'sc_stagger',
    death: 'sc_death',
    guard: 'sc_guard',
  },
  // Raiders (AF-011) reuse the Scavenger's model and moves until they get their own; the
  // browser tints them ember-red. The Captain is the same model, larger.
  raider: {
    model: 'heraklios',
    heightM: 1.9,
    loco: { idle: 'sc_idle', walk: 'sc_walk', run: 'sc_run' },
    attacks: {
      slash: { clip: 'sc_slash', shape: { lead: 0.8, after: 0.12, tail: 0.9 } },
      overhead: { clip: 'chop', shape: { lead: 0.8, after: 0.12, tail: 0.9 } },
    },
    stagger: 'sc_stagger',
    death: 'sc_death',
    guard: 'sc_guard',
  },
  raider_captain: {
    model: 'heraklios',
    heightM: 2.45,
    loco: { idle: 'sc_idle', walk: 'sc_walk', run: 'sc_run' },
    attacks: {
      slash: { clip: 'sc_slash', shape: { lead: 0.8, after: 0.12, tail: 0.9 } },
      overhead: { clip: 'chop', shape: { lead: 0.8, after: 0.12, tail: 0.9 } },
      torch_sweep: { clip: 'sc_slash', shape: { lead: 0.8, after: 0.15, tail: 0.9 } },
    },
    stagger: 'sc_stagger',
    death: 'sc_death',
    guard: 'sc_guard',
  },
  warden: {
    model: 'maw',
    heightM: 3.3,
    loco: { idle: 'bo_idle', walk: 'bo_walk', run: 'bo_run' },
    attacks: {
      sweep: { clip: 'bo_sweep', shape: { lead: 0.37, after: 0.15, tail: 0.8 } },
      slam: { clip: 'bo_slam', shape: { lead: 1.0, after: 0.15, tail: 1.0 } },
      lunge: { clip: 'bo_lunge', shape: { lead: 0.45, before: 0.1, after: 0.25, tail: 0.7 } },
    },
    stagger: 'bo_stagger',
    // Most rocked back at 0.38 s, half of it at 0.2. (It lasts 0.83 s, and an elite is stunned for 1.6. Past 0.42 its right
    // arm spins all the way round in the clip.)
    reel: [0.38, 0.2],
    death: 'bo_death',
  },
};

/*
 * The creative director's models (9 Dec 2026). Each enemy got the body that fits how it looks and fights; the
 * Scavenger's (Heraklios) stays with the low-level ones it started on: the Ironwood Scavenger and the Ember Raiders.
 *
 *   Raider Captain     Ch05: a war-painted fighter in leather and fur, the raiders' leader. The Scavenger's moves.
 *   Cinder / Thorn     the Survivor: a skull-faced scavenger with a bandolier and a satchel. The Scavenger's moves; the
 *   Scavenger          Thorn Scavenger slings with its overhead chop.
 *   Slaghound,         Ch25: a dark, long-toothed mutant. The Creature Pack: it swipes (Bite) and leaps (Pounce).
 *   Bramble Beast
 *   Rime Stalker       the Vampire: pale, ice-eyed, red-hooded. It stalks upright (the scavengers' walk and run), swipes and leaps.
 *   Woodwose           the Pumpkinhulk: the wild man of the woods. The Creature Pack: Swat, Uproot (a leaping slam)
 *                      and Rush (a running punch).
 *   Grove Matriarch    Nightshade: the horned witch of the Deepwood. She walks like a caster, swipes, calls up the
 *                      ground and throws her elf-shot.
 *   The Knocker        the Skeleton Zombie: a dead miner in a head-rag, grown huge in the sump. Creature moves.
 *
 * Passed on for now (no model fits yet): the constructs (Quarry Sentinel, Glass Wisp, Tuyère, Clinker, Frazil, the
 * Foundry's pigs), the Puckfist (a puffball), and the Foundry Warden's kin (the Magma Warden, the Frost Colossus), who
 * keep Maw's body. The Penitent and the Merewife got bodies of their own on 14 Dec 2026 (below). docs/enemies.md has the list.
 */
const SCAV = ENEMY_ANIMS.scavenger!;
const WARDEN = ENEMY_ANIMS.warden!;
/** The Creature Pack's moves, for a body of any height. */
const CREATURE = (model: CharacterId, heightM: number, attacks: Record<string, AttackAnim>): RoleAnims => ({
  model,
  heightM,
  loco: { idle: 'mu_idle', walk: 'mu_walk', run: 'mu_run' },
  attacks,
  stagger: 'sc_stagger',
  death: 'mu_death',
});
const SWIPE: AttackAnim = { clip: 'mu_swipe', shape: { lead: 0.55, after: 0.15, tail: 0.7 } };
const LEAP: AttackAnim = { clip: 'mu_leap', shape: { lead: 0.9, before: 0.1, after: 0.2, tail: 0.9 } };
const SLAM: AttackAnim = { clip: 'mu_jump_attack', shape: { lead: 0.9, before: 0.1, after: 0.2, tail: 0.9 } };
const PUNCH: AttackAnim = { clip: 'mu_punch', shape: { lead: 0.3, after: 0.15, tail: 0.6 } };
const CAST_THROW: AttackAnim = { clip: 'cast_throw', shape: { lead: 0.8, after: 0.15, tail: 0.6 } };
const CAST_BIG: AttackAnim = { clip: 'cast_big', shape: { lead: 0.3, after: 0.2, tail: 0.7 } };

// The Ironwood Scavenger and the Ember Raiders keep the Scavenger's body (above); their Captain gets his own.
ENEMY_ANIMS.raider_captain = { ...SCAV, model: 'ch05', heightM: 2.3, attacks: { ...SCAV.attacks, torch_sweep: { clip: 'sc_slash', shape: { lead: 0.8, after: 0.15, tail: 0.9 } } } };
ENEMY_ANIMS.cinder_scavenger = { ...SCAV, model: 'survivor', heightM: 1.9 };
ENEMY_ANIMS.thorn_scavenger = { ...SCAV, model: 'survivor', heightM: 1.9, attacks: { ...SCAV.attacks, sling: SCAV.attacks.overhead } };
for (const id of ['slaghound', 'bramble_beast']) ENEMY_ANIMS[id] = CREATURE('ch25', 1.85, { slash: SWIPE, overhead: LEAP });
/**
 * A walk upright for the stalkers and the Matriarch (14 Dec 2026, the creative director: they ran "with their arms and
 * hands thrown up in the air"): the casters' walk and run raise a hand to cast, so they move as the scavengers do, and
 * stand in the Universal Animation Library's idle.
 */
const UPRIGHT: RoleAnims['loco'] = { idle: 'ual_idle', walk: 'sc_walk', run: 'sc_run', back: 'p_back', left: 'p_strafe_l', right: 'p_strafe_r' };
ENEMY_ANIMS.rime_stalker = { ...CREATURE('vampire', 1.95, { slash: SWIPE, overhead: LEAP }), loco: UPRIGHT };
ENEMY_ANIMS.woodwose = CREATURE('pumpkinhulk', 2.5, { slash: SWIPE, overhead: SLAM, lunge: PUNCH });
ENEMY_ANIMS.grove_matriarch = {
  ...CREATURE('nightshade', 3.1, { sweep: SWIPE, slam: CAST_BIG, lunge: PUNCH, elfshot: CAST_THROW }),
  loco: UPRIGHT,
};
ENEMY_ANIMS.knocker = CREATURE('skelzombie', 3.4, { sweep: SWIPE, slam: SLAM, lunge: PUNCH });
// The Warden's kin keep Maw's body and the Warden's moves; their thrown and cast attacks borrow clips: they cast a fan
// with their sweep, hurl a serac with their slam, and send a spate with their lunge.
ENEMY_ANIMS.magma_warden = { ...WARDEN, attacks: { ...WARDEN.attacks, teeming: WARDEN.attacks.sweep } };
ENEMY_ANIMS.frost_colossus = { ...WARDEN, attacks: { ...WARDEN.attacks, serac: WARDEN.attacks.slam } };
// The Sow (14 Dec 2026): Muru's Stelae Knight (CC BY 4.0), its own greatsword in hand (Characters.ts prop), with the
// Warden's Great Sword moves: the Runner Sweep is its sweep, the Pour a lunging thrust that lands ahead, and Tap the
// Hearth an overhead slam into the floor round it; its Casting Leap is the hounds' leap (Slaghound, Bramble Beast). It
// walks and runs with the Warden's walk and run. (tools/asset-pipeline/humanoid.mjs gave its rig Mixamo's axes.)
ENEMY_ANIMS.sow = { ...WARDEN, model: 'stelae', heightM: 4.6, attacks: { sweep: WARDEN.attacks.sweep, pour: WARDEN.attacks.lunge, tap: WARDEN.attacks.slam, leap: LEAP } };
// The Merewife (14 Dec 2026): Vampy's Giant (Mutant) (CC BY 4.0; Mixamo's Warrok), a hulk of the mere, with the
// Creature Pack's moves: she swipes, leaps down on you, punches, and roars up her spate.
const ROAR: AttackAnim = { clip: 'mu_roar', shape: { lead: 0.6, after: 0.2, tail: 0.8 } };
ENEMY_ANIMS.mere_keeper = CREATURE('giant_mutant', 3.4, { sweep: SWIPE, slam: SLAM, lunge: PUNCH, spate: ROAR });
// The Penitent (14 Dec 2026): the creative director's werewolf (made with Meshy, rigged in Mixamo), at a werewolf's
// height and stature. It howls the ice round it to shatter (a burst where it stands), lances in with a punch and sweeps
// its claws.
ENEMY_ANIMS.penitent = CREATURE('werewolf', 2.45, { shatter: ROAR, lance: PUNCH, sweep: SWIPE });

/** NPCs keyed by NPC id. */
export const NPC_ANIMS: Record<string, { model: CharacterId; heightM: number; idle: string }> = {
  orla: { model: 'eve', heightM: 1.7, idle: 'npc_happy' },
  bram: { model: 'demon', heightM: 2.15, idle: 'npc_look' },
  // Ubrella, the herb-wife (9 Dec 2026): cooking and herbs.
  ubrella: { model: 'ubrella', heightM: 1.66, idle: 'npc_look' },
};
