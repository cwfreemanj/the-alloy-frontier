/**
 * Dropping things on the ground (playtest 3 Dec: "need to be able to drop any items, and dropping it should show that
 * item visually dropped on the ground").
 *
 * - A dropped item, or some of a material, leaves the bag and lies where the player stands. Anyone signed in who
 *   walks up to it can pick it up; after DROP_LIFETIME_MS it's gone (like discarding).
 * - The authority keeps the ground: the world server for signed-in players (everyone sees their drops), and the
 *   browser for a guest (only they see theirs: a guest's things live in their browser).
 * - Equipped things, and the last working tool of a kind, can't be dropped (the same rules as discarding).
 */
import type { Vec2 } from '@alloy/game-rules';
import type { ItemInstance, MaterialId } from '@alloy/item-gen';
import type { ItemWear } from '@alloy/crafting';

/** How close a player must stand to pick something up (m). */
export const PICKUP_RANGE = 2.6;
/** How long something lies on the ground before it's gone (ms). */
export const DROP_LIFETIME_MS = 10 * 60_000;
/** The most a world keeps on the ground at once: past it, nothing more can be dropped until something goes. */
export const MAX_GROUND_DROPS = 200;
/** The most one player can have lying on the ground at once (so no one can fill the ground on their own). */
export const MAX_DROPS_PER_PLAYER = 20;

/** What lies on the ground. */
export type GroundGoods =
  | { kind: 'item'; item: ItemInstance; wear?: ItemWear | null }
  /** traits: what a potion was brewed with (herbs.ts in @alloy/crafting). */
  | { kind: 'mat'; materialId: MaterialId; quantity: number; quality: number; traits?: Record<string, number> };

/** The ground, as the rules see it when picking up (the authority's own). */
export interface DropTable {
  /** Take a drop off the ground if it's there and within reach of `pos`; null otherwise. */
  take(id: string, pos: Vec2, slack?: number): GroundGoods | null;
}

/** One thing on the ground, as players are told about it (no item internals beyond what its picture needs). */
export interface DropView {
  id: string;
  x: number;
  y: number;
  z: number;
  k: 'item' | 'mat';
  /** Item: blueprint id, rarity and look (lookCode in @alloy/item-gen). */
  bp?: string;
  rar?: string;
  lk?: string;
  /** Material: its id and how many. */
  mat?: string;
  n?: number;
  name: string;
  /** Who dropped it. */
  by: string;
}

/** A simple ground for one authority: the world server's, or a guest's browser. */
export class Ground implements DropTable {
  private drops = new Map<string, { id: string; pos: { x: number; y: number; z: number }; goods: GroundGoods; by: string; at: number; view: DropView; held?: boolean }>();
  private seq = 0;
  /** Changed since the last look (the server sends the list when it is). */
  dirty = false;

  constructor(private now: () => number = Date.now) {}

  /** Why `by` can't drop anything more right now (null: they can). */
  refusal(by: string): string | null {
    if (this.drops.size >= MAX_GROUND_DROPS) return 'There’s too much on the ground already: pick something up first.';
    let mine = 0;
    for (const d of this.drops.values()) if (d.by === by) mine++;
    return mine >= MAX_DROPS_PER_PLAYER ? `You have ${mine} things lying on the ground: pick some up first.` : null;
  }

  put(goods: GroundGoods, pos: { x: number; y: number; z: number }, by: string, view: Omit<DropView, 'id' | 'x' | 'y' | 'z' | 'by'>): DropView {
    const id = `drop${++this.seq}-${this.now().toString(36)}`;
    // A little apart from earlier drops at the same spot, so each can be seen and picked.
    const near = [...this.drops.values()].filter((d) => Math.hypot(d.pos.x - pos.x, d.pos.z - pos.z) < 0.3).length;
    const a = near * 2.4;
    const at = { x: pos.x + Math.cos(a) * 0.35 * Math.min(1, near), y: pos.y, z: pos.z + Math.sin(a) * 0.35 * Math.min(1, near) };
    const v: DropView = { id, x: Math.round(at.x * 100) / 100, y: Math.round(at.y * 100) / 100, z: Math.round(at.z * 100) / 100, by, ...view };
    this.drops.set(id, { id, pos: at, goods, by, at: this.now(), view: v });
    this.dirty = true;
    return v;
  }

  take(id: string, pos: Vec2, slack = 0): GroundGoods | null {
    const d = this.drops.get(id);
    if (!d || d.held || Math.hypot(d.pos.x - pos.x, d.pos.z - pos.z) > PICKUP_RANGE + slack) return null;
    this.drops.delete(id);
    this.dirty = true;
    return d.goods;
  }

  /** Put something back (a pickup the bag couldn't take). */
  restore(id: string, goods: GroundGoods, view: DropView): void {
    this.drops.set(id, { id, pos: { x: view.x, y: view.y, z: view.z }, goods, by: view.by, at: this.now(), view });
    this.dirty = true;
  }

  view(id: string): DropView | null {
    const d = this.drops.get(id);
    return d && !d.held ? d.view : null;
  }

  /**
   * Keep a drop out of sight and out of reach (the world server, until the dropper's save has gone through: otherwise
   * someone could pick it up and be saved with it while the dropper's save, still holding it, never lands).
   */
  hold(id: string): void {
    const d = this.drops.get(id);
    if (d) d.held = true;
  }

  /** Show a held drop: it can be picked up now. */
  release(id: string): void {
    const d = this.drops.get(id);
    if (d?.held) (delete d.held, (this.dirty = true));
  }

  /** Take a drop away whatever its state (a held drop whose dropper's save failed goes back to them). */
  remove(id: string): GroundGoods | null {
    const d = this.drops.get(id);
    if (!d) return null;
    this.drops.delete(id);
    this.dirty = true;
    return d.goods;
  }

  /** Clear what has lain too long. Returns whether anything went. */
  expire(): boolean {
    const t = this.now();
    let gone = false;
    for (const [id, d] of this.drops) if (!d.held && t - d.at > DROP_LIFETIME_MS) (this.drops.delete(id), (gone = true));
    if (gone) this.dirty = true;
    return gone;
  }

  list(): DropView[] {
    return [...this.drops.values()].filter((d) => !d.held).map((d) => d.view);
  }
}
