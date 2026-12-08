/**
 * Pooled, camera-facing particles for the combat effects (docs/combat-effects.md): sparks, embers, glows, dust, smoke,
 * shards. One instanced mesh draws all of a pool's particles (one draw call); a pool never grows and nothing is made or
 * thrown away in a fight. Colours may go above white: bloom (medium and high quality) makes those glow.
 */
import * as THREE from 'three';
import { PARTICLE_GRID } from './fxTextures';

export interface ParticleSpec {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  /** Seconds. */
  life: number;
  /** Metres across at the start, and at the end. */
  size: number;
  sizeEnd?: number;
  /** Linear colour; may go above 1. */
  r: number;
  g: number;
  b: number;
  alpha?: number;
  /** Share of its life spent fading in (0 = at once). */
  fadeIn?: number;
  /** Slowing per second (0 = none). */
  drag?: number;
  /** Metres per second², down. */
  gravity?: number;
  /** Atlas cell (fxTextures CELL). */
  cell: number;
  rot?: number;
  spin?: number;
  /** Stretched along its flight by this many seconds of travel (0 = round). */
  stretch?: number;
  /** Bounce off the ground at this height (debris), or none. */
  floor?: number;
}

const VERT = /* glsl */ `
attribute vec4 aPos;   // xyz, size
attribute vec4 aVel;   // xyz, stretch
attribute vec4 aCol;   // rgb, alpha
attribute vec2 aRot;   // rotation, cell
uniform vec2 uGrid;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vec4 mv = modelViewMatrix * vec4(aPos.xyz, 1.0);
  vec2 corner = position.xy;
  float size = aPos.w;
  vec2 off;
  if (aVel.w > 0.0) {
    vec3 vv = (modelViewMatrix * vec4(aVel.xyz, 0.0)).xyz;
    float len = length(vv.xy);
    vec2 dir = len > 1e-4 ? vv.xy / len : vec2(0.0, 1.0);
    vec2 side = vec2(-dir.y, dir.x);
    off = side * corner.x * size + dir * corner.y * (size + len * aVel.w);
  } else {
    float c = cos(aRot.x);
    float s = sin(aRot.x);
    off = vec2(c * corner.x - s * corner.y, s * corner.x + c * corner.y) * size;
  }
  mv.xy += off;
  gl_Position = projectionMatrix * mv;
  float cx = mod(aRot.y, uGrid.x);
  float cy = floor(aRot.y / uGrid.x);
  vec2 q = corner + 0.5;
  vUv = vec2((cx + q.x) / uGrid.x, (uGrid.y - cy - 1.0 + q.y) / uGrid.y);
  vCol = aCol;
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying vec4 vCol;
void main() {
  vec4 t = texture2D(uMap, vUv);
  float a = vCol.a * t.a;
  if (a < 0.002) discard;
  gl_FragColor = vec4(vCol.rgb * t.rgb, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export class Particles {
  readonly mesh: THREE.Mesh;
  readonly capacity: number;
  private live = 0;
  // The simulation, one array per property.
  private readonly px: Float32Array;
  private readonly py: Float32Array;
  private readonly pz: Float32Array;
  private readonly vx: Float32Array;
  private readonly vy: Float32Array;
  private readonly vz: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly s0: Float32Array;
  private readonly s1: Float32Array;
  private readonly cr: Float32Array;
  private readonly cg: Float32Array;
  private readonly cb: Float32Array;
  private readonly a0: Float32Array;
  private readonly fin: Float32Array;
  private readonly drag: Float32Array;
  private readonly grav: Float32Array;
  private readonly rot: Float32Array;
  private readonly spin: Float32Array;
  private readonly cell: Float32Array;
  private readonly stretch: Float32Array;
  private readonly floor: Float32Array;
  // What the GPU reads.
  private readonly aPos: THREE.InstancedBufferAttribute;
  private readonly aVel: THREE.InstancedBufferAttribute;
  private readonly aCol: THREE.InstancedBufferAttribute;
  private readonly aRot: THREE.InstancedBufferAttribute;
  private readonly geo: THREE.InstancedBufferGeometry;
  /** Every simulation array, and every GPU attribute (made once: nothing is allocated per frame). */
  private readonly sim: Float32Array[];
  private readonly attrs: THREE.InstancedBufferAttribute[];

  constructor(capacity: number, additive: boolean, map: THREE.Texture) {
    this.capacity = capacity;
    const f = (): Float32Array => new Float32Array(capacity);
    this.px = f();
    this.py = f();
    this.pz = f();
    this.vx = f();
    this.vy = f();
    this.vz = f();
    this.age = f();
    this.life = f();
    this.s0 = f();
    this.s1 = f();
    this.cr = f();
    this.cg = f();
    this.cb = f();
    this.a0 = f();
    this.fin = f();
    this.drag = f();
    this.grav = f();
    this.rot = f();
    this.spin = f();
    this.cell = f();
    this.stretch = f();
    this.floor = f();
    this.sim = [this.px, this.py, this.pz, this.vx, this.vy, this.vz, this.age, this.life, this.s0, this.s1, this.cr, this.cg, this.cb, this.a0, this.fin, this.drag, this.grav, this.rot, this.spin, this.cell, this.stretch, this.floor];
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    const inst = (n: number): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.aPos = inst(4);
    this.aVel = inst(4);
    this.aCol = inst(4);
    this.aRot = inst(2);
    geo.setAttribute('aPos', this.aPos);
    geo.setAttribute('aVel', this.aVel);
    geo.setAttribute('aCol', this.aCol);
    geo.setAttribute('aRot', this.aRot);
    this.attrs = [this.aPos, this.aVel, this.aCol, this.aRot];
    geo.instanceCount = 0;
    this.geo = geo;
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uMap: { value: map }, uGrid: { value: new THREE.Vector2(PARTICLE_GRID.cols, PARTICLE_GRID.rows) } },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    // Drawn after the world's glass and water, so effects show through them.
    this.mesh.renderOrder = additive ? 6 : 5;
    this.mesh.name = additive ? 'fx-glow' : 'fx-dust';
  }

  get count(): number {
    return this.live;
  }

  /** Add one; false when the pool is full (it never grows). */
  spawn(p: ParticleSpec): boolean {
    if (this.live >= this.capacity) return false;
    const i = this.live++;
    this.px[i] = p.x;
    this.py[i] = p.y;
    this.pz[i] = p.z;
    this.vx[i] = p.vx ?? 0;
    this.vy[i] = p.vy ?? 0;
    this.vz[i] = p.vz ?? 0;
    this.age[i] = 0;
    this.life[i] = Math.max(0.016, p.life);
    this.s0[i] = p.size;
    this.s1[i] = p.sizeEnd ?? p.size;
    this.cr[i] = p.r;
    this.cg[i] = p.g;
    this.cb[i] = p.b;
    this.a0[i] = p.alpha ?? 1;
    this.fin[i] = p.fadeIn ?? 0;
    this.drag[i] = p.drag ?? 0;
    this.grav[i] = p.gravity ?? 0;
    this.rot[i] = p.rot ?? 0;
    this.spin[i] = p.spin ?? 0;
    this.cell[i] = p.cell;
    this.stretch[i] = p.stretch ?? 0;
    this.floor[i] = p.floor ?? -Infinity;
    return true;
  }

  /** Move them on, drop the finished ones (the last takes its place), and hand the rest to the GPU. */
  update(dt: number): void {
    let i = 0;
    while (i < this.live) {
      const a = (this.age[i] += dt);
      if (a >= this.life[i]) {
        this.moveLast(i);
        continue;
      }
      const d = this.drag[i] > 0 ? Math.max(0, 1 - this.drag[i] * dt) : 1;
      this.vx[i] *= d;
      this.vz[i] *= d;
      this.vy[i] = this.vy[i] * d - this.grav[i] * dt;
      this.px[i] += this.vx[i] * dt;
      this.py[i] += this.vy[i] * dt;
      this.pz[i] += this.vz[i] * dt;
      if (this.py[i] < this.floor[i]) {
        this.py[i] = this.floor[i];
        this.vy[i] = Math.abs(this.vy[i]) * 0.35;
        this.vx[i] *= 0.6;
        this.vz[i] *= 0.6;
        this.spin[i] *= 0.5;
      }
      this.rot[i] += this.spin[i] * dt;
      i++;
    }
    const P = this.aPos.array as Float32Array;
    const V = this.aVel.array as Float32Array;
    const C = this.aCol.array as Float32Array;
    const R = this.aRot.array as Float32Array;
    for (let k = 0; k < this.live; k++) {
      const t = this.age[k] / this.life[k];
      const fade = this.fin[k] > 0 && t < this.fin[k] ? t / this.fin[k] : 1 - Math.max(0, (t - this.fin[k]) / (1 - this.fin[k]));
      P[k * 4] = this.px[k];
      P[k * 4 + 1] = this.py[k];
      P[k * 4 + 2] = this.pz[k];
      P[k * 4 + 3] = this.s0[k] + (this.s1[k] - this.s0[k]) * t;
      V[k * 4] = this.vx[k];
      V[k * 4 + 1] = this.vy[k];
      V[k * 4 + 2] = this.vz[k];
      V[k * 4 + 3] = this.stretch[k];
      C[k * 4] = this.cr[k];
      C[k * 4 + 1] = this.cg[k];
      C[k * 4 + 2] = this.cb[k];
      C[k * 4 + 3] = this.a0[k] * fade * fade;
      R[k * 2] = this.rot[k];
      R[k * 2 + 1] = this.cell[k];
    }
    for (const at of this.attrs) {
      at.clearUpdateRanges();
      at.addUpdateRange(0, Math.max(1, this.live) * at.itemSize);
      at.needsUpdate = true;
    }
    this.geo.instanceCount = this.live;
  }

  clear(): void {
    this.live = 0;
    this.geo.instanceCount = 0;
  }

  private moveLast(i: number): void {
    const j = --this.live;
    if (i === j) return;
    for (const arr of this.sim) arr[i] = arr[j];
  }
}
