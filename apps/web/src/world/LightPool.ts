/**
 * A fixed number of lamps (docs/perf/2026-12-05-evaluation.md).
 *
 * three.js builds a shader for each number of point lights in view. When that number changes (a lamp-lit ruin coming
 * within its draw distance, going down into the Foundry Depths), every lit shader in the scene is rebuilt at once: a
 * stall of a tenth of a second or more. So the scene has exactly `size` real point lights, always there, and each frame
 * they're given to the lamps that matter most near the player. The lamps themselves stay where they were made (their
 * owners still flicker and pulse them) but no longer light anything on their own.
 */
import * as THREE from 'three';

export class LightPool {
  readonly group = new THREE.Group();
  private slots: THREE.PointLight[] = [];
  private sources: THREE.PointLight[] = [];
  /**
   * Short flashes of light from the combat effects (fx/Effects.ts): sources like the lamps, ranked with them, that die
   * away on their own. They are never added to the scene, so they don't change the number of lights either.
   */
  private flashes: Array<{ light: THREE.PointLight; born: number; life: number; peak: number }> = [];
  private readonly at = new THREE.Vector3();
  private readonly ranked: Array<{ s: THREE.PointLight; score: number; x: number; y: number; z: number }> = [];

  constructor(size: number) {
    this.group.name = 'light-pool';
    this.setSize(size);
  }

  get size(): number {
    return this.slots.length;
  }

  /** How many real lights (changing it rebuilds the shaders once: only on a change of graphics preset). */
  setSize(size: number): void {
    while (this.slots.length > size) this.group.remove(this.slots.pop()!);
    while (this.slots.length < size) {
      const l = new THREE.PointLight(0xffffff, 0, 1, 2);
      this.slots.push(l);
      this.group.add(l);
    }
  }

  /** Every point light under `root` becomes a lamp the pool lights for (once each). */
  adoptAll(root: THREE.Object3D): void {
    root.traverse((o) => {
      const l = o as THREE.PointLight;
      if (!l.isPointLight || this.slots.includes(l) || this.sources.includes(l)) return;
      l.visible = false;
      this.sources.push(l);
    });
  }

  /** A flash of light at `at` that dies away over `seconds` (brightest at once, fading fast). */
  flash(at: THREE.Vector3, color: THREE.ColorRepresentation, intensity: number, distance: number, seconds: number): void {
    // Few at a time: the oldest gives way.
    if (this.flashes.length >= 6) this.flashes.shift();
    const light = new THREE.PointLight(color, intensity, distance, 1.6);
    light.position.copy(at);
    light.updateMatrixWorld();
    this.flashes.push({ light, born: performance.now(), life: Math.max(0.05, seconds) * 1000, peak: intensity });
  }

  /** Flashes showing now. */
  get flashCount(): number {
    return this.flashes.length;
  }

  /** Give the real lights to the lamps that light the most around `focus` (those in hidden groups don't count). */
  update(focus: THREE.Vector3): void {
    const r = this.ranked;
    r.length = 0;
    const now = performance.now();
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      const k = (now - f.born) / f.life;
      if (k >= 1) {
        this.flashes.splice(i, 1);
        continue;
      }
      f.light.intensity = f.peak * (1 - k) * (1 - k);
      const d = f.light.position.distanceTo(focus);
      if (d > f.light.distance + 25) continue;
      // A flash outranks the lamps while it lasts: it's what the player is looking at.
      r.push({ s: f.light, score: 1e6 + f.light.intensity, x: f.light.position.x, y: f.light.position.y, z: f.light.position.z });
    }
    for (const s of this.sources) {
      if (s.intensity <= 0 || !shown(s.parent)) continue;
      s.getWorldPosition(this.at);
      const d = this.at.distanceTo(focus);
      // Lamps reach `distance` metres; one a little beyond still lights what's between it and the player.
      const reach = s.distance > 0 ? s.distance : 40;
      if (d > reach + 25) continue;
      r.push({ s, score: s.intensity / (1 + (d * d) / (reach * reach)), x: this.at.x, y: this.at.y, z: this.at.z });
    }
    r.sort((a, b) => b.score - a.score);
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      const c = r[i];
      if (!c) {
        slot.intensity = 0;
        continue;
      }
      slot.position.set(c.x, c.y, c.z);
      slot.color.copy(c.s.color);
      slot.intensity = c.s.intensity;
      slot.distance = c.s.distance;
      slot.decay = c.s.decay;
    }
  }
}

/** Visible all the way up (a lamp's own `visible` is the pool's, so it doesn't count). */
function shown(o: THREE.Object3D | null): boolean {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}
