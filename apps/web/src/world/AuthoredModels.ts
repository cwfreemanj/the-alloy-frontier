/**
 * Authored 3D models for the forge and the scenery. They load in the background after the world is
 * built; until then (or if a file fails to load) the code-built / Model Workshop versions stay in place.
 * - Meshy models (tools/asset-pipeline/meshy.mjs), one file each: the origin is the footprint centre on
 *   the ground, and each is about 1 unit across.
 * - Kits (tools/asset-pipeline/megakit.mjs: Quaternius's Stylized Nature MegaKit): one file holding
 *   several models that share materials, in metres, with the trunk's base at the origin.
 * Callers scale a model to a size in metres (see fitScale).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export interface AuthoredPart {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  /** Leaf cards (cut out by the texture's alpha): they take an area's leaf colour and flutter. */
  leaves?: boolean;
}
export interface AuthoredModel {
  id: string;
  parts: AuthoredPart[];
  /** Bounding size in model units (x, y, z). */
  size: THREE.Vector3;
}

export interface ManifestEntry {
  size: [number, number, number];
  hash: string;
  tris?: number;
  bytes?: number;
  /** The kit file the model is in (`<kit>.glb`, its node named by the id); none for a file of its own. */
  kit?: string;
}

/**
 * Foliage, which sways in the wind (Foliage.ts). Meshy's foliage has its leaf cards blended in the file:
 * here they are cut out by the texture's alpha and seen from both sides. The kit's trees come cut out.
 */
export const FOLIAGE = new Set([
  'pine_tall',
  'pine_wide',
  'pine_young',
  'oak_autumn',
  'tree_golden',
  'ironwood',
  'ironwood_young',
  'shrub',
  'ferns',
  // The MegaKit (dead trees too: their branches move with the wind).
  'mk_common_1',
  'mk_common_3',
  'mk_common_5',
  'mk_twisted_1',
  'mk_twisted_3',
  'mk_pine_2',
  'mk_pine_4',
  'mk_pine_5',
  'mk_dead_1',
  'mk_dead_2',
  'mk_dead_4',
  'mk_dead_5',
  'mk_bush',
  'mk_bush_flowers',
  'mk_fern',
]);

const cache = new Map<string, Promise<AuthoredModel | null>>();
const kits = new Map<string, Promise<THREE.Object3D | null>>();
let manifest: Promise<Record<string, ManifestEntry> | null> | null = null;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const base = () => `${import.meta.env.BASE_URL}models/authored/`;

/** A kit file's scene (cached: its models share one download and one set of materials). */
function loadKit(kit: string, hash: string): Promise<THREE.Object3D | null> {
  let p = kits.get(kit);
  if (!p) {
    p = loader
      .loadAsync(`${base()}${kit}.glb?v=${hash}`)
      .then((g) => {
        g.scene.updateMatrixWorld(true);
        return g.scene as THREE.Object3D;
      })
      .catch(() => null);
    kits.set(kit, p);
  }
  return p;
}

function loadManifest(): Promise<Record<string, ManifestEntry> | null> {
  manifest ??= fetch(`${base()}manifest.json`, { cache: 'no-cache' })
    .then((r) => (r.ok ? (r.json() as Promise<Record<string, ManifestEntry>>) : null))
    .catch(() => null);
  return manifest;
}

/** A loaded model's meshes as parts: their geometry in the model's own space, with their materials. */
function partsOf(root: THREE.Object3D, id: string, entry: ManifestEntry): AuthoredPart[] {
  const parts: AuthoredPart[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry.clone();
    // A kit is in metres: its quantized positions (normalized integers, scaled by the node) become
    // floats first, or baking the node's scale in would clamp them to ±1. (Meshy's models are about
    // 1 unit, so theirs fit.)
    const pos = geometry.getAttribute('position');
    if (entry.kit && pos.normalized) {
      const out = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        out[i * 3] = pos.getX(i);
        out[i * 3 + 1] = pos.getY(i);
        out[i * 3 + 2] = pos.getZ(i);
      }
      geometry.setAttribute('position', new THREE.BufferAttribute(out, 3));
    }
    geometry.applyMatrix4(mesh.matrixWorld);
    const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
    if (FOLIAGE.has(id) && !entry.kit) {
      material.alphaTest = 0.5;
      material.transparent = false;
      material.side = THREE.DoubleSide;
    }
    parts.push({ geometry, material, leaves: entry.kit ? material.alphaTest > 0 : undefined });
  });
  return parts;
}

/** Load one authored model (cached). Resolves null if it is missing or fails to load. */
export function authoredModel(id: string): Promise<AuthoredModel | null> {
  let p = cache.get(id);
  if (!p) {
    p = loadManifest().then(async (m) => {
      const entry = m?.[id];
      if (!entry) return null;
      try {
        let root: THREE.Object3D | undefined;
        if (entry.kit) root = (await loadKit(entry.kit, entry.hash))?.getObjectByName(id);
        else {
          const gltf = await loader.loadAsync(`${base()}${id}.glb?v=${entry.hash}`);
          gltf.scene.updateMatrixWorld(true);
          root = gltf.scene;
        }
        if (!root) return null;
        const parts = partsOf(root, id, entry);
        const box = new THREE.Box3();
        for (const p of parts) {
          p.geometry.computeBoundingBox();
          box.union(p.geometry.boundingBox!);
        }
        return { id, parts, size: box.getSize(new THREE.Vector3()) };
      } catch {
        return null;
      }
    });
    cache.set(id, p);
  }
  return p;
}

/** Load several; resolves with the ones that loaded. */
export async function authoredModels(ids: string[]): Promise<Map<string, AuthoredModel>> {
  const out = new Map<string, AuthoredModel>();
  await Promise.all(
    ids.map(async (id) => {
      const m = await authoredModel(id);
      if (m) out.set(id, m);
    }),
  );
  return out;
}

/** Uniform scale that makes a model `metres` along an axis ('x' width, 'y' height, 'z' depth). */
export function fitScale(m: AuthoredModel, metres: number, axis: 'x' | 'y' | 'z' = 'y'): number {
  const v = m.size[axis];
  return v > 1e-6 ? metres / v : 1;
}

/** A plain (non-instanced) copy of a model, as a group of meshes. */
export function authoredObject(m: AuthoredModel, opts: { shadows?: boolean } = {}): THREE.Group {
  const g = new THREE.Group();
  for (const p of m.parts) {
    const mesh = new THREE.Mesh(p.geometry, p.material);
    mesh.castShadow = opts.shadows ?? true;
    mesh.receiveShadow = true;
    g.add(mesh);
  }
  return g;
}

/**
 * An emissive mask from a base-colour texture: white where the pixel is orange-hot (strong red,
 * little blue: glowing coals, an ember line), black elsewhere. Null if the image can't be read.
 * `threshold` (0..1) is how "hot" a pixel must be to glow.
 */
export function emberMask(tex: THREE.Texture | null, threshold = 0.3): THREE.CanvasTexture | null {
  const img = tex?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!img || !img.width || typeof document === 'undefined') return null;
  const w = Math.min(512, img.width);
  const h = Math.min(512, img.height);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h);
  const px = d.data;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i] / 255;
    const gr = px[i + 1] / 255;
    const b = px[i + 2] / 255;
    // Hot: bright red channel, red well above blue, some yellow (green) in it.
    const heat = Math.max(0, Math.min(1, (r - b - threshold) * 2.4)) * (r > 0.55 ? 1 : 0) * (gr > 0.18 ? 1 : 0.4);
    const v = Math.round(heat * 255);
    px[i] = px[i + 1] = px[i + 2] = v;
    px[i + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  const out = new THREE.CanvasTexture(c);
  out.flipY = tex!.flipY; // glTF textures are not flipped
  out.colorSpace = THREE.SRGBColorSpace;
  out.channel = tex!.channel;
  return out;
}

/**
 * Where a model glows: the average position (model units) of the vertices that sit on hot texels
 * of an emissive mask (from emberMask), weighted by how hot. Null if nothing glows.
 */
export function hotSpot(m: AuthoredModel, mask: THREE.CanvasTexture): THREE.Vector3 | null {
  const c = mask.image as HTMLCanvasElement;
  const g = c.getContext('2d');
  if (!g) return null;
  const { width: w, height: h } = c;
  const px = g.getImageData(0, 0, w, h).data;
  const sum = new THREE.Vector3();
  let wsum = 0;
  const p = new THREE.Vector3();
  for (const part of m.parts) {
    const uv = part.geometry.getAttribute('uv');
    const pos = part.geometry.getAttribute('position');
    if (!uv || !pos) continue;
    for (let i = 0; i < pos.count; i++) {
      const u = uv.getX(i) - Math.floor(uv.getX(i));
      const v = uv.getY(i) - Math.floor(uv.getY(i));
      // glTF UVs: v grows downward in the image (the mask isn't flipped, like the texture).
      const x = Math.min(w - 1, Math.floor(u * w));
      const y = Math.min(h - 1, Math.floor(v * h));
      const heat = px[(y * w + x) * 4] / 255;
      if (heat < 0.5) continue;
      p.fromBufferAttribute(pos, i);
      sum.addScaledVector(p, heat);
      wsum += heat;
    }
  }
  return wsum > 0 ? sum.divideScalar(wsum) : null;
}
