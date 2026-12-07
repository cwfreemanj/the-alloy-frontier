/**
 * The river in the scene (world plan stage 4, docs/rivers.md): flowing water over the channel rivers.ts cuts into the
 * ground, the bridge, the jetty and the ford's stepping stones, and mist where the water froths. The decks and stones
 * are plain shapes in the workshop's timber and rock until the creative director's models arrive (docs/NEEDED.md).
 *
 * The water is one ribbon per river at its surface height, a little wider than the water so its edges sink into the
 * shore. Its pattern runs on "travel time" rather than metres (how long the water takes to get there), so it flows
 * faster down the falls and the rapids without tearing where the speed changes. Ripples, glints and foam are drawn in
 * the shader from the world clock (no textures).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RIVERS, crossingAxes, fordStones, riverAt, riverSamples, smoothstep, terrainHeight, type RiverCrossing } from '@alloy/world';
import { windTime } from './Foliage';
import { themeMaterial } from './WorkshopModels';
import type { Emitter } from './workshop/fx.js';

/** Across the water: this many strips (more on better quality). */
const ACROSS = { low: 4, medium: 6, high: 8 } as const;
/** How far past the water's edge the ribbon reaches (it sinks into the shore). */
const LIP = 0.55;
/** Metres per second where the river is level, and how much faster per metre of fall per metre. */
const SPEED = 0.7;
const SPEED_PER_SLOPE = 14;

const WATER_VERTEX = /* glsl */ `
attribute vec2 aFlow;
attribute float aDepth;
attribute float aFroth;
varying vec2 vFlow;
varying float vDepth;
varying float vFroth;
`;

const WATER_FRAGMENT_HEAD = /* glsl */ `
uniform float uTime;
varying vec2 vFlow;
varying float vDepth;
varying float vFroth;
// A hash without sine (steady on any GPU at large inputs) for the white water's broken streaks.
float rHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float rNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rHash(i), rHash(i + vec2(1.0, 0.0)), f.x), mix(rHash(i + vec2(0.0, 1.0)), rHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Ripples: a few waves at angles to the flow, crossing (smooth everywhere, no grid). x across (m), y along (travel s).
float rWave(vec2 p) {
  float w = sin(p.x * 1.7 + p.y * 2.3) + sin(p.x * -2.3 + p.y * 3.1 + 1.3) * 0.7 + sin(p.x * 3.7 + p.y * 5.3 + 2.1) * 0.45 + sin(p.x * -5.3 + p.y * 7.9 + 4.2) * 0.3;
  return w / 2.45 * 0.5 + 0.5;
}
`;

// vFlow.x: metres across from the middle; vFlow.y: travel time (s) from the source. The pattern streams downstream.
// Falls and rapids (vFroth) are white water broken into streaks you can see through; the rest is dark and clear, paler
// over the shallows, with a little foam at the edges.
const WATER_COLOR = /* glsl */ `
float rFoam = 0.0;
float rRipple = 0.0;
{
  float t = vFlow.y - uTime;
  float a = rWave(vec2(vFlow.x, t * 1.4));
  float c = rWave(vec2(vFlow.x * 1.9 + 3.0, t * 2.6 + 11.0));
  // White water: streaks down the flow, broken across it.
  float b = rNoise(vec2(vFlow.x * 2.1 + 7.0, t * 3.1 + 3.0)) * 0.6 + rNoise(vec2(vFlow.x * 4.7, t * 6.0)) * 0.4;
  rRipple = a * 0.6 + c * 0.4;
  float shallow = 1.0 - smoothstep(0.15, 1.2, vDepth);
  vec3 col = mix(diffuseColor.rgb, uShallow, shallow * 0.55);
  rFoam = clamp(vFroth * smoothstep(0.3, 0.75, b) + shallow * smoothstep(0.78, 0.95, b) * 0.3, 0.0, 1.0);
  col = mix(col, vec3(0.9, 0.95, 0.96), rFoam);
  // Lighter crests running with the flow, and glints where two meet.
  col += (smoothstep(0.62, 0.9, rRipple) * 0.07 + pow(a * c, 6.0) * 0.16 * (1.0 - vFroth)) * (1.0 - rFoam);
  diffuseColor.rgb = col;
  float edge = smoothstep(-0.02, 0.12, vDepth);
  float clear = mix(0.7, 0.93, smoothstep(0.1, 1.0, vDepth));
  diffuseColor.a = edge * mix(clear * (1.0 - vFroth * 0.45), 0.95, rFoam);
}
`;

// A sheen of the sky where the water is seen at a low angle (there is no environment map to reflect), broken by the
// ripples so it reads as moving water rather than a floor.
const WATER_SHEEN = /* glsl */ `
{
  float fr = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 5.0);
  vec3 sheen = mix(diffuseColor.rgb, uSky, 0.55);
  outgoingLight = mix(outgoingLight, sheen, fr * 0.45 * (0.7 + 0.5 * rRipple) * (1.0 - rFoam));
}
`;

const WATER_NORMAL = /* glsl */ `
{
  float t = vFlow.y - uTime;
  vec2 p = vec2(vFlow.x, t * 1.4);
  float nx = rWave(p + vec2(0.25, 0.0)) - rWave(p - vec2(0.25, 0.0));
  float nz = rWave(p + vec2(0.0, 0.25)) - rWave(p - vec2(0.0, 0.25));
  normal = normalize(normal + vec3(nx, nz, 0.0) * (0.6 + vFroth * 0.6));
}
`;

function waterMaterial(sky: THREE.Color): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#0f2c31', roughness: 0.16, metalness: 0.05, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const uniforms = { uTime: windTime, uShallow: { value: new THREE.Color('#355e54') }, uSky: { value: sky } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = `${WATER_VERTEX}\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = aFlow;\nvDepth = aDepth;\nvFroth = aFroth;');
    sh.fragmentShader = `${WATER_FRAGMENT_HEAD}\nuniform vec3 uShallow;\nuniform vec3 uSky;\n${sh.fragmentShader}`
      .replace('#include <color_fragment>', `#include <color_fragment>\n${WATER_COLOR}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${WATER_NORMAL}`)
      .replace('#include <opaque_fragment>', `${WATER_SHEEN}\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'alloy-river';
  return m;
}

/** The ribbon of water for one river. */
function waterMesh(r: (typeof RIVERS)[number], across: number, sky: THREE.Color): THREE.Mesh {
  const S = riverSamples(r);
  const n = S.length;
  const cols = across + 1;
  const pos = new Float32Array(n * cols * 3);
  const flow = new Float32Array(n * cols * 2);
  const depth = new Float32Array(n * cols);
  const froth = new Float32Array(n * cols);
  // Travel time from the source, and how white the water is (steep: falls and rapids).
  let travel = 0;
  for (let i = 0; i < n; i++) {
    const q = S[i];
    const prev = S[Math.max(0, i - 1)];
    const next = S[Math.min(n - 1, i + 1)];
    const ds = Math.max(0.01, next.s - prev.s);
    const slope = Math.max(0, (prev.level - next.level) / ds);
    const speed = SPEED + slope * SPEED_PER_SLOPE;
    if (i) travel += (q.s - S[i - 1].s) / speed;
    const white = Math.min(1, slope * 3.5);
    const nx = -q.tz;
    const nz = q.tx;
    for (let k = 0; k < cols; k++) {
      const off = (k / across - 0.5) * 2 * (q.w + LIP);
      const x = q.x + nx * off;
      const z = q.z + nz * off;
      const j = i * cols + k;
      pos.set([x, q.level, z], j * 3);
      flow.set([off, travel], j * 2);
      depth[j] = q.level - terrainHeight(x, z);
      froth[j] = white;
    }
  }
  const index: number[] = [];
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < across; k++) {
      const a = i * cols + k;
      const b = a + cols;
      // Wound so the face points up.
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  // The mere at the end is round: a half-disc fanned out past the last row, its water slowing to a standstill.
  const end = S[n - 1];
  const R = end.w + LIP;
  const FAN = 18;
  const cap = { pos: [] as number[], flow: [] as number[], depth: [] as number[], froth: [] as number[] };
  const put = (x: number, z: number, across: number, t: number) => {
    cap.pos.push(x, end.level, z);
    cap.flow.push(across, t);
    cap.depth.push(end.level - terrainHeight(x, z));
    cap.froth.push(0);
  };
  const c0 = n * cols;
  put(end.x, end.z, 0, travel);
  for (let j = 0; j <= FAN; j++) {
    const th = -Math.PI / 2 + (j / FAN) * Math.PI;
    const along = Math.cos(th) * R;
    const off = Math.sin(th) * R;
    put(end.x - end.tz * off + end.tx * along, end.z + end.tx * off + end.tz * along, off, travel + along / SPEED);
    if (j) index.push(c0, c0 + j + 1, c0 + j);
  }
  const all = (a: Float32Array, b: number[]) => {
    const out = new Float32Array(a.length + b.length);
    out.set(a);
    out.set(b, a.length);
    return out;
  };
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(all(pos, cap.pos), 3));
  geo.setAttribute('aFlow', new THREE.BufferAttribute(all(flow, cap.flow), 2));
  geo.setAttribute('aDepth', new THREE.BufferAttribute(all(depth, cap.depth), 1));
  geo.setAttribute('aFroth', new THREE.BufferAttribute(all(froth, cap.froth), 1));
  geo.setIndex(index);
  geo.computeVertexNormals();
  // Normals point up whichever way the strips were wound.
  const nrm = geo.attributes.normal;
  for (let i = 0; i < nrm.count; i++) if (nrm.getY(i) < 0) nrm.setXYZ(i, -nrm.getX(i), -nrm.getY(i), -nrm.getZ(i));
  const mesh = new THREE.Mesh(geo, waterMaterial(sky));
  mesh.name = `river:${r.id}`;
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  return mesh;
}

/** A box in a crossing's frame: `t` along its long axis, `v` across, `y` up from its top. */
function box(c: RiverCrossing, t: number, v: number, y: number, len: number, wid: number, h: number): THREE.BufferGeometry {
  const { ux, uz, vx, vz } = crossingAxes(c);
  const g = new THREE.BoxGeometry(len, h, wid);
  g.rotateY(Math.atan2(-uz, ux));
  g.translate(c.x + ux * t + vx * v, c.top + y, c.z + uz * t + vz * v);
  return g;
}

/** A round post standing from below the water (or the ground) up to `top` above the deck. */
function post(c: RiverCrossing, t: number, v: number, top: number, r = 0.11): THREE.BufferGeometry {
  const { ux, uz, vx, vz } = crossingAxes(c);
  const x = c.x + ux * t + vx * v;
  const z = c.z + uz * t + vz * v;
  const foot = Math.min(terrainHeight(x, z), c.level) - 0.4;
  const h = c.top + top - foot;
  const g = new THREE.CylinderGeometry(r, r * 1.1, h, 7);
  g.translate(x, foot + h / 2, z);
  return g;
}

/** Planks across the deck, beams under it, posts; for a bridge, rails on posts. */
function deckGeometry(c: RiverCrossing): { wood: THREE.BufferGeometry[]; dark: THREE.BufferGeometry[] } {
  const wood: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];
  const W = c.width * 2;
  // Planks, with a finger's gap between them.
  const pitch = 0.32;
  const count = Math.floor((c.half * 2) / pitch);
  for (let i = 0; i < count; i++) {
    const t = -c.half + pitch * (i + 0.5);
    wood.push(box(c, t, 0, -0.05, pitch - 0.03, W * (0.97 + ((i * 37) % 7) * 0.006), 0.1));
  }
  // Two beams under the planks.
  for (const v of [-W * 0.32, W * 0.32]) dark.push(box(c, 0, v, -0.17, c.half * 2, 0.18, 0.16));
  if (c.kind === 'bridge') {
    for (const side of [-1, 1]) {
      const v = side * (c.width - 0.08);
      // Posts along the span, a rail along their tops and one halfway down.
      const span = c.half - 1.4;
      for (let t = -span; t <= span + 1e-6; t += span / 2) dark.push(post(c, t, v, 1.1, 0.08));
      dark.push(box(c, 0, v, 1.02, span * 2 + 0.2, 0.1, 0.1));
      wood.push(box(c, 0, v, 0.55, span * 2, 0.06, 0.08));
    }
    // Piers in the water.
    for (const t of [-c.half * 0.35, c.half * 0.35]) for (const v of [-W * 0.38, W * 0.38]) dark.push(post(c, t, v, -0.12, 0.16));
  } else {
    // A jetty stands on four posts, the outer two in the water.
    for (const t of [-c.half + 0.25, c.half - 0.25]) for (const v of [-c.width + 0.1, c.width - 0.1]) dark.push(post(c, t, v, 0.35, 0.1));
  }
  return { wood, dark };
}

/** The ford's stepping stones: flat-topped rocks, their tops just clear of the water. */
function stonesGeometry(c: RiverCrossing): THREE.BufferGeometry[] {
  return fordStones(c).map((p, i) => {
    const g = new THREE.DodecahedronGeometry(0.5, 0);
    g.scale(0.95 + (i % 3) * 0.08, 0.5, 0.85 + ((i * 5) % 3) * 0.07);
    // A flat top, and deep enough below to sit on the bed.
    const a = g.attributes.position;
    for (let k = 0; k < a.count; k++) a.setY(k, a.getY(k) > 0.12 ? 0.12 + (a.getY(k) - 0.12) * 0.15 : a.getY(k) < 0 ? a.getY(k) * 2.4 : a.getY(k));
    g.computeVertexNormals();
    g.rotateY(i * 1.7);
    // The top of the rock is the stone's walkable height.
    g.translate(p.x, c.top - 0.14, p.z);
    return g;
  });
}

/** How loud the river is where someone stands (0..1): a murmur within ~25 m of its water, a roar by the falls. */
export function riverVolume(p: { x: number; z: number }): number {
  const h = riverAt(p);
  if (!h) return 0;
  let v = (1 - smoothstep(1, 26, h.d - h.w)) * 0.55;
  for (const q of h.river.rapids) v = Math.max(v, 1 - smoothstep(4, 32, Math.hypot(q.x - p.x, q.z - p.z)));
  return v;
}

export interface RiverScene {
  group: THREE.Group;
  /** Mist at the falls and the rapids (EmberholdWorld adds it to its particles). */
  mist: Emitter[];
}

/** The river's water, decks, stones and mist. */
export function buildRivers(quality: 'low' | 'medium' | 'high', sky: THREE.Color): RiverScene {
  const group = new THREE.Group();
  group.name = 'rivers';
  const wood: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];
  const stones: THREE.BufferGeometry[] = [];
  const mist: Emitter[] = [];
  for (const r of RIVERS) {
    group.add(waterMesh(r, ACROSS[quality], sky));
    for (const c of r.crossingsAt) {
      if (c.kind === 'ford') stones.push(...stonesGeometry(c));
      else {
        const g = deckGeometry(c);
        wood.push(...g.wood);
        dark.push(...g.dark);
      }
    }
    for (const p of r.rapids) mist.push({ x: p.x, y: terrainHeight(p.x, p.z) + 0.3, z: p.z, count: quality === 'low' ? 14 : 30, radius: 2.6, height: 1.6 });
  }
  const add = (geos: THREE.BufferGeometry[], mat: THREE.Material, name: string) => {
    if (!geos.length) return;
    const m = new THREE.Mesh(mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g))), mat);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  };
  add(wood, themeMaterial('timber'), 'river-planks');
  add(dark, themeMaterial('timber_dark'), 'river-posts');
  add(stones, themeMaterial('rock'), 'river-stones');
  return { group, mist };
}
