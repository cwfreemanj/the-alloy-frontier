/**
 * The First Forge: integrates rendering, input, rules modules, UI and persistence.
 * Gameplay decisions are delegated to @alloy/* packages; this file wires them together.
 */
import { buildLabel } from '../buildInfo';
import { freeze, frozen, thaw } from '../core/still';
import { AutoGraphics, graphicsNote, type Preset } from '../core/AutoGraphics';
import { Sight } from './Sight';
import { hiddenScenery } from '../world/AuthoredScenery';
import { INSPECTABLES } from '../world/Inspectables';
import { ContractBoardPanel } from '../ui/ContractBoard';
import { QuestLogPanel } from '../ui/Quests';
import { UbrellaPanel } from '../ui/Ubrella';
import { AreaMapPanel, AreaMaps, type MapState } from '../ui/AreaMap';
import * as THREE from 'three';
import { AIM_HEIGHT, SHOT_HEIGHT,
  ATTRIBUTES,
  SKILLS,
  targetMultiplier,
  DEBACLE,
  EMBACLE,
  HERENET,
  HILDEGICEL,
  herenetTurns,
  hiltMultiplier,
  keyAwakeningOf,
  meltsInto,
  pairJoined,
  shatters,
  wornAwakenings,
  isSkill,
  type ActionKind,
  STAT_POINTS_PER_RANK,
  incomingDamage,
  guardKindOf,
  resistanceMultiplier,
  WEAPON_FAMILIES,
  ATTACKS,
  DODGE,
  dist2,
  forwardPoint,
  inArc,
  inCircle,
  yawTo,
  type AttackDefinition,
  type CombatContext,
  rangedOf,
  type CombatEvent,
  type Vec2,
  PROFICIENCY_NAMES, shownTitle, titleName, respawnSecondsOf, rollEnemyRarity, ENEMY_RARITY, ENEMIES, type EnemyRarity } from '@alloy/game-rules';
import { cleanName, type AvatarState, type HitVerdict } from '@alloy/protocol';
import { TOOL_SLOT, boardFor, cleanStrikes, createInventory, grantItem, isBroken, toolPower, type ConsumableId } from '@alloy/crafting';
import { IMBUEMENTS, KEY_AWAKENINGS, sentLook, type BlueprintArea, type ItemInstance } from '@alloy/item-gen';
import { BENCH_MARKS, MARK_RANGE, benchMark, foundBlueprint, namedBlueprint } from '@alloy/frontier';
import { CameraRig } from '../core/CameraRig';
import { Input } from '../core/Input';
import { PerfMonitor } from '../core/Perf';
import { Enemy } from '../entities/Enemy';
import { PLAYER_RADIUS, Player } from '../entities/Player';
import { wornFromNet } from '../entities/Gear';
import { Npc, ResourceNode, townsfolk } from '../entities/WorldObjects';
import { Effects } from '../fx/Effects';
import { CombatFx, bladeEnds } from '../fx/combatFx';
import { enemyHooks, enemyStrikeFx } from '../fx/enemyEffects';
import { skillEffect, skillHit } from '../fx/skillEffects';
import { stormDischarge, stormStruck } from '../fx/stormArc';
import { chillPuff, debacleLane, rimeMotes, shatterBurst } from '../fx/moulin';
import { noSkillText } from '../ui/SkillsScreen';
import { mixToDrink } from '../state/PotionKeys';
import { SaveSystem, browserStore } from '../state/Save';
import { GUESTS_ONLY } from '../edition';
import { RANGE, Session, TOOL_NAME, containerCooldown, pocketLooted, gatherPlan, nodeState, applyAction, characterStats, ensureNodes, newSessionData, regrowNodes, damageAgainst, hitAgainst, weaponDamageType, rewardHit, rewardHitTaken, rewardKill, toolFor, cutBoardFor, type CharAction, type SessionData, type SessionEvent } from '../state/Session';
import { CharacterWindow, type CharacterTab } from '../ui/CharacterWindow';
import { GameAudio } from '../audio/GameAudio';
import { MusicDirector, fightAround, type MusicChoice } from '../audio/music';
import { ForgePanel } from '../ui/ForgePanel';
import { Hud } from '../ui/Hud';
import { ChatBox } from '../ui/Chat';
import { PartyFrame } from '../ui/Party';
import { Lfg } from '../ui/Lfg';
import { IgnoreList } from '../ui/Ignore';
import { Prompts } from '../ui/Prompts';
import { TradeUI } from '../ui/Trade';
import { DuelUi } from '../ui/Duel';
import { DuelPlay } from './DuelPlay';
import { DuelRing } from '../fx/duelRing';
import { GuildUI } from '../ui/Guild';
import { FriendsUI } from '../ui/Friends';
import { RecordsUI } from '../ui/Records';
import { PlayerMenu } from '../ui/PlayerMenu';
import { InspectPanel } from '../ui/InspectPanel';
import { ActivityLog } from '../ui/ActivityLog';
import { GroundItems } from './GroundItems';
import { lookedAtPlayer, pickPlayer } from './playerPick';
import { blowYaw } from './aim';
import { Projectiles } from './Projectiles';
import { looseSpread } from './SpreadShots';
import { ShieldThrow } from './ShieldThrow';
import { EnemyShotPlay } from './EnemyShotPlay';
import { TradingPost } from '../ui/TradingPost';
import { GuildChest } from '../ui/GuildChest';
import { WorkbenchPanel } from '../ui/WorkbenchPanel';
import { MerchantPanel, dialogPanel, pausePanel, summaryPanel, titleScreen, type Settings } from '../ui/Panels';
import { h } from '../ui/dom';
import { isTextSize, setTextSize } from '../ui/textSize';
import { CONTAINERS, POCKET_CHESTS, POCKET_KEEPERS, CONTRACT_BOARD, ENEMY_SPAWNS, FORGE_ANVIL, WORKBENCH, SEARCH_HEIGHT, SEARCH_RANGE, NPCS, RESPAWN_POINT, TOWNSFOLK, ZONES, blueprintWhereOf, worldClock, zoneAt, type EnemySpawn, type TownsfolkId, type Zone } from '@alloy/world';
import { outOfRiver, placeAt, surfaceExit, terrainHeight, type PlaceId, type PlaceSpot } from '@alloy/world';
import type { DepthsView } from '@alloy/protocol';
import { DEPTHS_ZONE, DepthsClient } from './Depths';
import { Critters } from '../world/Critters';
import { EmoteWheel } from '../ui/EmoteWheel';
import { Hearths } from '../fx/Vfx';
import { NOVA_WARM, novaStrike } from '../fx/novaLooks';
import { ORBIT_WARM } from '../fx/vfxLooks';
/** Seconds E is held for the emote wheel (a tap still talks or picks up). */
const EMOTE_HOLD = 0.35;
import { MineClient, type MineOp } from './Mine';
import { FRONTIER_SPAWNS, MINE_SPAWNS, RARITY, mineReward } from '@alloy/frontier';

/**
 * The new paths' enemies, deposits and patches further than this (m) aren't drawn (enemies aren't
 * animated either; their rules still run). The first slice's are drawn as before.
 */
const FRONTIER_DRAW_DISTANCE = 50;
const FRONTIER_ENEMY = new Set(FRONTIER_SPAWNS.map((s) => s.id));
import { GAME_NODES, holdsShield } from '@alloy/session';
import { EmberholdWorld, PROP_SIGHT } from '../world/EmberholdWorld';
import { riverVolume } from '../world/RiverWorld';
import { gearScraps } from '../entities/GearBuild';
import { gentleStorms } from '../entities/StormBlade';
import { orlaDialogue } from './Dialogue';
import { READINGS } from './Readings';
import { BenchMarkStones } from '../world/BenchMarkStones';
import type { RemotePlayer } from '../entities/RemotePlayer';
import { findWorld } from '../net/WorldClient';
import { shakeFor, strikeFeel, struckFeel, type Feel } from '../fx/hitFeel';
import { AccountClient, type ApiError, type CharacterSlot, type CharacterSummary } from '../net/Accounts';
import { deserialize as parseSave, serialize as encodeSave } from '@alloy/save';
import type { AccountView } from '../ui/Panels';
import { Online, type ActReply } from './Online';
import { TitleSequence } from './TitleSequence';
import { DEFAULT_PLAYER_CHARACTER, PLAYER_CHARACTERS, charactersReady, isPlayerCharacter, playableCharacter, type PlayerCharacterId } from '../entities/models/Characters';

const NAME_KEY = 'alloy-frontier.name.v1';
function loadName(): string {
  try {
    const n = localStorage.getItem(NAME_KEY);
    if (n) return cleanName(n);
  } catch {
    /* storage unavailable */
  }
  return `Smith-${Math.floor(1000 + Math.random() * 9000)}`;
}

const CHARACTER_KEY = 'alloy-frontier.character.v1';
function loadCharacter(): PlayerCharacterId {
  try {
    const c = localStorage.getItem(CHARACTER_KEY);
    // Maria and Exo are set aside for now (14 Dec 2026): someone who chose one is the smith in their place.
    if (isPlayerCharacter(c)) return playableCharacter(c);
  } catch {
    /* storage unavailable */
  }
  return DEFAULT_PLAYER_CHARACTER;
}

/** Level colour against the player's rank: grey (much lower) to red (much higher). */
/** Set an element's text only when it differs (name tags are refreshed every frame). */
function setText(el: HTMLElement, s: string): void {
  if (el.textContent !== s) el.textContent = s;
}

function levelColor(diff: number): string {
  return diff >= 3 ? '#ff5a4a' : diff >= 1 ? '#ffa040' : diff === 0 ? '#ffe27a' : diff >= -2 ? '#8fd88a' : '#a8a8a8';
}

type Interact = 'npc' | 'anvil' | 'bench' | 'node' | 'inspect' | 'search' | 'board' | 'mark' | 'player' | 'pickup' | 'depths' | 'mine';
type Modal = null | 'title' | 'pause' | 'forge' | 'workbench' | 'inventory' | 'merchant' | 'dialog' | 'summary' | 'trade' | 'guild' | 'friends' | 'contracts' | 'player' | 'quests' | 'records' | 'map';

const SETTINGS_KEY = 'alloy-frontier.settings.v1';
const DEFAULT_SETTINGS: Settings = { quality: 'medium', textSize: 'normal', sensitivity: 1, invertY: false, showPerf: false, reducedShake: false, reduceFlashes: false, musicVolume: 0.55, sfxVolume: 0.8 };

/** The settings as they're kept. `picked`: the player picked the graphics preset; otherwise it's automatic (AutoGraphics.ts). */
type Kept = Settings & { picked: boolean };

function loadSettings(): Kept {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const kept = raw ? (JSON.parse(raw) as Partial<Kept>) : {};
    const s = { ...DEFAULT_SETTINGS, ...kept };
    if (!isTextSize(s.textSize)) s.textSize = DEFAULT_SETTINGS.textSize;
    // Until automatic graphics (13 Dec 2026) nothing said whether it was picked: any preset but the default was.
    return { ...s, picked: kept.picked ?? s.quality !== DEFAULT_SETTINGS.quality };
  } catch {
    return { ...DEFAULT_SETTINGS, picked: false };
  }
}

/** How far automatic graphics had to go, for the rest of the day (a computer that was only busy starts afresh tomorrow). */
const AUTO_KEY = 'alloy-frontier.graphics.v1';
function autoStep(): number {
  try {
    const a = JSON.parse(localStorage.getItem(AUTO_KEY) ?? 'null') as { step: number; day: string } | null;
    return a?.day === new Date().toDateString() ? a.step : 0;
  } catch {
    return 0;
  }
}
function keepAutoStep(step: number): void {
  try {
    localStorage.setItem(AUTO_KEY, JSON.stringify({ step, day: new Date().toDateString() }));
  } catch {
    /* storage unavailable: it finds its step again next time */
  }
}
const presetFor = (s: Kept, auto: AutoGraphics): Preset => (s.picked ? s.quality : auto.step.preset);
/** A breath between things made while the game is played. */
const rest = (): Promise<void> => new Promise((done) => setTimeout(done, 200));

/** Skinned armour pieces (from WornArmour) under an object: their names end in "(skinned)", as the smith under them's does. */
function countSkinnedArmour(o: THREE.Object3D): number {
  let n = 0;
  o.traverse((c) => ((c as THREE.SkinnedMesh).isSkinnedMesh && c.name.endsWith('(skinned)') && c.name !== 'smith (skinned)' ? n++ : 0));
  return n;
}

/** Debug/cheat hooks: only with ?debug AND on a local machine, never on a hosted build. */
const debugging = (): boolean => new URLSearchParams(location.search).has('debug') && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

/** What's drawn, and on what: made before the rest of the game, while the characters' files are on their way (main.ts). */
export interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  world: EmberholdWorld;
}

export function raiseStage(canvas: HTMLCanvasElement): Stage {
  const quality = presetFor(loadSettings(), new AutoGraphics(autoStep()));
  // No smoothing of the canvas itself: with post-processing only a finished picture is drawn to it, and low has none.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;
  // Checking each new shader for errors makes the browser wait for it to finish compiling: only in debug builds.
  renderer.debug.checkShaderErrors = debugging();
  // Both are part of every lit shader, so they're set before the world asks for any.
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.enabled = quality !== 'low';
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 600);
  // The Emberhold first area (Model Workshop scene): terrain, buildings, scatter, sky, light, fog, fx.
  return { renderer, scene, camera, world: new EmberholdWorld(renderer, scene, camera, quality) };
}

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly input: Input;
  readonly cam: CameraRig;
  readonly perf: PerfMonitor;
  readonly effects: Effects;
  /** Trails, the imbued edge's crackle, the Storm Arc's wind-up: every frame (fx/combatFx.ts). */
  private readonly combatFx: CombatFx;
  readonly activity: ActivityLog;
  private prompts: Prompts | null = null;
  /** Things dropped on the ground (playtest 3 Dec). */
  readonly ground: GroundItems;
  /** The Survey's bench marks out on the paths (docs/bench-marks.md). */
  private readonly stones = new BenchMarkStones();
  /** The title screen and its opening (TitleSequence.ts). */
  private readonly title = new TitleSequence();
  private readonly titleFocus = new THREE.Vector3();
  private readonly sight = new Sight();
  /** Arrows and bolts in flight (playtest 3 Dec). */
  readonly projectiles: Projectiles;
  /** The shield on the arm, thrown and coming back (ShieldThrow.ts). */
  private readonly shieldThrow: ShieldThrow;
  /** Enemies' thrown and cast attacks in flight (docs/ranged-enemies.md). */
  readonly enemyShots: EnemyShotPlay;
  readonly hud: Hud;
  /** Chat and emotes (docs/chat.md). */
  readonly chat: ChatBox;
  /** The emote wheel (hold E), and how long E has been held. */
  private emoteWheel!: EmoteWheel;
  /** Flames on the braziers and the forge's hearth near the camera (fx/Vfx.ts). */
  private hearths!: Hearths;
  private eHeld = 0;
  private eWasHeld = false;
  /** The wheel was put away with E: wait for E to be let go before it can open again. */
  private eWaitRelease = false;
  /** The party list and invites (docs/parties.md). */
  readonly party: PartyFrame;
  /** Trades with other players (docs/trading.md). */
  readonly trade: TradeUI;
  /** Duels (docs/duels.md): the bar and commands, the fighting, the ring on the ground. */
  readonly duel: DuelUi;
  private readonly duelPlay: DuelPlay;
  private readonly duelRing: DuelRing;
  /** The guild window and invites (docs/guilds.md). */
  readonly guild: GuildUI;
  /** Looking for a group (docs/parties.md). */
  private lfg!: Lfg;
  /** Players this one ignores (docs/chat.md). */
  private ignores!: IgnoreList;
  /** Friends (docs/friends.md), and the menu that opens on a player clicked in the world. */
  readonly friends: FriendsUI;
  /** The leaderboard (docs/leaderboard.md). */
  private records!: RecordsUI;
  private playerMenu!: PlayerMenu;
  private readonly kept = browserStore();
  readonly saves = new SaveSystem(this.kept.store);
  world!: EmberholdWorld;
  /** The Foundry Depths (docs/foundry-depths.md). */
  private depths!: DepthsClient;
  private critters!: Critters;
  /** Wheal Orla, the mine everyone shares (docs/mine.md). */
  private mine!: MineClient;
  /** The map of the area (M) and the small map's ground, drawn in spare moments (docs/map.md). */
  private readonly maps = new AreaMaps();
  session!: Session;
  player!: Player;
  enemies: Enemy[] = [];
  npcs: Npc[] = [];
  nodes: ResourceNode[] = [];
  /** The node whose rarity ring is showing: the one you're aiming at. */
  private aimedNode: ResourceNode | null = null;
  private sun!: THREE.DirectionalLight;
  private clock = new THREE.Clock();
  private modal: Modal = 'title';
  private modalEl: HTMLElement | null = null;
  private forgePanel: ForgePanel | null = null;
  /** The workbench, kept only to let go of its 3D stage when it closes. */
  private benchPanel: WorkbenchPanel | null = null;
  private lockTarget: Enemy | null = null;
  private hitstop = 0;
  private zone: Zone = ZONES[0];
  private time = 0;
  private sinceDamage = 99;
  /** Awakened abilities (docs/awakenings.md): seconds left of Hildegicel's bare hilt, and of Herenet's rest. */
  private hiltLeft = 0;
  private herenetRest = 0;
  /** Herenet turned a blow with the Hrofsele pair worn: the next Hildegicel is ready and leaves the blade whole. */
  private freeBlade = false;
  /** The Hildegicel being swung now is that free one. */
  private bladeFree = false;
  /** Seconds left of Embâcle's rest; and the clock for rime drifting off chilled enemies (docs/awakenings.md). */
  private embacleRest = 0;
  private rimeClock = 0;
  private deathTimer = 0;
  private autosaveTimer = 0;
  private gatherTarget: ResourceNode | null = null;
  private deadAt = new Map<string, number>();
  private pauseOpenedAt = 0;
  private lockUnavailable = false;
  /** The player let go of the mouse with Alt (to click a player): not a pause. */
  private cursorFree = false;
  private lastSave = 'Not saved yet this session.';
  settings: Kept = loadSettings();
  /** What the graphics do by themselves while the player hasn't picked a preset. */
  private readonly auto = new AutoGraphics(autoStep());
  /** The graphics preset that's wanted, and the one being drawn (they differ while its shaders are built). */
  get preset(): Preset {
    return presetFor(this.settings, this.auto);
  }
  private drawn: Preset | null = null;
  /** How much of the preset's width and height is wanted (automatic graphics), and how much is drawn. */
  private get scale(): number {
    return this.settings.picked ? 1 : this.auto.step.scale;
  }
  private drawnScale = 1;
  private lastFrameAt = 0;
  /** Music and sound effects (silent until the first click or key press). */
  readonly audio = new GameAudio();
  /** Chooses the music: the area's, battle music in a fight, a boss's own (audio/music.ts). */
  private readonly musicDirector = new MusicDirector();
  /** When the game last asked for the mouse (pointer lock). */
  private lockRequestedAt = 0;
  private readonly ui: HTMLElement;
  readonly debug = debugging();
  private started = false;
  /** Time spent constructing the scene (ms). */
  constructMs = 0;
  /** Resolves when the first frame can be drawn (every shader is built). The loading screen stays up until then. */
  readonly ready: Promise<void>;
  /** Shared-world connection (offline when no world server is reachable). */
  online!: Online;
  playerName = loadName();
  character: PlayerCharacterId = loadCharacter();
  private worldStatusEl!: HTMLElement;
  private lastAvatarPos: Vec2 = { x: 0, z: 0 };
  private avatarSpeed = 0;
  /** World server address (null when playing offline). */
  private worldUrl: string | null = null;
  private accounts: AccountClient | null = null;
  /** The open inventory/merchant panel, re-rendered when the server's character changes. */
  private panel: { render(): void } | null = null;
  /** Bram's shared blueprints left in the world, as the server last said (docs/reputation.md). */
  private shopLeft: { day: number; left: number[] } | null = null;
  /** 'account' = character owned and saved by the server; 'guest' = saved in this browser. */
  mode: 'guest' | 'account' = 'guest';
  private accountView: AccountView = { state: GUESTS_ONLY ? 'guests_only' : 'checking' };
  /** Which of the account's two characters is being played. */
  private slot: CharacterSlot = 1;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, stage: Stage = raiseStage(canvas)) {
    const t0 = performance.now();
    this.ui = uiRoot;
    ({ renderer: this.renderer, scene: this.scene, camera: this.camera, world: this.world } = stage);
    this.depths = new DepthsClient(this.scene, this.world.colliders, this.preset);
    this.critters = new Critters(this.scene);
    this.mine = new MineClient(this.scene, this.preset, !GUESTS_ONLY);
    this.sun = this.world.sun;
    this.input = new Input(canvas);
    this.cam = new CameraRig(this.camera, this.world.colliders);
    this.title.colliders = this.world.colliders;
    this.effects = new Effects(this.scene, { camera: this.camera, lights: this.world.lightPool });
    this.effects.sounds = (name, volume) => this.audio.sfx(name, volume);
    this.combatFx = new CombatFx(this.effects);
    Enemy.fx = enemyHooks(this.effects);
    this.ground = new GroundItems(this.scene);
    this.scene.add(this.stones.group);
    this.projectiles = new Projectiles(this.scene, this.effects);
    this.projectiles.localWeapon = () => this.weapon()?.blueprintId;
    // The Portable VFX effects (fx/Vfx.ts), fetched in the background.
    void this.effects.vfx.load();
    this.effects.nova.warm(...NOVA_WARM);
    this.effects.vfx.warm(...ORBIT_WARM);
    this.hearths = new Hearths(this.effects.vfx, this.world.fires);
    this.shieldThrow = new ShieldThrow({ scene: this.scene, effects: this.effects, enemies: () => this.enemies, body: () => this.player.body.root, hand: () => this.player.body.lHand.getWorldPosition(new THREE.Vector3()), land: (e, a) => this.landHit(e, a) });
    this.enemyShots = new EnemyShotPlay(this.scene, this.effects, this.world.colliders, {
      enemy: (id) => this.enemies.find((e) => e.id === id),
      targets: () => [
        ...(this.player.combat.alive ? [{ id: 'me', x: this.player.position.x, y: this.player.position.y, z: this.player.position.z }] : []),
        ...[...this.online.remotes.values()].filter((r) => r.alive).map((r) => ({ id: r.id, x: r.position.x, y: r.position.y, z: r.position.z })),
      ],
      hit: (e, a, damage, from) => this.hitLocalPlayer(e, damage, a.heavy, a.id, from),
    });
    this.perf = new PerfMonitor(this.renderer);
    this.hud = new Hud(uiRoot);
    this.maps.start();
    // The activity log (playtest 3 Dec): everything the game tells the player, kept per character. H toggles it.
    this.activity = new ActivityLog();
    uiRoot.append(this.activity.el);
    const show = this.hud.toast.bind(this.hud);
    this.hud.toast = (text, tone, rarity) => (show(text, tone, rarity), this.activity.add(text, tone));
    this.applySettings();

    this.player = new Player(this.world.colliders, null, this.character);
    this.scene.add(this.player.object);
    // The first slice's enemies and the three new paths' (stage 2; the server runs the same list).
    for (const s of [...ENEMY_SPAWNS, ...FRONTIER_SPAWNS, ...MINE_SPAWNS]) this.enemies.push(new Enemy(s, this.world.colliders, this.scene));
    // Some come as rarer ones (enemyRarity.ts). Online, the server's word replaces this roll with the first state it sends.
    for (const e of this.enemies) e.setRarity(this.rollRarity(e));
    this.npcs.push(new Npc(NPCS.orla.id, NPCS.orla.name, NPCS.orla.pos, NPCS.orla.yaw, { kind: 'organic', skin: '#b98468', body: '#5a3a2a', armor: '#3a3430', legs: '#2a2420', boots: '#1e1812', accent: '#ff8a3d', scale: 1.02 }));
    this.npcs.push(new Npc(NPCS.bram.id, NPCS.bram.name, NPCS.bram.pos, NPCS.bram.yaw, { kind: 'organic', skin: '#d0a888', body: '#3a5a4a', armor: '#5a4a3a', legs: '#3a3026', boots: '#241c16', accent: '#45e0ff', scale: 0.98, bulk: 1.15 }));
    this.npcs.push(new Npc(NPCS.ubrella.id, NPCS.ubrella.name, NPCS.ubrella.pos, NPCS.ubrella.yaw, { kind: 'organic', skin: '#c99a78', body: '#8a4a3a', armor: '#3a6a6a', legs: '#7a4a3a', boots: '#3a2a1e', accent: '#e0b060', scale: 0.95 }));
    this.npcs.push(...townsfolk());
    for (const n of this.npcs) this.scene.add(n.object);
    for (const d of GAME_NODES) {
      // Grove trees are drawn with the scenery: the node animates its instance there.
      // Grove trees on the steep hills outside the playable area aren't drawn (nor reachable).
      if (d.instanced && hiddenScenery('ironwood_tree', d.pos.x, d.pos.z)) continue;
      const n = new ResourceNode(d, d.instanced ? this.world.instanceAt('ironwood_tree', d.pos.x, d.pos.z) : null, (what) => this.world.prepare(what));
      this.nodes.push(n);
      this.scene.add(n.object);
    }

    this.online = new Online({
      scene: this.scene,
      enemies: this.enemies,
      localAvatar: () => this.localAvatar(),
      showHitResult: (e, r) => this.showHitResult(e, r),
      hitLocalPlayer: (e, dmg, heavy, attack, from) => this.hitLocalPlayer(e, dmg, heavy, attack, from),
      enemyShots: (list) => this.enemyShots.heard(list),
      creditKill: (e) => this.onEnemyKilled(e),
      remoteSlash: (r, atk) => this.remoteSlash(r, atk),
      toast: (t, tone) => this.hud.toast(t, tone),
      statusChanged: () => this.updateWorldStatus(),
      authorityChanged: (online) => {
        // Going offline: the browser takes the enemies back, fresh.
        if (!online) for (const e of this.enemies) e.respawn();
        if (!online) this.ground.clearServer();
        this.lockTarget = null;
      },
      // Playtest 3 Dec: what's on the ground, and another player's details.
      drops: (list) => this.ground.setServer(list),
      inspected: (id, view) => this.inspecting?.id === id && this.inspecting.setView(view),
      kicked: (reason) => this.endSession(reason),
      character: (data, events) => this.characterUpdate(data, events),
      // Raiders (AF-011): the server adds and removes them.
      spawnEnemy: (s) => this.enemies.push(new Enemy({ id: s.id, type: s.type as EnemySpawn['type'], pos: { x: s.x, z: s.z }, yaw: s.yaw }, this.world.colliders, this.scene)),
      despawnEnemy: (id) => {
        const i = this.enemies.findIndex((e) => e.id === id);
        if (i < 0) return;
        if (this.lockTarget === this.enemies[i]) this.lockTarget = null;
        this.enemies.splice(i, 1)[0].dispose(this.scene);
        // Its name and bar go too. Labels are only moved or hidden for enemies in the list, so a left-over one stayed where it
        // was on screen: the Sow's pigs, taken back in or cleared when it fell, seemed to follow the player.
        this.hud.dropLabel(`e:${id}`);
      },
      raid: (r) => this.hud.raid(r),
      depths: (view, at) => this.depthsChanged(view, at),
      place: (id, at) => this.mineMoved(id as PlaceId | null, at),
      shop: (left) => {
        this.shopLeft = left;
        this.session.shopLeft = left;
        if (this.modal === 'merchant') this.panel?.render();
      },
      chat: (m) => this.chat.receive(m),
      chatHistory: (lines) => this.chat.history(lines),
      party: (m) => this.party.receive(m),
      trade: (m) => this.trade.receive(m),
      duel: (m) => (m ? this.duel.receive(m) : this.duel.clear()),
      guild: (m) => this.guild.receive(m),
      friends: (m) => (m ? this.friends.receive(m) : this.friends.reset()),
      lfg: (m) => this.lfg.receive(m),
      ignores: (v) => this.ignores.receive(v),
      records: (v) => this.records.receive(v),
      correctPosition: (x, z) => {
        this.player.spawn(x, z, this.player.yaw);
        this.gatherTarget = null;
        this.player.gathering = 0;
      },
    });
    this.chat = new ChatBox({
      send: (m) => (this.online.online ? (this.online.client!.send(m), true) : false),
      canOpen: () => this.modal === null && this.started,
      // Typing: the character stands still and the mouse is free; closing takes the mouse back.
      opened: () => {
        this.input.clear();
        this.input.enabled = false;
        this.input.exitPointerLock();
      },
      closed: () => {
        this.input.enabled = this.modal === null;
        if (this.modal === null && !this.lockUnavailable) {
          this.lockRequestedAt = performance.now();
          this.input.requestPointerLock();
        }
      },
      myId: () => this.online.myId,
      names: () => [...this.online.remotes.values()].map((r) => r.name),
      accounts: !GUESTS_ONLY,
      command: (cmd, arg) => this.party.command(cmd, arg) || this.lfg.command(cmd, arg) || this.ignores.command(cmd, arg) || this.trade.command(cmd, arg) || this.duel.command(cmd, arg) || this.guild.command(cmd, arg) || this.friends.command(cmd, arg) || this.records.command(cmd),
      people: {
        list: () => [...this.online.remotes.values()].map((r) => ({ id: r.id, name: r.name, dist: r.state ? Math.hypot(r.position.x - this.player.position.x, r.position.z - this.player.position.z) : null, inParty: this.party.has(r.id) })),
        can: () => ({
          party: !this.party.party || this.party.party.leader === this.online.myId,
          trade: !!this.accounts?.username,
          guild: !!this.guild.guild && this.guild.guild.rank !== 'member',
          accounts: !GUESTS_ONLY,
        }),
        isFriend: (name) => this.friends.isFriend(name),
        isIgnored: (name) => this.ignores.has(name),
        section: () => (this.online.online ? this.lfg.section() : null),
      },
    });
    this.chat.onSystem = (text) => this.activity.add(text, 'info');
    // The key that answers a question is used up: N declining an invite doesn't open the quest log too.
    const prompts = (this.prompts = new Prompts(() => this.modal === null && this.started && !this.chat.typing, (code) => this.input.consume(code)));
    this.party = new PartyFrame({
      prompts,
      send: (op) => (this.online.online ? (this.online.client!.send({ t: 'party', ...op }), true) : false),
      myId: () => this.online.myId,
      healthOf: (id) => {
        if (id === this.online.myId) return { hp: this.player.combat.health, mhp: this.player.combat.maxHealth };
        const s = this.online.remotes.get(id)?.state;
        return s ? { hp: s.hp, mhp: s.mhp } : null;
      },
      system: (text) => this.chat.system(text),
    });
    this.trade = new TradeUI({
      send: (op) => (this.online.online ? (this.online.client!.send({ t: 'trade', ...op }), true) : false),
      prompts,
      inventory: () => this.session.data.inventory,
      show: (el) => this.setModal('trade', el),
      // Closed by the server (cancelled, declined, finished): never leave the window up (playtest 3 Dec).
      hide: () => (this.modal === 'trade' ? this.closeModal() : this.trade.el.remove()),
      system: (text) => this.chat.system(text),
    });
    this.duelRing = new DuelRing(this.scene);
    this.duel = new DuelUi({
      send: (op) => (this.online.online ? (this.online.client!.send({ t: 'duel', ...op }), true) : false),
      prompts,
      system: (text) => this.chat.system(text),
      hit: (m) => this.duelPlay.shown(m),
      ring: (at) => (at ? this.duelRing.show(at.x, at.z, at.r, at.outside) : this.duelRing.hide()),
    });
    this.duelPlay = new DuelPlay({
      ui: this.duel,
      online: this.online,
      player: this.player,
      camera: this.camera,
      colliders: this.world.colliders,
      effects: this.effects,
      projectiles: this.projectiles,
      hud: this.hud,
      family: () => this.session.weaponFamily,
      feel: (f) => this.feel(f),
      sfx: (n) => this.audio.sfx(n),
    });
    this.ignores = new IgnoreList({
      send: (op) => (this.online.online ? (this.online.client!.send({ t: 'ignore', ...op }), true) : false),
      system: (text) => this.chat.system(text),
    });
    this.lfg = new Lfg({
      send: (op) => (this.online.online ? (this.online.client!.send({ t: 'lfg', ...op }), true) : false),
      myId: () => this.online.myId,
      leader: () => this.party.party?.leader ?? null,
      invite: (name) => void this.party.command('invite', name),
      whisper: (name) => this.chat.actions.whisper(name),
      prompts,
      system: (text) => this.chat.system(text),
    });
    this.guild = new GuildUI({
      send: (op) => (this.online.online ? (this.online.client!.send({ t: 'guild', ...op }), true) : false),
      prompts,
      show: (el) => this.setModal('guild', el),
      hide: () => this.modal === 'guild' && this.closeModal(),
      isOpen: () => this.modal === 'guild',
      system: (text) => this.chat.system(text),
    });
    this.friends = new FriendsUI({
      send: (op) => (this.online.online ? (this.online.client!.send({ t: 'friend', ...op }), true) : false),
      prompts,
      show: (el) => this.setModal('friends', el),
      hide: () => this.modal === 'friends' && this.closeModal(),
      isOpen: () => this.modal === 'friends',
      system: (text) => this.chat.system(text),
      whisper: (name) => this.chat.actions.whisper(name),
    });
    this.records = new RecordsUI({
      ask: () => (this.online.online ? (this.online.client!.send({ t: 'records' }), true) : false),
      show: (el) => this.setModal('records', el),
      hide: () => this.modal === 'records' && this.closeModal(),
      isOpen: () => this.modal === 'records',
      signedIn: () => this.mode === 'account' && !!this.accounts?.username,
      accounts: !GUESTS_ONLY,
    });
    this.playerMenu = new PlayerMenu(this.chat.actions);
    uiRoot.append(this.chat.el, this.party.el, this.playerMenu.el, this.duel.el);
    this.emoteWheel = new EmoteWheel({
      play: (id) => this.chat.playEmote(id),
      // The cursor freed to point at a slot (as Alt frees it: no pause), and the mouse taken back after.
      opened: () => {
        if (!this.input.pointerLocked) return;
        this.cursorFree = true;
        this.input.exitPointerLock();
      },
      closed: () => {
        if (!this.cursorFree || this.lockUnavailable || this.modal !== null) return;
        this.lockRequestedAt = performance.now();
        this.input.requestPointerLock();
      },
    });
    uiRoot.append(this.emoteWheel.el);
    this.worldStatusEl = h('div', { class: 'world-status', 'data-testid': 'world-status' });
    uiRoot.append(this.worldStatusEl);

    window.addEventListener('resize', () => this.resize());
    // Browsers allow sound only after a user gesture: start the audio on the first one.
    // `?noaudio` keeps the game silent (automated tests on slow machines).
    const unlockAudio = () => !new URLSearchParams(location.search).has('noaudio') && this.audio.unlock();
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio);
    this.resize();
    canvas.addEventListener('mousedown', (e) => {
      // The mouse is free (Alt, or no mouse lock here): a click on another player opens the player menu.
      if (this.modal === null && !this.input.pointerLocked && e.button === 0) {
        const p = this.personAt(e);
        if (p) {
          this.input.consume('Mouse0');
          return this.playerMenu.open(p, e.clientX, e.clientY);
        }
      }
      if (this.modal === null && !this.input.pointerLocked && !this.lockUnavailable) {
        this.input.consume('Mouse0');
        this.lockRequestedAt = performance.now();
        this.input.requestPointerLock();
      }
    });
    canvas.addEventListener('mousemove', (e) => {
      if (!this.input.pointerLocked) canvas.style.cursor = this.modal === null && this.personAt(e) ? 'pointer' : '';
    });
    // A refusal only means "no mouse lock here" (automation, some iframes) if a lock was never granted. Once one
    // was, refusals are momentary (Chrome refuses a re-lock for about a second after Esc, e.g. closing a menu): giving
    // up for good left the mouse free and the camera stuck until a refresh. The next click asks again.
    document.addEventListener('pointerlockerror', () => {
      if (!this.input.lockWorked) this.lockUnavailable = true;
    });
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement) this.cursorFree = false;
      // Losing the mouse while playing means the player pressed Esc: pause. But right after the
      // game grabs the mouse (e.g. closing a menu with Esc), the browser's own Esc handling can
      // release it again: that isn't a pause request.
      if (!document.pointerLockElement && this.modal === null && this.started && !this.chat.typing && !this.cursorFree && performance.now() - this.lockRequestedAt > 600) this.openPause();
    });
    window.addEventListener('beforeunload', () => {
      if (this.started && this.session) this.save('exit');
    });

    // Bootstrap with a fresh session behind the title screen.
    this.loadSession(newSessionData(Date.now()));
    this.showTitle();
    // Every lamp lights through the pool (the Depths' and the way down's too), and every shader compiles now.
    this.world.lightPool.adoptAll(this.scene);
    // Drawing starts once they're built: the first frame would wait for each of them in turn.
    this.ready = this.prewarm()
      .catch((e: unknown) => console.warn('Could not build the shaders ahead of time', e))
      .then(() => this.renderer.setAnimationLoop(() => this.frame()));
    void this.ready.then(() => this.buildLooks());
    this.constructMs = performance.now() - t0;
    this.exposeDebug();
    this.updateWorldStatus();
    void this.joinWorld();
  }

  // ---------------- Shared world ----------------
  /** Find the world server and join it automatically (no codes or addresses). */
  private async joinWorld(): Promise<void> {
    this.online.message = 'Looking for the world…';
    this.updateWorldStatus();
    const url = await findWorld({
      // The hosted world sleeps when no one has played for a while (docs/waking.md).
      waking: (since) => {
        this.online.message = GUESTS_ONLY ? 'Playing on your own until the shared world wakes up' : 'Waking the world…';
        this.updateWorldStatus();
        this.setAccountView({ state: 'waking', since });
      },
      canReload: () => !this.started,
    });
    this.worldUrl = url;
    if (!url) {
      this.online.message = 'Offline: no world server reachable';
      this.updateWorldStatus();
      this.setAccountView({ state: 'unavailable' });
      return;
    }
    this.online.message = 'Ready to join the world';
    this.updateWorldStatus();
    // The contest copy has no accounts to look for (edition.ts).
    if (!GUESTS_ONLY) {
      this.accounts = new AccountClient(url.replace(/^ws/, 'http').replace(/\/world$/, '/'));
      const st = await this.accounts.check();
      if (st === 'signed_in') await this.afterSignIn();
      else this.setAccountView({ state: st });
    }
    // Already playing (e.g. a guest who started before the check finished): join now.
    if (this.started && !this.online.client) this.connectWorld();
  }

  /** Join the shared world as the current account or guest. */
  private connectWorld(): void {
    if (!this.worldUrl) return;
    // The chat log is kept across a reload for the same character (docs/chat.md, "History").
    this.chat.useLog(this.mode === 'account' && this.accounts?.username ? `${this.accounts.username}#${this.slot}` : 'guest');
    if (this.mode === 'account' && this.accounts?.username) this.online.connect(this.worldUrl, this.characterName, this.accounts.token, this.slot);
    else this.online.connect(this.worldUrl, this.playerName);
  }

  private setAccountView(v: AccountView): void {
    if (GUESTS_ONLY) return;
    this.accountView = v;
    if (this.modal === 'title') this.showTitle();
  }

  private async afterSignIn(notice?: string): Promise<void> {
    let slots: CharacterSummary[];
    try {
      slots = await this.accounts!.listCharacters();
    } catch (e) {
      this.setAccountView({ state: 'signed_out', error: (e as ApiError).message });
      return;
    }
    const guestSave = this.saves.hasSave() && this.saves.load().ok;
    this.setAccountView({ state: 'signed_in', username: this.accounts!.username!, slots, canImport: guestSave && slots.some((s) => !s.exists), notice });
  }

  /** Play the character in a slot (title screen). */
  private async playSlot(slot: CharacterSlot): Promise<void> {
    if (!this.accounts || this.accountView.state !== 'signed_in') return;
    const view = this.accountView;
    this.setAccountView({ ...view, busy: true, error: undefined, notice: undefined });
    try {
      const raw = await this.accounts.loadSave(slot);
      const r = raw ? parseSave(raw) : null;
      if (!r || !r.ok) {
        this.setAccountView({ ...view, busy: false, error: `Character ${slot} could not be loaded${r && !r.ok ? `: ${r.reason}` : ''}.` });
        return;
      }
      this.slot = slot;
      this.startPlaying(r.data, 'account', 'continue');
    } catch (e) {
      this.setAccountView({ ...view, busy: false, error: (e as ApiError).message });
    }
  }

  /** Name a character made before names existed (title screen). */
  private async nameSlot(slot: CharacterSlot, name: string): Promise<void> {
    if (!this.accounts || this.accountView.state !== 'signed_in') return;
    const view = this.accountView;
    this.setAccountView({ ...view, busy: true, error: undefined, notice: undefined });
    try {
      await this.accounts.nameCharacter(slot, name);
    } catch (e) {
      this.setAccountView({ ...view, busy: false, error: (e as ApiError).message });
      return;
    }
    await this.afterSignIn(`Character ${slot} is now called ${name}.`);
  }

  /** The name of the character being played (other players see it). */
  get characterName(): string {
    return this.session.data.name ?? (this.mode === 'account' ? (this.accounts?.username ?? 'Character') : this.playerName || 'Character');
  }

  /** Delete the character in a slot (after the title screen's typed confirmation). */
  private async deleteSlot(slot: CharacterSlot): Promise<void> {
    if (!this.accounts || this.accountView.state !== 'signed_in') return;
    const view = this.accountView;
    this.setAccountView({ ...view, busy: true, error: undefined, notice: undefined });
    try {
      await this.accounts.deleteCharacter(slot);
    } catch (e) {
      this.setAccountView({ ...view, busy: false, error: (e as ApiError).message });
      return;
    }
    await this.afterSignIn(`Character ${slot} was deleted.`);
  }

  private async accountAction(kind: 'login' | 'register', username: string, password: string): Promise<void> {
    if (!this.accounts) return;
    this.setAccountView({ state: 'signed_out', busy: true });
    try {
      if (kind === 'login') await this.accounts.login(username, password);
      else await this.accounts.register(username, password);
      await this.afterSignIn();
    } catch (e) {
      this.setAccountView({ state: 'signed_out', error: (e as ApiError).message });
    }
  }

  private async signOut(): Promise<void> {
    await this.accounts?.logout();
    this.slot = 1;
    this.setAccountView({ state: 'signed_out' });
  }

  /** Start playing a character (from the title screen). */
  private startPlaying(data: SessionData, mode: 'guest' | 'account', banner: 'new' | 'continue'): void {
    this.mode = mode;
    this.loadSession(data);
    this.started = true;
    this.title.played();
    this.hud.setRanged(rangedOf(this.session.weaponFamily));
    // Each character's own activity log (kept in this browser), by account and name.
    this.activity.setOwner(`${mode === 'account' ? `${this.accounts?.username ?? ''}:${this.slot}` : 'guest'}:${this.characterName}`);
    this.closeModal();
    this.hud.zoneBanner(banner === 'new' ? ZONES[0] : this.zone);
    if (banner === 'new') {
      this.hud.toast('Find Master Smith Orla at the forge (the orange marker on the small map; M opens the map).', 'info');
      this.hud.toast('Click the view to capture the mouse. Esc for menu and controls.', 'info');
    }
    this.connectWorld();
  }

  // ---------------- Character changes ----------------
  /**
   * Every change to the character goes through here. Signed in: the server decides and
   * sends back the character. Guest: the same rules run in this browser.
   */
  async act(a: CharAction): Promise<ActReply> {
    if (this.mode === 'account') {
      const r = await this.online.act(a);
      if (!r.ok && r.message) this.hud.toast(r.message, 'warn');
      return r;
    }
    const r = applyAction(this.session, a, { pos: this.player.pos2, y: this.player.position.y, drops: this.ground.local, who: this.characterName, yaw: this.player.yaw });
    if (a.k === 'drop' || a.k === 'dropMat' || a.k === 'pickup') this.ground.sync();
    // Refusals from the rules themselves were already shown as toasts by the session.
    if (!r.ok && !r.events.some((e) => e.type === 'toast' && e.tone === 'warn')) this.hud.toast(r.message, 'warn');
    return r.ok ? { ok: true, item: r.item, ...(r.mishap ? { mishap: r.mishap } : {}) } : { ok: false, error: r.error, message: r.message };
  }

  /** The server's copy of our character (signed in): adopt it and show what happened. */
  private characterUpdate(data: SessionData, events: SessionEvent[]): void {
    if (this.mode !== 'account') return;
    ensureNodes(data);
    const before = this.session.equipped()?.itemId ?? null;
    this.session.data = data;
    for (const e of events) this.session.notify(e);
    if ((this.session.equipped()?.itemId ?? null) !== before) this.player.setWeapon(this.session.equipped());
    this.applyCharacterStats();
    this.forgePanel?.render();
    this.panel?.render();
  }

  /** Leave play and return to the title screen with a reason (no further saves from here). */
  private endSession(reason: string): void {
    this.online.disconnect();
    if (this.mine.inside) this.mineMoved(null, this.mine.way!); // the title shows the world above
    this.started = false;
    this.modal = null;
    if (this.accounts?.username) {
      void this.afterSignIn().then(() => {
        if (this.accountView.state === 'signed_in') this.setAccountView({ ...this.accountView, error: reason });
      });
    } else this.setAccountView({ state: 'signed_out', error: reason });
    this.showTitle();
  }

  setPlayerName(raw: string): void {
    const n = cleanName(raw);
    try {
      localStorage.setItem(NAME_KEY, n);
    } catch {
      /* storage unavailable */
    }
    if (n === this.playerName) return;
    this.playerName = n;
    // A guest's character carries the guest name.
    if (this.mode === 'guest' && this.started) this.session.data.name = n;
    // Re-introduce ourselves under the new name (guests only; account characters have their own).
    if (this.mode === 'guest' && this.started && this.online.client) this.online.connect(this.online.client.url, n);
  }

  /** Pick the player character (title screen). Persists per browser; others see it online. */
  setCharacter(choice: PlayerCharacterId): void {
    const id = playableCharacter(choice);
    this.character = id;
    try {
      localStorage.setItem(CHARACTER_KEY, id);
    } catch {
      /* storage unavailable */
    }
    this.player.setCharacter(id);
  }

  private updateWorldStatus(): void {
    const o = this.online;
    const others = [...o.remotes.values()].map((r) => r.name);
    let text: string;
    let cls: string;
    if (o.online) {
      cls = 'on';
      text = others.length ? `Online · ${others.length + 1} players: you, ${others.slice(0, 4).join(', ')}${others.length > 4 ? '…' : ''}` : 'Online · no one else here right now';
    } else if (o.status === 'connecting') {
      cls = 'wait';
      text = o.message;
    } else {
      cls = 'off';
      text = o.message;
    }
    this.worldStatusEl.className = `world-status ${cls}`;
    this.worldStatusEl.textContent = text;
    this.worldStatusEl.title = o.online ? `Playing as ${this.started ? this.characterName : this.playerName}` : '';
  }

  private localAvatar(): AvatarState {
    const c = this.player.combat;
    const p = this.player;
    const ph = !c.alive ? 'dead' : p.gathering > 0 ? 'gather' : c.phase !== 'idle' ? c.phase : c.blocking ? 'block' : !p.grounded ? 'air' : 'idle';
    const dur = c.phase === 'windup' ? c.durations.windup : c.phase === 'active' ? c.durations.active : c.phase === 'recovery' ? c.durations.recovery : c.phase === 'dodge' ? DODGE.duration : 1;
    const w = this.weapon();
    const r = (v: number, k = 100) => Math.round(v * k) / k;
    return {
      x: r(p.position.x),
      y: r(p.position.y),
      z: r(p.position.z),
      yaw: r(p.yaw, 1000),
      spd: r(Math.min(this.avatarSpeed, 60), 10),
      ph,
      atk: c.attack?.id ?? null,
      pr: r(Math.min(1, c.t / Math.max(0.01, dur))),
      hp: Math.round(c.health),
      mhp: c.maxHealth,
      // lk: the look of a weapon other players can't draw from its id: a found one, or one made of other materials.
      wpn: w ? { bp: w.blueprintId, spec: w.forge.specialization, imb: w.result.imbuements.includes('storm_arc'), rar: w.result.rarity, ...(sentLook(w) ? { lk: sentLook(w) } : {}) } : null,
      mdl: this.character,
      gr: this.wornGear(),
      ...(this.wornArmour().length ? { ar: this.wornArmour() } : {}),
      ...(shownTitle(this.session.data.progression) ? { ttl: shownTitle(this.session.data.progression)!.id } : {}),
      // What's awake on us, for others to see (docs/awakenings.md); the server counts a signed-in player's for itself.
      ...(this.awakeNow().length ? { aw: this.awakeNow() } : {}),
    };
  }

  /** The awakened abilities on what we have on: the weapon's (G), then the worn ones. */
  private awakeNow(): string[] {
    const key = keyAwakeningOf(this.weapon());
    return [...(key ? [key] : []), ...wornAwakenings(this.session.gear().map((g) => g.item))];
  }

  /** Other players within `r` metres (for giving scrolls). */
  private playersNear(r: number): { id: string; name: string }[] {
    const me = this.player.pos2;
    return [...this.online.remotes.values()].filter((o) => o.state && Math.hypot(o.position.x - me.x, o.position.z - me.z) <= r).map((o) => ({ id: o.id, name: o.name }));
  }

  /** The blades in view this frame: trails, an imbued edge's crackle, the Storm Arc's wind-up (fx/combatFx.ts). */
  private stepCombatFx(dt: number): void {
    const c = this.player.combat;
    const w = this.weapon();
    const d = c.durations;
    const k = c.phase === 'windup' ? c.t / Math.max(0.01, d.windup) : c.phase === 'active' ? c.t / Math.max(0.01, d.active) : c.phase === 'recovery' ? c.t / Math.max(0.01, d.recovery) : 0;
    this.combatFx.step(dt, { key: 'me', sword: this.player.sword, attack: c.alive ? c.attack : null, phase: c.phase, k, imbued: !!w?.result.imbuements.includes('storm_arc'), at: this.player.position, windup: d.windup });
    for (const r of this.online.remotes.values()) {
      const s = r.state;
      if (!s) continue;
      const atk = s.atk ? (ATTACKS as Record<string, AttackDefinition | undefined>)[s.atk] ?? null : null;
      this.combatFx.step(dt, { key: r.id, sword: r.blade, attack: atk, phase: s.ph, k: Math.max(0, Math.min(1, s.pr)), imbued: !!s.wpn?.imb, at: r.position, windup: atk?.windup ?? 0.25 });
    }
    this.combatFx.endFrame();
  }

  private remoteSlash(r: RemotePlayer, atk: string): void {
    const a = (ATTACKS as Record<string, (typeof ATTACKS)[keyof typeof ATTACKS] | undefined>)[atk];
    if (!a || dist2(r.pos2, this.player.pos2) > 60) return;
    if (a.id === 'storm_arc') {
      const base = new THREE.Vector3();
      const tip = new THREE.Vector3();
      bladeEnds(r.blade, base, tip);
      stormDischarge(this.effects, r.position, tip, a.range, true);
      return;
    }
    if (a.id === 'debacle') return debacleLane(this.effects, r.position, r.yaw, a.range, true);
    if (isSkill(a.id)) skillEffect(this.effects, a, r.position, r.yaw);
    if (a.projectile) {
      // Their arrow or bolt, for show: at whatever is in front of them in reach, or straight ahead.
      const dir = new THREE.Vector3(Math.sin(r.yaw), 0, Math.cos(r.yaw));
      const from = r.shotFrom() ?? r.position.clone().addScaledVector(dir, 0.5).setY(r.position.y + SHOT_HEIGHT);
      const near = this.enemies.filter((e) => e.brain.alive && inArc(r.pos2, r.yaw, e.pos2, a.range, a.arcDeg, e.def.radius)).sort((x, y) => dist2(x.pos2, r.pos2) - dist2(y.pos2, r.pos2))[0];
      const aimAt = near ? () => (near.brain.alive ? near.position.clone().setY(near.position.y + AIM_HEIGHT * near.def.scale) : null) : null;
      this.projectiles.launch(a.projectile.kind, from, dir, a.projectile.speed, a.range, aimAt, null, r.state?.wpn?.imb ? '#7ff0ff' : '#c9a2ff', a.id, { weapon: r.state?.wpn?.bp });
      return;
    }
    // A plain swing: its trail follows the blade (stepCombatFx).
  }

  /** The server's verdict on one of our hits. */
  private showHitResult(e: Enemy, r: HitVerdict): void {
    if (r.ignored) return;
    this.audio.sfx(r.guarded ? 'guarded' : r.crit ? 'crit' : 'hit');
    // The freeze played on impact; the server's word on a crit or a kill adds a jolt.
    if (r.killed || r.crit) this.cam.addShake(shakeFor(r.killed ? 0.08 : 0.04, this.settings.reducedShake));
    const sp = this.hud.project(this.camera, e.position, 2 * e.def.scale, window.innerWidth, window.innerHeight);
    if (sp.visible) {
      this.hud.damageNumber(sp.x + (Math.random() - 0.5) * 30, sp.y, `${Math.round(r.damage)}${r.crit ? '!' : ''}`, r.crit ? 'crit' : '');
      if (r.guardBroken) this.hud.damageNumber(sp.x, sp.y - 24, 'GUARD BROKEN', 'info');
      else if (r.guarded) this.hud.damageNumber(sp.x, sp.y - 24, 'GUARDED — use Guardbreaker (R)', 'info');
      else if (r.staggered) this.hud.damageNumber(sp.x, sp.y - 24, 'STAGGERED', 'info');
      else this.typeHint(sp, resistanceMultiplier(e.def.resist, weaponDamageType(this.session)));
    }
    // Signed in, the server grants weapon and attribute XP for the hits it accepts.
    if (this.mode !== 'account') rewardHit(this.session, e.spawn.type, r.damage, this.player.combat.attack?.id ?? 'light1', r.crit);
  }

  // ---------------- Setup ----------------
  applySettings(): void {
    this.audio.setVolumes(this.settings.musicVolume, this.settings.sfxVolume);
    setTextSize(this.settings.textSize);
    if (this.drawn === null) this.usePreset(this.preset);
    else if (this.preset !== this.drawn) void this.changePreset(this.preset);
    else if (this.scale !== this.drawnScale) this.resize();
    if (this.effects) this.effects.reduceFlashes = this.settings.reduceFlashes;
    gentleStorms(this.settings.reduceFlashes);
    this.cam.settings = { sensitivity: this.settings.sensitivity, invertY: this.settings.invertY };
    this.hud.perf.style.display = this.settings.showPerf ? 'block' : 'none';
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    } catch {
      /* ignore */
    }
  }

  /** The preset whose shaders are being built, over a second or two of play. */
  private rehearsing: Preset | null = null;

  /** Change to another preset. Its shaders are built first, while this one is still drawn. */
  private async changePreset(q: Preset): Promise<void> {
    if (this.rehearsing === q) return; // (every other setting the player changes meanwhile asks again)
    this.rehearsing = q;
    try {
      await this.world.rehearse(q);
    } finally {
      if (this.rehearsing === q) this.rehearsing = null;
    }
    if (q !== this.preset || q === this.drawn) return;
    this.usePreset(q);
    await this.buildGearLooks();
  }

  /** Draw with a preset: its lamps and shadows, its grass and post-processing, and how far one sees. */
  private usePreset(q: Preset): void {
    this.drawn = q;
    this.renderer.shadowMap.enabled = q !== 'low';
    const size = q === 'high' ? 2048 : 1024;
    if (this.sun && this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m) m.needsUpdate = true;
    });
    this.world?.setQuality(q);
    this.effects?.setQuality(q);
    this.camera.far = q === 'low' ? 200 : 600;
    this.resize();
  }

  private resize(): void {
    const w = window.innerWidth;
    const hgt = window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    // (A new preset's share of the picture comes with the preset.)
    if (this.drawn === this.preset) this.drawnScale = this.scale;
    const full = this.drawn === 'low' ? Math.min(dpr, 1) * 0.75 : this.drawn === 'medium' ? Math.min(dpr, 1.25) : Math.min(dpr, 2);
    this.renderer.setPixelRatio(full * this.drawnScale);
    this.renderer.setSize(w, hgt, false);
    this.camera.aspect = w / hgt;
    this.camera.updateProjectionMatrix();
    this.world?.setSize(w, hgt, this.drawnScale);
  }

  /** Automatic graphics: while the game is played and the player hasn't picked a preset, a step simpler if it's slow. */
  private easeGraphics(now: number): void {
    const seconds = (now - this.lastFrameAt) / 1000;
    this.lastFrameAt = now;
    if (this.settings.picked) return;
    if (!this.started || this.modal !== null || this.preset !== this.drawn) return this.auto.pause();
    if (!this.auto.frame(seconds)) return;
    keepAutoStep(this.auto.index);
    this.applySettings();
  }

  // ---------------- Session ----------------
  loadSession(data: SessionData): void {
    this.session = new Session(data);
    this.session.shopLeft = this.shopLeft;
    this.session.on((e) => {
      switch (e.type) {
        case 'toast':
          this.hud.toast(e.text, e.tone, e.rarity);
          break;
        case 'log':
          this.activity.add(e.text, 'info');
          break;
        case 'equip':
          this.player.setWeapon(e.item);
          this.hud.setRanged(rangedOf(this.session.weaponFamily));
          break;
        case 'skill_learned': {
          const sk = SKILLS[e.skill];
          const key = sk ? this.session.skillBarOf(sk.family).indexOf(e.skill) : -1;
          this.hud.toast(`New skill: ${sk?.name ?? e.skill}${key >= 0 ? ` · key ${key + 1}` : ' · assign it in I → Skills'}`, 'good');
          this.audio.sfx('levelUp');
          this.panel?.render();
          break;
        }
        case 'skillbar':
          this.panel?.render();
          break;
        case 'searched': {
          const c = CONTAINERS.find((x) => x.id === e.id);
          this.audio.sfx(c?.kind === 'barrel' ? 'rummage' : 'chest');
          if (e.found) {
            this.audio.sfx('coin', 0.7);
            if (c) this.effects.sparks(new THREE.Vector3(c.pos.x, terrainHeight(c.pos.x, c.pos.z) + c.floor + 0.6, c.pos.z), '#ffd27a', 14, 1.4);
          }
          this.panel?.render();
          break;
        }
        case 'consumed': {
          // Health and stamina are the browser's; the rules decided the amounts.
          const c = this.player.combat;
          if (e.heal > 0 && c.alive) c.health = Math.min(c.maxHealth, c.health + e.heal);
          if (e.stamina > 0) c.stamina.current = Math.min(c.stamina.max, c.stamina.current + e.stamina);
          this.audio.sfx('drink');
          this.effects.ring(this.player.position, e.heal > 0 ? '#7fd28a' : '#d9b44a', 1.8, 0.6);
          if (e.heal > 0) this.effects.nova.play('renew', new THREE.Vector3(0, 1, 0), { size: 2.2, seconds: 2 }, this.player.object);
          this.effects.sparks(this.player.position.clone().add(new THREE.Vector3(0, 1.2, 0)), e.heal > 0 ? '#7fd28a' : '#ffd27a', 14, 1.5);
          this.hud.toast([e.heal > 0 ? `+${e.heal} health` : '', e.stamina > 0 ? `+${e.stamina} stamina` : ''].filter(Boolean).join(' · '), 'good');
          this.applyCharacterStats();
          this.panel?.render();
          break;
        }
        case 'progress':
          if (e.levels > 0) {
            this.audio.sfx('levelUp');
            this.effects.ring(this.player.position, '#ffd27a', 2.4, 0.8);
            this.effects.nova.play('ascend', new THREE.Vector3(0, 1.1, 0), { size: 3 }, this.player.object);
          }
          if (e.kind === 'weapon') {
            const f = e.family ?? 'longsword';
            const now = this.session.masteryOf(f);
            this.hud.toast(`${WEAPON_FAMILIES[f].name} mastery ${now} (+${e.levels})`, 'good');
          }
          if (e.kind === 'smith') this.hud.toast(`Blacksmithing mastery ${this.session.smithMastery}`, 'good');
          if (e.kind === 'proficiency' && e.proficiency) this.hud.toast(`${PROFICIENCY_NAMES[e.proficiency]} ${this.session.data.progression.professions[e.proficiency]?.level ?? 1}`, 'good');
          if (e.kind === 'adventurer') this.hud.toast(`Adventurer rank ${this.session.data.progression.adventurer.rank} · +${STAT_POINTS_PER_RANK * e.levels} stat points (O)`, 'good');
          if (e.kind === 'attribute' && e.attr) {
            this.hud.toast(`${ATTRIBUTES[e.attr].name} ${this.session.attributes[e.attr].level}`, 'good');
            this.applyCharacterStats();
          }
          break;
        case 'quest_step':
          this.hud.toast(`✓ ${e.title}${e.next ? ` → ${e.next}` : ''}`, 'good', e.tier);
          this.save('quest');
          break;
        case 'quest_complete':
          if (e.name) this.hud.toast(`Quest complete: ${e.name}`, 'good', e.tier);
          this.save('quest-complete');
          break;
        case 'inventory':
          this.forgePanel?.render();
          this.player.setGear(wornFromNet(this.wornGear(), this.wornArmour()));
          break;
        case 'stats':
          this.applyCharacterStats();
          this.panel?.render();
          break;
      }
    });
    const p = data.player;
    // Nobody starts under the world (the Depths' copies and the mine's levels are reached by their ways down): a save made
    // there starts at the way down above.
    const under = placeAt(p);
    // Nor in the river's deep middle (a save from before the river ran there): on its bank.
    const start = under ? surfaceExit(under) : { ...p, ...outOfRiver(p) };
    // The game before this one may have been left down there.
    if (this.mine.inside) this.mineMoved(null, start);
    if (this.depths.inside) this.depthsChanged(null, start);
    this.player.spawn(start.x, start.z, start.yaw);
    this.applyCharacterStats();
    this.player.combat.revive();
    this.player.combat.health = Math.max(1, Math.min(this.player.combat.maxHealth, p.health));
    this.player.setWeapon(this.session.equipped());
    this.cam.snapBehind(p.yaw);
    this.deadAt.clear();
    // Online, enemies belong to the shared world; only offline play restores them from the save.
    for (const e of this.online?.online ? [] : this.enemies) {
      e.respawn();
      if (e.def.kind === 'elite' && data.world.wardenDefeated) {
        e.brain.receiveHit({ damage: 1e9, stagger: 0, guardBreak: false });
        e.object.visible = false;
        e.deadTime = 99;
      }
    }
    ensureNodes(data);
    this.lockTarget = null;
    this.zone = zoneAt(this.player.pos2);
  }

  save(reason: string): void {
    if (!this.started) return;
    const d = this.session.data;
    d.player = { x: this.player.position.x, z: this.player.position.z, yaw: this.player.yaw, health: this.player.combat.alive ? this.player.combat.health : this.player.combat.maxHealth };
    if (this.mode === 'account') {
      this.lastSave = this.online.online ? 'Your character is saved by the server as you play.' : 'Not connected: changes are paused until you reconnect.';
      return;
    }
    const r = this.saves.save(d);
    this.lastSave = r.ok ? `Saved in this browser (${reason}) at ${new Date().toLocaleTimeString()} · ${(r.bytes / 1024).toFixed(1)} KB` : `Save failed: ${r.error}`;
    if (!r.ok) this.hud.toast(this.lastSave, 'warn');
  }

  // ---------------- Modals ----------------
  private setModal(m: Modal, el: HTMLElement | null): void {
    this.modalEl?.remove();
    if (m !== null && m !== 'title' && m !== this.modal) this.audio.sfx('uiOpen');
    else if (m === null && this.modal !== null && this.modal !== 'title') this.audio.sfx('uiClose');
    // Out of the forge with a first weapon: how to use it.
    if (this.modal === 'forge' && m === null && this.session.step()?.id === 'first_blood') this.fightingKeys();
    // Leaving the trade window (Esc, another menu) cancels the trade.
    if (this.modal === 'trade' && m !== 'trade') this.trade.closedByPlayer();
    if (this.modal === 'player' && m !== 'player') {
      this.inspecting?.dispose();
      this.inspecting = null;
    }
    this.modal = m;
    this.modalEl = el;
    if (m !== null) this.chat?.close();
    if (m !== null) this.activity?.close(); // it would draw over the window, and H doesn't work there
    // A full screen (the forge, the workbench...) covers the party frame's corner: hide it while one is open.
    for (const x of [this.party, this.chat]) x?.el.classList.toggle('under-modal', m !== null && m !== 'title');
    // The forge and the workbench hold a 3D stage: release it when they close or open anew (before the new one is kept).
    if (this.forgePanel && this.forgePanel.el !== el) {
      this.forgePanel.dispose();
      this.forgePanel = null;
    }
    if (this.benchPanel && this.benchPanel.el !== el) {
      this.benchPanel.dispose();
      this.benchPanel = null;
    }
    // The character screens hold a 3D view and a key handler: release them.
    if (this.panel instanceof CharacterWindow) this.panel.dispose();
    this.panel = null;
    if (el) this.ui.append(el);
    this.input.enabled = m === null;
    if (m !== null) {
      this.input.clear();
      this.input.exitPointerLock();
    }
    this.hud.setVisible(m !== 'title');
    // The character screens have their own top bar, and the trade window its own; the world-status pill would sit on it.
    if (this.worldStatusEl) this.worldStatusEl.style.display = m === 'inventory' || m === 'trade' ? 'none' : '';
    if (this.chat) this.chat.el.style.display = m === 'title' || m === 'inventory' ? 'none' : '';
    if (this.party) this.party.el.style.display = m === 'title' || m === 'inventory' ? 'none' : '';
  }

  closeModal(): void {
    this.setModal(null, null);
    if (!this.lockUnavailable) {
      this.lockRequestedAt = performance.now();
      this.input.requestPointerLock();
    }
  }

  private showTitle(): void {
    // The title redraws when the account check finishes. The name box being typed in is moved
    // into the new title as it is (value, caret, focus), so nothing typed meanwhile is lost.
    const typed = this.modal === 'title' ? (this.modalEl?.querySelector('[data-testid="player-name"]') as HTMLInputElement | null) : null;
    const hadFocus = !!typed && document.activeElement === typed;
    if (typed && typed.value.trim() && typed.value !== this.playerName) this.setPlayerName(typed.value);
    queueMicrotask(() => {
      if (!typed) return;
      const box = this.modalEl?.querySelector('[data-testid="player-name"]') as HTMLInputElement | null;
      if (box && box !== typed) {
        box.replaceWith(typed);
        if (hadFocus) typed.focus();
      }
    });
    const has = this.saves.hasSave();
    let loadError: string | undefined;
    if (has) {
      const r = this.saves.load();
      if (!r.ok) loadError = `Saved game could not be loaded: ${r.reason}`;
    }
    this.setModal(
      'title',
      this.title.screen(titleScreen({
        hasSave: has && !loadError,
        lasting: this.kept.lasting,
        loadError,
        onNew: () => this.newGame(),
        onContinue: () => this.continueGame(),
        name: this.playerName,
        onName: (n) => this.setPlayerName(n),
        characters: charactersReady() ? PLAYER_CHARACTERS : [],
        character: this.character,
        onCharacter: (id) => this.setCharacter(id as PlayerCharacterId),
        account: this.accountView,
        onSignIn: (u, p) => void this.accountAction('login', u, p),
        onRegister: (u, p) => void this.accountAction('register', u, p),
        onSignOut: () => void this.signOut(),
        onPlaySlot: (slot) => void this.playSlot(slot),
        onNewSlot: (slot, name) => void this.accountCharacter('new', slot, name),
        onImportSlot: (slot, name) => void this.accountCharacter('import', slot, name),
        onNameSlot: (slot, name) => void this.nameSlot(slot, name),
        onDeleteSlot: (slot) => void this.deleteSlot(slot),
      })),
    );
  }

  /** Start a new account character in an empty slot, or bring this browser's guest character into one. */
  private async accountCharacter(kind: 'new' | 'import', slot: CharacterSlot, name: string): Promise<void> {
    if (!this.accounts || this.accountView.state !== 'signed_in') return;
    const view = this.accountView;
    const local = kind === 'import' ? this.saves.load() : null;
    if (local && !local.ok) return;
    this.setAccountView({ ...view, busy: true, error: undefined });
    try {
      if (kind === 'new') await this.accounts.newCharacter(slot, name);
      else await this.accounts.importCharacter(encodeSave(local!.ok ? local!.data : newSessionData(Date.now()), Date.now()), slot, name);
    } catch (e) {
      this.setAccountView({ ...view, busy: false, error: (e as ApiError).message });
      return;
    }
    const raw = await this.accounts.loadSave(slot).catch(() => null);
    const r = raw ? parseSave(raw) : null;
    this.slot = slot;
    this.startPlaying(r?.ok ? r.data : newSessionData(Date.now()), 'account', kind === 'new' ? 'new' : 'continue');
    if (kind === 'import') this.hud.toast('Your browser character now lives in your account.', 'good');
  }

  /** New guest game (saved in this browser). */
  newGame(): void {
    this.saves.clear();
    const data = newSessionData(Date.now());
    data.name = this.playerName;
    this.startPlaying(data, 'guest', 'new');
    this.save('new');
  }

  /** Continue: the guest save in this browser, or (signed in) the latest save from the server. */
  continueGame(): void {
    if (this.mode === 'account' && this.started && this.accounts) {
      void this.accounts
        .loadSave(this.slot)
        .then((raw) => {
          const r = raw ? parseSave(raw) : null;
          if (r?.ok) this.startPlaying(r.data, 'account', 'continue');
          else this.hud.toast('No saved character on the server yet.', 'warn');
        })
        .catch((e: ApiError) => this.hud.toast(e.message, 'warn'));
      return;
    }
    const r = this.saves.load();
    if (!r.ok) {
      this.hud.toast(r.reason, 'warn');
      return;
    }
    r.data.name ??= this.playerName;
    this.startPlaying(r.data, 'guest', 'continue');
    if (r.source === 'backup') this.hud.toast('Primary save was invalid; restored the backup save.', 'warn');
  }

  openPause(): void {
    if (this.modal !== null) return;
    this.pauseOpenedAt = performance.now();
    this.save('pause');
    const panel =
      pausePanel({
        settings: { ...this.settings, quality: this.preset },
        saveInfo: this.lastSave,
        build: buildLabel(),
        onPerfReport: () => this.perf.report({ build: buildLabel(), quality: this.settings.picked ? this.preset : `${this.preset}, automatic at ${Math.round(this.drawnScale * 100)}% size`, area: this.zone.name, players: 1 + this.online.remotes.size }),
        onResume: () => this.closeModal(),
        onSave: () => {
          this.save('manual');
          this.hud.toast(this.lastSave, 'good');
        },
        onLoad: () => this.continueGame(),
        onNewGame: () => this.newGame(),
        onSettings: (s) => {
          // A preset picked here is the player's, until they pick "automatic" again.
          const picked = (s.quality as string) !== 'automatic';
          this.settings = { ...s, picked, quality: picked ? s.quality : this.settings.quality };
          this.applySettings();
          say();
        },
      });
    // The list of presets starts with "automatic", and the line under the settings says what that's doing.
    const list = panel.querySelector<HTMLSelectElement>('select[aria-label="Graphics quality"]');
    list?.prepend(new Option('automatic', 'automatic', false, !this.settings.picked));
    const line = panel.querySelector('.controls-grid + .small.dim');
    const say = () => line && (line.textContent = graphicsNote(this.settings.picked, this.auto));
    say();
    this.setModal('pause', panel);
  }

  openInventory(tab: CharacterTab = 'character'): void {
    const name = this.characterName;
    const p = new CharacterWindow(
      this.session,
      tab,
      name,
      this.character,
      () => this.closeModal(),
      (id) => void this.act({ k: 'equip', item: id }),
      (slot) => void this.act({ k: 'unequip', slot }),
      async (id) => (await this.act({ k: 'discard', item: id })).ok,
      (attr, n) => this.act({ k: 'allocate', attr, n }),
      () => this.act({ k: 'respec' }),
      (slot, skill, family) => this.act({ k: 'skillbar', slot, skill, family }),
      (recipe, qty, evidence, herbs) => this.act({ k: 'brew', recipe, qty, ...(evidence ? { evidence } : {}), ...(herbs?.length ? { herbs } : {}) }),
      (item) => this.usePotion(item),
      (scroll) => this.act({ k: 'scrap', scroll }),
      (perk) => this.act({ k: 'perk', perk }),
      (branch) => this.act({ k: 'perkRespec', branch }),
      (title) => this.act({ k: 'title', title }),
      this.mode === 'account' ? { nearby: () => this.playersNear(RANGE.give), give: (scroll, to) => this.act({ k: 'giveScroll', scroll, to }), giveItem: (item, to) => this.act({ k: 'giveItem', item, to }) } : null,
    );
    p.wornGear = () => wornFromNet(this.wornGear(), this.wornArmour());
    p.drop = async (w) => (await this.act('item' in w ? { k: 'drop', item: w.item } : { k: 'dropMat', mat: w.mat, qty: w.qty })).ok;
    p.choose = (family, level, pick) => this.act({ k: 'weaponChoice', family, level, pick });
    p.render(); // the first draw (in the constructor) came before the model could be dressed
    this.setModal('inventory', p.el);
    this.panel = p;
  }

  /**
   * Finishing at the anvil or bench is checked against where you stand (the rules refuse it from
   * across the yard), so the screens only open there: Orla's "Use the forge" used to open it from
   * ten metres away, and every finish was then refused.
   */
  private atStation(kind: 'anvil' | 'bench'): boolean {
    const ok = kind === 'anvil' ? dist2(FORGE_ANVIL, this.player.pos2) <= RANGE.anvil : dist2(WORKBENCH, this.player.pos2) <= RANGE.workbench;
    if (!ok) this.hud.toast(kind === 'anvil' ? 'The anvil is inside the forge hall: walk up to it and press E.' : 'The workbench is on the forge hall’s ground floor: walk up to it and press E.', 'info');
    return ok;
  }

  openForge(): void {
    if (!this.session.passed('commission')) {
      this.hud.toast('Speak with Master Smith Orla first.', 'warn');
      return;
    }
    if (!this.atStation('anvil')) {
      this.closeModal();
      return;
    }
    const p = new ForgePanel(
      this.session,
      () => this.closeModal(),
      (id) => void this.act({ k: 'equip', item: id }),
      (req) =>
        this.act({ k: 'forge', req }).then((r) => {
          if (r.ok) this.audio.sfx('anvil');
          return r;
        }),
      (f) => (f === 'strike' ? this.audio.sfx('anvil', 0.45) : f === 'overwork' ? this.audio.sfx('guarded', 0.8) : this.audio.sfx('click')),
      (item) =>
        this.act({ k: 'repair', item }).then((r) => {
          if (r.ok) this.audio.sfx('anvil');
          return r;
        }),
      () => this.preset,
    );
    this.setModal('forge', p.el);
    this.forgePanel = p;
  }

  /** The workbench: rings, necklaces, capes, sickles and lashed tools (the Crafting branch). */
  openWorkbench(): void {
    if (!this.session.passed('commission')) {
      this.hud.toast('Speak with Master Smith Orla first.', 'warn');
      return;
    }
    if (!this.atStation('bench')) return;
    const p = new WorkbenchPanel(this.session, () => this.closeModal(), (id) => void this.act({ k: 'equip', item: id }), (req) => this.act({ k: 'forge', req }), () => this.preset);
    this.setModal('workbench', p.el);
    this.benchPanel = p;
  }

  /** Ubrella, the herb-wife: herbs, brewing and (when it comes) cooking. */
  openUbrella(): void {
    const p = new UbrellaPanel(this.session, () => this.closeModal());
    this.setModal('dialog', p.el);
    this.panel = p;
  }

  /** The quest log (N): the story, the contracts held and on offer, what's done, and titles. */
  openQuestLog(): void {
    const p = new QuestLogPanel(this.session, () => this.closeModal(), (title) => this.act({ k: 'title', title }));
    this.setModal('quests', p.el);
    this.panel = p;
  }

  /** The contract board on the square (docs/contracts.md). */
  openContracts(): void {
    const p = new ContractBoardPanel(this.session, () => this.closeModal(), (op, id) => this.act({ k: 'contract', op, id }));
    this.setModal('contracts', p.el);
    this.panel = p;
  }

  /** Read a bench mark (docs/bench-marks.md): the rules say whether it can be, and what it says shows without stopping the game. */
  private async readMark(id: string): Promise<void> {
    const r = await this.act({ k: 'mark', id });
    if (!r.ok) return;
    this.audio.sfx('click');
    this.hud.caption(`Bench mark · ${benchMark(id)?.place ?? ''}`, READINGS[id] ?? []);
  }

  /** Examine something in the world (lore card). */
  private openInspect(id: string): void {
    const it = INSPECTABLES.find((x) => x.id === id);
    if (!it) return;
    this.setModal('dialog', dialogPanel(it.title, it.subtitle, it.lines, [{ label: 'Step back', primary: true, action: () => this.closeModal() }]));
  }

  /** Another player's box (playtest 3 Dec): their figure, gear, stats and what you can do together. */
  private inspecting: InspectPanel | null = null;
  openPlayer(id: string): void {
    const r = this.online.remotes.get(id);
    if (!r) return;
    const person = () => this.chat.actions.list().find((x) => x.id === id) ?? null;
    const asking = this.online.online;
    const p = new InspectPanel(id, r.name, () => this.online.remotes.get(id)?.state ?? null, () => person()?.dist ?? null, () => person()?.inParty ?? false, this.chat.actions, () => this.closeModal(), asking);
    this.setModal('player', p.el);
    this.inspecting = p;
    if (asking) this.online.client?.send({ t: 'inspect', id });
  }

  openMerchant(): void {
    // The trading post needs the world server (docs/trading-post.md); offline, Bram's own goods only.
    const post = this.online.online && !GUESTS_ONLY ? new TradingPost({ request: (q) => this.online.market(q), inventory: () => this.session.data.inventory, signedIn: () => !!this.accounts?.username }) : null;
    // And the guild chest he keeps, for a guild's members (docs/guilds.md).
    const chest = post && this.guild.guild ? new GuildChest({ request: (q) => this.online.guildChest(q), inventory: () => this.session.data.inventory }) : null;
    const p = new MerchantPanel(this.session, () => this.closeModal(), (stock, qty) => this.act({ k: 'buy', stock, qty }), (picks) => this.act({ k: 'sellMany', picks }), (offer) => this.act({ k: 'buyBlueprint', offer }), post, chest);
    this.setModal('merchant', p.el);
    this.panel = p;
    void this.act({ k: 'event', ev: 'open_merchant' });
  }

  openOrla(): void {
    const spec = orlaDialogue(this.session);
    const el = dialogPanel(
      NPCS.orla.name,
      NPCS.orla.role,
      spec.lines,
      spec.options.map((o) => ({
        label: o.label,
        primary: o.primary,
        action: () => {
          if (o.kind === 'talk') {
            void this.talkToOrla();
          } else if (o.kind === 'forge') {
            this.openForge();
          } else this.closeModal();
        },
      })),
    );
    this.setModal('dialog', el);
  }

  private async talkToOrla(): Promise<void> {
    const wasReport = this.session.step()?.id === 'report';
    const r = await this.act({ k: 'talk', npc: 'orla' });
    if (!r.ok) return;
    if (wasReport && this.session.data.quest.completed) {
      this.setModal('summary', summaryPanel(this.session, () => this.closeModal()));
      return;
    }
    this.closeModal();
    if (this.session.step()?.id !== 'quick_forge') return;
    // The makings in the bag, or (those spent) her training sword in hand.
    if (this.session.equipped()) this.fightingKeys();
    else this.hud.toast('The anvil is inside the forge hall: walk up to it and press E.', 'info');
  }

  private fightingKeys(): void {
    // A key stays with its name when the line wraps.
    this.hud.toast(`Light: LMB/J · Heavy: F · Block: RMB/L · Dodge: Q · Guardbreaker: R${this.session.usableSkills().length ? ' · Skill: 1' : ''} · Lock: Tab`.replaceAll(': ', ':\u00a0'), 'info');
  }

  // ---------------- Frame ----------------
  private frame(): void {
    const frameStart = performance.now();
    this.easeGraphics(frameStart);
    const rawDt = Math.min(0.05, this.clock.getDelta());
    this.time += rawDt;
    this.handleGlobalKeys();
    if (this.modal === null && this.started) {
      this.session.data.playTime += rawDt;
      const dt = this.hitstop > 0 ? rawDt * 0.12 : rawDt;
      this.hitstop = Math.max(0, this.hitstop - rawDt);
      this.simulate(dt, rawDt);
      this.autosaveTimer += rawDt;
      if (this.autosaveTimer > 30) {
        this.autosaveTimer = 0;
        this.save('auto');
      }
    } else {
      // Keep the world alive behind menus (no simulation), and orbit slowly on the title.
      if (this.modal === 'title') this.cam.yaw += rawDt * 0.05;
      if (!this.started) {
        // Nothing is simulated behind the title screen; keep the characters breathing.
        this.player.presentIdle(rawDt);
        for (const n of this.npcs) n.update(rawDt, worldClock());
        for (const e of this.enemies) e.presentIdle(rawDt);
      }
      this.cam.update(rawDt, this.player.position, null);
      // The title's opening, and its own camera over Emberhold until the first play.
      if (this.modal === 'title') this.title.update(this.camera);
    }
    if (this.started) {
      // Online, the world never pauses: keep mirroring it behind menus, and the server's clock (potions, deposits) with it.
      if (this.modal !== null && this.online.online) {
        this.updateEnemies(rawDt);
        this.updateDeath(rawDt); // someone down comes round even with a window open
      }
      if (this.modal !== null && this.mode === 'account') this.session.data.playTime += rawDt;
      this.online.update(rawDt);
    }
    // Behind the title, the world shows what's near the camera as it tours the trail (TitleSequence).
    const tf = this.modal === 'title' && !this.started ? this.title.focus : null;
    this.world.update(this.time, tf ? this.titleFocus.set(tf.x, 0, tf.z) : this.player.position);
    this.depths.update(this.time, rawDt);
    this.critters.update(rawDt, this.time, this.player.position);
    this.mine.update(this.time, this.session);
    this.world.containers.update(rawDt, this.time, (id) => containerCooldown(this.session, id) > 0);
    if (this.started) this.stepCombatFx(rawDt);
    this.effects.update(rawDt);
    this.hearths.update(rawDt, this.camera.position);
    this.ground.update(rawDt);
    this.stones.update(this.time, this.player.position, this.started ? this.marksWanted() : [], this.session.data.marks ?? []);
    this.projectiles.update(rawDt);
    this.shieldThrow.update(rawDt);
    // Enemies' shots: online the world never pauses; offline they wait while a menu is open.
    this.enemyShots.update(this.started && (this.modal === null || this.online.online) ? rawDt : 0, this.online.online);
    // The camera has moved for this frame: who could be in the picture (the others aren't posed or drawn).
    this.sight.look(this.camera);
    for (const b of [...this.enemies, ...this.npcs]) b.setSeen(this.sight.sees(b instanceof Enemy ? b.position : b.object.position, b.height));
    this.world.render(this.time);
    this.updateLabels();
    if (this.settings.showPerf) this.hud.perf.textContent = this.perf.text();
    this.input.endFrame();
    this.perf.frame(performance.now() - frameStart);
    this.perfFrames.push(rawDt * 1000);
    if (this.perfFrames.length > 600) this.perfFrames.shift();
  }

  /** Wall-clock frame intervals (true FPS), separate from CPU frame cost. */
  readonly perfFrames: number[] = [];

  /** The player under the mouse (free cursor), as the people list describes them, or null. */
  private personAt(e: MouseEvent): { id: string; name: string; dist: number | null; inParty: boolean } | null {
    if (!this.started) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const r = pickPlayer(this.camera, [...this.online.remotes.values()].filter((o) => o.state), e.clientX - rect.left, e.clientY - rect.top, rect);
    return r ? (this.chat.actions.list().find((p) => p.id === r.id) ?? null) : null;
  }

  private handleGlobalKeys(): void {
    // Alt: show the cursor to click a player (the player menu); Alt again takes the mouse back.
    if (this.input.pressed('cursor') && this.modal === null && this.started && !this.chat.typing) {
      if (this.input.pointerLocked) {
        this.cursorFree = true;
        this.input.exitPointerLock();
      }
      else if (!this.lockUnavailable) {
        this.playerMenu.close();
        this.lockRequestedAt = performance.now();
        this.input.requestPointerLock();
      }
    }
    if (this.input.pressed('perf')) {
      this.settings.showPerf = !this.settings.showPerf;
      this.applySettings();
    }
    if (this.input.pressed('pause')) {
      if (this.modal === 'title') return;
      if (this.modal === 'pause' && performance.now() - this.pauseOpenedAt < 250) return;
      if (this.modal !== null) this.closeModal();
      else this.openPause();
    }
    // I opens the character screens (on Character) and closes them again.
    // Inside, the top tabs (or Q / E) switch screens.
    if (this.input.pressed('log') && this.started && this.modal === null) this.activity.toggle();
    // N: the quest log (Quests.ts); a waiting question takes N as its "no" first.
    if (this.input.pressed('quests') && this.started && !this.chat?.typing) {
      if (this.modal === 'quests') this.closeModal();
      else if (this.modal === null && !this.prompts?.open) this.openQuestLog();
    }
    // M: the map of the area (docs/map.md), by the same rules.
    if (this.input.pressed('map') && this.started && !this.chat?.typing) {
      if (this.modal === 'map') this.closeModal();
      else if (this.modal === null && !this.prompts?.open) this.setModal('map', new AreaMapPanel(this.maps, () => this.mapState(), () => this.closeModal()).el);
    }
    if (this.input.pressed('inventory') && this.started) {
      if (this.modal === 'inventory') this.closeModal();
      else if (this.modal === null) this.openInventory('character');
    }
  }

  private weapon(): ItemInstance | null {
    return this.session.equipped();
  }

  /** Max health and stamina come from the character's attributes (shared rules). */
  /** Worn gear that shows on the character (shield, helmet), in the network form. */
  private wornGear(): AvatarState['gr'] {
    const inv = this.session.inventory;
    const at = (slot: 'offhand' | 'head') => {
      const id = inv.equipped[slot];
      return id ? inv.items[id] : undefined;
    };
    const o = at('offhand');
    const hd = at('head');
    // Found pieces, and ones made of other materials than their recipe's, also send their look (others can't work it out).
    return {
      ...(o ? { o: o.blueprintId, or: o.result.rarity, ...(sentLook(o) ? { ol: sentLook(o) } : {}) } : {}),
      ...(hd ? { h: hd.blueprintId, hr: hd.result.rarity, ...(sentLook(hd) ? { hl: sentLook(hd) } : {}) } : {}),
    };
  }

  /** Worn body armour that shows (base bodies), in the network form. */
  private wornArmour(): NonNullable<AvatarState['ar']> {
    const inv = this.session.inventory;
    const out: NonNullable<AvatarState['ar']> = [];
    for (const slot of ['chest', 'shoulders', 'hands', 'legs', 'feet', 'cape'] as const) {
      const id = inv.equipped[slot];
      const it = id ? inv.items[id] : undefined;
      if (!it) continue;
      out.push({ b: it.blueprintId, r: it.result.rarity, ...(sentLook(it) ? { l: sentLook(it) } : {}) });
    }
    return out;
  }

  private applyCharacterStats(): void {
    this.player.setGear(wornFromNet(this.wornGear(), this.wornArmour()));
    const st = characterStats(this.session);
    const c = this.player.combat;
    c.maxHealth = st.maxHealth;
    c.health = Math.min(c.health, c.maxHealth);
    c.stamina.max = st.maxStamina;
    c.stamina.current = Math.min(c.stamina.current, c.stamina.max);
  }

  private combatContext(): CombatContext {
    const w = this.weapon();
    const usable = this.session.usableSkills();
    return {
      weapon: characterStats(this.session).weapon,
      // Imbued abilities plus learned skills usable with the weapon in hand.
      // The Shield Throw: with a whole shield on the arm (not while it's already flying).
      abilities: [...(w?.result.imbuements ?? []), ...usable, ...(holdsShield(this.session) && !this.shieldThrow.away ? ['shield_throw'] : [])],
      abilityCooldowns: { ...Object.fromEntries(KEY_AWAKENINGS.map((id) => [id, IMBUEMENTS[id].cooldown])), ...Object.fromEntries(usable.map((id) => [id, this.session.cooldownOf(id)])), shield_throw: ATTACKS.shield_throw.cooldown! },
      // A bow or staff shoots instead of swinging (playtest 3 Dec).
      ranged: rangedOf(this.session.weaponFamily),
    };
  }

  private moveDir(): THREE.Vector2 {
    const f = this.cam.forward();
    // Screen-right in XZ (x, z): forward x up, i.e. (-f.z, f.x). Looking down +Z it is -X.
    const r = new THREE.Vector2(-f.y, f.x);
    const v = new THREE.Vector2();
    if (this.input.held('forward')) v.add(f);
    if (this.input.held('back')) v.sub(f);
    if (this.input.held('right')) v.add(r); // D strafes right
    if (this.input.held('left')) v.sub(r); // A strafes left
    return v.lengthSq() > 0 ? v.normalize() : v;
  }

  private simulate(dt: number, rawDt: number): void {
    const inp = this.input;
    const c = this.player.combat;
    const ctx = this.combatContext();

    // Camera input
    this.cam.rotate(inp.mouseDX, inp.mouseDY);
    const camKeys = (inp.held('camLeft') ? 1 : 0) - (inp.held('camRight') ? 1 : 0);
    const camKeysY = (inp.held('camDown') ? 1 : 0) - (inp.held('camUp') ? 1 : 0);
    if (camKeys || camKeysY) this.cam.rotate(-camKeys * 900 * rawDt, camKeysY * 500 * rawDt);
    if (inp.wheel) this.cam.zoom(inp.wheel);

    // Target lock
    if (inp.pressed('lock')) this.toggleLock();
    if (this.lockTarget && (!this.lockTarget.brain.alive || dist2(this.lockTarget.pos2, this.player.pos2) > 26)) this.lockTarget = null;

    // Combat requests
    const dir = this.moveDir();
    if (c.alive && this.player.gathering <= 0) {
      const tryAct = (kind: ActionKind, slot: string) => {
        const r = c.request(kind, ctx);
        if (r === 'no_stamina' || r === 'cooldown' || r === 'unavailable') {
          this.hud.flashSlot(slot);
          if (r === 'unavailable' && slot === 'storm_arc') this.hud.toast('This weapon has no awakened ability. A strong ironglass masterwork may wake the Storm Arc.', 'info');
        }
      };
      if (this.player.grounded) {
        if (inp.pressed('light')) tryAct('light', 'light');
        if (inp.pressed('heavy')) tryAct('heavy', 'heavy');
        if (inp.pressed('guardbreaker')) tryAct('guardbreaker', 'guardbreaker');
        // G: whatever the weapon in hand has woken (the Storm Arc, Hildegicel).
        if (inp.pressed('ability')) tryAct((keyAwakeningOf(this.weapon()) ?? 'storm_arc') as ActionKind, 'storm_arc');
        // V: throw the shield on the arm.
        if (inp.pressed('shieldThrow')) tryAct('shield_throw', 'shield_throw');
        // Skill bar: keys 1-4
        const bar = this.session.skillBar;
        if (inp.pressed('potion1')) this.usePotion('healing_salve');
        if (inp.pressed('potion2')) this.usePotion('stamina_tonic');
        (['skill1', 'skill2', 'skill3', 'skill4'] as const).forEach((key, i) => {
          if (!inp.pressed(key)) return;
          const sk = bar[i];
          if (sk) tryAct(sk as ActionKind, key);
          else {
            this.hud.flashSlot(key);
            this.hud.toast(noSkillText(this.session, i), 'info');
          }
        });
      }
      if (inp.pressed('dodge')) tryAct('dodge', 'dodge');
      // No shield to block with while it's flying.
      c.setBlock(inp.held('block') && !this.shieldThrow.away);
    } else c.setBlock(false);

    const events = c.update(dt, ctx, { sprinting: this.player.sprinting });
    this.hiltLeft = Math.max(0, this.hiltLeft - dt);
    this.herenetRest = Math.max(0, this.herenetRest - dt);
    this.embacleRest = Math.max(0, this.embacleRest - dt);
    for (const e of events) this.onCombatEvent(e, dir);

    // Movement
    const face = this.lockTarget ? this.lockTarget.position : null;
    const lungeRoom = this.lungeRoom();
    this.player.update(dt, { dir, sprint: inp.held('sprint'), jump: inp.pressed('jump') }, face, lungeRoom);
    const moved = Math.hypot(this.player.position.x - this.lastAvatarPos.x, this.player.position.z - this.lastAvatarPos.z);
    // A jump (respawning, the server moving us into the Depths, a correction) isn't movement: others would see a blur,
    // and the server refuses a speed no one can run at.
    if (moved > 4) this.avatarSpeed = 0;
    else this.avatarSpeed += (moved / Math.max(dt, 1e-3) - this.avatarSpeed) * Math.min(1, dt * 12);
    this.lastAvatarPos = this.player.pos2;

    this.updateEnemies(dt);
    this.resolvePlayerHits();
    this.resolveEnemyHits();

    // The townsfolk walk their rounds on the world clock, and come back to their posts for anyone near (townsfolk.ts).
    const people = [this.player.pos2, ...[...this.online.remotes.values()].map((r) => r.pos2)];
    for (const n of this.npcs) n.update(dt, worldClock(), people);

    // Nodes (regrowth is a rule; signed in, the server's copy is what counts)
    regrowNodes(this.session.data);
    let builds = 2; // at most two new deposit looks a frame, so walking into a zone doesn't hitch
    for (const n of this.nodes) {
      // The new paths' 165 deposits and patches are drawn only near the player (like the enemies), the first slice's ore
      // and herbs as far as they can be made out.
      if (n.def.kind || !n.isTree) {
        const near = dist2(n.pos2, this.player.pos2) < (n.def.kind ? FRONTIER_DRAW_DISTANCE : PROP_SIGHT);
        n.object.visible = near;
        if (near) thaw(n.object);
        else if (!frozen(n.object)) freeze(n.object);
        if (!near) continue;
        if (n.needsLook) {
          if (builds-- <= 0) continue;
          n.ensureLook();
        }
      }
      n.setState(nodeState(this.session.data, n.def.id), this.time);
    }

    this.updateGathering(dt);
    this.updateInteraction();
    this.updateEmoteWheel(rawDt);
    this.updateHealthRegen(dt);
    this.updateDeath(rawDt);

    // Zone transitions (continuous world; banner only)
    const z = zoneAt(this.player.pos2);
    if (z.id !== this.zone.id) {
      this.zone = z;
      if (!this.depths.inside && !this.mine.inside) this.hud.zoneBanner(z);
    }
    // In the Depths, each room is named as you walk in.
    const room = this.depths.enteredRoom(this.player.pos2);
    if (room) this.hud.zoneBanner({ ...DEPTHS_ZONE, name: room.name, subtitle: DEPTHS_ZONE.name });
    // And in Wheal Orla.
    const stope = this.mine.enteredRoom(this.player.pos2);
    if (stope) this.hud.zoneBanner({ ...this.mine.zone()!, name: stope.name, subtitle: this.mine.place!.name });
    const music = this.pickMusic(rawDt);
    this.audio.music(music.track, music.fade);
    this.audio.river(riverVolume(this.player.pos2));

    this.cam.update(rawDt, this.player.position, this.lockTarget ? this.lockTarget.position : null);
    const awake = { worn: wornAwakenings(this.session.gear().map((g) => g.item)).map((id) => ({ id, rest: id === 'herenet' ? this.herenetRest : id === 'embacle' ? this.embacleRest : 0 })), hilt: this.hiltLeft };
    this.hud.update(rawDt, c, this.session, this.weapon(), this.depths.inside ? DEPTHS_ZONE : (this.mine.zone() ?? this.zone), c.alive && c.health < c.maxHealth * 0.25, awake);
    this.drawMinimap();
  }

  /** Offline: run enemy AI here. Online: the server runs it; mirror (training post stays local). */
  private updateEnemies(dt: number): void {
    const online = this.online.online;
    const target = { pos: this.player.pos2, alive: this.player.combat.alive, y: this.player.position.y };
    for (const e of this.enemies) {
      if (FRONTIER_ENEMY.has(e.id)) e.setFar(dist2(e.pos2, this.player.pos2) > FRONTIER_DRAW_DISTANCE);
      if (online && e.def.kind !== 'dummy') e.puppetUpdate(dt);
      else {
        e.update(dt, target);
        if (e.brain.burnedOut) this.onEnemyKilled(e);
        this.respawnCheck(e);
      }
    }
    // Rime drifting off chilled enemies near enough to see (docs/awakenings.md).
    this.rimeClock -= dt;
    if (this.rimeClock <= 0) {
      this.rimeClock = 0.3;
      for (const e of this.enemies) {
        if (!e.brain.chilled || !e.object.visible || dist2(e.pos2, this.player.pos2) > 30) continue;
        rimeMotes(this.effects, e.position.clone().setY(e.position.y + 1.1 * e.def.scale), e.def.scale);
      }
    }
  }

  private onCombatEvent(e: CombatEvent, dir: THREE.Vector2): void {
    if (e.type === 'attack_start') {
      this.aimAttack(dir, e.attack.range + 2);
      // Hildegicel: the swing Herenet made ready leaves the blade whole.
      if (e.attack.id === 'hildegicel') {
        this.bladeFree = this.freeBlade;
        this.freeBlade = false;
      }
      // A shot with nothing locked on goes where the camera looks (playtest 3 Dec).
      if (e.attack.projectile && !this.lockTarget) this.player.yaw = this.cam.yaw;
      this.player.beginLunge(e.attack.lunge);
    } else if (e.type === 'active_start') {
      const a = e.attack;
      this.audio.sfx(a.heavy ? 'swingHeavy' : 'swing');
      if (isSkill(a.id)) {
        const shake = skillEffect(this.effects, a, this.player.position, this.player.yaw);
        if (shake) this.cam.addShake(shakeFor(shake, this.settings.reducedShake));
      } else if (a.id === 'hildegicel') {
        this.cam.addShake(shakeFor(0.25, this.settings.reducedShake));
      } else if (a.id === 'debacle') {
        debacleLane(this.effects, this.player.position, this.player.yaw, a.range);
        this.cam.addShake(shakeFor(0.2, this.settings.reducedShake));
      } else if (a.id === 'storm_arc') {
        const base = new THREE.Vector3();
        const tip = new THREE.Vector3();
        bladeEnds(this.player.sword, base, tip);
        stormDischarge(this.effects, this.player.position, tip, a.range);
        this.cam.addShake(shakeFor(0.3, this.settings.reducedShake));
      }
      // A shot: the arrow or bolt is the effect (loose()). A plain swing: its trail follows the blade (stepCombatFx).
    } else if (e.type === 'dodge_start') {
      this.player.beginDodge(dir);
      this.audio.sfx('dodge');
    }
  }

  /** Soft-aim: face the locked target, or the best enemy near the way the player means to strike (aim.ts). */
  private aimAttack(dir: THREE.Vector2, range: number): void {
    const from = this.player.pos2;
    if (this.lockTarget) {
      this.player.yaw = yawTo(from, this.lockTarget.pos2);
      return;
    }
    const marks = this.enemies.filter((e) => e.brain.alive && (e.def.kind !== 'dummy' || dist2(e.pos2, from) <= 4)).map((e) => ({ pos: e.pos2, radius: e.def.radius }));
    const moving = dir.lengthSq() > 0.01 ? Math.atan2(dir.x, dir.y) : null;
    this.player.yaw = blowYaw(from, moving, this.cam.yaw, this.player.yaw, marks, range);
  }

  private lungeRoom(): number {
    let room = 99;
    const f = forwardPoint(this.player.pos2, this.player.yaw, 0);
    for (const e of this.enemies) {
      if (!e.brain.alive) continue;
      const d = dist2(e.pos2, f) - e.def.radius - PLAYER_RADIUS;
      if (d < 3 && inArc(this.player.pos2, this.player.yaw, e.pos2, 3 + e.def.radius, 90)) room = Math.min(room, d - 0.25);
    }
    return room;
  }

  private toggleLock(): void {
    if (this.lockTarget) {
      this.lockTarget = null;
      return;
    }
    const f = this.cam.forward();
    let best: Enemy | null = null;
    let bestScore = Infinity;
    for (const e of this.enemies) {
      if (!e.brain.alive || e.def.kind === 'dummy') continue;
      const d = dist2(e.pos2, this.player.pos2);
      if (d > 20) continue;
      const to = new THREE.Vector2(e.position.x - this.player.position.x, e.position.z - this.player.position.z).normalize();
      const dot = to.dot(f);
      const score = d * (1.6 - dot);
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    if (!best) {
      // Allow locking the training post when nothing else is around.
      best = this.enemies.find((e) => e.def.kind === 'dummy' && dist2(e.pos2, this.player.pos2) < 10) ?? null;
    }
    this.lockTarget = best;
  }

  private resolvePlayerHits(): void {
    const c = this.player.combat;
    if (!c.hitWindowOpen() || !c.attack) return;
    const a = c.attack;
    // A thrown shield goes once per throw, at what a shot would go at.
    if (a.thrown) {
      if (c.tryRegisterHit('throw')) {
        const ahead = this.player.position.clone().add(new THREE.Vector3(Math.sin(this.player.yaw) * a.range, SHOT_HEIGHT, Math.cos(this.player.yaw) * a.range));
        this.shieldThrow.throw(a, this.aimTarget(a).target, ahead);
      }
      return;
    }
    // A bow or staff lets one shot go per attack (playtest 3 Dec); it lands when it arrives.
    if (a.projectile) {
      if (c.tryRegisterHit('loose')) this.loose(a);
      return;
    }
    for (const e of this.enemies) {
      if (!e.brain.alive) continue;
      if (Math.abs(e.position.y - this.player.position.y) > 2.5) continue;
      if (!inArc(this.player.pos2, this.player.yaw, e.pos2, a.range, a.arcDeg, e.def.radius)) continue;
      if (!c.tryRegisterHit(e.id)) continue;
      this.landHit(e, a);
    }
    // A duel opponent in the swing (the server decides the blow).
    this.duelPlay.swing(a, (key) => c.tryRegisterHit(key));
  }

  /**
   * Let a shot go (playtest 3 Dec): at the locked-on enemy if there is one in range, else the enemy nearest the middle
   * of the view (within a few degrees), else straight ahead into the open.
   */
  /** What a shot or a throw goes at: the locked target, else the enemy nearest the screen's centre, else one straight ahead; in reach and in sight. */
  private aimTarget(a: AttackDefinition): { target: Enemy | null; inRange: (e: Enemy) => boolean } {
    const eyes = this.player.position.clone().setY(this.player.position.y + SHOT_HEIGHT);
    // In reach, with nothing solid in the way (the world server checks both).
    const inRange = (e: Enemy) => e.brain.alive && dist2(e.pos2, this.player.pos2) <= a.range + e.def.radius && Math.abs(e.position.y - this.player.position.y) < 6 && this.world.colliders.clearLine(eyes, e.position.clone().setY(e.position.y + AIM_HEIGHT * e.def.scale));
    let target: Enemy | null = this.lockTarget && inRange(this.lockTarget) ? this.lockTarget : null;
    if (!target) {
      const eye = new THREE.Vector3().setFromMatrixPosition(this.camera.matrixWorld);
      const fwd = new THREE.Vector3(0, 0, -1).transformDirection(this.camera.matrixWorld);
      let best = THREE.MathUtils.degToRad(7);
      for (const e of this.enemies) {
        if (!inRange(e)) continue;
        const ang = e.position.clone().setY(e.position.y + 1.1 * e.def.scale).sub(eye).angleTo(fwd);
        if (ang < best) ((best = ang), (target = e));
      }
    }
    if (!target) {
      // Nothing aimed at: anything in a narrow cone straight ahead of the player.
      let bestD = Infinity;
      for (const e of this.enemies) if (inRange(e) && inArc(this.player.pos2, this.player.yaw, e.pos2, a.range, a.arcDeg, e.def.radius) && dist2(e.pos2, this.player.pos2) < bestD) ((bestD = dist2(e.pos2, this.player.pos2)), (target = e));
    }
    return { target, inRange };
  }

  private loose(a: AttackDefinition): void {
    const p = a.projectile!;
    // From the arrow that was on the string (entities/Holds.ts), else just ahead at the rules' height. Only for show.
    const from = this.player.shotFrom() ?? this.player.position.clone().add(new THREE.Vector3(Math.sin(this.player.yaw) * 0.5, SHOT_HEIGHT, Math.cos(this.player.yaw) * 0.5));
    const { target, inRange } = this.aimTarget(a);
    const colour = this.weapon()?.result.imbuements.length ? '#7ff0ff' : p.kind === 'bolt' ? '#c9a2ff' : '#ffe6c8';
    // A skill that hits several: a volley, a rain or a burst, a chain (SpreadShots.ts).
    if (target && a.spread) return looseSpread({ enemies: () => this.enemies, inRange, playerPos: () => this.player.pos2, projectiles: this.projectiles, effects: this.effects, land: (e, at) => this.landHit(e, at), extraTarget: () => this.session.habits().extraTarget }, a, target, from, colour);
    if (target) {
      const t = target;
      const aimAt = () => (t.brain.alive ? t.position.clone().setY(t.position.y + 1.1 * t.def.scale) : null);
      const dir = aimAt()!.sub(from);
      this.projectiles.launch(p.kind, from, dir, p.speed, a.range + 4, aimAt, () => {
        // Still in reach when it lands (it may have moved off): the rules' range, as the server checks it.
        if (t.brain.alive && dist2(t.pos2, this.player.pos2) <= a.range + t.def.radius + 1) this.landHit(t, a);
      }, colour, a.id);
    } else if (this.duelPlay.shoot(a, from, colour)) {
      // At the duel opponent (the server decides the blow).
    } else {
      const dir = new THREE.Vector3(0, 0, -1).transformDirection(this.camera.matrixWorld);
      dir.y = Math.max(-0.2, Math.min(0.35, dir.y));
      this.projectiles.launch(p.kind, from, dir, p.speed, a.range, null, null, colour, a.id);
    }
  }

  /** One enemy struck by an attack (a swing or a shot that arrived): the rules' damage, shown and sent. */
  private landHit(e: Enemy, a: AttackDefinition): void {
    {
      // Hildegicel melts into a badly hurt enemy, through its armour; a bare hilt halves every other blow (docs/awakenings.md).
      const melt = meltsInto(a.id, e.brain);
      // Débâcle shatters a chilled enemy (online, the chill the server sent with its state).
      const shatter = shatters(a.id, e.brain);
      const out = hitAgainst(this.session, a, Math.random(), e.def.attributes);
      const landed = damageAgainst(this.session, out.damage, e.def, a.id, e.brain);
      const dmg = landed.damage * targetMultiplier(a.id, e.brain) * hiltMultiplier(a.id, this.hiltLeft > 0);
      if (melt) this.melted(e);
      if (this.online.online && e.def.kind !== 'dummy') {
        // The server decides the outcome; show impact now, numbers when it answers.
        this.online.sendHit(e, a.id, dmg, out.stagger, a.guardBreak, out.crit);
        e.hitFlash = 0.12;
        const hp = e.position.clone();
        hp.y += 1.2 * e.def.scale;
        this.effects.impact(hp, out.crit ? '#ffb03a' : '#ffd8a8', 12, a.heavy || out.crit);
        novaStrike(this.effects, hp, { crit: out.crit, heavy: a.heavy, ranged: !!a.projectile });
        if (a.id === 'storm_arc') this.stormStruck(e);
        else if (isSkill(a.id)) skillHit(this.effects, a, hp);
        if (shatter) this.shattered(e);
        this.feel(strikeFeel({ family: this.session.weaponFamily, heavy: a.heavy, ranged: !!a.projectile, skill: isSkill(a.id) }));
        return;
      }
      const res = e.brain.receiveHit({ damage: dmg, stagger: out.stagger, guardBreak: a.guardBreak, shatter });
      if (res.ignored) return;
      // Its element, as the server would (elements.ts): offline, and at the training post.
      if (a.element && !res.killed && !res.guarded) e.brain.applyElement(a.element, res.damage, this.player.pos2, e.pos2);
      if (shatter) this.shattered(e);
      // With the Moulin's pair awake, Débâcle chills what it didn't shatter (the server does this online).
      else if (a.id === 'debacle' && !res.killed && this.moulinPair()) e.brain.chill(DEBACLE.pairChillSeconds);
      e.hitFlash = 0.12;
      const hitPos = e.position.clone();
      hitPos.y += 1.2 * e.def.scale;
      this.effects.impact(hitPos, res.guarded ? '#7fdcff' : out.crit ? '#ffb03a' : '#ffd8a8', res.guarded ? 8 : 14, a.heavy || out.crit || res.killed);
      novaStrike(this.effects, hitPos, { crit: out.crit, heavy: a.heavy, ranged: !!a.projectile, guardBroken: res.guardBroken });
      if (a.id === 'storm_arc') this.stormStruck(e);
      else if (isSkill(a.id)) skillHit(this.effects, a, hitPos, { guardBroken: res.guardBroken, killed: res.killed });
      this.audio.sfx(res.guarded ? 'guarded' : out.crit ? 'crit' : 'hit');
      this.feel(strikeFeel({ family: this.session.weaponFamily, heavy: a.heavy, ranged: !!a.projectile, skill: isSkill(a.id), crit: out.crit, staggered: res.staggered, killed: res.killed, guarded: res.guarded }));
      const sp = this.hud.project(this.camera, e.position, 2 * e.def.scale, window.innerWidth, window.innerHeight);
      if (sp.visible) {
        this.hud.damageNumber(sp.x + (Math.random() - 0.5) * 30, sp.y, `${Math.round(res.damage)}${out.crit ? '!' : ''}`, out.crit ? 'crit' : '');
        if (res.guardBroken) this.hud.damageNumber(sp.x, sp.y - 24, 'GUARD BROKEN', 'info');
        else if (res.guarded) this.hud.damageNumber(sp.x, sp.y - 24, 'GUARDED — use Guardbreaker (R)', 'info');
        else if (res.staggered) this.hud.damageNumber(sp.x, sp.y - 24, 'STAGGERED', 'info');
        else this.typeHint(sp, landed.multiplier);
      }
      if (this.mode !== 'account') rewardHit(this.session, e.spawn.type, res.damage, a.id, out.crit);
      if (res.killed) this.onEnemyKilled(e);
    }
  }

  /** Débâcle shattered a chilled enemy: its ice bursts off it (docs/awakenings.md). */
  private shattered(e: Enemy): void {
    const p = e.position.clone();
    p.y += 1.1 * e.def.scale;
    shatterBurst(this.effects, p, e.def.scale);
    this.cam.addShake(shakeFor(0.2, this.settings.reducedShake));
    const sp = this.hud.project(this.camera, e.position, 2 * e.def.scale, window.innerWidth, window.innerHeight);
    if (sp.visible) this.hud.damageNumber(sp.x, sp.y - 44, 'SHATTERED', 'info');
  }

  /** The Moulin's pair awake: the staff in hand and the sabatons on (docs/awakenings.md). */
  private moulinPair(): boolean {
    return pairJoined('debacle', [keyAwakeningOf(this.weapon()) ?? '', ...wornAwakenings(this.session.gear().map((g) => g.item))]);
  }

  /** An enemy the Storm Arc hit crackles for a moment, following it as it reels. */
  private stormStruck(e: Enemy): void {
    stormStruck(this.effects, () => (e.object.visible ? e.position : null), 1.8 * e.def.scale, Math.max(0.35, e.def.radius * 0.9));
  }

  /** A hit's freeze and camera shake (fx/hitFeel.ts). */
  private feel(f: Feel): void {
    if (Number.isFinite(f.stop)) this.hitstop = Math.max(this.hitstop, f.stop);
    this.cam.addShake(shakeFor(f.shake, this.settings.reducedShake));
  }

  /** A short hint when the damage type matters against this enemy. */
  private typeHint(sp: { x: number; y: number }, multiplier: number): void {
    if (multiplier >= 1.15) this.hud.damageNumber(sp.x, sp.y - 24, 'WEAK SPOT', 'info');
    else if (multiplier <= 0.85) this.hud.damageNumber(sp.x, sp.y - 24, 'RESISTED', 'info');
  }

  private onEnemyKilled(e: Enemy): void {
    const d = e.def;
    this.audio.sfx('kill');
    window.setTimeout(() => this.audio.sfx('coin', 0.8), 250);
    // Signed in, the server rolls the rewards and sends them with the character.
    if (this.mode !== 'account') {
      const r = rewardKill(this.session, e.spawn.type, e.id, Math.random, undefined, { ...blueprintWhereOf(zoneAt(e.home).id), ...(mineReward(e.home, e.id) ?? {}) });
      if (r.flux) this.hud.toast('Scavenger dropped Binding Flux', 'info');
      this.hud.toast(`${d.name} defeated · +${r.coins} coins`, 'good');
    }
    if (this.lockTarget === e) this.lockTarget = null;
    if (d.kind === 'elite') this.effects.ring(e.position, '#ff8a3d', 10, 1.2);
    if (e.spawn.type === 'warden') this.hud.toast('The Foundry Warden falls silent. Return to Orla.', 'good');
  }

  private resolveEnemyHits(): void {
    if (!this.player.combat.alive) return;
    const online = this.online.online;
    for (const e of this.enemies) {
      if (online && e.def.kind !== 'dummy') continue; // the server resolves these
      const b = e.brain;
      if (!b.hitWindowOpen() || !b.attack) continue;
      const a = b.attack;
      // Thrown or cast: what flies decides (EnemyShotPlay), not the arc.
      if (a.projectile) {
        if (b.tryLoose()) this.enemyShots.loose(e, a);
        continue;
      }
      let inside: boolean;
      if (a.shape === 'circle') {
        const center = e.attackCenter ?? forwardPoint(e.pos2, e.yaw, a.circleOffset ?? 0);
        inside = inCircle(center, a.circleRadius ?? 3, this.player.pos2, PLAYER_RADIUS);
      } else inside = inArc(e.pos2, e.yaw, this.player.pos2, a.range, a.arcDeg ?? 90, PLAYER_RADIUS);
      if (!inside) continue;
      if (Math.abs(e.position.y - this.player.position.y) > 1.6 && a.shape === 'circle') continue; // jumped over a quake
      if (!b.tryHitPlayer()) continue;
      this.hitLocalPlayer(e, a.damage, !!a.heavy);
    }
  }

  /**
   * An enemy attack reached the local player (decided locally offline, by the server online). `from`: where it came from
   * when that isn't the enemy (a shot's path, an area's burst), for the guard's facing.
   */
  private hitLocalPlayer(e: Enemy, damage: number, heavy: boolean, attack?: string, from?: { x: number; z: number }): void {
    const c = this.player.combat;
    if (!c.alive) return;
    const src = from ?? e.position;
    const toward = new THREE.Vector2(src.x - this.player.position.x, src.z - this.player.position.z).normalize();
    const facingDot = toward.dot(this.player.forward());
    // The enemy's Strength against your Vitality: how hard the hit lands. Then armour (the defense of the gear worn),
    // which counts half against a spell; then the guard, by what hits and whether it's held with a shield
    // (GUARD_TAKEN, docs/ranged-enemies.md).
    const a = attack ? e.brain.attackById(attack) : null;
    const stats = characterStats(this.session);
    const landed = incomingDamage(damage, e.def.attributes.strength, this.session.attributeTotals().vitality, stats.defense, a?.projectile?.kind === 'spell');
    // Herenet, awake and rested, turns aside a blow that would leave you under a quarter of your health (docs/awakenings.md).
    const worn = wornAwakenings(this.session.gear().map((g) => g.item));
    const ward = worn.includes('herenet') && this.herenetRest <= 0 ? (dmg: number, hp: number, max: number) => herenetTurns(hp, max, dmg) : undefined;
    const out = c.receiveHit({ rawDamage: landed, facingDot, heavy, guard: guardKindOf(a), shield: stats.shield, ...(ward ? { ward } : {}) });
    // Signed in, the server grants Vitality XP when it sends the attack.
    if (this.mode !== 'account' && e.def.kind !== 'dummy') rewardHitTaken(this.session, damage);
    const sp = this.hud.project(this.camera, this.player.position, 2, window.innerWidth, window.innerHeight);
    if (out.turned) return this.herenetTurned(worn, sp);
    if (out.dodged) {
      if (sp.visible) this.hud.damageNumber(sp.x, sp.y, 'DODGED', 'info');
      // Embâcle, awake and rested: the enemy whose blow (not a shot) the roll carried you through is chilled. Online the
      // server sets the chill, and only for a signed-in character: it can't see a guest's gear (docs/awakenings.md).
      const blow = !from && !a?.projectile && e.def.kind !== 'dummy';
      if (blow && worn.includes('embacle') && this.embacleRest <= 0 && (!this.online.online || this.mode === 'account')) this.embacle(e);
      return;
    }
    this.audio.sfx(out.blocked ? 'block' : 'hurt');
    this.sinceDamage = 0;
    this.player.gathering = 0;
    this.gatherTarget = null;
    this.player.hitFlash = 0.15;
    this.hud.hurt(out.damage / Math.max(1, c.maxHealth), out.blocked);
    this.feel(struckFeel({ heavy, blocked: out.blocked, dodged: false, guardBroken: out.guardBroken, killed: out.killed }));
    const p = this.player.position.clone();
    p.y += 1.2;
    this.effects.impact(p, out.blocked ? '#7fdcff' : '#ff5a3a', out.blocked ? 10 : 8, heavy);
    if (out.guardBroken) this.effects.nova.play('shatter', p, { size: 2.2 });
    enemyStrikeFx(this.effects, e.spawn.type, p);
    if (sp.visible) this.hud.damageNumber(sp.x, sp.y, out.blocked ? `BLOCKED ${Math.round(out.damage)}` : out.guardBroken ? 'GUARD BROKEN' : `-${Math.round(out.damage)}`, 'player');
    if (out.killed) {
      this.deathTimer = 3.5;
      // Online, blows land behind an open window too: close it, so they see they've fallen (playtest, 11 Dec 2026).
      if (this.modal !== null) this.closeModal();
      if (this.mode !== 'account') this.session.data.stats.deaths++; // the server counts these for accounts
      this.lockTarget = null;
    }
  }

  /** Hildegicel melted into an enemy: the blade is a bare hilt for a while, unless Herenet made this swing ready. */
  private melted(e: Enemy): void {
    if (!this.bladeFree) this.hiltLeft = HILDEGICEL.hiltSeconds;
    const p = e.position.clone();
    p.y += 1.2 * e.def.scale;
    this.effects.impact(p, '#d8f3ff', 24, true);
    this.effects.impact(p, '#8fd8ff', 14, true);
    this.effects.vfx.burst('winter', p.clone().setY(e.position.y + 0.47), { scale: 0.45 });
  }

  /** Embâcle: the roll carried you through this enemy's blow, so it's chilled; then Embâcle rests (docs/awakenings.md). */
  private embacle(e: Enemy): void {
    this.embacleRest = EMBACLE.restSeconds;
    const p = e.position.clone();
    p.y += 1.1 * e.def.scale;
    chillPuff(this.effects, p, e.def.scale);
    // Offline the chill is ours to set; online the server sets it and sends it with the enemy's state.
    if (this.online.online) this.online.sendEmbacle(e.id);
    else e.brain.chill(EMBACLE.chillSeconds);
    const sp = this.hud.project(this.camera, e.position, 2 * e.def.scale, window.innerWidth, window.innerHeight);
    if (sp.visible) this.hud.damageNumber(sp.x, sp.y - 24, 'CHILLED', 'info');
  }

  /** Herenet turned a blow aside: it rests, and with the Hrofsele pair worn Hildegicel is ready at once. */
  private herenetTurned(worn: readonly string[], sp: { x: number; y: number; visible: boolean }): void {
    this.herenetRest = HERENET.restSeconds;
    const p = this.player.position.clone();
    p.y += 1.2;
    this.effects.impact(p, '#e9f7ff', 20, true);
    this.audio.sfx('block');
    if (sp.visible) this.hud.damageNumber(sp.x, sp.y, 'TURNED ASIDE', 'info');
    if (pairJoined('herenet', [...worn, keyAwakeningOf(this.weapon()) ?? ''])) {
      this.player.combat.cooldowns.hildegicel = 0;
      this.freeBlade = true;
      this.hud.toast('Herenet turned the blow aside. Hildegicel is ready.', 'good');
    }
    if (this.online.online) this.online.sendHerenet();
  }

  /** How rare an enemy comes this time, offline (automated browsers get plain ones, unless `?rare`). */
  private rollRarity(e: Enemy): EnemyRarity {
    const off = navigator.webdriver === true && !new URLSearchParams(location.search).has('rare');
    return off ? 'common' : rollEnemyRarity(Math.random(), ENEMIES[e.spawn.type]);
  }

  private respawnCheck(e: Enemy): void {
    if (e.brain.alive) return;
    // (Offline: this browser rolls whether it comes back rarer, as the server does online.)
    const r = respawnSecondsOf(e.def);
    if (r === null) return;
    const at = this.deadAt.get(e.id);
    if (at === undefined) {
      this.deadAt.set(e.id, this.session.data.playTime);
      return;
    }
    if (this.session.data.playTime - at > r && dist2(e.home, this.player.pos2) > 35) {
      e.setRarity(this.rollRarity(e));
      e.respawn();
      this.deadAt.delete(e.id);
    }
  }

  private updateHealthRegen(dt: number): void {
    const c = this.player.combat;
    this.sinceDamage += dt;
    // PROTOTYPE DECISION: no potions in the slice (alchemy deferred), so health recovers out of combat.
    const inVillage = dist2(this.player.pos2, ZONES[0].center) < ZONES[0].radius;
    if (c.alive && this.sinceDamage > 6) c.heal((inVillage ? 12 : 4) * dt);
    // The last potion's herbs (docs/alchemy.md): health over time, and the stats they raise until they wear off.
    const perMinute = this.session.brewEffects().healthPerMinute;
    if (c.alive && perMinute) c.heal((perMinute / 60) * dt);
    const working = !!this.session.activeBrew;
    if (this.brewWorking && !working) {
      this.applyCharacterStats();
      this.hud.toast('Your potion’s herbs have worn off.', 'info');
    }
    this.brewWorking = working;
  }
  private brewWorking = false;

  /**
   * What gear is made of, then one deposit or patch of each kind (the rest are built as you come near), a few a second once
   * the game is up: their shaders are ready long before the player puts something on or walks out to the new paths, and the
   * loading screen doesn't wait for them.
   */
  private async buildLooks(): Promise<void> {
    await this.buildGearLooks();
    const kinds = new Set<string>();
    for (const n of this.nodes) {
      const k = `${n.def.kind ?? ''}|${n.def.look ?? n.def.material}|${n.def.rarity ?? ''}`;
      if (!n.needsLook || kinds.has(k)) continue;
      kinds.add(k);
      await rest();
      n.ensureLook();
      await this.world.prepare([n.object]);
    }
  }

  /** What gear is drawn with, under the lamps of the preset drawn now: another preset has more or fewer, so other shaders. */
  private async buildGearLooks(): Promise<void> {
    for (const scrap of gearScraps()) {
      await rest();
      await this.world.prepare([scrap]);
    }
  }

  /**
   * Compile now what would otherwise compile the first time it's seen (docs/perf/2026-12-05-evaluation.md): one of each
   * effect out of sight, and everything hidden.
   */
  private async prewarm(): Promise<void> {
    const below = new THREE.Vector3(0, -60, 0);
    this.effects.slash(below, 0, { radius: 2, arcDeg: 90, tilt: 0, color: '#ffffff' });
    this.effects.ring(below, '#ffffff', 2);
    this.effects.sparks(below, '#ffffff', 4);
    this.effects.lightning(below, 2);
    this.effects.prewarm(below);
    await this.world.compileEverything();
  }

  /** E at one of Wheal Orla's ways (docs/mine.md): online the server moves us (and checks the winze's gate); offline, we go. */
  private goMine(op: MineOp): void {
    if (this.online.online) return op === 'enter' || op === 'leave' ? this.online.sendPocket(op) : this.online.sendPlace(op);
    const r = this.mine.localMove(op, this.session, this.player.pos2);
    if ('message' in r) this.hud.toast(r.message, 'info');
    else this.mineMoved(r.id, r.at);
  }

  /**
   * We're in another level of Wheal Orla, or back up (the server's word, or our own offline), standing at `at`. Without
   * `at` the shared world went: out of a hidden way, whose copy went with it. Down the mine we go on alone, and the server
   * takes us back there when it returns (docs/mine.md).
   */
  private mineMoved(id: PlaceId | null, at?: PlaceSpot): void {
    if (!at) {
      if (!this.mine.inCopy) return;
      id = null;
      at = this.mine.way!;
    }
    const changed = this.mine.moved(id);
    this.player.spawn(at.x, at.z, at.yaw);
    this.cam.snapBehind(at.yaw);
    this.lockTarget = null;
    this.gatherTarget = null;
    this.player.gathering = 0;
    if (changed) {
      this.world.setUnderground(id !== null);
      this.zone = zoneAt(this.player.pos2);
      this.hud.zoneBanner(this.mine.zone() ?? this.zone);
    }
  }

  /** The server moved us into or out of the Foundry Depths, or our copy changed (a door opened). */
  private depthsChanged(view: DepthsView | null, at?: { x: number; z: number; yaw: number }): void {
    // Nothing to do for a player who isn't down there (e.g. any disconnect says "not in a copy").
    if (!view && !this.depths.inside) return;
    const before = this.depths.view?.open ?? [];
    const hardened = this.depths.view?.hardened ?? 0;
    const change = this.depths.apply(view);
    if (at) {
      this.player.spawn(at.x, at.z, at.yaw);
      this.cam.snapBehind(at.yaw);
      this.lockTarget = null;
      this.gatherTarget = null;
      this.player.gathering = 0;
    }
    if (change) {
      this.world.setUnderground(change === 'entered');
      this.zone = zoneAt(this.player.pos2);
      this.hud.zoneBanner(change === 'entered' ? DEPTHS_ZONE : this.zone);
    }
    const room = view ? this.depths.opened(before, view.open) : null;
    if (room && !change) this.hud.toast(`A gate grinds open: ${room.name}.`, 'good');
    if ((view?.hardened ?? 0) > hardened) this.hud.toast(`A pig got back in: the Sow heals and hardens (${view!.hardened}). Break them before they reach it.`, 'warn');
  }

  private updateDeath(rawDt: number): void {
    const c = this.player.combat;
    this.hud.showDeath(!c.alive);
    if (c.alive) return;
    this.deathTimer -= rawDt;
    if (this.deathTimer <= 0) {
      // In the Depths, at the foot of the stairs (the party fights on); else by the forge.
      const at = this.depths.respawn ?? this.mine.respawn ?? { x: RESPAWN_POINT.x, z: RESPAWN_POINT.z, yaw: 0 };
      this.player.spawn(at.x, at.z, at.yaw);
      c.revive();
      if (!this.online.online) for (const e of this.enemies) if (e.brain.alive) e.respawn();
      this.cam.snapBehind(at.yaw);
      this.hud.toast(this.depths.inside ? 'You come round at the foot of the stairs. Nothing was lost.' : this.mine.inside ? 'You come round where you came down. Nothing was lost.' : 'You wake by the forge. Nothing was lost.', 'info');
    }
  }

  // ---------------- Interaction ----------------
  private nearestInteractable(): { kind: Interact; id: string; label: string; node?: ResourceNode } | null {
    const p = this.player.pos2;
    let best: { kind: Interact; id: string; label: string; node?: ResourceNode; d: number } | null = null;
    const consider = (kind: Interact, id: string, label: string, d: number, node?: ResourceNode) => {
      if (!best || d < best.d) best = { kind, id, label, d, node };
    };
    for (const n of this.npcs) {
      // From their post, as the rules measure it (they come back to it when someone is near).
      const d = dist2(n.home, p);
      if (n.talkable && d < 3) consider('npc', n.id, n.id === 'bram' ? `Trade with ${n.name}` : `Talk to ${n.name}`, d);
    }
    const da = dist2(FORGE_ANVIL, p);
    if (da < 2.8) consider('anvil', 'anvil', 'Use the forge', da);
    // The workbench (Crafting), on the forge's ground floor.
    const dw = dist2(WORKBENCH, p);
    if (dw < 2.2 && this.player.position.y - terrainHeight(WORKBENCH.x, WORKBENCH.z) < 1) consider('bench', 'bench', 'Use the workbench', dw - 0.6);
    const db = dist2(CONTRACT_BOARD, p);
    if (db < RANGE.board) consider('board', 'board', 'Read the contract board', db);
    for (const m of BENCH_MARKS) {
      const d = dist2(m.pos, p);
      if (d < MARK_RANGE - 0.2) consider('mark', m.id, this.session.data.marks?.includes(m.id) ? 'Read the bench mark again' : 'Read the bench mark', d - 0.3);
    }
    for (const c of [...CONTAINERS, ...POCKET_CHESTS]) {
      const d = dist2(c.pos, p);
      if (d >= SEARCH_RANGE - 0.2 || Math.abs(this.player.position.y - (terrainHeight(c.pos.x, c.pos.z) + c.floor)) > SEARCH_HEIGHT) continue;
      // A hidden way's chest opens once (docs/pockets.md).
      const secret = POCKET_CHESTS.find((q) => q.id === c.id);
      if (secret) {
        // A kept way's chest is shut while its keeper stands.
        const keeper = POCKET_KEEPERS[secret.pocket];
        const kept = !!keeper && this.enemies.some((e) => e.spawn.type === keeper.type && e.sim.brain.alive);
        consider('search', c.id, pocketLooted(this.session, secret.pocket) ? 'Empty: you’ve taken what it held' : kept ? 'Shut while its keeper stands' : 'Open the chest', d);
        continue;
      }
      const wait = containerCooldown(this.session, c.id);
      const what = c.kind === 'barrel' ? 'the barrels' : c.kind === 'chest' ? 'the chest' : 'the hidden cache';
      consider('search', c.id, wait > 0 ? `Searched · refills in ${Math.ceil(wait / 60)} min` : `Search ${what}`, d);
    }
    for (const it of INSPECTABLES) {
      const d = dist2(it.pos, p);
      if (d < 1.4 && Math.abs(this.player.position.y - it.floor) < 1) consider('inspect', it.id, it.label, d - 0.5);
    }
    // Playtest 3 Dec: something on the ground.
    const drop = this.ground.nearest(p);
    if (drop && (drop.local || !GUESTS_ONLY)) consider('pickup', drop.local ? `local:${drop.id}` : drop.id, drop.local || this.mode === 'account' ? `Pick up ${drop.view.name}` : `${drop.view.name} · sign in to pick it up`, drop.d - 0.3);
    for (const n of this.nodes) {
      const d = dist2(n.pos2, p);
      if (d < 2.6) {
        const rt = nodeState(this.session.data, n.def.id);
        const label = rt.charges > 0 ? `Gather · ${n.traits.label}${this.toolNote(n)}` : `Depleted · regrows in ${Math.max(0, Math.ceil(rt.respawnAt - this.session.data.playTime))}s`;
        consider('node', n.def.id, label, d, n);
      }
    }
    // The way down into the Foundry Depths, and back up.
    const mp = this.mine.prompt(p, this.session);
    if (mp) consider('mine', mp.op, mp.label, mp.d);
    const dp = this.depths.prompt(p, this.online.online);
    if (dp) consider('depths', dp.op, dp.label, dp.d);
    // The player you're looking straight at, only when nothing else is in reach: someone at Bram's stall mustn't block it.
    if (!best && this.started) {
      const seen = lookedAtPlayer(this.camera, [...this.online.remotes.values()].filter((r) => r.state), this.player.position);
      if (seen) consider('player', seen.id, `View ${seen.name}`, 0.5);
    }
    return best;
  }

  /** Hold E (with nothing open) for the emote wheel; let go to play what's pointed at (ui/EmoteWheel.ts). */
  private updateEmoteWheel(dt: number): void {
    const w = this.emoteWheel;
    const held = this.input.held('interact');
    if (w.isOpen) {
      // Letting go plays what's pointed at (or keeps it open to click); pressing E again puts it away.
      if (!held && this.eWasHeld) w.release();
      else if (held && !this.eWasHeld) {
        w.close();
        this.eWaitRelease = true;
      }
      if (this.modal !== null || !this.player.combat.alive) w.close();
    } else if (held && !this.eWaitRelease && this.modal === null && this.started && !this.chat.typing && this.player.combat.alive) {
      this.eHeld += dt;
      if (this.eHeld >= EMOTE_HOLD) w.open();
    }
    if (!held) {
      this.eHeld = 0;
      this.eWaitRelease = false;
    }
    this.eWasHeld = held;
  }

  private updateInteraction(): void {
    const c = this.player.combat;
    if (!c.alive || this.player.gathering > 0) {
      this.hud.setPrompt(null);
      return;
    }
    const it = this.nearestInteractable();
    this.hud.setPrompt(it?.label ?? null);
    // The rarity ring shows only under the node you're aiming at (docs/first-hour.md).
    const aimed = it?.kind === 'node' ? (it.node ?? null) : null;
    if (aimed !== this.aimedNode) {
      this.aimedNode?.showMark(false);
      aimed?.showMark(true);
      this.aimedNode = aimed;
    }
    if (!it || !this.input.pressed('interact') || c.phase !== 'idle') return;
    if (it.kind === 'npc') {
      if (it.id === 'orla') this.openOrla();
      else if (it.id === 'ubrella') this.openUbrella();
      else this.openMerchant();
    } else if (it.kind === 'anvil') {
      this.openForge();
    } else if (it.kind === 'bench') {
      this.openWorkbench();
    } else if (it.kind === 'board') {
      this.openContracts();
    } else if (it.kind === 'mark') {
      void this.readMark(it.id);
    } else if (it.kind === 'search') {
      if (containerCooldown(this.session, it.id) > 0) this.hud.toast('Already searched. It refills over time.', 'info');
      else void this.act({ k: 'search', id: it.id });
    } else if (it.kind === 'mine') {
      this.goMine(it.id as MineOp);
    } else if (it.kind === 'depths') {
      if (this.online.online) this.online.sendDepths(it.id as 'enter' | 'leave');
      else this.hud.toast('The Foundry Depths are run by the shared world: they open when you’re online.', 'info');
    } else if (it.kind === 'inspect') {
      this.openInspect(it.id);
    } else if (it.kind === 'player') {
      this.openPlayer(it.id);
    } else if (it.kind === 'pickup') {
      if (it.id.startsWith('local:') || this.mode === 'account') void this.act({ k: 'pickup', drop: it.id.replace(/^local:/, '') });
      else this.hud.toast('Sign in to pick up what other players drop.', 'info');
    } else if (it.kind === 'node' && it.node) {
      const rt = nodeState(this.session.data, it.id);
      if (rt.charges <= 0) {
        this.hud.toast('This deposit is depleted. It will replenish.', 'info');
        return;
      }
      const node = it.node;
      // Put the right tool in its slot first, then check its tier against the node (stage 3).
      void this.readyTool(node.def.material).then((ready) => {
        if (!ready || this.gatherTarget || this.player.gathering > 0) return;
        const plan = gatherPlan(this.session, node.def);
        if (plan.rules && !plan.rules.can) {
          this.hud.toast(plan.rules.reason, 'warn');
          return;
        }
        this.player.gatherTotal = plan.seconds;
        this.player.gatherKind = plan.kind;
        this.player.gatherTool = plan.kind ? (this.session.tool(plan.kind).item ?? null) : null;
        this.player.gathering = plan.seconds;
        this.gatherTarget = node;
        this.player.yaw = yawTo(this.player.pos2, node.pos2);
      });
    }
  }

  private updateGathering(_dt: number): void {
    if (!this.gatherTarget) {
      this.hud.setGather(null);
      return;
    }
    if (this.player.gathering > 0) {
      this.hud.setGather(1 - this.player.gathering / this.player.gatherTotal);
      return;
    }
    const n = this.gatherTarget;
    this.gatherTarget = null;
    this.hud.setGather(null);
    if (nodeState(this.session.data, n.def.id).charges <= 0) return;
    // The quantity, quality and toast come from the rules (on the server when signed in).
    void this.readyTool(n.def.material)
      .then((ready) => (ready ? this.act({ k: 'gather', node: n.def.id }) : null))
      .then((r) => {
      if (!r?.ok) return;
      if (r.mishap) this.mishapFx(n, r.mishap);
      else this.gatherFx(n);
    });
  }

  /**
   * Music follows the situation: the area's own, battle music while enemies are fighting you or you
   * were just hit (until a calm spell), and a boss's music while one is engaged.
   */
  private pickMusic(dt: number): MusicChoice {
    const near = fightAround(this.enemies, this.player.pos2);
    return this.musicDirector.update(dt, { area: this.depths.inside || this.mine.inside ? 'depths' : this.zone.id, ...near, sinceHurt: this.sinceDamage });
  }

  /** Use a potion (keys 5 / 6, or from the Inventory screen). */
  private usePotion(item: string): Promise<unknown> {
    if (!this.player.combat.alive) return Promise.resolve();
    const mix = mixToDrink(this.session.inventory, item as ConsumableId);
    return this.act({ k: 'consume', item, ...(mix === undefined ? {} : { mix }) });
  }

  /** A risky stroke went wrong: a snapped tool, or a vein that crumbled (stage 3). */
  private mishapFx(n: ResourceNode, what: 'tool_broke' | 'node_lost'): void {
    const p = new THREE.Vector3(n.def.pos.x, terrainHeight(n.def.pos.x, n.def.pos.z) + 0.9, n.def.pos.z);
    this.audio.sfx('mine');
    if (what === 'tool_broke') {
      this.effects.sparks(p, '#ffd0a0', 18, 3.5);
      this.cam.addShake(shakeFor(0.1, this.settings.reducedShake));
    } else {
      this.effects.sparks(p, '#8a8076', 26, 2.5);
      this.effects.ring(p, '#8a8076', 1.8, 0.5);
    }
  }

  /**
   * The prompt's note on the tool for a node (stage 3): the tier it needs when yours won't do,
   * or that the stroke is risky when yours is a tier or two short. Nothing when it's clean.
   */
  private toolNote(n: ResourceNode): string {
    const plan = gatherPlan(this.session, n.def);
    if (!plan.kind) return '';
    if (plan.tier <= 0) return plan.broken ? ` · your ${TOOL_NAME[plan.kind]} is broken` : ` · needs a ${TOOL_NAME[plan.kind]}`;
    if (!plan.rules) return '';
    if (!plan.rules.can) return ` · needs a tier ${plan.rules.need} ${TOOL_NAME[plan.kind]} (yours: ${plan.tier})`;
    if (plan.rules.gap > 0) return ` · risky with a tier ${plan.tier} ${TOOL_NAME[plan.kind]} (needs ${plan.rules.need})`;
    return '';
  }

  /** Sound and particles of a successful gather; a felled tree crashes down a moment later. */
  private gatherFx(n: ResourceNode): void {
    const p = new THREE.Vector3(n.def.pos.x, terrainHeight(n.def.pos.x, n.def.pos.z) + 0.9, n.def.pos.z);
    if (n.def.material === 'ironwood' || n.def.kind === 'tree') {
      this.audio.sfx('chop');
      this.effects.sparks(p, '#c8935a', 12, 3); // wood chips
      if (nodeState(this.session.data, n.def.id).charges <= 0) {
        this.audio.sfx('treeFall');
        window.setTimeout(() => {
          // Leaves and dust where the crown lands.
          const land = p.clone().add(new THREE.Vector3(0, 0.4, 0));
          this.effects.sparks(land, '#6f8f3a', 26, 5);
          this.effects.sparks(land, '#b49a78', 16, 3);
          this.effects.ring(land, '#b49a78', 3.2, 0.7);
          this.cam.addShake(shakeFor(0.12, this.settings.reducedShake));
        }, 1000);
      }
    } else if (n.def.material === 'emberleaf' || n.def.kind === 'patch') {
      this.audio.sfx('herb');
      this.effects.sparks(p, '#ffb347', 10, 1.6); // warm leaf motes
      this.effects.sparks(p, '#6f8f3a', 8, 2);
    } else if (n.def.material === 'ironglass') {
      this.audio.sfx('crystal');
      this.effects.sparks(p, '#7fdcff', 14, 2.5);
    } else {
      this.audio.sfx('mine');
      this.effects.sparks(p, '#ffb06a', 8, 3); // sparks off the pick
      this.effects.sparks(p, '#8a8076', 10, 2); // rock chips
    }
  }

  /**
   * Gathering needs the right tool in the tool slot. If it's in the bag instead, equip the
   * best one first (an ordinary equip action), so players don't have to swap tools by hand.
   */
  private async readyTool(material: string): Promise<boolean> {
    const kind = toolFor(material);
    if (!kind || this.session.toolPower(kind) > 0) return true; // a working tool is already in its slot
    // The best unbroken tool of the kind in the bag goes into that kind's slot.
    const inv = this.session.inventory;
    const best = Object.values(inv.items)
      .filter((i) => toolPower(i, kind) > 0 && !isBroken(inv, i.itemId))
      .sort((a, b) => toolPower(b, kind) - toolPower(a, kind))[0];
    if (!best) {
      const broken = Object.values(inv.items).some((i) => toolPower(i, kind) > 0);
      this.hud.toast(broken ? `Your ${TOOL_NAME[kind]} is broken. Repair it at the anvil, or make a lashed one at the workbench.` : `You need a ${TOOL_NAME[kind]} for this.`, 'warn');
      return false;
    }
    return (await this.act({ k: 'equip', item: best.itemId, slot: TOOL_SLOT[kind] })).ok;
  }

  // ---------------- Presentation helpers ----------------
  /** The bench marks the quest asks for now and hasn't got yet. */
  private marksWanted(): string[] {
    const o = this.session.step()?.objective;
    return o?.type === 'marks' ? o.ids.filter((id) => !this.session.data.marks?.includes(id)) : [];
  }
  private objectivePos(): { x: number; z: number } | null {
    const step = this.session.step();
    if (!step) return null;
    switch (step.marker) {
      case 'orla':
        return NPCS.orla.pos;
      case 'bram':
        return NPCS.bram.pos;
      case 'forge':
        return FORGE_ANVIL;
      case 'bench':
        return WORKBENCH;
      case 'mark': {
        // The nearest of the stones still to read.
        const left = this.marksWanted().flatMap((id) => benchMark(id)?.pos ?? []);
        return left.sort((a, b) => dist2(a, this.player.pos2) - dist2(b, this.player.pos2))[0] ?? null;
      }
      case 'trail':
        return this.enemies.find((e) => e.spawn.type === 'scavenger' && e.brain.alive)?.pos2 ?? { x: 8, z: 58 };
      case 'foundry':
        return ENEMY_SPAWNS.find((s) => s.type === 'warden')!.pos;
      case 'quarry': {
        if (step.objective.type !== 'have') return null;
        const totals = this.session.totals();
        const need = Object.entries(step.objective.items).filter(([k, v]) => (totals[k] ?? 0) < v).map(([k]) => k);
        let best: { x: number; z: number } | null = null;
        let bd = Infinity;
        for (const n of this.nodes) {
          if (!need.includes(n.def.material)) continue;
          if (nodeState(this.session.data, n.def.id).charges <= 0) continue;
          const d = dist2(n.pos2, this.player.pos2);
          if (d < bd) {
            bd = d;
            best = n.pos2;
          }
        }
        return best;
      }
      default:
        return null;
    }
  }

  /** What the map of the area shows that moves (ui/AreaMap.ts). */
  private mapState(): MapState {
    const p = this.player.position;
    const here = placeAt(this.player.pos2)?.id ?? null;
    return {
      x: p.x,
      z: p.z,
      yaw: this.player.yaw,
      objective: here ? null : this.objectivePos(),
      party: [...this.online.remotes.values()].filter((r) => r.state && this.party.has(r.id) && (placeAt(r.pos2)?.id ?? null) === here).map((r) => ({ name: r.name, x: r.position.x, z: r.position.z })),
      doors: this.depths.view ? new Set(this.depths.view.open) : null,
      // The area under the player now, not this.zone: that is only updated while the game runs, so behind the map, just
      // after a jump (a teleport), it can still name the last area.
      where: (this.depths.inside ? DEPTHS_ZONE : (this.mine.zone() ?? zoneAt(this.player.pos2))).name,
    };
  }

  private drawMinimap(): void {
    const markers: Array<{ x: number; z: number; color: string; r?: number }> = [];
    for (const e of this.enemies) if (e.brain.alive && e.def.kind !== 'dummy' && dist2(e.pos2, this.player.pos2) < 80) markers.push({ x: e.position.x, z: e.position.z, color: e.def.kind === 'elite' ? '#ff5a3a' : '#d24a3a', r: e.def.kind === 'elite' ? 4 : 2.5 });
    for (const n of this.npcs) markers.push({ x: n.pos2.x, z: n.pos2.z, color: '#e6e1d8', r: 3 });
    // Only nearby nodes (the world has hundreds of trees): what the minimap actually shows.
    for (const n of this.nodes) if (dist2(n.pos2, this.player.pos2) < 60 && nodeState(this.session.data, n.def.id).charges > 0) markers.push({ x: n.pos2.x, z: n.pos2.z, color: n.def.rarity ? (RARITY.find((r) => r.id === n.def.rarity)?.color ?? '#b9b4aa') : n.def.material === 'ironglass' ? '#4fe3ff' : n.def.material === 'iron_ore' ? '#b0702e' : n.def.material === 'emberleaf' ? '#ffb347' : '#8a5a2a', r: 1.6 });
    markers.push({ x: FORGE_ANVIL.x, z: FORGE_ANVIL.z, color: '#ff8a3d', r: 2 });
    // Other players in blue, party members in green.
    for (const r of this.online.remotes.values()) if (r.state) markers.push({ x: r.position.x, z: r.position.z, color: this.party.has(r.id) ? '#8ad67a' : '#5ad1ff', r: 3 });
    this.hud.drawMinimap({ x: this.player.position.x, z: this.player.position.z, yaw: this.player.yaw }, this.cam.yaw, markers, this.depths.inside || this.mine.inside ? null : this.objectivePos(), this.maps.imageAt(this.player.pos2));
  }

  /** Where an enemy's label goes (reused each frame). */
  private readonly labelSpot = new THREE.Vector3();
  private updateLabels(): void {
    const w = window.innerWidth;
    const hgt = window.innerHeight;
    const show = this.modal === null && this.started;
    for (const e of this.enemies) {
      const id = `e:${e.id}`;
      const d = dist2(e.pos2, this.player.pos2);
      const engaged = e.brain.alive && (d < 16 || this.lockTarget === e) && (e.brain.state !== 'idle' && e.brain.state !== 'patrol' || d < 9 || this.lockTarget === e || e.brain.health < e.def.maxHealth);
      // The name and level show from further away than the health bar, so you can size a fight up.
      const named = e.brain.alive && (d < 28 || this.lockTarget === e);
      if (!show || !named) {
        this.hud.hideLabel(id);
        continue;
      }
      const el = this.hud.label(id, () => {
        const fill = h('div', { class: 'fill', style: 'background:linear-gradient(90deg,#8e2a1e,#d24a3a)' });
        const st = h('div', { class: 'state' });
        const lv = h('span', { class: 'lv', 'data-testid': `enemy-level-${e.id}` }, e.def.kind === 'dummy' ? '' : `Lv ${e.def.level}`);
        return h(
          'div',
          { class: `enemy-bar ${e.def.kind === 'elite' ? 'elite' : ''}` },
          h('div', { class: 'nm' }, lv, h('span', { class: 'tag rar', 'data-testid': `enemy-rarity-${e.id}` }), e.def.kind === 'elite' ? h('span', { class: 'tag' }, 'ELITE') : null, h('span', null, e.def.name)),
          h('div', { class: 'bar' }, fill),
          st,
        );
      });
      (el.querySelector('.bar') as HTMLElement).style.visibility = engaged ? '' : 'hidden';
      const lvEl = el.querySelector('.lv') as HTMLElement;
      if (e.def.kind !== 'dummy') lvEl.textContent = `Lv ${e.def.level}`; // the area's level can change (adaptive world)
      lvEl.style.color = levelColor(e.def.level - this.session.data.progression.adventurer.rank);
      // A rarer one (enemyRarity.ts): its rarity, in its colour, and the bar's edge in it too.
      const rar = el.querySelector('.rar') as HTMLElement;
      const rt = e.rarity === 'common' ? null : ENEMY_RARITY[e.rarity];
      rar.textContent = rt ? rt.label.toUpperCase() : '';
      rar.style.display = rt ? '' : 'none';
      if (rt) rar.style.cssText = `color:${rt.color};border-color:${rt.color};text-shadow:0 0 6px ${rt.color}`;
      el.style.setProperty('--rar', rt ? rt.color : 'transparent');
      const sp = this.hud.project(this.camera, e.labelPoint(this.labelSpot), 0, w, hgt);
      el.style.display = sp.visible ? '' : 'none';
      el.style.left = `${sp.x}px`;
      el.style.top = `${sp.y}px`;
      (el.querySelector('.fill') as HTMLElement).style.width = `${(e.brain.health / e.def.maxHealth) * 100}%`;
      const b = e.brain;
      const state =
        e.def.kind === 'dummy'
          ? 'TRAINING (no mastery XP)'
          : b.state === 'stagger'
            ? 'STAGGERED'
            : b.state === 'guard'
              ? 'GUARDING'
              : b.state === 'telegraph' && b.attack
                ? b.attack.name.toUpperCase()
                : b.phase2
                  ? 'OVERHEATED'
                  : '';
      (el.querySelector('.state') as HTMLElement).textContent = state;
    }
    for (const n of this.npcs) {
      const id = `n:${n.id}`;
      const d = dist2(n.pos2, this.player.pos2);
      if (!show || d > 22) {
        this.hud.hideLabel(id);
        continue;
      }
      const npc = NPCS[n.id as keyof typeof NPCS] ?? TOWNSFOLK[n.id as TownsfolkId];
      const el = this.hud.label(id, () => h('div', { class: 'npc-label' }, h('div', { class: 'mk' }), h('div', { class: 'nm' }, npc.name), h('div', { class: 'rl' }, npc.role)));
      const sp = this.hud.project(this.camera, n.object.position, n.labelHeight, w, hgt);
      el.style.display = sp.visible ? '' : 'none';
      el.style.left = `${sp.x}px`;
      el.style.top = `${sp.y}px`;
      const marker = this.session.step()?.marker;
      (el.querySelector('.mk') as HTMLElement).textContent = marker === n.id ? '!' : '';
    }
    for (const r of this.online.remotes.values()) {
      const id = `p:${r.id}`;
      const d = dist2(r.pos2, this.player.pos2);
      if (!show || !r.state || d > 45) {
        this.hud.hideLabel(id);
        continue;
      }
      const el = this.hud.label(id, () => h('div', { class: 'player-label' }, h('div', { class: 'ttl' }), h('div', { class: 'nm' }, r.name), h('div', { class: 'gt' }), h('div', { class: 'bar' }, h('div', { class: 'fill' }))));
      // Their title over the name and guild under it (docs/guilds.md); written only when changed, to spare the layout.
      setText(el.querySelector('.ttl') as HTMLElement, titleName(r.state.ttl) ?? '');
      setText(el.querySelector('.gt') as HTMLElement, r.state.gt ? `‹${r.state.gt}›` : '');
      const sp = this.hud.project(this.camera, r.position, 2.2, w, hgt);
      el.style.display = sp.visible ? '' : 'none';
      el.style.left = `${sp.x}px`;
      el.style.top = `${sp.y}px`;
      (el.querySelector('.fill') as HTMLElement).style.width = `${Math.max(0, (r.state.hp / Math.max(1, r.state.mhp)) * 100)}%`;
      el.classList.toggle('down', !r.alive);
    }
    this.updateBubbles(show, w, hgt);
    // Players who left: drop their name tags and bubbles.
    this.hud.pruneLabels('p:', (id) => this.online.remotes.has(id));
    this.hud.pruneLabels('b:', (id) => id === 'me' || this.online.remotes.has(id));
    this.hud.setReticle(show && this.lockTarget ? this.hud.project(this.camera, this.lockTarget.position, 1.2 * this.lockTarget.def.scale, w, hgt) : null);
  }

  /** Speech bubbles over players who spoke nearby, and the emotes they are playing (docs/chat.md). */
  private updateBubbles(show: boolean, w: number, hgt: number): void {
    const people: Array<{ id: string | null; key: string; pos: THREE.Vector3; moving: boolean; set: (e: string | null) => void }> = [
      { id: this.online.myId, key: 'b:me', pos: this.player.position, moving: this.player.speedNow > 0.3 || this.player.combat.phase !== 'idle', set: (e) => (this.player.emote = e) },
      ...[...this.online.remotes.values()].map((r) => ({ id: r.id, key: `b:${r.id}`, pos: r.position, moving: !r.state || r.state.spd > 0.3 || r.state.ph !== 'idle', set: (e: string | null) => (r.emote = e) })),
    ];
    for (const p of people) {
      if (p.moving) this.chat.stopEmote(p.id);
      p.set(this.chat.emoteOf(p.id));
      const text = show ? this.chat.bubbleFor(p.id) : null;
      if (!text || dist2({ x: p.pos.x, z: p.pos.z }, this.player.pos2) > 40) {
        this.hud.hideLabel(p.key);
        continue;
      }
      const el = this.hud.label(p.key, () => h('div', { class: 'bubble', 'data-testid': `bubble-${p.key === 'b:me' ? 'me' : p.id}` }));
      if (el.textContent !== text) el.textContent = text;
      const sp = this.hud.project(this.camera, p.pos, 2.75, w, hgt);
      el.style.display = sp.visible ? '' : 'none';
      el.style.left = `${sp.x}px`;
      el.style.top = `${sp.y}px`;
    }
  }

  // ---------------- Debug / automation hooks ----------------
  private exposeDebug(): void {
    const api = {
      state: () => {
        const c = this.player.combat;
        return {
          modal: this.modal,
          started: this.started,
          pos: { x: +this.player.position.x.toFixed(2), y: +this.player.position.y.toFixed(2), z: +this.player.position.z.toFixed(2) },
          yaw: this.player.yaw,
          phase: c.phase,
          attack: c.attack?.id ?? null,
          health: c.health,
          maxHealth: c.maxHealth,
          maxStamina: c.stamina.max,
          attributes: JSON.parse(JSON.stringify(this.session.attributes)) as Record<string, { level: number; xp: number }>,
          stamina: +c.stamina.current.toFixed(3),
          quest: { step: this.session.step()?.id ?? 'complete', index: this.session.data.quest.stepIndex },
          totals: this.session.totals(),
          coins: this.session.inventory.coins,
          equipped: this.weapon() ? { id: this.weapon()!.itemId, name: this.weapon()!.displayName, damage: this.weapon()!.result.damage, source: this.weapon()!.source, imbuements: this.weapon()!.result.imbuements } : null,
          items: this.session.inventory.itemOrder.length,
          mastery: { smith: this.session.smithMastery, longsword: this.session.weaponLevel },
          zone: this.zone.id,
          audio: this.audio.debug(),
          music: this.musicDirector.state(),
          lock: this.lockTarget?.id ?? null,
          world: { status: this.online.status, id: this.online.myId, name: this.started ? this.characterName : this.playerName, account: this.accounts?.username ?? null, mode: this.mode, others: [...this.online.remotes.values()].map((r) => ({ id: r.id, name: r.name, x: +r.position.x.toFixed(1), z: +r.position.z.toFixed(1), hp: r.state?.hp ?? null, mdl: r.state?.mdl ?? null, lk: r.state?.wpn?.lk ?? null })) },
          character: this.character,
          enemies: this.enemies.map((e) => ({ id: e.id, type: e.spawn.type, state: e.brain.state, hp: +e.brain.health.toFixed(1), x: +e.position.x.toFixed(1), z: +e.position.z.toFixed(1) })),
          shots: { flying: this.enemyShots.flying, loosed: this.enemyShots.loosed },
        };
      },
      perf: () => {
        const s = this.perf.snapshot();
        const f = this.perfFrames.slice(-300);
        const avg = f.reduce((a, b) => a + b, 0) / Math.max(1, f.length);
        const sorted = [...f].sort((a, b) => b - a);
        const worst = sorted.slice(0, Math.max(1, Math.floor(f.length * 0.01)));
        const worstAvg = worst.reduce((a, b) => a + b, 0) / Math.max(1, worst.length);
        return { ...s, wallFps: 1000 / avg, wallLow1: 1000 / worstAvg, wallSamples: f.length };
      },
      key: (code: string, down: boolean) => this.input.simulate(code, down),
      save: () => (this.save('debug'), this.lastSave),
      settings: (s: Partial<Settings>) => {
        this.settings = { ...this.settings, ...s, ...(s.quality ? { picked: true } : {}) };
        this.applySettings();
      },
      /** The graphics as they're drawn now, and whether they're automatic. */
      graphics: () => ({ preset: this.drawn, scale: this.drawnScale, automatic: !this.settings.picked, changing: this.preset !== this.drawn }),
    };
    const dev = {
      /** Type a line into the chat, as if typed and sent (docs/chat.md). */
      chat: (text: string) => this.chat.submit(text),
      teleport: (x: number, z: number) => {
        this.player.spawn(x, z, this.player.yaw);
        return terrainHeight(x, z);
      },
      // Grants only work on guest characters: an account character belongs to the server.
      give: (material: 'iron_ore' | 'ironwood' | 'ironglass' | 'binding_flux', qty: number, quality = 0.6) => this.mode !== 'account' && this.session.gather('debug', material, qty, quality, {}),
      coins: (n: number) => (this.mode !== 'account' ? (this.session.addCoins(n), true) : false),
      // A found blueprint (guests only, like the other grants): returns its scroll id.
      blueprint: (area: BlueprintArea = 'trail', seed = `debug-${Date.now()}`, level = 5, depth?: number) =>
        this.mode !== 'account' ? this.session.addBlueprint(foundBlueprint(seed, { area, source: 'chest', sourceId: 'debug', level, ...(depth ? { depth } : {}) })) : null,
      act: (a: CharAction) => this.act(a),
      // Worn armour drawn on the player's own body, and on other players' (skinned pieces added to them).
      skinnedArmour: () => countSkinnedArmour(this.player.object),
      remoteArmour: () => [...this.online.remotes.values()].reduce((n, r) => n + countSkinnedArmour(r.object), 0),
      // Make a standard item, put it in the bag and equip it (guests only, like the other grants).
      wear: async (bp: string) => {
        if (this.mode === 'account') return false;
        const r = grantItem(createInventory('debug'), `debug-${bp}-${Date.now()}`, bp, Date.now());
        const id = r.ok && r.item ? this.session.receiveItem(r.item, 'debug') : null;
        return id ? (await this.act({ k: 'equip', item: id })).ok : false;
      },
      heal: () => this.player.combat.revive(),
      /** Where the bench marks stand (docs/bench-marks.md), for tests. */
      marks: () => BENCH_MARKS.map((m) => ({ id: m.id, place: m.place, x: m.pos.x, z: m.pos.z, yaw: m.yaw })),
      /** The best layout of a careful cut on this character's next hide (frontier stage 6b), for tests. */
      cutLayout: (bp: string, pattern: string) => cutBoardFor(this.session.inventory, bp, pattern)?.best.layout ?? null,
      /** Where another player's chest is on the screen (clientX/Y), for clicking them in tests. */
      screenOf: (name: string) => {
        const r = [...this.online.remotes.values()].find((o) => o.name === name);
        if (!r) return null;
        const v = r.position.clone().setY(r.position.y + 1.2).project(this.camera);
        const rect = this.renderer.domElement.getBoundingClientRect();
        return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
      },
      // Start a raid now, with a short warning (local test servers only).
      raid: (warn = 3) => this.online.client?.send({ t: 'debugRaid', warn }),
      // Beat the first two rooms of our copy of the Depths, and the Sow too with `boss` (local test servers only).
      depthsSkip: (boss = false) => this.online.client?.send(boss ? { t: 'debugDepths', boss: true } : { t: 'debugDepths' }),
      hurt: (n: number) => (this.player.combat.health = Math.max(1, this.player.combat.health - n)),
      face: (yaw: number) => {
        this.player.yaw = yaw;
        this.cam.snapBehind(yaw);
      },
      session: () => this.session,
      game: this,
      // Awakenings (docs/awakenings.md): a hidden way's named pattern as a scroll, and a clean hand for a pattern's next board.
      named: (id: string) => {
        const bp = namedBlueprint(id);
        return bp && this.mode !== 'account' ? this.session.addBlueprint(bp) && bp.id : null;
      },
      cleanStrikes: (blueprintId: string, heat: 'dull' | 'cherry' | 'bright') => cleanStrikes(boardFor(this.session.inventory, blueprintId), heat, this.session.data.progression.professions.blacksmithing?.mastery ?? 0),
    };
    (window as unknown as { __alloy: unknown }).__alloy = this.debug ? { ...api, ...dev } : api;
  }
}
