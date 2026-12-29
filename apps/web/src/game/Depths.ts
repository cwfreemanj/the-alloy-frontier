/**
 * The Foundry Depths in the browser (docs/foundry-depths.md): what the server says of this player's copy, the rooms drawn,
 * the doors in the colliders, and where E takes you. The server decides everything; this follows.
 */
import { BASE_ZONES, DEPTHS_ARRIVAL, DEPTHS_DOORS, DEPTHS_REACH, DEPTHS_ROOMS, DEPTHS_WAY_DOWN, DEPTHS_WAY_UP, depthsRoomAt, doorCollider, terrainHeight, type Collider, type ColliderWorld, type DepthsRoom, type Zone } from '@alloy/world';
import type { DepthsView } from '@alloy/protocol';
import { dist2, type Vec2 } from '@alloy/game-rules';
import type * as THREE from 'three';
import { DepthsWorld } from '../world/DepthsWorld';
import { showInMirrors } from '../world/WorldMirror';

/** The Depths as an area, for the HUD (they count as the Foundry's for levels and finds). */
export const DEPTHS_ZONE: Zone = { ...BASE_ZONES[3], name: 'The Foundry Depths', subtitle: 'Under the Dormant Foundry, where its iron was made' };

export class DepthsClient {
  view: DepthsView | null = null;
  readonly world: DepthsWorld;
  private doors = new Map<string, Collider>();
  private room: DepthsRoom | null = null;

  constructor(
    scene: THREE.Scene,
    private colliders: ColliderWorld,
    quality: 'low' | 'medium' | 'high',
  ) {
    this.world = new DepthsWorld(quality);
    scene.add(this.world.group);
    showInMirrors(this.world.group);
    // The way down, in the Dormant Foundry: a stairhouse whose mouth faces the foundry's heart, its walls solid.
    const heart = BASE_ZONES.find((z) => z.id === 'foundry')?.center ?? { x: DEPTHS_WAY_DOWN.x, z: DEPTHS_WAY_DOWN.z - 1 };
    const house = DepthsWorld.wayDown(DEPTHS_WAY_DOWN, terrainHeight(DEPTHS_WAY_DOWN.x, DEPTHS_WAY_DOWN.z), heart);
    scene.add(house.group);
    showInMirrors(house.group);
    for (const c of house.colliders) this.colliders.add(c);
  }

  get inside(): boolean {
    return this.view !== null;
  }

  /** Where a player who falls comes back. */
  get respawn(): { x: number; z: number; yaw: number } | null {
    return this.view ? DEPTHS_ARRIVAL : null;
  }

  /**
   * The server's word on this player's copy. Returns 'entered' or 'left' when that changed (the game moves the player and
   * turns the world's lights), else null.
   */
  apply(view: DepthsView | null): 'entered' | 'left' | null {
    const was = this.view;
    this.view = view;
    const open = new Set(view?.open ?? []);
    // Shut doors are walls (to the browser; the server checks crossings itself).
    for (const d of DEPTHS_DOORS) {
      const shut = !!view && !open.has(d.id);
      const c = this.doors.get(d.id);
      if (shut && !c) {
        const n = doorCollider(d);
        this.colliders.add(n);
        this.doors.set(d.id, n);
      } else if (!shut && c) {
        this.colliders.remove(c);
        this.doors.delete(d.id);
      }
    }
    this.world.setOpen(open, !was);
    this.world.setVisible(!!view);
    if (!was && view) return 'entered';
    if (was && !view) {
      this.room = null;
      return 'left';
    }
    return null;
  }

  /** A door that opened since the last view, for a message. */
  opened(before: readonly string[], after: readonly string[]): DepthsRoom | null {
    const id = after.find((d) => !before.includes(d));
    const door = DEPTHS_DOORS.find((d) => d.id === id);
    return door ? (DEPTHS_ROOMS.find((r) => r.minZ === door.z) ?? null) : null;
  }

  /** The room the player just walked into (null when it's the same as before). */
  enteredRoom(p: Vec2): DepthsRoom | null {
    if (!this.view) return null;
    const r = depthsRoomAt(p);
    if (!r || r.id === this.room?.id) return null;
    this.room = r;
    return r;
  }

  /** What E does here: go down at the way down, or up at the foot of the stairs. */
  prompt(p: Vec2, online: boolean): { op: 'enter' | 'leave'; label: string; d: number } | null {
    if (this.view) {
      const d = dist2(DEPTHS_WAY_UP, p);
      return d < DEPTHS_REACH ? { op: 'leave', label: 'Climb back up to the Foundry', d } : null;
    }
    const d = dist2(DEPTHS_WAY_DOWN, p);
    if (d >= DEPTHS_REACH) return null;
    return { op: 'enter', label: online ? 'Go down into the Foundry Depths (with your party)' : 'The Foundry Depths · they need the shared world', d };
  }

  update(time: number, dt: number): void {
    this.world.update(time, dt);
  }
}
