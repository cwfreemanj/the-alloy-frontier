/**
 * Worn armour on a character (docs/armour-lab.md): a Model Workshop piece (built on its mannequin in T-pose) put on a
 * game character, either rigidly (each part on its bone) or skinned (each part takes the bone weights of the body
 * under it, limited to the bones it may follow, and fitted to the body's girth). Helmets always stay rigid.
 * Shared by the Armour Lab and the game (which loads this on demand, with the generator).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildMantle } from './CapeMantle';
import type { CharacterBody } from './models/Characters';
import { attachAtRest, helmetFit, skullOf } from './Gear';
import { BodySkin, bindToBody, skinToBody, weighToBody, type Hang } from './ArmourSkin';
import { toneArmour } from './ArmourTone';
import { GirthFit, regionOf } from './ArmourFit';
import { drapeOverPauldrons, layerOver, liftCapeShoulders, restPoints, ShoulderReach, skinCape } from './CapeCloth';
import { BACK_OF_SPINE, capeGrid, clothCape, dropCollar, frontPieces } from './ClothCape';
import { optimizeForGame, type Recipe } from '../world/workshop/core.js';
import { buildGear, gearFinish, isFinished, mergeGear, reshade, shadeGroups } from './GearBuild';
import { gearMaterial } from './finish';
import { PlateOver, ShellOver } from './person/plateOver';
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
 * The mannequin's torso on this body, a height at a time (mannequin space to rest-pose metres): at a spine bone, as
 * boneMap puts that bone's parts; between two, between them. A breastplate is one plate from belt to neck, so it can't
 * be hung on one bone: it's laid along all of them.
 */
function spineMap(body: CharacterBody): ((p: THREE.Vector3) => THREE.Vector3) | null {
  const k = body.heightM / MANNEQUIN_HEIGHT;
  const at: Array<{ y: number; off: THREE.Vector3 }> = [];
  for (const b of SPINE) {
    const from = mannequinBone(b);
    const to = restMetres(body, b);
    if (from && to) at.push({ y: from.y, off: to.addScaledVector(from, -k) });
  }
  if (!at.length) return null;
  at.sort((a, b) => a.y - b.y);
  return (p) => {
    let i = 0;
    while (i < at.length - 1 && p.y > at[i + 1].y) i++;
    const a = at[i];
    const b = at[i + 1] ?? a;
    const t = b === a ? 0 : THREE.MathUtils.clamp((p.y - a.y) / (b.y - a.y), 0, 1);
    const [x, y, z] = [a.off.x + (b.off.x - a.off.x) * t, a.off.y + (b.off.y - a.off.y) * t, a.off.z + (b.off.z - a.off.z) * t];
    return p.set(p.x * k + x, p.y * k + y, p.z * k + z);
  };
}
/** The bone a chest piece's finished torso parts are gathered under: all of the spine. */
const TORSO = 'torso';

/**
 * How finished plate hangs on this body. Steel doesn't bend with the skin under it: a limb's plate rides that limb's
 * bone, a shoulder's lames each turn a little further down the arm than the one above, a knee cop sits halfway between
 * thigh and shin, a breastplate leans with the spine as a whole. Null: it's soft, and takes the weights of the body under it.
 */
function hangOf(body: CharacterBody, type: ArmourType, bone: string, way: string): Hang | null {
  const k = body.heightM / MANNEQUIN_HEIGHT;
  const smooth = THREE.MathUtils.smoothstep;
  if (bone === TORSO) {
    const joints = SPINE.map((b) => [b, restMetres(body, b)?.y ?? NaN] as const).filter(([, y]) => Number.isFinite(y));
    return (v) =>
      joints.map(([b], i): [string, number] => {
        const into = (n: number): number => (n <= 0 ? 1 : n >= joints.length ? 0 : smooth(v.y, joints[n][1] - 0.06 * k, joints[n][1] + 0.06 * k) * (joints[n][0] === 'Neck' ? 0.5 : 1));
        return [b, into(i) - into(i + 1)];
      });
  }
  const side = bone.startsWith('Right') ? 'Right' : 'Left';
  // A boot's sole, upper and plates are one thing, stitched together: they bend at the ankle and the ball of the foot, and nowhere else.
  if (type === 'boots') {
    const ball = restMetres(body, `${side}ToeBase`);
    const ankle = restMetres(body, `${side}Foot`);
    if (!ball || !ankle) return null;
    return (v) => {
      const shin = smooth(v.y, ankle.y, ankle.y + 0.07 * k);
      const toe = smooth(v.z, ball.z - 0.025 * k, ball.z + 0.025 * k) * (1 - shin);
      return [[`${side}Leg`, shin], [`${side}Foot`, 1 - toe - shin], [`${side}ToeBase`, toe]];
    };
  }
  if (STIFF.has(way)) return () => [[bone, 1]];
  if (way === 'soft') return null;
  if (type === 'pauldrons') {
    const joint = restMetres(body, `${side}Arm`);
    if (!joint) return null;
    const to = THREE.MathUtils.lerp;
    return (v) => {
      const out = (Math.abs(v.x) - Math.abs(joint.x)) / k;
      const arm = out < 0.058 ? to(0.12, 0.6, smooth(out, -0.1, 0.058)) : to(0.6, 1, Math.min(1, (out - 0.058) / 0.1));
      return [[`${side}Shoulder`, 1 - arm], [`${side}Arm`, arm]];
    };
  }
  if (way === 'Poleyn') {
    const knee = restMetres(body, `${side}Leg`);
    if (!knee) return null;
    return (v) => {
      const shin = 1 - smooth(v.y, knee.y - 0.13 * k, knee.y + 0.13 * k);
      return [[`${side}UpLeg`, 1 - shin], [`${side}Leg`, shin]];
    };
  }
  if (way === 'Tasset') return (v) => [['Hips', 0.5], [v.x < 0 ? 'RightUpLeg' : 'LeftUpLeg', 0.5]];
  return () => [[bone, 1]];
}
/**
 * Parts that keep to their own bone. A pouch hangs beside the body, and covers none of it. A gauntlet's knuckles and the
 * stone on them are riveted to the back of the hand: left to the body under them, they rode the first joint of a finger,
 * and a fist swung the stone round to the front.
 */
const STIFF = new Set(['Pouch', 'Knuckle plate', 'Knuckle gem']);
/** Parts that hang in a way of their own (hangOf). */
const OWN_WAY = new Set(['Poleyn', 'Tasset', ...STIFF]);

/** A torso's cover, a box for each stretch of the spine: one box round it all would take in the arms' roots. */
function bandBoxes(g: THREE.BufferGeometry, body: CharacterBody): THREE.Box3[] {
  const cuts = SPINE.slice(1, 4).map((b) => restMetres(body, b)?.y ?? NaN).filter(Number.isFinite);
  const boxes = Array.from({ length: cuts.length + 1 }, () => new THREE.Box3());
  const P = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    boxes.forEach((b, n) => {
      if (v.y > (cuts[n - 1] ?? -Infinity) - 0.022 && v.y < (cuts[n] ?? Infinity) + 0.022) b.expandByPoint(v);
    });
  }
  return boxes.filter((b) => !b.isEmpty());
}

/** A chest piece's skirt, as clothes under it see it: from a little above the trousers' top down. */
function shellRound(g: THREE.BufferGeometry, body: CharacterBody, boxes: THREE.Box3[]): THREE.Box3[] {
  const [hips, spine] = [restMetres(body, 'Hips'), restMetres(body, 'Spine1')];
  return hips && spine ? [new ShellOver(g, 'trunk', new THREE.Vector3(0, 0, hips.z), new THREE.Vector3(0, 1, 0), boxes, (p) => p.y < spine.y)] : [];
}
/** Its sleeve, a greave or a boot's shaft, seen from the limb's own line: from one joint toward the next. */
function limbRound(g: THREE.BufferGeometry, body: CharacterBody, of: 'arm' | 'greave' | 'boot', bone: string, next: string, box: THREE.Box3): THREE.Box3[] {
  const [joint, end] = [restMetres(body, bone), restMetres(body, next)];
  // (Of a boot, only what's above the ankle.)
  return joint && end ? [new ShellOver(g, of, joint, end.sub(joint).normalize(), [box], of === 'boot' ? (p) => p.y > joint.y + 0.03 : undefined)] : [];
}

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

function wearSkinned(body: CharacterBody, type: ArmourType, spec: LookSpec, limited: boolean, girth: boolean, under?: THREE.Object3D[], beneath?: THREE.Object3D[], recipe: Recipe = toneArmour(generateEquipment(type, spec))): THREE.Object3D[] {
  // Hard pieces stay rigid: a hat's brim picked up shoulder weights and folded as the arms moved.
  if (RIGID.has(type)) return wearRigid(body, type, spec);
  const skin = BodySkin.of(body);
  if (!skin) return [];
  // A cape is cloth, hung from the workshop's own cloth parts (capeGrid): the finish is for what's under it.
  const built = buildGear(recipe, gearFinish() && type !== 'cape');
  /** By bone, and on it by the way they hang (hangOf). */
  const groups = new Map<string, Map<string, THREE.Group>>();
  const lay = type === 'chest' ? spineMap(body) : null;
  for (const m of [...built.children] as THREE.Mesh[]) {
    let bone = (m.userData.bone as string | undefined) ?? 'Spine2';
    if (lay && isFinished(m) && SPINE.includes(bone)) bone = TORSO;
    else {
      const map = boneMap(body, bone, placeFrom(type, bone));
      if (!map) continue;
      m.updateMatrix();
      map.multiply(m.matrix).decompose(m.position, m.quaternion, m.scale);
    }
    const way = OWN_WAY.has(m.name) && isFinished(m) ? m.name : m.userData.plate ? 'plate' : 'soft';
    let ways = groups.get(bone);
    if (!ways) groups.set(bone, (ways = new Map()));
    let g = ways.get(way);
    if (!g) ways.set(way, (g = new THREE.Group()));
    g.add(m);
  }
  const all = (): THREE.Group[] => [...groups.values()].flatMap((ways) => [...ways.values()]);
  const out: THREE.Object3D[] = [];
  // Capes hang from a chain of their own (CapeCloth): weighted by gravity, not stuck to the legs, and lifted over the
  // shoulders so pauldrons lie under them.
  if (type === 'cape' && limited) {
    // What the cloth hangs down over, besides the pauldrons (they turn with the arms: ShoulderReach).
    const onBack = (): THREE.Vector3[] => restPoints(body, (beneath ?? []).filter((p) => !under?.includes(p)));
    // As the forge hangs it (18 Dec 2026, the creative director: the forge's capes look 1000x better): its own cloth
    // grids, the top rows pinned to the upper spine, its collar a cowl round the neck and its clasps riding the spine.
    // Nothing is reshaped first: lifted over the shoulders and dented over the pauldrons, the mesh's creases became the
    // cloth's rest shape, so it held unnatural folds; a mantle of our own stood off the shoulders. The cloth is kept
    // out of the pauldrons as it moves.
    const hung = capeGrid(all().flatMap((g) => [...g.children] as THREE.Mesh[]));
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
      const capes = clothCape(body, hung.meshes, shoulders, hung.grid, onBack());
      if (capes) return capes;
    }
    const parts = all().flatMap((g) => [...optimizeForGame(g).children] as THREE.Mesh[]);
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
      const capes = clothCape(body, parts, shoulders, undefined, onBack()) ?? skinCape(body, parts);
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
  // Finished parts draw with one material, so a whole piece is one mesh, whatever bones it hangs on.
  const worked: THREE.BufferGeometry[] = [];
  const covers: THREE.Box3[] = [];
  let workedOf: THREE.Material | THREE.Material[] | null = null;
  const k = body.heightM / MANNEQUIN_HEIGHT;
  for (const [name, waysOf] of groups) {
    const torso = name === TORSO;
    const bone = torso ? 'Spine1' : name;
    // A short sleeve: the shirt's own comes out from under it, and it doesn't reach the elbow to follow it.
    const short = type === 'chest' && /^(Left|Right)Arm$/.test(bone) && !groups.has(bone.replace('Arm', 'ForeArm'));
    const bones = !limited ? null : short ? skin.neighbourhood(bone, 1, 0) : boneLimit(skin, type, bone);
    const meshes: THREE.Mesh[] = [];
    const ways: string[] = [];
    for (const [way, g] of waysOf)
      for (const m of [...mergeGear(g).children] as THREE.Mesh[]) {
        meshes.push(m);
        ways.push(way);
      }
    // Real creases, kept when the shading is worked out again on the reshaped piece.
    const creases = meshes.map((m) => (isFinished(m) ? shadeGroups(m.geometry) : null));
    const shadeAgain = (i: number): void => (creases[i] ? reshade(meshes[i].geometry, creases[i]!) : meshes[i].geometry.computeVertexNormals());
    const thicken = fit && type === 'gloves' ? fit.fingers.scaleFor(meshes.map((m) => m.geometry), bone) : 1;
    const widen = fit && type === 'gloves' ? fit.fingers.palmScale(meshes.map((m) => m.geometry), bone) : null;
    for (const [i, mesh] of meshes.entries()) {
      const P = mesh.geometry.getAttribute('position');
      const v = new THREE.Vector3();
      const onM = new THREE.Vector3();
      if (torso) {
        // As built, on the mannequin: laid along this body's spine, then to its girth.
        const girthen = fit?.plate(bone, (y) => lay!(v.set(0, y, 0)).y);
        for (let n = 0; n < P.count; n++) {
          onM.fromBufferAttribute(P, n);
          const at = lay!(new THREE.Vector3().copy(onM));
          girthen?.(at, onM);
          P.setXYZ(n, at.x, at.y, at.z);
        }
        P.needsUpdate = true;
        shadeAgain(i);
      } else if (fit) {
        // Girth: move each vertex across the limb so the piece follows this body's width and depth.
        const map = boneMap(body, bone, placeFrom(type, bone))!;
        const back = map.clone().invert();
        // Where a place along the mannequin's limb is along this body's: by the same map (the arms run along x).
        const arm = regionOf(bone)?.startsWith('arm');
        const move = arm ? map.elements[12] * (bone.startsWith('Right') ? -1 : 1) : map.elements[13];
        const side = bone.startsWith('Right') ? 'Right' : 'Left';
        const joint = type === 'pauldrons' ? restMetres(body, `${side}Arm`) : null;
        const capped = joint && isFinished(mesh) ? fit.shoulder(side, joint, mannequinBone(`${side}Arm`)!) : null;
        const plated = capped ?? (ways[i] === 'soft' ? null : fit.plate(bone, (s) => s * k + move));
        // A boot's shaft goes up the leg, under its greave: from the ankle up it takes the leg's girth.
        const ankle = type === 'boots' && isFinished(mesh) ? restMetres(body, bone) : null;
        const leg = ankle ? fit.plate(bone.replace('Foot', 'Leg'), (s) => s * k + move) : null;
        const up = new THREE.Vector3();
        for (let n = 0; n < P.count; n++) {
          v.fromBufferAttribute(P, n);
          onM.copy(v).applyMatrix4(back);
          if (plated && !ankle) plated(v, onM);
          else fit.fit(v, onM, bone);
          if (ankle && leg && v.y > ankle.y) {
            leg(up.copy(v), onM);
            v.lerp(up, THREE.MathUtils.smoothstep(v.y, ankle.y, ankle.y + 0.08));
          }
          P.setXYZ(n, v.x, v.y, v.z);
        }
        P.needsUpdate = true;
        // A glove finger: thickened to cover this body's finger.
        if (thicken !== 1) fit.fingers.apply(mesh.geometry, bone, thicken);
        if (widen) fit.fingers.applyPalm(mesh.geometry, bone, widen);
        shadeAgain(i);
      }
    }
    // A pauldron lies over the chest piece's shoulder, never through it (18 Dec 2026: the two sat in the same space, so
    // the shoulder showed through in patches that moved as the camera turned).
    const joint = chestPts.length ? restMetres(body, placeFrom(type, bone)) : null;
    if (joint) {
      lieOver(meshes.map((m) => m.geometry), chestPts, joint);
      meshes.forEach((_, i) => shadeAgain(i));
    }
    for (const [i, mesh] of meshes.entries()) {
      // A pauldron is an open shell over the shoulder: seen from behind or below, its inside showed the world through
      // it (18 Dec 2026). Drawn on both faces (its own copy of the material: others share it).
      if (type === 'pauldrons') mesh.material = bothSides(mesh.material);
      const finished: boolean = isFinished(mesh);
      if (finished) {
        const w = weighToBody(body, mesh.geometry, (limited ? hangOf(body, type, name, ways[i]) : null) ?? (bones ? { bones, fallback: bone } : null));
        if (!w) continue;
        if (torso) {
          const boxes = bandBoxes(mesh.geometry, body);
          covers.push(...boxes, ...shellRound(mesh.geometry, body, boxes));
        } else {
          // (A shoulder plate arches over what's under it: clothes give way to the plate itself, not to a box round it.)
          const over = type === 'pauldrons' ? restMetres(body, placeFrom(type, bone)) : null;
          const cover = over ? new PlateOver(mesh.geometry, over) : new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position') as THREE.BufferAttribute);
          covers.push(cover);
          if (short) covers.push(...limbRound(mesh.geometry, body, 'arm', bone, bone.replace('Arm', 'ForeArm'), cover));
          // The smith's own boots go up inside a greave, and the trouser legs down inside a boot.
          if (type === 'legs' && /^(Left|Right)Leg$/.test(bone)) covers.push(...limbRound(mesh.geometry, body, 'greave', bone, bone.replace('Leg', 'Foot'), cover));
          if (type === 'boots' && /^(Left|Right)Foot$/.test(bone)) covers.push(...limbRound(mesh.geometry, body, 'boot', bone, bone.replace('Foot', 'Leg'), cover));
        }
        worked.push(w);
        workedOf = mesh.material;
        continue;
      }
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
  if (worked.length && workedOf) {
    const s = bindToBody(body, worked.length > 1 ? mergeGeometries(worked)! : worked[0], workedOf, type);
    if (s) {
      s.userData.covers = covers;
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
  if (m === gearMaterial()) return gearMaterial(true); // its shader is ready before the first is worn (gearScraps)
  let d = doubled.get(m);
  if (!d) {
    d = m.clone();
    d.side = THREE.DoubleSide;
    doubled.set(m, d);
  }
  return d;
}

/** lieOver: the directions looked in from the shoulder joint, and how far round each one it looks (radians). */
const OVER_WAYS = 420;
const OVER_LOOK = 0.15;
/** Only what's this near the joint counts (m): past it is the far side of the chest. */
const OVER_REACH = 0.23;
/** Clearance over the piece beneath, the most a pauldron is moved, and how wide each push is spread (radians). */
const OVER_GAP = 0.008;
const OVER_MAX = 0.06;
const OVER_SPREAD = 0.3;

/** Directions spread evenly over a sphere (a sunflower's spiral): no pole, no seam. */
const overWays = ((): THREE.Vector3[] =>
  Array.from({ length: OVER_WAYS }, (_, i) => {
    const y = 1 - (2 * i + 1) / OVER_WAYS;
    const r = Math.sqrt(1 - y * y);
    const a = i * Math.PI * (3 - Math.sqrt(5));
    return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  }))();

/**
 * Lift a pauldron off what's worn beneath it (the chest piece), seen from its shoulder joint: wherever its outer surface
 * lies inside the outermost point beneath, the pauldron moves out to just clear it. The pushes are blended smoothly over
 * the directions round them, so a plate stays the plate it was, only a little bigger. Rest-pose metres.
 */
export function lieOver(geos: THREE.BufferGeometry[], beneath: THREE.Vector3[], joint: THREE.Vector3): void {
  const d = new THREE.Vector3();
  const near = Math.cos(OVER_LOOK);
  // The outermost point beneath, each way.
  const outer = new Float32Array(OVER_WAYS);
  for (const p of beneath) {
    const r = d.subVectors(p, joint).length();
    if (r < 1e-4 || r > OVER_REACH) continue;
    d.divideScalar(r);
    for (let w = 0; w < OVER_WAYS; w++) if (outer[w] < r && d.dot(overWays[w]) > near) outer[w] = r;
  }
  const n = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (const g of geos) if (!g.getAttribute('normal')) g.computeVertexNormals();
  let moved = false;
  // Twice: blending a push over its neighbours leaves its peak a little short.
  for (let pass = 0; pass < 2; pass++) {
    /** How far out each way must move (its outward-facing surface, the side seen); -1: none of the pauldron is there. */
    const need = new Float32Array(OVER_WAYS).fill(-1);
    let any = false;
    for (const g of geos) {
      const P = g.getAttribute('position');
      const N = g.getAttribute('normal');
      for (let i = 0; i < P.count; i++) {
        const r = d.subVectors(v.fromBufferAttribute(P, i), joint).length();
        if (r < 1e-4 || r > OVER_REACH + OVER_MAX) continue;
        d.divideScalar(r);
        const seen = n.fromBufferAttribute(N, i).dot(d) > 0; // its underside is hidden under its own top
        for (let w = 0; w < OVER_WAYS; w++) {
          if (d.dot(overWays[w]) < near) continue;
          const push = seen && outer[w] > 0 ? Math.min(OVER_MAX, Math.max(0, outer[w] + OVER_GAP - r)) : 0;
          if (push > need[w]) need[w] = push;
          if (push > 0) any = true;
        }
      }
    }
    if (!any) break;
    moved = true;
    for (const g of geos) {
      const P = g.getAttribute('position');
      for (let i = 0; i < P.count; i++) {
        const r = d.subVectors(v.fromBufferAttribute(P, i), joint).length();
        if (r < 1e-4) continue;
        d.divideScalar(r);
        let sum = 0;
        let of = 0;
        for (let w = 0; w < OVER_WAYS; w++) {
          if (need[w] < 0) continue;
          const c = d.dot(overWays[w]);
          if (c < 0.6) continue;
          // The larger pushes count for more, so the blend leans to clearing what's beneath.
          const k = Math.exp((c - 1) / (OVER_SPREAD * OVER_SPREAD * 0.5)) * (0.004 + need[w]);
          sum += k * need[w];
          of += k;
        }
        if (of > 0 && sum > 0) P.setXYZ(i, v.x + (d.x * sum) / of, v.y + (d.y * sum) / of, v.z + (d.z * sum) / of);
      }
    }
  }
  if (!moved) return;
  for (const g of geos) {
    g.getAttribute('position').needsUpdate = true;
    g.computeVertexNormals();
    g.computeBoundingSphere();
  }
}

/** Put one workshop piece on a character: each part on its own bone (parts without one ride the chest). */
function wearRigid(body: CharacterBody, type: ArmourType, spec: LookSpec): THREE.Object3D[] {
  const recipe = toneArmour(generateEquipment(type, spec));
  const built = buildGear(recipe, gearFinish() && type !== 'cape');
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
    const piece = mergeGear(g);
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
/** A piece from its spec. `recipe`: this one instead of the one the generator makes from the spec. */
export function wearPiece(body: CharacterBody, type: ArmourType, spec: LookSpec, opts: { fit?: ArmourFitMode; girth?: boolean; under?: THREE.Object3D[]; beneath?: THREE.Object3D[]; recipe?: Recipe } = {}): THREE.Object3D[] {
  const fit = opts.fit ?? 'limited';
  if (fit === 'rigid') return wearRigid(body, type, spec);
  return wearSkinned(body, type, spec, fit === 'limited', opts.girth ?? true, opts.under, opts.beneath, opts.recipe);
}
