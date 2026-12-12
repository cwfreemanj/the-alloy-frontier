/**
 * Small things on the ground near the camera (11 Dec 2026, "texture polish"): short grass blades scattered thinly over
 * every grassy surface, between the MegaKit's patches (GrassField), and pebbles and twigs on bare ground, trails and
 * ash. The creative director asked for the ground to look less flat: these give it texture you can see in depth.
 *
 * - Where: decided per 6 m cell from the ground's own colour (TerrainLook.surfaceOf), so every path takes part: blades
 *   on grass and moss, debris on dirt, ash and rock that isn't too steep. Nothing in water or on cliffs. The same
 *   every time (seeded by the cell).
 * - How: two instanced meshes (one draw each), refilled when the camera moves a few metres; cells within the draw
 *   distance only. Blades sway in the trees' wind and shrink into the ground over the last stretch. Neither casts
 *   shadows. Low quality has none.
 */
import * as THREE from 'three';
import { playableSdf, terrainHeight, waterSdf } from '@alloy/world';
import { groundColor } from './EmberholdTerrain';
import { windTime } from './Foliage';
import { surfaceOf } from './TerrainLook';

export type CoverQuality = 'low' | 'medium' | 'high';

/** Per preset: draw distance (m), blades and stones per square metre of their ground. */
export const COVER: Record<CoverQuality, { far: number; blades: number; stones: number }> = {
  low: { far: 0, blades: 0, stones: 0 },
  medium: { far: 26, blades: 1.6, stones: 0.35 },
  high: { far: 36, blades: 2.6, stones: 0.5 },
};

const CELL = 6;

/** One tuft: three thin tapered blades leaning out from a point (local y up, ~1 tall). */
function tuftGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  const tip: number[] = [];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + 0.4;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const w = 0.035;
    const lean = 0.28;
    // A blade: two base corners and a leaning tip.
    const bx0 = -sa * w;
    const bz0 = ca * w;
    pos.push(bx0, 0, bz0, -bx0, 0, -bz0, ca * lean, 1, sa * lean);
    for (let i = 0; i < 3; i++) nrm.push(0, 1, 0);
    tip.push(0, 0, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aTip', new THREE.Float32BufferAttribute(tip, 1));
  return g;
}

/** A pebble: a low, lumpy stone (flat-shaded); twigs are the same stretched long and thin. */
function stoneGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 0);
  const p = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 0.8 + 0.4 * Math.abs(Math.sin(v.x * 3.1 + v.z * 2.3 + v.y * 1.7));
    p.setXYZ(i, v.x * k, Math.max(-0.2, v.y * 0.55 * k), v.z * k);
  }
  g.computeVertexNormals();
  return g;
}

/** Blades' sway and fade (instanced): the tip moves with the wind, and every blade sinks at the draw distance. */
function bladeMaterial(far: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
  const uniforms = { uCoverFar: { value: far } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, { uWindTime: windTime });
    sh.vertexShader = `uniform float uWindTime;\nuniform float uCoverFar;\nattribute float aTip;\n${sh.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
  vec3 cBase = instanceMatrix[3].xyz;
  float cFade = 1.0 - smoothstep(uCoverFar * 0.7, uCoverFar, distance(cBase, cameraPosition));
  transformed *= cFade;
  float cW = sin(uWindTime * 1.7 + cBase.x * 0.37 + cBase.z * 0.29) * 0.5 + sin(uWindTime * 2.9 + cBase.x * 0.9) * 0.2;
  transformed.x += aTip * cW * 0.22;
  transformed.z += aTip * cW * 0.12;`,
    );
    // Lit from above, like the ground it grows from (no dark backs).
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize( vNormal );');
  };
  m.customProgramCacheKey = () => 'alloy-cover-blades';
  return m;
}

function stoneMaterial(far: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, flatShading: true });
  const uniforms = { uCoverFar: { value: far } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = `uniform float uCoverFar;\n${sh.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
  transformed *= 1.0 - smoothstep(uCoverFar * 0.7, uCoverFar, distance(instanceMatrix[3].xyz, cameraPosition));`,
    );
  };
  m.customProgramCacheKey = () => 'alloy-cover-stones';
  return m;
}

interface CellFill {
  blades: Float32Array; // matrices, 16 each
  bladeCols: Float32Array; // 3 each
  stones: Float32Array;
  stoneCols: Float32Array;
}

/** A small seeded random stream. */
function stream(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

const ground = new THREE.Color();
const col = new THREE.Color();
const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const vp = new THREE.Vector3();
const vs = new THREE.Vector3();

/** One cell's blades and stones (the same every time). `blocked`: where something stands (a house, a rock, a tree). */
export function fillCell(ix: number, iz: number, quality: CoverQuality, blocked: (x: number, y: number, z: number) => boolean = () => false): CellFill {
  const { blades: bd, stones: sd } = COVER[quality];
  const R = stream((ix * 73856093) ^ (iz * 19349663) ^ 0x5bd1e995);
  const blades: number[] = [];
  const bladeCols: number[] = [];
  const stones: number[] = [];
  const stoneCols: number[] = [];
  const tries = Math.round(CELL * CELL * Math.max(bd, sd) * 1.6);
  for (let i = 0; i < tries; i++) {
    const x = (ix + R()) * CELL;
    const z = (iz + R()) * CELL;
    const pick = R();
    const sz = R();
    const turn = R();
    if (playableSdf({ x, z }) > 4 || waterSdf({ x, z }) < 0.6) continue;
    const y = terrainHeight(x, z);
    const slope = Math.hypot(terrainHeight(x + 0.5, z) - terrainHeight(x - 0.5, z), terrainHeight(x, z + 0.5) - terrainHeight(x, z - 0.5));
    if (slope > 0.75 || blocked(x, y, z)) continue;
    groundColor(x, z, Math.min(1, slope), ground);
    const [grass, pale] = surfaceOf(ground);
    if (pick < bd / (bd + sd)) {
      // A blade tuft where it's grassy: shorter where it's thinner, coloured from the ground, lighter at the tips.
      if (R() > grass) continue;
      const h = 0.09 + sz * 0.17 * (0.6 + grass * 0.4);
      vs.set(h * 0.9, h, h * 0.9);
      q.setFromEuler(e.set(0, turn * Math.PI * 2, 0));
      m4.compose(vp.set(x, y - 0.01, z), q, vs);
      blades.push(...m4.elements);
      col.copy(ground).multiplyScalar(1.45 + sz * 0.3);
      col.g *= 1.08;
      bladeCols.push(col.r, col.g, col.b);
    } else {
      // A stone (or, on dark leafy ground, a twig) where it's bare.
      const bare = (1 - grass) * (1 - pale * 0.8) * (1 - THREE.MathUtils.smoothstep(slope, 0.4, 0.75));
      if (R() > bare + 0.12 * grass) continue;
      const twig = grass > 0.3 || R() < 0.15;
      const s = twig ? 0.02 + sz * 0.015 : 0.03 + sz * sz * 0.09;
      vs.set(twig ? s * 9 : s * (0.9 + turn * 0.4), s, twig ? s : s);
      q.setFromEuler(e.set(0, turn * Math.PI * 2, twig ? 0 : (R() - 0.5) * 0.4));
      m4.compose(vp.set(x, y + (twig ? 0.01 : -s * 0.15), z), q, vs);
      stones.push(...m4.elements);
      if (twig) col.setRGB(0.16, 0.11, 0.07).multiplyScalar(0.8 + sz * 0.5);
      else col.copy(ground).lerp(col.setRGB(0.36, 0.34, 0.31), 0.45).multiplyScalar(0.75 + sz * 0.55);
      stoneCols.push(col.r, col.g, col.b);
    }
  }
  return { blades: new Float32Array(blades), bladeCols: new Float32Array(bladeCols), stones: new Float32Array(stones), stoneCols: new Float32Array(stoneCols) };
}

/** The ground cover near the camera. */
export class GroundCover {
  readonly group = new THREE.Group();
  private readonly far: number;
  private readonly blades: THREE.InstancedMesh;
  private readonly stones: THREE.InstancedMesh;
  private readonly cells = new Map<string, CellFill>();
  private readonly last = new THREE.Vector3(Infinity, 0, 0);
  /** Cells the camera's ring needs, nearest first, and whether the drawn set is out of date. */
  private want: Array<[number, number]> = [];
  private stale = false;

  constructor(
    private readonly quality: CoverQuality,
    private readonly blocked: (x: number, y: number, z: number) => boolean = () => false,
  ) {
    this.group.name = 'ground-cover';
    const c = COVER[quality];
    this.far = c.far;
    const area = Math.PI * (c.far + CELL) ** 2;
    this.blades = new THREE.InstancedMesh(tuftGeometry(), bladeMaterial(c.far), Math.max(1, Math.ceil(area * c.blades)));
    this.stones = new THREE.InstancedMesh(stoneGeometry(), stoneMaterial(c.far), Math.max(1, Math.ceil(area * c.stones)));
    for (const m of [this.blades, this.stones]) {
      m.count = 0;
      m.frustumCulled = false; // refilled around the camera
      m.castShadow = false;
      m.receiveShadow = true;
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3), 3);
      this.group.add(m);
    }
    this.blades.name = 'cover:blades';
    this.stones.name = 'cover:stones';
  }

  /**
   * Per frame: once the camera has moved a few metres, work out the cells around it; make at most a few new cells a
   * frame (each reads the ground's colour a few hundred times), and redraw when the set changes.
   */
  update(camera: THREE.Camera): void {
    if (this.far <= 0) return;
    const p = camera.position;
    const r = this.far + CELL * 0.75;
    if (Math.hypot(p.x - this.last.x, p.z - this.last.z) >= 2.5) {
      this.last.copy(p);
      const want: Array<[number, number, number]> = [];
      for (let ix = Math.floor((p.x - r) / CELL); ix <= Math.floor((p.x + r) / CELL); ix++)
        for (let iz = Math.floor((p.z - r) / CELL); iz <= Math.floor((p.z + r) / CELL); iz++) {
          const d = Math.hypot((ix + 0.5) * CELL - p.x, (iz + 0.5) * CELL - p.z);
          if (d <= r) want.push([ix, iz, d]);
        }
      want.sort((a, b) => a[2] - b[2]);
      this.want = want.map(([ix, iz]) => [ix, iz]);
      const keep = new Set(this.want.map(([ix, iz]) => `${ix},${iz}`));
      for (const k of this.cells.keys()) if (!keep.has(k)) this.cells.delete(k);
      this.stale = true;
    }
    let made = 0;
    for (const [ix, iz] of this.want) {
      const key = `${ix},${iz}`;
      if (this.cells.has(key)) continue;
      if (made++ >= 3) break;
      this.cells.set(key, fillCell(ix, iz, this.quality, this.blocked));
      this.stale = true;
    }
    if (this.stale) this.redraw();
  }

  /** Copy the made cells (nearest first) into the instanced meshes. */
  private redraw(): void {
    this.stale = false;
    let nb = 0;
    let ns = 0;
    const bm = this.blades.instanceMatrix.array as Float32Array;
    const bc = this.blades.instanceColor!.array as Float32Array;
    const sm = this.stones.instanceMatrix.array as Float32Array;
    const sc = this.stones.instanceColor!.array as Float32Array;
    const maxB = this.blades.instanceMatrix.count;
    const maxS = this.stones.instanceMatrix.count;
    for (const [ix, iz] of this.want) {
      const f = this.cells.get(`${ix},${iz}`);
      if (!f) continue;
      const kb = Math.min(f.blades.length / 16, maxB - nb);
      bm.set(f.blades.subarray(0, kb * 16), nb * 16);
      bc.set(f.bladeCols.subarray(0, kb * 3), nb * 3);
      nb += kb;
      const ks = Math.min(f.stones.length / 16, maxS - ns);
      sm.set(f.stones.subarray(0, ks * 16), ns * 16);
      sc.set(f.stoneCols.subarray(0, ks * 3), ns * 3);
      ns += ks;
    }
    this.blades.count = nb;
    this.stones.count = ns;
    for (const m of [this.blades, this.stones]) {
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor!.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const m of [this.blades, this.stones]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.dispose();
    }
  }
}
