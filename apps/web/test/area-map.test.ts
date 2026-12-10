/**
 * The map of the area (docs/map.md): what turns the world's own data into the map, with no drawing. The map must show what
 * players can actually walk on and what blocks them, keep the hidden ways secret, and be the right way round.
 */
import { describe, expect, it } from 'vitest';
import { buildGameColliders } from '@alloy/frontier';
import {
  CONTAINERS,
  DEPTHS_ARRIVAL,
  DEPTHS_DOORS,
  HILL_REACH,
  MINE_LEVELS,
  NPCS,
  PLACE_REACH,
  POCKET_PLACES,
  POCKET_PORTALS,
  WORLD_BOUNDS,
  ZONES,
  inDeepWater,
  placeById,
  playableSdf,
  waterSdf,
  type Collider,
} from '@alloy/world';
import {
  WORLD_SAMPLER,
  arrowAngle,
  cellAt,
  cellColor,
  contours,
  fitView,
  isoSegments,
  mapAt,
  panBy,
  placeMapData,
  runAll,
  sampleGround,
  scaleBar,
  toScreen,
  toWorld,
  walkEdge,
  worldMapData,
  zoomAbout,
  type GroundGrid,
} from '../src/world/MapData';

const shapeKey = (c: Collider) => JSON.stringify(c, (_k, v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v));
const count = (list: readonly Collider[]) => {
  const m = new Map<string, number>();
  for (const c of list) m.set(shapeKey(c), (m.get(shapeKey(c)) ?? 0) + 1);
  return m;
};

/** A small piece of the world, sampled as the map samples it. */
function sample(minX: number, maxX: number, minZ: number, maxZ: number): GroundGrid {
  return runAll(sampleGround({ minX, maxX, minZ, maxZ }, 2, WORLD_SAMPLER));
}

describe('the map shows what blocks', () => {
  it('has every solid thing on the surface, exactly as the world builds its colliders', () => {
    // The surface (the places under the world are far west, x > 900).
    const world = buildGameColliders().near(10, 60, 420);
    const map = worldMapData().obstacles.map((o) => o.shape);
    expect(map.length).toBe(world.length);
    expect(count(map)).toEqual(count(world));
  });

  it('draws buildings, walls, trees and rocks as such, and the river as water', () => {
    const kinds = new Set(worldMapData().obstacles.map((o) => o.kind));
    for (const k of ['building', 'wall', 'gatehouse', 'cliff', 'tree', 'rock', 'deck', 'water', 'ruin']) expect(kinds).toContain(k);
    // The cottages, the chapterhouse and the forge are buildings; the palisade is a wall.
    const of = (model: string) => worldMapData().obstacles.filter((o) => o.model === model).map((o) => o.kind);
    expect(new Set(of('frontier_cottage'))).toEqual(new Set(['building']));
    expect(new Set(of('palisade'))).toEqual(new Set(['wall']));
    expect(of('forge_hall')).toContain('wall');
  });
});

describe('the ground players can walk on', () => {
  it('the whole walkable world fits inside the map', () => {
    // Round the map's edge, nobody can stand: everything walkable is inside it.
    const b = worldMapData().bounds;
    for (let t = 0; t <= 1; t += 0.01) {
      for (const p of [
        { x: b.minX + (b.maxX - b.minX) * t, z: b.minZ },
        { x: b.minX + (b.maxX - b.minX) * t, z: b.maxZ },
        { x: b.minX, z: b.minZ + (b.maxZ - b.minZ) * t },
        { x: b.maxX, z: b.minZ + (b.maxZ - b.minZ) * t },
      ])
        expect(playableSdf(p)).toBeGreaterThan(HILL_REACH);
    }
    expect(b).toEqual(WORLD_BOUNDS);
  });

  it('samples the height, the walkable area and the water of the world itself', () => {
    const g = sample(-40, 60, -50, 50);
    expect(g.cols).toBe(50);
    expect(g.rows).toBe(50);
    // The village square: walkable, dry. Far out on the hills south-east: not.
    const at = (x: number, z: number) => cellAt(g, Math.floor((x - g.bounds.minX) / 2), Math.floor((z - g.bounds.minZ) / 2));
    expect(g.walk[at(0, 0)]).toBeLessThan(0);
    expect(g.water[at(0, 0)]).toBe(0);
    expect(g.walk[at(-39, -49)]).toBeGreaterThan(HILL_REACH);
    // The river runs past the village's south-west, below the palisade (rivers.ts: knot 35.1, -17.9).
    expect(g.water[at(35.1, -17.9)]).toBeGreaterThan(0.5);
  });

  it('draws the edge of the walkable ground where the hills stop a player', () => {
    const g = sample(-80, 80, -60, 60);
    const edge = walkEdge(g);
    expect(edge.length).toBeGreaterThan(40);
    // Every piece of the edge is where Player.ts stops someone: playableSdf at HILL_REACH (within a cell's error).
    for (let n = 0; n < edge.length; n += 4) {
      const mid = { x: (edge[n] + edge[n + 2]) / 2, z: (edge[n + 1] + edge[n + 3]) / 2 };
      expect(Math.abs(playableSdf(mid) - HILL_REACH)).toBeLessThan(1.5);
    }
  });

  it('colours the walkable ground brighter than the hills past it', () => {
    const g = sample(-80, 80, -60, 60);
    const lum = (i: number, j: number) => {
      const c = [0, 0, 0];
      cellColor(g, i, j, c);
      return c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
    };
    let inside = 0;
    let outside = 0;
    let ni = 0;
    let no = 0;
    for (let j = 0; j < g.rows; j++)
      for (let i = 0; i < g.cols; i++) {
        const w = g.walk[cellAt(g, i, j)];
        if (w < 0) (inside += lum(i, j), ni++);
        else if (w > HILL_REACH + 8) (outside += lum(i, j), no++);
      }
    expect(ni).toBeGreaterThan(100);
    expect(no).toBeGreaterThan(100);
    expect(inside / ni).toBeGreaterThan((outside / no) * 1.3);
  });

  it('draws contour lines over the walkable ground only', () => {
    const g = sample(0, 80, 120, 220); // the Ironglass Quarry's pit
    const lines = contours(g, 1);
    expect(lines.size).toBeGreaterThan(3);
    for (const segs of lines.values())
      for (let n = 0; n < segs.length; n += 4) expect(playableSdf({ x: segs[n], z: segs[n + 1] })).toBeLessThan(HILL_REACH + 1 + 3);
  });
});

describe('lines through a field', () => {
  it('rings a cone at the height asked for', () => {
    const g = { bounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 }, cell: 1, cols: 40, rows: 40 };
    const field = new Float32Array(40 * 40);
    for (let j = 0; j < 40; j++) for (let i = 0; i < 40; i++) field[j * 40 + i] = 10 - Math.hypot(-20 + i + 0.5, -20 + j + 0.5);
    const segs = isoSegments(g, field, 0);
    expect(segs.length).toBeGreaterThan(40);
    for (let n = 0; n < segs.length; n += 2) expect(Math.abs(Math.hypot(segs[n], segs[n + 1]) - 10)).toBeLessThan(0.1);
  });
});

describe('water and crossings', () => {
  it('the deep middle is where nobody can wade, and the banks hold the water', () => {
    const [river] = worldMapData().rivers;
    expect(river.deep.length).toBeGreaterThan(0);
    for (const run of river.deep)
      for (let i = 0; i < run.left.length; i++) {
        // Just inside each edge of the deep middle: too deep to wade.
        const mid = { x: (run.left[i].x + run.right[i].x) / 2, z: (run.left[i].z + run.right[i].z) / 2 };
        const inner = (p: { x: number; z: number }) => ({ x: p.x + (mid.x - p.x) * 0.1, z: p.z + (mid.z - p.z) * 0.1 });
        expect(inDeepWater(inner(run.left[i]))).toBe(true);
        expect(inDeepWater(inner(run.right[i]))).toBe(true);
      }
    // The banks are the water's edge (within half a metre, on the inside of the tightest bend).
    for (const p of [...river.left, ...river.right]) expect(Math.abs(waterSdf(p))).toBeLessThan(0.5);
  });

  it('shows the bridge, the jetty and the ford', () => {
    const kinds = worldMapData().crossings.map((c) => c.kind).sort();
    expect(kinds).toEqual(['bridge', 'ford', 'jetty']);
    const ford = worldMapData().crossings.find((c) => c.kind === 'ford')!;
    expect(ford.stones.length).toBeGreaterThan(3);
  });
});

describe('names on the map', () => {
  it('uses the game’s own names for areas and people', () => {
    const labels = worldMapData().labels;
    for (const z of ZONES) expect(labels.some((l) => l.kind === 'zone' && l.text === z.name)).toBe(true);
    for (const n of Object.values(NPCS)) expect(labels.some((l) => l.kind === 'npc' && l.text === n.name && l.x === n.pos.x && l.z === n.pos.z)).toBe(true);
    // The ways down from the surface.
    expect(labels.filter((l) => l.kind === 'entrance').map((l) => l.text).sort()).toEqual(['The Foundry Depths', 'Wheal Orla']);
  });

  it('keeps the hidden ways and the caches secret', () => {
    const d = worldMapData();
    const names = POCKET_PLACES.map((p) => p.name);
    expect(names).toEqual(['The Hornito', 'The Moulin', 'The Hrofsele']);
    for (const l of d.labels) {
      for (const n of names) expect(`${l.text} ${l.sub ?? ''}`).not.toContain(n.replace(/^The /, ''));
      // Nothing marks a portal: the nearest names are of the ledges they stand at the back of, which anyone can see.
      for (const p of POCKET_PORTALS) {
        const d = Math.hypot(l.x - p.at.x, l.z - p.at.z);
        expect(d).toBeGreaterThan(PLACE_REACH + 1);
        if (d < 12) expect(l.kind).toBe('ledge');
      }
      // Nothing marks a cache or a chest.
      for (const c of CONTAINERS) expect(Math.hypot(l.x - c.pos.x, l.z - c.pos.z)).toBeGreaterThan(1);
    }
    // Standing at a portal is the world above; its cave's map is only for someone inside it.
    for (const p of POCKET_PORTALS) expect(mapAt(p.at).id).toBe('world');
    for (const pl of POCKET_PLACES) expect(mapAt(pl.arrival).id).toBe(pl.id);
  });
});

describe('places under the world', () => {
  it('in the Foundry Depths, the map is its rooms, doors and the way up', () => {
    const m = mapAt(DEPTHS_ARRIVAL);
    expect(m.id).toBe('depths');
    expect(m.title).toBe('The Foundry Depths');
    expect(m.rooms.map((r) => (r as { name?: string }).name)).toEqual(['The Stairs', 'The Charging Floor', 'The Bosh', 'The Pig Bed']);
    expect(m.doors).toEqual(DEPTHS_DOORS);
    expect(m.labels.some((l) => l.kind === 'way' && l.text === 'Way up')).toBe(true);
    expect(m.obstacles.length).toBeGreaterThan(5);
    expect(m.obstacles.every((o) => o.kind === 'wall')).toBe(true);
  });

  it('each level of Wheal Orla shows its winze down to the next', () => {
    for (const lv of MINE_LEVELS) {
      const m = placeMapData(lv);
      const below = MINE_LEVELS.find((p) => p.above === lv.id);
      const winze = m.labels.find((l) => l.text === 'Winze down');
      if (below) expect(winze && { x: winze.x, z: winze.z }).toEqual(below.wayDown);
      else expect(winze).toBeUndefined();
    }
    expect(placeMapData(placeById('fathom10')).labels.find((l) => l.kind === 'way' && l.text === 'Way up')?.sub).toBe('the Adit');
  });
});

describe('looking at the map', () => {
  const v = { scale: 2, cx: 0, cz: 0, w: 400, h: 300 };

  it('is north-up with +x on the left, as the camera sees the world (not mirrored)', () => {
    const o = toScreen(v, 0, 0);
    expect(toScreen(v, 10, 0).u).toBeLessThan(o.u); // +x: left
    expect(toScreen(v, 0, 10).v).toBeLessThan(o.v); // +z (north): up
    // Facing a yaw, the camera's right hand is (-cos, sin) (three.js: forward x up): on the map, the arrow's right side.
    for (const yaw of [0, 0.7, Math.PI / 2, 2.5, -1.2]) {
      const f = toScreen(v, Math.sin(yaw), Math.cos(yaw));
      const fwd = { u: f.u - o.u, v: f.v - o.v };
      // The arrow is drawn pointing up (0, -1), turned by arrowAngle.
      const a = arrowAngle(yaw);
      const arrow = { u: Math.sin(a), v: -Math.cos(a) };
      expect(arrow.u).toBeCloseTo(fwd.u / v.scale, 6);
      expect(arrow.v).toBeCloseTo(fwd.v / v.scale, 6);
      const r = toScreen(v, -Math.cos(yaw), Math.sin(yaw));
      // Screen right of the arrow: (−fwd.v, fwd.u) in canvas coordinates (y down).
      expect(r.u - o.u).toBeCloseTo(-fwd.v, 6);
      expect(r.v - o.v).toBeCloseTo(fwd.u, 6);
      // A mirrored map (+x on the right) would put the camera's right on the arrow's left: the test above would fail.
      const m = (x: number, z: number) => ({ u: v.w / 2 + x * v.scale, v: v.h / 2 - z * v.scale });
      const fm = { u: m(Math.sin(yaw), Math.cos(yaw)).u - o.u, v: m(Math.sin(yaw), Math.cos(yaw)).v - o.v };
      const rm = { u: m(-Math.cos(yaw), Math.sin(yaw)).u - o.u, v: m(-Math.cos(yaw), Math.sin(yaw)).v - o.v };
      expect(rm.u).toBeCloseTo(fm.v, 6);
      expect(rm.v).toBeCloseTo(-fm.u, 6);
    }
  });

  it('finds the world point under the cursor, zooms about it and fits the whole map', () => {
    const p = toWorld(v, 123, 45);
    const s = toScreen(v, p.x, p.z);
    expect(s.u).toBeCloseTo(123, 9);
    expect(s.v).toBeCloseTo(45, 9);
    const z = zoomAbout(v, 123, 45, 2.5, 0.5, 10);
    expect(z.scale).toBe(5);
    const s2 = toScreen(z, p.x, p.z);
    expect(s2.u).toBeCloseTo(123, 9);
    expect(s2.v).toBeCloseTo(45, 9);
    expect(zoomAbout(v, 0, 0, 100, 0.5, 10).scale).toBe(10);
    const b = worldMapData().bounds;
    const f = fitView(b, 1100, 750);
    for (const [x, zz] of [[b.minX, b.minZ], [b.maxX, b.maxZ]]) {
      const q = toScreen(f, x, zz);
      expect(q.u).toBeGreaterThanOrEqual(0);
      expect(q.u).toBeLessThanOrEqual(1100);
      expect(q.v).toBeGreaterThanOrEqual(0);
      expect(q.v).toBeLessThanOrEqual(750);
    }
    // A drag moves the map with the mouse, and never off its rectangle.
    const dragged = panBy(f, 50, 0, b);
    expect(toScreen(dragged, 0, 0).u - toScreen(f, 0, 0).u).toBeCloseTo(50, 9);
    expect(panBy(f, 1e6, 1e6, b).cx).toBe(b.maxX);
  });

  it('picks a round length for the scale bar', () => {
    expect(scaleBar(1.5).metres).toBe(50);
    expect(scaleBar(5).metres).toBe(20);
    expect(scaleBar(0.3).metres).toBe(250);
  });

  it('samples a little at a time', () => {
    // 15 cells, 5 at a go: three steps for the heights, three for the colours.
    const gen = sampleGround({ minX: 0, maxX: 10, minZ: 0, maxZ: 6 }, 2, WORLD_SAMPLER, 5);
    const seen: number[] = [];
    for (;;) {
      const r = gen.next();
      if (r.done) {
        expect(r.value.cols * r.value.rows).toBe(15);
        break;
      }
      seen.push(r.value);
    }
    expect(seen.length).toBe(6);
    expect(seen.every((p, i) => i === 0 || p > seen[i - 1])).toBe(true);
    expect(seen[seen.length - 1]).toBe(1);
  });
});
