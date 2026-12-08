/**
 * Glowing strips for the combat effects (docs/combat-effects.md), all in one buffer and one draw call:
 * - weapon trails: where the blade has just been, sampled each frame and smoothed between frames, fading behind it;
 * - lightning: thick bolts facing the camera, a white-hot core in a coloured glow (WebGL lines are always 1 pixel).
 * Nothing is allocated per frame once the trails exist.
 */
import * as THREE from 'three';

export interface TrailStyle {
  /** The trail's body (linear colour, may go above 1 to glow). */
  color: THREE.Color;
  /** Its bright outer edge, where the tip passed. */
  edge: THREE.Color;
  /** How long a point of it lasts (s). */
  life: number;
  /** Electric: the edge jumps and flickers. */
  electric?: boolean;
  /** How much of the body shows behind the edge, 0..1 (default 0.45). A full spin keeps it low: a ring, not a sheet. */
  body?: number;
}

export interface BoltStyle {
  glow: THREE.Color;
  core: THREE.Color;
  /** Metres across the glow, and the core. */
  width: number;
  coreWidth: number;
  /** Seconds. */
  life: number;
}

const MAX_SAMPLES = 40;
const MAX_VERTS = 6144;
const MAX_INDEX = MAX_VERTS * 5;
const MAX_BOLTS = 96;
const MAX_BOLT_POINTS = 24;

interface Trail {
  /** Ring of samples: base xyz, tip xyz, time, strength. */
  s: Float32Array;
  head: number;
  n: number;
  style: TrailStyle;
}

interface Bolt {
  pts: Float32Array;
  n: number;
  age: number;
  style: BoltStyle;
  alive: boolean;
}

const tmp = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3() };

/** Catmull-Rom between p1 and p2 at t (each a value), with p0 and p3 their neighbours. */
const cr = (p0: number, p1: number, p2: number, p3: number, t: number): number => {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
};

export class Ribbons {
  readonly mesh: THREE.Mesh;
  private readonly pos = new Float32Array(MAX_VERTS * 3);
  private readonly col = new Float32Array(MAX_VERTS * 4);
  private readonly idx = new Uint16Array(MAX_INDEX);
  private readonly geo = new THREE.BufferGeometry();
  private readonly trails = new Map<string, Trail>();
  private readonly bolts: Bolt[] = [];
  private now = 0;
  private v = 0;
  private i = 0;

  constructor() {
    const p = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    const c = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    const ix = new THREE.BufferAttribute(this.idx, 1).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', p);
    this.geo.setAttribute('color', c);
    this.geo.setIndex(ix);
    this.geo.setDrawRange(0, 0);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.mesh.name = 'fx-ribbons';
    for (let k = 0; k < MAX_BOLTS; k++) this.bolts.push({ pts: new Float32Array(MAX_BOLT_POINTS * 3), n: 0, age: 0, style: null as unknown as BoltStyle, alive: false });
  }

  /** Bolts showing now (for tests and the performance overlay). */
  get boltCount(): number {
    let n = 0;
    for (const b of this.bolts) if (b.alive) n++;
    return n;
  }

  /** Vertices drawn last frame. */
  get vertexCount(): number {
    return this.v;
  }

  /** The paths of the bolts showing now, as x, y, z triples (for tests). */
  boltPaths(): number[][] {
    return this.bolts.filter((b) => b.alive).map((b) => Array.from(b.pts.subarray(0, b.n * 3)));
  }

  /** Trails being drawn now (for tests). */
  get trailCount(): number {
    return this.trails.size;
  }

  /**
   * One frame of a blade's sweep: its base and tip now. `strength` (0..1) scales it (a slow blade leaves less).
   * Call it every frame while the blade swings; the trail fades out behind it on its own.
   */
  trail(key: string, base: THREE.Vector3, tip: THREE.Vector3, style: TrailStyle, strength = 1): void {
    let t = this.trails.get(key);
    if (!t) this.trails.set(key, (t = { s: new Float32Array(MAX_SAMPLES * 8), head: 0, n: 0, style }));
    t.style = style;
    // Two samples in one frame (a hit-stop): keep the newer.
    const last = t.n ? (t.head - 1 + MAX_SAMPLES) % MAX_SAMPLES : -1;
    const k = last >= 0 && this.now - t.s[last * 8 + 6] < 1e-4 ? last : t.head;
    if (k === t.head) {
      t.head = (t.head + 1) % MAX_SAMPLES;
      t.n = Math.min(MAX_SAMPLES, t.n + 1);
    }
    const s = t.s;
    s[k * 8] = base.x;
    s[k * 8 + 1] = base.y;
    s[k * 8 + 2] = base.z;
    s[k * 8 + 3] = tip.x;
    s[k * 8 + 4] = tip.y;
    s[k * 8 + 5] = tip.z;
    s[k * 8 + 6] = this.now;
    s[k * 8 + 7] = Math.max(0, Math.min(1, strength));
  }

  /** Stop a trail at once (its owner is gone). */
  dropTrail(key: string): void {
    this.trails.delete(key);
  }

  /** A bolt along a path of x, y, z triples (up to 24 points; longer paths are thinned). False when none is free. */
  bolt(path: ArrayLike<number>, style: BoltStyle): boolean {
    const b = this.bolts.find((x) => !x.alive);
    if (!b) return false;
    const n = Math.floor(path.length / 3);
    const step = n > MAX_BOLT_POINTS ? (n - 1) / (MAX_BOLT_POINTS - 1) : 1;
    const m = Math.min(n, MAX_BOLT_POINTS);
    for (let k = 0; k < m; k++) {
      const src = Math.min(n - 1, Math.round(k * step));
      b.pts[k * 3] = path[src * 3];
      b.pts[k * 3 + 1] = path[src * 3 + 1];
      b.pts[k * 3 + 2] = path[src * 3 + 2];
    }
    b.n = m;
    b.age = 0;
    b.style = style;
    b.alive = m >= 2;
    return b.alive;
  }

  update(dt: number, camera: THREE.Vector3): void {
    this.now += dt;
    this.v = 0;
    this.i = 0;
    for (const [key, t] of this.trails) {
      // Forget samples older than the trail's life.
      while (t.n > 0) {
        const oldest = (t.head - t.n + MAX_SAMPLES) % MAX_SAMPLES;
        if (this.now - t.s[oldest * 8 + 6] <= t.style.life) break;
        t.n--;
      }
      if (t.n === 0) {
        this.trails.delete(key);
        continue;
      }
      if (t.n >= 2) this.buildTrail(t);
    }
    for (const b of this.bolts) {
      if (!b.alive) continue;
      b.age += dt;
      if (b.age >= b.style.life) {
        b.alive = false;
        continue;
      }
      this.buildBolt(b, camera);
    }
    const g = this.geo;
    (g.attributes.position as THREE.BufferAttribute).clearUpdateRanges();
    (g.attributes.position as THREE.BufferAttribute).addUpdateRange(0, Math.max(1, this.v) * 3);
    (g.attributes.color as THREE.BufferAttribute).clearUpdateRanges();
    (g.attributes.color as THREE.BufferAttribute).addUpdateRange(0, Math.max(1, this.v) * 4);
    g.index!.clearUpdateRanges();
    g.index!.addUpdateRange(0, Math.max(1, this.i));
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.index!.needsUpdate = true;
    g.setDrawRange(0, this.i);
  }

  private vert(x: number, y: number, z: number, c: THREE.Color, a: number, mul = 1): number {
    const k = this.v++;
    this.pos[k * 3] = x;
    this.pos[k * 3 + 1] = y;
    this.pos[k * 3 + 2] = z;
    this.col[k * 4] = c.r * mul;
    this.col[k * 4 + 1] = c.g * mul;
    this.col[k * 4 + 2] = c.b * mul;
    this.col[k * 4 + 3] = a;
    return k;
  }

  private quad(a: number, b: number, c: number, d: number): void {
    const x = this.idx;
    const i = this.i;
    x[i] = a;
    x[i + 1] = b;
    x[i + 2] = c;
    x[i + 3] = a;
    x[i + 4] = c;
    x[i + 5] = d;
    this.i += 6;
  }

  private buildTrail(t: Trail): void {
    const s = t.s;
    const n = t.n;
    const at = (j: number): number => ((t.head - n + j + MAX_SAMPLES * 2) % MAX_SAMPLES) * 8;
    const life = t.style.life;
    let prev = -1;
    for (let j = 0; j < n - 1; j++) {
      const i0 = at(Math.max(0, j - 1));
      const i1 = at(j);
      const i2 = at(j + 1);
      const i3 = at(Math.min(n - 1, j + 2));
      // Enough steps that a fast sweep stays round: about one every 10 cm of tip travel.
      const dist = Math.hypot(s[i2 + 3] - s[i1 + 3], s[i2 + 4] - s[i1 + 4], s[i2 + 5] - s[i1 + 5]);
      const m = Math.max(1, Math.min(8, Math.ceil(dist / 0.1)));
      for (let q = j === 0 ? 0 : 1; q <= m; q++) {
        if (this.v + 3 > MAX_VERTS || this.i + 12 > MAX_INDEX) return;
        const u = q / m;
        const bx = cr(s[i0], s[i1], s[i2], s[i3], u);
        const by = cr(s[i0 + 1], s[i1 + 1], s[i2 + 1], s[i3 + 1], u);
        const bz = cr(s[i0 + 2], s[i1 + 2], s[i2 + 2], s[i3 + 2], u);
        let tx = cr(s[i0 + 3], s[i1 + 3], s[i2 + 3], s[i3 + 3], u);
        let ty = cr(s[i0 + 4], s[i1 + 4], s[i2 + 4], s[i3 + 4], u);
        let tz = cr(s[i0 + 5], s[i1 + 5], s[i2 + 5], s[i3 + 5], u);
        const time = s[i1 + 6] + (s[i2 + 6] - s[i1 + 6]) * u;
        const strength = s[i1 + 7] + (s[i2 + 7] - s[i1 + 7]) * u;
        const fade = Math.max(0, 1 - (this.now - time) / life);
        let a = Math.pow(fade, 1.4) * strength;
        if (t.style.electric) {
          const j2 = 0.035;
          tx += (Math.random() - 0.5) * j2;
          ty += (Math.random() - 0.5) * j2;
          tz += (Math.random() - 0.5) * j2;
          a *= 0.65 + Math.random() * 0.35;
        }
        // Across the blade: nothing at the base, the body, then the bright edge at the tip.
        const mx = bx + (tx - bx) * 0.6;
        const my = by + (ty - by) * 0.6;
        const mz = bz + (tz - bz) * 0.6;
        const v0 = this.vert(bx, by, bz, t.style.color, 0);
        const v1 = this.vert(mx, my, mz, t.style.color, a * (t.style.body ?? 0.45));
        const v2 = this.vert(tx, ty, tz, t.style.edge, a);
        if (prev >= 0) {
          this.quad(prev, prev + 1, v1, v0);
          this.quad(prev + 1, prev + 2, v2, v1);
        }
        prev = v0;
      }
    }
  }

  private buildBolt(b: Bolt, cam: THREE.Vector3): void {
    if (this.v + b.n * 5 > MAX_VERTS || this.i + (b.n - 1) * 24 > MAX_INDEX) return;
    const st = b.style;
    const k = b.age / st.life;
    // Brightest as it strikes, then gone.
    const a = Math.pow(1 - k, 0.8);
    const p = b.pts;
    const dir = tmp.a;
    const view = tmp.b;
    const side = tmp.c;
    let prev = -1;
    for (let j = 0; j < b.n; j++) {
      const j0 = Math.max(0, j - 1);
      const j1 = Math.min(b.n - 1, j + 1);
      dir.set(p[j1 * 3] - p[j0 * 3], p[j1 * 3 + 1] - p[j0 * 3 + 1], p[j1 * 3 + 2] - p[j0 * 3 + 2]).normalize();
      view.set(cam.x - p[j * 3], cam.y - p[j * 3 + 1], cam.z - p[j * 3 + 2]).normalize();
      side.crossVectors(dir, view);
      if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
      side.normalize();
      // Thinner towards its end.
      const taper = 1 - (j / (b.n - 1)) * 0.55;
      const W = (st.width / 2) * taper;
      const C = (st.coreWidth / 2) * taper;
      const x = p[j * 3];
      const y = p[j * 3 + 1];
      const z = p[j * 3 + 2];
      const v0 = this.vert(x - side.x * W, y - side.y * W, z - side.z * W, st.glow, 0);
      this.vert(x - side.x * C, y - side.y * C, z - side.z * C, st.glow, a * 0.85);
      this.vert(x, y, z, st.core, a);
      this.vert(x + side.x * C, y + side.y * C, z + side.z * C, st.glow, a * 0.85);
      this.vert(x + side.x * W, y + side.y * W, z + side.z * W, st.glow, 0);
      if (prev >= 0) for (let q = 0; q < 4; q++) this.quad(prev + q, prev + q + 1, v0 + q + 1, v0 + q);
      prev = v0;
    }
  }

  clear(): void {
    this.trails.clear();
    for (const b of this.bolts) b.alive = false;
    this.geo.setDrawRange(0, 0);
  }
}
