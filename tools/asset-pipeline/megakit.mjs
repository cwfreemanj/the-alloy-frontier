// Quaternius's Stylized Nature MegaKit (CC0) → kit files the game loads, plus an entry per model in manifest.json:
// - apps/web/public/models/authored/megakit.glb: the trees, bushes and fern;
// - apps/web/public/models/authored/megakit_grass.glb: grass, clover, a flower and two low plants for the ground.
//
// Input: the free Standard pack, unzipped so its glTF folder is source-assets/megakit/standard/glTF
// (git-ignored; set MEGAKIT_SRC to use another folder). ASSET_PROVENANCE.md says where it came from.
//
//   cd tools/asset-pipeline && npm install && node megakit.mjs            (both kits)
//   node megakit.mjs megakit_grass                                         (one kit; the other is untouched)
//
// What it does:
// - keeps the models in metres, with the trunk's base at the origin (the chop animation tips a tree
//   over around its origin, and its collider stands there);
// - one root node per model, named by its id; the models share the pack's materials and textures,
//   so the game draws every tree of a kind with the same material;
// - bark becomes opaque (its textures have no transparency, and alpha testing costs fill rate);
// - leaves use the pack's white leaf masks with the authored colour as the material's colour, so the
//   game can recolour them per area without a second texture;
// - spreads leaf colours into the transparent texels around them, so far-off (mipmapped) leaves don't
//   get a white or black fringe;
// - WebP textures (512 px; normal maps 256 px) and meshopt-compressed geometry.
// The grass kit also:
// - bakes the lightness of the grass's gradient texture into its vertex colours, grey, and drops the texture (the blades
//   are opaque, and each samples a thin strip of a small gradient, which mipmapping would smear into its neighbours far
//   off); the game colours each clump;
// - thins the blades (no texture seams are left to keep), and keeps the leafy plants as they are.
//
// MEGAKIT_ALL=1 converts every tree, bush and fern in the pack instead of the game's set (for choosing),
// and MEGAKIT_OUT=<file.glb> writes the kit somewhere else without touching the manifest.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { compactPrimitive, dedup, flatten, getBounds, join as joinMeshes, meshopt, mergeDocuments, prune, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { SOURCE } from './paths.mjs';

const ROOT = resolve(import.meta.dirname, '../..');
const SRC = process.env.MEGAKIT_SRC ?? join(SOURCE, 'megakit/standard/glTF');
const OUT_DIR = join(ROOT, 'apps/web/public/models/authored');

/**
 * The game's set: id → the pack's model, and the share of its bark's triangles kept. Most of a tree's
 * triangles are bark, and most of that is hidden in the canopy: a leafy tree keeps a fifth of it and
 * looks the same up close; the bare dead trees keep more.
 */
const MODELS = {
  // Thornveil and the trail comparison: broadleaf canopies.
  mk_common_1: { src: 'CommonTree_1', bark: 0.2 },
  mk_common_3: { src: 'CommonTree_3', bark: 0.2 },
  mk_common_5: { src: 'CommonTree_5', bark: 0.2 },
  // The ironwood everywhere, and Thornveil's great trees.
  mk_twisted_1: { src: 'TwistedTree_1', bark: 0.2 },
  mk_twisted_3: { src: 'TwistedTree_3', bark: 0.2 },
  // Rimeglass (snow on them in the game) and the trail comparison.
  mk_pine_2: { src: 'Pine_2', bark: 0.25 },
  mk_pine_4: { src: 'Pine_4', bark: 0.25 },
  mk_pine_5: { src: 'Pine_5', bark: 0.25 },
  // Ashfall: dead and burnt (the tall snags stand where the logs lie, off the walkable ground).
  mk_dead_1: { src: 'DeadTree_1', bark: 0.35 },
  mk_dead_2: { src: 'DeadTree_2', bark: 0.35 },
  mk_dead_4: { src: 'DeadTree_4', bark: 0.35 },
  mk_dead_5: { src: 'DeadTree_5', bark: 0.35 },
  // Undergrowth.
  mk_bush: { src: 'Bush_Common' },
  mk_bush_flowers: { src: 'Bush_Common_Flowers' },
  mk_fern: { src: 'Fern_1' },
};
const ALL = Object.fromEntries(
  [
    ...[1, 2, 3, 4, 5].flatMap((i) => [`CommonTree_${i}`, `Pine_${i}`, `DeadTree_${i}`, `TwistedTree_${i}`]),
    'Bush_Common',
    'Bush_Common_Flowers',
    'Fern_1',
    'Plant_1_Big',
    'Plant_7_Big',
  ].map((src) => [`mk_${src.toLowerCase()}`, { src }]),
);

/**
 * The ground's set (megakit_grass): id → the pack's model, and the share of its blades' (grass) or leaves' (plants)
 * triangles kept. They're knee-high in the game, so little of their detail shows.
 * The game scales them down to knee height and scatters them in clusters (apps/web/src/world/GrassField.ts).
 */
const GRASS = {
  mk_grass_short: { src: 'Grass_Common_Short', blades: 0.7 },
  mk_grass_tall: { src: 'Grass_Common_Tall', blades: 0.5 },
  mk_grass_wispy: { src: 'Grass_Wispy_Short', blades: 0.4 },
  mk_clover: { src: 'Clover_1', leaves: 0.5 },
  mk_flower: { src: 'Flower_3_Single', leaves: 0.6 },
  mk_plant: { src: 'Plant_1' },
  mk_plant_low: { src: 'Plant_7' },
};
const KITS = { megakit: process.env.MEGAKIT_ALL ? ALL : MODELS, megakit_grass: GRASS };

/**
 * Thin the bark of every primitive in a document to `ratio` of its triangles, within `error` (a share of
 * the model's size). The bark is small UV-seamed pieces (branches), so the simplifier may collapse across
 * the seams (meshoptimizer's Permissive mode), weighing the normals and UVs it bends. Returns the
 * triangles left.
 */
function thinBark(doc, ratio, error = 0.02) {
  let tris = 0;
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      if (/^Bark/.test(prim.getMaterial()?.getName() ?? '') && ratio < 1) {
        const pos = new Float32Array(prim.getAttribute('POSITION').getArray());
        const n = pos.length / 3;
        const nrm = prim.getAttribute('NORMAL')?.getArray();
        const uv = prim.getAttribute('TEXCOORD_0')?.getArray();
        const attrs = new Float32Array(n * 5);
        for (let i = 0; i < n; i++) {
          for (let k = 0; k < 3; k++) attrs[i * 5 + k] = nrm ? nrm[i * 3 + k] : 0;
          for (let k = 0; k < 2; k++) attrs[i * 5 + 3 + k] = uv ? uv[i * 2 + k] : 0;
        }
        const src = new Uint32Array(idx.getArray());
        const target = Math.floor((src.length * ratio) / 3) * 3;
        const [out] = MeshoptSimplifier.simplifyWithAttributes(src, pos, 3, attrs, 5, [0.3, 0.3, 0.3, 0.5, 0.5], null, target, error, ['Permissive', 'Prune']);
        idx.setArray(out);
        compactPrimitive(prim);
      }
      tris += prim.getIndices().getCount() / 3;
    }
  return Math.round(tris);
}

/**
 * The grass: its colour comes from a strip of a gradient texture (Grass.png), darkened by the vertex colours. Bake the
 * texture's lightness into the vertex colours, grey from a dark root to a white tip, and drop the texture and the UVs:
 * the game gives each clump its colour (as the trees' leaves get theirs), so a patch can be green, dry or dark.
 * Returns the primitives baked.
 */
async function bakeGrass(doc) {
  const baked = [];
  const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  for (const mat of doc.getRoot().listMaterials()) {
    const tex = mat.getBaseColorTexture();
    if (!tex || !/Grass\.png$/.test(tex.getURI() ?? '')) continue;
    const { data, info } = await sharp(tex.getImage()).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const at = (u, v) => {
      const x = Math.min(info.width - 1, Math.max(0, Math.floor(u * info.width)));
      const y = Math.min(info.height - 1, Math.max(0, Math.floor(v * info.height)));
      const i = (y * info.width + x) * 4;
      return [toLinear(data[i] / 255), toLinear(data[i + 1] / 255), toLinear(data[i + 2] / 255)];
    };
    for (const mesh of doc.getRoot().listMeshes())
      for (const prim of mesh.listPrimitives()) {
        if (prim.getMaterial() !== mat) continue;
        const uv = prim.getAttribute('TEXCOORD_0');
        const col = prim.getAttribute('COLOR_0');
        const n = prim.getAttribute('POSITION').getCount();
        const lum = new Float32Array(n);
        const t = [0, 0];
        const c = [1, 1, 1, 1];
        let top = 0;
        for (let i = 0; i < n; i++) {
          uv.getElement(i, t);
          if (col) col.getElement(i, c);
          const g = at(t[0], t[1]);
          lum[i] = 0.2126 * g[0] * c[0] + 0.7152 * g[1] * c[1] + 0.0722 * g[2] * c[2];
          top = Math.max(top, lum[i]);
        }
        const out = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) out[i * 3] = out[i * 3 + 1] = out[i * 3 + 2] = lum[i] / Math.max(1e-6, top);
        prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(out).setBuffer(doc.getRoot().listBuffers()[0]));
        prim.setAttribute('TEXCOORD_0', null);
        baked.push(prim);
      }
    mat.setBaseColorTexture(null);
    mat.setBaseColorFactor([1, 1, 1, 1]);
  }
  return baked;
}

/**
 * Thin the grass's blades (baked primitives: no UVs, so no seams) to `ratio` of their triangles, within `error` (a share
 * of the model's size), keeping their normals and colours. Nothing is pruned: a blade is a thin piece of its own.
 */
function thinBlades(prims, ratio, error = 0.01) {
  for (const prim of prims) {
    if (ratio >= 1) continue;
    const idx = prim.getIndices();
    const pos = new Float32Array(prim.getAttribute('POSITION').getArray());
    const n = pos.length / 3;
    const nrm = prim.getAttribute('NORMAL')?.getArray();
    const col = prim.getAttribute('COLOR_0')?.getArray();
    const attrs = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
      attrs[i * 6 + k] = nrm ? nrm[i * 3 + k] : 0;
      attrs[i * 6 + 3 + k] = col ? col[i * 3 + k] : 0;
    }
    const src = new Uint32Array(idx.getArray());
    const target = Math.floor((src.length * ratio) / 3) * 3;
    const [out] = MeshoptSimplifier.simplifyWithAttributes(src, pos, 3, attrs, 6, [0.3, 0.3, 0.3, 0.6, 0.6, 0.6], null, target, error, []);
    idx.setArray(out);
    compactPrimitive(prim);
  }
}

/**
 * Thin a plant's leaves (cut out by their texture) to `ratio` of their triangles, within `error`, keeping their normals
 * and UVs (and so the seams between leaves): a leaf may lose its curve, not its outline. Nothing is pruned.
 */
function thinLeaves(doc, ratio, error = 0.01) {
  if (ratio >= 1) return;
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMaterial()?.getAlphaMode() !== 'MASK' || prim.getMaterial()?.getName() !== 'Leaves') continue;
      const idx = prim.getIndices();
      const pos = new Float32Array(prim.getAttribute('POSITION').getArray());
      const n = pos.length / 3;
      const nrm = prim.getAttribute('NORMAL')?.getArray();
      const uv = prim.getAttribute('TEXCOORD_0')?.getArray();
      const attrs = new Float32Array(n * 5);
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < 3; k++) attrs[i * 5 + k] = nrm ? nrm[i * 3 + k] : 0;
        for (let k = 0; k < 2; k++) attrs[i * 5 + 3 + k] = uv ? uv[i * 2 + k] : 0;
      }
      const src = new Uint32Array(idx.getArray());
      const target = Math.floor((src.length * ratio) / 3) * 3;
      const [out] = MeshoptSimplifier.simplifyWithAttributes(src, pos, 3, attrs, 5, [0.3, 0.3, 0.3, 1, 1], null, target, error, []);
      idx.setArray(out);
      compactPrimitive(prim);
    }
}

/** The pack's coloured leaf textures → its white masks of the same leaves. */
const LEAF_MASK = { 'Leaves_NormalTree_C.png': 'Leaves_NormalTree.png', 'Leaf_Pine_C.png': 'Leaf_Pine.png', 'Leaves_TwistedTree_C.png': 'Leaves_TwistedTree.png' };

/** The mean colour (0..1, linear) of a texture's opaque texels. */
async function opaqueMean(png) {
  const { data } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const s = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < data.length; i += 4)
    if (data[i + 3] > 247) {
      s[0] += data[i];
      s[1] += data[i + 1];
      s[2] += data[i + 2];
      n++;
    }
  const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return s.map((v) => toLinear(v / Math.max(1, n) / 255));
}

/**
 * Spread the colour of the visible texels into the transparent ones around them (a few rings, then the
 * mean colour everywhere else), so mipmaps of the cut-out leaves keep their colour at the edges.
 */
async function bleed(png) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const filled = new Uint8Array(w * h);
  const mean = [0, 0, 0];
  let n = 0;
  for (let p = 0; p < w * h; p++)
    if (data[p * 4 + 3] > 8) {
      filled[p] = 1;
      for (let k = 0; k < 3; k++) mean[k] += data[p * 4 + k];
      n++;
    }
  for (let k = 0; k < 3; k++) mean[k] /= Math.max(1, n);
  for (let pass = 0; pass < 16; pass++) {
    const next = [];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (filled[p]) continue;
        const s = [0, 0, 0];
        let c = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const q = (y + dy) * w + (x + dx);
          if (x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h || !filled[q]) continue;
          for (let k = 0; k < 3; k++) s[k] += data[q * 4 + k];
          c++;
        }
        if (c) next.push([p, s[0] / c, s[1] / c, s[2] / c]);
      }
    if (!next.length) break;
    for (const [p, r, g, b] of next) {
      data[p * 4] = r;
      data[p * 4 + 1] = g;
      data[p * 4 + 2] = b;
      filled[p] = 1;
    }
  }
  for (let p = 0; p < w * h; p++) if (!filled[p]) for (let k = 0; k < 3; k++) data[p * 4 + k] = mean[k];
  return sharp(data, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

/** Where the trunk meets the ground: the middle of the lowest bark (or, with no bark, lowest) vertices. */
function trunkBase(doc) {
  const pts = [];
  let minY = Infinity;
  const v = [0, 0, 0];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const bark = /^Bark/.test(prim.getMaterial()?.getName() ?? '');
      const pos = prim.getAttribute('POSITION');
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, v);
        const x = m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12];
        const y = m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13];
        const z = m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14];
        pts.push([x, y, z, bark]);
        minY = Math.min(minY, y);
      }
    }
  }
  const anyBark = pts.some((p) => p[3]);
  const low = pts.filter((p) => (!anyBark || p[3]) && p[1] < minY + 0.4);
  const c = low.reduce((a, p) => [a[0] + p[0], a[1] + p[2]], [0, 0]).map((s) => s / Math.max(1, low.length));
  return [c[0], minY, c[1]];
}

await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

/** Convert one kit's set into `<kit>.glb` and its manifest entries. */
async function buildKit(KIT, SET) {
  const OUT = process.env.MEGAKIT_OUT ?? join(OUT_DIR, `${KIT}.glb`);
  const kit = new Document();
  kit.createBuffer();
  const kitScene = kit.createScene(KIT);
  const info = {};
  const tintFor = new Map();

  for (const [id, spec] of Object.entries(SET)) {
    const src = join(SRC, `${spec.src}.gltf`);
    if (!existsSync(src)) throw new Error(`${src} missing: unzip the Standard pack into ${SRC}`);
    const doc = await io.read(src);
    for (const mat of doc.getRoot().listMaterials()) {
      const name = mat.getName();
      if (/^Bark/.test(name)) {
        mat.setAlphaMode('OPAQUE');
        continue;
      }
      // Leaves: the white mask, coloured like the authored texture.
      const tex = mat.getBaseColorTexture();
      const uri = tex?.getURI() ?? '';
      const mask = LEAF_MASK[uri.split('/').pop()];
      if (tex && mask) {
        if (!tintFor.has(uri)) tintFor.set(uri, await opaqueMean(tex.getImage()));
        const [r, g, b] = tintFor.get(uri);
        mat.setBaseColorFactor([r, g, b, 1]);
        tex.setImage(readFileSync(join(SRC, mask))).setURI(mask).setMimeType('image/png');
      }
      mat.setAlphaCutoff(0.3);
    }
    // The grass: its gradient into its vertex colours.
    const blades = await bakeGrass(doc);
    // The leaves are all white in the vertex colours: drop them there (bark keeps its baked shading).
    for (const mesh of doc.getRoot().listMeshes())
      for (const prim of mesh.listPrimitives()) {
        if (/^Bark/.test(prim.getMaterial()?.getName() ?? '') || blades.includes(prim)) continue;
        const col = prim.getAttribute('COLOR_0');
        if (!col) continue;
        const e = [];
        let white = true;
        for (let i = 0; i < col.getCount() && white; i++) {
          col.getElement(i, e);
          white = e[0] > 0.99 && e[1] > 0.99 && e[2] > 0.99;
        }
        if (white) prim.setAttribute('COLOR_0', null);
      }
    await doc.transform(flatten(), joinMeshes(), dedup(), prune(), weld());
    // Trunk base at the origin.
    const [bx, by, bz] = trunkBase(doc);
    const roots = doc.getRoot().listScenes()[0].listChildren();
    for (const node of roots) {
      const t = node.getTranslation();
      node.setTranslation([t[0] - bx, t[1] - by, t[2] - bz]);
    }
    const b = getBounds(doc.getRoot().listScenes()[0]);
    const authored = thinBark(doc, 1);
    // (weld may have rebuilt the blades' primitives: find them again by their baked, texture-less material.)
    if (spec.blades) thinBlades(doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).filter((p) => !p.getAttribute('TEXCOORD_0') && p.getAttribute('COLOR_0')), spec.blades);
    if (spec.leaves) thinLeaves(doc, spec.leaves);
    const tris = thinBark(doc, spec.bark ?? 1);
    info[id] = { size: [0, 1, 2].map((i) => +(b.max[i] - b.min[i]).toFixed(3)), tris, src: spec.src };
    // Into the kit, under one node named by the id.
    const map = mergeDocuments(kit, doc);
    const holder = kit.createNode(id);
    for (const node of roots) holder.addChild(map.get(node));
    kitScene.addChild(holder);
    for (const s of kit.getRoot().listScenes()) if (s !== kitScene) s.dispose();
    console.log(`${id.padEnd(18)} ${spec.src.padEnd(20)} ${String(tris).padStart(6)} tris (authored ${String(authored).padStart(5)})  ${info[id].size.join(' x ')} m`);
  }
  // One buffer, shared materials and textures, then the leaf edges and the compression.
  for (const buf of kit.getRoot().listBuffers().slice(1)) {
    for (const acc of kit.getRoot().listAccessors()) if (acc.getBuffer() === buf) acc.setBuffer(kit.getRoot().listBuffers()[0]);
    buf.dispose();
  }
  await kit.transform(dedup(), prune());
  for (const tex of kit.getRoot().listTextures()) {
    const leaf = kit
      .getRoot()
      .listMaterials()
      .some((m) => m.getBaseColorTexture() === tex && m.getAlphaMode() === 'MASK');
    if (leaf) tex.setImage(await bleed(tex.getImage()));
  }
  await kit.transform(
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [256, 256], quality: 85, slots: /^normalTexture$/ }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 85, slots: /^(?!normalTexture).*$/ }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  const bytes = await io.writeBinary(kit);
  writeFileSync(OUT, bytes);
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 10);
  console.log(`${OUT}: ${(bytes.byteLength / 1e3).toFixed(0)} KB, ${kit.getRoot().listMaterials().length} materials, ${kit.getRoot().listTextures().length} textures`);
  if (!process.env.MEGAKIT_OUT) {
    // The manifest keeps the other models (meshy.mjs writes those).
    const path = join(OUT_DIR, 'manifest.json');
    const manifest = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
    for (const [k, v] of Object.entries(manifest)) if (v.kit === KIT) delete manifest[k];
    for (const [id, m] of Object.entries(info)) manifest[id] = { size: m.size, tris: m.tris, kit: KIT, bytes: bytes.byteLength, hash };
    writeFileSync(path, JSON.stringify(manifest, null, 2) + '\n');
    console.log(`manifest: ${Object.keys(info).length} models in ${KIT}.glb (hash ${hash})`);
  }
}

const which = process.argv[2];
if (which && !KITS[which]) throw new Error(`unknown kit "${which}": one of ${Object.keys(KITS).join(', ')}`);
for (const [kit, set] of Object.entries(KITS)) if (!which || which === kit) await buildKit(kit, set);
