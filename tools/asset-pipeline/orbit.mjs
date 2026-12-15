// Nova Orbit (a 3D effect studio the creative director supplied, 14 Dec 2026): its effects built as animated GLBs, in
// chosen palettes, for fx/Vfx.ts (public/models/vfx/orbit/). The studio's own builder (Orbit.create and Orbit.glb, plain
// JavaScript with no page) runs here as it does in the studio's Download GLB; the files are then resampled and
// meshopt-compressed.
//
// Usage: node orbit.mjs (reads source-assets/Nova/Nova-Orbit.html).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, resample, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { OUT, SOURCE } from './paths.mjs';

/** id: [Orbit effect, palette, what it's for]. */
export const ORBIT = {
  phoenix: ['Phoenix Heart', 'Sun', 'fires: braziers, the hearth, the pedestals'],
  fault: ['Fault Line', 'Ember', 'a ground smash or pound'],
  fault_frost: ['Fault Line', 'Pearl', 'a ground smash of ice'],
  fault_void: ['Fault Line', 'Void', "an elite's slam"],
  crown: ['Crown Break', 'Solar', 'a heavy blow or a crit, a burst'],
  crown_fire: ['Crown Break', 'Ember', 'a burst of fire, an enemy of fire falling'],
  crown_ice: ['Crown Break', 'Pearl', 'a burst of ice, an enemy of ice falling'],
  crown_glass: ['Crown Break', 'Aurora', 'a burst of glass, an enemy of glass falling'],
  crown_grove: ['Crown Break', 'Venom', 'an enemy of the grove falling'],
  crown_mere: ['Crown Break', 'Mint', 'an enemy of the mere falling'],
  crown_blood: ['Crown Break', 'Blood', 'the player hurt badly'],
  crown_storm: ['Crown Break', 'Iris', 'lightning striking'],
  comet_fire: ['Solar Comet', 'Ember', 'the fire arrow'],
  comet_sun: ['Solar Comet', 'Sun', 'the Fireball'],
  comet_grove: ['Solar Comet', 'Venom', "the Ironwood Staff's bolt"],
  helix_glass: ['Helix Drive', 'Aurora', "the Ironglass Conduit's bolt"],
  helix_storm: ['Helix Drive', 'Iris', 'the thunder arrow'],
  needle: ['Frost Needle', 'Pearl', 'the ice arrow'],
  swarm: ['Star Swarm', 'Dream', "any other staff's bolt"],
  tesla: ['Tesla Orb', 'Aurora', 'chain lightning, a storm-charged staff'],
  winter: ['Winter Crown', 'Pearl', 'frost bursting up'],
  pool_fire: ['Summoning Pool', 'Solar', "a fire skill's casting circle"],
  pool_frost: ['Summoning Pool', 'Pearl', "a frost or storm skill's casting circle"],
  pool_grove: ['Summoning Pool', 'Mint', "a staff skill's casting circle"],
};

const html = fs.readFileSync(path.join(SOURCE, 'Nova', 'Nova-Orbit.html'), 'utf8');
const code = html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'));
const ctx = { Math, Array, Float32Array, Uint16Array, Uint8Array, Uint32Array, TextEncoder, JSON, Object, Number, Infinity };
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(code, ctx);
const { Orbit } = ctx;

const DEST = path.join(OUT, 'vfx', 'orbit');
fs.mkdirSync(DEST, { recursive: true });
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const index = {};
let total = 0;
for (const [id, [name, palette]] of Object.entries(ORBIT)) {
  const item = Orbit.catalog.find((a) => a.name === name);
  const glb = Orbit.glb(Orbit.create(item.i, palette));
  const doc = await io.readBinary(new Uint8Array(glb));
  await doc.transform(weld(), dedup(), resample({ tolerance: 2e-3 }), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const file = path.join(DEST, `${id}.glb`);
  await io.write(file, doc);
  const n = fs.statSync(file).size;
  total += n;
  index[id] = { clip: item.id, duration: item.duration, loop: item.loop };
  console.log(id, name, palette, (n / 1024).toFixed(0), 'KB');
}
fs.writeFileSync(path.join(DEST, 'orbit.json'), JSON.stringify(index, null, 1) + '\n');
console.log('total', (total / 1024).toFixed(0), 'KB');
