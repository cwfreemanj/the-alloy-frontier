/**
 * Enemy simulation without rendering: rules-side EnemyBrain plus movement, collision and
 * terrain following. The server runs these for the shared world; the browser runs one
 * for offline play and for the local training post.
 */
import { ELEMENT, ENEMIES, EnemyBrain, scaledArchetype, withRarity, type EnemyRarity, angleDelta, dist2, forwardPoint, turnToward, yawTo, type Vec2 } from '@alloy/game-rules';
import { Rng } from '@alloy/item-gen';
import type { ColliderWorld } from './Colliders';
import type { EnemySpawn } from './Layout';
import { terrainHeight } from './Terrain';

/**
 * How long an enemy may head home without getting nearer before it's put there. It walks home in a straight line, so a
 * wall can hold it; and on the way home it can't be hurt and heals, so one held there would stay so for good (a raider
 * that turned back outside Emberhold's gate did).
 */
export const HOME_STUCK_SECONDS = 4;

export interface SimTarget {
  pos: Vec2;
  alive: boolean;
  /** Their feet's height, where known (shots aim at their chest; enemyShots.ts). */
  y?: number;
}

export class EnemySim {
  readonly id: string;
  readonly brain: EnemyBrain;
  x = 0;
  y = 0;
  z = 0;
  yaw: number;
  readonly home: Vec2;
  readonly patrol: Vec2[];
  speedNow = 0;
  /** Committed circle centre for circle attacks. */
  attackCenter: Vec2 | null = null;
  /** Seconds since death (for respawn timers). */
  deadFor = 0;
  /** Whom it went for at its last step (the server's nearest player; offline, the player): its shots aim at them. */
  target: SimTarget | null = null;
  /** On the way home: the nearest it has come, and how long since it came nearer. */
  private homeNearest = Infinity;
  private homeHeld = 0;

  constructor(
    readonly spawn: EnemySpawn,
    private colliders: ColliderWorld,
  ) {
    const def = ENEMIES[spawn.type];
    this.id = spawn.id;
    const rng = new Rng(`enemy:${spawn.id}`);
    this.brain = new EnemyBrain(def, () => rng.next());
    this.home = { ...spawn.pos };
    this.patrol = spawn.patrol ?? [];
    this.yaw = spawn.yaw;
    this.areaLevel = def.level;
    if (spawn.level !== undefined) this.setLevel(spawn.level);
    this.reset();
  }

  get def() {
    return this.brain.def;
  }
  /** Its rating, as shown: its area's level, raised for a rarer one (enemyRarity.ts). */
  get level(): number {
    return this.brain.def.level;
  }
  /** Its area's level (the archetype's own, or what the world server set): what the server sends as `lv`. */
  areaLevel: number;
  /** Rarer ones are stronger and bigger (enemyRarity.ts); rolled at each spawn by the server, or offline by the browser. */
  rarity: EnemyRarity = 'common';
  /** Scale this enemy to its area's level (health keeps its fraction; see scaledArchetype), as rare as it is. */
  setLevel(level: number): void {
    this.areaLevel = level;
    this.brain.setDef(withRarity(scaledArchetype(ENEMIES[this.spawn.type], level), this.rarity));
  }
  /** Make it this rare (at its area's level). */
  setRarity(rarity: EnemyRarity): void {
    if (rarity === this.rarity) return;
    this.rarity = rarity;
    this.setLevel(this.areaLevel);
  }
  get pos2(): Vec2 {
    return { x: this.x, z: this.z };
  }

  reset(): void {
    this.brain.reset();
    this.x = this.home.x;
    this.z = this.home.z;
    this.y = terrainHeight(this.x, this.z);
    this.yaw = this.spawn.yaw;
    this.speedNow = 0;
    this.attackCenter = null;
    this.deadFor = 0;
    this.target = null;
    this.homeNearest = Infinity;
    this.homeHeld = 0;
  }

  /**
   * A knock-back from a wind blow (elements.ts): it travels away at the wind's speed, through the same collision as
   * walking, and stops where a wall or rock stops it.
   */
  private pushStep(dt: number): void {
    const p = this.brain.push;
    if (!p) return;
    const step = Math.min(p.left, ELEMENT.wind.speed * dt);
    // In pieces no longer than half its radius, so a fast push can't pass through a thin wall between two steps.
    const pieces = Math.max(1, Math.ceil(step / Math.max(0.05, this.def.radius * 0.5)));
    const piece = step / pieces;
    for (let i = 0; i < pieces; i++) {
      const r = this.colliders.resolve({ x: this.x + p.x * piece, z: this.z + p.z * piece }, this.def.radius, this.y);
      const moved = Math.hypot(r.x - this.x, r.z - this.z);
      this.x = r.x;
      this.z = r.z;
      this.y = terrainHeight(this.x, this.z);
      p.left -= piece;
      // Held by a wall (or a rock): the push is spent.
      if (moved < piece * 0.3) {
        this.brain.push = null;
        return;
      }
    }
    if (p.left <= 1e-3) this.brain.push = null;
  }

  /** Heading home but held (a wall in its straight way): home it goes, whole again, as if it had walked. */
  private headHome(dt: number): void {
    if (this.brain.state !== 'return') {
      this.homeNearest = Infinity;
      this.homeHeld = 0;
      return;
    }
    const d = dist2(this.pos2, this.home);
    if (d < this.homeNearest - 0.2) {
      this.homeNearest = d;
      this.homeHeld = 0;
    } else if ((this.homeHeld += dt) > HOME_STUCK_SECONDS) this.reset();
  }

  step(dt: number, target: SimTarget): void {
    const b = this.brain;
    this.target = target.alive ? target : null;
    if (!b.alive) this.deadFor += dt;
    const d = dist2(this.pos2, target.pos);
    // Dormant: standing guard at home, unhurt, with nobody anywhere near. Nothing would change this
    // step, so skip the work (the three new paths keep over 70 enemies waiting for visitors).
    if (b.alive && b.state === 'idle' && this.patrol.length === 0 && this.speedNow < 0.01 && d > this.def.detectRange + 15 && b.health >= this.def.maxHealth && dist2(this.pos2, this.home) < 0.5) return;
    const ang = Math.abs(angleDelta(this.yaw, yawTo(this.pos2, target.pos)));
    const wp = this.patrol.length > 0 ? this.patrol[b.waypointIndex % this.patrol.length] : this.home;
    const intent = b.update(dt, {
      distToPlayer: d,
      angleToPlayer: ang,
      playerAlive: target.alive,
      distFromHome: dist2(this.pos2, this.home),
      atWaypoint: dist2(this.pos2, wp) < 1.2,
      hasPatrol: this.patrol.length > 0,
    });

    if (intent.facePlayer && intent.turnRate > 0) this.yaw = turnToward(this.yaw, yawTo(this.pos2, target.pos), intent.turnRate * dt);

    let goal: Vec2 | null = null;
    if (intent.move === 'toPlayer') goal = target.pos;
    else if (intent.move === 'toHome') goal = this.home;
    else if (intent.move === 'toWaypoint') goal = wp;
    let speed = 0;
    let dir = { x: 0, z: 0 };
    if (goal) {
      const ty = yawTo(this.pos2, goal);
      if (!intent.facePlayer) this.yaw = turnToward(this.yaw, ty, intent.turnRate * dt);
      dir = { x: Math.sin(this.yaw), z: Math.cos(this.yaw) };
      speed = intent.speed;
    } else if (intent.move === 'lunge') {
      dir = { x: Math.sin(this.yaw), z: Math.cos(this.yaw) };
      speed = d > this.def.radius + 0.6 ? intent.speed : 0;
    } else if (intent.move === 'away' && d > 1e-3) {
      // Backing off (keepAway): straight away from the target, still facing it.
      dir = { x: (this.x - target.pos.x) / d, z: (this.z - target.pos.z) / d };
      speed = intent.speed;
    }
    this.speedNow += (speed - this.speedNow) * Math.min(1, dt * 10);
    if (this.def.kind !== 'dummy' && b.alive) {
      const nx = this.x + dir.x * this.speedNow * dt;
      const nz = this.z + dir.z * this.speedNow * dt;
      const r = this.colliders.resolve({ x: nx, z: nz }, this.def.radius, this.y);
      // Do not walk into the target.
      if (dist2(r, target.pos) > this.def.radius + 0.4 || dist2(r, target.pos) > d) {
        this.x = r.x;
        this.z = r.z;
      }
      this.y = terrainHeight(this.x, this.z);
      this.pushStep(dt);
      this.headHome(dt);
    }

    // Commit circle-attack centre at the start of the active window.
    if (b.state === 'telegraph' && b.attack?.shape === 'circle') this.attackCenter = forwardPoint(this.pos2, this.yaw, b.attack.circleOffset ?? 0);
    else if (b.state !== 'attack') this.attackCenter = null;
  }
}
