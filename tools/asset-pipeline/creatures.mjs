// Authored creatures (Sketchfab downloads, 11 Dec 2026) → small game files in apps/web/public/models/creatures/.
//
// Each keeps its own skeleton and clips (the game plays them as they are: CreatureBody.ts). To save memory:
// - one colour texture per material at 512 px (WebP), plus a glow texture where there is one; the normal, roughness,
//   metal and occlusion maps are dropped (seen from a few metres away, under the game's own lighting);
// - dense meshes simplified (the flying dragon, from 19.5k triangles);
// - specular-glossiness materials turned into the metal-rough the game draws;
// - clips resampled; geometry meshopt-compressed.
//
// Usage: node creatures.mjs <in-dir> [id,id] (the uploads; only those ids if given); writes the files and prints their sizes and triangle counts.
import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, resample, simplify, weld, meshopt, textureCompress, metalRough } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { parseFile } from './lib.mjs';
import { OUT as MODELS } from './paths.mjs';
import { rigSentinel } from './sentinel-rig.mjs';

const OUT = path.join(MODELS, 'creatures');

/** What to make: id → source and settings. */
const JOBS = {
  // Clinker (Ashfall Rift): Toni García Vilche's Minotaur Low-Poly (CC BY 4.0).
  minotaur: { src: '5cf82e69-minotaur_low-poly.glb', ratio: 1 },
  // Tuyère (Ashfall Rift): DJMaesen's Lizardman (CC BY 4.0).
  lizardman: { src: '410fd05a-lizardman.glb', ratio: 1 },
  // Glass Wisp: LasquetiSpice's Animated Dragon Three Motion Loops (CC BY 4.0), flying.
  wyrm: { src: '648b1589-animated_dragon_three_motion_loops.glb', ratio: 0.4 },
  // Puckfist (the Deepwood): DM-913's Cyclops Rig (CC BY 4.0), idle only (12 Dec 2026).
  cyclops: { src: 'ba71a0c9-cyclops_rig.glb', ratio: 1 },
  // Quarry Sentinel: BlakkMato's Boss Emiss Test (CC BY 4.0), a still mesh with a glow map (from its FBX), given a
  // skeleton and clips by sentinel-rig.mjs.
  sentinel_knight: { fbx: 'boss/source/BOSS_model_final.fbx', color: 'boss/textures/BOSS_model_final_phong1_AlbedoTransparency.png', glow: 'boss/textures/BOSS_model_final_phong1_Emission.png', rig: rigSentinel },
};

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

/** Keep a material's colour and glow textures only. */
function keepColourAndGlow(doc) {
  for (const m of doc.getRoot().listMaterials()) {
    m.setNormalTexture(null).setOcclusionTexture(null).setMetallicRoughnessTexture(null);
    m.setMetallicFactor(0).setRoughnessFactor(0.85);
    for (const e of m.listExtensions()) e.dispose();
  }
}

/** A static FBX mesh with a colour and a glow picture, as a glTF document. */
async function fromFbx(dir, job) {
  const { root } = parseFile(path.join(dir, job.fbx));
  root.updateMatrixWorld(true);
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene();
  const tex = async (file, size) =>
    doc
      .createTexture(path.basename(file))
      .setMimeType('image/png')
      .setImage(await sharp(fs.readFileSync(path.join(dir, file))).resize(size, size).png().toBuffer());
  const mat = doc.createMaterial('body').setBaseColorTexture(await tex(job.color, 512)).setEmissiveTexture(await tex(job.glow, 256)).setEmissiveFactor([1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(0.75);
  const meshes = [];
  root.traverse((o) => o.isMesh && meshes.push(o));
  for (const o of meshes) {
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const ni = g.index ? g.toNonIndexed() : g;
    const pos = ni.getAttribute('position');
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos.array)).setBuffer(buffer))
      .setMaterial(mat);
    const n = ni.getAttribute('normal');
    if (n) prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(n.array)).setBuffer(buffer));
    const uv = ni.getAttribute('uv');
    if (uv) prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(uv.array)).setBuffer(buffer));
    scene.addChild(doc.createNode(o.name || 'body').setMesh(doc.createMesh(o.name || 'body').addPrimitive(prim)));
  }
  return doc;
}

async function make(dir, id, job) {
  const doc = job.fbx ? await fromFbx(dir, job) : await io.read(path.join(dir, job.src));
  if (job.rig) job.rig(doc);
  if (!job.fbx) {
    await doc.transform(metalRough());
    keepColourAndGlow(doc);
  }
  await MeshoptSimplifier.ready;
  await doc.transform(
    dedup(),
    weld(),
    ...(job.ratio && job.ratio < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio: job.ratio, error: 0.01 })] : []),
    resample({ tolerance: 1e-4 }),
    prune(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 80 }),
    meshopt({ encoder: MeshoptEncoder, level: 'high' }),
  );
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `${id}.glb`);
  await io.write(file, doc);
  let tris = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3;
  const clips = doc.getRoot().listAnimations().map((a) => a.getName());
  console.log(`${id}: ${(fs.statSync(file).size / 1024).toFixed(0)} KB, ${tris} triangles, clips ${JSON.stringify(clips)}`);
}

const dir = process.argv[2];
if (!dir) throw new Error('usage: node creatures.mjs <in-dir>');
const only = process.argv[3]?.split(',');
for (const [id, job] of Object.entries(JOBS)) if (!only || only.includes(id)) await make(dir, id, job);
