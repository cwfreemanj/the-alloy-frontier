/**
 * Wheal Orla in the browser (docs/mine.md): which level of the mine this player is in, the prompts at its ways down and
 * up, the level drawn, and the rooms named as the player walks in. Online the server moves players and checks the
 * winze's gate; offline a guest's character is the browser's, so it moves them and checks the gate itself.
 */
import { BASE_ZONES, MINE_LEVELS, PLACE_REACH, placeById, roomIn, surfaceExit, type Place, type PlaceId, type PlaceRoom, type PlaceSpot, type Zone } from '@alloy/world';
import { placeGate } from '@alloy/session';
import { dist2, type Vec2 } from '@alloy/game-rules';
import type * as THREE from 'three';
import type { Session } from '../state/Session';
import { MineWorld } from '../world/MineWorld';

/** What the HUD's banner says under each level's name. */
const SUBTITLE: Partial<Record<PlaceId, string>> = {
  adit: 'Old workings under the Ironglass Quarry, and their common ore',
  fathom10: 'Ten fathoms below the adit: uncommon and rare ore',
};

/** A level's name without the mine's: "the 10-Fathom Level". */
const short = (p: Place): string => p.name.replace(/^Wheal Orla: /, '');

export type MineMove = { id: PlaceId | null; at: PlaceSpot } | { message: string };

export class MineClient {
  /** The level of the mine this player is in (null: not in the mine). */
  here: PlaceId | null = null;
  readonly world: MineWorld;
  private room: PlaceRoom | null = null;

  constructor(scene: THREE.Scene, quality: 'low' | 'medium' | 'high') {
    this.world = new MineWorld(quality);
    for (const g of this.world.groups) scene.add(g);
    scene.add(MineWorld.mouth());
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

  /** The mine as an area, for the HUD: it counts as the Ironglass Quarry's, named for its level. */
  zone(): Zone | null {
    const p = this.place;
    return p ? { ...BASE_ZONES[2], name: p.name, subtitle: SUBTITLE[p.id] ?? BASE_ZONES[2].subtitle } : null;
  }

  /** The rooms of the level, for the minimap. */
  get rooms(): readonly PlaceRoom[] | null {
    return this.place?.rooms ?? null;
  }

  /** What E does here: go down at a way down, or up at this level's way up. */
  prompt(p: Vec2): { op: 'down' | 'up'; label: string; d: number } | null {
    const here = this.place;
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
  localMove(op: 'down' | 'up', s: Session, p: Vec2): MineMove {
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

  /** Where a player down the mine comes out when the shared world goes (they're saved there too). */
  get way(): PlaceSpot | null {
    const p = this.place;
    return p ? surfaceExit(p) : null;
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

  update(time: number): void {
    this.world.update(time);
  }
}
