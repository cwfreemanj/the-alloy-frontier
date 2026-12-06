/**
 * Which music plays, and how it changes. Pure: no Web Audio here, so the rules are unit tested
 * (apps/web/test/music.test.ts). GameAudio plays what this chooses.
 *
 * Every area has its own calm music. A fight brings in battle music, and a boss its own; when the
 * fight is over, a calm spell eases the area's music back in. docs/music.md has the whole picture.
 */
import type { Vec2 } from '@alloy/game-rules';
import type { Zone } from '@alloy/world';

/**
 * Every track the game can play, and its file in apps/web/public/audio/music (source and licence in
 * ASSET_PROVENANCE.md). Battle and boss music start from the top each time; calm music carries on
 * where it left off.
 */
export const MUSIC_TRACKS = {
  // Calm: each area's own.
  town: { file: 'town-mossheart-village.mp3', restart: false },
  wilds: { file: 'wilds-whispering-grove.mp3', restart: false },
  quarry: { file: 'calm-ironglass-quarry.mp3', restart: false },
  foundry: { file: 'calm-dormant-foundry.mp3', restart: false },
  depths: { file: 'calm-foundry-depths.mp3', restart: false },
  ashfall: { file: 'calm-ashfall-rift.mp3', restart: false },
  rimeglass: { file: 'calm-rimeglass-hollow.mp3', restart: false },
  thornveil: { file: 'calm-thornveil-deepwood.mp3', restart: false },
  // Battle.
  combat: { file: 'combat-goblin-banner-run.mp3', restart: true },
  depthsBattle: { file: 'battle-foundry-depths.mp3', restart: true },
  ashfallBattle: { file: 'battle-ashfall-rift.mp3', restart: true },
  rimeglassBattle: { file: 'battle-rimeglass-hollow.mp3', restart: true },
  thornveilBattle: { file: 'battle-thornveil-deepwood.mp3', restart: true },
  // Bosses: each path and the Depths have one kind of elite, so an area's boss music is its boss's.
  boss: { file: 'boss-forge-warden.mp3', restart: true },
  sow: { file: 'boss-the-sow.mp3', restart: true },
  magmaWarden: { file: 'boss-magma-warden.mp3', restart: true },
  frostColossus: { file: 'boss-frost-colossus.mp3', restart: true },
  groveMatriarch: { file: 'boss-grove-matriarch.mp3', restart: true },
} as const satisfies Record<string, { file: string; restart: boolean }>;
export type MusicTrack = keyof typeof MUSIC_TRACKS;

/** Where the player is, for music: one of the named areas, or the Foundry Depths below the Dormant Foundry. */
export type MusicArea = Zone['id'] | 'depths';

/** An area's three tracks: calm, battle and boss. */
export interface AreaMusic {
  calm: MusicTrack;
  battle: MusicTrack;
  boss: MusicTrack;
}

const ASHFALL: AreaMusic = { calm: 'ashfall', battle: 'ashfallBattle', boss: 'magmaWarden' };
const RIMEGLASS: AreaMusic = { calm: 'rimeglass', battle: 'rimeglassBattle', boss: 'frostColossus' };
const THORNVEIL: AreaMusic = { calm: 'thornveil', battle: 'thornveilBattle', boss: 'groveMatriarch' };

/**
 * Each area's music. The first slice's areas share its battle music and the Forge Warden's; each new
 * path shares one set across its three zones. To give one area its own track, add the file to
 * MUSIC_TRACKS and point the area at it here.
 */
export const AREA_MUSIC: Record<MusicArea, AreaMusic> = {
  village: { calm: 'town', battle: 'combat', boss: 'boss' },
  trail: { calm: 'wilds', battle: 'combat', boss: 'boss' },
  quarry: { calm: 'quarry', battle: 'combat', boss: 'boss' },
  foundry: { calm: 'foundry', battle: 'combat', boss: 'boss' },
  depths: { calm: 'depths', battle: 'depthsBattle', boss: 'sow' },
  // Ashfall Rift (east gate)
  cinder_steps: ASHFALL,
  slagfall_gorge: ASHFALL,
  ember_caldera: ASHFALL,
  // Rimeglass Hollow (west gate)
  frostbit_pass: RIMEGLASS,
  rimeglass_hollow: RIMEGLASS,
  glacier_heart: RIMEGLASS,
  // Thornveil Deepwood (south gate)
  briar_gate: THORNVEIL,
  thornveil_deep: THORNVEIL,
  sunken_grove: THORNVEIL,
};

export type MusicMood = 'calm' | 'battle' | 'boss';

/** Seconds an enemy must stay engaged before battle music starts (skirting a patrol doesn't flick it on). */
export const BATTLE_START = 0.6;
/** Seconds without a sign of a fight before the area's music returns. */
export const CALM_AFTER = 6;
/** Seconds boss music lingers after the boss is beaten or left behind. */
export const BOSS_LINGER = 4;
/** A hit that landed on the player this recently is a fight, whatever the enemies are doing. */
export const HURT_RECENT = 2;
/** Seconds in a new area before its music takes over (a step over a border and back changes nothing). */
export const AREA_SETTLE = 1.5;
/**
 * Seconds a fight must go on in another area before the battle music becomes that area's: crossing a
 * border mid-fight keeps the music, a fight that carries on into a new region takes on its sound.
 */
export const FIGHT_FOLLOW = 8;

/** Crossfade lengths (seconds): a fight cuts in quickly, the calm eases back slowly. */
export const FADES = {
  intoFight: 1.2,
  bossToBattle: 2,
  backToCalm: 4,
  areaToArea: 3,
} as const;

/** Distances (metres) at which an engaged enemy counts as a fight with the player. */
export const FIGHT_RANGE = 22;
export const BOSS_RANGE = 40;

/** What the music needs to know each frame. */
export interface MusicSituation {
  area: MusicArea;
  /** An enemy near the player is alerted to them or fighting them. */
  fighting: boolean;
  /** A boss near the player is engaged. */
  boss: boolean;
  /** Seconds since an enemy's hit last landed on the player (blocked hits count; dodged ones don't). */
  sinceHurt: number;
}

/** What should play, and how long the crossfade to it takes. */
export interface MusicChoice {
  track: MusicTrack;
  mood: MusicMood;
  fade: number;
}

/** The parts of an enemy the music looks at (the game's Enemy fits this). */
export interface MusicEnemy {
  brain: { alive: boolean; state: string };
  def: { kind: string };
  pos2: Vec2;
}

/** States in which an enemy is not after anyone. */
const AT_PEACE = new Set(['idle', 'patrol', 'return', 'dead']);

/**
 * Is a fight going on around the player? An enemy counts when it's alive, alerted to or fighting
 * someone, and near: a boss (elite) from further away. Training dummies never count.
 */
export function fightAround(enemies: Iterable<MusicEnemy>, player: Vec2): { fighting: boolean; boss: boolean } {
  let fighting = false;
  let boss = false;
  for (const e of enemies) {
    const kind = e.def.kind;
    if (!e.brain.alive || kind === 'dummy' || AT_PEACE.has(e.brain.state)) continue;
    const elite = kind === 'elite';
    const d = Math.hypot(e.pos2.x - player.x, e.pos2.z - player.z);
    if (d > (elite ? BOSS_RANGE : FIGHT_RANGE)) continue;
    if (elite) boss = true;
    else fighting = true;
    if (boss && fighting) break;
  }
  return { fighting, boss };
}

/**
 * Chooses the music frame by frame. Battle music keeps the track of the area the fight began in, so
 * running over a border mid-fight doesn't swap it, unless the fight goes on in the new area for a
 * while; boss music stays the boss's area's, lingers a little after the boss, then gives way to battle
 * music if others still fight, or else to the calm.
 */
export class MusicDirector {
  private mood: MusicMood = 'calm';
  private area: MusicArea | null = null;
  private pending: MusicArea | null = null;
  private pendingFor = 0;
  private engagedFor = 0;
  private sinceFight = Infinity;
  private sinceBoss = Infinity;
  /** The area whose battle (or boss) music the current fight uses. */
  private fightArea: MusicArea | null = null;
  /** Seconds the fight has gone on outside fightArea. */
  private fightAway = 0;
  private track: MusicTrack | null = null;
  private fade: number = FADES.areaToArea;

  /** `music`: each area's tracks (tests pass their own). */
  constructor(private readonly music: Record<MusicArea, AreaMusic> = AREA_MUSIC) {}

  update(dt: number, s: MusicSituation): MusicChoice {
    const step = Number.isFinite(dt) && dt > 0 ? dt : 0;
    this.settleArea(step, s.area);

    this.engagedFor = s.fighting ? this.engagedFor + step : 0;
    const bossSign = s.boss;
    // While a boss fights, every other sign belongs to the boss fight. Once it's over, a hit the boss
    // landed just before isn't a new fight; only enemies still fighting are.
    const fightSign =
      !s.boss &&
      ((this.mood !== 'boss' && s.sinceHurt < HURT_RECENT) || (s.fighting && (this.mood !== 'calm' || this.engagedFor >= BATTLE_START)));
    this.sinceBoss = bossSign ? 0 : this.sinceBoss + step;
    this.sinceFight = fightSign ? 0 : this.sinceFight + step;

    const mood: MusicMood = this.sinceBoss < BOSS_LINGER ? 'boss' : this.sinceFight < CALM_AFTER ? 'battle' : 'calm';
    if (mood !== 'calm' && this.mood === 'calm') this.fightArea = s.area;
    if (mood === 'boss' && this.mood !== 'boss') this.fightArea = s.area;
    if (mood === 'calm') this.fightArea = null;
    // A battle that carries on in another area takes on that area's music (a boss's stays its own).
    if (mood === 'battle' && this.fightArea !== null && this.area !== this.fightArea) {
      this.fightAway += step;
      if (this.fightAway >= FIGHT_FOLLOW) this.fightArea = this.area;
    }
    if (mood !== 'battle' || this.area === this.fightArea) this.fightAway = 0;

    const tracks = this.music[mood === 'calm' ? this.area! : this.fightArea ?? s.area] ?? this.music.village;
    const track = tracks[mood];
    if (track !== this.track) {
      this.fade =
        this.track === null || mood === this.mood ? FADES.areaToArea
        : mood === 'calm' ? FADES.backToCalm
        : this.mood === 'boss' && mood === 'battle' ? FADES.bossToBattle
        : FADES.intoFight;
      this.track = track;
    }
    this.mood = mood;
    return { track, mood, fade: this.fade };
  }

  /** For automated tests and the debug state. */
  state(): { mood: MusicMood; area: MusicArea | null; track: MusicTrack | null } {
    return { mood: this.mood, area: this.area, track: this.track };
  }

  /** The calm music follows the area, once the player has been in a new one for a moment. */
  private settleArea(dt: number, area: MusicArea): void {
    if (this.area === null || area === this.area) {
      this.area = area;
      this.pending = null;
      this.pendingFor = 0;
      return;
    }
    if (area !== this.pending) {
      this.pending = area;
      this.pendingFor = 0;
    }
    this.pendingFor += dt;
    if (this.pendingFor >= AREA_SETTLE) {
      this.area = area;
      this.pending = null;
      this.pendingFor = 0;
    }
  }
}
