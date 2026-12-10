/**
 * The ground's grass, clover and flowers, from Quaternius's Stylized Nature MegaKit (CC0: megakit_grass.glb, made by
 * tools/asset-pipeline/megakit.mjs). They replace the old wind grass, six flat triangles a clump lit like the ground,
 * which read as yellow-olive shapes (Neal's notes, 10 Dec 2026).
 *
 * - Where: in patches, not an even carpet. Each patch is a kind with its own mix of models and its own colour: meadow,
 *   dry grass, clover, flowers, the long grass along a path, and the Deepwood's undergrowth. A patch is thicker in the
 *   middle, and its clumps are smaller towards its edge. Grass stays off the trail, the square, the quarry, the arena
 *   and anything placed, as the old grass did. Low quality has none.
 * - How it's drawn: one instanced mesh per model part, so eight draws in all. They are refilled from 16 m cells as the
 *   camera moves and turns, and only cells within the draw distance and in view are drawn. Clumps shrink into the ground
 *   over the last stretch, so there's no line where the grass stops.
 * - The grass sways in the trees' wind (Foliage.ts), and is lit mostly from above, like the ground it grows from.
 */
import * as THREE from 'three';
import { CONTAINERS, ZONES, basePlayableSdf, branchSdfNear, distToPath, distToPoly, emberholdItems, fbm, playableSdf, terrainHeight, waterSdf } from '@alloy/world';
import { BIOMES } from '@alloy/frontier';
import type { AuthoredModel } from './AuthoredModels';
import { groundColor } from './EmberholdTerrain';
import { windTime } from './Foliage';
import { gameModel } from './WorkshopModels';
import { rng } from './workshop/core.js';

export type GrassQuality = 'low' | 'medium' | 'high';

/**
 * The kit's models and the height each stands at here (metres: the kit's grass is about 1.3 m tall). `leafy` ones keep
 * their painted leaves and only take a little of a patch's colour; the grass is grey in the kit and takes all of it.
 */
export const GRASS_MODELS = {
  mk_grass_short: { height: 0.48, leafy: false },
  mk_grass_tall: { height: 0.7, leafy: false },
  mk_grass_wispy: { height: 0.42, leafy: false },
  mk_clover: { height: 0.26, leafy: true },
  mk_flower: { height: 0.55, leafy: true },
  mk_plant: { height: 0.45, leafy: true },
  mk_plant_low: { height: 0.09, leafy: true },
} as const;
export type GrassModelId = keyof typeof GRASS_MODELS;
export const GRASS_MODEL_IDS = Object.keys(GRASS_MODELS) as GrassModelId[];

/** How many clumps each preset scatters: in the first slice, and in the Deepwood. */
export const GRASS_COUNTS: Record<GrassQuality, { village: number; deepwood: number }> = {
  low: { village: 0, deepwood: 0 },
  medium: { village: 4500, deepwood: 1800 },
  high: { village: 9000, deepwood: 3600 },
};

/** How far from the camera grass is drawn (metres). The small leafy plants (clover, flowers) go out sooner. */
export const GRASS_DRAW_DISTANCE: Record<GrassQuality, number> = { low: 0, medium: 45, high: 65 };
const LEAFY_DRAW = 0.6;

type PatchName = 'meadow' | 'dry' | 'clover' | 'flowers' | 'verge' | 'undergrowth';
interface Patch {
  /** Models, with their shares. */
  mix: Array<[GrassModelId, number]>;
  /** The grass's colour at the tips (sRGB). Its roots are darker. */
  tip: string;
  /** How much of the ground's own colour it takes (0..1). */
  ground: number;
  /** Clumps per square metre at its middle. */
  density: number;
  /** Its radius in metres, from .. to. */
  radius: [number, number];
}

/** The kinds of patch. The creative director's to change: colours, mixes, sizes. */
export const PATCHES: Record<PatchName, Patch> = {
  meadow: { mix: [['mk_grass_short', 5], ['mk_grass_tall', 2], ['mk_grass_wispy', 1], ['mk_clover', 0.5], ['mk_flower', 0.25]], tip: '#a3b65a', ground: 0.3, density: 3.2, radius: [1.4, 3.2] },
  dry: { mix: [['mk_grass_wispy', 6], ['mk_grass_short', 2], ['mk_plant', 0.4]], tip: '#c4b467', ground: 0.25, density: 2.8, radius: [1.2, 2.8] },
  clover: { mix: [['mk_clover', 5], ['mk_plant_low', 3], ['mk_grass_short', 2]], tip: '#93ad52', ground: 0.3, density: 3.2, radius: [0.9, 1.9] },
  flowers: { mix: [['mk_flower', 3], ['mk_grass_short', 4], ['mk_clover', 1.5]], tip: '#a0b558', ground: 0.3, density: 2.8, radius: [0.9, 1.8] },
  verge: { mix: [['mk_grass_tall', 5], ['mk_grass_short', 3], ['mk_plant', 1.2]], tip: '#9bab56', ground: 0.35, density: 3.4, radius: [1, 2.4] },
  undergrowth: { mix: [['mk_plant', 4], ['mk_grass_tall', 3], ['mk_clover', 2], ['mk_grass_short', 2]], tip: '#6f9a3c', ground: 0.35, density: 3.2, radius: [1.4, 3.4] },
};

/** One clump: a model at a place, turned, at a height (metres), with its colour (linear, for the instance). */
export interface GrassSpot {
  model: GrassModelId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  height: number;
  r: number;
  g: number;
  b: number;
  /** Which patch it belongs to, and where (for tests and tuning). */
  patch: number;
  area: 'slice' | 'deepwood';
}

/** Room kept around scenery (scatter footprints in metres at scale 1; others from the model's size). */
const CLEAR: Record<string, number> = { ironwood_tree: 2.2, broadleaf_tree: 2.2, gilded_birch: 2.2, rock_cluster: 1.6, shrub: 0.8, fallen_log: 2.5, iron_ore_node: 1.6, ironglass_cluster: 1.6 };
/** The valley's backdrop tiles (not things grass grows around). */
const BACKDROP = new Set(['ridge_chunk', 'mesa_tile', 'hills_tile']);

/** Signed distance to one new path's walkable ground (its path, zones and trails). */
function biomeSdf(b: (typeof BIOMES)[number], x: number, z: number): number {
  const p = { x, z };
  let d = distToPoly(p, b.path).d - 10;
  for (const zz of b.zones) d = Math.min(d, Math.hypot(x - zz.center.x, z - zz.center.z) - zz.radius);
  for (const t of b.trails) d = Math.min(d, distToPoly(p, t.full).d - 4.5, Math.hypot(x - t.end.x, z - t.end.z) - t.r);
  return d;
}

const slopeAt = (x: number, z: number) => Math.hypot(terrainHeight(x + 1, z) - terrainHeight(x - 1, z), terrainHeight(x, z + 1) - terrainHeight(x, z - 1)) / 2;

/** What grass keeps clear of: placed scenery and the trail caches, on a 4 m grid. */
function blockers(): (x: number, z: number) => boolean {
  const cell = 4;
  const grid = new Map<string, [number, number, number][]>();
  const add = (x: number, z: number, r: number) => {
    const k = `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
    let l = grid.get(k);
    if (!l) grid.set(k, (l = []));
    l.push([x, z, r]);
  };
  for (const it of emberholdItems()) {
    if (BACKDROP.has(it.model)) continue;
    const r = CLEAR[it.model] !== undefined ? CLEAR[it.model] * it.scale : (gameModel(it.model)?.radius ?? 1) * it.scale * 0.85 + 1;
    add(it.x, it.z, Math.min(r, 8));
  }
  // A small clearing around each trail cache: half hidden among rocks, not buried in grass.
  for (const c of CONTAINERS) if (c.kind === 'cache') add(c.pos.x, c.pos.z, 1.6);
  return (x, z) => {
    const cx = Math.floor(x / cell);
    const cz = Math.floor(z / cell);
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) for (const p of grid.get(`${cx + i},${cz + j}`) ?? []) if (Math.hypot(p[0] - x, p[1] - z) < Math.max(0.4, p[2])) return false;
    return true;
  };
}

/** A model from a patch's mix. */
function pick(mix: Patch['mix'], u: number): GrassModelId {
  const total = mix.reduce((s, [, w]) => s + w, 0);
  let acc = 0;
  for (const [id, w] of mix) {
    acc += w / total;
    if (u < acc) return id;
  }
  return mix[mix.length - 1][0];
}

const tipCol = new THREE.Color();
const ground = new THREE.Color();
const white = new THREE.Color(1, 1, 1);
/** A clump's colour: the patch's, shaded toward the ground's, a little lighter or darker than its neighbours. */
function clumpColour(patch: Patch, model: GrassModelId, x: number, z: number, shade: number, out: THREE.Color): THREE.Color {
  out.set(patch.tip).lerp(groundColor(x, z, 0, ground).multiplyScalar(1.6), patch.ground).multiplyScalar(shade);
  // Painted leaves keep their own colour, with a touch of the patch's.
  if (GRASS_MODELS[model].leafy) {
    const l = Math.max(1e-3, (out.r + out.g + out.b) / 3);
    tipCol.setRGB(out.r / l, out.g / l, out.b / l);
    out.copy(white).lerp(tipCol, 0.3).multiplyScalar(shade);
  }
  return out;
}

/**
 * Scatter a preset's clumps (the same every time, for every player): patches through the first slice, then the
 * Deepwood's undergrowth. Medium's patches are the first of high's.
 */
export function scatterGrass(quality: GrassQuality): GrassSpot[] {
  const { village: want, deepwood } = GRASS_COUNTS[quality];
  const spots: GrassSpot[] = [];
  if (want + deepwood <= 0) return spots;
  const free = blockers();
  const [V, , Q, F] = ZONES;
  const col = new THREE.Color();
  let patchNo = 0;

  /** Grow one patch at (cx, cz): `ok` says where a clump may stand; returns how many it made. */
  const grow = (R: () => number, area: GrassSpot['area'], name: PatchName, cx: number, cz: number, budget: number, ok: (x: number, z: number) => boolean, fertile: number): number => {
    const patch = PATCHES[name];
    const radius = patch.radius[0] + (patch.radius[1] - patch.radius[0]) * R();
    const n = Math.min(budget, Math.max(3, Math.round(Math.PI * radius * radius * patch.density * (0.6 + 0.4 * fertile))));
    const id = patchNo++;
    let made = 0;
    for (let i = 0; i < n * 2 && made < n; i++) {
      // Thicker in the middle.
      const a = R() * Math.PI * 2;
      const d = radius * Math.pow(R(), 0.75);
      const x = cx + Math.cos(a) * d;
      const z = cz + Math.sin(a) * d;
      if (!ok(x, z)) continue;
      const model = pick(patch.mix, R());
      // Smaller towards the patch's edge, and each a little different.
      const height = GRASS_MODELS[model].height * (0.8 + R() * 0.4) * (1 - 0.35 * (d / radius) ** 2);
      clumpColour(patch, model, x, z, 0.9 + R() * 0.2, col);
      spots.push({ model, x, y: terrainHeight(x, z) - 0.02, z, yaw: R() * Math.PI * 2, height, r: col.r, g: col.g, b: col.b, patch: id, area });
      made++;
    }
    return made;
  };

  // The first slice: the valley inside its hills, off the trail, the square, the quarry and the Foundry's yard.
  if (want > 0) {
    const R = rng(1337 * 31 + 7);
    const rand = (a: number, b: number) => a + (b - a) * R();
    const okVillage = (x: number, z: number, margin = 0) => {
      const p = { x, z };
      const bs = basePlayableSdf(p);
      if (bs > 10 || (bs > -2 && branchSdfNear(p, 4) < 4)) return false;
      if (distToPath(p) < 2.3 + margin) return false;
      if (Math.hypot(x - V.center.x, z - V.center.z) < 16 + margin) return false;
      if (Math.hypot(x - Q.center.x, z - Q.center.z) < Q.radius - 3 || Math.hypot(x - F.center.x, z - F.center.z) < F.radius - 2) return false;
      return free(x, z) && slopeAt(x, z) <= 0.55 && waterSdf(p) >= 0.6;
    };
    let made = 0;
    for (let tries = 0; made < want && tries < want; tries++) {
      const x = rand(-70, 100);
      const z = rand(-45, 280);
      // Meadows and bare stretches on a large scale; patches only where it's fertile.
      const fertile = fbm(x / 23, z / 23, 2, 61) * 0.5 + 0.5;
      if (fertile < 0.5 || !okVillage(x, z, 0.6)) continue;
      const dp = distToPath({ x, z });
      // The same broad dry patches the ground is painted with (EmberholdTerrain: grassDry).
      const dry = fbm(x / 30, z / 30, 2, 77) * 0.5 + 0.5;
      const u = R();
      const name: PatchName = dp < 7 && u < 0.45 ? 'verge' : dry > 0.6 && u < 0.75 ? 'dry' : u < 0.12 ? 'clover' : u < 0.22 ? 'flowers' : 'meadow';
      made += grow(R, 'slice', name, x, z, want - made, (px, pz) => okVillage(px, pz), fertile);
    }
  }

  // The Deepwood's undergrowth, lush along its paths (the Rift and the Hollow have none).
  if (deepwood > 0) {
    const R = rng(2741 * 17 + 3);
    for (const b of BIOMES.filter((bb) => bb.id === 'thornveil')) {
      const pts = [...b.path, ...b.zones.map((zz) => zz.center)];
      const [x0, x1] = [Math.min(...pts.map((p) => p.x)) - 25, Math.max(...pts.map((p) => p.x)) + 25];
      const [z0, z1] = [Math.min(...pts.map((p) => p.z)) - 25, Math.max(...pts.map((p) => p.z)) + 25];
      const okDeep = (x: number, z: number) => {
        if (biomeSdf(b, x, z) > 4 || playableSdf({ x, z }) > 6) return false;
        if (distToPoly({ x, z }, b.path).d < 2.4) return false;
        return slopeAt(x, z) <= 0.55 && waterSdf({ x, z }) >= 0.6;
      };
      let made = 0;
      for (let tries = 0; made < deepwood && tries < deepwood; tries++) {
        const x = x0 + (x1 - x0) * R();
        const z = z0 + (z1 - z0) * R();
        if (!okDeep(x, z)) continue;
        const u = R();
        const name: PatchName = u < 0.7 ? 'undergrowth' : u < 0.85 ? 'clover' : 'meadow';
        made += grow(R, 'deepwood', name, x, z, deepwood - made, okDeep, 1);
      }
    }
  }
  return spots;
}

// ---------------------------------------------------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------------------------------------------------

/** Cells the field is filled from (metres). */
const CELL = 16;
const cellKey = (ix: number, iz: number) => (ix + 1024) * 4096 + (iz + 1024);

/** The grass's sway and its fade into the ground at the draw distance (instanced: every clump is one). */
const GRASS_VERTEX = /* glsl */ `
#ifdef USE_INSTANCING
{
  vec3 gBase = instanceMatrix[3].xyz;
  transformed *= 1.0 - smoothstep(uGrassFar * 0.78, uGrassFar, distance(gBase.xz, cameraPosition.xz));
  vec3 gW = (instanceMatrix * vec4(transformed, 1.0)).xyz;
  float gH = max(0.0, gW.y - gBase.y);
  float gP = uWindTime * 1.4 + gBase.x * 0.21 + gBase.z * 0.17;
  float gS = sin(gP) * 0.6 + sin(gP * 2.3 + gBase.x * 0.9) * 0.3;
  vec3 gO = vec3(0.85, 0.0, 0.53) * (gS * uGrassBend * gH * gH);
  mat3 gM = mat3(instanceMatrix);
  transformed += transpose(gM) * gO / max(1e-6, dot(gM[0], gM[0]));
}
#endif
`;

/**
 * A kit material made into the field's: swaying, fading out towards `far` (metres from the camera), lit mostly from
 * above on both sides.
 */
function grassMaterial(base: THREE.MeshStandardMaterial, far: number): THREE.MeshStandardMaterial {
  const m = base.clone();
  m.side = THREE.DoubleSide;
  const uniforms = { uGrassFar: { value: far }, uGrassBend: { value: 0.25 } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, { uWindTime: windTime });
    sh.vertexShader = `uniform float uWindTime;\nuniform float uGrassFar;\nuniform float uGrassBend;\n${sh.vertexShader}`
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  objectNormal = normalize(mix(objectNormal, vec3(0.0, 1.0, 0.0), 0.6));')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${GRASS_VERTEX}`);
    // Both sides of a blade lit alike (no dark backs when the camera looks across the grass).
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize( vNormal );');
  };
  m.customProgramCacheKey = () => 'alloy-grass';
  return m;
}

interface ModelSlot {
  /** Every clump of this model, sorted by cell: matrices (16 floats each) and colours (3 each). */
  matrices: Float32Array;
  colours: Float32Array;
  /** What's drawn now: the instanced meshes' own buffers, shared by the model's parts. */
  matrixAttr: THREE.InstancedBufferAttribute;
  colourAttr: THREE.InstancedBufferAttribute;
  meshes: THREE.InstancedMesh[];
  drawn: number;
  /** How far from the camera it's drawn (metres). */
  far: number;
}

/** The grass, clover and flowers near the camera, refilled from cells as it moves and turns. */
export class GrassField {
  readonly group = new THREE.Group();
  private readonly slots: ModelSlot[] = [];
  /** Per cell: its centre and ground height, and (model, start, end) for each model it holds. */
  private readonly cells = new Map<number, { x: number; y: number; z: number; ranges: number[] }>();
  private readonly far: number;
  private readonly lastPos = new THREE.Vector3(Infinity, 0, 0);
  private readonly lastDir = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly frustum = new THREE.Frustum();
  private readonly viewProj = new THREE.Matrix4();
  private readonly sphere = new THREE.Sphere();

  /** `models`: the kit's, by id (a model that didn't load is left out). */
  constructor(spots: GrassSpot[], models: Map<string, AuthoredModel>, quality: GrassQuality) {
    this.group.name = 'grass';
    this.far = GRASS_DRAW_DISTANCE[quality];
    const materials = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    GRASS_MODEL_IDS.forEach((id, mi) => {
      const model = models.get(id);
      const list = spots
        .filter((s) => s.model === id)
        .map((s) => ({ s, cell: cellKey(Math.floor(s.x / CELL), Math.floor(s.z / CELL)) }))
        .sort((a, b) => a.cell - b.cell);
      const n = list.length;
      const slot: ModelSlot = {
        matrices: new Float32Array(n * 16),
        colours: new Float32Array(n * 3),
        matrixAttr: new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 16), 16),
        colourAttr: new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 3), 3),
        meshes: [],
        drawn: 0,
        far: this.far * (GRASS_MODELS[id].leafy ? LEAFY_DRAW : 1),
      };
      slot.matrixAttr.setUsage(THREE.DynamicDrawUsage);
      slot.colourAttr.setUsage(THREE.DynamicDrawUsage);
      this.slots.push(slot);
      if (!model || n === 0) return;
      const k = 1 / Math.max(1e-6, model.size.y);
      let start = 0;
      list.forEach(({ s, cell }, i) => {
        m4.compose(pos.set(s.x, s.y, s.z), q.setFromAxisAngle(up, s.yaw), scale.setScalar(s.height * k));
        m4.toArray(slot.matrices, i * 16);
        slot.colours[i * 3] = s.r;
        slot.colours[i * 3 + 1] = s.g;
        slot.colours[i * 3 + 2] = s.b;
        if (i === n - 1 || list[i + 1].cell !== cell) {
          let c = this.cells.get(cell);
          if (!c) {
            const cx = (Math.floor(s.x / CELL) + 0.5) * CELL;
            const cz = (Math.floor(s.z / CELL) + 0.5) * CELL;
            this.cells.set(cell, (c = { x: cx, y: terrainHeight(cx, cz), z: cz, ranges: [] }));
          }
          c.ranges.push(mi, start, i + 1);
          start = i + 1;
        }
      });
      for (const part of model.parts) {
        let mat = materials.get(part.material);
        if (!mat) materials.set(part.material, (mat = grassMaterial(part.material, slot.far)));
        const mesh = new THREE.InstancedMesh(part.geometry, mat, Math.max(1, n));
        mesh.instanceMatrix = slot.matrixAttr;
        // The flowers' petals keep their own colours.
        if (part.material.name !== 'Flowers') mesh.instanceColor = slot.colourAttr;
        mesh.count = 0;
        mesh.visible = false;
        mesh.frustumCulled = false; // the cells are culled instead
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.name = `grass:${id}`;
        slot.meshes.push(mesh);
        this.group.add(mesh);
      }
    });
  }

  /** How many clumps are drawn now (for the performance overlay and tests). */
  get drawn(): number {
    return this.slots.reduce((s, m) => s + m.drawn, 0);
  }

  /** Per frame: refill what's drawn when the camera has moved or turned enough to show other cells. */
  update(camera: THREE.Camera): void {
    camera.updateMatrixWorld();
    camera.getWorldDirection(this.dir);
    const p = camera.position;
    if (this.lastPos.distanceToSquared(p) < 1.5 * 1.5 && this.dir.dot(this.lastDir) > 0.9986) return; // ~3°
    this.lastPos.copy(p);
    this.lastDir.copy(this.dir);
    this.viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.viewProj);
    for (const s of this.slots) s.drawn = 0;
    const reach = Math.ceil(this.far / CELL) + 1;
    const cx = Math.floor(p.x / CELL);
    const cz = Math.floor(p.z / CELL);
    const half = CELL * Math.SQRT1_2;
    for (let ix = cx - reach; ix <= cx + reach; ix++)
      for (let iz = cz - reach; iz <= cz + reach; iz++) {
        const c = this.cells.get(cellKey(ix, iz));
        const d = c ? Math.hypot(c.x - p.x, c.z - p.z) : Infinity;
        if (!c || d > this.far + half) continue;
        // A margin, so cells come in a little before they show as the camera turns.
        this.sphere.center.set(c.x, c.y, c.z);
        this.sphere.radius = half + 4;
        if (!this.frustum.intersectsSphere(this.sphere)) continue;
        for (let i = 0; i < c.ranges.length; i += 3) {
          const s = this.slots[c.ranges[i]];
          if (d > s.far + half) continue;
          const a = c.ranges[i + 1];
          const b = c.ranges[i + 2];
          (s.matrixAttr.array as Float32Array).set(s.matrices.subarray(a * 16, b * 16), s.drawn * 16);
          (s.colourAttr.array as Float32Array).set(s.colours.subarray(a * 3, b * 3), s.drawn * 3);
          s.drawn += b - a;
        }
      }
    for (const s of this.slots) {
      for (const m of s.meshes) {
        m.count = s.drawn;
        m.visible = s.drawn > 0;
      }
      if (!s.drawn) continue;
      s.matrixAttr.clearUpdateRanges();
      s.matrixAttr.addUpdateRange(0, s.drawn * 16);
      s.matrixAttr.needsUpdate = true;
      s.colourAttr.clearUpdateRanges();
      s.colourAttr.addUpdateRange(0, s.drawn * 3);
      s.colourAttr.needsUpdate = true;
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    const mats = new Set<THREE.Material>();
    for (const s of this.slots)
      for (const m of s.meshes) {
        mats.add(m.material as THREE.Material);
        m.dispose();
      }
    for (const m of mats) m.dispose();
  }
}
