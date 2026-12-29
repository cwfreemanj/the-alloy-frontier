/**
 * The two smiths as people (docs/gear-finish.md, "The smiths"): a sculpted head, bare arms and real clothes, where there
 * used to be paint on a mannequin. They're made once, by make/ and tools/asset-pipeline/smiths.mjs, and loaded here from
 * one small file each.
 *
 * The mannequin is still there, every point, bone and weight of it, because armour, helmets and shields are all measured on
 * it; it just isn't drawn. The smith is skinned to the mannequin's own skeleton and marked `worn`, as armour is, so nothing
 * that measures the body takes it for the body. Without the file, the body keeps its paint (models/Person.ts).
 */
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { bindToBody, BodySkin } from '../ArmourSkin';
import { drawGrain } from '../finish/grain';
import { gearRoom } from '../finish/room';
import { GearMaterial } from '../finish/GearMaterial';
import type { CharacterBody } from '../models/Characters';
import { SMITH_FILES } from './files';
import { Over, ShellOver } from './plateOver';

/** The pieces a smith is made of: each is drawn, or not, by what's worn over it. */
export type SmithSlot = 'head' | 'hair' | 'chest' | 'shirt' | 'sleeves' | 'forearms' | 'wrists' | 'hands' | 'bib' | 'skirt' | 'belt' | 'waistband' | 'trousers' | 'hose' | 'boots';

/** What each kind of armour takes the place of. */
const UNDER: Record<string, SmithSlot[]> = {
  helmet: ['hair'],
  chest: ['chest', 'shirt', 'sleeves', 'forearms', 'bib', 'skirt', 'belt'],
  legs: ['trousers', 'hose', 'skirt'],
  gloves: ['hands', 'wrists'],
  boots: ['boots'],
};
/** The shells each piece of clothing gives way to (ShellOver): the trunk's, unless it says otherwise here. */
const MINDS: Partial<Record<SmithSlot, ReadonlyArray<ShellOver['of']>>> = {
  sleeves: ['arm'],
  forearms: ['arm'],
  wrists: ['arm'],
  hands: ['arm'],
  hose: ['boot'],
  boots: ['greave'],
};
/**
 * Everything worn armour takes the place of. A waistband shows under a shirt, and is gone only under a whole suit.
 * `bare`: the chest piece's sleeves stop short of the elbow (a woodland jerkin's do), so the shirt's come out from under them.
 * The hose show only in boots cut lower than the smith's own.
 */
const hiddenBy = (types: ReadonlySet<string>, bare: boolean): Set<SmithSlot> => {
  const out = new Set([...types].flatMap((t) => UNDER[t] ?? []));
  if (types.has('chest') && types.has('legs')) out.add('waistband');
  if (bare) (out.delete('sleeves'), out.delete('forearms'));
  if (!types.has('boots')) out.add('hose');
  return out;
};
/** Never drawn in under armour: a head and its hair fit inside a helmet and a collar as they are. */
const PROUD: ReadonlySet<SmithSlot> = new Set(['head', 'hair']);
/** Armour closer than this to a cloth has the cloth drawn in under it, by this much and over this far past its edge (metres). */
const TUCK = 0.026;
const FEATHER = 0.018;

interface Header {
  made: string;
  bones: string[];
  box: { min: number[]; max: number[] };
  uv: { min: number[]; max: number[] };
  points: number;
  corners: number;
  stride: number;
  lengths: [number, number];
  slots: Array<{ name: SmithSlot; start: number; count: number }>;
}
interface SmithFile {
  header: Header;
  attributes: Record<string, THREE.BufferAttribute>;
  bones: Uint8Array;
  index: Uint32Array;
}

const files = new Map<string, SmithFile>();
/** The file's own note of the source it was made with (smiths.test.ts). */
export const smithMade = (id: string): string | null => files.get(id)?.header.made ?? null;

/** Read a smith's file (tools/asset-pipeline/smiths.mjs, pack). */
export async function readSmith(zipped: ArrayBuffer): Promise<SmithFile> {
  const [bytes] = await Promise.all([new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), MeshoptDecoder.ready]);
  const all = new Uint8Array(bytes);
  if (new TextDecoder().decode(all.subarray(0, 4)) !== 'SMTH') throw new Error('Not a smith.');
  const long = new DataView(bytes).getUint32(4, true);
  const h = JSON.parse(new TextDecoder().decode(all.subarray(8, 8 + long))) as Header;
  const at = 8 + long;
  const raw = new Uint8Array(h.points * h.stride);
  MeshoptDecoder.decodeVertexBuffer(raw, h.points, h.stride, all.subarray(at, at + h.lengths[0]));
  const index = new Uint32Array(h.corners);
  MeshoptDecoder.decodeIndexBuffer(new Uint8Array(index.buffer), h.corners, 4, all.subarray(at + h.lengths[0], at + h.lengths[0] + h.lengths[1]));
  const n = h.points;
  const view = new DataView(raw.buffer);
  const position = new Float32Array(n * 3);
  const normal = new Int8Array(n * 4);
  const uv = new Float32Array(n * 2);
  const four = { gearTint: new Uint8Array(n * 4), gearKind: new Uint8Array(n * 4), gearWear: new Uint8Array(n * 4), bones: new Uint8Array(n * 4), shares: new Uint8Array(n * 4) };
  const unpack = (x: number, a: number, b: number): number => a + (x / 65535) * (b - a);
  for (let i = 0; i < n; i++) {
    const o = i * h.stride;
    for (let k = 0; k < 3; k++) position[i * 3 + k] = unpack(view.getUint16(o + k * 2, true), h.box.min[k], h.box.max[k]);
    for (let k = 0; k < 3; k++) normal[i * 4 + k] = view.getInt8(o + 8 + k);
    for (let k = 0; k < 2; k++) uv[i * 2 + k] = unpack(view.getUint16(o + 12 + k * 2, true), h.uv.min[k], h.uv.max[k]);
  }
  // The rest are four bytes each, copied as one number.
  const words = new Uint32Array(raw.buffer);
  const wide = h.stride / 4;
  Object.values(four).forEach((a, k) => {
    const to = new Uint32Array(a.buffer);
    for (let i = 0; i < n; i++) to[i] = words[i * wide + 4 + k];
  });
  return {
    header: h,
    index,
    bones: four.bones,
    attributes: {
      position: new THREE.BufferAttribute(position, 3),
      normal: new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(normal, 4), 3, 0, true) as unknown as THREE.BufferAttribute,
      uv: new THREE.BufferAttribute(uv, 2),
      gearTint: new THREE.BufferAttribute(four.gearTint, 4, true),
      gearKind: new THREE.BufferAttribute(four.gearKind, 4, true),
      gearWear: new THREE.BufferAttribute(four.gearWear, 4, true),
      skinWeight: new THREE.BufferAttribute(four.shares, 4, true),
    },
  };
}

/** Fetch the smiths (with the character models). One that doesn't come leaves its body painted. */
export async function loadSmiths(base: string): Promise<void> {
  await Promise.all([
    drawGrain(), // what they and all gear are drawn with
    ...Object.entries(SMITH_FILES).map(async ([id, v]) => {
      try {
        const res = await fetch(`${base}smiths/${id}.bin?v=${v}`);
        if (res.ok) files.set(id, await readSmith(await res.arrayBuffer()));
      } catch (e) {
        console.warn(`The ${id} smith is unavailable; painted instead.`, e);
      }
    }),
  ]);
}

/** A smith on one body. */
export interface Person {
  /** Its own copy of the material (a hit's flash shows on it). */
  materials: THREE.MeshStandardMaterial[];
  mesh: THREE.SkinnedMesh;
  /** The shirt as it lies at rest, never drawn: what a cape with no chest piece under it hangs clear of. */
  shirt(): THREE.SkinnedMesh;
  /** Dress for what's worn over it: armour by type, and the space it takes up (WornArmour's covers: rest pose, metres). */
  under(types: ReadonlySet<string>, covers?: THREE.Box3[]): void;
  /** Let go of what's this smith's alone (the body does its materials). */
  dispose(): void;
}

/** By body and what's left out: every smith dressed alike shares one. */
const dressed = new Map<string, THREE.BufferGeometry>();
function dressedAs(id: string, f: SmithFile, skin: BodySkin, hidden: ReadonlySet<SmithSlot>): THREE.BufferGeometry {
  const key = `${id}|${[...hidden].sort()}`;
  let g = dressed.get(key);
  if (g) return g;
  const whole = dressed.get(id) ?? new THREE.BufferGeometry();
  if (!dressed.has(id)) {
    for (const [name, a] of Object.entries(f.attributes)) whole.setAttribute(name, a);
    // Bones by this body's own numbers, as floats (models/skins.ts).
    const own = f.header.bones.map((b) => Math.max(0, skin.boneIndex(b)));
    whole.setAttribute('skinIndex', new THREE.BufferAttribute(Float32Array.from(f.bones, (b) => own[b]), 4));
    dressed.set(id, whole);
  }
  const slots = f.header.slots.filter((s) => !hidden.has(s.name));
  const index = new Uint32Array(slots.reduce((n, s) => n + s.count, 0));
  let o = 0;
  for (const s of slots) (index.set(f.index.subarray(s.start, s.start + s.count), o), (o += s.count));
  g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(whole.attributes)) g.setAttribute(name, a);
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.name = `smith ${key}`;
  dressed.set(key, g);
  return g;
}

/**
 * Let go of clothes drawn in for one smith. Only where their points lie is their own: the rest belongs to every smith
 * dressed alike, and three frees the buffer of whatever a geometry still holds when it's disposed.
 */
function letGo(g: THREE.BufferGeometry | null): void {
  if (!g) return;
  g.setIndex(null);
  for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
  g.dispose();
}

/** Give a base body its smith, and stop drawing the mannequin. Null without the smith's file. */
export function dressSmith(body: CharacterBody, id: 'ybot' | 'xbot'): Person | null {
  const f = files.get(id);
  const skin = f && BodySkin.of(body);
  if (!f || !skin) return null;
  const material = new GearMaterial(true);
  material.envMap = gearRoom();
  material.envMapIntensity = 0.75;
  const mesh = bindToBody(body, dressedAs(id, f, skin, hiddenBy(new Set(), false)), material, 'smith');
  if (!mesh) return null;
  // It's culled as the mannequin is: by a ball that holds the body in any pose.
  if (skin.target.boundingSphere) {
    mesh.boundingSphere = skin.target.boundingSphere.clone();
    mesh.frustumCulled = true;
  }
  body.root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (m.isSkinnedMesh && !m.userData.worn) m.visible = false;
  });
  const elbow = new THREE.Vector3().setFromMatrixPosition(skin.target.skeleton.boneInverses[skin.boneIndex('LeftForeArm')].clone().invert()).divideScalar(skin.f);
  let shirt: THREE.SkinnedMesh | null = null;
  let was = '';
  let drawnIn: THREE.BufferGeometry | null = null;
  return {
    materials: [material],
    mesh,
    shirt() {
      if (shirt) return shirt;
      const s = f.header.slots.find((x) => x.name === 'shirt')!;
      const P = f.attributes.position;
      const own = [...new Set(f.index.subarray(s.start, s.start + s.count))];
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(Float32Array.from(own.flatMap((i) => [P.getX(i), P.getY(i), P.getZ(i)])), 3));
      shirt = new THREE.SkinnedMesh(g);
      shirt.bindMatrix.copy(mesh.bindMatrix);
      return shirt;
    },
    under(types, covers = []) {
      const key = `${[...types].sort()}|${covers.map((c) => (c instanceof Over ? c.key : [...c.min.toArray(), ...c.max.toArray()].map((x) => x.toFixed(3))))}`;
      if (key === was) return;
      was = key;
      const hidden = hiddenBy(types, !covers.some((c) => c.distanceToPoint(elbow) < 0.01));
      const g = dressedAs(id, f, skin, hidden);
      const before = drawnIn;
      drawnIn = drawIn(g, f, skin, hidden, covers);
      mesh.geometry = drawnIn ?? g;
      letGo(before);
    },
    dispose() {
      if (!drawnIn) return;
      mesh.geometry = dressedAs(id, f, skin, hiddenBy(new Set(), false));
      letGo(drawnIn);
      drawnIn = null;
      was = '';
    },
  };
}

/** The clothes still showing, drawn in where armour lies over them. Null if none are. */
function drawIn(g: THREE.BufferGeometry, f: SmithFile, skin: BodySkin, hidden: ReadonlySet<SmithSlot>, covers: THREE.Box3[]): THREE.BufferGeometry | null {
  if (!covers.length) return null;
  const P = g.getAttribute('position');
  const N = g.getAttribute('normal');
  const toMetres = new THREE.Matrix4().makeScale(1 / skin.f, 1 / skin.f, 1 / skin.f).multiply(skin.target.bindMatrix);
  const back = toMetres.clone().invert();
  const at = Float32Array.from(P.array as Float32Array);
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const done = new Uint8Array(P.count);
  const overs = covers.filter((c) => c instanceof Over);
  const boxes = covers.filter((c) => !(c instanceof Over));
  let moved = 0;
  for (const s of f.header.slots) {
    if (hidden.has(s.name) || PROUD.has(s.name)) continue;
    // Alone under leg armour, a waistband only fills what would be a gap below the belt: well inside, whatever's over it.
    const fills = s.name === 'waistband' && hidden.has('trousers');
    const own = overs.filter((o) => !(o instanceof ShellOver) || (MINDS[s.name] ?? ['trunk']).includes(o.of));
    // What a shell stands in for: its box would draw a sleeve in past the arm inside it. And a full trouser leg falls over
    // the top of any boot as it does over the smith's own, so it's left as it lies.
    const instead = new Set(overs.flatMap((o) => (o instanceof ShellOver && s.name !== 'forearms' && (own.includes(o) || (o.of === 'boot' && s.name === 'trousers')) ? o.boxes : [])));
    let top = -Infinity;
    if (fills) for (let c = s.start; c < s.start + s.count; c++) top = Math.max(top, v.fromBufferAttribute(P, f.index[c]).applyMatrix4(toMetres).y);
    for (let c = s.start; c < s.start + s.count; c++) {
      const i = f.index[c];
      if (done[i]) continue;
      done[i] = 1;
      v.fromBufferAttribute(P, i).applyMatrix4(toMetres);
      let k = 0;
      for (const box of boxes) {
        if (instead.has(box)) continue;
        k = Math.max(k, 1 - box.distanceToPoint(v) / FEATHER);
        if (k >= 1) break;
      }
      if (fills) k = Math.min(1, Math.max(0, (top - v.y - 0.018) / 0.02));
      if (k > 0) {
        n.fromBufferAttribute(N, i).transformDirection(toMetres);
        // A finger or a wrist is thin: it's drawn in by less.
        const by = s.name === 'hands' ? 0.004 : s.name === 'forearms' || s.name === 'wrists' ? 0.008 : fills ? 0.05 : TUCK;
        v.addScaledVector(n, -by * k);
      }
      // Then as far as it must be to be under what has a shape of its own.
      let under = 0;
      for (const o of own) under += o.drawIn(v);
      if (k <= 0 && !under) continue;
      v.applyMatrix4(back);
      at.set([v.x, v.y, v.z], i * 3);
      moved++;
    }
  }
  if (!moved) return null;
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) out.setAttribute(name, a);
  out.setAttribute('position', new THREE.BufferAttribute(at, 3));
  out.setIndex(g.index);
  out.name = g.name;
  out.userData.drawnIn = moved;
  return out;
}
