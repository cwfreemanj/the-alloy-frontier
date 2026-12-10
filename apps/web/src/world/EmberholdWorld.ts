/**
 * The Emberhold first area, rendered from the Model Workshop scene: painted terrain, instanced
 * buildings / nature / ore seams, sky dome, golden-hour lighting, hotspot lights, GPU particles,
 * wind grass and post-processing (bloom + colour grade). Gameplay (NPCs, enemies, nodes, quests)
 * is untouched: positions come from @alloy/world's Layout, colliders from the same baked scene.
 */
import { ContainerProps } from './ContainerProps';
import { FOLIAGE, authoredModels, type AuthoredModel } from './AuthoredModels';
import { AUTHORED_SCENERY_IDS, FIRST_SLICE_MEGAKIT, FRONTIER_SWAPS, LOG, MEGAKIT_IDS, SWAPS, cliffSpots, hash01, hiddenScenery, treeVariant, variantFor, type TreeVariant } from './AuthoredScenery';
import { addWind, foliageMaterial, windTime, type FoliageLook } from './Foliage';
import type { InstanceHandle } from '../entities/WorldObjects';
import { ForgeBuilding } from './ForgeBuilding';
import { buildContractBoard } from './ContractBoardProp';
import * as THREE from 'three';
import {
  EMBERHOLD_TIME,
  PATH,
  ZONES,
  basePlayableSdf,
  branchSdfNear,
  distToPath,
  distToPoly,
  emberholdItems,
  fbm,
  playableSdf,
  CONTAINERS,
  insideForge,
  terrainHeight,
  waterSdf,
  type ColliderWorld,
  type WorldItem,
} from '@alloy/world';
import { TIMES, ParticleField, createGrass, createPost, createSky, sunDirection, type Emitter, type GrassSpot, type ParticlePreset, type Post, type TimeKey, type TimeOfDay } from './workshop/fx.js';
import { rng } from './workshop/core.js';
import { gameModel, setModelGlow, themeMaterial, windowGlow } from './WorkshopModels';
import { buildEmberholdTerrain, groundColor } from './EmberholdTerrain';
import { BIOMES, FRONTIER_SCENERY, FRONTIER_TREE_NODES, biomeAt, buildGameColliders, playableSdfX } from '@alloy/frontier';
import { LightPool } from './LightPool';
import { buildFrontierProps, fogAt, frontierEmitters } from './FrontierLooks';
import { buildRivers } from './RiverWorld';

export type Quality = 'low' | 'medium' | 'high';

/** Particle anchors per model, in the model's own metres (before yaw/scale). */
const EMITTERS: Record<string, { preset: ParticlePreset; at: [number, number, number]; count: number; radius?: number }[]> = {
  // The forge building (ForgeBuilding.ts): chimney top and hearth.
  forge_hall: [
    { preset: 'smoke', at: [-1.6, 9.6, -3.55], count: 26 },
    { preset: 'embers', at: [-1.6, 9.5, -3.55], count: 30 },
    { preset: 'embers', at: [-1.6, 1.35, -2.45], count: 18, radius: 0.5 },
  ],
  forge_anvil: [{ preset: 'sparks', at: [0, 0.95, 0], count: 26 }],
  frontier_cottage: [{ preset: 'smoke', at: [2.2, 8.8, -1.4], count: 14 }],
  steam_pumphouse: [{ preset: 'smoke', at: [-1.6, 8.4, -1], count: 22 }],
  brazier: [{ preset: 'embers', at: [0, 1.5, 0], count: 22, radius: 0.25 }],
  foundry_core: [
    { preset: 'embers', at: [0, 3.4, 0], count: 90, radius: 1.3 },
    { preset: 'motes', at: [3.25, 4.6, 3.25], count: 10 },
    { preset: 'motes', at: [-3.25, 4.6, 3.25], count: 10 },
    { preset: 'motes', at: [3.25, 4.6, -3.25], count: 10 },
    { preset: 'motes', at: [-3.25, 4.6, -3.25], count: 10 },
  ],
  ironglass_cluster: [{ preset: 'motes', at: [0, 1.1, 0], count: 12, radius: 0.8 }],
  aether_beacon: [{ preset: 'motes', at: [0, 12.7, 0], count: 24, radius: 1.2 }],
  iron_ore_node: [{ preset: 'sparks', at: [0, 0.9, 0], count: 3, radius: 0.6 }],
};

/** The few point lights the area keeps, at its hotspots. */
const HOT_LIGHTS: Record<string, { at: [number, number, number]; color: string; intensity: number; distance: number; flicker?: boolean; pulse?: boolean; max: number }> = {
  forge_hall: { at: [-1.4, 2.0, -1.2], color: '#ff7a2e', intensity: 30, distance: 20, flicker: true, max: 1 },
  foundry_core: { at: [0, 3.4, 0], color: '#ff5a1a', intensity: 60, distance: 34, pulse: true, max: 1 },
  aether_beacon: { at: [0, 12.7, 0], color: '#5fd6f5', intensity: 40, distance: 40, max: 2 },
};

const BACKDROP = new Set(['ridge_chunk', 'mesa_tile', 'hills_tile']);
const NO_SHADOW = new Set(['shrub', 'arena_floor', ...BACKDROP]);
const CHUNK = 96;

/** Scatter footprints for keeping grass off things (generator radii, metres at scale 1). */
const CLEAR: Record<string, number> = { ironwood_tree: 2.2, broadleaf_tree: 2.2, gilded_birch: 2.2, rock_cluster: 1.6, shrub: 0.8, fallen_log: 2.5, iron_ore_node: 1.6, ironglass_cluster: 1.6 };

function pathAt(s: number): { x: number; z: number; tx: number; tz: number } {
  let acc = 0;
  for (let i = 0; i < PATH.length - 1; i++) {
    const a = PATH[i];
    const b = PATH[i + 1];
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    if (acc + L >= s || i === PATH.length - 2) {
      const t = Math.max(0, Math.min(1, (s - acc) / L));
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, tx: (b.x - a.x) / L, tz: (b.z - a.z) / L };
    }
    acc += L;
  }
  return { x: 0, z: 0, tx: 0, tz: 1 };
}
const PATH_LENGTH = PATH.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - PATH[i].x, p.z - PATH[i].z), 0);

const UP = new THREE.Vector3(0, 1, 0);
/** Scenery models that gatherable nodes animate (falling trees). */
const ANIMATED = new Set(['ironwood_tree']);

/**
 * For comparing: `?trees=megakit` shows the first slice with the MegaKit's trees instead of Meshy's (a
 * preview for choosing), and `?trees=workshop` keeps the new paths' workshop trees.
 */
const TREES = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('trees') : null;
const MEGAKIT_FIRST_SLICE = TREES === 'megakit';

/** A material made to sway once (Meshy's foliage materials are shared by every tree of a kind). */
const windy = (m: THREE.MeshStandardMaterial) => (m.userData.wind ? m : addWind(m));

/**
 * How far to lower a tree so its trunk stands in the ground: to the lowest ground under the trunk (a tree
 * on a slope otherwise shows daylight under its roots on the downhill side), and a little more.
 */
function sinkAt(x: number, z: number, scale: number): number {
  const r = 0.45 * scale;
  const h = terrainHeight(x, z);
  let low = h;
  for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) low = Math.min(low, terrainHeight(x + dx, z + dz));
  return h - low + 0.05 * scale;
}

/** A workshop model's bounding size (metres at scale 1). */
const sizeCache = new Map<string, THREE.Vector3 | null>();
function workshopSize(id: string): THREE.Vector3 | null {
  if (sizeCache.has(id)) return sizeCache.get(id)!;
  const m = gameModel(id);
  let out: THREE.Vector3 | null = null;
  if (m) {
    const box = new THREE.Box3();
    for (const p of m.parts) {
      p.geometry.computeBoundingBox();
      box.union(p.geometry.boundingBox!);
    }
    out = box.getSize(new THREE.Vector3());
  }
  sizeCache.set(id, out);
  return out;
}

/** Signed distance to one new path's walkable ground (its path, zones and trails). */
function biomeSdf(b: (typeof BIOMES)[number], x: number, z: number): number {
  const p = { x, z };
  let d = distToPoly(p, b.path).d - 10;
  for (const zz of b.zones) d = Math.min(d, Math.hypot(x - zz.center.x, z - zz.center.z) - zz.radius);
  for (const t of b.trails) d = Math.min(d, distToPoly(p, t.full).d - 4.5, Math.hypot(x - t.end.x, z - t.end.z) - t.r);
  return d;
}

const distToSeg = (x: number, z: number, a: { x: number; z: number }, b: { x: number; z: number }) => {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t));
};

function itemMatrix(it: WorldItem, out: THREE.Matrix4): THREE.Matrix4 {
  const q = new THREE.Quaternion().setFromAxisAngle(UP, THREE.MathUtils.degToRad(it.yaw));
  return out.compose(new THREE.Vector3(it.x, terrainHeight(it.x, it.z) + it.y, it.z), q, new THREE.Vector3().setScalar(it.scale));
}

/** Real point lights by preset: each costs every lit pixel, and low keeps two (the forge and the foundry used to be its only lamps). */
const poolSize = (q: Quality): number => (q === 'low' ? 2 : q === 'medium' ? 5 : 8);

interface HotLight {
  light: THREE.PointLight;
  base: number;
  flicker?: boolean;
  pulse?: boolean;
}

export class EmberholdWorld {
  readonly group = new THREE.Group();
  readonly colliders: ColliderWorld;
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly fog: THREE.FogExp2;
  /** The scene's real point lights, given to the lamps nearest the player (LightPool.ts). */
  readonly lightPool: LightPool;
  readonly time: TimeKey;
  private sky: ReturnType<typeof createSky>;
  private fields: ParticleField[] = [];
  private lights: HotLight[] = [];
  private grass: THREE.InstancedMesh | null = null;
  /** The Deepwood's undergrowth (drawn only near it). */
  private deepGrass: THREE.InstancedMesh | null = null;
  private handles = new Map<string, InstanceHandle>();
  /** Instanced scenery per model and chunk (swapped for authored models once they load). */
  private instGroups: Array<{ id: string; items: WorldItem[]; meshes: THREE.InstancedMesh[] }> = [];
  private forge: ForgeBuilding | null = null;
  /** Chests and trail caches (searchable). */
  readonly containers = new ContainerProps();

  /** The instance of a scenery model at a position (grove trees), for nodes that animate it. */
  instanceAt(model: string, x: number, z: number): InstanceHandle | null {
    return this.handles.get(`${model}|${x},${z}`) ?? null;
  }
  private grassTime = { value: 0 };
  /** The time of day's fog colour (each new path shades it toward its own). */
  private readonly baseFog = new THREE.Color();
  private readonly fogNow = new THREE.Color();
  /** Relic ruins and pools: drawn only near the player. */
  private frontierProps: THREE.Group | null = null;
  /** Spray at the river's falls and rapids (RiverWorld). */
  private riverMist: Emitter[] = [];
  /** The new paths' scenery, per 96 m chunk: drawn only within reach of the player. */
  private frontierChunks: Array<{ mesh: THREE.InstancedMesh; x: number; z: number }> = [];
  /** The same scenery by model, look and chunk (its trees are swapped for the MegaKit's once it loads). */
  private frontierGroups: Array<{ id: string; biome: string; items: WorldItem[]; meshes: THREE.InstancedMesh[]; x: number; z: number }> = [];
  /** The workshop logs' bark from the kit, per look. */
  private logBark = new Map<string, THREE.MeshStandardMaterial>();
  private post: Post | null = null;
  private quality: Quality;
  private sunDir: THREE.Vector3;
  private width = 1;
  private height = 1;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    quality: Quality,
  ) {
    this.quality = quality;
    this.time = (EMBERHOLD_TIME in TIMES ? EMBERHOLD_TIME : 'golden') as TimeKey;
    const t = this.light();
    // The baked scene's colliders and the three new paths' (the server builds the same).
    this.colliders = buildGameColliders();
    // The cliff faces on the valley edge block like rock (browser-side: the server doesn't check walls).
    for (const c of cliffSpots()) {
      const depth = c.width * (c.model === 'cliff' ? 0.5 : 0.4);
      this.colliders.add({ type: 'obb', x: c.x, z: c.z, hw: c.width / 2, hd: depth / 2, cos: Math.cos(c.yaw), sin: Math.sin(c.yaw), top: c.y + c.width * 1.1 });
    }
    this.group.name = 'emberhold';

    // Sky, light, fog.
    this.sky = createSky();
    this.sunDir = sunDirection(t);
    const u = this.sky.material.uniforms;
    u.uZenith.value.set(t.zenith);
    u.uHorizon.value.set(t.horizon);
    u.uSunColor.value.set(t.sun.color);
    u.uSunDir.value.copy(this.sunDir);
    u.uNight.value = t.night;
    this.hemi = new THREE.HemisphereLight(t.hemi[0], t.hemi[1], t.hemi[2]);
    this.sun = new THREE.DirectionalLight(t.sun.color, t.sun.intensity);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.04;
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -48;
    sc.right = sc.top = 48;
    sc.near = 1;
    sc.far = 320;
    this.fog = new THREE.FogExp2(t.fog[0], t.fog[1]);
    this.baseFog.set(t.fog[0]);
    scene.background = new THREE.Color(t.horizon);
    scene.fog = this.fog;
    renderer.toneMappingExposure = t.exposure;
    this.group.add(this.sky, this.hemi, this.sun, this.sun.target);
    this.lightPool = new LightPool(poolSize(quality));
    this.group.add(this.lightPool.group);

    // Ground + models.
    const detail = themeMaterial('grass').map ?? null;
    this.group.add(buildEmberholdTerrain(detail, quality === 'low' ? 3.2 : 2.2));
    // The river (stage 4): its water, bridge, jetty and stepping stones; its mist joins the particles below.
    const rivers = buildRivers(quality, new THREE.Color(t.horizon));
    this.group.add(rivers.group);
    this.riverMist = rivers.mist;
    this.buildInstances();
    this.buildFrontierScenery();
    // The cottages' lit windows glow with the time of day: softly in the golden hour, fully at dusk and night.
    setModelGlow(t.glow, { window_warm: windowGlow(t) });
    this.buildFx();
    // The contract board on the square (docs/contracts.md); its posts block like the benches do.
    const board = buildContractBoard();
    this.group.add(board);
    for (const side of [-0.95, 0.95]) {
      const c = Math.cos(board.rotation.y);
      const sn = Math.sin(board.rotation.y);
      this.colliders.add({ type: 'circle', x: board.position.x + side * c, z: board.position.z - side * sn, r: 0.2, top: board.position.y + 2.5 });
    }
    // The three new paths: relic ruins, pools of lava, ice and water (stage 2).
    const props = buildFrontierProps(quality);
    this.group.add(props.group);
    this.frontierProps = props.group;
    for (const l of props.pulses) this.lights.push({ light: l.light, base: l.base, pulse: true });
    this.applyQuality();
    // Its own lamps light through the pool; then what never moves is frozen.
    this.lightPool.adoptAll(this.group);
    this.freezeStatic();
    scene.add(this.group);
    // Authored models replace the workshop scenery as they arrive (the game doesn't wait).
    void this.upgradeScenery();
  }

  /**
   * Swap Model Workshop scenery for the authored (Meshy) models, matched to the original
   * model's height or width, and line the steep valley edges with cliff faces.
   */
  private async upgradeScenery(): Promise<void> {
    const models = await authoredModels([...AUTHORED_SCENERY_IDS, ...MEGAKIT_IDS]);
    if (models.size === 0) return;
    const m4 = new THREE.Matrix4();
    const base = new THREE.Matrix4();
    const shadowsOn = this.quality !== 'low';
    for (const g of this.instGroups) {
      // The preview of the MegaKit's trees here (every ironwood tree of the first slice is choppable).
      const tree = MEGAKIT_FIRST_SLICE ? FIRST_SLICE_MEGAKIT[g.id] : undefined;
      if (tree) {
        const meshes = this.treeMeshes(g.id, g.items, (it) => treeVariant(tree, it, basePlayableSdf({ x: it.x, z: it.z }), false), () => ANIMATED.has(g.id), models, g.id, []);
        if (meshes) {
          for (const m of g.meshes) this.group.remove(m);
          g.meshes = meshes;
          for (const m of meshes) this.group.add(m);
        }
        continue;
      }
      const swap = SWAPS[g.id];
      const orig = workshopSize(g.id);
      if (!swap || !orig) continue;
      const byVariant = new Map<string, WorldItem[]>();
      for (const it of g.items) {
        const v = variantFor(swap, it);
        let list = byVariant.get(v);
        if (!list) byVariant.set(v, (list = []));
        list.push(it);
      }
      if ([...byVariant.keys()].some((v) => !models.has(v))) continue; // keep the original if any variant failed
      for (const m of g.meshes) this.group.remove(m);
      g.meshes = [];
      const animated = ANIMATED.has(g.id);
      if (animated)
        for (const it of g.items) {
          const h = this.handles.get(`${g.id}|${it.x},${it.z}`);
          if (h) h.parts.length = 0;
        }
      for (const [v, items] of byVariant) {
        const am = models.get(v)!;
        const s = orig[swap.fit] / Math.max(1e-6, am.size[swap.fit]);
        const local = new THREE.Matrix4().makeScale(s, s, s);
        for (const p of am.parts) {
          const im = new THREE.InstancedMesh(p.geometry, FOLIAGE.has(v) ? windy(p.material) : p.material, items.length);
          items.forEach((it, i) => {
            im.setMatrixAt(i, m4.multiplyMatrices(itemMatrix(it, base), local));
            if (animated) {
              const h = this.handles.get(`${g.id}|${it.x},${it.z}`);
              if (h) {
                h.parts.push({ mesh: im, index: i, local });
                h.version = (h.version ?? 0) + 1;
              }
            }
          });
          im.instanceMatrix.needsUpdate = true;
          im.castShadow = shadowsOn && !NO_SHADOW.has(g.id);
          im.receiveShadow = true;
          im.computeBoundingSphere();
          im.name = `${g.id}:${v}`;
          this.group.add(im);
          g.meshes.push(im);
        }
      }
    }
    // Cliff faces on the steep valley edges.
    const spots = cliffSpots();
    for (const id of ['cliff', 'rockwall'] as const) {
      const am = models.get(id);
      const list = spots.filter((c) => c.model === id);
      if (!am || list.length === 0) continue;
      for (const p of am.parts) {
        const im = new THREE.InstancedMesh(p.geometry, p.material, list.length);
        list.forEach((c, i) => {
          const s = c.width / Math.max(1e-6, am.size.x);
          im.setMatrixAt(i, m4.compose(new THREE.Vector3(c.x, c.y, c.z), new THREE.Quaternion().setFromAxisAngle(UP, c.yaw), new THREE.Vector3(s, s * 1.15, s)));
        });
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = shadowsOn;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        im.name = `edge:${id}`;
        this.group.add(im);
      }
    }
    if (TREES !== 'workshop') this.upgradeFrontier(models);
    this.warmUp(models.values());
    this.freezeStatic();
  }

  /**
   * The new paths' trees, logs and shrubs as the MegaKit's (FRONTIER_SWAPS): burnt snags in the Rift, snowy
   * pines on the pass, broad and great twisted trees in the Thornveil. The choppable ironwoods keep the
   * ironwood's look, and their nodes still animate their own instances.
   */
  private upgradeFrontier(models: Map<string, AuthoredModel>): void {
    const chop = new Set(FRONTIER_TREE_NODES.map((n) => `${n.pos.x},${n.pos.z}`));
    const choppable = (it: WorldItem) => chop.has(`${it.x},${it.z}`);
    for (const g of this.frontierGroups) {
      const swap = FRONTIER_SWAPS[g.biome]?.[g.id];
      if (!swap) continue;
      const old = g.meshes.map((m) => m.material as THREE.MeshStandardMaterial);
      const meshes = this.treeMeshes(g.id, g.items, (it) => treeVariant(swap, it, playableSdfX(it), choppable(it)), choppable, models, `frontier:${g.id}`, old);
      if (!meshes) continue;
      const gone = new Set(g.meshes);
      for (const m of g.meshes) this.group.remove(m);
      this.frontierChunks = this.frontierChunks.filter((c) => !gone.has(c.mesh));
      g.meshes = meshes;
      for (const m of meshes) {
        this.group.add(m);
        this.frontierChunks.push({ mesh: m, x: g.x, z: g.z });
      }
    }
  }

  /**
   * Instanced meshes drawing workshop scenery as the MegaKit's trees: per instance a variant (model, size,
   * look), standing at the lowest ground under its trunk, a shade lighter or darker than its neighbours.
   * Choppable trees stand where their node puts them and keep their instance handles (the node moves its
   * own instance); their handles get the new meshes. `old` are the replaced meshes' materials (a log keeps
   * its moss). Null if a model failed to load.
   */
  private treeMeshes(
    id: string,
    items: WorldItem[],
    pick: (it: WorldItem) => TreeVariant,
    choppable: (it: WorldItem) => boolean,
    models: Map<string, AuthoredModel>,
    name: string,
    old: THREE.MeshStandardMaterial[],
  ): THREE.InstancedMesh[] | null {
    const orig = workshopSize(id);
    if (!orig) return null;
    const byVariant = new Map<TreeVariant, WorldItem[]>();
    for (const it of items) {
      const v = pick(it);
      let list = byVariant.get(v);
      if (!list) byVariant.set(v, (list = []));
      list.push(it);
    }
    if ([...byVariant.keys()].some((v) => (v.id === LOG ? !models.has('mk_dead_1') : !models.has(v.id)))) return null;
    const animated = ANIMATED.has(id);
    if (animated)
      for (const it of items) {
        const h = this.handles.get(`${id}|${it.x},${it.z}`);
        if (h) h.parts.length = 0;
      }
    const shadows = this.quality !== 'low' && !NO_SHADOW.has(id);
    const m4 = new THREE.Matrix4();
    const base = new THREE.Matrix4();
    const shade = new THREE.Color();
    const out: THREE.InstancedMesh[] = [];
    const build = (v: TreeVariant, parts: Array<{ geometry: THREE.BufferGeometry; material: THREE.Material }>, list: WorldItem[], local: THREE.Matrix4) => {
      for (const p of parts) {
        const im = new THREE.InstancedMesh(p.geometry, p.material, list.length);
        list.forEach((it, i) => {
          itemMatrix(it, base);
          const chop = choppable(it);
          if (!chop && v.id !== LOG) base.elements[13] -= sinkAt(it.x, it.z, it.scale);
          im.setMatrixAt(i, m4.multiplyMatrices(base, local));
          // A tree a shade lighter or darker than the next (the same in every pass and version).
          if (v.id !== LOG) im.setColorAt(i, shade.setScalar(0.86 + hash01(it.x, it.z, 23) * 0.22));
          const h = animated && chop ? this.handles.get(`${id}|${it.x},${it.z}`) : undefined;
          if (h) {
            h.parts.push({ mesh: im, index: i, local });
            h.version = (h.version ?? 0) + 1;
          }
        });
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.castShadow = shadows;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        im.name = `${name}:${v.id}`;
        out.push(im);
      }
    };
    for (const [v, list] of byVariant) {
      const am = models.get(v.id);
      const s = am ? (v.metres ?? orig.y * (v.size ?? 1)) / Math.max(1e-6, am.size.y) : 1;
      const local = new THREE.Matrix4().makeScale(s, s, s);
      if (v.id === LOG) {
        // The workshop's own log under the kit's dead bark (its moss stays).
        const parts = (gameModel(id)?.parts ?? []).map((p, i) => ({ geometry: p.geometry, material: p.material.name === 'bark' ? this.barkFor(models.get('mk_dead_1')!, v.look) : (old[i] ?? p.material) }));
        build(v, parts, list, local);
        continue;
      }
      build(v, am!.parts.map((p) => ({ geometry: p.geometry, material: foliageMaterial(p.material, !!p.leaves, v.look) })), list, local);
    }
    return out;
  }

  /** The kit's dead-tree bark for the workshop's logs: tiled along the log, with a look's shading. */
  private barkFor(dead: AuthoredModel, look?: FoliageLook): THREE.MeshStandardMaterial {
    const key = `${look?.bark ?? ''}|${look?.barkK ?? 0}`;
    let m = this.logBark.get(key);
    if (!m) {
      const src = dead.parts.find((p) => !p.leaves)!.material;
      m = src.clone();
      for (const k of ['map', 'normalMap'] as const) {
        const t = m[k]?.clone();
        if (!t) continue;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(1, 2.5);
        m[k] = t;
      }
      if (look?.bark) m.color.lerp(new THREE.Color(look.bark), look.barkK ?? 0.5);
      this.logBark.set(key, m);
    }
    return m;
  }

  /**
   * Upload the new models' textures and compile their shaders now, so the first time one comes
   * into view (walking into a new area) doesn't stall a frame.
   */
  private warmUp(models: Iterable<{ parts: Array<{ material: THREE.MeshStandardMaterial }> }>): void {
    for (const m of models)
      for (const p of m.parts)
        for (const t of [p.material.map, p.material.normalMap, p.material.roughnessMap, p.material.metalnessMap, p.material.emissiveMap]) if (t) this.renderer.initTexture(t);
    void this.renderer.compileAsync(this.scene, this.camera).catch(() => undefined);
  }

  /**
   * The scene's time-of-day preset, tuned for play: the workshop's golden hour keeps its colour,
   * sky and fog, but the sun sits higher and the fill is stronger so the third-person view (which
   * looks across the long low-sun shadows rather than down on them) stays readable.
   */
  private light(): TimeOfDay {
    const t = TIMES[this.time];
    return {
      ...t,
      sun: { ...t.sun, el: Math.max(t.sun.el, 30), intensity: t.sun.intensity * 1.15 },
      hemi: [t.hemi[0], t.hemi[1], Math.max(t.hemi[2], 0.6) * 1.9],
      exposure: t.exposure * 1.12,
    };
  }

  /** Instanced meshes per model and 96 m chunk, so frustum culling skips what is off screen. */
  private buildInstances(): void {
    const byKey = new Map<string, WorldItem[]>();
    for (const it of emberholdItems()) {
      if (it.model === 'forge_hall') {
        // Drawn as the detailed forge building instead of the workshop shed.
        this.forge = new ForgeBuilding();
        itemMatrix(it, this.forge.group.matrix);
        this.forge.group.matrixAutoUpdate = false;
        this.group.add(this.forge.group);
        this.group.add(this.containers.group);
        continue;
      }
      // Clutter on the steep hill walls outside the playable area isn't drawn (cliffs line the edge instead).
      if (hiddenScenery(it.model, it.x, it.z)) continue;
      const k = BACKDROP.has(it.model) ? `${it.model}|bd` : `${it.model}|${Math.floor(it.x / CHUNK)},${Math.floor(it.z / CHUNK)}`;
      let list = byKey.get(k);
      if (!list) byKey.set(k, (list = []));
      list.push(it);
    }
    const m4 = new THREE.Matrix4();
    for (const [k, items] of byKey) {
      const id = k.split('|')[0];
      const model = gameModel(id);
      if (!model) continue;
      const group = { id, items, meshes: [] as THREE.InstancedMesh[] };
      this.instGroups.push(group);
      for (const p of model.parts) {
        const im = new THREE.InstancedMesh(p.geometry, p.material, items.length);
        items.forEach((it, i) => {
          im.setMatrixAt(i, itemMatrix(it, m4));
          // Remember where gatherable scenery lives, so a node can animate its own instance.
          if (ANIMATED.has(id)) {
            const key = `${id}|${it.x},${it.z}`;
            const h = this.handles.get(key) ?? { parts: [] };
            h.parts.push({ mesh: im, index: i });
            this.handles.set(key, h);
          }
        });
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = !NO_SHADOW.has(id);
        im.receiveShadow = true;
        im.computeBoundingSphere();
        im.name = id;
        this.group.add(im);
        group.meshes.push(im);
      }
    }
  }

  /**
   * The three new paths' trees, rocks, spires and shrubs: the workshop's models tinted for each path
   * (frost-pale in the Hollow, charred in the Rift, mossy in the Deepwood), as in the Model Workshop.
   * Their trees, logs and shrubs become the MegaKit's once it loads (upgradeFrontier); the rocks stay.
   * Logs and loose rocks on steep hillsides are left out (they would hang off the slope).
   */
  private buildFrontierScenery(): void {
    const byKey = new Map<string, typeof FRONTIER_SCENERY>();
    const slope = (x: number, z: number) => Math.hypot(terrainHeight(x + 1, z) - terrainHeight(x - 1, z), terrainHeight(x, z + 1) - terrainHeight(x, z - 1)) / 2;
    for (const it of FRONTIER_SCENERY) {
      if ((it.model === 'fallen_log' && slope(it.x, it.z) > 0.3) || (it.model === 'rock_cluster' && it.solid === 0 && slope(it.x, it.z) > 0.6)) continue;
      const k = `${it.model}|${it.biome}|${it.tint ?? ''}|${it.k ?? 0}|${Math.floor(it.x / CHUNK)},${Math.floor(it.z / CHUNK)}`;
      let list = byKey.get(k);
      if (!list) byKey.set(k, (list = []));
      list.push(it);
    }
    const m4 = new THREE.Matrix4();
    const shadowsOn = this.quality !== 'low';
    const tinted = new Map<string, THREE.Material>();
    for (const [key, items] of byKey) {
      const [id, biome, tint, kStr] = key.split('|');
      const model = gameModel(id);
      if (!model) continue;
      const cx = (Math.floor(items[0].x / CHUNK) + 0.5) * CHUNK;
      const cz = (Math.floor(items[0].z / CHUNK) + 0.5) * CHUNK;
      const group = { id, biome, items, meshes: [] as THREE.InstancedMesh[], x: cx, z: cz };
      this.frontierGroups.push(group);
      for (const p of model.parts) {
        let material: THREE.Material = p.material;
        const base = p.material as THREE.MeshStandardMaterial;
        if (tint && (!base.emissive || base.emissive.getHex() === 0)) {
          const mk = `${base.uuid}|${tint}|${kStr}`;
          let m = tinted.get(mk) as THREE.MeshStandardMaterial | undefined;
          if (!m) {
            m = base.clone();
            m.color.lerp(new THREE.Color(tint), Number(kStr));
            tinted.set(mk, m);
          }
          material = m;
        }
        const im = new THREE.InstancedMesh(p.geometry, material, items.length);
        items.forEach((it, i) => {
          im.setMatrixAt(i, itemMatrix(it, m4));
          if (ANIMATED.has(id)) {
            const hk = `${id}|${it.x},${it.z}`;
            const h = this.handles.get(hk) ?? { parts: [] };
            h.parts.push({ mesh: im, index: i });
            this.handles.set(hk, h);
          }
        });
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = shadowsOn && !NO_SHADOW.has(id);
        im.receiveShadow = true;
        im.computeBoundingSphere();
        im.name = `frontier:${id}`;
        this.group.add(im);
        group.meshes.push(im);
        this.frontierChunks.push({ mesh: im, x: cx, z: cz });
      }
    }
  }

  private buildFx(): void {
    const em: Record<ParticlePreset, Emitter[]> = { embers: [], sparks: [], smoke: [], dust: [], wisps: [], motes: [], snow: [], pollen: [], mist: [] };
    for (const [preset, list] of Object.entries(frontierEmitters()) as [ParticlePreset, Emitter[]][]) em[preset].push(...list);
    em.mist.push(...this.riverMist);
    const m4 = new THREE.Matrix4();
    const v = new THREE.Vector3();
    const seen = new Map<string, number>();
    for (const it of emberholdItems()) {
      const list = EMITTERS[it.model];
      const L = HOT_LIGHTS[it.model];
      if (!list && !L) continue;
      itemMatrix(it, m4);
      for (const e of list ?? []) {
        v.fromArray(e.at).applyMatrix4(m4);
        em[e.preset].push({ x: v.x, y: v.y, z: v.z, count: e.count, radius: e.radius !== undefined ? e.radius * it.scale : undefined });
      }
      if (L && (seen.get(it.model) ?? 0) < L.max) {
        seen.set(it.model, (seen.get(it.model) ?? 0) + 1);
        v.fromArray(L.at).applyMatrix4(m4);
        const light = new THREE.PointLight(L.color, L.intensity, L.distance, 1.7);
        light.position.copy(v);
        this.group.add(light);
        this.lights.push({ light, base: L.intensity, flicker: L.flicker, pulse: L.pulse });
      }
    }
    // Drifting dust in the village and along the trail; fireflies once the light goes golden.
    em.dust.push({ x: 0, y: 1, z: 6, count: 70, radius: 22, height: 5 });
    for (let s = 40; s < PATH_LENGTH; s += 28) {
      const p = pathAt(s);
      em.dust.push({ x: p.x, y: terrainHeight(p.x, p.z) + 0.6, z: p.z, count: 30, radius: 14, height: 4 });
    }
    const t = TIMES[this.time];
    if (t.night > 0.15) {
      const R = rng(99);
      for (let i = 0; i < 46; i++) {
        const p = pathAt(30 + R() * (PATH_LENGTH - 40));
        const side = R() > 0.5 ? 1 : -1;
        const x = p.x + p.tz * side * (8 + R() * 8);
        const z = p.z - p.tx * side * (8 + R() * 8);
        em.wisps.push({ x, y: terrainHeight(x, z) + 0.8, z, count: Math.round(10 * t.night), radius: 6, height: 2.2 });
      }
    }
    const density = this.quality === 'low' ? 0.35 : this.quality === 'medium' ? 0.7 : 1;
    for (const [preset, list] of Object.entries(em) as [ParticlePreset, Emitter[]][]) {
      if (!list.length) continue;
      const f = new ParticleField(preset, list, { density, pixelRatio: this.renderer.getPixelRatio() });
      this.group.add(f.points);
      this.fields.push(f);
    }
  }

  /** Grass clumps, kept off the trail, plazas, the quarry pit, the arena and anything placed. */
  private buildGrass(count: number): void {
    for (const g of [this.grass, this.deepGrass]) {
      if (!g) continue;
      this.group.remove(g);
      g.geometry.dispose();
      (g.material as THREE.Material).dispose();
    }
    this.deepGrass = null;
    if (this.grass) {
      this.grass = null;
    }
    if (count <= 0) return;
    const cell = 4;
    const grid = new Map<string, [number, number, number][]>();
    const add = (x: number, z: number, r: number) => {
      const k = `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
      let l = grid.get(k);
      if (!l) grid.set(k, (l = []));
      l.push([x, z, r]);
    };
    const free = (x: number, z: number) => {
      const cx = Math.floor(x / cell);
      const cz = Math.floor(z / cell);
      for (let i = -2; i <= 2; i++)
        for (let j = -2; j <= 2; j++) for (const p of grid.get(`${cx + i},${cz + j}`) ?? []) if (Math.hypot(p[0] - x, p[1] - z) < Math.max(0.4, p[2])) return false;
      return true;
    };
    for (const it of emberholdItems()) {
      if (BACKDROP.has(it.model)) continue;
      const r = CLEAR[it.model] !== undefined ? CLEAR[it.model] * it.scale : (gameModel(it.model)?.radius ?? 1) * it.scale * 0.85 + 1;
      add(it.x, it.z, Math.min(r, 8));
    }
    // A small clearing around each trail cache: half hidden among rocks, not buried in grass.
    for (const c of CONTAINERS) if (c.kind === 'cache') add(c.pos.x, c.pos.z, 1.6);
    const [V, , Q, F] = ZONES;
    const R = rng(1337 * 31 + 7);
    const rand = (a: number, b: number) => a + (b - a) * R();
    const tip = new THREE.Color('#a9b56a');
    const col = new THREE.Color();
    const slopeAt = (x: number, z: number) => Math.hypot(terrainHeight(x + 1, z) - terrainHeight(x - 1, z), terrainHeight(x, z + 1) - terrainHeight(x, z - 1)) / 2;
    const spots: GrassSpot[] = [];
    for (let i = 0; i < count * 12 && spots.length < count; i++) {
      const x = rand(-70, 100);
      const z = rand(-45, 280);
      const p = { x, z };
      const bs = basePlayableSdf(p);
      if (bs > 10 || (bs > -2 && branchSdfNear(p, 4) < 4)) continue;
      if (distToPath(p) < 2.4 + R() * 1.2) continue;
      if (Math.hypot(x - V.center.x, z - V.center.z) < 16 + R() * 4) continue;
      if (Math.hypot(x - Q.center.x, z - Q.center.z) < Q.radius - 3 || Math.hypot(x - F.center.x, z - F.center.z) < F.radius - 2) continue;
      if (fbm(x / 11, z / 11, 2, 55) < -0.45 + R() * 0.35) continue;
      if (!free(x, z) || slopeAt(x, z) > 0.55 || waterSdf(p) < 0.6) continue;
      groundColor(x, z, 0, col).lerp(tip, 0.15 + R() * 0.2);
      spots.push({ x, y: terrainHeight(x, z) - 0.03, z, yaw: R() * Math.PI * 2, s: rand(0.5, 0.95), h: R() * 0.5, color: `#${col.getHexString()}` });
    }
    // The Deepwood's undergrowth, as in the workshop (the Rift and the Hollow have none). Its own mesh,
    // so it's only drawn near the Deepwood.
    const deep: GrassSpot[] = [];
    const share: Record<string, number> = { thornveil: 0.5, ashfall: 0, rimeglass: 0 };
    for (const b of BIOMES) {
      const want = Math.round(count * share[b.id]);
      const pts = [...b.path, ...b.zones.map((z) => z.center)];
      const [x0, x1] = [Math.min(...pts.map((p) => p.x)) - 25, Math.max(...pts.map((p) => p.x)) + 25];
      const [z0, z1] = [Math.min(...pts.map((p) => p.z)) - 25, Math.max(...pts.map((p) => p.z)) + 25];
      let made = 0;
      for (let i = 0; i < want * 14 && made < want; i++) {
        const x = rand(x0, x1);
        const z = rand(z0, z1);
        if (biomeSdf(b, x, z) > 4 || playableSdf({ x, z }) > 6) continue;
        let dp = Infinity;
        for (let k = 0; k < b.path.length - 1; k++) dp = Math.min(dp, distToSeg(x, z, b.path[k], b.path[k + 1]));
        if (dp < 2.4 || slopeAt(x, z) > 0.55 || waterSdf({ x, z }) < 0.6) continue;
        groundColor(x, z, 0, col).lerp(tip, 0.2 + R() * 0.3);
        deep.push({ x, y: terrainHeight(x, z) - 0.03, z, yaw: R() * Math.PI * 2, s: rand(0.8, 1.5), h: R() * 0.5, color: `#${col.getHexString()}` });
        made++;
      }
    }
    const make = (list: GrassSpot[]) => {
      const grass = createGrass(list, this.grassTime);
      // Light both sides of every blade like the ground it grows from (no dark back faces when
      // the third-person camera looks across the grass instead of down on it).
      const mat = grass.material as THREE.MeshStandardMaterial;
      const prev = mat.onBeforeCompile;
      mat.onBeforeCompile = (sh, r) => {
        prev.call(mat, sh, r);
        sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize( vNormal );');
      };
      mat.customProgramCacheKey = () => 'emberhold-grass';
      this.group.add(grass);
      return grass;
    };
    this.grass = make(spots);
    if (deep.length) this.deepGrass = make(deep);
  }

  /** Re-tune for a quality level: grass density, post-processing, hotspot lights. */
  setQuality(q: Quality): void {
    if (q === this.quality && (this.grass || q === 'low')) return;
    this.quality = q;
    this.applyQuality();
    this.freezeStatic();
  }

  private applyQuality(): void {
    const q = this.quality;
    this.buildGrass(q === 'high' ? 11000 : q === 'medium' ? 5000 : 0);
    // Fewer per-pixel lights on lower presets: the pool lights only the nearest lamps.
    this.lightPool?.setSize(poolSize(q));
    this.post?.dispose();
    this.post = null;
    if (q !== 'low') {
      const t = this.light();
      this.post = createPost(this.renderer, this.scene, this.camera, { samples: q === 'high' ? 4 : 0 });
      this.post.bloom.strength = t.bloom[0];
      this.post.bloom.radius = t.bloom[1];
      this.post.bloom.threshold = t.bloom[2];
      const g = this.post.grade.uniforms;
      g.uVignette.value = t.grade.vignette;
      g.uContrast.value = t.grade.contrast;
      g.uSaturation.value = t.grade.saturation;
      g.uWarmth.value = t.grade.warmth;
      g.uGrain.value = q === 'high' ? 0.03 : 0.02;
      this.post.setSize(this.width, this.height);
    }
    // Low quality: a shorter view with denser fog hides the reduced draw distance.
    if (!this.underground) this.fog.density = TIMES[this.time].fog[1] * (q === 'low' ? 1.8 : 1);
  }

  /**
   * Underground (the Foundry Depths): no sky, a dark warm fog, and the daylight turned down to a glimmer; the Depths bring
   * their own lamps. Off: back to the time of day.
   */
  setUnderground(on: boolean): void {
    if (on === this.underground) return;
    this.underground = on;
    const t = this.light();
    this.sky.visible = !on;
    this.scene.background = new THREE.Color(on ? '#0c0806' : t.horizon);
    this.hemi.intensity = on ? t.hemi[2] * 0.55 : t.hemi[2];
    this.hemi.color.set(on ? '#b08a6a' : t.hemi[0]);
    this.hemi.groundColor.set(on ? '#2a1a12' : t.hemi[1]);
    this.sun.intensity = on ? t.sun.intensity * 0.12 : t.sun.intensity;
    this.fog.color.set(on ? '#140c08' : t.fog[0]);
    this.fog.density = on ? 0.028 : TIMES[this.time].fog[1] * (this.quality === 'low' ? 1.8 : 1);
  }
  private underground = false;

  /**
   * Compile every shader the scene can need now, hidden things included (distant scenery, enemies far away, the Depths),
   * so none is compiled in the middle of play: a first sight of something used to stall a frame for 100-400 ms.
   */
  compileEverything(): void {
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((o) => {
      if (o.visible || (o as THREE.Light).isLight) return;
      hidden.push(o);
      o.visible = true;
    });
    // The programs are made now (in compile); only waiting for the driver to finish is asynchronous.
    void this.renderer.compileAsync(this.scene, this.camera).catch(() => undefined);
    for (const o of hidden) o.visible = false;
  }

  /**
   * What never moves stops being recomputed every frame (three.js otherwise updates every object's matrix each frame,
   * about a tenth of the frame): the terrain, scenery, the forge, the paths' props. Their visibility can still change.
   */
  private freezeStatic(): void {
    const moving = new Set<THREE.Object3D>([this.sky, this.sun, this.sun.target, this.hemi, this.containers.group, this.lightPool.group]);
    for (const c of this.group.children) {
      if (moving.has(c) || !c.matrixWorldAutoUpdate) continue;
      c.updateMatrixWorld(true);
      c.matrixWorldAutoUpdate = false;
    }
  }

  setSize(w: number, h: number): void {
    this.width = w;
    this.height = h;
    this.post?.setSize(w, h);
  }

  /** Per frame: animate fx and keep the sun's shadow box centred on `focus` (the player). */
  update(time: number, focus: THREE.Vector3): void {
    this.grassTime.value = time;
    windTime.value = time;
    this.sky.material.uniforms.uTime.value = time;
    this.sky.position.copy(this.camera.position);
    for (const f of this.fields) f.update(time);
    if (!this.underground) this.fog.color.copy(fogAt(focus.x, focus.z, this.baseFog, this.fogNow));
    // (Their lamps aren't switched: the light pool lights the ones near enough, and a lamp switched on here would light
    // on its own, changing how many lights there are and so rebuilding every lit shader.)
    if (this.frontierProps) for (const c of this.frontierProps.children) if (!(c as THREE.Light).isLight) c.visible = Math.hypot(c.position.x - focus.x, c.position.z - focus.z) < 90;
    // A chunk is 96 m across: keep those whose centre is within 125 m (anything nearer than ~55 m shows).
    for (const c of this.frontierChunks) c.mesh.visible = Math.hypot(c.x - focus.x, c.z - focus.z) < 125;
    if (this.deepGrass) this.deepGrass.visible = (biomeAt(focus.x, focus.z)?.biome.id ?? '') === 'thornveil';
    this.forge?.update(time);
    this.forge?.setInside(insideForge(focus.x, focus.z));
    for (const l of this.lights) {
      if (l.flicker) l.light.intensity = l.base * (0.85 + Math.sin(time * 13) * 0.06 + Math.sin(time * 7.3) * 0.08);
      if (l.pulse) l.light.intensity = l.base * (0.8 + Math.sin(time * 1.6) * 0.2);
    }
    this.lightPool.update(focus);
    // Snap to shadow texels so the shadows do not shimmer as the player moves.
    const texel = 96 / this.sun.shadow.mapSize.x;
    const sx = Math.round(focus.x / texel) * texel;
    const sz = Math.round(focus.z / texel) * texel;
    this.sun.target.position.set(sx, terrainHeight(sx, sz), sz);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 160);
  }

  render(time: number): void {
    // Count every pass of the frame in renderer.info (the perf overlay reads it after rendering).
    this.renderer.info.autoReset = false;
    this.renderer.info.reset();
    if (this.post) this.post.render(time);
    else this.renderer.render(this.scene, this.camera);
  }
}
