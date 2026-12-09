/**
 * The Foundry Depths on the server (docs/foundry-depths.md): a copy for each party that goes down, with its own enemies,
 * doors and fight. Every copy is at the same coordinates (DEPTHS_REGION in @alloy/world); the world room keeps them apart
 * by sending a player only their own copy, and lets enemies reach only the players in theirs.
 */
import { SOW, SOW_FIGHT, dist2, sowFor, turnToward, yawTo, type Vec2 } from '@alloy/game-rules';
import type { DepthsView } from '@alloy/protocol';
import { ColliderWorld, DEPTHS_DOORS, DEPTHS_ROOMS, DEPTHS_SPAWNS, EnemySim, SOW_MOULDS, depthsRoomAt, depthsWalls, doorCollider, terrainHeight, type Collider, type DepthsRoomId } from '@alloy/world';

/** At most this many copies at once (each runs its own enemies). */
export const MAX_COPIES = 16;
/** A copy nobody is in is kept this long, as its party left it, then let go. */
export const EMPTY_COPY_MS = 5 * 60_000;

/** A player as the copy sees them: where they are, for its enemies. */
export interface CopyPlayer {
  id: string;
  pos: Vec2;
  /** Their feet's height (enemies' shots aim at their chest). */
  y?: number;
}

/** What the Sow's fight did this step, for the world room to tell the copy's players. */
export interface FightStep {
  /** Pigs cast from the moulds. */
  spawned: EnemySim[];
  /** Pigs gone: taken back into the Sow, broken some time ago, or cleared when the fight stopped. */
  removed: string[];
  /** How many pigs are in the Sow now changed (its view is sent again). */
  changed: boolean;
}

/** How long a broken pig lies there before it's cleared away (s). */
const PIG_LINGER = 1.5;

export class DepthsCopy {
  readonly members = new Set<string>();
  readonly enemies: EnemySim[] = [];
  /** Walls and the doors still shut: the copy's enemies move by these. */
  readonly colliders = new ColliderWorld();
  readonly open = new Set<string>();
  /** The last state sent of each enemy (only changes are sent). */
  readonly lastSent = new Map<string, string>();
  /** When the last member left (null while anyone is in). */
  emptySince: number | null;
  private doors = new Map<string, Collider>();
  private rooms = new Map<string, DepthsRoomId>();
  /** The Sow's fight: whether it's on, the players it was sized for, when it next casts, and its pigs taken in (when each wears off). */
  private fight = { on: false, players: 1, castIn: 0, hardened: [] as number[] };
  private pigs = 0;
  /** Seconds the copy has run (the fight's own clock). */
  private clock = 0;

  constructor(
    readonly id: string,
    /** The party it was made for (a party id, or the player's own id when alone). */
    readonly party: string,
    now: number,
    private rng: () => number = Math.random,
  ) {
    this.emptySince = now;
    for (const w of depthsWalls()) this.colliders.add(w);
    for (const d of DEPTHS_DOORS) {
      const c = doorCollider(d);
      this.doors.set(d.id, c);
      this.colliders.add(c);
    }
    for (const s of DEPTHS_SPAWNS) {
      const e = new EnemySim({ id: `${id}.${s.key}`, type: s.type, pos: s.pos, yaw: s.yaw, level: s.level }, this.colliders);
      this.enemies.push(e);
      this.rooms.set(e.id, s.room);
    }
  }

  enemy(id: string): EnemySim | undefined {
    return this.enemies.find((e) => e.id === id);
  }

  roomOf(e: EnemySim): DepthsRoomId | null {
    return this.rooms.get(e.id) ?? null;
  }

  /** Everything in a room is beaten. */
  cleared(room: DepthsRoomId): boolean {
    return this.enemies.every((e) => this.rooms.get(e.id) !== room || !e.brain.alive);
  }

  /** Open the doors out of beaten rooms. Returns the doors that opened now. */
  openDoors(): string[] {
    const opened: string[] = [];
    for (const d of DEPTHS_DOORS) {
      if (this.open.has(d.id) || !this.cleared(d.from)) continue;
      this.open.add(d.id);
      const c = this.doors.get(d.id);
      if (c) this.colliders.remove(c);
      opened.push(d.id);
    }
    return opened;
  }

  /** Who an enemy goes for: the nearest player in its own room, or nobody (it waits at home). */
  targetFor(e: EnemySim, players: readonly CopyPlayer[]): CopyPlayer | null {
    const room = this.rooms.get(e.id);
    let best: CopyPlayer | null = null;
    let bestD = Infinity;
    for (const p of players) {
      if (depthsRoomAt(p.pos)?.id !== room) continue;
      const d = dist2(e.pos2, p.pos);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  /** Whether the party has opened the way to an enemy's room (every door before it). */
  reachable(e: EnemySim): boolean {
    const order = DEPTHS_ROOMS.map((r) => r.id);
    const room = this.rooms.get(e.id);
    const at = room ? order.indexOf(room) : 0;
    return DEPTHS_DOORS.every((d) => order.indexOf(d.from) >= at || this.open.has(d.id));
  }

  get sow(): EnemySim | undefined {
    return this.enemies.find((e) => e.spawn.type === 'sow');
  }

  isPig(e: EnemySim): boolean {
    return e.spawn.type === 'pig';
  }

  /** Pigs the Sow has in it now (each hardens it). */
  get hardened(): number {
    return this.fight.hardened.length;
  }

  /**
   * The Sow's fight, a step on: it starts when a player walks into the Pig Bed (sized to the party then) and stops when
   * nobody living is there, clearing its pigs. While it's on, the Sow casts pigs from the moulds every so often; they
   * crawl back to it, and each that arrives heals it and hardens it for a while.
   */
  stepFight(dt: number, players: readonly CopyPlayer[]): FightStep {
    const out: FightStep = { spawned: [], removed: [], changed: false };
    this.clock += dt;
    const sow = this.sow;
    const inBed = players.filter((p) => depthsRoomAt(p.pos)?.id === 'pig_bed');
    // Broken pigs are cleared away after a moment.
    for (const e of [...this.enemies]) if (this.isPig(e) && !e.brain.alive && e.deadFor >= PIG_LINGER) this.removePig(e, out);
    for (const e of this.enemies) if (this.isPig(e) && !e.brain.alive) e.deadFor += dt;
    if (!sow?.brain.alive || !inBed.length) {
      if (this.fight.on) {
        // Nobody left to fight it: the Sow takes its pigs back and settles.
        this.fight.on = false;
        for (const e of this.enemies.filter((x) => this.isPig(x))) this.removePig(e, out);
        if (this.fight.hardened.length) out.changed = true;
        this.fight.hardened = [];
        if (sow?.brain.alive) sow.brain.setDef(sowFor(SOW, this.fight.players, 0));
      }
      return out;
    }
    if (!this.fight.on) {
      this.fight = { on: true, players: Math.max(1, this.members.size), castIn: SOW_FIGHT.firstCast, hardened: [] };
      sow.brain.setDef(sowFor(SOW, this.fight.players, 0));
    }
    // Hardening wears off.
    const before = this.fight.hardened.length;
    this.fight.hardened = this.fight.hardened.filter((t) => t > this.clock);
    // A cast.
    this.fight.castIn -= dt;
    if (this.fight.castIn <= 0) {
      this.fight.castIn = SOW_FIGHT.castEvery;
      const moulds = [...SOW_MOULDS];
      for (let i = 0; i < SOW_FIGHT.pigs(inBed.length) && moulds.length; i++) {
        const at = moulds.splice(Math.floor(this.rng() * moulds.length), 1)[0];
        const pig = new EnemySim({ id: `${this.id}.pig-${++this.pigs}`, type: 'pig', pos: at, yaw: yawTo(at, sow.pos2) }, this.colliders);
        this.enemies.push(pig);
        this.rooms.set(pig.id, 'pig_bed');
        out.spawned.push(pig);
      }
    }
    // The pigs crawl back to it.
    for (const pig of [...this.enemies]) {
      if (!this.isPig(pig) || !pig.brain.alive) continue;
      const d = dist2(pig.pos2, sow.pos2);
      if (d <= sow.def.radius + pig.def.radius + 0.4) {
        this.removePig(pig, out);
        sow.brain.health = Math.min(sow.def.maxHealth, sow.brain.health + sow.def.maxHealth * SOW_FIGHT.heal);
        if (this.fight.hardened.length < SOW_FIGHT.hardenMax) this.fight.hardened.push(this.clock + SOW_FIGHT.hardenSeconds);
        continue;
      }
      // Hit and staggered, a pig stops for a moment.
      if (pig.brain.state === 'stagger') {
        pig.brain.update(dt, { distToPlayer: 99, angleToPlayer: 0, playerAlive: false, distFromHome: 0, atWaypoint: true, hasPatrol: false });
        continue;
      }
      pig.yaw = turnToward(pig.yaw, yawTo(pig.pos2, sow.pos2), pig.def.turnRate * dt);
      const step = Math.min(d, SOW_FIGHT.pigSpeed * dt);
      pig.x += Math.sin(pig.yaw) * step;
      pig.z += Math.cos(pig.yaw) * step;
      pig.y = terrainHeight(pig.x, pig.z);
      pig.speedNow = SOW_FIGHT.pigSpeed;
      pig.brain.state = 'chase';
    }
    if (this.fight.hardened.length !== before) out.changed = true;
    // Its defense follows the pigs in it (its health keeps its share).
    const want = sowFor(SOW, this.fight.players, this.fight.hardened.length);
    if (want.defense !== sow.def.defense || want.maxHealth !== sow.def.maxHealth) sow.brain.setDef(want);
    return out;
  }

  private removePig(pig: EnemySim, out: FightStep): void {
    const i = this.enemies.indexOf(pig);
    if (i < 0) return;
    this.enemies.splice(i, 1);
    this.rooms.delete(pig.id);
    this.lastSent.delete(pig.id);
    out.removed.push(pig.id);
  }

  view(): DepthsView {
    return { id: this.id, open: [...this.open], players: this.members.size, ...(this.hardened ? { hardened: this.hardened } : {}) };
  }
}

/** Every copy, and which one each player is in. */
export class DepthsBook {
  private copies = new Map<string, DepthsCopy>();
  private of = new Map<string, string>();
  private nextId = 1;

  constructor(private now: () => number) {}

  get all(): DepthsCopy[] {
    return [...this.copies.values()];
  }

  copyOf(memberId: string): DepthsCopy | null {
    const c = this.of.get(memberId);
    return c ? (this.copies.get(c) ?? null) : null;
  }

  byId(id: string | null): DepthsCopy | null {
    return id ? (this.copies.get(id) ?? null) : null;
  }

  /**
   * Put a player in their party's copy: the one a party mate is in, or the party's own, or a new one. Null when every copy
   * is taken.
   */
  enter(memberId: string, party: string, mates: readonly string[]): DepthsCopy | null {
    this.leave(memberId);
    let c = mates.map((m) => this.copyOf(m)).find((x): x is DepthsCopy => !!x) ?? [...this.copies.values()].find((x) => x.party === party) ?? null;
    if (!c) {
      if (this.copies.size >= MAX_COPIES) this.dropEmpty(true);
      if (this.copies.size >= MAX_COPIES) return null;
      c = new DepthsCopy(`d${this.nextId++}`, party, this.now());
      this.copies.set(c.id, c);
    }
    c.members.add(memberId);
    c.emptySince = null;
    this.of.set(memberId, c.id);
    return c;
  }

  /** Take a player out of their copy. Returns the copy they were in. */
  leave(memberId: string): DepthsCopy | null {
    const c = this.copyOf(memberId);
    if (!c) return null;
    c.members.delete(memberId);
    this.of.delete(memberId);
    if (c.members.size === 0) c.emptySince = this.now();
    return c;
  }

  /** Let go of copies empty for a while (all empty ones, when room is needed). */
  dropEmpty(all = false): void {
    const t = this.now();
    for (const c of this.copies.values()) if (c.emptySince !== null && (all || t - c.emptySince >= EMPTY_COPY_MS)) this.copies.delete(c.id);
  }
}
