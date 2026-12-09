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
  // Weapon skills reuse these clips until they have their own (skillMoves.ts says which).
  ...SKILL_CLIPS,
  // Ranged (playtest 3 Dec) reuse clips until bow and casting animations exist: arms raised forward to loose an arrow,
  // a forward thrust for a bolt, the overhead finisher for a blast.
  shot: { clip: 'p_block', shape: { lead: 0.7, after: 0.1, tail: 0.4 } },
  power_shot: { clip: 'p_block', shape: { lead: 0.8, after: 0.1, tail: 0.45 } },
  bolt: { clip: 'p_light1', shape: { lead: 0.55, after: 0.12, tail: 0.45 } },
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
    death: 'bo_death',
  },
};

/*
 * The three new paths' enemies (stage 2) reuse these models and moves until the creative director's
 * own arrive: scavengers and hounds the Scavenger's (hounds smaller), the elites the Warden's. The
 * browser tints each for its path. The Glass Wisp is drawn as a construct rig (no entry here).
 */
const SCAV = ENEMY_ANIMS.scavenger!;
const WARDEN = ENEMY_ANIMS.warden!;
for (const id of ['cinder_scavenger', 'thorn_scavenger']) ENEMY_ANIMS[id] = { ...SCAV };
for (const id of ['slaghound', 'rime_stalker', 'bramble_beast']) ENEMY_ANIMS[id] = { ...SCAV, heightM: 1.6 };
for (const id of ['magma_warden', 'frost_colossus', 'grove_matriarch', 'knocker', 'mere_keeper']) ENEMY_ANIMS[id] = { ...WARDEN };
// The Woodwose (the second roster, docs/enemies.md): the Scavenger's body, taller and bare-handed; its Rush is the
// Scavenger's slash carried on a long charge. The rest of the roster are drawn as rigs (Enemy.ts STYLES).
ENEMY_ANIMS.woodwose = { ...SCAV, heightM: 2.4, attacks: { ...SCAV.attacks, lunge: SCAV.attacks.slash } };
// Thrown and cast attacks (docs/ranged-enemies.md) borrow clips too, until they have their own: the Thorn Scavenger
// slings with its overhead chop; the elites cast a fan with their sweep, hurl a serac with their slam, and send a spate
// with their lunge. (The Glass Wisp is a rig: it thrusts its arm out.)
ENEMY_ANIMS.thorn_scavenger = { ...SCAV, attacks: { ...SCAV.attacks, sling: SCAV.attacks.overhead } };
ENEMY_ANIMS.magma_warden = { ...WARDEN, attacks: { ...WARDEN.attacks, teeming: WARDEN.attacks.sweep } };
ENEMY_ANIMS.frost_colossus = { ...WARDEN, attacks: { ...WARDEN.attacks, serac: WARDEN.attacks.slam } };
ENEMY_ANIMS.grove_matriarch = { ...WARDEN, attacks: { ...WARDEN.attacks, elfshot: WARDEN.attacks.sweep } };
ENEMY_ANIMS.mere_keeper = { ...WARDEN, attacks: { ...WARDEN.attacks, spate: WARDEN.attacks.lunge } };

/** NPCs keyed by NPC id. */
export const NPC_ANIMS: Record<string, { model: CharacterId; heightM: number; idle: string }> = {
  orla: { model: 'eve', heightM: 1.7, idle: 'npc_happy' },
  bram: { model: 'demon', heightM: 2.15, idle: 'npc_look' },
};
