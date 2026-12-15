// Quaternius's Universal Animation Library (CC0, supplied 14 Dec 2026) as clips for the game's library.
//
// The game's clips are, per bone, a rotation relative to that bone's rest in a Mixamo rig, applied in the bone's own
// frame (retarget.mjs). The UAL is on an Unreal-style mannequin (pelvis, spine_01, upperarm_l...) with other axes, so its
// rotations can't be copied across. Instead a Y Bot is driven by it: each UAL bone's turn away from its T rest, taken in
// the world, is given to the matching Y Bot bone from the Y Bot's T rest (both stand in a T, face +z, left hand at +x).
// The Y Bot's resulting local rotations, relative to its rest, are the clip, exactly as a Mixamo clip is stored, so
// every character in the game plays it. Sampled like lib.mjs sampleClip (30 fps, hip offsets in hip heights, the clip's
// own travel removed, hand and foot speeds for the strike's peak).
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { EFFECTORS } from './lib.mjs';
import { OUT, SOURCE } from './paths.mjs';

const FPS = 30;
export const UAL_FILE = `${SOURCE}/Universal_Animation_Library/UAL1_Standard.glb`;

/** UAL bone → Mixamo bone. */
const SIDE = { l: 'Left', r: 'Right' };
const MAP = { pelvis: 'Hips', spine_01: 'Spine', spine_02: 'Spine1', spine_03: 'Spine2', neck_01: 'Neck', Head: 'Head' };
for (const s of ['l', 'r']) {
  const S = SIDE[s];
  Object.assign(MAP, {
    [`clavicle_${s}`]: `${S}Shoulder`, [`upperarm_${s}`]: `${S}Arm`, [`lowerarm_${s}`]: `${S}ForeArm`, [`hand_${s}`]: `${S}Hand`,
    [`thigh_${s}`]: `${S}UpLeg`, [`calf_${s}`]: `${S}Leg`, [`foot_${s}`]: `${S}Foot`, [`ball_${s}`]: `${S}ToeBase`,
  });
  for (const [f, F] of [['index', 'Index'], ['middle', 'Middle'], ['ring', 'Ring'], ['pinky', 'Pinky'], ['thumb', 'Thumb']])
    for (const k of [1, 2, 3]) MAP[`${f}_0${k}_${s}`] = `${S}Hand${F}${k}`;
}
const FROM = Object.fromEntries(Object.entries(MAP).map(([u, m]) => [m, u]));

async function load(file, meshopt = false) {
  const buf = fs.readFileSync(file);
  const loader = new GLTFLoader();
  if (meshopt) loader.setMeshoptDecoder(MeshoptDecoder);
  return new Promise((res, rej) => loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej));
}

let cache = null;
async function sources() {
  if (cache) return cache;
  const ual = await load(UAL_FILE);
  const ybot = await load(`${OUT}/ybot.glb`, true);
  ual.scene.updateMatrixWorld(true);
  ybot.scene.updateMatrixWorld(true);
  const ybones = {};
  ybot.scene.traverse((o) => o.isBone && (ybones[o.name.replace(/^mixamorig:?/, '')] = o));
  // The Y Bot's rest, local and world, and its bones parents-first.
  const order = [];
  const seen = new Set();
  const visit = (b) => {
    if (seen.has(b.name)) return;
    if (b.parent?.isBone) visit(b.parent);
    seen.add(b.name);
    order.push(b);
  };
  Object.values(ybones).forEach(visit);
  const yRestLocal = Object.fromEntries(Object.entries(ybones).map(([n, b]) => [n, b.quaternion.clone()]));
  const yRestWorld = Object.fromEntries(Object.entries(ybones).map(([n, b]) => [n, b.getWorldQuaternion(new THREE.Quaternion())]));
  const uRestWorld = {};
  const uRestPos = {};
  ual.scene.traverse((o) => {
    if (o.isBone) {
      uRestWorld[o.name] = o.getWorldQuaternion(new THREE.Quaternion());
      uRestPos[o.name] = o.getWorldPosition(new THREE.Vector3());
    }
  });
  cache = { ual, ybones, order, yRestLocal, yRestWorld, uRestWorld, uRestPos };
  return cache;
}

/** The UAL's clip names. */
export async function ualClipNames() {
  return (await sources()).ual.animations.map((a) => a.name);
}

/** One UAL clip, sampled as lib.mjs sampleClip samples a Mixamo one (same shape of result). */
export async function sampleUal(name) {
  const { ual, ybones, order, yRestLocal, yRestWorld, uRestWorld, uRestPos } = await sources();
  const clip = ual.animations.find((a) => a.name === name);
  if (!clip) throw new Error(`no UAL clip ${name}`);
  const root = ual.scene;
  const bone = (n) => root.getObjectByName(n);
  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const hipH = uRestPos.pelvis.y;
  const frames = Math.max(2, Math.round(clip.duration * FPS) + 1);
  const names = order.map((b) => b.name.replace(/^mixamorig:?/, '')).filter((n) => FROM[n]);
  const q = Object.fromEntries(names.map((n) => [n, []]));
  const hips = [];
  const eff = Object.fromEntries(EFFECTORS.map((e) => [e, []]));
  const world = {};
  const tmp = new THREE.Quaternion();
  for (let f = 0; f < frames; f++) {
    const t = Math.min(clip.duration - 1e-4, f / FPS);
    action.time = t;
    mixer.update(0);
    root.updateMatrixWorld(true);
    for (const b of order) {
      const n = b.name.replace(/^mixamorig:?/, '');
      const u = FROM[n];
      // Its world rotation: the UAL bone's turn from rest, on the Y Bot's rest; an unmapped bone keeps its rest under
      // its parent.
      const parentWorld = b.parent?.isBone ? world[b.parent.name.replace(/^mixamorig:?/, '')] : b.parent.getWorldQuaternion(new THREE.Quaternion());
      if (u && bone(u)) {
        const turn = bone(u).getWorldQuaternion(tmp).clone().multiply(uRestWorld[u].clone().invert());
        world[n] = turn.multiply(yRestWorld[n]);
      } else world[n] = parentWorld.clone().multiply(yRestLocal[n]);
      if (q[n]) {
        const local = parentWorld.clone().invert().multiply(world[n]);
        const d = yRestLocal[n].clone().invert().multiply(local);
        q[n].push([d.x, d.y, d.z, d.w]);
      }
    }
    const p = bone('pelvis').getWorldPosition(new THREE.Vector3());
    hips.push([(p.x - uRestPos.pelvis.x) / hipH, (p.y - uRestPos.pelvis.y) / hipH, (p.z - uRestPos.pelvis.z) / hipH]);
    for (const e of EFFECTORS) {
      const u = FROM[e];
      if (!bone(u)) continue;
      eff[e].push(bone(u).getWorldPosition(new THREE.Vector3()).divideScalar(hipH).toArray());
    }
  }
  // As sampleClip: the clip's own travel taken out (the game moves characters itself), sway kept; effector speeds.
  const a = hips[0].slice();
  const z = hips[hips.length - 1].slice();
  for (let f = 0; f < frames; f++) {
    const k = f / (frames - 1);
    const dx = a[0] + (z[0] - a[0]) * k;
    const dz = a[2] + (z[2] - a[2]) * k;
    hips[f][0] -= dx;
    hips[f][2] -= dz;
    for (const e of EFFECTORS) if (eff[e][f]) {
      eff[e][f][0] -= dx;
      eff[e][f][2] -= dz;
    }
  }
  const speed = {};
  for (const e of EFFECTORS) {
    const pts = eff[e];
    if (!pts.length) continue;
    const s = pts.map((p, i) => (i === 0 ? 0 : Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]) * FPS));
    speed[e] = s.map((_, i) => (s[Math.max(0, i - 1)] + 2 * s[i] + s[Math.min(s.length - 1, i + 1)]) / 4);
  }
  const dur = (frames - 1) / FPS;
  return { duration: dur, fps: FPS, frames, q, hips, speed, travel: [(z[0] - a[0]) / dur, (z[2] - a[2]) / dur], eff };
}
