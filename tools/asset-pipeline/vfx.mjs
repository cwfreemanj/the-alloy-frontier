// The Portable VFX effects (Binbun's Hit, Flame and Magic Projectiles packs, CC0; Portable VFX adaptations; 14 Dec
// 2026): each effect's GLB, meshopt-compressed, into public/models/vfx/ for fx/Vfx.ts. The three showcase scenes
// (*_scene*.glb) only lay the same effects out side by side, so they're left in the source pack.
//
// Usage: node vfx.mjs (reads source-assets/Portable-VFX/GLB).
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { OUT, SOURCE } from './paths.mjs';

const IN = path.join(SOURCE, 'Portable-VFX', 'GLB');
const DEST = path.join(OUT, 'vfx');
fs.mkdirSync(DEST, { recursive: true });
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
let total = 0;
for (const f of fs.readdirSync(IN).filter((f) => f.endsWith('.glb') && !f.includes('scene')).sort()) {
  const doc = await io.read(path.join(IN, f));
  await doc.transform(dedup(), prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const out = path.join(DEST, f.replace(/^vfx_/, '').replace(/^mprojectile_(\w+)_vfx_(\d+)/, 'shot_$1_$2'));
  await io.write(out, doc);
  const n = fs.statSync(out).size;
  total += n;
  console.log(path.basename(out), (n / 1024).toFixed(1), 'KB');
}
console.log('total', (total / 1024).toFixed(1), 'KB');
