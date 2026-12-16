/**
 * Enemy archetypes and a small explicit AI state machine (GDD 3.1, 6.1 "small explicit
 * ability/state machine first"). Pure logic: the client maps intents to movement.
 */
import type { EnemyRarity } from './enemyRarity';
import type { DamageType } from '@alloy/item-gen';
import type { AttributeLevels } from './attributes';
import { SwingTracker, type GuardKind } from './combat';
import { ELEMENT, type SkillElement } from './elements';
import { BOSS_RESPAWN_SECONDS, FRONTIER_ENEMIES } from './frontierEnemies';
import { PIG, SOW } from './sow';

export { BOSS_RESPAWN_SECONDS };

export type EnemyState =
  | 'idle'
  | 'patrol'
  | 'alert'
  | 'chase'
  | 'guard'
  | 'telegraph'
  | 'attack'
  | 'recover'
  | 'stagger'
  | 'return'
  | 'dead';

/**
 * Chilled (docs/awakenings.md, the Moulin's pair): its wind-up, strike and recovery take 40% longer, and it moves 30%
 * slower. A new chill refreshes the old one rather than adding to it; elites and bosses shake it off in half the time.
 * Débâcle shatters a chilled enemy: the chill is spent and it's staggered (`shatterStagger`, as a guard break's 1.8 is).
 */
export const CHILL = { timeMult: 1.4, moveMult: 0.7, eliteShare: 0.5, shatterStagger: 1.5 } as const;

/** The states a chill slows: winding up, striking and recovering. */
const CHILL_SLOWS: ReadonlySet<EnemyState> = new Set<EnemyState>(['telegraph', 'attack', 'recover']);

/**
 * A thrown or cast attack (docs/ranged-enemies.md). As it goes off the enemy looses `count` of them (one, unless it's a
 * volley fanned over `spreadDeg`) along the line it committed to. Each flies straight at `speed` (m/s) for the attack's
 * `range`, and stops at the first player whose body it crosses (`radius`: its own size), a wall or the ground
 * (@alloy/world's enemyShots.ts). A 'shot' is a thrown thing (a stone, a block of ice); a 'spell' finds the gaps
 * (SPELL and GUARD_TAKEN in combat.ts).
 *
 * Three kinds (shotKind): a single target (one, hitting the first player it reaches); several hits (a volley, each of
 * whose shots hits the first player it reaches, so standing where two lanes cross takes two); or an area (`area`: it
 * bursts where it stops, and everyone within `radius` of the burst is hit, AREA's falloff by distance).
 */
export interface EnemyProjectile {
  kind: 'shot' | 'spell';
  speed: number;
  radius: number;
  count?: number;
  spreadDeg?: number;
  /** It bursts where it stops, over this radius (m), drawn on the ground at the same size. */
  area?: { radius: number };
}

/** How a thrown or cast attack lands: on one target, as several hits, or as a burst over an area. */
export type ShotKind = 'single' | 'multi' | 'area';

/** A thrown or cast attack's kind (null for a blow). */
export function shotKind(a: Pick<EnemyAttackDef, 'projectile'>): ShotKind | null {
  const p = a.projectile;
  if (!p) return null;
  if (p.area) return 'area';
  return (p.count ?? 1) > 1 ? 'multi' : 'single';
}

/** What hits a raised guard, from the attack (GUARD_TAKEN): a burst, a spell, a thrown thing, or a blow. */
export function guardKindOf(a: Pick<EnemyAttackDef, 'projectile'> | null | undefined): GuardKind {
  const p = a?.projectile;
  if (!p) return 'blow';
  if (p.area) return 'area';
  return p.kind === 'spell' ? 'spell' : 'shot';
}

/**
 * An area's falloff (docs/ranged-enemies.md): full damage where it bursts, down to `edge` of it at its rim, and nothing
 * beyond. The distance is to the nearest of someone's body; the one it burst on is at the burst.
 */
export const AREA = { edge: 0.5 } as const;

/** An area attack's damage to someone `distance` m from its burst (0 outside its radius). */
export function areaDamage(damage: number, radius: number, distance: number): number {
  if (!(distance <= radius) || !(damage > 0)) return 0;
  const t = radius > 0 ? Math.max(0, distance) / radius : 0;
  return Math.round(damage * (1 - (1 - AREA.edge) * t) * 10) / 10;
}

export interface EnemyAttackDef {
  id: string;
  name: string;
  /** Telegraph duration (readable windup). */
  windup: number;
  active: number;
  recovery: number;
  damage: number;
  /** Max distance at which the AI chooses this attack (a thrown or cast one's: how far it flies). */
  range: number;
  minRange?: number;
  shape: 'arc' | 'circle';
  arcDeg?: number;
  /** For circle attacks: centre offset in front of the enemy, and radius. */
  circleOffset?: number;
  circleRadius?: number;
  /** Forward movement during the active window (m). */
  lunge?: number;
  heavy: boolean;
  weight: number;
  /** Thrown or cast: what flies decides what's hit, not the arc (docs/ranged-enemies.md). */
  projectile?: EnemyProjectile;
}

export interface EnemyArchetype {
  id: string;
  name: string;
  kind: 'melee' | 'construct' | 'elite' | 'dummy';
  /**
   * Level shown above the enemy's head, on the same scale as the player's adventurer rank.
   * Fixed per kind for now; the adaptive world can raise it per area later.
   */
  level: number;
  maxHealth: number;
  defense: number;
  poise: number;
  staggerDuration: number;
  walkSpeed: number;
  chaseSpeed: number;
  turnRate: number;
  detectRange: number;
  leashRange: number;
  attackCooldown: [number, number];
  attacks: EnemyAttackDef[];
  guard?: { chance: number; duration: number; damageTaken: number };
  /** Elite: does not get interrupted by poise breaks during the active window. */
  hyperArmorActive?: boolean;
  phase2?: { healthFraction: number; windupMult: number; speedMult: number };
  /**
   * Keeps its distance (docs/enemies.md): closer than this, it backs away while it waits to attack, and it holds
   * this far out instead of closing in. Its short attacks still answer anyone who corners it.
   */
  keepAway?: number;
  /**
   * An ambush (docs/enemies.md): the id of the attack it opens with the moment it sees someone within that attack's
   * range, at once, without the usual alert. Once per fight; it can open again after it has gone home.
   */
  opener?: string;
  /**
   * What it does as it dies (docs/enemies.md): an attack centred on where it fell, marked on the ground for its windup
   * after the killing blow, then active as usual. Use a circle with no offset. Its id must differ from the attacks'.
   */
  deathBurst?: EnemyAttackDef;
  xp: number;
  coins: [number, number];
  respawnSeconds: number | null;
  radius: number;
  /** Visual height scale. */
  scale: number;
  /** Attributes compared with the player's (stagger, crits, how hard hits land). */
  attributes: AttributeLevels;
  /** Damage-type multipliers after defense (missing = x1). */
  resist?: Partial<Record<DamageType, number>>;
  /**
   * How much of its health each other player fighting it adds (`forPlayers`): a boss meant for a party as well as for one.
   * Missing: it's the same however many fight it.
   */
  /** A rarer one of its kind (enemyRarity.ts): missing, common. */
  rarity?: EnemyRarity;
  growsWithParty?: number;
  /**
   * Materials it drops: [material id, chance, min, max]. Frontier enemies (frontierEnemies.ts);
   * enemies with no list drop Binding Flux as before.
   */
  drops?: Array<[material: string, chance: number, min: number, max: number]>;
}

/**
 * How long an enemy stays dead before it returns; null for those that don't (raiders and their Captain, which the raid
 * brings, and the training post). Every boss has its own time set (BOSS_RESPAWN_SECONDS; tested).
 */
export function respawnSecondsOf(def: { respawnSeconds: number | null }): number | null {
  return def.respawnSeconds;
}

/** A boss's health for a fight with this many players (up to five), when each after the first adds this share of it. */
export function partyHealthScale(players: number, each: number): number {
  const n = Math.max(1, Math.min(5, Math.floor(players) || 1));
  return 1 + each * (n - 1);
}

/** An enemy as it fights that many players at once: only one that `growsWithParty` changes. */
export function forPlayers(def: EnemyArchetype, players: number): EnemyArchetype {
  return def.growsWithParty ? { ...def, maxHealth: Math.round(def.maxHealth * partyHealthScale(players, def.growsWithParty)) } : def;
}

export const ENEMIES: Record<string, EnemyArchetype> = {
  scavenger: {
    id: 'scavenger',
    name: 'Ironwood Scavenger',
    kind: 'melee',
    level: 1,
    maxHealth: 90,
    defense: 10,
    poise: 40,
    staggerDuration: 0.9,
    walkSpeed: 1.6,
    chaseSpeed: 4.1,
    turnRate: 5,
    detectRange: 13,
    leashRange: 32,
    attackCooldown: [1.1, 2.0],
    attacks: [
      { id: 'slash', name: 'Hatchet Slash', windup: 0.55, active: 0.15, recovery: 0.6, damage: 12, range: 2.3, shape: 'arc', arcDeg: 100, lunge: 0.6, heavy: false, weight: 3 },
      { id: 'overhead', name: 'Overhead Chop', windup: 0.9, active: 0.15, recovery: 0.8, damage: 22, range: 2.5, shape: 'arc', arcDeg: 60, lunge: 0.9, heavy: true, weight: 1 },
    ],
    xp: 20,
    coins: [3, 6],
    respawnSeconds: 90,
    radius: 0.45,
    scale: 1,
    attributes: { strength: 2, dexterity: 3, vitality: 2, endurance: 2 },
    // Hide armor: a bit weak to piercing, shrugs off some blunt force.
    resist: { pierce: 1.2, blunt: 0.9 },
  },
  sentinel: {
    id: 'sentinel',
    name: 'Quarry Sentinel',
    kind: 'construct',
    level: 2,
    maxHealth: 210,
    defense: 35,
    poise: 70,
    staggerDuration: 1.3,
    walkSpeed: 1.2,
    chaseSpeed: 2.8,
    turnRate: 2.6,
    detectRange: 15,
    leashRange: 30,
    attackCooldown: [1.4, 2.4],
    attacks: [
      { id: 'piston', name: 'Piston Jab', windup: 0.7, active: 0.18, recovery: 0.7, damage: 20, range: 2.8, shape: 'arc', arcDeg: 50, lunge: 0.8, heavy: false, weight: 2 },
      { id: 'quake', name: 'Ironglass Quake', windup: 1.15, active: 0.2, recovery: 1.1, damage: 30, range: 3.6, shape: 'circle', circleOffset: 1.2, circleRadius: 3.0, heavy: true, weight: 1 },
    ],
    guard: { chance: 0.45, duration: 2.2, damageTaken: 0.15 },
    xp: 45,
    coins: [6, 10],
    respawnSeconds: 120,
    radius: 0.75,
    scale: 1.35,
    attributes: { strength: 4, dexterity: 1, vitality: 5, endurance: 3 },
    // Stone and iron construct: blades skid off, hammers crack it, it conducts magic.
    resist: { slash: 0.75, pierce: 0.6, blunt: 1.35, magic: 1.15 },
  },
  warden: {
    id: 'warden',
    name: 'Foundry Warden',
    kind: 'elite',
    level: 4,
    maxHealth: 760,
    defense: 40,
    poise: 150,
    staggerDuration: 1.6,
    walkSpeed: 1.5,
    chaseSpeed: 3.5,
    turnRate: 3.0,
    detectRange: 20,
    leashRange: 40,
    attackCooldown: [0.9, 1.7],
    attacks: [
      { id: 'sweep', name: 'Furnace Sweep', windup: 0.75, active: 0.2, recovery: 0.75, damage: 28, range: 3.9, shape: 'arc', arcDeg: 150, lunge: 0.4, heavy: false, weight: 3 },
      { id: 'slam', name: 'Core Slam', windup: 1.1, active: 0.2, recovery: 1.1, damage: 42, range: 4.5, shape: 'circle', circleOffset: 2.0, circleRadius: 3.4, heavy: true, weight: 2 },
      { id: 'lunge', name: 'Rail Lunge', windup: 0.85, active: 0.35, recovery: 0.95, damage: 32, range: 9, minRange: 4, shape: 'arc', arcDeg: 60, lunge: 6.5, heavy: true, weight: 2 },
    ],
    hyperArmorActive: true,
    phase2: { healthFraction: 0.5, windupMult: 0.8, speedMult: 1.15 },
    growsWithParty: 1, // a full share each (Neal, 12 Dec): three new players beat the plain one in ten seconds
    xp: 200,
    coins: [40, 40],
    respawnSeconds: BOSS_RESPAWN_SECONDS, // playtest 3 Dec: bosses come back, offline too
    radius: 1.1,
    scale: 1.8,
    attributes: { strength: 6, dexterity: 3, vitality: 8, endurance: 6 },
    // Plated furnace core: piercing finds few gaps, heavy blows dent it, magic overloads it.
    resist: { pierce: 0.85, blunt: 1.15, magic: 1.2 },
  },
  // Raids on Emberhold (AF-011, docs/raids.md): server-spawned, never respawn on their own.
  raider: {
    id: 'raider',
    name: 'Ember Raider',
    kind: 'melee',
    level: 1,
    maxHealth: 90,
    defense: 10,
    poise: 40,
    staggerDuration: 0.9,
    walkSpeed: 1.8,
    chaseSpeed: 4.1,
    turnRate: 5,
    detectRange: 18,
    leashRange: 45,
    attackCooldown: [1.1, 2.0],
    attacks: [
      { id: 'slash', name: 'Hatchet Slash', windup: 0.55, active: 0.15, recovery: 0.6, damage: 12, range: 2.3, shape: 'arc', arcDeg: 100, lunge: 0.6, heavy: false, weight: 3 },
      { id: 'overhead', name: 'Overhead Chop', windup: 0.9, active: 0.15, recovery: 0.8, damage: 22, range: 2.5, shape: 'arc', arcDeg: 60, lunge: 0.9, heavy: true, weight: 1 },
    ],
    xp: 24,
    coins: [4, 8],
    respawnSeconds: null,
    radius: 0.45,
    scale: 1,
    attributes: { strength: 2, dexterity: 3, vitality: 2, endurance: 2 },
    resist: { pierce: 1.2, blunt: 0.9 },
  },
  raider_captain: {
    id: 'raider_captain',
    name: 'Raider Captain',
    kind: 'elite',
    level: 1,
    maxHealth: 360,
    defense: 16,
    poise: 140,
    staggerDuration: 1.2,
    walkSpeed: 1.8,
    chaseSpeed: 3.8,
    turnRate: 4,
    detectRange: 20,
    leashRange: 50,
    attackCooldown: [1.0, 1.8],
    attacks: [
      { id: 'slash', name: 'Hatchet Slash', windup: 0.55, active: 0.15, recovery: 0.6, damage: 16, range: 2.6, shape: 'arc', arcDeg: 100, lunge: 0.6, heavy: false, weight: 3 },
      { id: 'overhead', name: 'Overhead Chop', windup: 0.9, active: 0.15, recovery: 0.8, damage: 26, range: 2.8, shape: 'arc', arcDeg: 60, lunge: 0.9, heavy: true, weight: 2 },
      { id: 'torch_sweep', name: 'Torch Sweep', windup: 0.85, active: 0.2, recovery: 0.9, damage: 24, range: 3.4, shape: 'arc', arcDeg: 170, lunge: 0.3, heavy: false, weight: 2 },
    ],
    hyperArmorActive: true,
    xp: 120,
    coins: [30, 40],
    respawnSeconds: null,
    radius: 0.55,
    scale: 1.3,
    attributes: { strength: 4, dexterity: 3, vitality: 5, endurance: 4 },
    resist: { pierce: 1.1, blunt: 0.9 },
  },
  dummy: {
    id: 'dummy',
    name: 'Training Post',
    kind: 'dummy',
    level: 1,
    maxHealth: 9999,
    defense: 0,
    poise: 60,
    staggerDuration: 0.6,
    walkSpeed: 0,
    chaseSpeed: 0,
    turnRate: 0,
    detectRange: 0,
    leashRange: 0,
    attackCooldown: [99, 99],
    attacks: [],
    xp: 0,
    coins: [0, 0],
    respawnSeconds: null,
    radius: 0.4,
    scale: 1,
    attributes: { strength: 1, dexterity: 1, vitality: 1, endurance: 1 },
  },
  // The three new paths (stage 2).
  ...FRONTIER_ENEMIES,
  // The Foundry Depths' boss and the pigs it casts (sow.ts).
  sow: SOW,
  pig: PIG,
};

export interface EnemyPerception {
  distToPlayer: number;
  /** Absolute angle between enemy facing and the direction to the player (radians). */
  angleToPlayer: number;
  playerAlive: boolean;
  distFromHome: number;
  atWaypoint: boolean;
  hasPatrol: boolean;
}

/** 'away': back off from the player, still facing them (keepAway). */
export type MoveIntent = 'none' | 'toPlayer' | 'toHome' | 'toWaypoint' | 'lunge' | 'away';

export interface EnemyIntent {
  move: MoveIntent;
  speed: number;
  facePlayer: boolean;
  turnRate: number;
}

export interface EnemyHitInput {
  damage: number;
  stagger: number;
  guardBreak: boolean;
  /** Débâcle shattering a chilled enemy: the chill is spent and it's staggered (CHILL). */
  shatter?: boolean;
}

export interface EnemyHitResult {
  damage: number;
  killed: boolean;
  staggered: boolean;
  guarded: boolean;
  guardBroken: boolean;
  ignored: boolean;
}

export class EnemyBrain {
  def: EnemyArchetype;
  state: EnemyState;
  health: number;
  poiseDamage = 0;
  stateTime = 0;
  cooldown = 0;
  attack: EnemyAttackDef | null = null;
  waypointIndex = 0;
  phase2 = false;
  timeSinceHit = 99;
  guardUsedThisCycle = false;
  /** Its opener (an ambush) has been used this fight. */
  openerUsed = false;
  /** Seconds during which poise damage is ignored (prevents stagger-locking). */
  staggerImmunity = 0;
  /** Seconds of chill left (CHILL). A player's ice (elements.ts) chills through the same chill(). */
  chilledFor = 0;
  // ---- Elements on it (elements.ts): what a player's fire, thunder and wind left behind (ice is the chill above) ----
  /** Seconds of burning left, and the damage a second it does. */
  burn = 0;
  burnDps = 0;
  /** Seconds a shock shows for; and the seconds before another can stun it. */
  shock = 0;
  shockImmunity = 0;
  /** A knock-back still to travel: the way (a unit vector) and the metres left. EnemySim moves it, stopping at walls. */
  push: { x: number; z: number; left: number } | null = null;
  /** It died of its burn this step: the caller credits the kill, as it does one from a blow. */
  burnedOut = false;
  readonly swing = new SwingTracker();
  private rng: () => number;

  constructor(def: EnemyArchetype, rng: () => number, startState: EnemyState = 'idle') {
    this.def = def;
    this.rng = rng;
    this.state = startState;
    this.health = def.maxHealth;
  }

  get alive(): boolean {
    return this.state !== 'dead';
  }

  get guarding(): boolean {
    return this.state === 'guard';
  }

  /** Chilled now (CHILL): slower to wind up, strike, recover and move. */
  get chilled(): boolean {
    return this.chilledFor > 0 && this.state !== 'dead';
  }

  /**
   * Chill it for `seconds` (half that for an elite or a boss). A new chill refreshes the old one, never adds to it. Returns
   * the seconds it's chilled for now (0: it can't be, being dead or gone home).
   */
  chill(seconds: number): number {
    if (!(seconds > 0) || this.state === 'dead' || this.state === 'return' || this.def.kind === 'dummy') return 0;
    const s = seconds * (this.def.kind === 'elite' ? CHILL.eliteShare : 1);
    this.chilledFor = Math.max(this.chilledFor, s);
    return this.chilledFor;
  }

  /** How far its clock runs in `dt`: a chill slows its wind-up, strike and recovery (the browser's mirror runs it too). */
  clockStep(dt: number): number {
    return this.chilled && CHILL_SLOWS.has(this.state) ? dt / CHILL.timeMult : dt;
  }

  /** Windup duration, accelerated in phase 2. */
  windupFor(a: EnemyAttackDef): number {
    return a.windup * (this.phase2 && this.def.phase2 ? this.def.phase2.windupMult : 1);
  }

  /** 0..1 progress of the current telegraph (for readable visuals), the death burst's included. */
  telegraphProgress(): number {
    if (this.bursting()) return Math.min(1, this.stateTime / this.attack!.windup);
    if (this.state !== 'telegraph' || !this.attack) return 0;
    return Math.min(1, this.stateTime / this.windupFor(this.attack));
  }

  /** Dead, with its death burst still to come or under way (deathBurst). */
  bursting(): boolean {
    return this.state === 'dead' && this.attack !== null && this.attack.id === this.def.deathBurst?.id;
  }

  /** The death burst is in its active window: its windup is over and it can hit. */
  burstActive(): boolean {
    return this.bursting() && this.stateTime >= this.attack!.windup;
  }

  /** One of its attacks, or its death burst, by id (what the server's state names). */
  attackById(id: string): EnemyAttackDef | null {
    return this.def.attacks.find((a) => a.id === id) ?? (this.def.deathBurst?.id === id ? this.def.deathBurst : null);
  }

  hitWindowOpen(): boolean {
    return (this.state === 'attack' && this.attack !== null) || this.burstActive();
  }

  tryHitPlayer(): boolean {
    return this.hitWindowOpen() && this.swing.tryRegister('player');
  }

  /**
   * A thrown or cast attack goes off: true once a swing, as its active window opens, for the caller to loose its shots.
   * What they hit is decided as they fly, not by the attack's arc (docs/ranged-enemies.md).
   */
  tryLoose(): boolean {
    return this.state === 'attack' && !!this.attack?.projectile && this.swing.tryRegister('loose');
  }

  private enter(s: EnemyState): void {
    this.state = s;
    this.stateTime = 0;
  }

  private speedMult(): number {
    return this.phase2 && this.def.phase2 ? this.def.phase2.speedMult : 1;
  }

  /**
   * One step: its elements first (a burn hurts, a shock wears off), then the state machine. A chill slows its clock (the
   * wind-up, the strike and the recovery) and its feet (CHILL), and wears off.
   */
  update(dt: number, p: EnemyPerception): EnemyIntent {
    this.burnedOut = false;
    if (dt > 0) this.tickElements(dt);
    if (this.burnedOut) return { move: 'none', speed: 0, facePlayer: false, turnRate: this.def.turnRate };
    const slowed = this.chilled;
    const intent = this.think(dt, p);
    if (dt > 0) this.chilledFor = this.state === 'dead' ? 0 : Math.max(0, this.chilledFor - dt);
    return slowed && intent.speed > 0 ? { ...intent, speed: intent.speed * CHILL.moveMult } : intent;
  }

  private tickElements(dt: number): void {
    this.shock = Math.max(0, this.shock - dt);
    this.shockImmunity = Math.max(0, this.shockImmunity - dt);
    if (this.burn <= 0) return;
    const t = Math.min(dt, this.burn);
    this.burn = Math.max(0, this.burn - dt);
    if (this.alive && this.state !== 'return' && this.burnDps > 0) {
      this.health = Math.max(0, this.health - this.burnDps * t);
      if (this.health <= 0) {
        if (this.def.kind === 'dummy') this.health = this.def.maxHealth;
        else {
          this.die();
          this.burnedOut = true;
        }
      }
    }
    if (this.burn <= 0) this.burnDps = 0;
  }

  /**
   * A blow with an element landed (elements.ts): it wasn't ignored or guarded, and didn't kill. `from` is where it came
   * from (a knock-back goes away from there), `at` where this enemy stands.
   */
  applyElement(el: SkillElement, damage: number, from: { x: number; z: number } | null, at: { x: number; z: number } | null): void {
    if (!this.alive || this.state === 'return') return;
    switch (el) {
      case 'fire': {
        const dps = (Math.max(0, Number.isFinite(damage) ? damage : 0) * ELEMENT.fire.share) / ELEMENT.fire.seconds;
        this.burnDps = this.burn > 0 ? Math.max(this.burnDps, dps) : dps;
        this.burn = ELEMENT.fire.seconds;
        return;
      }
      case 'ice':
        // The Moulin's own chill (CHILL): half as long on an elite or a boss, and never on the training post.
        this.chill(ELEMENT.ice.seconds);
        return;
      case 'thunder':
        this.shock = ELEMENT.thunder.stun;
        if (this.shockImmunity > 0 || this.def.kind === 'dummy') return;
        this.shockImmunity = ELEMENT.thunder.immunity;
        if (this.state !== 'stagger') {
          this.attack = null;
          this.lastStaggerScale = ELEMENT.thunder.stun / Math.max(0.05, this.def.staggerDuration);
          this.enter('stagger');
        }
        return;
      case 'wind': {
        if (this.def.kind === 'dummy' || !from || !at) return;
        const dx = at.x - from.x;
        const dz = at.z - from.z;
        const len = Math.hypot(dx, dz);
        if (!(len > 1e-3)) return;
        this.push = { x: dx / len, z: dz / len, left: ELEMENT.wind.distance * (this.def.kind === 'elite' ? ELEMENT.wind.eliteShare : 1) };
        return;
      }
      case 'earth':
        return;
    }
  }

  /** Down: its death burst (if it has one) starts now, and whatever was on it ends. */
  private die(): void {
    this.health = 0;
    // A death burst starts now: its mark on the ground, then the blow (deathBurst).
    this.attack = this.def.deathBurst ?? null;
    if (this.attack) this.swing.begin();
    this.enter('dead');
    this.clearElements();
  }

  private clearElements(): void {
    this.burn = 0;
    this.burnDps = 0;
    this.chilledFor = 0;
    this.shock = 0;
    this.shockImmunity = 0;
    this.push = null;
  }

  private think(dt: number, p: EnemyPerception): EnemyIntent {
    const idle: EnemyIntent = { move: 'none', speed: 0, facePlayer: false, turnRate: this.def.turnRate };
    if (!(dt > 0)) return idle;
    this.stateTime += this.clockStep(dt);
    this.timeSinceHit += dt;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.staggerImmunity = Math.max(0, this.staggerImmunity - dt);
    if (this.timeSinceHit > 2.5) this.poiseDamage = Math.max(0, this.poiseDamage - this.def.poise * 0.5 * dt);
    if (this.def.kind === 'dummy') {
      if (this.state === 'stagger' && this.stateTime >= this.def.staggerDuration) this.enter('idle');
      if (this.timeSinceHit > 3) this.health = this.def.maxHealth;
      return idle;
    }

    const d = this.def;
    const sees = p.playerAlive && p.distToPlayer <= d.detectRange;

    switch (this.state) {
      case 'dead':
        // The death burst: its windup, then its active window, then nothing more.
        if (this.bursting() && this.stateTime >= this.attack!.windup + this.attack!.active) this.attack = null;
        return idle;
      case 'idle':
        if (sees) {
          if (this.ambush(p)) return { ...idle, facePlayer: true };
          this.enter('alert');
          return { ...idle, facePlayer: true };
        }
        if (p.hasPatrol && this.stateTime > 2.5) this.enter('patrol');
        return idle;
      case 'patrol':
        if (sees) {
          if (this.ambush(p)) return { ...idle, facePlayer: true };
          this.enter('alert');
          return { ...idle, facePlayer: true };
        }
        if (p.atWaypoint) {
          this.waypointIndex++;
          this.enter('idle');
          return idle;
        }
        return { move: 'toWaypoint', speed: d.walkSpeed, facePlayer: false, turnRate: d.turnRate };
      case 'alert':
        if (this.stateTime >= 0.45) this.enter('chase');
        return { ...idle, facePlayer: true, turnRate: d.turnRate * 1.5 };
      case 'return':
        this.health = Math.min(d.maxHealth, this.health + d.maxHealth * 0.25 * dt);
        if (p.distFromHome < 1.5) {
          this.health = d.maxHealth;
          this.phase2 = false;
          this.openerUsed = false;
          this.enter('idle');
          return idle;
        }
        return { move: 'toHome', speed: d.chaseSpeed, facePlayer: false, turnRate: d.turnRate };
      case 'chase': {
        if (!p.playerAlive || p.distFromHome > d.leashRange) {
          this.enter('return');
          return idle;
        }
        // An attack of weight 0 is never chosen here: it's an opener, used only to spring an ambush.
        const options = d.attacks.filter((a) => a.weight > 0 && p.distToPlayer <= a.range * 0.92 && p.distToPlayer >= (a.minRange ?? 0));
        if (this.cooldown <= 0 && options.length > 0 && p.angleToPlayer < (35 * Math.PI) / 180) {
          this.attack = this.weightedPick(options);
          this.guardUsedThisCycle = false;
          this.enter('telegraph');
          return { ...idle, facePlayer: true };
        }
        const closest = Math.min(...d.attacks.map((a) => a.range));
        if (d.guard && !this.guardUsedThisCycle && this.cooldown > 0 && p.distToPlayer < closest + 1.5) {
          this.guardUsedThisCycle = true;
          if (this.rng() < d.guard.chance) {
            this.enter('guard');
            return { ...idle, facePlayer: true };
          }
        }
        // One that keeps its distance holds further out, and backs off from anyone who comes too close.
        const holdDistance = d.keepAway ? d.keepAway + 1.5 : closest * 0.75;
        if (p.distToPlayer > holdDistance) {
          return { move: 'toPlayer', speed: d.chaseSpeed * this.speedMult(), facePlayer: true, turnRate: d.turnRate };
        }
        if (d.keepAway && p.distToPlayer < d.keepAway) return { move: 'away', speed: d.walkSpeed * 1.5 * this.speedMult(), facePlayer: true, turnRate: d.turnRate };
        return { ...idle, facePlayer: true };
      }
      case 'guard':
        if (this.stateTime >= (d.guard?.duration ?? 0)) this.enter('chase');
        return { ...idle, facePlayer: true, turnRate: d.turnRate * 0.7 };
      case 'telegraph': {
        const a = this.attack!;
        if (this.stateTime >= this.windupFor(a)) {
          this.swing.begin();
          this.enter('attack');
          return { move: a.lunge ? 'lunge' : 'none', speed: (a.lunge ?? 0) / a.active, facePlayer: false, turnRate: 0 };
        }
        // Track the player during the first 70% of the telegraph, then commit (readable + dodgeable).
        const tracking = this.stateTime < this.windupFor(a) * 0.7;
        return { ...idle, facePlayer: tracking, turnRate: d.turnRate * 1.2 };
      }
      case 'attack': {
        const a = this.attack!;
        if (this.stateTime >= a.active) {
          this.enter('recover');
          return idle;
        }
        return { move: a.lunge ? 'lunge' : 'none', speed: (a.lunge ?? 0) / a.active, facePlayer: false, turnRate: 0 };
      }
      case 'recover': {
        const a = this.attack!;
        if (this.stateTime >= a.recovery) {
          const [lo, hi] = d.attackCooldown;
          this.cooldown = lo + (hi - lo) * this.rng();
          this.attack = null;
          this.enter('chase');
        }
        return idle;
      }
      case 'stagger':
        if (this.stateTime >= d.staggerDuration * (this.lastStaggerScale || 1)) {
          this.cooldown = Math.max(this.cooldown, 0.4);
          this.staggerImmunity = d.kind === 'elite' ? 5 : 1;
          this.enter('chase');
        }
        return idle;
    }
    return idle;
  }

  private lastStaggerScale = 1;

  /** Spring its opener at once, if it has one unused and the player is within its reach. */
  private ambush(p: EnemyPerception): boolean {
    const a = this.def.opener && !this.openerUsed ? this.def.attacks.find((x) => x.id === this.def.opener) : undefined;
    if (!a || p.distToPlayer > a.range) return false;
    this.openerUsed = true;
    this.attack = a;
    this.guardUsedThisCycle = false;
    this.enter('telegraph');
    return true;
  }

  private weightedPick(options: EnemyAttackDef[]): EnemyAttackDef {
    const total = options.reduce((s, a) => s + a.weight, 0);
    let r = this.rng() * total;
    for (const a of options) {
      r -= a.weight;
      if (r <= 0) return a;
    }
    return options[options.length - 1];
  }

  receiveHit(hit: EnemyHitInput): EnemyHitResult {
    const res: EnemyHitResult = { damage: 0, killed: false, staggered: false, guarded: false, guardBroken: false, ignored: false };
    if (this.state === 'dead' || this.state === 'return') return { ...res, ignored: true };
    let damage = Number.isFinite(hit.damage) ? Math.max(0, hit.damage) : 0;
    let stagger = Number.isFinite(hit.stagger) ? Math.max(0, hit.stagger) : 0;
    this.timeSinceHit = 0;
    let forceStagger = 0;
    // Débâcle shatters a chilled enemy: the chill is spent, and it reels (CHILL).
    if (hit.shatter && this.chilled) {
      this.chilledFor = 0;
      forceStagger = CHILL.shatterStagger;
    }

    if (this.state === 'guard' && this.def.guard) {
      if (hit.guardBreak) {
        res.guardBroken = true;
        damage *= 1.25;
        forceStagger = 1.8;
      } else {
        res.guarded = true;
        damage *= this.def.guard.damageTaken;
        stagger *= 0.3;
      }
    }

    res.damage = Math.round(damage * 10) / 10;
    this.health = Math.max(0, this.health - res.damage);
    if (this.health <= 0 && this.def.kind !== 'dummy') {
      this.die();
      res.killed = true;
      return res;
    }
    if (this.def.kind === 'dummy' && this.health <= 0) this.health = this.def.maxHealth;

    if (this.def.phase2 && !this.phase2 && this.health <= this.def.maxHealth * this.def.phase2.healthFraction) {
      this.phase2 = true;
    }

    if (this.staggerImmunity <= 0 && this.state !== 'stagger') this.poiseDamage += stagger;
    const armored = this.def.hyperArmorActive && this.state === 'attack';
    if ((forceStagger > 0 && this.state !== 'stagger') || (this.poiseDamage >= this.def.poise && !armored)) {
      this.poiseDamage = 0;
      this.attack = null;
      this.lastStaggerScale = forceStagger > 0 ? forceStagger : 1;
      this.enter('stagger');
      res.staggered = true;
    } else if (this.def.kind !== 'dummy' && (this.state === 'idle' || this.state === 'patrol' || this.state === 'alert')) {
      this.enter('chase');
    }
    return res;
  }

  /** Switch to another version of the archetype (a new level), keeping the health fraction. */
  setDef(def: EnemyArchetype): void {
    if (def === this.def) return;
    const frac = this.def.maxHealth > 0 ? this.health / this.def.maxHealth : 1;
    this.def = def;
    if (this.attack) this.attack = def.attacks.find((a) => a.id === this.attack!.id) ?? (def.deathBurst?.id === this.attack.id ? def.deathBurst : null);
    this.health = this.alive ? Math.max(1, Math.round(def.maxHealth * frac * 10) / 10) : 0;
  }

  /** Reset to full health at home (used after player death / respawn). */
  reset(): void {
    this.health = this.def.maxHealth;
    this.poiseDamage = 0;
    this.chilledFor = 0;
    this.attack = null;
    this.phase2 = false;
    this.openerUsed = false;
    this.cooldown = 0;
    this.clearElements();
    this.enter('idle');
  }
}
