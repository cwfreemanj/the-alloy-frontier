/**
 * Drawing the map of the area (M) and the small map (docs/map.md), from MapData.ts. A map's ground and everything built
 * on it are drawn once into an image (`bakeMap`) and kept; each time the map is drawn only that image, the names and the
 * markers are put on top. So a frame of the small map is one image drawn and a few dots.
 *
 * The look (MAP_STYLE) is a first pass, the creative director's to restyle.
 */
import type { Vec2 } from '@alloy/game-rules';
import { HILL_REACH } from '@alloy/world';
import {
  LABEL_RULES,
  MAP_BACKGROUND,
  MAP_CELL,
  arrowAngle,
  cellAt,
  cellColor,
  contourLines,
  scaleBar,
  toScreen,
  walkEdge,
  type AreaMapData,
  type Bounds,
  type GroundGrid,
  type MapLabel,
  type MapView,
  type Obstacle,
} from '../world/MapData';

/** Pixels a metre in the kept image: sharp enough to zoom in on, and to draw the small map from. */
export const MAP_PX = 3;

/** A map drawn once: pixel (u, v) of the canvas is world ((bounds.maxX - u / k), (bounds.maxZ - v / k)). */
export interface MapImage {
  id: string;
  canvas: HTMLCanvasElement;
  bounds: Bounds;
  k: number;
  /** Around the ground players can walk on (what the whole-map view fits). */
  focus: Bounds;
}

export const MAP_STYLE = {
  background: `rgb(${MAP_BACKGROUND.join(',')})`,
  edge: 'rgba(14, 11, 8, 0.78)',
  edgeLight: 'rgba(255, 238, 200, 0.2)',
  contour: 'rgba(28, 20, 10, 0.17)',
  contourIndex: 'rgba(28, 20, 10, 0.36)',
  road: '#a48a5e',
  roadEdge: 'rgba(44, 32, 18, 0.7)',
  trail: '#92794f',
  water: '#4f8fab',
  waterEdge: '#24485a',
  deep: '#2d6583',
  falls: '#d8eef6',
  lava: '#ff6a1a',
  ice: '#bfe6f7',
  roof: '#9a6240',
  roofRidge: '#5e3922',
  slate: '#5f6c79',
  slateRidge: '#3a434d',
  outline: '#1c130c',
  wall: '#3b2a1a',
  stone: '#938c7f',
  cliff: '#3d3a36',
  cliffEdge: '#1a1917',
  tree: '#1b2614',
  canopy: 'rgba(26, 50, 20, 0.45)',
  rock: '#7b766d',
  rockEdge: '#2c2a27',
  crystal: '#6fd0e2',
  post: '#211d19',
  prop: '#735838',
  deck: '#a8845a',
  deckEdge: '#3f2f1c',
  rail: '#2d2318',
  ruin: '#958f84',
  hallFloor: 'rgba(120, 92, 62, 0.85)',
  rockFloor: '#2a2723',
  roomFloor: '#5a5146',
  roomEdge: '#c9a46a',
  doorShut: '#d24a3a',
  doorOpen: 'rgba(127, 210, 138, 0.85)',
  player: '#4fe3ff',
  party: '#8ad67a',
  objective: '#ff8a3d',
} as const;

const SLATE = new Set(['order_chapterhouse', 'clocktower', 'steam_pumphouse']);

/** A canvas, in a browser or not (tests don't draw). */
function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

// ---------------------------------------------------------------- shapes, in world metres

function pathOf(ctx: CanvasRenderingContext2D, pts: readonly Vec2[], close = false): void {
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.z) : ctx.lineTo(p.x, p.z)));
  if (close) ctx.closePath();
}

/** An obstacle's outline as the current path. */
function shapePath(ctx: CanvasRenderingContext2D, o: Obstacle, grow = 0): void {
  const c = o.shape;
  ctx.beginPath();
  if (c.type === 'circle') ctx.arc(c.x, c.z, c.r + grow, 0, Math.PI * 2);
  else if (c.type === 'box') ctx.rect(c.minX - grow, c.minZ - grow, c.maxX - c.minX + grow * 2, c.maxZ - c.minZ + grow * 2);
  else {
    // Local (lx, lz) to world: (x + cos*lx + sin*lz, z - sin*lx + cos*lz) (Colliders.ts).
    const at = (lx: number, lz: number): [number, number] => [c.x + c.cos * lx + c.sin * lz, c.z - c.sin * lx + c.cos * lz];
    const pts = [at(-c.hw - grow, -c.hd - grow), at(c.hw + grow, -c.hd - grow), at(c.hw + grow, c.hd + grow), at(-c.hw - grow, c.hd + grow)];
    ctx.moveTo(...pts[0]);
    for (const p of pts.slice(1)) ctx.lineTo(...p);
    ctx.closePath();
  }
}

/** The ridge of a roof: along its longer side. */
function ridge(ctx: CanvasRenderingContext2D, o: Obstacle): void {
  const c = o.shape;
  ctx.beginPath();
  if (c.type === 'box') {
    const cx = (c.minX + c.maxX) / 2;
    const cz = (c.minZ + c.maxZ) / 2;
    if (c.maxX - c.minX >= c.maxZ - c.minZ) (ctx.moveTo(c.minX + 0.4, cz), ctx.lineTo(c.maxX - 0.4, cz));
    else (ctx.moveTo(cx, c.minZ + 0.4), ctx.lineTo(cx, c.maxZ - 0.4));
  } else if (c.type === 'obb') {
    const along = c.hw >= c.hd;
    const half = (along ? c.hw : c.hd) - 0.4;
    const [lx, lz] = along ? [half, 0] : [0, half];
    ctx.moveTo(c.x - (c.cos * lx + c.sin * lz), c.z - (-c.sin * lx + c.cos * lz));
    ctx.lineTo(c.x + (c.cos * lx + c.sin * lz), c.z + (-c.sin * lx + c.cos * lz));
  }
}

/** Draw flat [x1, z1, x2, z2, ...] segments as one stroke. */
function strokeSegments(ctx: CanvasRenderingContext2D, segs: number[]): void {
  ctx.beginPath();
  for (let n = 0; n < segs.length; n += 4) {
    ctx.moveTo(segs[n], segs[n + 1]);
    ctx.lineTo(segs[n + 2], segs[n + 3]);
  }
  ctx.stroke();
}

// ---------------------------------------------------------------- the kept image

/** The ground, one pixel a cell, in the map's own colours (north up, +x to the left); it yields every few rows. */
function* groundRaster(g: GroundGrid): Generator<void, HTMLCanvasElement, void> {
  const c = makeCanvas(g.cols, g.rows);
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(g.cols, g.rows);
  const out = [0, 0, 0];
  for (let j = 0; j < g.rows; j++) {
    for (let i = 0; i < g.cols; i++) {
      cellColor(g, i, j, out);
      const p = ((g.rows - 1 - j) * g.cols + (g.cols - 1 - i)) * 4;
      img.data[p] = out[0];
      img.data[p + 1] = out[1];
      img.data[p + 2] = out[2];
      img.data[p + 3] = 255;
    }
    if (j % 24 === 23) yield;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** The rectangle round the walkable ground (and a margin). */
function walkBounds(g: GroundGrid, margin: number): Bounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let j = 0; j < g.rows; j++)
    for (let i = 0; i < g.cols; i++) {
      if (g.walk[cellAt(g, i, j)] > HILL_REACH) continue;
      const x = g.bounds.minX + (i + 0.5) * g.cell;
      const z = g.bounds.minZ + (j + 0.5) * g.cell;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
  if (!Number.isFinite(minX)) return { ...g.bounds };
  return { minX: Math.max(g.bounds.minX, minX - margin), maxX: Math.min(g.bounds.maxX, maxX + margin), minZ: Math.max(g.bounds.minZ, minZ - margin), maxZ: Math.min(g.bounds.maxZ, maxZ + margin) };
}

/** Draw order and look of what blocks: low and wide things first, so trunks and posts show on top. */
const DRAW_ORDER: Obstacle['kind'][] = ['cliff', 'rock', 'crystal', 'ruin', 'wall', 'gatehouse', 'building', 'structure', 'prop', 'deck', 'rail', 'stone', 'tree', 'post'];

function drawObstacles(ctx: CanvasRenderingContext2D, list: Obstacle[], k: number): void {
  const px = (n: number) => n / k;
  // Tree crowns first, under everything (they don't block; the trunk does).
  ctx.fillStyle = MAP_STYLE.canopy;
  for (const o of list) {
    if (o.kind !== 'tree' || o.shape.type !== 'circle') continue;
    ctx.beginPath();
    ctx.arc(o.shape.x, o.shape.z, Math.min(3.2, Math.max(1.4, o.shape.r * 5)), 0, Math.PI * 2);
    ctx.fill();
  }
  for (const kind of DRAW_ORDER)
    for (const o of list) {
      if (o.kind !== kind) continue;
      switch (kind) {
        case 'tree':
        case 'post': {
          if (o.shape.type !== 'circle') {
            shapePath(ctx, o);
            ctx.fillStyle = MAP_STYLE.post;
            ctx.fill();
            break;
          }
          ctx.fillStyle = kind === 'tree' ? MAP_STYLE.tree : MAP_STYLE.post;
          ctx.beginPath();
          ctx.arc(o.shape.x, o.shape.z, Math.max(o.shape.r, px(kind === 'tree' ? 1.4 : 1)), 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'building': {
          const slate = SLATE.has(o.model ?? '');
          shapePath(ctx, o);
          ctx.fillStyle = slate ? MAP_STYLE.slate : MAP_STYLE.roof;
          ctx.fill();
          ctx.lineWidth = px(1.4);
          ctx.strokeStyle = MAP_STYLE.outline;
          ctx.stroke();
          ridge(ctx, o);
          ctx.lineWidth = px(1.2);
          ctx.strokeStyle = slate ? MAP_STYLE.slateRidge : MAP_STYLE.roofRidge;
          ctx.stroke();
          break;
        }
        case 'wall':
        case 'gatehouse':
          shapePath(ctx, o, px(0.4));
          ctx.fillStyle = kind === 'wall' ? MAP_STYLE.wall : MAP_STYLE.stone;
          ctx.fill();
          ctx.lineWidth = px(1);
          ctx.strokeStyle = MAP_STYLE.outline;
          ctx.stroke();
          break;
        case 'cliff':
          shapePath(ctx, o);
          ctx.fillStyle = MAP_STYLE.cliff;
          ctx.fill();
          ctx.lineWidth = px(1.2);
          ctx.strokeStyle = MAP_STYLE.cliffEdge;
          ctx.stroke();
          break;
        case 'structure':
        case 'ruin':
          shapePath(ctx, o);
          ctx.fillStyle = kind === 'structure' ? MAP_STYLE.stone : MAP_STYLE.ruin;
          ctx.fill();
          ctx.lineWidth = px(1);
          ctx.strokeStyle = MAP_STYLE.outline;
          ctx.stroke();
          break;
        case 'rock':
        case 'crystal':
          shapePath(ctx, o);
          ctx.fillStyle = kind === 'rock' ? MAP_STYLE.rock : MAP_STYLE.crystal;
          ctx.fill();
          ctx.lineWidth = px(0.8);
          ctx.strokeStyle = MAP_STYLE.rockEdge;
          ctx.stroke();
          break;
        case 'prop':
          shapePath(ctx, o);
          ctx.fillStyle = MAP_STYLE.prop;
          ctx.fill();
          break;
        case 'deck':
        case 'stone':
          shapePath(ctx, o);
          ctx.fillStyle = kind === 'deck' ? MAP_STYLE.deck : MAP_STYLE.stone;
          ctx.fill();
          ctx.lineWidth = px(0.8);
          ctx.strokeStyle = MAP_STYLE.deckEdge;
          ctx.stroke();
          break;
        case 'rail':
          shapePath(ctx, o);
          ctx.fillStyle = MAP_STYLE.rail;
          ctx.fill();
          break;
        default:
          break;
      }
    }
}

/**
 * Draw a map once, a step at a time (it yields how far along it is, 0..1): the ground (from `grid`, or a place's rock and
 * floors), the contour lines and the edge of where players can walk, the roads, the water, and everything built.
 */
export function* bakeMap(data: AreaMapData, grid: GroundGrid | null, k = MAP_PX): Generator<number, MapImage, void> {
  const b = data.bounds;
  const canvas = makeCanvas((b.maxX - b.minX) * k, (b.maxZ - b.minZ) * k);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const world = () => ctx.setTransform(-k, 0, 0, -k, b.maxX * k, b.maxZ * k);
  const px = (n: number) => n / k;
  let focus: Bounds = { ...b };
  if (grid) {
    const raster = groundRaster(grid);
    let r = raster.next();
    for (; !r.done; r = raster.next()) yield 0.1;
    // A little blur, so the samples (MAP_CELL apart) don't show as squares where the hills are steep.
    ctx.filter = `blur(${(k * MAP_CELL * 0.35).toFixed(1)}px)`;
    ctx.drawImage(r.value, 0, 0, canvas.width, canvas.height);
    ctx.filter = 'none';
    focus = walkBounds(grid, 10);
    yield 0.25;
    world();
    ctx.lineCap = 'round';
    for (const [height, segs] of contourLines(grid, 1)) {
      const index = Math.round(height) % 5 === 0;
      ctx.lineWidth = px(index ? 1.1 : 0.8);
      ctx.strokeStyle = index ? MAP_STYLE.contourIndex : MAP_STYLE.contour;
      strokeSegments(ctx, segs);
      yield 0.35;
    }
    yield 0.45;
    // The edge of the walkable ground: a dark line with a light lip on the inside.
    const edge = walkEdge(grid);
    ctx.lineWidth = px(3.2);
    ctx.strokeStyle = MAP_STYLE.edgeLight;
    strokeSegments(ctx, edge);
    ctx.lineWidth = px(1.6);
    ctx.strokeStyle = MAP_STYLE.edge;
    strokeSegments(ctx, edge);
    yield 0.55;
  } else {
    world();
    ctx.fillStyle = MAP_STYLE.rockFloor;
    ctx.fillRect(b.minX, b.minZ, b.maxX - b.minX, b.maxZ - b.minZ);
    for (const r of data.rooms) {
      ctx.fillStyle = MAP_STYLE.roomFloor;
      ctx.fillRect(r.minX, r.minZ, r.maxX - r.minX, r.maxZ - r.minZ);
    }
  }
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Roads under everything else: an edge, then the trodden dirt.
  for (const pass of [0, 1])
    for (const r of data.roads) {
      pathOf(ctx, r.points);
      ctx.lineWidth = r.kind === 'road' ? (pass ? 2.6 : 3.6) : pass ? 1.6 : 2.4;
      ctx.strokeStyle = pass ? (r.kind === 'road' ? MAP_STYLE.road : MAP_STYLE.trail) : MAP_STYLE.roadEdge;
      if (r.kind === 'trail' && pass) ctx.setLineDash([2.2, 1.3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  // Water: the river's banks, its deep middle, the falls, the pool it ends in; the paths' pools.
  for (const r of data.rivers) {
    pathOf(ctx, [...r.left, ...[...r.right].reverse()], true);
    ctx.fillStyle = MAP_STYLE.water;
    ctx.fill();
    ctx.lineWidth = px(1.2);
    ctx.strokeStyle = MAP_STYLE.waterEdge;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(r.end.x, r.end.z, r.end.r, 0, Math.PI * 2);
    ctx.fillStyle = MAP_STYLE.water;
    ctx.fill();
    for (const d of r.deep) {
      pathOf(ctx, [...d.left, ...[...d.right].reverse()], true);
      ctx.fillStyle = MAP_STYLE.deep;
      ctx.fill();
    }
    if (r.falls.length > 1) {
      pathOf(ctx, r.falls);
      ctx.lineWidth = 1.2;
      ctx.setLineDash([0.8, 0.9]);
      ctx.strokeStyle = MAP_STYLE.falls;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  for (const p of data.pools) {
    ctx.beginPath();
    ctx.arc(p.x, p.z, p.r, 0, Math.PI * 2);
    ctx.fillStyle = p.kind === 'lava' ? MAP_STYLE.lava : p.kind === 'ice' ? MAP_STYLE.ice : p.color;
    ctx.fill();
    ctx.lineWidth = px(1.2);
    ctx.strokeStyle = p.kind === 'lava' ? '#5a1d08' : MAP_STYLE.waterEdge;
    ctx.stroke();
  }
  yield 0.7;
  // Bridges, the jetty and the ford's stones.
  for (const c of data.crossings) {
    if (c.deck.length) {
      pathOf(ctx, c.deck, true);
      ctx.fillStyle = MAP_STYLE.deck;
      ctx.fill();
      ctx.lineWidth = px(1);
      ctx.strokeStyle = MAP_STYLE.deckEdge;
      ctx.stroke();
    }
  }
  // Floors of the buildings you can walk into.
  for (const f of data.halls) {
    pathOf(ctx, f, true);
    ctx.fillStyle = MAP_STYLE.hallFloor;
    ctx.fill();
  }
  drawObstacles(ctx, data.obstacles, k);
  if (data.rooms.length) {
    // A place's rooms: a pale edge where the floor meets the wall.
    ctx.lineWidth = px(1.2);
    ctx.strokeStyle = MAP_STYLE.roomEdge;
    for (const r of data.rooms) ctx.strokeRect(r.minX, r.minZ, r.maxX - r.minX, r.maxZ - r.minZ);
    const pad = 3;
    focus = { minX: b.minX + pad, maxX: b.maxX - pad, minZ: b.minZ + pad, maxZ: b.maxZ - pad };
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return { id: data.id, canvas, bounds: b, k, focus };
}

// ---------------------------------------------------------------- drawing a map on screen

/** What moves on a map: the player, the way to go, the party, and doors that open. */
export interface MapOverlay {
  player: { x: number; z: number; yaw: number };
  objective: Vec2 | null;
  party: ReadonlyArray<{ name: string; x: number; z: number }>;
  /** The Depths' doors that are open (null: none to show). */
  doors: ReadonlySet<string> | null;
  /** Seconds, for the markers' pulse. */
  time: number;
}

/** Lay the kept image under a view (the canvas is in CSS pixels, w x h). */
export function drawImageInView(ctx: CanvasRenderingContext2D, img: MapImage, v: MapView): void {
  const s = v.scale / img.k;
  const o = toScreen(v, img.bounds.maxX, img.bounds.maxZ);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img.canvas, o.u, o.v, img.canvas.width * s, img.canvas.height * s);
}

function halo(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, width = 3.5): void {
  ctx.lineWidth = width;
  ctx.strokeStyle = 'rgba(8, 6, 4, 0.82)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

const LABEL_LOOK: Record<MapLabel['kind'], { font: string; color: string; upper?: boolean; spacing?: number }> = {
  zone: { font: '600 13px Georgia, "Palatino Linotype", serif', color: '#f3d49b', upper: true },
  room: { font: '600 12px Georgia, "Palatino Linotype", serif', color: '#f3d49b', upper: true },
  entrance: { font: '600 12.5px "Segoe UI", system-ui, sans-serif', color: '#ffb27a' },
  way: { font: '600 12.5px "Segoe UI", system-ui, sans-serif', color: '#7eeaff' },
  gate: { font: '600 11.5px "Segoe UI", system-ui, sans-serif', color: '#e6e1d8' },
  npc: { font: '600 12px "Segoe UI", system-ui, sans-serif', color: '#ffffff' },
  ledge: { font: 'italic 11.5px Georgia, "Palatino Linotype", serif', color: '#ddd3bf' },
  station: { font: '11.5px "Segoe UI", system-ui, sans-serif', color: '#e6e1d8' },
  crossing: { font: 'italic 11px "Segoe UI", system-ui, sans-serif', color: '#bfe0ee' },
};

/** A small mark under a name: a person, a way in, a way up or down, a station. */
function labelIcon(ctx: CanvasRenderingContext2D, l: MapLabel, u: number, v: number): number {
  ctx.lineWidth = 1.5;
  switch (l.kind) {
    case 'npc':
      ctx.beginPath();
      ctx.arc(u, v, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = '#f4efe6';
      ctx.fill();
      ctx.strokeStyle = '#1b130c';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(u, v, 1.6, 0, Math.PI * 2);
      ctx.fillStyle = MAP_STYLE.objective;
      ctx.fill();
      return 7;
    case 'entrance':
      // An arch: a way into the ground.
      ctx.beginPath();
      ctx.moveTo(u - 6, v + 5);
      ctx.lineTo(u - 6, v - 1);
      ctx.arc(u, v - 1, 6, Math.PI, 0);
      ctx.lineTo(u + 6, v + 5);
      ctx.closePath();
      ctx.fillStyle = '#120c08';
      ctx.fill();
      ctx.strokeStyle = '#ffb27a';
      ctx.stroke();
      return 9;
    case 'way':
      ctx.beginPath();
      ctx.arc(u, v, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#0d2a33';
      ctx.fill();
      ctx.strokeStyle = '#7eeaff';
      ctx.stroke();
      ctx.beginPath();
      if (l.text.startsWith('Winze')) (ctx.moveTo(u - 3, v - 1.5), ctx.lineTo(u, v + 2.5), ctx.lineTo(u + 3, v - 1.5));
      else (ctx.moveTo(u - 3, v + 1.5), ctx.lineTo(u, v - 2.5), ctx.lineTo(u + 3, v + 1.5));
      ctx.stroke();
      return 9;
    case 'station':
      ctx.beginPath();
      ctx.rect(u - 3, v - 3, 6, 6);
      ctx.fillStyle = '#e6e1d8';
      ctx.fill();
      ctx.strokeStyle = '#1b130c';
      ctx.stroke();
      return 6;
    default:
      return 0;
  }
}

/** Names on the map, the most important first; one that would cover another is left out (zoom in to see it). */
function drawLabels(ctx: CanvasRenderingContext2D, labels: readonly MapLabel[], v: MapView): void {
  const placed: Array<[number, number, number, number]> = [];
  const sorted = [...labels].sort((a, b) => LABEL_RULES[a.kind].priority - LABEL_RULES[b.kind].priority);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const l of sorted) {
    const rule = LABEL_RULES[l.kind];
    const { u, v: vv } = toScreen(v, l.x, l.z);
    if (u < -60 || vv < -30 || u > v.w + 60 || vv > v.h + 30) continue;
    const look = LABEL_LOOK[l.kind];
    const icon = l.kind === 'npc' || l.kind === 'entrance' || l.kind === 'way' || l.kind === 'station';
    // Too far out for this one's name: its mark only (people, ways in), or nothing.
    if (v.scale < rule.minScale) {
      if (icon && v.scale >= rule.minScale * 0.45) labelIcon(ctx, l, u, vv);
      continue;
    }
    const text = look.upper ? l.text.toUpperCase() : l.text;
    ctx.font = look.font;
    const tw = ctx.measureText(text).width;
    const sub = l.sub ?? '';
    const subFont = '10.5px "Cascadia Mono", Consolas, monospace';
    ctx.font = subFont;
    const sw = sub ? ctx.measureText(sub).width : 0;
    const w = Math.max(tw, sw) + 6;
    const hgt = 15 + (sub ? 12 : 0);
    // A mark's name goes below it, or above, right or left when that's taken; an area's name sits on its centre.
    const spots: Array<[number, number]> = icon
      ? [
          [u, vv + 14],
          [u, vv - 14 - (sub ? 12 : 0)],
          [u + 10 + w / 2, vv],
          [u - 10 - w / 2, vv],
        ]
      : [[u, vv]];
    const free = spots
      .map(([x, y]): [number, number, [number, number, number, number]] => [x, y, [x - w / 2, y - 8, x + w / 2, y - 8 + hgt]])
      .find(([, , box]) => !placed.some((p) => box[0] < p[2] && box[2] > p[0] && box[1] < p[3] && box[3] > p[1]));
    if (icon) {
      labelIcon(ctx, l, u, vv);
      placed.push([u - 7, vv - 7, u + 7, vv + 7]);
    }
    if (!free) continue;
    const [x, ty, box] = free;
    placed.push(box);
    ctx.font = look.font;
    if (look.upper) ctx.letterSpacing = '1.5px';
    halo(ctx, text, x, ty, look.color);
    ctx.letterSpacing = '0px';
    if (sub) {
      ctx.font = subFont;
      halo(ctx, sub, x, ty + 13, '#c9b48a', 3);
    }
  }
}

/** The Depths' doors: red while shut, green once open. */
function drawDoors(ctx: CanvasRenderingContext2D, data: AreaMapData, v: MapView, open: ReadonlySet<string> | null): void {
  for (const d of data.doors) {
    const a = toScreen(v, d.minX, d.z);
    const b = toScreen(v, d.maxX, d.z);
    const shut = !open?.has(d.id);
    ctx.lineWidth = Math.max(3, v.scale * 1.1);
    ctx.lineCap = 'butt';
    ctx.strokeStyle = shut ? MAP_STYLE.doorShut : MAP_STYLE.doorOpen;
    if (!shut) ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(a.u, a.v);
    ctx.lineTo(b.u, b.v);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/** The player: a dot with an arrow the way they face, and a ring that pulses so it's easy to find. */
export function drawPlayerMark(ctx: CanvasRenderingContext2D, u: number, v: number, yaw: number, time: number, size = 1): void {
  const pulse = (time % 1.6) / 1.6;
  ctx.beginPath();
  ctx.arc(u, v, (10 + pulse * 16) * size, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = `rgba(79, 227, 255, ${(1 - pulse) * 0.7})`;
  ctx.stroke();
  ctx.save();
  ctx.translate(u, v);
  ctx.rotate(arrowAngle(yaw));
  ctx.scale(size, size);
  ctx.beginPath();
  ctx.moveTo(0, -15);
  ctx.lineTo(7, -3);
  ctx.lineTo(-7, -3);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#06222a';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fillStyle = MAP_STYLE.player;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.restore();
}

/** North, at the top right; and a scale bar at the bottom left. */
function drawFurniture(ctx: CanvasRenderingContext2D, v: MapView): void {
  const x = v.w - 34;
  const y = 40;
  ctx.beginPath();
  ctx.arc(x, y, 17, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(14, 11, 9, 0.72)';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(201, 151, 79, 0.7)';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x, y - 13);
  ctx.lineTo(x + 5, y + 1);
  ctx.lineTo(x - 5, y + 1);
  ctx.closePath();
  ctx.fillStyle = MAP_STYLE.objective;
  ctx.fill();
  ctx.font = '600 11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  halo(ctx, 'N', x, y + 8, '#f3d49b', 3);
  const bar = scaleBar(v.scale);
  const bx = 18;
  const by = v.h - 22;
  ctx.fillStyle = 'rgba(14, 11, 9, 0.72)';
  ctx.fillRect(bx - 8, by - 18, bar.px + 16 + 34, 28);
  ctx.strokeStyle = '#e6e1d8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(bx, by - 5);
  ctx.lineTo(bx, by);
  ctx.lineTo(bx + bar.px, by);
  ctx.lineTo(bx + bar.px, by - 5);
  ctx.stroke();
  ctx.font = '11px "Cascadia Mono", Consolas, monospace';
  ctx.textAlign = 'left';
  halo(ctx, `${bar.metres} m`, bx + bar.px + 6, by - 3, '#e6e1d8', 3);
}

/**
 * Draw a map in a view: the kept image (or plain ground while it's still being drawn), doors, names, the way to go, the
 * party and the player. Returns where the player was drawn (canvas pixels).
 */
export function drawMap(ctx: CanvasRenderingContext2D, img: MapImage | null, data: AreaMapData, v: MapView, o: MapOverlay): { u: number; v: number } {
  ctx.fillStyle = MAP_STYLE.background;
  ctx.fillRect(0, 0, v.w, v.h);
  if (img) drawImageInView(ctx, img, v);
  drawDoors(ctx, data, v, o.doors);
  drawLabels(ctx, data.labels, v);
  if (o.objective) {
    const p = toScreen(v, o.objective.x, o.objective.z);
    const pulse = (o.time % 1.2) / 1.2;
    ctx.beginPath();
    ctx.arc(p.u, p.v, 8 + pulse * 10, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgba(255, 138, 61, ${(1 - pulse) * 0.8})`;
    ctx.stroke();
    ctx.save();
    ctx.translate(p.u, p.v);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = MAP_STYLE.objective;
    ctx.fillRect(-5.5, -5.5, 11, 11);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#1b0e05';
    ctx.strokeRect(-5.5, -5.5, 11, 11);
    ctx.restore();
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (const m of o.party) {
    const p = toScreen(v, m.x, m.z);
    ctx.beginPath();
    ctx.arc(p.u, p.v, 5, 0, Math.PI * 2);
    ctx.fillStyle = MAP_STYLE.party;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#0d1a0b';
    ctx.stroke();
    ctx.font = '600 11.5px "Segoe UI", system-ui, sans-serif';
    halo(ctx, m.name, p.u + 8, p.v, '#cdeec4', 3);
  }
  const me = toScreen(v, o.player.x, o.player.z);
  drawPlayerMark(ctx, me.u, me.v, o.player.yaw, o.time);
  drawFurniture(ctx, v);
  return me;
}

/**
 * The small map's ground: the kept image round the player, inside the small map's own frame (Hud.drawMinimap: rotated
 * with the camera, world metres from the player times `scale`).
 */
export function drawMinimapGround(ctx: CanvasRenderingContext2D, img: MapImage, px: number, pz: number, scale: number, radius: number): void {
  // Image pixel (iu, iv) is world (maxX - iu/k, maxZ - iv/k), which the frame puts at ((x - px) * scale, (z - pz) * scale).
  const s = scale / img.k;
  const reach = radius / scale + 4;
  const sx = Math.max(0, Math.floor((img.bounds.maxX - px - reach) * img.k));
  const sy = Math.max(0, Math.floor((img.bounds.maxZ - pz - reach) * img.k));
  const ex = Math.min(img.canvas.width, Math.ceil((img.bounds.maxX - px + reach) * img.k));
  const ey = Math.min(img.canvas.height, Math.ceil((img.bounds.maxZ - pz + reach) * img.k));
  if (ex <= sx || ey <= sy) return;
  ctx.save();
  ctx.translate((img.bounds.maxX - px) * scale, (img.bounds.maxZ - pz) * scale);
  ctx.scale(-s, -s);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img.canvas, sx, sy, ex - sx, ey - sy, sx, sy, ex - sx, ey - sy);
  ctx.restore();
}
