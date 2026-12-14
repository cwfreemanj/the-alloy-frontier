/** The painted Emberhold ground (Model Workshop terrain.js): game heights, ground colours, tiling detail. */
import * as THREE from 'three';
import { ZONES, basePlayableSdf, branchSdfNear, distToPath, distToPoly, distXZ, fbm, riverAt, smoothstep, terrainHeight } from '@alloy/world';
import { BIOMES, biomeAt } from '@alloy/frontier';
import { polishTerrain, type TerrainTextures } from './TerrainLook';

const village = ZONES[0];
const quarry = ZONES[2];
const foundry = ZONES[3];

// A little richer than they were (11 Dec 2026: the creative director found the ground flat and muted): greener grass,
// warmer dirt and drier straw, stone with some brown in it.
const C = {
  grass: new THREE.Color('#4e6133'),
  grassDry: new THREE.Color('#766f3c'),
  grassDark: new THREE.Color('#2e3f22'),
  dirt: new THREE.Color('#75593b'),
  rock: new THREE.Color('#625c55'),
  quarry: new THREE.Color('#7a8086'),
  basalt: new THREE.Color('#2e2c30'),
  plaza: new THREE.Color('#77695a'),
  scorch: new THREE.Color('#3a2a22'),
};

/** The first slice's ground colour at a point; slope (0 flat .. 1 cliff) pushes toward rock. */
function baseGroundColor(x: number, z: number, slope = 0, out = new THREE.Color()): THREE.Color {
  const p = { x, z };
  const n = fbm(x / 6, z / 6, 2, 41) * 0.5 + 0.5;
  const n2 = fbm(x / 30, z / 30, 2, 77) * 0.5 + 0.5;
  out.copy(C.grass).lerp(C.grassDark, n).lerp(C.grassDry, Math.max(0, n2 - 0.55) * 1.4);
  const sd = basePlayableSdf(p);
  if (sd > 0) out.lerp(C.rock, smoothstep(2, 16, sd) * 0.8);
  out.lerp(C.rock, smoothstep(0.35, 0.7, slope) * 0.85);
  const dp = distToPath(p);
  out.lerp(C.dirt, (1 - smoothstep(1.4, 3.6, dp + n * 0.8)) * 0.92);
  const dv = distXZ(x - village.center.x, z - village.center.z);
  out.lerp(C.plaza, (1 - smoothstep(12, 22, dv + n * 3)) * 0.75);
  const dq = distXZ(x - quarry.center.x, z - quarry.center.z);
  out.lerp(C.quarry, (1 - smoothstep(quarry.radius - 8, quarry.radius + 2, dq)) * (0.65 + n * 0.25));
  const df = distXZ(x - foundry.center.x, z - foundry.center.z);
  out.lerp(C.basalt, (1 - smoothstep(foundry.radius - 6, foundry.radius + 3, df)) * 0.9);
  out.lerp(C.scorch, (1 - smoothstep(4, 14, distXZ(x - 2, z - 266))) * 0.6);
  return out;
}

const BIOME_COLS = Object.fromEntries(BIOMES.map((b) => [b.id, b.ground.map((h) => new THREE.Color(h))]));
const tmp = new THREE.Color();

const WET = new THREE.Color('#3a3626');
const BED = new THREE.Color('#2f3a2c');

/**
 * Ground colour at a point: the first slice's, shading into each new path's own ground (ash and
 * slag with glowing seams, snow and blue ice, moss and leaf litter) and its trodden trail (Model
 * Workshop frontier.js `groundColorX`); dark and wet along the river's banks, mossy stone under its water.
 */
export function groundColor(x: number, z: number, slope = 0, out = new THREE.Color()): THREE.Color {
  dryGroundColor(x, z, slope, out);
  const h = riverAt({ x, z });
  if (!h) return out;
  out.lerp(WET, (1 - smoothstep(h.w, h.w + 2.4, h.d)) * 0.55);
  return out.lerp(BED, (1 - smoothstep(h.w * 0.6, h.w + 0.2, h.d)) * 0.7);
}

function dryGroundColor(x: number, z: number, slope: number, out: THREE.Color): THREE.Color {
  baseGroundColor(x, z, slope, out);
  // Cheap early-outs: inside the village, or nowhere near a new path (biomeAt would say no too).
  const inside = basePlayableSdf({ x, z });
  if (inside < -6 || branchSdfNear({ x, z }, 12) > 12) return out;
  const b = biomeAt(x, z);
  if (!b) return out;
  const col = BIOME_COLS[b.biome.id];
  const n = fbm(x / 6, z / 6, 2, 41) * 0.5 + 0.5;
  const n2 = fbm(x / 17, z / 17, 2, 47) * 0.5 + 0.5;
  tmp.copy(col[0]).lerp(col[1], n).lerp(col[2], smoothstep(0.3, 0.7, slope) * 0.9 + Math.max(0, n2 - 0.6));
  let dp = Infinity;
  for (const bb of BIOMES) {
    dp = Math.min(dp, distToPoly({ x, z }, bb.path).d);
    for (const t of bb.trails) dp = Math.min(dp, distToPoly({ x, z }, t.full).d + 0.6);
  }
  tmp.lerp(b.biome.id === 'rimeglass' ? col[1] : C.dirt, (1 - smoothstep(1.4, 3.6, dp + n * 0.8)) * (b.biome.id === 'thornveil' ? 0.7 : 0.55));
  if (b.biome.id === 'ashfall' && b.depth > 1.5) tmp.lerp(col[3], Math.max(0, fbm(x / 3, z / 3, 2, 91) - 0.55) * 1.4);
  // The first slice's own ground (the village inside its palisade, the old trail) keeps its colour:
  // the new paths' ground starts at the gates.
  return out.lerp(tmp, b.weight * smoothstep(-6, 2, inside));
}

/**
 * A flat grid of ground, `width` by `depth` metres about (cx, cz): three's PlaneGeometry laid down, the same points and
 * triangles in the same order, but written straight into its buffers (it goes by way of lists three hundred thousand long).
 */
function groundGrid(width: number, depth: number, nx: number, nz: number, cx: number, cz: number): THREE.BufferGeometry {
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
  const index = new Uint32Array(nx * nz * 6);
  let p = 0;
  for (let iz = 0; iz <= nz; iz++)
    for (let ix = 0; ix <= nx; ix++) {
      pos[p] = Math.fround(ix * (width / nx) - width / 2) + cx;
      pos[p + 2] = Math.fround(iz * (depth / nz) - depth / 2) + cz;
      p += 3;
    }
  let k = 0;
  for (let iz = 0; iz < nz; iz++)
    for (let ix = 0; ix < nx; ix++) {
      const a = ix + (nx + 1) * iz;
      const b = a + nx + 1;
      index.set([a, b, a + 1, b, b + 1, a + 1], k);
      k += 6;
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((nx + 1) * (nz + 1) * 2), 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

/** The ground mesh. seg is the grid spacing in metres (coarser on low quality). */
export function buildEmberholdTerrain(detail: THREE.Texture | null, seg = 2.2, surfaces?: TerrainTextures): THREE.Mesh {
  // Covers the first slice and the three new paths (x -200..220, z -200..380).
  const width = 420;
  const depth = 580;
  const cx = 10;
  const cz = 90;
  const geo = groundGrid(width, depth, Math.round(width / seg), Math.round(depth / seg), cx, cz);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, terrainHeight(x, z));
    uv.setXY(i, x / 4, z / 4);
  }
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    groundColor(pos.getX(i), pos.getZ(i), 1 - nrm.getY(i) * nrm.getY(i), c);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, map: detail });
  // Each surface's own detail, rock on the slopes, softer edges and grit (TerrainLook.ts).
  if (surfaces) polishTerrain(geo, mat, surfaces);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}
