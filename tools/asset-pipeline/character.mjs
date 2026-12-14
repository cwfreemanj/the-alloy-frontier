// Convert a Mixamo character FBX into a game-ready GLB (one skeleton, plain bone names,
// webp textures at <=1024px, meshopt-compressed) plus metadata.
import { blobStore, parseFile, strip } from './lib.mjs';
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, simplify, weld, quantize, meshopt, textureCompress } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

/**
 * flipV: newer Mixamo downloads (Dec 2026: Ubrella, Nightshade, the Pumpkinhulk, the survivor, the vampire, the skeleton
 * zombie, Ch05, Ch25) embed their textures the other way up from the older ones, so their pictures land on the wrong
 * parts of the body unless the texture coordinates are turned over. Checked against Blender's import of the same files.
 */
export async function convertCharacter({ src, out, removeMeshes = [], measureProp = null, texSize = 1024, flipV = false, joinPrims = false, simplifyRatio = 1, bindPose = false, texture = null }) {
  const { root } = parseFile(src);
  root.updateMatrixWorld(true);
  // bindPose: an animation downloaded with its skin (the werewolf's Standing Idle, 14 Dec 2026) stands in the clip's
  // first frame, not the T it was bound in, and the game's clips are made for the T. Put its bones back in their bind.
  if (bindPose) {
    const posed = new Set();
    root.traverse((o) => {
      if (o.isSkinnedMesh && !posed.has(o.skeleton)) {
        o.skeleton.pose();
        posed.add(o.skeleton);
      }
    });
    root.updateMatrixWorld(true);
  }
  const skins = [];
  root.traverse((o) => o.isSkinnedMesh && skins.push(o));

  // ---- One canonical bone per name (FBXLoader gives each skin its own copy).
  skins.sort((a, b) => b.skeleton.bones.length - a.skeleton.bones.length);
  const canon = {};
  for (const s of skins) for (const b of s.skeleton.bones) canon[strip(b.name)] ??= b;
  const allBones = Object.values(canon);
  const canonSet = new Set(allBones);
  // Parent of a canonical bone: nearest ancestor with a different bone name, mapped to its canonical copy.
  const parentOf = (b) => {
    let p = b.parent;
    // (Bones are told by the mixamorig prefix, or, for a download whose bones lost it (the Giant (Mutant), 14 Dec 2026),
    // by being bones.)
    const isBone = (o) => /mixamorig/.test(o.name) || o.isBone;
    while (p && isBone(p) && strip(p.name) === strip(b.name)) p = p.parent;
    if (p && isBone(p)) return canon[strip(p.name)] ?? null;
    return null;
  };
  const worldOf = new Map(allBones.map((b) => [b, b.matrixWorld.clone()]));
  const out3 = new THREE.Group();
  out3.name = 'Character';
  const rels = allBones.map((b) => [b, parentOf(b)]);
  for (const [b] of rels) b.removeFromParent();
  for (const [b, p] of rels) {
    (p ?? out3).add(b);
  }
  // Restore rest transforms from world matrices (parent chain is now canonical).
  out3.updateMatrixWorld(true);
  const ordered = [];
  const visit = (o) => {
    if (canonSet.has(o)) ordered.push(o);
    o.children.forEach(visit);
  };
  visit(out3);
  for (const b of ordered) {
    const parentWorld = b.parent === out3 ? new THREE.Matrix4() : b.parent.matrixWorld;
    const local = parentWorld.clone().invert().multiply(worldOf.get(b));
    local.decompose(b.position, b.quaternion, b.scale);
    b.updateMatrixWorld(true);
  }
  // Drop stray non-canonical children (duplicate bone copies) left under canonical bones.
  for (const b of ordered) for (const c of [...b.children]) if (/mixamorig/.test(c.name) && !canonSet.has(c)) b.remove(c);
  for (const b of allBones) b.name = strip(b.name);

  // ---- Measure a prop (Maria's sword) in RightHand space, then remove props.
  let hand = null;
  const hips = canon.Hips;
  if (measureProp) {
    const prop = skins.find((s) => s.name === measureProp);
    const rh = canon.RightHand;
    const pts = [];
    const v = new THREE.Vector3();
    const inv = rh.matrixWorld.clone().invert();
    for (let i = 0; i < prop.geometry.attributes.position.count; i++) {
      v.fromBufferAttribute(prop.geometry.attributes.position, i).applyMatrix4(prop.matrixWorld).applyMatrix4(inv);
      pts.push(v.clone());
    }
    // Principal axis via power iteration on the covariance.
    const c = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(pts.length);
    const cov = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (const p of pts) {
      const d = [p.x - c.x, p.y - c.y, p.z - c.z];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) cov[i * 3 + j] += d[i] * d[j];
    }
    const pca = (exclude) => {
      let x = new THREE.Vector3(1, 0.3, 0.2);
      for (let k = 0; k < 64; k++) {
        if (exclude) x.addScaledVector(exclude, -x.dot(exclude));
        x = new THREE.Vector3(cov[0] * x.x + cov[1] * x.y + cov[2] * x.z, cov[3] * x.x + cov[4] * x.y + cov[5] * x.z, cov[6] * x.x + cov[7] * x.y + cov[8] * x.z).normalize();
      }
      if (exclude) x.addScaledVector(exclude, -x.dot(exclude)).normalize();
      return x;
    };
    let axis = pca(null);
    // Blade points away from the hand (origin).
    const proj = pts.map((p) => p.dot(axis));
    const far = Math.max(...proj);
    const near = Math.min(...proj);
    if (Math.abs(near) > Math.abs(far)) axis.negate();
    const proj2 = pts.map((p) => p.dot(axis));
    const lo = Math.min(...proj2);
    const hi = Math.max(...proj2);
    const width = pca(axis);
    // Grip: the point on the blade axis closest to the hand origin.
    const gripT = Math.max(lo, Math.min(hi, 0));
    const grip = c.clone().add(axis.clone().multiplyScalar(gripT - c.dot(axis)));
    hand = { grip: grip.toArray(), dir: axis.toArray(), width: width.toArray(), lengthCm: hi - lo, fromHandToTip: hi, fromHandToPommel: lo };
  }

  // ---- Rebind every skin to the canonical skeleton.
  const keep = [];
  for (const s of skins) {
    if (removeMeshes.includes(s.name) || s.geometry.attributes.position.count === 0) continue;
    const bones = s.skeleton.bones.map((b) => canon[strip(b.name)] ?? canon[b.name]);
    if (bones.some((b) => !b)) throw new Error(`unmapped bone in ${s.name}`);
    const world = s.matrixWorld.clone();
    s.removeFromParent();
    out3.add(s);
    world.decompose(s.position, s.quaternion, s.scale);
    s.updateMatrixWorld(true);
    s.bind(new THREE.Skeleton(bones, s.skeleton.boneInverses), s.matrixWorld);
    keep.push(s);
  }

  // ---- Materials: standard PBR, textures attached afterwards (by unique material name).
  const texJobs = new Map();
  let mi = 0;
  const conv = (m) => {
    const src = (t) => (t?.userData?.src ? t.userData.src : null);
    const sig = `${src(m.map)}|${src(m.normalMap)}|${src(m.emissiveMap)}|${m.transparent}`;
    if (!texJobs.has(sig)) {
      const name = `m${mi++}_${m.name.replace(/[^\w]/g, '')}`;
      const nm = new THREE.MeshStandardMaterial({ name, color: 0xffffff, roughness: 0.72, metalness: 0.08 });
      if (m.transparent) {
        nm.alphaTest = /spec/i.test(m.name) ? 0 : 0.5;
        nm.transparent = /spec/i.test(m.name);
        nm.side = THREE.DoubleSide;
      }
      if (m.emissiveMap) nm.emissive = new THREE.Color(0xffffff);
      texJobs.set(sig, { mat: nm, map: src(m.map), normal: src(m.normalMap), emissive: src(m.emissiveMap), alpha: !!m.transparent });
    }
    return texJobs.get(sig).mat;
  };
  for (const s of keep) {
    s.material = Array.isArray(s.material) ? s.material.map(conv) : conv(s.material);
    const g = s.geometry;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].includes(k)) g.deleteAttribute(k);
    g.morphAttributes = {};
    // Some downloads split one material over hundreds of runs of faces (Ch25: 458), and each run became its own draw
    // call: put each material's faces together, so there's one run per material.
    if (joinPrims && g.groups.length > 1 && !g.index) {
      const byMat = new Map();
      for (const gr of g.groups) {
        if (!byMat.has(gr.materialIndex)) byMat.set(gr.materialIndex, []);
        byMat.get(gr.materialIndex).push(gr);
      }
      const order = [...byMat.keys()].sort((a, b) => a - b);
      const groups = [];
      const remap = [];
      for (const mi of order) {
        const start = remap.length;
        for (const gr of byMat.get(mi)) for (let i = gr.start; i < gr.start + gr.count; i++) remap.push(i);
        groups.push({ start, count: remap.length - start, materialIndex: mi });
      }
      for (const k of Object.keys(g.attributes)) {
        const a = g.attributes[k];
        const arr = new a.array.constructor(remap.length * a.itemSize);
        remap.forEach((src, i) => { for (let c = 0; c < a.itemSize; c++) arr[i * a.itemSize + c] = a.array[src * a.itemSize + c]; });
        g.setAttribute(k, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
      }
      g.clearGroups();
      for (const gr of groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
    }
    if (flipV && g.attributes.uv) {
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    }
    s.castShadow = true;
  }

  // ---- Bind-pose measurements.
  out3.updateMatrixWorld(true);
  const box = new THREE.Box3();
  for (const s of keep) {
    s.geometry.computeBoundingBox();
    const v = new THREE.Vector3();
    const pos = s.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 7) box.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(s.matrixWorld));
  }
  // Stand it on y = 0: some downloads are centred on their middle (Meshy's, 14 Dec 2026: the werewolf's feet were half
  // its height below the ground). The hips are raised (not just the mesh), since a clip's hip motion is scaled by the
  // hips' rest height.
  if (Math.abs(box.min.y) > 0.02 * (box.max.y - box.min.y)) {
    const lift = -box.min.y;
    hips.position.y += lift;
    hips.updateMatrixWorld(true);
    box.min.y += lift;
    box.max.y += lift;
  }
  const meta = {
    heightCm: box.max.y - box.min.y,
    footY: box.min.y,
    hipsY: hips.position.y,
    hand,
    handLenCm: canon.RightHandMiddle1 ? canon.RightHandMiddle1.position.length() : 8,
  };

  // ---- Export.
  const glb = await new GLTFExporter().parseAsync(out3, { binary: true, onlyVisible: false, animations: [] });
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  await MeshoptEncoder.ready;
  const doc = await io.readBinary(new Uint8Array(glb));
  const R = doc.getRoot();
  for (const job of texJobs.values()) {
    const mat = R.listMaterials().find((m) => m.getName() === job.mat.name);
    if (!mat) continue;
    const tex = async (id, slot) => {
      const blob = id ? blobStore.get(id) : null;
      if (!blob) return null;
      const bytes = Buffer.from(await blob.arrayBuffer());
      const png = await sharp(bytes).png().toBuffer();
      const t = doc.createTexture(`${job.mat.name}_${slot}`).setImage(png).setMimeType('image/png');
      return t;
    };
    const base = await tex(job.map, 'base');
    if (base) mat.setBaseColorTexture(base);
    const nrm = await tex(job.normal, 'normal');
    if (nrm) mat.setNormalTexture(nrm);
    const em = await tex(job.emissive, 'emissive');
    if (em) mat.setEmissiveTexture(em).setEmissiveFactor([1, 1, 1]);
    if (job.alpha) mat.setAlphaMode(job.mat.transparent ? 'BLEND' : 'MASK').setAlphaCutoff(0.5).setDoubleSided(true);
  }
  // texture: a colour picture (and an alpha mask) kept beside the FBX rather than in it (the Giant (Mutant), 14 Dec 2026).
  // Put on before prune(), which would otherwise drop the texture coordinates nothing yet used.
  if (texture) {
    let img = sharp(fs.readFileSync(texture.color)).resize(texSize, texSize).removeAlpha();
    if (texture.alpha) {
      const a = await sharp(fs.readFileSync(texture.alpha)).resize(texSize, texSize).greyscale().raw().toBuffer();
      img = img.joinChannel(a, { raw: { width: texSize, height: texSize, channels: 1 } });
    }
    const t = doc.createTexture('base').setImage(await img.png().toBuffer()).setMimeType('image/png');
    for (const m of R.listMaterials()) {
      m.setBaseColorTexture(t).setBaseColorFactor([1, 1, 1, 1]);
      if (texture.alpha) m.setAlphaMode('MASK').setAlphaCutoff(0.5).setDoubleSided(true);
    }
  }
  await doc.transform(
    dedup(),
    prune(),
    weld(),
    // Very dense downloads (Ch05, Ch25: ~45,000 triangles) are thinned for enemies seen in numbers.
    ...(simplifyRatio < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio: simplifyRatio, error: 0.002 })] : []),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [texSize, texSize], quality: 82 }),
    quantize({ quantizeNormal: 10, quantizeTexcoord: 12, quantizePosition: 14 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  const bytes = await io.writeBinary(doc);
  fs.writeFileSync(out, bytes);
  return { ...meta, bytes: bytes.byteLength };
}
