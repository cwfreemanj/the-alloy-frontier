/**
 * Wheal Orla in the browser (docs/mine.md): which level of the mine this player is in, the prompts at its ways down and
 * up, the level drawn, and the rooms named as the player walks in. Online the server moves players and checks the
 * winze's gate; offline a guest's character is the browser's, so it moves them and checks the gate itself.
 *
 * The hidden ways (docs/pockets.md) are places too: their portals show only to a character who has earned them, and
 * only the server takes anyone through (and a party's leader takes the members near them).
 */
import { BASE_ZONES, MINE_LEVELS, PLACE_REACH, POCKET_PLACES, POCKET_PORTALS, ZONES, placeById, roomIn, surfaceExit, type Place, type PlaceId, type PlaceRoom, type PlaceSpot, type PocketId, type Zone } from '@alloy/world';
import { placeGate, pocketOpen } from '@alloy/session';
import { dist2, type Vec2 } from '@alloy/game-rules';
import type * as THREE from 'three';
import type { Session } from '../state/Session';
import { MineWorld } from '../world/MineWorld';
import { showInMirrors } from '../world/WorldMirror';

/** What the HUD's banner says under each level's name. */
const SUBTITLE: Partial<Record<PlaceId, string>> = {
  adit: 'Old workings under the Ironglass Quarry, and their common ore',
  fathom10: 'Ten fathoms below the adit: uncommon and rare ore',
};

/** A level's name without the mine's: "the 10-Fathom Level". */
const short = (p: Place): string => p.name.replace(/^Wheal Orla: /, '');

export type MineMove = { id: PlaceId | null; at: PlaceSpot } | { message: string };
/** What E does at a way: Wheal Orla's down or up, a hidden way's in or out. */
export type MineOp = 'down' | 'up' | 'enter' | 'leave';

const isPocket = (p: Place | null): boolean => !!p && POCKET_PLACES.includes(p);

export class MineClient {
  /** The level of the mine this player is in (null: not in the mine). */
  here: PlaceId | null = null;
  readonly world: MineWorld;
  private room: PlaceRoom | null = null;
  /** The hidden ways' portals on the surface. */
  private readonly portals: Map<PocketId, THREE.Group>;

  /** `ways`: this copy of the game has the hidden ways (the contest copy has no accounts, and they need one). */
  constructor(scene: THREE.Scene, quality: 'low' | 'medium' | 'high', private readonly ways = true) {
    this.world = new MineWorld(quality);
    scene.add(...this.world.groups, MineWorld.mouth());
    this.portals = this.world.portals();
    for (const g of this.portals.values()) scene.add(g);
    for (const g of this.world.groups) showInMirrors(g);
  }

  get inside(): boolean {
    return this.here !== null;
  }

  get place(): Place | null {
    return this.here ? placeById(this.here) : null;
  }

  /** Where a player who falls down here comes back: where they came down. */
  get respawn(): PlaceSpot | null {
    return this.place?.arrival ?? null;
  }

  /** The place as an area, for the HUD: the mine counts as the Ironglass Quarry's, a hidden way as its path's zone. */
  zone(): Zone | null {
    const p = this.place;
    if (!p) return null;
    const base = ZONES.find((z) => z.id === p.zone) ?? BASE_ZONES[2];
    return { ...base, name: p.name, subtitle: SUBTITLE[p.id] ?? (isPocket(p) ? 'A way few have found' : base.subtitle) };
  }

  /** The rooms of the level, for the minimap. */
  get rooms(): readonly PlaceRoom[] | null {
    return this.place?.rooms ?? null;
  }

  /** What E does here: go down at a way down, or up at this level's way up; through a hidden way's portal, or back. */
  prompt(p: Vec2, s?: Session): { op: MineOp; label: string; d: number } | null {
    const here = this.place;
    if (isPocket(here)) {
      const d = dist2(here!.wayUp, p);
      return d < PLACE_REACH ? { op: 'leave', label: 'Step back through', d } : null;
    }
    if (!here && s && this.ways)
      for (const w of POCKET_PORTALS) {
        const d = dist2(w.at, p);
        if (d < PLACE_REACH && pocketOpen(s, w.id)) return { op: 'enter', label: 'Step through the shimmer', d };
      }
    if (here) {
      const d = dist2(here.wayUp, p);
      if (d < PLACE_REACH) return { op: 'up', label: here.above ? `Climb up to ${short(placeById(here.above))}` : 'Climb back up to the quarry', d };
    }
    for (const pl of MINE_LEVELS) {
      if (pl.above !== this.here) continue;
      const d = dist2(pl.wayDown, p);
      if (d < PLACE_REACH) return { op: 'down', label: pl.above ? `Climb down the winze to ${short(pl)}` : 'Go down into Wheal Orla', d };
    }
    return null;
  }

  /** Offline, where E takes a guest (their character is the browser's, so it checks the winze's gate itself). */
  localMove(op: MineOp, s: Session, p: Vec2): MineMove {
    // Only the shared world takes anyone through a hidden way.
    if (op === 'enter' || op === 'leave') return { message: 'Whatever this is, it answers only when you’re online and signed in.' };
    if (op === 'up') {
      const here = this.place;
      if (!here || dist2(here.wayUp, p) >= PLACE_REACH) return { message: 'The way up is where you came down.' };
      return { id: here.above, at: here.exit };
    }
    const to = MINE_LEVELS.find((pl) => pl.above === this.here && dist2(pl.wayDown, p) < PLACE_REACH);
    if (!to) return { message: 'There is no way down here.' };
    const gate = placeGate(s, to);
    return gate.ok ? { id: to.id, at: to.arrival } : { message: gate.message };
  }

  /** Moved (by the server, or by localMove): draw the level and remember it. Whether that changed the level. */
  moved(id: PlaceId | null): boolean {
    const changed = id !== this.here;
    this.here = id;
    this.room = null;
    this.world.show(id);
    return changed;
  }

  /** Where a player down here comes out above ground (a signed-in character is saved there too). */
  get way(): PlaceSpot | null {
    const p = this.place;
    return p ? surfaceExit(p) : null;
  }

  /** In a hidden way: its copy is the server's, and goes when the shared world does. Wheal Orla goes on without it. */
  get inCopy(): boolean {
    return isPocket(this.place);
  }

  /** The room the player just walked into (null when it's the same as before). */
  enteredRoom(p: Vec2): PlaceRoom | null {
    const here = this.place;
    if (!here) return null;
    const r = roomIn(here, p);
    if (!r || r.id === this.room?.id) return null;
    this.room = r;
    return r;
  }

  /** The lanterns and portals move; each surface portal shows only to a character who has earned it. */
  update(time: number, s?: Session): void {
    for (const [id, g] of this.portals) g.visible = this.ways && !this.here && !!s && pocketOpen(s, id);
    this.world.update(time);
  }
}
