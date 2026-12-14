/**
 * Ambient life by the water (14 Dec 2026, the creative director): fiddler crabs on the river's banks, waving their big
 * claw (Bohdan Lvov's Dancing Crab, CC BY 4.0; Creatures.ts) and scuttling a little way sideways and back. Only drawn in
 * this browser: the world server knows nothing of them, and they can't be fought.
 */
import * as THREE from 'three';
import { RIVERS, terrainHeight } from '@alloy/world';
import { createCreature, type CreatureBody } from '../entities/models/Creatures';

interface Crab {
  body: CreatureBody;
  home: THREE.Vector3;
  /** Along the bank (unit, x z): the way it scuttles. */
  along: THREE.Vector2;
  phase: number;
  pace: number;
}

/** How many crabs, and how far from the player they're still moved (they're only seen close). */
const COUNT = 10;
const NEAR = 45;

export class Critters {
  readonly group = new THREE.Group();
  private crabs: Crab[] = [];
  private lastTry = -Infinity;

  constructor(scene: THREE.Scene) {
    this.group.name = 'critters';
    scene.add(this.group);
  }

  /** Where the crabs live: evenly along the river below the falls, on alternate banks, just out of the water. */
  static spots(count = COUNT): Array<{ x: number; z: number; tx: number; tz: number; side: number }> {
    const out: Array<{ x: number; z: number; tx: number; tz: number; side: number }> = [];
    for (const r of RIVERS) {
      // Past the falls (the first 14 m) and short of the end.
      const usable = r.samples.filter((s) => s.s > 14 && s.s < r.length - 6);
      for (let i = 0; i < count; i++) {
        const s = usable[Math.floor(((i + 0.5) / count) * usable.length)];
        if (!s) continue;
        const side = i % 2 ? 1 : -1;
        // The bank's normal: the flow turned a quarter.
        const nx = -s.tz * side;
        const nz = s.tx * side;
        const off = s.w + 0.7;
        out.push({ x: s.x + nx * off, z: s.z + nz * off, tx: s.tx, tz: s.tz, side });
      }
    }
    return out;
  }

  private build(): void {
    for (const at of Critters.spots()) {
      const body = createCreature('crab');
      if (!body) return; // not loaded (yet, or at all)
      const home = new THREE.Vector3(at.x, terrainHeight(at.x, at.z), at.z);
      body.root.position.copy(home);
      // Facing the water.
      body.root.rotation.y = Math.atan2(-(-at.tz * at.side), -(at.tx * at.side));
      this.group.add(body.root);
      this.crabs.push({ body, home, along: new THREE.Vector2(at.tx, at.tz), phase: Math.random() * 10, pace: 0.6 + Math.random() * 0.5 });
    }
  }

  update(dt: number, time: number, player: THREE.Vector3): void {
    if (!this.crabs.length) {
      // Until the model has loaded, look again every two seconds.
      if (time - this.lastTry < 2) return;
      this.lastTry = time;
      this.build();
      if (!this.crabs.length) return;
    }
    for (const c of this.crabs) {
      const near = c.home.distanceToSquared(player) < NEAR * NEAR;
      c.body.root.visible = near;
      if (!near) continue;
      // A short sideways scuttle now and then, back to where it started; it dances all the while.
      const t = time * c.pace + c.phase;
      const step = Math.sin(t) > 0.55 ? Math.sin(t * 3) * 0.4 : 0;
      c.body.root.position.set(c.home.x + c.along.x * step, c.home.y, c.home.z + c.along.y * step);
      c.body.update(dt, { state: 'idle', speed: 0, k: 0 });
    }
  }
}
