// Convert ONE character and add it to apps/web/public/models/manifest.json, keeping every other character and the
// animation library as they are (build.mjs rebuilds everything, which needs every source pack).
// Usage: node add-character.mjs <id> "<file in source-assets/AF Zipped>" "<display name>" [--base] [--flip-v] [--dir=<folder>]
//   --small: 512 px textures; --join: merge primitives that share a material; --thin=<ratio>: fewer triangles.
//   --flip-v: newer Mixamo downloads whose textures come out on the wrong parts of the body (character.mjs says why).
//   --base: a base body (docs/armour-lab.md): the game loads it only where it's used, not at start-up.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { convertCharacter } from './character.mjs';
import { OUT, SOURCE } from './paths.mjs';

const [id, file, name] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const base = process.argv.includes('--base');
const flipV = process.argv.includes('--flip-v');
// --bind: put the bones back in their bind pose first (an animation downloaded with its skin stands in the clip's pose).
const bindPose = process.argv.includes('--bind');
// --texture=<colour.png>[,<alpha.png>]: pictures kept beside the FBX instead of in it.
const texArg = (process.argv.find((a) => a.startsWith('--texture=')) ?? '').slice(10);
const texture = texArg ? { color: texArg.split(',')[0], alpha: texArg.split(',')[1] } : null;
// --small: 512 px textures (enemies seen at a distance); --join: merge primitives that share a material.
const texSize = process.argv.includes('--small') ? 512 : 1024;
const joinPrims = process.argv.includes('--join');
// --thin=0.5: keep about half the triangles (very dense downloads).
const simplifyRatio = +((process.argv.find((a) => a.startsWith('--thin=')) ?? '--thin=1').slice(7));
// Where the file is, under source-assets (default: AF Zipped).
const dir = (process.argv.find((a) => a.startsWith('--dir=')) ?? '--dir=AF Zipped').slice(6);
if (!id || !file || !name) {
  console.error('Usage: node add-character.mjs <id> "<file>" "<name>" [--base]');
  process.exit(1);
}
const src = `${SOURCE}/${dir}/${file}`;
const out = `${OUT}/${id}.glb`;
const m = await convertCharacter({ src, out, flipV, texSize, joinPrims, simplifyRatio, bindPose, texture });
const manifestPath = `${OUT}/manifest.json`;
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const v = crypto.createHash('sha256').update(fs.readFileSync(out)).digest('hex').slice(0, 10);
manifest.characters[id] = {
  file: `${id}.glb`,
  v,
  name,
  heightCm: +m.heightCm.toFixed(2),
  hipsY: +m.hipsY.toFixed(2),
  handLenCm: +m.handLenCm.toFixed(2),
  ...(m.hand ? { hand: { grip: m.hand.grip.map((x) => +x.toFixed(3)), dir: m.hand.dir.map((x) => +x.toFixed(4)), width: m.hand.width.map((x) => +x.toFixed(4)) } } : {}),
  ...(base ? { base: true } : {}),
};
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + '\n');
console.log(id, (m.bytes / 1024).toFixed(0), 'KB', 'height', m.heightCm.toFixed(1), base ? '(base body)' : '');
