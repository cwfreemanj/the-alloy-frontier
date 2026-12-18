/**
 * Worn armour on a character (docs/armour-lab.md): a Model Workshop piece (built on its mannequin in T-pose) put on a
 * game character, either rigidly (each part on its bone) or skinned (each part takes the bone weights of the body
 * under it, limited to the bones it may follow, and fitted to the body's girth). Helmets always stay rigid.
 * Shared by the Armour Lab and the game (which loads this on demand, with the generator).
 */
import * as THREE from 'three';
import { buildMantle } from './CapeMantle';
import type { CharacterBody } from './models/Characters';
import { attachAtRest, helmetFit, skullOf } from './Gear';
import { BodySkin, skinToBody } from './ArmourSkin';
import { toneArmour } from './ArmourTone';
import { GirthFit } from './ArmourFit';
import { drapeOverPauldrons, layerOver, liftCapeShoulders, restPoints, ShoulderReach, skinCape } from './CapeCloth';
import { BACK_OF_SPINE, capeGrid, clothCape, dropCollar, frontPieces } from './ClothCape';
import { buildModel, optimizeForGame } from '../world/workshop/core.js';
import { gearBank } from '../world/WorkshopModels';
import { generateEquipment, MANNEQUIN, type EquipmentIngredients } from '../world/workshop/equipment.js';

/** Worn armour types (the workshop's body pieces). */
export type ArmourType = 'helmet' | 'chest' | 'pauldrons' | 'bracers' | 'gloves' | 'legs' | 'greaves' | 'boots' | 'cape';
export const ARMOUR_TYPES: readonly ArmourType[] = ['helmet', 'chest', 'pauldrons', 'bracers', 'gloves', 'legs', 'greaves', 'boots', 'cape'];

/** What the generator needs: the seed (the blueprint), rarity, and what the look is made from (lookMaterials in Gear). */
export interface LookSpec {
  seed: string;
  rarity: string;
  shape?: string;
  blend?: string;
  ingredients?: EquipmentIngredients;
}

export type ArmourFitMode = 'rigid' | 'skinned' | 'limited';

export const MANNEQUIN_HEIGHT = MANNEQUIN.height as number;
/**
 * A mannequin bone's rest position (metres). The workshop measured the left side only and builds the right by
 * mirroring it across x = 0 (equipment.js pair()), so a Right* bone is its Left* twin mirrored. Without this every
 * right-hand part (a pauldron, glove, boot, leg or sleeve) had no bone to go to and was left off.
 */
export const mannequinBone = (name: string): THREE.Vector3 | null => {
  const bones = MANNEQUIN.bones as Record<string, [number, number, number]>;
  const b = bones[name];
  if (b) return new THREE.Vector3(...b);
  const left = name.startsWith('Right') ? bones[`Left${name.slice(5)}`] : undefined;
  return left ? new THREE.Vector3(-left[0], left[1], left[2]) : null;
};


/** Pieces kept rigid even in the skinned fit (they must not bend). */
const RIGID = new Set<ArmourType>(['helmet']);

/** A bone's rest (T-pose) position on a character, in metres (the space armour is placed in). */
export function restMetres(body: CharacterBody, name: string): THREE.Vector3 | null {
  const skin = BodySkin.of(body);
  if (!skin) return null;
  const sk = skin.target.skeleton;
  const i = sk.bones.findIndex((b) => b.name.replace(/^mixamorig:?/, '') === name);
  return i < 0 ? null : new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[i].clone().invert()).divideScalar(skin.f);
}

/**
 * Where a part placed on the mannequin's bone goes on this character: the same bone, scaled by height. `anchor` is the
 * bone whose position is matched (default: the part's own bone).
 */
export function boneMap(body: CharacterBody, bone: string, anchor = bone): THREE.Matrix4 | null {
  const from = mannequinBone(anchor);
  const to = restMetres(body, anchor);
  if (!from || !to) return null;
  const k = body.heightM / MANNEQUIN_HEIGHT;
  return new THREE.Matrix4().makeTranslation(to.x, to.y, to.z).multiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(-from.x, -from.y, -from.z));
}

/**
 * The bone a piece's parts are placed from. Pauldrons ride the clavicle bone (Mixamo's *Shoulder, whose root is near
 * the neck) but cap the shoulder joint (*Arm). The clavicle's length differs from the mannequin's, so placed from its root
 * they sat about 2 cm in front of the joint and low, and on Smith (slim) 4-5 cm out past it (creative director, 1 Dec).
 * They are placed from the joint, as the workshop builds them.
 */
export const placeFrom = (type: ArmourType, bone: string): string => (type === 'pauldrons' ? bone.replace(/Shoulder$/, 'Arm') : bone);

/** The spine chain: what chest armour may follow (not the shoulders or arms). */
const SPINE = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck'];

/**
 * Which bones a part may take weights from, by piece type and the bone the part names (null: no limit). Each part
 * follows its own bone and the ones next to it, so a shoulder piece doesn't pull from the chest, and a chest plate
 * doesn't stretch towards the arms.
 */
function boneLimit(skin: BodySkin, type: ArmourType, bone: string): string[] | null {
  switch (type) {
    case 'cape':
      return null; // free: it hangs over the legs and should follow them
    case 'chest':
      // Torso parts follow the spine; a chest piece's sleeves name the arm bones and follow the arm.
      return SPINE.includes(bone) ? SPINE : skin.neighbourhood(bone, 1, 1);
    case 'pauldrons':
      return skin.neighbourhood(bone, 0, 1); // the shoulder and the upper arm
    case 'gloves':
      return skin.neighbourhood(bone, 1, Infinity); // the hand, every finger, and the wrist
    case 'boots':
      return skin.neighbourhood(bone, 1, Infinity); // the foot, the toes, and the ankle
    default:
      return skin.neighbourhood(bone, 1, 1); // a limb segment and the joints at each end
  }
}

/**
 * Skinned fit: every part is placed as in the rigid fit, then each bone's parts are merged and take the bone
 * weights of the body under them (ArmourSkin), limited to the bones that piece may follow, so it bends with the
 * body without being pulled by the wrong part of it.
 */
/** Each character's girth fit (measured once). */
const girths = new WeakMap<CharacterBody, GirthFit | null>();
export function girthOf(body: CharacterBody): GirthFit | null {
  if (!girths.has(body)) {
    const skin = BodySkin.of(body);
    girths.set(body, skin ? new GirthFit(skin, MANNEQUIN, body.heightM / MANNEQUIN_HEIGHT) : null);
  }
  return girths.get(body)!;
}

/** The cape's outside cloth (not its lining): of its cloth parts, the one lying farthest back. */
function outerCloth(parts: THREE.Mesh[]): THREE.Material {
  let best = parts[0];
  let bestZ = Infinity;
  for (const m of parts) {
    if (!/^cloth/.test(m.name)) continue;
    const P = m.geometry.getAttribute('position');
    let z = 0;
    for (let i = 0; i < P.count; i++) z += P.getZ(i);
    if (z / P.count < bestZ) ((bestZ = z / P.count), (best = m));
  }
  return best.material as THREE.Material;
}

function wearSkinned(body: CharacterBody, type: ArmourType, spec: LookSpec, limited: boolean, girth: boolean, under?: THREE.Object3D[], beneath?: THREE.Object3D[]): THREE.Object3D[] {
  // Hard pieces stay rigid: a hat's brim picked up shoulder weights and folded as the arms moved.
  if (RIGID.has(type)) return wearRigid(body, type, spec);
  const skin = BodySkin.of(body);
  if (!skin) return [];
  const recipe = toneArmour(generateEquipment(type, spec));
  const built = buildModel(recipe, gearBank());
  const groups = new Map<string, THREE.Group>();
  for (const m of [...built.children] as THREE.Mesh[]) {
    const bone = (m.userData.bone as string | undefined) ?? 'Spine2';
    const map = boneMap(body, bone, placeFrom(type, bone));
    if (!map) continue;
    m.updateMatrix();
    map.multiply(m.matrix).decompose(m.position, m.quaternion, m.scale);
    let g = groups.get(bone);
    if (!g) groups.set(bone, (g = new THREE.Group()));
    g.add(m);
  }
  const out: THREE.Object3D[] = [];
  // Capes hang from a chain of their own (CapeCloth): weighted by gravity, not stuck to the legs, and lifted over the
  // shoulders so pauldrons lie under them.
  if (type === 'cape' && limited) {
    // As the forge hangs it (18 Dec 2026, the creative director: the forge's capes look 1000x better): its own cloth
    // grids, the top rows pinned to the upper spine, its collar a cowl round the neck and its clasps riding the spine.
    // Nothing is reshaped first: lifted over the shoulders and dented over the pauldrons, the mesh's creases became the
    // cloth's rest shape, so it held unnatural folds; a mantle of our own stood off the shoulders. The cloth is kept
    // out of the pauldrons as it moves.
    const hung = capeGrid([...groups.values()].flatMap((g) => [...g.children] as THREE.Mesh[]));
    if (hung) {
      // The collar a cowl round the neck: its rim round the neck as built, its flare over the shoulders drawn in (it lay
      // under pauldrons and stood off the shoulders).
      const neck = restMetres(body, 'Neck');
      if (neck) for (const m of hung.meshes) if (m.name === 'Collar') cowl(m.geometry, neck, body.heightM / MANNEQUIN_HEIGHT);
      const arm = restMetres(body, 'LeftArm');
      const armR = restMetres(body, 'RightArm');
      const spine = restMetres(body, 'Spine2');
      let shoulders: ShoulderReach | undefined;
      if (spine) {
        // Where it hangs and is pinned (its lengths stay the clean grid's): lifted over the shoulder tops, so it hangs
        // clear of the back and the legs; with pauldrons under it, laid behind them and draped over them.
        const geos = hung.grid.sheets.map((s) => new THREE.BufferGeometry().setFromPoints(s.rest));
        const top = Math.max(...hung.grid.sheets.flatMap((s) => s.rest.map((p) => p.y)));
        geos.forEach((g) => liftCapeShoulders(g, { x: spine.x, z: spine.z }, top, body.heightM / MANNEQUIN_HEIGHT));
        if (under?.length && arm && armR) {
          const pts = restPoints(body, under);
          layerOver(geos, pts, arm.z);
          shoulders = new ShoulderReach(pts, { left: arm, right: armR });
          drapeOverPauldrons(geos, shoulders);
        }
        hung.grid.sheets.forEach((s, i) => {
          const A = geos[i].getAttribute('position');
          s.placed = s.rest.map((_, j) => new THREE.Vector3().fromBufferAttribute(A, j));
        });
      }
      const capes = clothCape(body, hung.meshes, shoulders, hung.grid);
      if (capes) return capes;
    }
    const parts = [...groups.values()].flatMap((g) => [...optimizeForGame(g).children] as THREE.Mesh[]);
    const spine = restMetres(body, 'Spine2');
    if (spine && parts.length) {
      const top = Math.max(...parts.map((m) => (m.geometry.computeBoundingBox(), m.geometry.boundingBox!.max.y)));
      // The collar and clasps stay as built: they're grown clear of a cuirass already, and lifting them too stood the
      // collar out round the neck like a ring (they ride the spine rigidly in the cloth, ClothCape).
      const fixed = parts.map((m) => frontPieces(m.geometry, () => false, spine.z - BACK_OF_SPINE));
      parts.forEach((m, i) => liftCapeShoulders(m.geometry, { x: spine.x, z: spine.z }, top, body.heightM / MANNEQUIN_HEIGHT, fixed[i]));
      // Over what's worn under it (pauldrons): behind the shoulder joints' depth, the cape lies behind them (not its
      // collar: pushing only the collar's back half tore it at the shoulders). Then its top drapes over them as the arms
      // swing.
      const arm = restMetres(body, 'LeftArm');
      const armR = restMetres(body, 'RightArm');
      let shoulders: ShoulderReach | undefined;
      if (under?.length && arm && armR) {
        const geos = parts.map((m) => m.geometry);
        const pts = restPoints(body, under);
        layerOver(geos, pts, arm.z, fixed);
        // The pauldrons cover the shoulders: the collar is left out (the clasps stay), and the cape's top drapes over them.
        geos.forEach((g, i) => dropCollar(g, fixed[i]));
        shoulders = new ShoulderReach(pts, { left: arm, right: armR });
        drapeOverPauldrons(geos, shoulders);
      }
      // Its mantle and clasps (CapeMantle, 14 Dec 2026): over the neck and shoulders, pinned at the collarbones.
      const cloth = outerCloth(parts);
      const mantle = buildMantle(body, cloth, parts.map((m) => m.geometry), restPoints(body, [...(under ?? []), ...(beneath ?? [])]), (n) => restMetres(body, n));
      const pinned = mantle ? attachAtRest(body, 'Spine2', new THREE.Group().add(mantle.mantle, mantle.cord, ...mantle.clasps), () => new THREE.Matrix4()) : null;
      // As cloth, the forge's way (playtest 3 Dec), kept out of the pauldrons; the chain of bones if it can't be.
      const capes = clothCape(body, parts, shoulders) ?? skinCape(body, parts);
      if (capes) {
        // The mantle rides the upper spine, but comes and goes with the cape (taken off, put back on).
        const bone = pinned?.parent;
        if (pinned && bone) {
          capes[0].addEventListener('removed', () => pinned.removeFromParent());
          capes[0].addEventListener('added', () => bone.add(pinned));
          capes[0].userData.mantle = pinned;
        }
        return capes;
      }
      pinned?.removeFromParent();
    }
  }
  // Capes hang free of the body: they aren't fitted to its girth.
  const fit = girth && type !== 'cape' ? girthOf(body) : null;
  // Pauldrons over the chest piece: its shoulders, as worn (rest-pose metres).
  const chestPts = type === 'pauldrons' && beneath?.length ? restPoints(body, beneath) : [];
  for (const [bone, g] of groups) {
    const bones = limited ? boneLimit(skin, type, bone) : null;
    const meshes = [...optimizeForGame(g).children] as THREE.Mesh[];
    const thicken = fit && type === 'gloves' ? fit.fingers.scaleFor(meshes.map((m) => m.geometry), bone) : 1;
    const widen = fit && type === 'gloves' ? fit.fingers.palmScale(meshes.map((m) => m.geometry), bone) : null;
    for (const mesh of meshes) {
      if (fit) {
        // Girth: move each vertex across the limb so the piece follows this body's width and depth.
        const back = boneMap(body, bone, placeFrom(type, bone))!.invert();
        const P = mesh.geometry.getAttribute('position');
        const v = new THREE.Vector3();
        const onM = new THREE.Vector3();
        for (let i = 0; i < P.count; i++) {
          v.fromBufferAttribute(P, i);
          onM.copy(v).applyMatrix4(back);
          fit.fit(v, onM, bone);
          P.setXYZ(i, v.x, v.y, v.z);
        }
        P.needsUpdate = true;
        // A glove finger: thickened to cover this body's finger.
        if (thicken !== 1) fit.fingers.apply(mesh.geometry, bone, thicken);
        if (widen) fit.fingers.applyPalm(mesh.geometry, bone, widen);
        mesh.geometry.computeVertexNormals();
      }
    }
    // A pauldron lies over the chest piece's shoulder, never through it (18 Dec 2026: the two sat in the same space, so
    // the shoulder showed through in patches that moved as the camera turned).
    const joint = chestPts.length ? restMetres(body, placeFrom(type, bone)) : null;
    if (joint) lieOver(meshes.map((m) => m.geometry), chestPts, joint);
    for (const mesh of meshes) {
      // A pauldron is an open shell over the shoulder: seen from behind or below, its inside showed the world through
      // it (18 Dec 2026). Drawn on both faces (its own copy of the material: others share it).
      if (type === 'pauldrons') mesh.material = bothSides(mesh.material);
      const s = skinToBody(body, mesh, bones ? { bones, fallback: bone } : null);
      if (!s) continue;
      // The space this part covers (rest pose, metres): the body is tucked in under it (BodyTuck). Not a cape's:
      // it hangs clear of the body, and its box would take in the back and legs.
      if (type !== 'cape') {
        mesh.geometry.computeBoundingBox();
        s.userData.covers = mesh.geometry.boundingBox!.clone();
      }
      out.push(s);
    }
  }
  return out;
}

/** A cowl hugs the neck: beyond this far from its middle (m, across and front to back), a collar is drawn in. */
const COWL_X = 0.11;
const COWL_Z = 0.12;
const COWL_KEEP = 0.25;
/**
 * Draw a cape's collar in round the neck (rest-pose metres): its parts within COWL_X / COWL_Z of the neck stay as built;
 * beyond, only a quarter of the distance is kept, so the flare over the shoulders becomes a cowl.
 */
export function cowl(geo: THREE.BufferGeometry, neck: THREE.Vector3, k = 1): void {
  const P = geo.getAttribute('position');
  const ax = COWL_X * k;
  const az = COWL_Z * k;
  const pull = (d: number, a: number) => Math.sign(d) * (Math.abs(d) <= a ? Math.abs(d) : a + (Math.abs(d) - a) * COWL_KEEP);
  for (let i = 0; i < P.count; i++) P.setXYZ(i, neck.x + pull(P.getX(i) - neck.x, ax), P.getY(i), neck.z + pull(P.getZ(i) - neck.z, az));
  P.needsUpdate = true;
  geo.computeVertexNormals();
}

/** Each material once, drawn on both faces (pauldrons). */
const doubled = new WeakMap<THREE.Material, THREE.Material>();
function bothSides(m: THREE.Material | THREE.Material[]): THREE.Material | THREE.Material[] {
  if (Array.isArray(m)) return m.map((x) => bothSides(x) as THREE.Material);
  if (m.side === THREE.DoubleSide) return m;
  let d = doubled.get(m);
  if (!d) {
    d = m.clone();
    d.side = THREE.DoubleSide;
    doubled.set(m, d);
  }
  return d;
}

/** lieOver: directions are binned this finely (radians), and only what's this near the shoulder joint counts (m). */
const OVER_BIN = 0.1;
const OVER_REACH = 0.34;
/** Clearance over the piece beneath, the most a pauldron is moved, and how far (in bins) each push spreads. */
const OVER_GAP = 0.008;
const OVER_MAX = 0.07;
const OVER_SPREAD = 2;

/**
 * Lift a pauldron off what's worn beneath it (the chest piece), seen from its shoulder joint: in each direction, where
 * its outer surface lies inside the outermost point beneath, the whole pauldron moves out along that direction to just
 * clear it, each push spread over its neighbours so it keeps its shape. Rest-pose metres.
 */
export function lieOver(geos: THREE.BufferGeometry[], beneath: THREE.Vector3[], joint: THREE.Vector3): void {
  const nAz = Math.ceil((2 * Math.PI) / OVER_BIN);
  const d = new THREE.Vector3();
  const binOf = (v: THREE.Vector3): [number, number, number] => {
    d.subVectors(v, joint);
    const r = d.length();
    if (r < 1e-4) return [0, 0, 0];
    const az = Math.floor((Math.atan2(d.z, d.x) + Math.PI) / OVER_BIN) % nAz;
    const el = Math.floor((Math.asin(Math.max(-1, Math.min(1, d.y / r))) + Math.PI / 2) / OVER_BIN);
    return [az, el, r];
  };
  const key = (az: number, el: number) => ((az % nAz) + nAz) % nAz + el * nAz;
  // The outermost point beneath, per direction.
  const outer = new Map<number, number>();
  for (const p of beneath) {
    const [az, el, r] = binOf(p);
    if (r === 0 || r > OVER_REACH) continue;
    const k = key(az, el);
    outer.set(k, Math.max(outer.get(k) ?? 0, r));
  }
  if (!outer.size) return;
  // How far out each direction must move: its outward-facing surface (the side seen) clears what's beneath.
  const need = new Map<number, number>();
  const n = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (const g of geos) {
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const P = g.getAttribute('position');
    const N = g.getAttribute('normal');
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      const [az, el, r] = binOf(v);
      if (r === 0 || r > OVER_REACH) continue;
      if (n.fromBufferAttribute(N, i).dot(d) <= 0) continue; // its underside: hidden under its own top
      let lim = 0;
      for (let da = -1; da <= 1; da++) for (let de = -1; de <= 1; de++) lim = Math.max(lim, outer.get(key(az + da, el + de)) ?? 0);
      const push = Math.min(OVER_MAX, lim + OVER_GAP - r);
      const k = key(az, el);
      if (push > 0) need.set(k, Math.max(need.get(k) ?? 0, push));
    }
  }
  if (!need.size) return;
  // Each vertex takes the strongest push near its direction, fading with distance, and moves out along it.
  for (const g of geos) {
    const P = g.getAttribute('position');
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      const [az, el, r] = binOf(v);
      if (r === 0) continue;
      let push = 0;
      for (let da = -OVER_SPREAD; da <= OVER_SPREAD; da++)
        for (let de = -OVER_SPREAD; de <= OVER_SPREAD; de++) {
          const want = need.get(key(az + da, el + de));
          if (want) push = Math.max(push, want * (1 - Math.max(Math.abs(da), Math.abs(de)) / (OVER_SPREAD + 1)));
        }
      if (push > 0) P.setXYZ(i, v.x + (d.x / r) * push, v.y + (d.y / r) * push, v.z + (d.z / r) * push);
    }
    P.needsUpdate = true;
    g.computeVertexNormals();
    g.computeBoundingSphere();
  }
}

/** Put one workshop piece on a character: each part on its own bone (parts without one ride the chest). */
function wearRigid(body: CharacterBody, type: ArmourType, spec: LookSpec): THREE.Object3D[] {
  const recipe = toneArmour(generateEquipment(type, spec));
  const built = buildModel(recipe, gearBank());
  const byBone = new Map<string, THREE.Mesh[]>();
  for (const m of [...built.children] as THREE.Mesh[]) {
    const bone = (m.userData.bone as string | undefined) ?? (type === 'helmet' ? 'Head' : 'Spine2');
    let list = byBone.get(bone);
    if (!list) byBone.set(bone, (list = []));
    list.push(m);
  }
  const k = body.heightM / MANNEQUIN_HEIGHT;
  const out: THREE.Object3D[] = [];
  for (const [bone, meshes] of byBone) {
    const from = mannequinBone(placeFrom(type, bone));
    if (!from) continue;
    const g = new THREE.Group();
    for (const m of meshes) g.add(m);
    const piece = optimizeForGame(g);
    piece.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    const added = attachAtRest(body, bone, piece, (restM) => {
      const to = restM(placeFrom(type, bone));
      if (!to) return null;
      if (type === 'helmet' && bone === 'Head') {
        // As the game wears helmets (Gear.wearHelmet): sized to this head's skull as modelled, not its height.
        const { k: s, centre, from: f } = helmetFit(to, skullOf(body), restM('HeadTop_End'));
        return new THREE.Matrix4().makeTranslation(centre.x, centre.y, centre.z).multiply(new THREE.Matrix4().makeScale(s, s, s)).multiply(new THREE.Matrix4().makeTranslation(-f.x, -f.y, -f.z));
      }
      // The mannequin's bone -> this character's bone, scaled by height.
      return new THREE.Matrix4().makeTranslation(to.x, to.y, to.z).multiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(-from.x, -from.y, -from.z));
    });
    if (added) out.push(added);
  }
  return out;
}

/**
 * Put one piece on a character. Returns what was added (to remove later). `under`: pieces already worn that a cape lies
 * over (pauldrons): wear it after them.
 */
export function wearPiece(body: CharacterBody, type: ArmourType, spec: LookSpec, opts: { fit?: ArmourFitMode; girth?: boolean; under?: THREE.Object3D[]; beneath?: THREE.Object3D[] } = {}): THREE.Object3D[] {
  const fit = opts.fit ?? 'limited';
  if (fit === 'rigid') return wearRigid(body, type, spec);
  return wearSkinned(body, type, spec, fit === 'limited', opts.girth ?? true, opts.under, opts.beneath);
}
