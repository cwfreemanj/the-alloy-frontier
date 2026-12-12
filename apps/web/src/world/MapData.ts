/**
 * The map of the area (M) and the small map in the corner, as data (docs/map.md). Everything here comes from the world's
 * own shared definitions (@alloy/world, @alloy/frontier): the ground's height and colour, where players can walk, the
 * river, what blocks (the very shapes the colliders are made of), the roads, the areas and the ways into places. So the
 * map stays true when the world changes. Nothing here draws (ui/mapPaint.ts does); it is all tested (test/area-map.test.ts).
 *
 * The map is drawn north-up (+z: from Emberhold toward the Dormant Foundry) with +x to the LEFT. That is the world seen
 * from above, not mirrored: facing +z, the camera shows +x on its left, so the map agrees with what players see. +x is
 * west (packages/world/src/Layout.ts), so it reads as any map does: facing the Foundry, the West gate is on your left.
 *
 * Secrets stay secret: the hidden ways' portals and caves (places.ts) and anything else meant to be found (the caches off
 * the trail, the paths' chests) are never on the world map. A hidden way's own map shows only to someone standing in it.
 */
import * as THREE from 'three';
import type { Vec2 } from '@alloy/game-rules';
import { ENEMIES } from '@alloy/game-rules';
import {
  BASE_ZONES,
  CONTRACT_BOARD,
  ColliderWorld,
  DEPTHS_DOORS,
  FORGE_ANVIL,
  FRONTIER_BIOMES,
  FRONTIER_TRAILS,
  FRONTIER_ZONES,
  HILL_REACH,
  MINE_LEVELS,
  NPCS,
  PATH,
  PLACES,
  POCKET_PLACES,
  RESOURCE_NODES,
  RIVERS,
  RIVER_CROSSINGS,
  TRAINING_POST,
  WORLD_BOUNDS,
  addRiverColliders,
  crossingAxes,
  emberholdItems,
  forgeToWorld,
  fordStones,
  inDeepWater,
  itemColliders,
  placedColliders,
  mouthColliders,
  placeAt,
  playableSdf,
  riverAt,
  riverSamples,
  terrainHeight,
  waterDepth,
  type Collider,
  type EmberholdModel,
  type Place,
  type PlaceRect,
  type RiverCrossing,
} from '@alloy/world';
import { FRONTIER_NODES, FRONTIER_POOLS, FRONTIER_SCENERY, addFrontierColliders, frontierSceneryColliders } from '@alloy/frontier';
import { groundColor } from './EmberholdTerrain';

export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------- the ground, sampled

/** Metres between the ground's samples. Colour and relief are smooth at this size; walls, water and roads are drawn sharp. */
export const MAP_CELL = 2;

/** What the ground is at a point: the shared world's own functions, or simple ones in tests. */
export interface GroundSampler {
  height(x: number, z: number): number;
  /** Signed distance from the walkable area (negative inside): `playableSdf`. */
  walk(x: number, z: number): number;
  /** How deep the water is (0 where dry). */
  water(x: number, z: number): number;
  /** The ground's colour, sRGB 0..1, for a slope (0 flat .. 1 a cliff), into `out`. */
  color(x: number, z: number, slope: number, out: [number, number, number]): void;
}

/** The ground of a rectangle, one sample in the middle of each cell: cell (i, j) is at x = minX + (i + 0.5) * cell, z likewise. */
export interface GroundGrid {
  bounds: Bounds;
  cell: number;
  cols: number;
  rows: number;
  height: Float32Array;
  walk: Float32Array;
  water: Float32Array;
  /** sRGB 0..255, three per cell. */
  rgb: Uint8ClampedArray;
}

const tmpColor = new THREE.Color();
const tmpRgb = { r: 0, g: 0, b: 0 };

/** The world as the game has it: the same height, walkable area, water and ground colour the 3D world is built from. */
export const WORLD_SAMPLER: GroundSampler = {
  height: terrainHeight,
  walk: (x, z) => playableSdf({ x, z }),
  water: (x, z) => {
    const h = riverAt({ x, z });
    return h ? waterDepth(h) : 0;
  },
  color: (x, z, slope, out) => {
    groundColor(x, z, slope, tmpColor).getRGB(tmpRgb, THREE.SRGBColorSpace);
    out[0] = tmpRgb.r;
    out[1] = tmpRgb.g;
    out[2] = tmpRgb.b;
  },
};

/** The steepness the 3D ground's colour uses (1 - the normal's y squared), from the height's gradient. */
export const slopeOf = (gx: number, gz: number): number => {
  const g2 = gx * gx + gz * gz;
  return g2 / (1 + g2);
};

/** Index of cell (i, j). */
export const cellAt = (g: { cols: number }, i: number, j: number): number => j * g.cols + i;

/** The height's gradient at a cell (metres per metre, along +x and +z). */
export function gradientAt(g: GroundGrid, i: number, j: number): [number, number] {
  const il = Math.max(0, i - 1);
  const ir = Math.min(g.cols - 1, i + 1);
  const jd = Math.max(0, j - 1);
  const ju = Math.min(g.rows - 1, j + 1);
  const h = g.height;
  const gx = ir > il ? (h[cellAt(g, ir, j)] - h[cellAt(g, il, j)]) / ((ir - il) * g.cell) : 0;
  const gz = ju > jd ? (h[cellAt(g, i, ju)] - h[cellAt(g, i, jd)]) / ((ju - jd) * g.cell) : 0;
  return [gx, gz];
}

/** Cells sampled between yields: about a millisecond's work on a development laptop. */
export const SAMPLE_STEP = 64;

/**
 * Sample the ground of a rectangle, a few cells at a time: it yields how far along it is (0..1) so the browser can do it
 * in spare moments (AreaMaps), and returns the grid. Heights, the walkable area and water first; then colours, which
 * need the slope.
 */
export function* sampleGround(bounds: Bounds, cell: number, s: GroundSampler, step = SAMPLE_STEP): Generator<number, GroundGrid, void> {
  const cols = Math.max(1, Math.round((bounds.maxX - bounds.minX) / cell));
  const rows = Math.max(1, Math.round((bounds.maxZ - bounds.minZ) / cell));
  const n = cols * rows;
  const g: GroundGrid = { bounds, cell, cols, rows, height: new Float32Array(n), walk: new Float32Array(n), water: new Float32Array(n), rgb: new Uint8ClampedArray(n * 3) };
  for (let k = 0; k < n; k++) {
    const x = bounds.minX + ((k % cols) + 0.5) * cell;
    const z = bounds.minZ + (Math.floor(k / cols) + 0.5) * cell;
    g.height[k] = s.height(x, z);
    g.walk[k] = s.walk(x, z);
    g.water[k] = s.water(x, z);
    if ((k + 1) % step === 0 || k === n - 1) yield (k + 1) / (n * 2);
  }
  const c: [number, number, number] = [0, 0, 0];
  for (let k = 0; k < n; k++) {
    const i = k % cols;
    const j = Math.floor(k / cols);
    const [gx, gz] = gradientAt(g, i, j);
    s.color(bounds.minX + (i + 0.5) * cell, bounds.minZ + (j + 0.5) * cell, slopeOf(gx, gz), c);
    g.rgb[k * 3] = c[0] * 255;
    g.rgb[k * 3 + 1] = c[1] * 255;
    g.rgb[k * 3 + 2] = c[2] * 255;
    if ((k + 1) % step === 0 || k === n - 1) yield 0.5 + (k + 1) / (n * 2);
  }
  return g;
}

/** Run a generator to its end (the tests, and the map when it's wanted at once). */
export function runAll<T>(gen: Generator<unknown, T, void>): T {
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
  }
}

/** The page's background, where the map fades out far from anywhere players can go. */
export const MAP_BACKGROUND: readonly [number, number, number] = [21, 22, 26];

/**
 * A cell's colour on the map (sRGB 0..255, into `out`): the ground's own colour, a little brighter than in the 3D world's
 * fog and shade, lit from the map's upper left (+x, +z) so its relief shows. Past where players can walk it greys and
 * darkens, and far beyond it fades into the background.
 */
export function cellColor(g: GroundGrid, i: number, j: number, out: number[]): void {
  const k = cellAt(g, i, j);
  const [gx, gz] = gradientAt(g, i, j);
  // Relief a little exaggerated; light from (+x, up, +z), 45 degrees up.
  const ex = 1.7;
  const nx = -gx * ex;
  const nz = -gz * ex;
  const lambert = (nx * 0.5 + 0.7071 + nz * 0.5) / Math.hypot(nx, 1, nz);
  const light = lambert / 0.7071;
  const past = smoothstep(HILL_REACH, HILL_REACH + 6, g.walk[k]);
  const far = smoothstep(16, 60, g.walk[k]);
  // Dark ground lifted more than light (snow stays snow, not glare).
  const lift = (c: number) => 255 * Math.pow(c / 255, 0.8);
  let r = lift(g.rgb[k * 3]);
  let gg = lift(g.rgb[k * 3 + 1]);
  let b = lift(g.rgb[k * 3 + 2]);
  // Past the edge: greyer and darker, and calmer (the hills are only the frame).
  const grey = r * 0.3 + gg * 0.59 + b * 0.11;
  const dim = 1 - 0.5 * past;
  r = lerp(r, grey, 0.65 * past) * dim;
  gg = lerp(gg, grey, 0.65 * past) * dim;
  b = lerp(b, grey * 1.04, 0.65 * past) * dim;
  // Shade: darker away from the light; toward it, a share of the way to white.
  const relief = 1 - 0.35 * past;
  const down = Math.min(0, light - 1) * relief;
  const up = Math.max(0, light - 1) * relief;
  const shade = (c: number) => {
    const d = c * clamp(1 + down, 0.3, 1);
    return d + (255 - d) * Math.min(0.5, up * 0.42);
  };
  // Into the background far from anywhere walkable, and at the map's own border (so it has no visible edge).
  const border = Math.min(i, g.cols - 1 - i, j, g.rows - 1 - j) * g.cell;
  const fade = Math.max(far * 0.88, 1 - smoothstep(0, 24, border));
  out[0] = clamp(lerp(shade(r), MAP_BACKGROUND[0], fade), 0, 255);
  out[1] = clamp(lerp(shade(gg), MAP_BACKGROUND[1], fade), 0, 255);
  out[2] = clamp(lerp(shade(b), MAP_BACKGROUND[2], fade), 0, 255);
}

// ---------------------------------------------------------------- lines through a field

/**
 * Where a field crosses a level, as line segments (marching squares over the cell centres): flat [x1, z1, x2, z2, ...] in
 * world metres. `keep(i, j)` leaves out squares (the contours stop where players can't go).
 */
export function isoSegments(g: Pick<GroundGrid, 'bounds' | 'cell' | 'cols' | 'rows'>, field: ArrayLike<number>, level: number, keep?: (i: number, j: number) => boolean): number[] {
  const out: number[] = [];
  const X = (i: number) => g.bounds.minX + (i + 0.5) * g.cell;
  const Z = (j: number) => g.bounds.minZ + (j + 0.5) * g.cell;
  for (let j = 0; j < g.rows - 1; j++)
    for (let i = 0; i < g.cols - 1; i++) {
      if (keep && !keep(i, j)) continue;
      const a = field[j * g.cols + i];
      const b = field[j * g.cols + i + 1];
      const c = field[(j + 1) * g.cols + i + 1];
      const d = field[(j + 1) * g.cols + i];
      const idx = (a > level ? 1 : 0) | (b > level ? 2 : 0) | (c > level ? 4 : 0) | (d > level ? 8 : 0);
      if (idx === 0 || idx === 15) continue;
      // Edge points: bottom (a-b), right (b-c), top (d-c), left (a-d).
      const t = (p: number, q: number) => (p === q ? 0.5 : (level - p) / (q - p));
      const bottom = () => [X(i) + t(a, b) * g.cell, Z(j)];
      const right = () => [X(i + 1), Z(j) + t(b, c) * g.cell];
      const top = () => [X(i) + t(d, c) * g.cell, Z(j + 1)];
      const left = () => [X(i), Z(j) + t(a, d) * g.cell];
      const seg = (p: number[], q: number[]) => out.push(p[0], p[1], q[0], q[1]);
      const centreHigh = (a + b + c + d) / 4 > level;
      switch (idx) {
        case 1:
        case 14:
          seg(left(), bottom());
          break;
        case 2:
        case 13:
          seg(bottom(), right());
          break;
        case 3:
        case 12:
          seg(left(), right());
          break;
        case 4:
        case 11:
          seg(right(), top());
          break;
        case 6:
        case 9:
          seg(bottom(), top());
          break;
        case 7:
        case 8:
          seg(left(), top());
          break;
        case 5:
          if (centreHigh) (seg(left(), top()), seg(bottom(), right()));
          else (seg(left(), bottom()), seg(right(), top()));
          break;
        case 10:
          if (centreHigh) (seg(left(), bottom()), seg(right(), top()));
          else (seg(left(), top()), seg(bottom(), right()));
          break;
      }
    }
  return out;
}

/** The edge of the ground players can walk on: where the hills stop them (`HILL_REACH` past the playable area's edge). */
export const walkEdge = (g: GroundGrid): number[] => isoSegments(g, g.walk, HILL_REACH);

/** Contour lines every `step` metres of height over the walkable ground (and just past it), a height at a time. */
export function* contourLines(g: GroundGrid, step = 1): Generator<[number, number[]], void, void> {
  let lo = Infinity;
  let hi = -Infinity;
  for (let k = 0; k < g.height.length; k++)
    if (g.walk[k] <= HILL_REACH + 1) {
      lo = Math.min(lo, g.height[k]);
      hi = Math.max(hi, g.height[k]);
    }
  if (!Number.isFinite(lo)) return;
  const near = (i: number, j: number) => g.walk[cellAt(g, i, j)] <= HILL_REACH + 1 && g.walk[cellAt(g, i + 1, j + 1)] <= HILL_REACH + 1;
  for (let lv = Math.ceil(lo / step) * step; lv <= hi; lv += step) {
    const segs = isoSegments(g, g.height, lv, near);
    if (segs.length) yield [Math.round(lv * 100) / 100, segs];
  }
}

/** All the contour lines, keyed by height. */
export const contours = (g: GroundGrid, step = 1): Map<number, number[]> => new Map(contourLines(g, step));

// ---------------------------------------------------------------- what blocks, and what's built

/**
 * How the map draws something that blocks. `water` (the river's deep middle, drawn as water), `pool` (drawn as the pool)
 * and `overhead` (a loft or a roof: walked under) are listed so that everything solid is accounted for, but not drawn as
 * obstacles.
 */
export type ObstacleKind =
  | 'building'
  | 'wall'
  | 'gatehouse'
  | 'cliff'
  | 'structure'
  | 'tree'
  | 'rock'
  | 'crystal'
  | 'post'
  | 'prop'
  | 'ruin'
  | 'deck'
  | 'rail'
  | 'stone'
  | 'pool'
  | 'water'
  | 'overhead';

export interface Obstacle {
  kind: ObstacleKind;
  shape: Collider;
  /** The baked scene's model it belongs to, when it is one. */
  model?: string;
}

/** What each model of the first area is, on the map. */
const MODEL_KIND: Partial<Record<EmberholdModel, ObstacleKind>> = {
  forge_hall: 'building',
  frontier_cottage: 'building',
  order_chapterhouse: 'building',
  clocktower: 'building',
  steam_pumphouse: 'building',
  order_gatehouse: 'gatehouse',
  palisade: 'wall',
  cliff_wall: 'cliff',
  brass_well: 'structure',
  gear_sun_monument: 'structure',
  aether_beacon: 'structure',
  foundry_core: 'structure',
  gilded_birch: 'tree',
  ironwood_tree: 'tree',
  broadleaf_tree: 'tree',
  rock_cluster: 'rock',
  iron_ore_node: 'rock',
  ironglass_cluster: 'crystal',
  forge_anvil: 'prop',
  barrels_crates: 'prop',
  steam_pipes: 'prop',
  market_stall: 'prop',
  bench: 'prop',
  mine_cart: 'prop',
  fallen_log: 'prop',
  brazier: 'post',
  aether_lamp: 'post',
  order_banner: 'post',
  telegraph_pole: 'post',
  signpost: 'post',
  watchtower: 'post',
};

/** One collider of a baked item, as the map draws it. */
function itemKind(model: EmberholdModel, c: Collider): ObstacleKind {
  if (c.bottom !== undefined) return 'overhead';
  if (c.walk) return 'deck';
  const kind = MODEL_KIND[model] ?? 'prop';
  if (model === 'forge_hall') {
    // The walk-in forge: its walls (and chimney) stand tall; the hearth, trough, rack and bench inside are low.
    const base = terrainHeight(c.type === 'box' ? (c.minX + c.maxX) / 2 : c.x, c.type === 'box' ? (c.minZ + c.maxZ) / 2 : c.z);
    return c.top - base > 4 ? 'wall' : 'prop';
  }
  if (kind === 'building' && c.type === 'circle' && c.r < 0.4) return 'post';
  return kind;
}

/** A world that only records what is added to it (to see what a builder adds). */
class Recorder extends ColliderWorld {
  readonly got: Collider[] = [];
  override add(c: Collider): void {
    this.got.push(c);
  }
}

const key = (x: number, z: number) => `${x},${z}`;

/**
 * Everything solid on the surface, from the same sources and builders as the world's colliders (`buildGameColliders`):
 * the first area's baked scene, its quest trees, the river's decks, rails, stones and deep water, the three paths'
 * scenery, deposits, ruins and pools, and the rock round the adit's mouth. The test checks that it is exactly the world's.
 */
export function surfaceObstacles(): Obstacle[] {
  const out: Obstacle[] = [];
  for (const it of emberholdItems()) for (const c of placedColliders(it)) out.push({ kind: itemKind(it.model, c), shape: c, model: it.model });
  // The quest's hand-placed ironwood trees, as buildWorldColliders adds them.
  for (const n of RESOURCE_NODES) if (n.material === 'ironwood') for (const c of itemColliders({ model: 'ironwood_tree', x: n.pos.x, z: n.pos.z, y: 0, yaw: 0, scale: 1.15 })) out.push({ kind: 'tree', shape: c, model: 'ironwood_tree' });
  const river = new Recorder();
  addRiverColliders(river);
  for (const c of river.got) out.push({ kind: c.walk ? (c.type === 'circle' ? 'stone' : 'deck') : c.bottom !== undefined ? 'rail' : 'water', shape: c });
  // The new paths: what their builder adds, told apart by where it stands.
  // Every collider a piece of scenery adds (a rock's several circles), by where it stands.
  const scenery = new Map(FRONTIER_SCENERY.flatMap((it) => frontierSceneryColliders(it).flatMap((c) => (c.type === 'box' ? [] : [[key(c.x, c.z), it.model] as const]))));
  const nodes = new Map(FRONTIER_NODES.filter((n) => n.kind !== 'patch').map((n) => [key(n.pos.x, n.pos.z), n.kind]));
  const pools = new Set(FRONTIER_POOLS.map((p) => key(p.x, p.z)));
  const frontier = new Recorder();
  addFrontierColliders(frontier);
  for (const c of frontier.got) {
    const at = c.type === 'box' ? '' : key(c.x, c.z);
    const model = scenery.get(at);
    const node = nodes.get(at);
    const kind: ObstacleKind = model ? (MODEL_KIND[model] ?? 'tree') : node ? (node === 'tree' ? 'tree' : 'rock') : pools.has(at) ? 'pool' : 'ruin';
    out.push({ kind, shape: c, ...(model ? { model } : {}) });
  }
  for (const c of mouthColliders()) out.push({ kind: 'rock', shape: c });
  return out;
}

// ---------------------------------------------------------------- water and roads

export interface RiverShape {
  /** The water's two banks, upstream first (left of the flow, then right). */
  left: Vec2[];
  right: Vec2[];
  /** Runs of the deep middle that nobody can wade: each its two edges. */
  deep: Array<{ left: Vec2[]; right: Vec2[] }>;
  /** Where it comes down falls in its cleft (above the walkable banks): the middle line. */
  falls: Vec2[];
  /** The pool it ends in. */
  end: { x: number; z: number; r: number };
}

/** How far from the middle the water is deep there (0: wadeable all across), found with the shared `inDeepWater`. */
function deepHalf(x: number, z: number, nx: number, nz: number, w: number): number {
  if (!inDeepWater({ x, z })) return 0;
  let lo = 0;
  let hi = w;
  // To a centimetre or so.
  for (let n = 0; n < 9; n++) {
    const m = (lo + hi) / 2;
    if (inDeepWater({ x: x + nx * m, z: z + nz * m })) lo = m;
    else hi = m;
  }
  return lo;
}

/** The rivers as the map draws them, from their own samples. */
export function riverShapes(): RiverShape[] {
  return RIVERS.map((r) => {
    const S = riverSamples(r);
    const shape: RiverShape = { left: [], right: [], deep: [], falls: [], end: { x: S[S.length - 1].x, z: S[S.length - 1].z, r: S[S.length - 1].w } };
    let run: { left: Vec2[]; right: Vec2[] } | null = null;
    for (const q of S) {
      // Left of the flow is along (-tz, tx).
      const nx = -q.tz;
      const nz = q.tx;
      if (q.s < r.walkFrom) shape.falls.push({ x: q.x, z: q.z });
      shape.left.push({ x: q.x + nx * q.w, z: q.z + nz * q.w });
      shape.right.push({ x: q.x - nx * q.w, z: q.z - nz * q.w });
      const dl = deepHalf(q.x, q.z, nx, nz, q.w);
      const dr = deepHalf(q.x, q.z, -nx, -nz, q.w);
      if (dl > 0.05 && dr > 0.05) {
        if (!run) shape.deep.push((run = { left: [], right: [] }));
        run.left.push({ x: q.x + nx * dl, z: q.z + nz * dl });
        run.right.push({ x: q.x - nx * dr, z: q.z - nz * dr });
      } else run = null;
    }
    return shape;
  });
}

export interface Crossing {
  kind: RiverCrossing['kind'];
  /** The deck's four corners (a bridge or a jetty), or the stones of a ford. */
  deck: Vec2[];
  stones: Vec2[];
  x: number;
  z: number;
}

/** Bridges, jetties and fords, as the map draws them. */
export function crossings(): Crossing[] {
  return RIVER_CROSSINGS.map((c) => {
    const { ux, uz, vx, vz } = crossingAxes(c);
    const corner = (a: number, b: number): Vec2 => ({ x: c.x + ux * a * c.half + vx * b * c.width, z: c.z + uz * a * c.half + vz * b * c.width });
    return { kind: c.kind, x: c.x, z: c.z, deck: c.kind === 'ford' ? [] : [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], stones: c.kind === 'ford' ? fordStones(c) : [] };
  });
}

export interface Pool {
  x: number;
  z: number;
  r: number;
  /** Lava (the caldera and the gorge), ice (the Glacier Heart) or dark water (the Sunken Grove). */
  kind: 'lava' | 'ice' | 'water';
  color: string;
}

export const pools = (): Pool[] => FRONTIER_POOLS.map((p) => ({ x: p.x, z: p.z, r: p.r, color: p.color, kind: p.hot ? 'lava' : p.zone === 'glacier_heart' ? 'ice' : 'water' }));

export interface MapRoad {
  /** A road (the trail and the three paths) or a side trail up to a ledge. */
  kind: 'road' | 'trail';
  points: readonly Vec2[];
}

/** The roads the ground is trodden along: the trail north, the three paths out of the gates, and their side trails. */
export function roads(): MapRoad[] {
  return [{ kind: 'road', points: PATH }, ...FRONTIER_BIOMES.map((b): MapRoad => ({ kind: 'road', points: b.path })), ...FRONTIER_TRAILS.map((t): MapRoad => ({ kind: 'trail', points: t.full }))];
}

/** The walk-in forge's floor (under its roof), so the map shows it as a building you can enter. */
export const forgeFloor = (): Vec2[] => [forgeToWorld(-4.05, -3.6), forgeToWorld(4.05, -3.6), forgeToWorld(4.05, 3.5), forgeToWorld(-4.05, 3.5)];

// ---------------------------------------------------------------- names on the map

/**
 * What a label marks. Every name is one the game already uses (the areas', the ledges', the gates', the places', the
 * people's), or a plain word for orientation (Bridge, Way up).
 */
export type LabelKind = 'zone' | 'entrance' | 'gate' | 'npc' | 'ledge' | 'station' | 'crossing' | 'room' | 'way';

export interface MapLabel {
  kind: LabelKind;
  text: string;
  sub?: string;
  x: number;
  z: number;
}

/** Which labels win a crowded spot (lower first), and how close in (pixels a metre) a map must be before each shows. */
export const LABEL_RULES: Record<LabelKind, { priority: number; minScale: number }> = {
  zone: { priority: 1, minScale: 0 },
  room: { priority: 1, minScale: 0 },
  entrance: { priority: 2, minScale: 0 },
  way: { priority: 2, minScale: 0 },
  gate: { priority: 3, minScale: 1.6 },
  npc: { priority: 4, minScale: 2.4 },
  ledge: { priority: 5, minScale: 1.9 },
  station: { priority: 6, minScale: 3.2 },
  crossing: { priority: 7, minScale: 3.6 },
};

/** Where a gate in the palisade is (on its ring), or where its path leaves the village when it has no gate. */
function gateAt(b: (typeof FRONTIER_BIOMES)[number]): Vec2 {
  if (b.gateBearing === null) return { ...b.path[0] };
  const a = (b.gateBearing * Math.PI) / 180;
  return { x: Math.sin(a) * 31, z: Math.cos(a) * 31 };
}

const isPocket = (pl: Place): boolean => POCKET_PLACES.includes(pl);

/** The world's labels: its areas and their levels, the ledges, the gates, the ways down, the people, the stations. */
export function worldLabels(): MapLabel[] {
  const out: MapLabel[] = [];
  for (const z of BASE_ZONES) out.push({ kind: 'zone', text: z.name, sub: `Lv ${z.level}`, x: z.center.x, z: z.center.z });
  for (const z of FRONTIER_ZONES) out.push({ kind: 'zone', text: z.name, sub: `Lv ${z.level[0]}–${z.level[1]}`, x: z.center.x, z: z.center.z });
  // The ways down from the surface (the Foundry Depths, Wheal Orla): never a hidden way's.
  for (const pl of PLACES) if (pl.above === null && !isPocket(pl)) out.push({ kind: 'entrance', text: pl.name.split(':')[0], x: pl.wayDown.x, z: pl.wayDown.z });
  for (const b of FRONTIER_BIOMES) out.push({ kind: 'gate', text: b.gate, sub: b.name, ...gateAt(b) });
  for (const n of Object.values(NPCS)) out.push({ kind: 'npc', text: n.name, x: n.pos.x, z: n.pos.z });
  for (const t of FRONTIER_TRAILS) out.push({ kind: 'ledge', text: t.name, x: t.end.x, z: t.end.z });
  out.push({ kind: 'station', text: 'Forge', ...FORGE_ANVIL });
  out.push({ kind: 'station', text: 'Contract board', x: CONTRACT_BOARD.x, z: CONTRACT_BOARD.z });
  out.push({ kind: 'station', text: ENEMIES.dummy.name, ...TRAINING_POST });
  for (const c of RIVER_CROSSINGS) out.push({ kind: 'crossing', text: c.kind === 'bridge' ? 'Bridge' : c.kind === 'jetty' ? 'Jetty' : 'Ford', x: c.x, z: c.z });
  return out;
}

// ---------------------------------------------------------------- a whole map

export interface AreaMapData {
  /** 'world', or the place's id. */
  id: string;
  /** What the map is of (the panel's title says where you are in it). */
  title: string;
  /** The rectangle drawn. */
  bounds: Bounds;
  obstacles: Obstacle[];
  roads: MapRoad[];
  rivers: RiverShape[];
  crossings: Crossing[];
  pools: Pool[];
  /** Floors of buildings you can walk into. */
  halls: Vec2[][];
  /** A place's rooms and tunnels (its floor). */
  rooms: readonly PlaceRect[];
  /** Doors between rooms (the Depths'): shut until the room before is beaten. */
  doors: ReadonlyArray<{ id: string; z: number; minX: number; maxX: number }>;
  labels: MapLabel[];
}

let world: AreaMapData | null = null;

/** The world's map data, a part at a time (it yields between them, for AreaMaps), kept once made. */
export function* buildWorldMapData(): Generator<number, AreaMapData, void> {
  if (world) return world;
  const obstacles = surfaceObstacles();
  yield 0.5;
  const rivers = riverShapes();
  yield 0.9;
  world = { id: 'world', title: 'Emberhold', bounds: { ...WORLD_BOUNDS }, obstacles, roads: roads(), rivers, crossings: crossings(), pools: pools(), halls: [forgeFloor()], rooms: [], doors: [], labels: worldLabels() };
  return world;
}

/** The world above: everything players can walk on, from the Sunken Grove to the Dormant Foundry. */
export const worldMapData = (): AreaMapData => world ?? runAll(buildWorldMapData());

/** A level's name without the mine's: "the 10-Fathom Level" (as Mine.ts says it). */
const shortName = (p: Place): string => p.name.replace(/^Wheal Orla: /, '');

const placeMaps = new Map<string, AreaMapData>();
/** A place under the world (the Depths, a level of Wheal Orla, a hidden way): its rooms, walls, doors and ways. */
export function placeMapData(pl: Place): AreaMapData {
  let m = placeMaps.get(pl.id);
  if (m) return m;
  const pad = 6;
  const bounds = {
    minX: Math.min(...pl.rooms.map((r) => r.minX)) - pad,
    maxX: Math.max(...pl.rooms.map((r) => r.maxX)) + pad,
    minZ: Math.min(...pl.rooms.map((r) => r.minZ)) - pad,
    maxZ: Math.max(...pl.rooms.map((r) => r.maxZ)) + pad,
  };
  const labels: MapLabel[] = pl.rooms.map((r) => ({ kind: 'room', text: r.name, x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2 }));
  labels.push({ kind: 'way', text: isPocket(pl) ? 'Way out' : 'Way up', ...(pl.above ? { sub: shortName(PLACES.find((p) => p.id === pl.above)!) } : {}), x: pl.wayUp.x, z: pl.wayUp.z });
  for (const below of MINE_LEVELS) if (below.above === pl.id) labels.push({ kind: 'way', text: 'Winze down', sub: shortName(below), x: below.wayDown.x, z: below.wayDown.z });
  m = {
    id: pl.id,
    title: pl.name,
    bounds,
    obstacles: pl.walls().map((c): Obstacle => ({ kind: 'wall', shape: c })),
    roads: [],
    rivers: [],
    crossings: [],
    pools: [],
    halls: [],
    rooms: pl.rooms,
    doors: pl.id === 'depths' ? DEPTHS_DOORS : [],
    labels,
  };
  placeMaps.set(pl.id, m);
  return m;
}

/** The map for where someone stands: the place they're in, or the world above. */
export function mapAt(p: Vec2): AreaMapData {
  const pl = placeAt(p);
  return pl ? placeMapData(pl) : worldMapData();
}

// ---------------------------------------------------------------- looking at a map

/** A view of a map on a canvas w x h (pixels): `scale` pixels a metre, centred on world (cx, cz). */
export interface MapView {
  scale: number;
  cx: number;
  cz: number;
  w: number;
  h: number;
}

/** Where a world point is on the canvas (north up, +x to the left: see the top of this file). */
export function toScreen(v: MapView, x: number, z: number): { u: number; v: number } {
  return { u: v.w / 2 - (x - v.cx) * v.scale, v: v.h / 2 - (z - v.cz) * v.scale };
}

/** The world point under a canvas point. */
export function toWorld(v: MapView, u: number, vv: number): Vec2 {
  return { x: v.cx - (u - v.w / 2) / v.scale, z: v.cz - (vv - v.h / 2) / v.scale };
}

/** The whole of a rectangle in view, with a margin of `pad` pixels. */
export function fitView(b: Bounds, w: number, h: number, pad = 16): MapView {
  const scale = Math.min((w - pad * 2) / (b.maxX - b.minX), (h - pad * 2) / (b.maxZ - b.minZ));
  return { scale: Math.max(0.01, scale), cx: (b.minX + b.maxX) / 2, cz: (b.minZ + b.maxZ) / 2, w, h };
}

/** Zoom by `factor` about a canvas point (the point under it stays put), within [min, max] pixels a metre. */
export function zoomAbout(v: MapView, u: number, vv: number, factor: number, min: number, max: number): MapView {
  const scale = clamp(v.scale * factor, min, max);
  const at = toWorld(v, u, vv);
  // Keep `at` under (u, vv): u = w/2 - (at.x - cx) * scale.
  return { ...v, scale, cx: at.x + (u - v.w / 2) / scale, cz: at.z + (vv - v.h / 2) / scale };
}

/** Move the view by a drag of (du, dv) pixels, keeping its centre over the map's rectangle. */
export function panBy(v: MapView, du: number, dv: number, b: Bounds): MapView {
  return { ...v, cx: clamp(v.cx + du / v.scale, b.minX, b.maxX), cz: clamp(v.cz + dv / v.scale, b.minZ, b.maxZ) };
}

/** The canvas rotation that turns an arrow drawn pointing up to point the way a yaw faces (yaw 0 faces +z). */
export const arrowAngle = (yaw: number): number => -yaw;

/** A round length for a scale bar about `targetPx` long. */
export function scaleBar(scale: number, targetPx = 110): { metres: number; px: number } {
  const want = targetPx / scale;
  const steps = [5, 10, 20, 25, 50, 100, 200, 250, 500];
  const metres = steps.reduce((best, s) => (Math.abs(s - want) < Math.abs(best - want) ? s : best), steps[0]);
  return { metres, px: metres * scale };
}
