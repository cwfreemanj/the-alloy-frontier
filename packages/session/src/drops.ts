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
/** The most a world keeps on the ground at once (the oldest go first). */
export const MAX_GROUND_DROPS = 200;

/** What lies on the ground. */
export type GroundGoods =
  | { kind: 'item'; item: ItemInstance; wear?: ItemWear | null }
  | { kind: 'mat'; materialId: MaterialId; quantity: number; quality: number };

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
  /** Item: blueprint id, rarity and found look ("type:shape:blend"). */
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
  private drops = new Map<string, { id: string; pos: { x: number; y: number; z: number }; goods: GroundGoods; by: string; at: number; view: DropView }>();
  private seq = 0;
  /** Changed since the last look (the server sends the list when it is). */
  dirty = false;

  constructor(private now: () => number = Date.now) {}

  put(goods: GroundGoods, pos: { x: number; y: number; z: number }, by: string, view: Omit<DropView, 'id' | 'x' | 'y' | 'z' | 'by'>): DropView {
    const id = `drop${++this.seq}-${this.now().toString(36)}`;
    // A little apart from earlier drops at the same spot, so each can be seen and picked.
    const near = [...this.drops.values()].filter((d) => Math.hypot(d.pos.x - pos.x, d.pos.z - pos.z) < 0.3).length;
    const a = near * 2.4;
    const at = { x: pos.x + Math.cos(a) * 0.35 * Math.min(1, near), y: pos.y, z: pos.z + Math.sin(a) * 0.35 * Math.min(1, near) };
    const v: DropView = { id, x: Math.round(at.x * 100) / 100, y: Math.round(at.y * 100) / 100, z: Math.round(at.z * 100) / 100, by, ...view };
    this.drops.set(id, { id, pos: at, goods, by, at: this.now(), view: v });
    while (this.drops.size > MAX_GROUND_DROPS) this.drops.delete(this.drops.keys().next().value as string);
    this.dirty = true;
    return v;
  }

  take(id: string, pos: Vec2, slack = 0): GroundGoods | null {
    const d = this.drops.get(id);
    if (!d || Math.hypot(d.pos.x - pos.x, d.pos.z - pos.z) > PICKUP_RANGE + slack) return null;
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
    return this.drops.get(id)?.view ?? null;
  }

  /** Clear what has lain too long. Returns whether anything went. */
  expire(): boolean {
    const t = this.now();
    let gone = false;
    for (const [id, d] of this.drops) if (t - d.at > DROP_LIFETIME_MS) (this.drops.delete(id), (gone = true));
    if (gone) this.dirty = true;
    return gone;
  }

  list(): DropView[] {
    return [...this.drops.values()].map((d) => d.view);
  }
}
