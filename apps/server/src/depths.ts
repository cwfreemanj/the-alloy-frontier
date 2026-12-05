/**
 * The Foundry Depths on the server (docs/foundry-depths.md): a copy for each party that goes down, with its own enemies,
 * doors and fight. Every copy is at the same coordinates (DEPTHS_REGION in @alloy/world); the world room keeps them apart
 * by sending a player only their own copy, and lets enemies reach only the players in theirs.
 */
import { dist2, type Vec2 } from '@alloy/game-rules';
import type { DepthsView } from '@alloy/protocol';
import { ColliderWorld, DEPTHS_DOORS, DEPTHS_ROOMS, DEPTHS_SPAWNS, EnemySim, depthsRoomAt, depthsWalls, doorCollider, type Collider, type DepthsRoomId } from '@alloy/world';

/** At most this many copies at once (each runs its own enemies). */
export const MAX_COPIES = 16;
/** A copy nobody is in is kept this long, as its party left it, then let go. */
export const EMPTY_COPY_MS = 5 * 60_000;

/** A player as the copy sees them: where they are, for its enemies. */
export interface CopyPlayer {
  id: string;
  pos: Vec2;
}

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

  constructor(
    readonly id: string,
    /** The party it was made for (a party id, or the player's own id when alone). */
    readonly party: string,
    now: number,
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

  view(): DepthsView {
    return { id: this.id, open: [...this.open], players: this.members.size };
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
