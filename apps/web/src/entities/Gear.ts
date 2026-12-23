/**
 * 3D looks for forged gear (forge expansion, phase 1), made by the creative director's Model Workshop
 * generator (world/workshop/equipment.js). Looks only: an item's stats always come from @alloy/item-gen.
 *
 * - The generator is loaded on demand (its own chunk), the first time someone has such an item.
 * - Each blueprint + rarity is built once, merged per material, and shared by every wearer.
 * - Held items go in a hand's grip frame: grip at the origin, head along local -Y (the bow in the left hand: Holds.ts).
 * - The shield and the helmet are placed the way the workshop fits its mannequin, using this
 *   character's own rest skeleton (T-pose), then parented to a bone so they follow the animation.
 *   The helmet is fitted to this character's head as modelled (measured from the skin's own
 *   vertices), not just its bones: Exo Gray's suit head is wider and deeper than Maria's, and a
 *   helmet sized by bone length alone let it poke through the crown (29 Nov).
 * - Body armour (chest, shoulders, hands, legs, feet, cape) shows on the base bodies only (docs/armour-lab.md):
 *   skinned to the body, fitted to its girth, with the body tucked in under it (WornArmour, loaded on demand with
 *   the generator). Maria and Exo wear their own outfit (it is their model), so armour over it isn't drawn.
 */
import * as THREE from 'three';
import { RESOURCES, recipeFromBlend } from '../world/workshop/frontierResources.js';
import { getBlueprint, lookCode, lookFromCode, type PieceLook } from '@alloy/item-gen';
import type { EquipmentIngredients, EquipmentMeta } from '../world/workshop/equipment.js';
import { buildModel } from '../world/workshop/core.js';
import { gearBank } from '../world/WorkshopModels';
import { buildGear, gearFinish, mergeGear } from './GearBuild';
import { toneArmour } from './ArmourTone';
import { CharacterBody } from './models/Characters';
import { gripShift, holdOf, holdTurn, type Hold } from './Holds';
import type { Rig } from './Rig';

export interface GearLook {
  /** Template: clone it (geometry and materials are shared). */
  group: THREE.Group;
  meta: EquipmentMeta;
}

/** The workshop mannequin's head (body.js), for scaling helmets to other heads. */
const MANNEQUIN_HEAD = new THREE.Vector3(0, 1.5549, -0.0329);
const MANNEQUIN_HEAD_TOP = new THREE.Vector3(0, 1.7649, 0.0287);
/**
 * The mannequin's head as modelled (body.js MANNEQUIN.head slices): half-width, front-back extent and
 * crown height. The workshop's helmets are built around it.
 */
const MANNEQUIN_SKULL = { halfWidth: 0.085, zMin: -0.1098, zMax: 0.102, top: 1.772 };

const looks = new Map<string, Promise<GearLook | null>>();
/**
 * How many looks are kept. Trying materials at the anvil builds one each time, so the ones unused longest are let go
 * (whoever wears one keeps it; it's built again if it's asked for again).
 */
const MAX_LOOKS = 160;

/** Keep a cached entry as the newest, and drop the oldest over the limit. */
export function remember<T>(cache: Map<string, T>, key: string, value: T, max: number): T {
  cache.delete(key);
  cache.set(key, value);
  for (const old of cache.keys()) {
    if (cache.size <= max) break;
    cache.delete(old);
  }
  return value;
}

type LookSpec = PieceLook;

/** A look in the short network form (other players' gear), and back. */
export const lookToNet = lookCode;
export const lookFromNet = lookFromCode;

/** The workshop's names for the game's own materials (iron ore is Emberhold iron). */
const WORKSHOP_ID = new Map(Object.entries(RESOURCES).flatMap(([id, r]) => (r.game ? [[r.game, id]] : [])));

/**
 * What the generator makes a look from: its shape and blend, and for a piece made of other materials than its recipe's,
 * the blend's four ingredients (and their proportions) with those put in.
 */
export function lookMaterials(look: LookSpec): { shape?: string; blend?: string; ingredients?: EquipmentIngredients } {
  const made = look.made && Object.fromEntries(Object.entries(look.made).map(([role, id]) => [role, WORKSHOP_ID.get(id) ?? id]));
  return { shape: look.shape, blend: look.blend, ...(made ? { ingredients: { ...recipeFromBlend(look.blend ?? ''), ...made } } : {}) };
}

/**
 * The look of a blueprint at a rarity (null: no workshop look, or it failed to build). Found blueprints
 * aren't in the standard table, so their look is passed in.
 */
export function gearLook(blueprintId: string, rarity: string, given?: LookSpec): Promise<GearLook | null> {
  const look = given ?? getBlueprint(blueprintId)?.look;
  const finished = gearFinish();
  const key = `${blueprintId}|${rarity}|${lookToNet(look) ?? ''}|${finished ? 'f' : ''}`;
  let p = looks.get(key);
  if (!p) {
    p = !look
      ? Promise.resolve(null)
      : import('../world/workshop/equipment.js')
          .catch((e: unknown) => {
            looks.delete(key); // couldn't be fetched: try again the next time it's needed
            throw e;
          })
          .then(({ generateEquipment }) => {
            // The seed is the blueprint, so every copy of a blueprint looks alike at a given rarity.
            const recipe = toneArmour(generateEquipment(look.type, { seed: blueprintId, rarity, ...lookMaterials(look) }));
            // A bow's string is kept out of the merge, as its own mesh, so a bow in hand can draw it (Holds.ts).
            const string = recipe.meta.type === 'bow' ? recipe.parts.find((p) => p.name === 'String') : undefined;
            const group = mergeGear(buildGear(string ? { ...recipe, parts: recipe.parts.filter((p) => p !== string) } : recipe, finished));
            if (string) {
              const mesh = buildModel({ ...recipe, parts: [string] }, gearBank()).children[0];
              mesh.name = 'String';
              group.add(mesh);
            }
            group.traverse((o) => {
              if ((o as THREE.Mesh).isMesh) o.castShadow = true;
            });
            return { group, meta: recipe.meta };
          })
          .catch((e: unknown) => {
            console.warn(`No look for ${blueprintId}: ${(e as Error).message}`);
            return null;
          });
  }
  return remember(looks, key, p, MAX_LOOKS);
}

/**
 * A held item in a hand's grip frame: the workshop builds it standing on y = 0 with meta.grip and meta.tip; the game
 * holds the grip at the origin with the head along -Y, turned for its hold (Holds.ts: a bow's string toward the archer).
 */
export function holdable(look: GearLook, hold: Hold = holdOf(look.meta.type)): { group: THREE.Group; reach: number } {
  const grip = new THREE.Vector3(...((look.meta.grip ?? look.meta.mount?.point ?? [0, 0.1, 0]) as [number, number, number]));
  grip.y += gripShift(hold);
  const tip = new THREE.Vector3(...((look.meta.tip ?? [0, 0.8, 0]) as [number, number, number]));
  const inner = look.group.clone();
  inner.position.copy(grip).negate();
  const outer = new THREE.Group();
  outer.rotation.copy(holdTurn(hold)); // +Y (toward the head) becomes -Y
  outer.add(inner);
  return { group: outer, reach: tip.distanceTo(grip) };
}

/** Rest (T-pose) bone transforms of a character in its model space, from the skin's bind data. */
function restBones(body: CharacterBody): { model: THREE.Object3D; bones: Map<string, { bone: THREE.Bone; rest: THREE.Matrix4 }> } | null {
  let skinned: THREE.SkinnedMesh | null = null;
  body.root.traverse((o) => {
    if (!skinned && (o as THREE.SkinnedMesh).isSkinnedMesh) skinned = o as THREE.SkinnedMesh;
  });
  const mesh = skinned as THREE.SkinnedMesh | null;
  if (!mesh) return null;
  const bones = new Map<string, { bone: THREE.Bone; rest: THREE.Matrix4 }>();
  mesh.skeleton.bones.forEach((bone, i) => {
    // boneInverse is the inverse of the bone's transform when the skin was bound: this is the bone's
    // rest (T-pose) transform in the skin's bind space. That space may be scaled differently from the
    // model now (the characters were bound at their own scale), so sizes are measured in it (bindScale).
    const rest = mesh.skeleton.boneInverses[i].clone().invert();
    bones.set(bone.name.replace(/^mixamorig:?/, ''), { bone, rest });
  });
  // The model node: the bones' common ancestor directly under the body root.
  let model: THREE.Object3D = mesh;
  while (model.parent && model.parent !== body.root) model = model.parent;
  return { model, bones };
}

const pos = (m: THREE.Matrix4) => new THREE.Vector3().setFromMatrixPosition(m);

/**
 * Put a worn or strapped piece on a character: `placeMetres` gives the piece's transform in the
 * character's rest pose, in metres (model space × unit). Returns the object added (to remove later).
 */
export function attachAtRest(body: CharacterBody, boneName: string, piece: THREE.Object3D, placeMetres: (restM: (name: string) => THREE.Vector3 | null) => THREE.Matrix4 | null): THREE.Object3D | null {
  const rb = restBones(body);
  const target = rb?.bones.get(boneName);
  if (!rb || !target) return null;
  // Bind units per metre: bones are unscaled in the model (1 model unit = body.unit metres), so a bone's
  // scale in bind space is bind units per model unit.
  const perModelUnit = new THREE.Vector3().setFromMatrixColumn(target.rest, 0).length();
  const f = perModelUnit / body.unit;
  const restM = (name: string) => {
    const b = rb.bones.get(name);
    return b ? pos(b.rest).divideScalar(f) : null;
  };
  const m = placeMetres(restM);
  if (!m) return null;
  // Metres -> bind space, then relative to the bone's rest transform (both in bind space).
  const bind = new THREE.Matrix4().makeScale(f, f, f).multiply(m);
  const local = target.rest.clone().invert().multiply(bind);
  local.decompose(piece.position, piece.quaternion, piece.scale);
  target.bone.add(piece);
  return piece;
}

/** Room between the forearm and a shield's back (its strap). */
const SHIELD_CLEARANCE = 0.012;
const forearms = new WeakMap<CharacterBody, Map<number, number | null>>();

/**
 * How far the outside of the left forearm stands above its bone line (metres, rest pose: the T-pose's "up" is the
 * outside of the arm), around a point `t` of the way from elbow to wrist. Read from the skin, as skullOf reads the head.
 */
export function forearmTop(body: CharacterBody, t: number): number | null {
  let byT = forearms.get(body);
  if (!byT) forearms.set(body, (byT = new Map()));
  if (byT.has(t)) return byT.get(t)!;
  let out: number | null = null;
  const rb = restBones(body);
  const fore = rb?.bones.get('LeftForeArm');
  const hand = rb?.bones.get('LeftHand');
  if (rb && fore && hand) {
    const f = new THREE.Vector3().setFromMatrixColumn(fore.rest, 0).length() / body.unit;
    const toMetres = new THREE.Matrix4().makeScale(1 / f, 1 / f, 1 / f).multiply(fore.rest);
    const a = pos(fore.rest).divideScalar(f);
    const b = pos(hand.rest).divideScalar(f);
    const len = a.distanceTo(b);
    const axis = b.clone().sub(a).normalize();
    const v = new THREE.Vector3();
    const heights: number[] = [];
    body.root.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh || mesh.userData.worn) return;
      const at = mesh.skeleton.bones.findIndex((bn) => bn.name.replace(/^mixamorig:?/, '') === 'LeftForeArm');
      if (at < 0) return;
      const g = mesh.geometry;
      const P = g.getAttribute('position');
      const I = g.getAttribute('skinIndex');
      const W = g.getAttribute('skinWeight');
      if (!P || !I || !W) return;
      const m = toMetres.clone().multiply(mesh.skeleton.boneInverses[at]).multiply(mesh.bindMatrix);
      for (let i = 0; i < P.count; i++) {
        let w = 0;
        for (let k = 0; k < 4; k++) if (I.getComponent(i, k) === at) w += W.getComponent(i, k);
        if (w < 0.5) continue;
        v.fromBufferAttribute(P, i).applyMatrix4(m).sub(a);
        const along = v.dot(axis) / len;
        if (Math.abs(along - t) > 0.15) continue;
        heights.push(v.y - axis.y * v.dot(axis));
      }
    });
    // The hand under the shield, too (playtest 2026-11-29): a shield's face spans the fist, and in the guard and block
    // poses the knuckles stand further out than the forearm, so they came through the face. The hand counts by how far
    // it reaches from the forearm's line in any direction (it turns at the wrist), not just its height.
    let handReach = 0;
    if (t >= 0.5) {
      const handIdx = new Set<number>();
      const reach: number[] = [];
      body.root.traverse((o) => {
        const mesh = o as THREE.SkinnedMesh;
        if (!mesh.isSkinnedMesh || mesh.userData.worn) return;
        handIdx.clear();
        mesh.skeleton.bones.forEach((bn, i) => {
          const n = bn.name.replace(/^mixamorig:?/, '');
          if (n === 'LeftHand' || (n.startsWith('LeftHand') && /Index1|Middle1|Ring1|Pinky1|Thumb1/.test(n))) handIdx.add(i);
        });
        if (!handIdx.size) return;
        const at = mesh.skeleton.bones.findIndex((bn) => bn.name.replace(/^mixamorig:?/, '') === 'LeftForeArm');
        if (at < 0) return;
        const g = mesh.geometry;
        const P = g.getAttribute('position');
        const I = g.getAttribute('skinIndex');
        const W = g.getAttribute('skinWeight');
        if (!P || !I || !W) return;
        const m = toMetres.clone().multiply(mesh.skeleton.boneInverses[at]).multiply(mesh.bindMatrix);
        for (let i = 0; i < P.count; i++) {
          let w = 0;
          for (let k = 0; k < 4; k++) if (handIdx.has(I.getComponent(i, k))) w += W.getComponent(i, k);
          if (w < 0.5) continue;
          v.fromBufferAttribute(P, i).applyMatrix4(m).sub(a);
          reach.push(v.clone().sub(axis.clone().multiplyScalar(v.dot(axis))).length());
        }
      });
      if (reach.length >= 10) {
        reach.sort((x, y) => x - y);
        const r = reach[Math.floor(reach.length * 0.95)];
        if (r > 0.015 && r < 0.15) handReach = r;
      }
    }
    if (heights.length >= 10) {
      heights.sort((x, y) => x - y);
      const h = heights[Math.floor(heights.length * 0.95)];
      if (h > 0.015 && h < 0.15) out = Math.max(h, handReach);
    }
  }
  byT.set(t, out);
  return out;
}

/** How thick the upper arm and elbow are counted, from their bone line (m): what must stay behind a shield. */
export const ARM_RADIUS = 0.055;
/** How quickly a shield eases out and back as the arm moves (per second). */
const SHIELD_EASE = 18;

/** A piece's own bounding box, in its local frame (its meshes' geometry, through their transforms below it). */
function localBox(piece: THREE.Object3D): THREE.Box3 {
  const box = new THREE.Box3();
  piece.updateMatrixWorld(true);
  const toLocal = piece.matrixWorld.clone().invert();
  const m = new THREE.Matrix4();
  piece.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    mesh.geometry.computeBoundingBox();
    m.multiplyMatrices(toLocal, mesh.matrixWorld);
    box.union(mesh.geometry.boundingBox!.clone().applyMatrix4(m));
  });
  return box;
}

/** How many cells across a shield's back map (each way). */
const BACK_CELLS = 16;

/**
 * Where a shield's back actually is, across its outline: for a grid over its face, the depth (local z) of its rearmost
 * surface there, or NaN where the shield doesn't cover. Read once from its meshes, along its face normal. A shield is
 * curved, so its bounding box's back is its edges' depth, well behind the back where the arm is (11 Dec 2026: measured
 * against the box, the arm always counted as through it, and the shield stood 10 cm off the forearm).
 */
export interface ShieldSurfaces {
  /** The rearmost back within r of (x, y), grips and straps included: what an arm must stay behind. NaN off the shield. */
  at(x: number, y: number, r: number): number;
  /** The rearmost of the shield's own back surface within r (its board, not a grip): where a forearm is strapped. */
  surface(x: number, y: number, r: number): number;
  /** The frontmost of its face within r: what a limb passing in front must stay in front of. */
  front(x: number, y: number, r: number): number;
}

export function shieldBack(piece: THREE.Object3D, box = localBox(piece)): ShieldSurfaces {
  piece.updateMatrixWorld(true);
  const toLocal = piece.matrixWorld.clone().invert();
  const n = BACK_CELLS;
  const w = (box.max.x - box.min.x) / n;
  const h = (box.max.y - box.min.y) / n;
  const depth = new Float32Array(n * n).fill(NaN);
  const board = new Float32Array(n * n).fill(NaN);
  const face = new Float32Array(n * n).fill(NaN);
  const m = new THREE.Matrix4();
  const local = new THREE.Vector3();
  piece.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const P = mesh.isMesh ? mesh.geometry.getAttribute('position') : null;
    if (!P) return;
    m.multiplyMatrices(toLocal, mesh.matrixWorld);
    // Every point, where it lies on the grid (in cells, a cell's middle on a whole number) and how deep.
    const at = new Float64Array(P.count * 3);
    for (let k = 0; k < P.count; k++) {
      local.fromBufferAttribute(P, k).applyMatrix4(m);
      at[k * 3] = (local.x - box.min.x) / w - 0.5;
      at[k * 3 + 1] = (local.y - box.min.y) / h - 0.5;
      at[k * 3 + 2] = local.z;
      // In its cell: a narrow part (a grip, a strap) can fall between the cells' middles.
      const c = Math.min(n - 1, Math.max(0, Math.round(at[k * 3]))) * n + Math.min(n - 1, Math.max(0, Math.round(at[k * 3 + 1])));
      if (!(depth[c] <= local.z)) depth[c] = local.z;
    }
    // Every triangle at the cells whose middles it covers, whichever way it faces. (Rays through the middles found the
    // same, but asked every triangle for every cell: a third of a second for a finished shield.)
    const ix = mesh.geometry.index;
    const corners = ix ? ix.count : P.count;
    for (let t = 0; t + 2 < corners; t += 3) {
      const a = (ix ? ix.getX(t) : t) * 3;
      const b = (ix ? ix.getX(t + 1) : t + 1) * 3;
      const c = (ix ? ix.getX(t + 2) : t + 2) * 3;
      const [ax, ay, bx, by, cx, cy] = [at[a], at[a + 1], at[b], at[b + 1], at[c], at[c + 1]];
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 1e-12) continue; // seen edge on
      const i1 = Math.min(n - 1, Math.floor(Math.max(ax, bx, cx)));
      const j0 = Math.max(0, Math.ceil(Math.min(ay, by, cy)));
      const j1 = Math.min(n - 1, Math.floor(Math.max(ay, by, cy)));
      for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const v = ((i - ax) * (cy - ay) - (cx - ax) * (j - ay)) / area;
          const u = ((bx - ax) * (j - ay) - (i - ax) * (by - ay)) / area;
          if (v < 0 || u < 0 || u + v > 1) continue;
          const z = at[a + 2] + v * (at[b + 2] - at[a + 2]) + u * (at[c + 2] - at[a + 2]);
          const k = i * n + j;
          if (!(depth[k] <= z)) depth[k] = z;
          if (!(board[k] <= z)) board[k] = z;
          if (!(face[k] >= z)) face[k] = z;
        }
      }
    }
  });
  /** Over the cells within r of (x, y): the least (rearmost) or greatest of a map, NaN if none is covered. */
  const pick = (map: Float32Array, x: number, y: number, r: number, most: boolean): number => {
    let out = NaN;
    const i0 = Math.max(0, Math.floor((x - r - box.min.x) / w));
    const i1 = Math.min(n - 1, Math.floor((x + r - box.min.x) / w));
    const j0 = Math.max(0, Math.floor((y - r - box.min.y) / h));
    const j1 = Math.min(n - 1, Math.floor((y + r - box.min.y) / h));
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const z = map[i * n + j];
        if (Number.isNaN(z)) continue;
        if (Number.isNaN(out) || (most ? z > out : z < out)) out = z;
      }
    }
    return out;
  };
  return {
    at: (x, y, r) => pick(depth, x, y, r, false),
    surface: (x, y, r) => pick(board, x, y, r, false),
    front: (x, y, r) => pick(face, x, y, r, true),
  };
}

/**
 * Keep the upper arm and elbow behind a strapped shield (playtest 3 Dec: they still came through it). The shield
 * rides the forearm, but the upper arm swings in its frame as the elbow bends, and in some poses it crossed the
 * shield's back. Each frame, after the animation, the points along the upper arm (shoulder to elbow, as thick as
 * ARM_RADIUS) are taken into the shield's frame: wherever one lies within the shield's outline and in front of its
 * back (its real back there: shieldBack), and further out than the forearm, the shield is eased out along its face just
 * far enough to cover it, and back in when the arm leaves.
 * Returns how far it's pushed now (m), for tests.
 */
export function guardArm(body: CharacterBody, piece: THREE.Object3D): () => number {
  const rb = restBones(body);
  const upper = rb?.bones.get('LeftArm')?.bone;
  const fore = rb?.bones.get('LeftForeArm')?.bone;
  const hand = rb?.bones.get('LeftHand')?.bone;
  let fingers: THREE.Object3D | null = null;
  body.root.traverse((o) => {
    if (!fingers && (o as THREE.Bone).isBone && /^(mixamorig:?)?LeftHandMiddle2$/.test(o.name)) fingers = o;
  });
  const legs = ['LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'].map((n) => rb?.bones.get(n)?.bone ?? null);
  const base = piece.position.clone();
  const baseQ = piece.quaternion.clone();
  // The shield's face normal is its local +Z (the outside of the forearm, as mounted); its back is the box's -Z side.
  const box = localBox(piece);
  const back = shieldBack(piece, box);
  const out = new THREE.Vector3(0, 0, 1).applyQuaternion(piece.quaternion); // in the bone's frame
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const p = new THREE.Vector3();
  const ws = new THREE.Vector3();
  let push = 0;
  let cant = 0;
  let last = performance.now();
  const legPts: THREE.Vector3[] = Array.from({ length: 2 * 2 * 7 }, () => new THREE.Vector3());
  const legR: number[] = new Array(legPts.length).fill(0);
  const wr = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const rot = new THREE.Quaternion();
  const q = new THREE.Vector3();
  /** How far the legs cut into the shield (local units) when it's canted by `angle` about the forearm. */
  const legsIn = (n: number, angle: number, pivot: THREE.Vector3): number => {
    rot.setFromAxisAngle(axis, -angle);
    let worst = 0;
    for (let i = 0; i < n; i++) {
      const rl = legR[i];
      q.copy(legPts[i]).sub(pivot).applyQuaternion(rot).add(pivot);
      const lo = back.at(q.x, q.y, rl);
      if (Number.isNaN(lo)) continue;
      const hi = back.front(q.x, q.y, rl);
      worst = Math.max(worst, Math.min(q.z + rl - lo, hi - (q.z - rl)));
    }
    return worst;
  };
  const step = (dt: number) => {
    if (!piece.parent || !upper || !fore) return push;
    piece.position.copy(base);
    piece.quaternion.copy(baseQ);
    piece.updateMatrixWorld(true);
    piece.getWorldScale(ws);
    const unitsPerMetre = 1 / Math.max(1e-6, ws.z); // the piece's local units, along its face normal
    const r = ARM_RADIUS * unitsPerMetre;
    upper.getWorldPosition(a);
    fore.getWorldPosition(b);
    piece.worldToLocal(a);
    piece.worldToLocal(b);
    // The legs (12 Dec 2026: a tall, curved shield cut into the thigh standing and blocking): where one would pass
    // through it, cant the shield about the forearm, the least that clears, so it stays strapped to the arm.
    let cantTarget = 0;
    if (hand) {
      piece.worldToLocal(hand.getWorldPosition(wr));
      axis.copy(wr).sub(b).normalize();
      let n = 0;
      for (let side = 0; side < 2; side++) {
        const [hip, knee, foot] = legs.slice(side * 3, side * 3 + 3);
        if (!hip || !knee || !foot) continue;
        const h0 = piece.worldToLocal(hip.getWorldPosition(new THREE.Vector3()));
        const k0 = piece.worldToLocal(knee.getWorldPosition(new THREE.Vector3()));
        const f0 = piece.worldToLocal(foot.getWorldPosition(new THREE.Vector3()));
        for (let k = 0; k < 7; k++) legR[n] = LEG_RADIUS * unitsPerMetre, legPts[n++].lerpVectors(h0, k0, k / 7);
        for (let k = 0; k < 7; k++) legR[n] = LEG_RADIUS * unitsPerMetre, legPts[n++].lerpVectors(k0, f0, k / 7);
      }
      if (legsIn(n, 0, b) > 0.004 * unitsPerMetre) {
        let best = 0;
        let bestIn = Infinity;
        for (let deg = 2; deg <= 30; deg += 2) {
          for (const sign of [1, -1]) {
            const ang = (sign * deg * Math.PI) / 180;
            const into = legsIn(n, ang, b);
            if (into < bestIn - 1e-6) {
              bestIn = into;
              best = ang;
            }
          }
          if (bestIn <= 0.002 * unitsPerMetre) break;
        }
        cantTarget = Math.max(-MAX_CANT, Math.min(MAX_CANT, best));
      }
    }
    cant += (cantTarget - cant) * Math.min(1, dt * SHIELD_EASE);
    // Out quickly (as the push): a leg never shows through for long.
    if (Math.abs(cantTarget) > Math.abs(cant) && Math.sign(cantTarget) === Math.sign(cant || cantTarget)) cant = cantTarget * Math.max(0.85, Math.abs(cant / (cantTarget || 1)));
    if (Math.abs(cant) > 1e-4) {
      // About the forearm's line through the elbow: that point stays where it is.
      rot.setFromAxisAngle(axis, cant);
      piece.quaternion.copy(baseQ).multiply(rot);
      const s0 = piece.scale.x;
      const shift = b.clone().sub(b.clone().applyQuaternion(rot)).multiplyScalar(s0).applyQuaternion(baseQ);
      piece.position.copy(base).add(shift);
      piece.updateMatrixWorld(true);
      piece.worldToLocal(a.copy(upper.getWorldPosition(a)));
      piece.worldToLocal(b.copy(fore.getWorldPosition(b)));
    }
    const pivotBase = piece.position.clone();
    let need = 0;
    // Not the elbow joint itself: it's the forearm's end, which the shield rides, and the mount already clears it.
    for (let i = 0; i < 8; i++) {
      p.lerpVectors(a, b, i / 8);
      // Within the outline (with the arm's thickness), and in front of the back there. No further out than the
      // forearm itself is fine: the mount already straps the shield clear of that, as the creative director approved it.
      const z = back.at(p.x, p.y, r);
      if (Number.isNaN(z)) continue;
      need = Math.max(need, p.z + r - Math.max(z, b.z + r));
    }
    // The fist and wrist as they bend (a block flexes the fist toward the face): never out through the front.
    if (hand) {
      const w = piece.worldToLocal(hand.getWorldPosition(wr));
      // The fingers as they are this frame (a fist bends at the wrist), or a fist's length on from the wrist.
      const tips = fingers as THREE.Object3D | null;
      const fist = tips ? piece.worldToLocal(tips.getWorldPosition(new THREE.Vector3())) : w.clone().addScaledVector(w.clone().sub(b).normalize(), 0.13 * unitsPerMetre);
      for (let k = 0; k <= 16; k++) {
        if (k <= 11) p.lerpVectors(b, w, k / 11);
        else p.lerpVectors(w, fist, (k - 11) / 5);
        const fingertip = k > 11;
        const z = back.front(p.x, p.y, (fingertip ? 0.01 : 0.03) * unitsPerMetre);
        if (Number.isNaN(z)) continue;
        // A finger wholly in front of the face (before an open crescent's horn) isn't through it.
        if (fingertip && p.z - 0.02 * unitsPerMetre >= z) continue;
        need = Math.max(need, p.z + (fingertip ? 0.024 : Math.max(0.04, forearmTop(body, Math.min(1, Math.max(0.1, k / 11))) ?? 0) + 0.006) * unitsPerMetre - z);
      }
    }
    const target = need / unitsPerMetre; // metres
    push += (target - push) * Math.min(1, dt * SHIELD_EASE);
    if (target > push) push = Math.max(push, target * 0.85); // out quickly, so it never shows through for long
    const parentScale = piece.parent.getWorldScale(new THREE.Vector3()).x || 1;
    const outNow = out.clone().applyQuaternion(baseQ.clone().invert()).applyQuaternion(piece.quaternion);
    piece.position.copy(pivotBase).addScaledVector(outNow, push / parentScale);
    return push;
  };
  const tick = (dt: number) => {
    if (!piece.parent) {
      body.afterUpdate.delete(tick);
      return;
    }
    step(dt);
  };
  body.afterUpdate.add(tick);
  return () => {
    const now = performance.now();
    const dt = (now - last) / 1000;
    last = now;
    return step(Math.max(dt, 1));
  };
}

/**
 * Set a strapped shield clear of the forearm and fist along their whole length, whatever its shape (12 Dec 2026: a
 * curved tower shield's face, mounted at one point, came down through the arm on either side of it). Along the arm,
 * from near the elbow to past the knuckles, the arm's own thickness there (forearmTop) must stay a board's thickness
 * behind the shield's face; where any of it wouldn't, the shield moves out along its face by just that much.
 * A shield that already clears (most) doesn't move. Returns how far it moved (m), for tests.
 */
export function fitToForearm(body: CharacterBody, piece: THREE.Object3D): number {
  const rb = restBones(body);
  const fore = rb?.bones.get('LeftForeArm')?.bone;
  const hand = rb?.bones.get('LeftHand')?.bone;
  if (!fore || !hand || !piece.parent) return 0;
  piece.updateMatrixWorld(true);
  const surfaces = shieldBack(piece);
  const u = 1 / Math.max(1e-6, piece.getWorldScale(new THREE.Vector3()).z); // local units per metre
  const elbow = piece.worldToLocal(fore.getWorldPosition(new THREE.Vector3()));
  const wrist = piece.worldToLocal(hand.getWorldPosition(new THREE.Vector3()));
  const along = wrist.clone().sub(elbow);
  const knuckles = wrist.clone().addScaledVector(along.clone().normalize(), 0.09 * u);
  const p = new THREE.Vector3();
  let need = 0;
  for (let k = 1; k <= 12; k++) {
    const t = k / 12; // 0.08 .. 1 of the forearm, then on over the fist
    const onFist = t > 0.84;
    if (onFist) p.lerpVectors(wrist, knuckles, (t - 0.84) / 0.16);
    else p.lerpVectors(elbow, wrist, t / 0.84);
    const top = forearmTop(body, onFist ? 1 : Math.max(0.1, t / 0.84)) ?? 0.05;
    // Behind the face, with a board's thickness to spare: a grip or a boss behind the board is meant to be held, so the
    // fist may sit among them, but nothing of the arm may come out through the front.
    const z = surfaces.front(p.x, p.y, 0.03 * u);
    if (Number.isNaN(z)) continue;
    need = Math.max(need, p.z + (top + FACE_SPARE) * u - z);
  }
  if (need <= 0) return 0;
  const out = new THREE.Vector3(0, 0, 1).applyQuaternion(piece.quaternion);
  piece.position.addScaledVector(out, need * piece.scale.z);
  return need / u;
}

/** How far behind a shield's face the arm must stay (m): about a board's thickness. */
const FACE_SPARE = 0.02;

/** How thick a leg is counted, around its bones (m), for keeping a shield off it. */
const LEG_RADIUS = 0.075;
/** The steepest a shield is canted off the legs (radians). */
const MAX_CANT = (30 * Math.PI) / 180;

/** The worn shield's name on the body (the Shield Throw looks for it). */
export const WORN_SHIELD = 'worn-shield';

/** A shield strapped along the outside of the left forearm (the workshop's shield mount). */
export function wearShield(body: CharacterBody, look: GearLook): THREE.Object3D | null {
  const piece = look.group.clone();
  const placed = attachAtRest(body, 'LeftForeArm', piece, (restM) => {
    const elbow = restM('LeftForeArm');
    const wrist = restM('LeftHand');
    if (!elbow || !wrist) return null;
    const Y = new THREE.Vector3(0, 0, 1);
    const X = new THREE.Vector3().crossVectors(Y, new THREE.Vector3(0, 1, 0));
    const Z = new THREE.Vector3().crossVectors(X, Y).normalize();
    const basis = new THREE.Matrix4().makeBasis(X, Y, Z);
    const t = look.meta.shape === 'buckler' ? 0.95 : 0.62;
    // Against the outside of this forearm as modelled, with a strap's clearance (a fixed 6.8 cm above the bone left a
    // gap on slimmer arms: creative director, 1 Dec).
    const top = forearmTop(body, t);
    const at = elbow.lerp(wrist, t).add(new THREE.Vector3(0, top === null ? 0.068 : top + SHIELD_CLEARANCE, 0));
    const point = new THREE.Vector3(...((look.meta.mount?.point ?? [0, 0, 0]) as [number, number, number])).applyMatrix4(new THREE.Matrix4().extractRotation(basis));
    return basis.setPosition(at.sub(point));
  });
  if (placed) {
    // Named, so the Shield Throw can find it, take it off the arm while it flies, and put it back.
    placed.name = WORN_SHIELD;
    fitToForearm(body, placed);
    guardArm(body, placed);
  }
  return placed;
}

/** A character's head as modelled, in rest-pose metres (model space), or null if it can't be read. */
export interface SkullFit {
  halfWidth: number;
  zMin: number;
  zMax: number;
  top: number;
}

const skulls = new WeakMap<CharacterBody, SkullFit | null>();

/**
 * Measure the head from the skin itself: every vertex mostly bound to the Head bone, taken to the
 * rest pose. Each skinned mesh is read in its own bind space and brought into the head bone's frame,
 * so a character made of several meshes (suit, visor, hair) measures as one head.
 */
export function skullOf(body: CharacterBody): SkullFit | null {
  if (skulls.has(body)) return skulls.get(body)!;
  let fit: SkullFit | null = null;
  const rb = restBones(body);
  const head = rb?.bones.get('Head');
  if (rb && head) {
    const f = new THREE.Vector3().setFromMatrixColumn(head.rest, 0).length() / body.unit;
    const toMetres = new THREE.Matrix4().makeScale(1 / f, 1 / f, 1 / f).multiply(head.rest);
    const v = new THREE.Vector3();
    const hb = pos(head.rest).divideScalar(f);
    let n = 0;
    let halfWidth = 0;
    let zMin = Infinity;
    let zMax = -Infinity;
    let top = -Infinity;
    body.root.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh || mesh.userData.worn) return;
      const at = mesh.skeleton.bones.findIndex((b) => b.name.replace(/^mixamorig:?/, '') === 'Head');
      if (at < 0) return;
      const g = mesh.geometry;
      const P = g.getAttribute('position');
      const I = g.getAttribute('skinIndex');
      const W = g.getAttribute('skinWeight');
      if (!P || !I || !W) return;
      // bind space -> the head bone's rest frame -> metres in the primary skin's rest space.
      const m = toMetres.clone().multiply(mesh.skeleton.boneInverses[at]).multiply(mesh.bindMatrix);
      for (let i = 0; i < P.count; i++) {
        let w = 0;
        for (let k = 0; k < 4; k++) if (I.getComponent(i, k) === at) w += W.getComponent(i, k);
        if (w < 0.5) continue;
        v.fromBufferAttribute(P, i).applyMatrix4(m);
        halfWidth = Math.max(halfWidth, Math.abs(v.x - hb.x));
        zMin = Math.min(zMin, v.z);
        zMax = Math.max(zMax, v.z);
        top = Math.max(top, v.y);
        n++;
      }
    });
    if (n >= 20 && halfWidth > 0.03 && top > hb.y) fit = { halfWidth, zMin, zMax, top };
  }
  skulls.set(body, fit);
  return fit;
}

/**
 * How to fit a mannequin helmet to a head: one uniform scale (so its shape is kept) large enough that
 * the head fits inside in width, depth and height, with a little room; centred front to back.
 */
export function helmetFit(head: THREE.Vector3, skull: SkullFit | null, top: THREE.Vector3 | null): { k: number; centre: THREE.Vector3; from: THREE.Vector3 } {
  const mannequinCentre = new THREE.Vector3(MANNEQUIN_HEAD.x, MANNEQUIN_HEAD.y, (MANNEQUIN_SKULL.zMin + MANNEQUIN_SKULL.zMax) / 2);
  if (!skull) {
    const k = top ? THREE.MathUtils.clamp(top.distanceTo(head) / MANNEQUIN_HEAD_TOP.distanceTo(MANNEQUIN_HEAD), 0.7, 1.4) : 1;
    return { k, centre: head.clone(), from: MANNEQUIN_HEAD.clone() };
  }
  const room = 1.04;
  const k = THREE.MathUtils.clamp(
    room * Math.max(skull.halfWidth / MANNEQUIN_SKULL.halfWidth, (skull.zMax - skull.zMin) / (MANNEQUIN_SKULL.zMax - MANNEQUIN_SKULL.zMin), (skull.top - head.y) / (MANNEQUIN_SKULL.top - MANNEQUIN_HEAD.y)),
    0.7,
    1.6,
  );
  return { k, centre: new THREE.Vector3(head.x, head.y, (skull.zMin + skull.zMax) / 2), from: mannequinCentre };
}

/** A helmet, moved and scaled from the mannequin's head to this character's. */
function wearHelmet(body: CharacterBody, look: GearLook): THREE.Object3D | null {
  const piece = look.group.clone();
  const skull = skullOf(body);
  return attachAtRest(body, 'Head', piece, (restM) => {
    const head = restM('Head');
    if (!head) return null;
    const { k, centre, from } = helmetFit(head, skull, restM('HeadTop_End'));
    return new THREE.Matrix4().makeTranslation(centre.x, centre.y, centre.z).multiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(-from.x, -from.y, -from.z));
  });
}

/** What a character wears that shows: off-hand and head (blueprint id and rarity of each). */
export interface WornGear {
  offhand?: { bp: string; rar: string; look?: LookSpec } | null;
  head?: { bp: string; rar: string; look?: LookSpec } | null;
  /** Worn body armour (base bodies only). */
  armour?: Array<{ bp: string; rar: string; look?: LookSpec }>;
}

/** Worn gear from the network form (AvatarState.gr). */
export function wornFromNet(gr: { o?: string; or?: string; ol?: string; h?: string; hr?: string; hl?: string } | undefined, ar?: Array<{ b: string; r: string; l?: string }>): WornGear {
  return {
    offhand: gr?.o ? { bp: gr.o, rar: gr.or ?? 'common', look: lookFromNet(gr.ol) } : null,
    head: gr?.h ? { bp: gr.h, rar: gr.hr ?? 'common', look: lookFromNet(gr.hl) } : null,
    armour: (ar ?? []).map((p) => ({ bp: p.b, rar: p.r, look: lookFromNet(p.l) })),
  };
}

/**
 * Keeps a character's worn gear (shield, helmet) on its body. Call set() when the gear changes and
 * refresh() after the body is swapped (a new character model).
 */
export class GearRack {
  private key = '';
  private gear: WornGear = {};
  private pieces: THREE.Object3D[] = [];
  private gen = 0;
  /**
   * Body armour as it was last fitted, by what it is, with what each part hangs on. A piece that hasn't changed goes back
   * on as it was: fitting one takes a tenth of a second or more, and a full set took over a second at every change.
   */
  private fitted = new Map<string, Array<{ part: THREE.Object3D; on: THREE.Object3D | null }>>();
  private fittedTo: CharacterBody | null = null;

  constructor(private body: () => Rig | CharacterBody) {}

  set(gear: WornGear): void {
    const key = JSON.stringify([gear.offhand ?? null, gear.head ?? null, gear.armour ?? []]);
    if (key === this.key) return;
    this.key = key;
    this.gear = gear;
    this.refresh();
  }

  /** Re-attach everything (after a body swap). */
  refresh(): void {
    for (const p of this.pieces) p.removeFromParent();
    this.pieces = [];
    const gen = ++this.gen;
    this.wearArmour(gen);
    const wear = (g: WornGear['head'], put: (b: CharacterBody, l: GearLook) => THREE.Object3D | null) => {
      if (!g) return;
      void gearLook(g.bp, g.rar, g.look).then((look) => {
        const b = this.body();
        if (!look || gen !== this.gen || !(b instanceof CharacterBody)) return;
        const p = put(b, look);
        if (p) this.pieces.push(p);
      });
    };
    wear(this.gear.offhand, wearShield);
    wear(this.gear.head, wearHelmet);
    // A base body's hair goes under a helmet (Person.ts).
    const body = this.body();
    if (body instanceof CharacterBody) body.showHair(!this.gear.head);
  }

  /** Body armour on a base body: each piece fitted and skinned to it, and the body tucked in under them. */
  private wearArmour(gen: number): void {
    const body = this.body();
    const list = (this.gear.armour ?? [])
      .map((a) => ({ a, look: a.look ?? getBlueprint(a.bp)?.look }))
      .filter((x): x is { a: (typeof x)['a']; look: LookSpec } => !!x.look && x.look.type !== 'helmet');
    if (!(body instanceof CharacterBody) || !body.isBase) return;
    void Promise.all([import('./WornArmour'), import('./BodyTuck')]).then(([{ wearPiece, ARMOUR_TYPES }, { tuckBody, coversOf }]) => {
      if (gen !== this.gen || this.body() !== body) return;
      // The chest first and the pauldrons over it (18 Dec 2026: the two sat in the same space and fought), the cape last,
      // laid over the pauldrons (playtest, 2 Dec: they came up through it).
      const rank = (t: string) => (t === 'chest' ? 0 : t === 'pauldrons' ? 2 : t === 'cape' ? 3 : 1);
      const order = [...list].sort((x, y) => rank(x.look.type) - rank(y.look.type));
      const chest: THREE.Object3D[] = [];
      let chestKey = '';
      const had = this.fittedTo === body ? this.fitted : new Map<string, never>();
      const fitted: typeof this.fitted = new Map();
      const shoulders: THREE.Object3D[] = [];
      const under: string[] = [];
      /** What's really on: clothes stay where a piece couldn't be made. */
      const really: string[] = [];
      for (const { a, look } of order) {
        if (!(ARMOUR_TYPES as readonly string[]).includes(look.type)) continue;
        const cape = look.type === 'cape';
        const pauldrons = look.type === 'pauldrons';
        // A cape is fitted over the pauldrons, the chest and the legs (it hangs clear of them), the pauldrons over the chest:
        // refitted when what's beneath changes.
        const key = JSON.stringify([a.bp, a.rar, look, cape ? under : pauldrons ? chestKey : '']);
        try {
          // The seed is the blueprint, as for every other look: every copy of a blueprint looks alike at a rarity.
          const parts = had.get(key) ?? wearPiece(body, look.type as (typeof ARMOUR_TYPES)[number], { seed: a.bp, rarity: a.rar, ...lookMaterials(look) }, { under: cape ? shoulders : undefined, beneath: cape ? [...this.pieces, ...(chest.length || !body.person ? [] : [body.person.shirt()])] : pauldrons ? chest : undefined }).map((part) => ({ part, on: part.parent }));
          for (const { part, on } of parts) if (part.parent !== on) on?.add(part);
          fitted.set(key, parts);
          const worn = parts.map((p) => p.part);
          if (look.type === 'pauldrons') shoulders.push(...worn);
          if (look.type === 'chest') ((chestKey = key), chest.push(...worn));
          if (look.type === 'pauldrons' || look.type === 'chest' || look.type === 'legs') under.push(key);
          this.pieces.push(...worn);
          if (worn.length) really.push(look.type);
        } catch (e) {
          console.warn(`No look for ${a.bp}: ${(e as Error).message}`);
        }
      }
      [this.fitted, this.fittedTo] = [fitted, body];
      const covers = coversOf(this.pieces);
      tuckBody(body, covers);
      body.wearing(really, covers);
    });
  }
}
