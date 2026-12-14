/**
 * The Emberleaf, the first slice's herb: a clump of low plants with red-orange leaves that glow like coals. It's made from
 * the plant and the leaf sheet in the ground's kit (Quaternius's Stylized Nature MegaKit, CC0: megakit_grass.glb), which the
 * game loads for the grass anyway. The kit's plant is green; its sheet also has a red-orange leaf of the same shape, and the
 * clump uses that one. It replaces a shrub tinted orange, which read as an orange blob (docs/stand-ins.md).
 *
 * One geometry for every clump, so each is one draw; each has its own material, so each glows in its own time.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { authoredModel, type AuthoredModel } from '../world/AuthoredModels';

/** A leaf's place on the kit's sheet: left, top, right, bottom (0..1). */
type Leaf = readonly [number, number, number, number];
/** The green leaves the kit's plant is made of. */
const GREEN: readonly Leaf[] = [
  [0.053, 0.047, 0.184, 0.43],
  [0.227, 0.047, 0.357, 0.43],
];
/** The red-orange one. */
const EMBER: Leaf = [0.57, 0.045, 0.707, 0.523];

/** The plants in a clump: where each stands (m), its height (m), its turn and its lean outwards (radians). */
const CLUMP: ReadonlyArray<{ x: number; z: number; h: number; yaw: number; lean: number }> = [
  { x: 0, z: 0, h: 0.78, yaw: 0.4, lean: 0 },
  { x: 0.3, z: 0.08, h: 0.56, yaw: 2.1, lean: 0.3 },
  { x: -0.2, z: 0.26, h: 0.6, yaw: 3.7, lean: 0.28 },
  { x: -0.16, z: -0.29, h: 0.52, yaw: 5.2, lean: 0.32 },
  { x: 0.2, z: -0.24, h: 0.44, yaw: 1.2, lean: 0.36 },
];

/** How much the leaves light themselves, so a clump stands out in shade as an ember would. */
const GLOW = 0.5;

/** A point on a green leaf, moved to the same place on the red-orange one (and left alone anywhere else). */
export function emberUv(u: number, v: number): [number, number] {
  const pad = 0.02;
  const from = GREEN.find((l) => u >= l[0] - pad && u <= l[2] + pad && v >= l[1] - pad && v <= l[3] + pad);
  if (!from) return [u, v];
  const along = (t: number, a0: number, a1: number, b0: number, b1: number) => b0 + (Math.min(1, Math.max(0, (t - a0) / (a1 - a0)))) * (b1 - b0);
  return [along(u, from[0], from[2], EMBER[0], EMBER[2]), along(v, from[1], from[3], EMBER[1], EMBER[3])];
}

/** The clump, from the kit's plant: red-orange leaves, lit mostly from above (leaf cards have no thickness to shade). */
export function emberleafGeometry(plant: AuthoredModel): THREE.BufferGeometry | null {
  const part = plant.parts[0];
  if (!part) return null;
  const leaf = new THREE.BufferGeometry();
  const src = part.geometry;
  const index = src.getIndex();
  if (index) leaf.setIndex(Array.from(index.array));
  const pos = src.getAttribute('position');
  const uv = src.getAttribute('uv');
  const normal = src.getAttribute('normal');
  const p = new Float32Array(pos.count * 3);
  const t = new Float32Array(pos.count * 2);
  const n = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    p.set([pos.getX(i), pos.getY(i), pos.getZ(i)], i * 3);
    t.set(emberUv(uv.getX(i), uv.getY(i)), i * 2);
    n.set(normal ? [normal.getX(i), normal.getY(i), normal.getZ(i)] : [0, 1, 0], i * 3);
  }
  leaf.setAttribute('position', new THREE.BufferAttribute(p, 3));
  leaf.setAttribute('uv', new THREE.BufferAttribute(t, 2));
  leaf.setAttribute('normal', new THREE.BufferAttribute(n, 3));

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const out = CLUMP.map((c) => {
    const k = c.h / Math.max(1e-6, plant.size.y);
    // Lean away from the middle: about the level line across its direction from the middle.
    const away = Math.hypot(c.x, c.z) || 1;
    q.setFromAxisAngle(new THREE.Vector3(c.z / away, 0, -c.x / away), c.lean).multiply(new THREE.Quaternion().setFromAxisAngle(up, c.yaw));
    return leaf.clone().applyMatrix4(m.compose(new THREE.Vector3(c.x, 0, c.z), q, new THREE.Vector3(k, k, k)));
  });
  const merged = mergeGeometries(out);
  if (!merged) return null;
  const nn = merged.getAttribute('normal');
  const v = new THREE.Vector3();
  for (let i = 0; i < nn.count; i++) {
    v.fromBufferAttribute(nn, i).lerp(up, 0.6).normalize();
    nn.setXYZ(i, v.x, v.y, v.z);
  }
  merged.computeBoundingSphere();
  return merged;
}

/** A clump's own material: the kit's leaves, glowing in their own colours, and lit alike on both sides. */
function emberleafMaterial(base: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const m = base.clone();
  m.side = THREE.DoubleSide;
  m.emissive = new THREE.Color('#ffffff');
  m.emissiveMap = m.map;
  m.userData = { ...base.userData, baseGlow: GLOW };
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize( vNormal );');
  };
  m.customProgramCacheKey = () => 'alloy-emberleaf';
  return m;
}

let shared: Promise<{ geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial } | null> | null = null;

/** A new clump once the kit has loaded, or null if it didn't (the node keeps its old look). */
export async function emberleafClump(): Promise<THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null> {
  shared ??= authoredModel('mk_plant').then((plant) => {
    const geometry = plant && emberleafGeometry(plant);
    return plant && geometry ? { geometry, material: plant.parts[0].material } : null;
  });
  const s = await shared;
  if (!s) return null;
  const mesh = new THREE.Mesh(s.geometry, emberleafMaterial(s.material));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'emberleaf';
  return mesh;
}
