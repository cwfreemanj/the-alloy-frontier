import * as THREE from 'three';
import { fbm, smoothstep } from './noise';
import { ZONES, basePlayableSdf, distToPath, playableSdf } from './Layout';
import { FRONTIER_BIOMES, FRONTIER_TRAILS, FRONTIER_ZONES, branchSdfNear, distToPoly } from './frontierGeometry';
import { placeAt } from './places';
import { carveRivers, riverWalkSdf } from './rivers';

const village = ZONES[0];
const quarry = ZONES[2];
const foundry = ZONES[3];

/** The first slice's ground (before the three new paths), exactly as it was. */
/**
 * How high the hills stand `s` metres outside the playable area. They still rise steeply at its edge (3 m at the 4 m a
 * player can climb), but level off: 29 m at the far edge, where they stood 93 m (12 Dec 2026, the creative director:
 * the walls looked off-putting and closed in; less of them to draw, too).
 */
export function hillRise(s: number): number {
  return (Math.pow(s, 1.35) * 0.55) / (1 + s / 20);
}

export function baseTerrainHeight(x: number, z: number): number {
  const p = { x, z };
  let h = fbm(x / 55, z / 55, 3, 3) * 2.2 + fbm(x / 14, z / 14, 2, 9) * 0.45;
  // Path is smoother.
  const dp = distToPath(p);
  h *= 0.55 + 0.45 * smoothstep(1, 7, dp);
  // Gentle overall rise towards the foundry plateau.
  h += smoothstep(120, 230, z) * 3.5;
  // Village is flat.
  const dv = Math.hypot(x - village.center.x, z - village.center.z);
  h *= smoothstep(village.radius - 6, village.radius + 4, dv);
  // Quarry pit.
  const dq = Math.hypot(x - quarry.center.x, z - quarry.center.z);
  h -= 4.5 * (1 - smoothstep(6, quarry.radius - 4, dq));
  h += 2.2 * (smoothstep(quarry.radius - 6, quarry.radius, dq) - smoothstep(quarry.radius, quarry.radius + 8, dq));
  // Foundry plateau (flat arena floor).
  const df = Math.hypot(x - foundry.center.x, z - foundry.center.z);
  const plateau = 1 - smoothstep(foundry.radius - 10, foundry.radius - 2, df);
  h = h * (1 - plateau) + 4.2 * plateau;
  // Hills rise outside the playable area (natural boundary).
  const sd = basePlayableSdf(p);
  if (sd > 0) {
    const s = Math.min(sd, 45);
    h += hillRise(s) + fbm(x / 9, z / 9, 2, 21) * Math.min(1, s / 6) * 2.2;
  }
  return h;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Height drift along each new path (the Rimeglass pass climbs, the Rift and the Deepwood drop). */
function liftAt(p: { x: number; z: number }): number {
  let h = 0;
  for (const b of FRONTIER_BIOMES) {
    const q = distToPoly(p, b.path);
    const w = 1 - smoothstep(16, 46, q.d);
    if (w > 0) h += w * b.lift * q.s;
  }
  return h;
}

/**
 * Analytic terrain height. Used by rendering, movement, camera and AI alike.
 *
 * The first slice's ground, with the three new paths cut through the hills (Model Workshop
 * frontier.js `heightX`, unchanged): valleys along each path, a caldera bowl, ice hollows and a
 * sunken grove, terraces and mounds off the path, and side trails that ramp up (or down) to their
 * ledges. Inside the old playable area, and well away from the new valleys, it is exactly the old
 * ground (so nothing already placed moves). The river (rivers.ts) is cut into all of that.
 */
export function terrainHeight(x: number, z: number): number {
  // A place under the world (places.ts: the Foundry Depths, Wheal Orla's levels): a flat floor, in a region of its own.
  const place = placeAt({ x, z });
  if (place) return place.floor;
  return carveRivers(x, z, surfaceHeight(x, z));
}

/** The surface before the rivers are cut into it. */
export function surfaceHeight(x: number, z: number): number {
  const p = { x, z };
  const main = basePlayableSdf(p);
  if (main < -4) return baseTerrainHeight(x, z);
  const br = branchSdfNear(p, 60);
  if (br > 60) return baseTerrainHeight(x, z);
  let h = fbm(x / 55, z / 55, 3, 3) * 2.2 + fbm(x / 14, z / 14, 2, 9) * 0.45;
  let dp = distToPath(p);
  for (const b of FRONTIER_BIOMES) {
    dp = Math.min(dp, distToPoly(p, b.path).d);
    for (const t of b.trails) dp = Math.min(dp, distToPoly(p, t.full).d);
  }
  h *= 0.55 + 0.45 * smoothstep(1, 7, dp);
  const offPath = smoothstep(2.5, 7, dp);
  h += smoothstep(120, 230, z) * 3.5;
  const dv = Math.hypot(x - village.center.x, z - village.center.z);
  h *= smoothstep(village.radius - 6, village.radius + 4, dv);
  const dq = Math.hypot(x - quarry.center.x, z - quarry.center.z);
  h -= 4.5 * (1 - smoothstep(6, quarry.radius - 4, dq));
  h += 2.2 * (smoothstep(quarry.radius - 6, quarry.radius, dq) - smoothstep(quarry.radius, quarry.radius + 8, dq));
  const df = Math.hypot(x - foundry.center.x, z - foundry.center.z);
  const plateau = 1 - smoothstep(foundry.radius - 10, foundry.radius - 2, df);
  h = h * (1 - plateau) + 4.2 * plateau;
  // Biome floors: a caldera bowl, ice hollows, a sunken grove.
  for (const zz of FRONTIER_ZONES) {
    const d = Math.hypot(x - zz.center.x, z - zz.center.z);
    if (d > zz.radius + 10) continue;
    const inner = 1 - smoothstep(zz.radius * 0.2, zz.radius - 2, d);
    const rim = 1 - smoothstep(zz.radius - 6, zz.radius + 6, d);
    if (zz.biome === 'ashfall') {
      h -= inner * (zz.depth === 3 ? 3.2 : 1.2) - Math.max(0, fbm(x / 5, z / 5, 2, 31)) * 0.9 * inner;
      // Slag terraces: stepped shelves with short steep risers.
      const tq = fbm(x / 10, z / 10, 2, 61) * 2.6;
      h += rim * offPath * (Math.round(tq) * 0.85 + (tq - Math.round(tq)) * 0.2);
    }
    if (zz.biome === 'rimeglass') {
      h += inner * fbm(x / 7, z / 7, 2, 33) * 1.2 - inner * (zz.depth >= 2 ? 1.6 : 0);
      h += rim * offPath * Math.max(0, fbm(x / 6, z / 6, 2, 63)) * 2.4;
    }
    if (zz.biome === 'thornveil') {
      h -= inner * (zz.depth === 3 ? 2.2 : 0.6);
      h += rim * offPath * Math.abs(fbm(x / 8, z / 8, 2, 65)) * 1.8;
    }
  }
  h += liftAt(p);
  // Side trails ramp up (or down) to their ledge.
  for (const t of FRONTIER_TRAILS) {
    const de = Math.hypot(x - t.end.x, z - t.end.z);
    if (de > 60) continue;
    const q = distToPoly(p, t.full);
    const ramp = smoothstep(0.08, 0.92, q.s / q.len);
    const w = Math.max((1 - smoothstep(3.5, 9, q.d)) * ramp, 1 - smoothstep(t.r - 1, t.r + 5, de));
    h += w * t.rise;
  }
  // Hills rise from the playable ground: the first slice's, the new paths', and the river's valley (rivers.ts).
  const sd = Math.min(main, br, riverWalkSdf(p));
  if (sd > 0) {
    const s = Math.min(sd, 45);
    h += hillRise(s) + fbm(x / 9, z / 9, 2, 21) * Math.min(1, s / 6) * 2.2;
  }
  // The old ground stays exact inside its playable area and away from the new valleys.
  const k = Math.max(smoothstep(30, 60, br), 1 - smoothstep(-4, 3, main));
  return k > 0 ? lerp(h, baseTerrainHeight(x, z), k) : h;
}

export interface TerrainColors {
  grass: THREE.Color;
  grassDark: THREE.Color;
  dirt: THREE.Color;
  rock: THREE.Color;
  quarry: THREE.Color;
  basalt: THREE.Color;
  village: THREE.Color;
}

const C: TerrainColors = {
  grass: new THREE.Color('#3f4a2c'),
  grassDark: new THREE.Color('#2b3420'),
  dirt: new THREE.Color('#5b4935'),
  rock: new THREE.Color('#4b4a48'),
  quarry: new THREE.Color('#6d7378'),
  basalt: new THREE.Color('#2c2b2e'),
  village: new THREE.Color('#5a4c3c'),
};

export function buildTerrainMesh(): THREE.Mesh {
  const width = 240;
  const depth = 360;
  const cx = 10;
  const cz = 120;
  const geo = new THREE.PlaneGeometry(width, depth, 150, 225);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx;
    const z = pos.getZ(i) + cz;
    const y = terrainHeight(x, z);
    pos.setXYZ(i, x, y, z);
    const p = { x, z };
    const n = fbm(x / 6, z / 6, 2, 41) * 0.5 + 0.5;
    tmp.copy(C.grass).lerp(C.grassDark, n);
    const sd = playableSdf(p);
    if (sd > 0) tmp.lerp(C.rock, smoothstep(0, 14, sd) * 0.85);
    const dp = distToPath(p);
    tmp.lerp(C.dirt, (1 - smoothstep(1.6, 3.4, dp)) * 0.9);
    const dv = Math.hypot(x - village.center.x, z - village.center.z);
    tmp.lerp(C.village, (1 - smoothstep(14, 26, dv)) * 0.7);
    const dq = Math.hypot(x - quarry.center.x, z - quarry.center.z);
    tmp.lerp(C.quarry, (1 - smoothstep(quarry.radius - 8, quarry.radius + 2, dq)) * (0.65 + n * 0.25));
    const df = Math.hypot(x - foundry.center.x, z - foundry.center.z);
    tmp.lerp(C.basalt, (1 - smoothstep(foundry.radius - 6, foundry.radius + 3, df)) * 0.9);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}
