// A humanoid rigged elsewhere (not by Mixamo) → a game character that every Mixamo clip drives (14 Dec 2026: Muru's
// Stelae Knight for the Sow).
//
// The game's clips are rotations relative to a Mixamo rest pose, applied in each bone's own frame (retarget.mjs), so
// they only move a skeleton whose bones have Mixamo's axes and rest in a T. A rig from Maya or Blender has other axes and
// often rests in an A. So, without moving a single vertex:
//   1. the body is put in centimetres, feet on y = 0 (the bind frame three.js uses: each bone's bind is the inverse of
//      its inverse-bind matrix, in the mesh's own space);
//   2. each bone is given the Y Bot's axes, turned so its length runs where this body's bone does: that is its new bind;
//   3. its rest is the Y Bot's T: every bone at the Y Bot's rotation, keeping its own length. At rest the body straightens
//      into a T, and a clip then moves it as it moves any Mixamo character.
// The rig's bone names lose their prefix and number ('QuickRigCharacter_LeftArm_014' → 'LeftArm'). A weapon skinned to
// a bone of its own comes out as a separate prop: its grip at the origin, its blade down −y, in metres (as Weapons.ts
// lays out a sword), to be put in the right hand.
//
// Usage: node humanoid.mjs <in.glb> <id> "<name>" [--prop=<joint name>] [--ratio=0.6]
import fs from 'node:fs';
import crypto from 'node:crypto';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, simplify, weld, quantize, meshopt, textureCompress, metalRough } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import * as THREE from 'three';
import { OUT } from './paths.mjs';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const [src, id, name] = args;
const propJoint = (process.argv.find((a) => a.startsWith('--prop=')) ?? '').slice(7) || null;
const ratio = +((process.argv.find((a) => a.startsWith('--ratio=')) ?? '--ratio=1').slice(8));
await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const plain = (s) => s.replace(/^mixamorig:?/, '').replace(/^QuickRigCharacter_/, '').replace(/_\d+$/, '');
const m4 = (a) => new THREE.Matrix4().fromArray(a);

// ---- The Y Bot's rest: each bone's rotation in the world.
const ybot = await io.read(`${OUT}/ybot.glb`);
const yRot = new Map();
for (const n of ybot.getRoot().listNodes()) {
  const q = new THREE.Quaternion();
  m4(n.getWorldMatrix()).decompose(new THREE.Vector3(), q, new THREE.Vector3());
  yRot.set(plain(n.getName()), q);
}
const yPos = new Map(ybot.getRoot().listNodes().map((n) => [plain(n.getName()), new THREE.Vector3().setFromMatrixPosition(m4(n.getWorldMatrix()))]));

const doc = await io.read(src);
const root = doc.getRoot();
await doc.transform(metalRough());
const skinned = root.listNodes().filter((n) => n.getSkin() && n.getMesh());
// The body is the skin with the most joints; a prop is the skin whose joints include --prop.
const bodyNode = skinned.sort((a, b) => b.getSkin().listJoints().length - a.getSkin().listJoints().length)[0];
const propNode = propJoint ? skinned.find((n) => n !== bodyNode && n.getSkin().listJoints().some((j) => j.getName() === propJoint)) : null;

// ---- 1. The bind frame, in centimetres with the feet on y = 0.
const skin = bodyNode.getSkin();
const joints = skin.listJoints();
const ibm = skin.getInverseBindMatrices();
// The mesh node's own turn, baked in: a mesh whose up is +z in its own space (Meshy's, 14 Dec 2026) comes out y-up.
const spinBody = new THREE.Quaternion();
m4(bodyNode.getWorldMatrix()).decompose(new THREE.Vector3(), spinBody, new THREE.Vector3());
const spinM = new THREE.Matrix4().makeRotationFromQuaternion(spinBody);
const bind = joints.map((_, i) => {
  const a = [];
  ibm.getElement(i, a);
  return spinM.clone().multiply(m4(a).invert());
});
const prim = bodyNode.getMesh().listPrimitives();
let minY = Infinity;
let maxY = -Infinity;
for (const p of prim) {
  const pos = p.getAttribute('POSITION');
  const a = [];
  for (let i = 0; i < pos.getCount(); i++) {
    pos.getElement(i, a);
    const y = new THREE.Vector3().fromArray(a).applyQuaternion(spinBody).y;
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
}
const lift = -minY;
const P = bind.map((b) => new THREE.Vector3().setFromMatrixPosition(b).add(new THREE.Vector3(0, lift, 0)));
const names = joints.map((j) => plain(j.getName()));
const at = (n) => names.indexOf(n);

// ---- 2. New binds: the Y Bot's axes, turned along this body's bones.
const MAIN_CHILD = {
  Hips: 'Spine', Spine: 'Spine1', Spine1: 'Spine2', Spine2: 'Neck', Neck: 'Head',
  LeftShoulder: 'LeftArm', LeftArm: 'LeftForeArm', LeftForeArm: 'LeftHand',
  RightShoulder: 'RightArm', RightArm: 'RightForeArm', RightForeArm: 'RightHand',
  LeftUpLeg: 'LeftLeg', LeftLeg: 'LeftFoot', LeftFoot: 'LeftToeBase',
  RightUpLeg: 'RightLeg', RightLeg: 'RightFoot', RightFoot: 'RightToeBase',
};
const parentIndex = joints.map((j) => joints.indexOf(j.getParentNode()));
const order = [];
const visit = (i) => {
  if (order.includes(i)) return;
  if (parentIndex[i] >= 0) visit(parentIndex[i]);
  order.push(i);
};
joints.forEach((_, i) => visit(i));
const turn = new Array(joints.length).fill(null);
const newBindRot = new Array(joints.length);
for (const i of order) {
  const n = names[i];
  const yq = yRot.get(n);
  const c = MAIN_CHILD[n];
  let R = null;
  if (yq && c && at(c) >= 0 && yPos.has(c)) {
    const dk = P[at(c)].clone().sub(P[i]).normalize();
    const dy = yPos.get(c).clone().sub(yPos.get(n)).normalize();
    R = new THREE.Quaternion().setFromUnitVectors(dy, dk);
  } else if (parentIndex[i] >= 0) R = turn[parentIndex[i]];
  turn[i] = R ?? new THREE.Quaternion();
  newBindRot[i] = yq ? turn[i].clone().multiply(yq) : new THREE.Quaternion();
}
const newBind = joints.map((_, i) => new THREE.Matrix4().compose(P[i], newBindRot[i], new THREE.Vector3(1, 1, 1)));

// ---- 3. The rest: the Y Bot's rotations, each bone keeping its length (its offset in its parent's new bind frame).
const restWorld = new Array(joints.length);
for (const i of order) {
  const n = names[i];
  const q = yRot.get(n)?.clone() ?? newBindRot[i].clone();
  const pi = parentIndex[i];
  let p;
  if (pi < 0) p = P[i].clone();
  else {
    const off = P[i].clone().sub(P[pi]).applyQuaternion(newBindRot[pi].clone().invert());
    p = new THREE.Vector3().setFromMatrixPosition(restWorld[pi]).add(off.applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(restWorld[pi])));
  }
  restWorld[i] = new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1));
}

// ---- The new document: a root, the skeleton under it, the body (vertices lifted to the feet) and its skin.
const out = new Document();
const buf = out.createBuffer();
const scene = out.createScene('Character');
const nodes = joints.map((j, i) => out.createNode(names[i] === '_rootJoint' || names[i] === 'rootJoint' ? 'Root' : names[i]));
for (const i of order) {
  const pi = parentIndex[i];
  const local = pi < 0 ? restWorld[i].clone() : restWorld[pi].clone().invert().multiply(restWorld[i]);
  const t = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  local.decompose(t, q, s);
  nodes[i].setTranslation(t.toArray()).setRotation(q.toArray()).setScale([1, 1, 1]);
  if (pi < 0) scene.addChild(nodes[i]);
  else nodes[pi].addChild(nodes[i]);
}
const newSkin = out.createSkin(`${id}_skin`);
for (const n of nodes) newSkin.addJoint(n);
const ibmArr = new Float32Array(joints.length * 16);
newBind.forEach((m, i) => ibmArr.set(m.clone().invert().toArray(), i * 16));
newSkin.setInverseBindMatrices(out.createAccessor().setType('MAT4').setArray(ibmArr).setBuffer(buf));

/** Copy a primitive's attributes into the new document (positions moved by `move`, normals turned by `spin`). */
async function copyPrimitive(p, move, spin, keepSkin, D = out, B = buf) {
  const np = D.createPrimitive();
  for (const sem of p.listSemantics()) {
    if (!keepSkin && (sem.startsWith('JOINTS') || sem.startsWith('WEIGHTS'))) continue;
    if (!['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'].includes(sem)) continue;
    const a = p.getAttribute(sem);
    let arr = a.getArray().slice();
    if (a.getNormalized() || !(arr instanceof Float32Array)) {
      if (sem === 'JOINTS_0') arr = Uint16Array.from(arr);
      else {
        const f = new Float32Array(a.getCount() * a.getElementSize());
        const e = [];
        for (let i = 0; i < a.getCount(); i++) {
          a.getElement(i, e);
          f.set(e, i * a.getElementSize());
        }
        arr = f;
      }
    }
    if (sem === 'POSITION' && move) for (let i = 0; i < arr.length; i += 3) {
      const v = new THREE.Vector3(arr[i], arr[i + 1], arr[i + 2]).applyMatrix4(move);
      arr[i] = v.x; arr[i + 1] = v.y; arr[i + 2] = v.z;
    }
    if (sem === 'NORMAL' && spin) for (let i = 0; i < arr.length; i += 3) {
      const v = new THREE.Vector3(arr[i], arr[i + 1], arr[i + 2]).applyQuaternion(spin).normalize();
      arr[i] = v.x; arr[i + 1] = v.y; arr[i + 2] = v.z;
    }
    np.setAttribute(sem, D.createAccessor().setType(a.getType()).setArray(arr).setBuffer(B));
  }
  const idx = p.getIndices();
  if (idx) np.setIndices(D.createAccessor().setType('SCALAR').setArray(Uint32Array.from(idx.getArray())).setBuffer(B));
  // The colour picture only (seen from a few metres; the game lights it).
  const m = p.getMaterial();
  const mat = D.createMaterial(m?.getName() ?? 'body').setMetallicFactor(0.2).setRoughnessFactor(0.7);
  const tex = m?.getBaseColorTexture();
  if (tex) mat.setBaseColorTexture(D.createTexture(tex.getName()).setImage(tex.getImage()).setMimeType(tex.getMimeType()));
  np.setMaterial(mat);
  return np;
}
const mesh = out.createMesh(id);
for (const p of prim) mesh.addPrimitive(await copyPrimitive(p, new THREE.Matrix4().makeTranslation(0, lift, 0).multiply(spinM), spinBody, true));
scene.addChild(out.createNode(`${id}_body`).setMesh(mesh).setSkin(newSkin));

await out.transform(
  dedup(),
  weld(),
  ...(ratio < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.002 })] : []),
  prune(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 82 }),
  quantize({ quantizeNormal: 10, quantizeTexcoord: 12, quantizePosition: 14 }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
);
const file = `${OUT}/${id}.glb`;
fs.writeFileSync(file, await io.writeBinary(out));

// ---- The manifest: height, hips and hand, as character.mjs measures them.
const manifestPath = `${OUT}/manifest.json`;
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const heightCm = maxY - minY;
const yb = manifest.characters.ybot;
manifest.characters[id] = {
  file: `${id}.glb`,
  v: crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 10),
  name,
  heightCm: +heightCm.toFixed(2),
  hipsY: +new THREE.Vector3().setFromMatrixPosition(restWorld[at('Hips')]).y.toFixed(2),
  // No finger bones to measure: the Y Bot's hand, scaled to this body.
  handLenCm: +(yb.handLenCm * (heightCm / yb.heightCm)).toFixed(2),
  ...(propNode ? { prop: `${id}_prop.glb` } : {}),
};
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 1) + "\n");
console.log(`${id}: ${(fs.statSync(file).size / 1024).toFixed(0)} KB, height ${heightCm.toFixed(0)} cm, hips ${manifest.characters[id].hipsY}`);

// ---- The prop: its own mesh, grip at the origin, blade down −y, in metres.
if (propNode) {
  const pskin = propNode.getSkin();
  const pj = pskin.listJoints();
  const k = pj.findIndex((j) => j.getName() === propJoint);
  const a = [];
  pskin.getInverseBindMatrices().getElement(k, a);
  const pivot = new THREE.Vector3().setFromMatrixPosition(m4(a).invert());
  const pprims = propNode.getMesh().listPrimitives();
  // Which way the blade runs from the grip: toward the far end of the mesh.
  const box = new THREE.Box3();
  for (const p of pprims) {
    const pos = p.getAttribute('POSITION');
    const e = [];
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, e);
      box.expandByPoint(new THREE.Vector3().fromArray(e));
    }
  }
  const size = box.getSize(new THREE.Vector3());
  const axis = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z';
  // Which end is the hilt: the crossguard is the widest slice across the blade's length, and the hilt is the end nearest
  // it (the bone a rig hangs a sword from can sit at either end: the Stelae Knight's is at the tip, 14 Dec 2026).
  const SLICES = 60;
  const lo = box.min[axis];
  const len = size[axis];
  const width = new Array(SLICES).fill(0).map(() => new THREE.Box3());
  const across = axis === 'y' ? 'x' : 'y';
  const across2 = axis === 'z' ? 'x' : 'z';
  for (const p of pprims) {
    const pos = p.getAttribute('POSITION');
    const e = [];
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, e);
      const v = new THREE.Vector3().fromArray(e);
      const k = Math.min(SLICES - 1, Math.floor(((v[axis] - lo) / len) * SLICES));
      width[k].expandByPoint(v);
    }
  }
  const spans = width.map((w) => (w.isEmpty() ? 0 : Math.max(w.max[across] - w.min[across], w.max[across2] - w.min[across2])));
  const widest = spans.indexOf(Math.max(...spans));
  // Which side of the guard is the hilt: the handle is the worked side (wraps, bands, a pommel), far more vertices for
  // its length than a blade's long flat faces. (14 Dec 2026: the Stelae Knight's guard sits near the middle, so "the end
  // nearest the guard" guessed the wrong side and the Sow held the sword by its blade.)
  const counts = new Array(SLICES).fill(0);
  for (const p of pprims) {
    const pos = p.getAttribute('POSITION');
    const e = [];
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, e);
      counts[Math.min(SLICES - 1, Math.floor(((e[axis === 'x' ? 0 : axis === 'y' ? 1 : 2] - lo) / len) * SLICES))]++;
    }
  }
  const density = (from, to) => counts.slice(from, to).reduce((a, b) => a + b, 0) / Math.max(1, to - from);
  const hiltAtMax = density(widest + 1, SLICES) > density(0, widest);
  // The guard's edge on the hilt's side (the Stelae Knight's guard is a wide piece halfway along, over a long handle).
  let guardSlice = widest;
  while (guardSlice + (hiltAtMax ? 1 : -1) >= 0 && guardSlice + (hiltAtMax ? 1 : -1) < SLICES && spans[guardSlice + (hiltAtMax ? 1 : -1)] >= 0.6 * spans[widest]) guardSlice += hiltAtMax ? 1 : -1;
  const guardAt = lo + ((guardSlice + (hiltAtMax ? 1 : 0)) / SLICES) * len;
  const hiltEnd = hiltAtMax ? box.max[axis] : box.min[axis];
  // The blade runs from the guard away from the hilt.
  const along = new THREE.Vector3();
  along[axis] = hiltAtMax ? -1 : 1;
  const spin = new THREE.Quaternion().setFromUnitVectors(along, new THREE.Vector3(0, -1, 0));
  // The hand takes the handle a little below the guard (30% of the way to the pommel).
  pivot.copy(box.getCenter(new THREE.Vector3()));
  pivot[axis] = guardAt + (hiltEnd - guardAt) * 0.3;
  const move = new THREE.Matrix4().makeScale(0.01, 0.01, 0.01).multiply(new THREE.Matrix4().makeRotationFromQuaternion(spin)).multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
  const propDoc = new Document();
  const pbuf = propDoc.createBuffer();
  const pscene = propDoc.createScene(`${id}_prop`);
  const pmesh = propDoc.createMesh(`${id}_prop`);
  for (const p of pprims) pmesh.addPrimitive(await copyPrimitive(p, move, spin, false, propDoc, pbuf));
  pscene.addChild(propDoc.createNode(`${id}_prop`).setMesh(pmesh));
  await propDoc.transform(dedup(), weld(), prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 82 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const pfile = `${OUT}/${id}_prop.glb`;
  fs.writeFileSync(pfile, await io.writeBinary(propDoc));
  // Its own version in the manifest, so a new sword isn't kept from the cache under the body's version.
  const mf = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  mf.characters[id].propV = crypto.createHash('sha256').update(fs.readFileSync(pfile)).digest('hex').slice(0, 10);
  fs.writeFileSync(manifestPath, JSON.stringify(mf, null, 1) + "\n");
  console.log(`${id}_prop: ${(fs.statSync(pfile).size / 1024).toFixed(0)} KB, ${(size[axis] / 100).toFixed(2)} m long; guard at slice ${guardSlice} of ${SLICES}, hilt at the ${hiltAtMax ? 'max' : 'min'} end; grip to tip ${(Math.abs((hiltAtMax ? box.min : box.max)[axis] - pivot[axis]) / 100).toFixed(2)} m`);
}
