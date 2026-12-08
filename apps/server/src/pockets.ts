/**
 * The hidden ways' copies (docs/pockets.md): each party (or player on their own) that steps through a portal gets its
 * own copy of the place behind it, as in the Foundry Depths (depths.ts), so nobody else's party is ever in it. A copy
 * goes some minutes after its last member leaves; nothing in one outlasts a restart (characters come back up at the
 * portal).
 */
import type { EnemySim } from '@alloy/world';
import type { PocketId } from '@alloy/world';

/** How many copies of all the hidden ways together, at most (each is small; the Depths have their own 16). */
export const MAX_POCKET_COPIES = 32;
/** How long an empty copy waits for its party to come back. */
const EMPTY_COPY_MS = 5 * 60_000;

export class PocketCopy {
  readonly members = new Set<string>();
  /** A secret boss's copy has its keeper (none yet: docs/pockets.md). */
  readonly enemies: EnemySim[] = [];
  /** The enemies' states last sent, by id. */
  readonly lastSent = new Map<string, string>();
  emptySince: number | null = null;

  constructor(
    readonly id: string,
    readonly pocket: PocketId,
    /** The party (or the player on their own) it was made for. */
    readonly key: string,
  ) {}

  enemy(id: string): EnemySim | undefined {
    return this.enemies.find((e) => e.id === id);
  }
}

export class PocketBook {
  private copies = new Map<string, PocketCopy>();
  private n = 0;

  constructor(private now: () => number) {}

  get all(): PocketCopy[] {
    return [...this.copies.values()];
  }

  byId(id: string | null): PocketCopy | undefined {
    return id ? this.copies.get(id) : undefined;
  }

  /**
   * Put players into their party's copy of a hidden way (made if there isn't one). Null when every copy is taken by
   * parties still in theirs.
   */
  enter(pocket: PocketId, key: string, members: readonly string[]): PocketCopy | null {
    this.dropEmpty();
    let c = this.all.find((q) => q.pocket === pocket && q.key === key);
    if (!c) {
      if (this.copies.size >= MAX_POCKET_COPIES) this.dropEmpty(true);
      if (this.copies.size >= MAX_POCKET_COPIES) return null;
      c = new PocketCopy(`p${++this.n}`, pocket, key);
      this.copies.set(c.id, c);
    }
    for (const id of members) c.members.add(id);
    c.emptySince = null;
    return c;
  }

  /** A player leaves their copy (by its way back, or by leaving the world). */
  leave(member: string): PocketCopy | null {
    for (const c of this.copies.values())
      if (c.members.delete(member)) {
        if (!c.members.size) c.emptySince = this.now();
        return c;
      }
    return null;
  }

  /** Copies empty for a while go (all empty ones, when room is needed). */
  dropEmpty(all = false): void {
    const t = this.now();
    for (const c of this.all) if (!c.members.size && (all || t - (c.emptySince ?? t) >= EMPTY_COPY_MS)) this.copies.delete(c.id);
  }
}
