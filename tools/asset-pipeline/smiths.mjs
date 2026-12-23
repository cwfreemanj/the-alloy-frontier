/**
 * Makes the two smiths' files (docs/gear-finish.md, "The smiths"): apps/web/public/models/smiths/<body>.bin, and
 * apps/web/src/entities/person/files.ts, which says which version of each the game asks for.
 *
 *   node tools/asset-pipeline/smiths.mjs            both, side by side
 *   node tools/asset-pipeline/smiths.mjs ybot       one
 *
 * The shapes are worked out by the game's own source (apps/web/src/entities/person/make), so the file and the code that
 * made it can be checked against each other (apps/web/test/smiths.test.ts).
 */
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const web = resolve(here, '../../apps/web');
const MAKE = join(web, 'src/entities/person/make');
const OUT = join(web, 'public/models/smiths');
const FILES = join(web, 'src/entities/person/files.ts');
export const SMITHS = ['ybot', 'xbot'];

/** What the smiths were made with: the maker's own source, whatever its line endings. */
export function madeWith() {
  const h = createHash('sha256');
  for (const f of readdirSync(MAKE).sort()) h.update(f).update(readFileSync(join(MAKE, f), 'utf8').replace(/\r\n/g, '\n'));
  return h.digest('hex').slice(0, 12);
}

/** The models' loaders in Node: files from disk, and no pictures (as apps/web/test/realModels.ts does). */
async function serveModels() {
  const THREE = await import('three');
  globalThis.Request = class {
    constructor(url) {
      this.url = url;
    }
  };
  globalThis.ProgressEvent ??= class {
    constructor(type, init = {}) {
      Object.assign(this, { type }, init);
    }
  };
  globalThis.fetch = async (input) => {
    const url = typeof input === 'object' && input && 'url' in input ? String(input.url) : String(input);
    const path = resolve(web, 'public/models', url.replace(/^.*\/models\//, '').replace(/\?.*$/, ''));
    return new Response(readFileSync(path), { status: 200 });
  };
  globalThis.self = globalThis;
  THREE.TextureLoader.prototype.load = (_url, onLoad) => {
    const t = new THREE.Texture();
    setTimeout(() => onLoad?.(t));
    return t;
  };
  delete globalThis.createImageBitmap;
}

/** A smith as bytes: a header, then its points and its faces, both packed by meshoptimizer. */
function pack(smith, made, E) {
  const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  const uv = { min: [Infinity, Infinity], max: [-Infinity, -Infinity] };
  let points = 0;
  let corners = 0;
  for (const { geometry: g } of smith.slots) {
    const [P, U] = [g.attributes.position, g.attributes.uv];
    for (let i = 0; i < P.count; i++) {
      for (let k = 0; k < 3; k++) {
        box.min[k] = Math.min(box.min[k], P.array[i * 3 + k]);
        box.max[k] = Math.max(box.max[k], P.array[i * 3 + k]);
      }
      for (let k = 0; k < 2; k++) {
        uv.min[k] = Math.min(uv.min[k], U.array[i * 2 + k]);
        uv.max[k] = Math.max(uv.max[k], U.array[i * 2 + k]);
      }
    }
    points += P.count;
    corners += g.index.count;
  }
  const STRIDE = 36;
  const bytes = new Uint8Array(points * STRIDE);
  const view = new DataView(bytes.buffer);
  const faces = new Uint32Array(corners);
  const slots = [];
  let v0 = 0;
  let f0 = 0;
  const unit = (x, a, b) => Math.max(0, Math.min(65535, Math.round(((x - a) / (b - a || 1)) * 65535)));
  for (const { name, geometry: g } of smith.slots) {
    const n = g.attributes.position.count;
    const own = Uint32Array.from(g.index.array);
    // In the order a graphics card likes them.
    const [to] = E.reorderMesh(own, true, true);
    const A = g.attributes;
    for (let i = 0; i < n; i++) {
      const o = (v0 + to[i]) * STRIDE;
      for (let k = 0; k < 3; k++) view.setUint16(o + k * 2, unit(A.position.array[i * 3 + k], box.min[k], box.max[k]), true);
      const l = Math.hypot(...[0, 1, 2].map((k) => A.normal.array[i * 3 + k])) || 1;
      for (let k = 0; k < 3; k++) view.setInt8(o + 8 + k, Math.round((A.normal.array[i * 3 + k] / l) * 127));
      for (let k = 0; k < 2; k++) view.setUint16(o + 12 + k * 2, unit(A.uv.array[i * 2 + k], uv.min[k], uv.max[k]), true);
      for (let k = 0; k < 4; k++) {
        bytes[o + 16 + k] = A.gearTint.array[i * 4 + k];
        bytes[o + 20 + k] = A.gearKind.array[i * 4 + k];
        bytes[o + 24 + k] = A.gearWear.array[i * 4 + k];
        bytes[o + 28 + k] = A.skinIndex.array[i * 4 + k];
      }
      // Shares as bytes that still add up to the whole.
      const w = [0, 1, 2, 3].map((k) => Math.round(A.skinWeight.array[i * 4 + k] * 255));
      w[w.indexOf(Math.max(...w))] += 255 - w.reduce((a, x) => a + x, 0);
      for (let k = 0; k < 4; k++) bytes[o + 32 + k] = w[k];
    }
    for (let i = 0; i < own.length; i++) faces[f0 + i] = v0 + own[i];
    slots.push({ name, start: f0, count: own.length });
    v0 += n;
    f0 += own.length;
  }
  const packed = [E.encodeVertexBufferLevel(bytes, points, STRIDE, 3, 0), E.encodeIndexBuffer(new Uint8Array(faces.buffer), corners, 4)];
  const head = Buffer.from(JSON.stringify({ made, bones: smith.bones, box, uv, points, corners, stride: STRIDE, lengths: packed.map((p) => p.length), slots }));
  const pad = (4 - (head.length % 4)) % 4;
  const size = Buffer.alloc(8);
  size.write('SMTH', 0, 'latin1');
  size.writeUInt32LE(head.length + pad, 4);
  // Zipped here, not by the server: it sends files as they are.
  return gzipSync(Buffer.concat([size, head, Buffer.alloc(pad, 32), ...packed]), { level: 9 });
}

function sayFiles() {
  const v = Object.fromEntries(SMITHS.filter((id) => existsSync(join(OUT, `${id}.bin`))).map((id) => [id, createHash('sha256').update(readFileSync(join(OUT, `${id}.bin`))).digest('hex').slice(0, 10)]));
  const text = `/** Which version of each smith's file the game asks for. Written by tools/asset-pipeline/smiths.mjs. */\nexport const SMITH_FILES: Record<string, string> = ${JSON.stringify(v, null, 2).replace(/"(\w+)":/g, '$1:').replace(/"/g, "'").replace(/'\n}/, "',\n}")};\n`;
  writeFileSync(FILES, text);
}

async function make(id) {
  await serveModels();
  const { createServer } = await import('vite');
  const { MeshoptSimplifier: S, MeshoptEncoder: E } = await import('meshoptimizer');
  await Promise.all([S.ready, E.ready]);
  const server = await createServer({ root: web, configFile: false, appType: 'custom', logLevel: 'error', cacheDir: join(web, 'node_modules/.vite-smiths'), server: { middlewareMode: true, hmr: false, watch: null, ws: false }, optimizeDeps: { noDiscovery: true } });
  try {
    const m = await server.ssrLoadModule('/src/entities/person/make/index.ts');
    if (!(await m.loadCharacters())) throw new Error('The models did not load.');
    const tools = {
      thin: (tris, at, attrs, per, weights, target, error) => S.simplifyWithAttributes(tris, at, 3, attrs, per, weights, null, Math.min(tris.length, target * 3), error, [])[0],
    };
    const smith = m.makeSmith(id, tools, (s) => console.log(`${id}  ${s}`));
    const file = pack(smith, madeWith(), E);
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `${id}.bin`), file);
    console.log(`${id}  ${(file.length / 1024).toFixed(0)} KB`);
  } finally {
    await server.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ids = process.argv.slice(2).filter((a) => SMITHS.includes(a));
  if (ids.length === 1) await make(ids[0]);
  else {
    const all = ids.length ? ids : SMITHS;
    const codes = await Promise.all(all.map((id) => new Promise((done) => spawn(process.execPath, [fileURLToPath(import.meta.url), id], { stdio: 'inherit' }).on('exit', done))));
    if (codes.some((c) => c !== 0)) process.exit(1);
  }
  sayFiles();
  process.exit(0);
}
