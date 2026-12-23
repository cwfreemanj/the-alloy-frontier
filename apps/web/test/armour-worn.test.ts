/**
 * Worn armour on the base bodies (docs/armour-lab.md), run on the real models in Node:
 * - every bone a forge piece's parts name has a place on the workshop mannequin (the right side is the left
 *   mirrored), so both halves of a pair are worn, not just the left;
 * - a painted body is tucked in under what's worn (and only the body: the armour keeps its shape), and put back after
 *   (a smith's clothes give way instead: smiths.test.ts);
 * - boots reach this body's toes and heels (Y Bot's foot is longer than the mannequin's), glove fingers stand outside
 *   the fingers, and helmets cover the skull;
 * - every body mesh is read in the rest pose (the joint pieces were bound in a different pose from the surface).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { BLUEPRINTS } from '@alloy/item-gen';
import { createBody, loadCharacters, type CharacterBody } from '../src/entities/models/Characters';
import { playerAnims } from '../src/entities/models/animSets';
import { ARMOUR_TYPES, girthOf, mannequinBone, restMetres, wearPiece, type ArmourType, type LookSpec } from '../src/entities/WornArmour';
import { BodySkin } from '../src/entities/ArmourSkin';
import { BACK_OF_SPINE, ClothCape, frontPieces, pieceIds } from '../src/entities/ClothCape';
import { ARM_RADIUS, forearmTop, gearLook, guardArm, helmetFit, skullOf, wearShield } from '../src/entities/Gear';
import { buildModel } from '../src/world/workshop/core.js';
import { workshopBank } from '../src/world/WorkshopModels';
import { coversOf, tuckBody } from '../src/entities/BodyTuck';
import { generateEquipment } from '../src/world/workshop/equipment.js';
import { setGearFinish } from '../src/entities/GearBuild';

const MODELS = resolve(__dirname, '../public/models');

/** The forge's armour blueprints that the game draws on a body, with their looks. */
const FORGE = Object.values(BLUEPRINTS)
  .filter((b) => b.look && (ARMOUR_TYPES as readonly string[]).includes(b.look.type))
  .map((b) => ({ id: b.id, type: b.look!.type as ArmourType, spec: { seed: b.id, rarity: 'rare', shape: b.look!.shape, blend: b.look!.blend } as LookSpec }));
/** Pieces made of a left and a right half. */
const PAIRED = new Set<ArmourType>(['pauldrons', 'gloves', 'legs', 'boots']);

describe('mannequin bones', () => {
  it('mirrors the left side for right-side bones', () => {
    for (const b of ['Arm', 'ForeArm', 'Hand', 'Shoulder', 'UpLeg', 'Leg', 'Foot', 'ToeBase', 'HandIndex1']) {
      const l = mannequinBone(`Left${b}`)!;
      expect(mannequinBone(`Right${b}`)!.toArray()).toEqual([-l.x, l.y, l.z]);
    }
    expect(mannequinBone('Nope')).toBeNull();
  });

  it('knows every bone a forge piece is built on', () => {
    expect(FORGE.length).toBeGreaterThanOrEqual(13);
    for (const f of FORGE) {
      const recipe = generateEquipment(f.type, f.spec) as { parts: Array<{ bone?: string }> };
      for (const p of recipe.parts) if (p.bone) expect(mannequinBone(p.bone), `${f.id}: ${p.bone}`).not.toBeNull();
    }
  });
});

describe('worn on a base body', () => {
  let body: CharacterBody;
  let slim: CharacterBody;
  /** Both without their smiths, as when those don't load: the body itself is what's drawn. */
  let painted: CharacterBody[];
  beforeAll(async () => {
    // As in characters.test.ts: serve /models/* from disk and stub the browser image path.
    (globalThis as Record<string, unknown>).Request = class {
      constructor(readonly url: string) {}
    };
    (globalThis as Record<string, unknown>).ProgressEvent ??= class {
      constructor(
        readonly type: string,
        init: Record<string, unknown> = {},
      ) {
        Object.assign(this, init);
      }
    };
    globalThis.fetch = (async (input: unknown) => {
      const url = typeof input === 'object' && input && 'url' in input ? String((input as { url: string }).url) : String(input);
      const path = resolve(MODELS, url.replace(/^.*\/models\//, '').replace(/\?.*$/, ''));
      return new Response(readFileSync(path), { status: 200, headers: { 'content-type': path.endsWith('.json') ? 'application/json' : 'application/octet-stream' } });
    }) as typeof fetch;
    (globalThis as Record<string, unknown>).self = globalThis;
    THREE.TextureLoader.prototype.load = function (_url: string, onLoad?: (t: THREE.Texture) => void) {
      const t = new THREE.Texture();
      setTimeout(() => onLoad?.(t));
      return t;
    } as typeof THREE.TextureLoader.prototype.load;
    delete (globalThis as Record<string, unknown>).createImageBitmap;
    expect(await loadCharacters()).toBe(true);
    body = createBody('ybot', 1.8, playerAnims('maria').loco)!;
    slim = createBody('xbot', 1.72, playerAnims('maria').loco)!;
    setGearFinish(false);
    painted = [createBody('ybot', 1.8, playerAnims('maria').loco)!, createBody('xbot', 1.72, playerAnims('maria').loco)!];
    setGearFinish(true);
    expect(body).toBeTruthy();
    expect(slim).toBeTruthy();
  }, 60_000);

  it('wears both halves of every paired piece', () => {
    for (const f of FORGE.filter((x) => PAIRED.has(x.type))) {
      const pieces = wearPiece(body, f.type, f.spec);
      const xs = coversOf(pieces).map((b) => b.getCenter(new THREE.Vector3()).x);
      expect(xs.some((x) => x > 0.05), `${f.id} left`).toBe(true);
      expect(xs.some((x) => x < -0.05), `${f.id} right`).toBe(true);
      for (const p of pieces) p.removeFromParent();
    }
  }, 30_000);

  it('tucks the body in under the armour, leaves the armour alone, and puts the body back', () => {
    const [body] = painted;
    const skin = (() => {
      let m: THREE.SkinnedMesh | null = null;
      body.root.traverse((o) => {
        if (!m && (o as THREE.SkinnedMesh).isSkinnedMesh && !o.userData.worn) m = o as THREE.SkinnedMesh;
      });
      return m!;
    })();
    const read = (m: THREE.Mesh) => {
      const P = m.geometry.getAttribute('position');
      return Array.from({ length: P.count * 3 }, (_, i) => P.getComponent(Math.floor(i / 3), i % 3));
    };
    const pieces = FORGE.filter((f) => f.type === 'chest' || f.type === 'boots').slice(0, 2).flatMap((f) => wearPiece(body, f.type, f.spec));
    const armourBefore = pieces.map((p) => read(p as THREE.Mesh));
    expect(tuckBody(body, [])).toBe(0);
    const bare = read(skin);
    const moved = tuckBody(body, coversOf(pieces));
    expect(moved).toBeGreaterThan(500);
    // Moved by up to the tuck depth (2.5 cm), in metres, and not at all far from the armour.
    const tucked = read(skin);
    const shift = bare.map((v, i) => Math.abs(v - tucked[i]));
    expect(Math.max(...shift)).toBeGreaterThan(0.01);
    expect(Math.max(...shift)).toBeLessThan(0.03);
    expect(pieces.map((p) => read(p as THREE.Mesh))).toEqual(armourBefore);
    expect(tuckBody(body, [])).toBe(0);
    expect(read(skin)).toEqual(bare);
    for (const p of pieces) p.removeFromParent();
  }, 30_000);

  it('fits boots to the foot: the toes and heel stay inside', () => {
    for (const b of [body, slim]) {
      const skin = BodySkin.of(b)!;
      const names = skin.target.skeleton.bones.map((x) => x.name.replace(/^mixamorig:?/, ''));
      for (const f of FORGE.filter((x) => x.type === 'boots')) {
        const pieces = wearPiece(b, f.type, f.spec);
        for (const [side, sx] of [['Left', 1], ['Right', -1]] as const) {
          const ankle = restMetres(b, `${side}Foot`)!;
          // The foot below the ankle, and the boot on that side.
          const foot = new THREE.Box3();
          skin.forEachPoint((x, y, z, bone) => {
            if (/^(Foot|ToeBase|Toe_End)$/.test(names[bone].replace(side, '')) && names[bone].startsWith(side) && y <= ankle.y) foot.expandByPoint(new THREE.Vector3(x, y, z));
          });
          const boot = new THREE.Box3();
          for (const c of coversOf(pieces)) if (c.getCenter(new THREE.Vector3()).x * sx > 0) boot.union(c);
          const id = `${b.id} ${f.id} ${side}`;
          expect(boot.max.z, `${id} toes`).toBeGreaterThanOrEqual(foot.max.z);
          expect(boot.min.z, `${id} heel`).toBeLessThanOrEqual(foot.min.z);
          expect(boot.max.x, `${id} side`).toBeGreaterThanOrEqual(foot.max.x);
          expect(boot.min.x, `${id} side`).toBeLessThanOrEqual(foot.min.x);
          // A fitted boot is no more than a few centimetres longer than the foot.
          expect(boot.max.z - foot.max.z, `${id} not too long`).toBeLessThan(0.04);
        }
        for (const p of pieces) p.removeFromParent();
      }
      // Y Bot's foot is longer than the mannequin's scaled by height, so its boots are stretched; never by more than the limit.
      const r = girthOf(b)!.footFit('Left')!.ratios;
      for (const v of Object.values(r)) expect(v).toBeGreaterThanOrEqual(0.92), expect(v).toBeLessThanOrEqual(1.25);
    }
    expect(girthOf(body)!.footFit('Left')!.ratios.toe).toBeGreaterThan(1.05);
  }, 30_000);

  it('sizes helmets to the skull, crown and all', () => {
    for (const b of [body, slim]) {
      const skull = skullOf(b)!;
      expect(skull, b.id).toBeTruthy();
      const head = restMetres(b, 'Head')!;
      const { k, centre, from } = helmetFit(head, skull, restMetres(b, 'HeadTop_End'));
      const m = new THREE.Matrix4().makeTranslation(centre.x, centre.y, centre.z).multiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(-from.x, -from.y, -from.z));
      for (const f of FORGE.filter((x) => x.type === 'helmet')) {
        const helmet = buildModel(generateEquipment('helmet', f.spec), workshopBank());
        const box = new THREE.Box3().setFromObject(helmet).applyMatrix4(m);
        const id = `${b.id} ${f.id}`;
        expect(box.max.y, `${id} crown`).toBeGreaterThan(skull.top);
        expect(Math.min(box.max.x - head.x, head.x - box.min.x), `${id} width`).toBeGreaterThan(skull.halfWidth);
        expect(box.max.z, `${id} front`).toBeGreaterThan(skull.zMax);
        expect(box.min.z, `${id} back`).toBeLessThan(skull.zMin);
      }
    }
  }, 30_000);

  it('reads every body mesh in the rest pose, joint pieces included', () => {
    // A finger's skin is all within a few centimetres of its bone. Read through the bind matrix alone, the joint
    // pieces' finger skin sat 11 cm above the hand.
    for (const b of [body, slim]) {
      const skin = BodySkin.of(b)!;
      const names = skin.target.skeleton.bones.map((x) => x.name.replace(/^mixamorig:?/, ''));
      const bone = restMetres(b, 'LeftHandIndex2')!;
      let far = 0;
      let n = 0;
      skin.forEachPoint((x, y, z, i) => {
        if (names[i] !== 'LeftHandIndex2') return;
        n++;
        if (bone.distanceTo(new THREE.Vector3(x, y, z)) > 0.05) far++;
      });
      expect(n, b.id).toBeGreaterThan(100);
      expect(far, b.id).toBe(0);
    }
  }, 30_000);

  it('thickens glove fingers to stand outside the fingers', () => {
    const fingers = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].flatMap((f) => [1, 2, 3].map((j) => `LeftHand${f}${j}`));
    for (const b of [body, slim]) {
      const fit = girthOf(b)!.fingers;
      const skin = BodySkin.of(b)!;
      for (const f of FORGE.filter((x) => x.type === 'gloves')) {
        const pieces = wearPiece(b, f.type, f.spec) as THREE.SkinnedMesh[];
        for (const name of fingers) {
          const reach = fit.reach(name)!;
          expect(reach, name).toBeGreaterThan(0.005);
          // The glove pieces on this finger bone (by weight), back in metres, and their median distance from the bone line.
          const bi = skin.boneIndex(name);
          const a = restMetres(b, name)!;
          const tip = restMetres(b, name.replace(/\d$/, (d) => String(+d + 1)));
          const dir = tip ? tip.clone().sub(a) : a.clone().sub(restMetres(b, name.replace(/\d$/, (d) => String(+d - 1)))!);
          const line = new THREE.Line3(a, a.clone().add(dir));
          const d: number[] = [];
          const v = new THREE.Vector3();
          const c = new THREE.Vector3();
          const toM = new THREE.Matrix4().makeScale(1 / skin.f, 1 / skin.f, 1 / skin.f);
          for (const p of pieces) {
            const P = p.geometry.getAttribute('position');
            const I = p.geometry.getAttribute('skinIndex');
            const W = p.geometry.getAttribute('skinWeight');
            const m = toM.clone().multiply(p.bindMatrix);
            for (let i = 0; i < P.count; i++) {
              if (I.getComponent(i, 0) !== bi || W.getComponent(i, 0) < 0.6) continue;
              line.closestPointToPoint(v.fromBufferAttribute(P, i).applyMatrix4(m), true, c);
              d.push(v.distanceTo(c));
            }
          }
          if (d.length < 20) continue; // a finger the glove leaves bare
          d.sort((x, y) => x - y);
          expect(d[Math.floor(d.length / 2)], `${b.id} ${f.id} ${name}`).toBeGreaterThanOrEqual(reach);
        }
        for (const p of pieces) p.removeFromParent();
      }
    }
  }, 30_000);

  it('never tucks a finger through itself', () => {
    // Fingers are about 1 cm thick: tucked the full 2.5 cm, the top of a finger came out of the underside of a glove.
    for (const b of painted) {
      let skin: THREE.SkinnedMesh | null = null;
      b.root.traverse((o) => {
        if (!skin && (o as THREE.SkinnedMesh).isSkinnedMesh && !o.userData.worn) skin = o as THREE.SkinnedMesh;
      });
      const m = skin as unknown as THREE.SkinnedMesh;
      const gloves = FORGE.filter((f) => f.type === 'gloves').slice(0, 1).flatMap((f) => wearPiece(b, f.type, f.spec));
      tuckBody(b, []);
      const P = m.geometry.getAttribute('position');
      const bare = Array.from({ length: P.count * 3 }, (_, i) => P.getComponent(Math.floor(i / 3), i % 3));
      expect(tuckBody(b, coversOf(gloves))).toBeGreaterThan(100);
      const I = m.geometry.getAttribute('skinIndex');
      const W = m.geometry.getAttribute('skinWeight');
      // Each finger bone's line (rest pose, metres): a vertex is never moved more than half its distance from it.
      const sk = m.skeleton;
      const restOf = (i: number) => new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[i].clone().invert()).divideScalar(BodySkin.of(b)!.f);
      const lines = sk.bones.map((x, i) => {
        if (!/Hand(Thumb|Index|Middle|Ring|Pinky)[123]$/.test(x.name)) return null;
        const child = x.children.find((c) => (c as THREE.Bone).isBone) as THREE.Bone | undefined;
        return new THREE.Line3(restOf(i), child ? restOf(sk.bones.indexOf(child)) : restOf(i));
      });
      const f = BodySkin.of(b)!.f;
      const v = new THREE.Vector3();
      const c = new THREE.Vector3();
      let worst = -Infinity;
      let most = 0;
      let n = 0;
      for (let i = 0; i < P.count; i++) {
        let best = 0;
        for (let k = 1; k < 4; k++) if (W.getComponent(i, k) > W.getComponent(i, best)) best = k;
        const line = lines[I.getComponent(i, best)];
        if (!line) continue;
        n++;
        v.set(bare[i * 3], bare[i * 3 + 1], bare[i * 3 + 2]).applyMatrix4(m.bindMatrix).divideScalar(f);
        line.closestPointToPoint(v, true, c);
        const room = v.distanceTo(c);
        const moved = c.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(m.bindMatrix).divideScalar(f).distanceTo(v);
        most = Math.max(most, moved);
        worst = Math.max(worst, moved - room * 0.5);
      }
      expect(n, b.id).toBeGreaterThan(200);
      expect(most, `${b.id} fingers tucked (m)`).toBeGreaterThan(0.001);
      expect(worst, `${b.id} finger tucked past half its room (m)`).toBeLessThan(0.0005);
      tuckBody(b, []);
      for (const p of gloves) p.removeFromParent();
    }
  }, 30_000);

  it('sits pauldrons over the shoulder joint, not off the root of the collarbone (creative director, 1 Dec)', () => {
    for (const b of [body, slim]) {
      for (const f of FORGE.filter((x) => x.type === 'pauldrons')) {
        const pieces = wearPiece(b, f.type, f.spec);
        for (const side of ['Left', 'Right']) {
          const joint = restMetres(b, `${side}Arm`)!;
          const sign = Math.sign(joint.x);
          const half = coversOf(pieces).filter((c) => Math.sign(c.getCenter(new THREE.Vector3()).x) === sign);
          expect(half.length, `${b.id} ${f.id} ${side}`).toBeGreaterThan(0);
          const box = half.reduce((u, c) => u.union(c), new THREE.Box3());
          // Over the joint, as the workshop builds it on the mannequin. Placed from the collarbone's root they sat about
          // 2 cm in front of it, and on Smith (slim) 4-5 cm out past it.
          const c = box.getCenter(new THREE.Vector3());
          expect(Math.abs(c.z - joint.z), `${b.id} ${f.id} ${side} front-back off the joint (m)`).toBeLessThan(0.012);
          expect(Math.abs(c.x - joint.x), `${b.id} ${f.id} ${side} out from the joint (m)`).toBeLessThan(0.045);
        }
        for (const p of pieces) p.removeFromParent();
      }
    }
  }, 30_000);

  it('holds a weapon by the middle of its handle: the grip is the middle of the knuckles (creative director, 1 Dec)', () => {
    for (const b of [body, slim]) {
      const bone = b.rHand.parent!;
      const knuckles = ['Index1', 'Middle1', 'Ring1', 'Pinky1'].map((n) => bone.children.find((c) => c.name.replace(/^mixamorig:?/, '') === `RightHand${n}`)!);
      const centre = knuckles.reduce((s, c) => s.add(c.position), new THREE.Vector3()).divideScalar(4);
      const along = new THREE.Vector3(0, -1, 0).applyQuaternion(b.rHand.quaternion);
      const off = centre.sub(b.rHand.position).dot(along) * b.unit; // bone units -> metres
      expect(Math.abs(off), `${b.id} handle middle to knuckle middle (m)`).toBeLessThan(0.002);
    }
  });

  it('covers the pelvis: what rides the hips keeps the forge gap over it, on the slim body too (creative director, 1 Dec)', () => {
    // The slim body's waist is a narrow joint and its pelvis is wider: fitted by the waist alone, the seat and sides
    // of leg pieces sat inside the pelvis and the body came through.
    const legs = FORGE.filter((f) => f.type === 'legs');
    expect(legs.length).toBeGreaterThan(0);
    for (const b of [body, slim]) {
      const skin = BodySkin.of(b)!;
      const names = skin.target.skeleton.bones.map((x) => x.name.replace(/^mixamorig:?/, ''));
      // Between the hip joints and the hips bone: pelvis, not thighs.
      const hipsY = (restMetres(b, 'Hips')!.y + restMetres(b, 'LeftUpLeg')!.y) / 2;
      const xs: number[] = [];
      const zs: number[] = [];
      skin.forEachPoint((x, y, z, bone) => {
        if (names[bone] !== 'Hips' || Math.abs(y - hipsY) > 0.03) return;
        xs.push(Math.abs(x));
        zs.push(z);
      });
      xs.sort((p, q) => p - q);
      zs.sort((p, q) => p - q);
      const side = xs[Math.floor(xs.length * 0.95)];
      const seat = zs[Math.floor(zs.length * 0.05)];
      for (const f of legs) {
        const pieces = wearPiece(b, f.type, f.spec);
        // The parts across the middle of the body at the hips (not one leg's).
        const across = coversOf(pieces).filter((c) => Math.abs(c.min.x + c.max.x) < 0.01 && c.min.y < hipsY && c.max.y > hipsY);
        expect(across.length, `${b.id} ${f.id}`).toBeGreaterThan(0);
        // Within the tuck depth (BodyTuck pulls the last of the body in under it).
        expect(Math.max(...across.map((c) => c.max.x)), `${b.id} ${f.id} sides`).toBeGreaterThan(side - 0.02);
        expect(Math.min(...across.map((c) => c.min.z)), `${b.id} ${f.id} seat`).toBeLessThan(seat + 0.02);
        for (const p of pieces) p.removeFromParent();
      }
    }
  }, 30_000);

  it('straps a shield clear of the fist as well as the forearm (playtest 2026-11-29)', () => {
    for (const b of [body, slim]) {
      const skin = BodySkin.of(b)!;
      const names = skin.target.skeleton.bones.map((x) => x.name.replace(/^mixamorig:?/, ''));
      const elbow = restMetres(b, 'LeftForeArm')!;
      const axis = restMetres(b, 'LeftHand')!.sub(elbow).normalize();
      const reach: number[] = [];
      skin.forEachPoint((x, y, z, bone) => {
        if (names[bone] !== 'LeftHand') return;
        const d = new THREE.Vector3(x, y, z).sub(elbow);
        reach.push(d.sub(axis.clone().multiplyScalar(d.dot(axis))).length());
      });
      reach.sort((p, q) => p - q);
      const fist = reach[Math.floor(reach.length * 0.95)];
      expect(forearmTop(b, 0.62)!, `${b.id} (fist ${fist.toFixed(3)} m)`).toBeGreaterThan(fist - 0.005);
      // Short of the hand (a buckler sits on the wrist): the forearm alone.
      expect(forearmTop(b, 0.3)!, b.id).toBeLessThan(0.055);
    }
  });

  it('fits every shape of shield to the forearm, and off the legs (12 Dec 2026)', async () => {
    // A curved tower shield's face came down through the arm and fist, and its back into the thigh. Every shape the
    // workshop makes, on both bodies: nothing of the forearm or fist out through the face, no leg inside the shield
    // standing, walking, running or blocking, and the strap still on the arm (the board's back within 4 cm of it).
    const named = (b: CharacterBody, n: string) => {
      let f: THREE.Object3D | null = null;
      b.root.traverse((o) => {
        if (!f && (o as THREE.Bone).isBone && o.name.replace(/^mixamorig:?/, '') === n) f = o;
      });
      return f as THREE.Object3D | null;
    };
    for (const b of [body, slim])
      for (const shape of ['round', 'heater', 'kite', 'tower', 'cog', 'crescent', 'petal', 'buckler', 'fan']) {
        const look = await gearLook(`fit_${shape}`, 'epic', { type: 'shield', shape, blend: 'emberhold_smithy' } as never);
        const piece = wearShield(b, look!)!;
        const meshes: THREE.Object3D[] = [];
        piece.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) meshes.push(o);
        });
        const ray = new THREE.Raycaster();
        // The shield's rearmost and frontmost surfaces through a point (local units), cast through its triangles.
        const through = (p: THREE.Vector3): [number, number] => {
          let lo = Infinity;
          let hi = -Infinity;
          for (const dz of [1000, -1000]) {
            const from = piece.localToWorld(new THREE.Vector3(p.x, p.y, p.z + dz));
            const to = piece.localToWorld(new THREE.Vector3(p.x, p.y, p.z - dz));
            ray.set(from, to.sub(from).normalize());
            for (const h of ray.intersectObjects(meshes, false)) {
              const z = piece.worldToLocal(h.point.clone()).z;
              lo = Math.min(lo, z);
              hi = Math.max(hi, z);
            }
          }
          return [lo, hi];
        };
        const along = (names: string[], f: (p: THREE.Vector3, lo: number, hi: number) => number) => {
          const pts = names.map((n) => piece.worldToLocal(named(b, n)!.getWorldPosition(new THREE.Vector3())));
          let worst = -Infinity;
          for (let i = 0; i + 1 < pts.length; i++)
            for (let k = 0; k <= 6; k++) {
              const p = new THREE.Vector3().lerpVectors(pts[i], pts[i + 1], k / 6);
              const [lo, hi] = through(p);
              if (lo !== Infinity) worst = Math.max(worst, f(p, lo, hi));
            }
          return worst;
        };
        const poses: Array<[string, () => void]> = [
          ['standing', () => { for (let k = 0; k < 24; k++) b.update(1 / 12, { kind: 'loco', speed: 0 }); }],
          ['walking', () => { for (let k = 0; k < 5; k++) b.update(1 / 12, { kind: 'loco', speed: 1.6 }); }],
          ['running', () => { for (let k = 0; k < 6; k++) b.update(1 / 12, { kind: 'loco', speed: 5 }); }],
          ['blocking', () => { for (let k = 0; k < 6; k++) b.update(1 / 12, { kind: 'clip', clip: 'p_block', time: 0.5, fade: 0 } as never); }],
        ];
        for (const [pose, go] of poses) {
          go();
          b.root.updateMatrixWorld(true);
          const ws = piece.getWorldScale(new THREE.Vector3()).z;
          // Out through the face: the arm reaching past the front while part of it is still behind it (an arm wholly in
          // front of a shield, as a fist before an open crescent's horn, isn't through it).
          const through = (r: number) => (p: THREE.Vector3, _lo: number, hi: number) => (p.z - r / ws < hi ? p.z + r / ws - hi : -1);
          const arm = along(['LeftForeArm', 'LeftHand'], through(0.035)) * ws;
          expect(arm, `${b.id} ${shape} ${pose}: arm out through the face (m)`).toBeLessThan(0.002);
          // The fingers may graze a rim (a kite's point, blocking: 2 mm), but not reach through the shield. Not the open
          // crescent's: its fist closes into the grip bar behind it (up to 3 cm on the slim body, as before 12 Dec),
          // which doesn't show from the front.
          const fingers = along(['LeftHand', 'LeftHandMiddle2'], through(0.02)) * ws;
          if (shape !== 'crescent') expect(fingers, `${b.id} ${shape} ${pose}: fingers out through the face (m)`).toBeLessThan(0.01);
          for (const side of ['Left', 'Right']) {
            const leg = along([`${side}UpLeg`, `${side}Leg`, `${side}Foot`], (p, lo, hi) => Math.min(p.z + 0.07 / ws - lo, hi - (p.z - 0.07 / ws))) * ws;
            expect(leg, `${b.id} ${shape} ${pose}: ${side.toLowerCase()} leg inside the shield (m)`).toBeLessThan(0.004);
          }
        }
        // Still strapped on: at the wrist, the board's back within 4 cm of the arm's skin.
        const wsz = piece.getWorldScale(new THREE.Vector3()).z;
        const wrist = piece.worldToLocal(named(b, 'LeftHand')!.getWorldPosition(new THREE.Vector3()));
        const [lo] = through(wrist);
        if (lo !== Infinity) expect((lo - wrist.z) * wsz - (forearmTop(b, 0.95) ?? 0), `${b.id} ${shape}: strap gap at the wrist (m)`).toBeLessThan(0.04);
        piece.removeFromParent();
      }
  }, 300_000);

  it('keeps the upper arm and elbow behind a shield in every pose (playtest 3 Dec)', async () => {
    const clips: Array<{ clip: string; dur: number } | 'idle' | 'walk' | 'run'> = ['idle', 'walk', 'run', { clip: 'p_block', dur: 1 }, { clip: 'p_light1', dur: 1 }, { clip: 'p_light2', dur: 1 }, { clip: 'p_heavy', dur: 1.4 }, { clip: 'p_dodge', dur: 0.6 }, { clip: 'p_stagger', dur: 0.8 }];
    let worstBefore = 0;
    for (const b of [body, slim]) {
      for (const id of ['iron_shield', 'ironglass_shield']) {
        const look = await gearLook(id, 'common');
        expect(look, id).not.toBeNull();
        const piece = wearShield(b, look!)!;
        expect(piece, id).not.toBeNull();
        const settle = guardArm(b, piece);
        const bone = (n: string) => {
          let f: THREE.Object3D | null = null;
          b.root.traverse((o) => {
            if (!f && (o as THREE.Bone).isBone && o.name.replace(/^mixamorig:?/, '') === n) f = o;
          });
          return f! as THREE.Object3D;
        };
        const upper = bone('LeftArm');
        const fore = bone('LeftForeArm');
        // How far the upper arm stands out through the shield's real back (cast through its triangles here, not the
        // game's grid), beyond where the strapped forearm itself is (the elbow where it was before any push: the push
        // moves the shield, not the arm).
        const meshes: THREE.Object3D[] = [];
        piece.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) meshes.push(o);
        });
        const ray = new THREE.Raycaster();
        const backAt = (p: THREE.Vector3): number => {
          let z = Infinity;
          for (const dz of [1000, -1000]) {
            const from = piece.localToWorld(new THREE.Vector3(p.x, p.y, p.z + dz));
            const to = piece.localToWorld(new THREE.Vector3(p.x, p.y, p.z - dz));
            ray.set(from, to.sub(from).normalize());
            for (const h of ray.intersectObjects(meshes, false)) z = Math.min(z, piece.worldToLocal(h.point.clone()).z);
          }
          return z;
        };
        const inFront = (pushed = 0) => {
          piece.updateMatrixWorld(true);
          const ws = piece.getWorldScale(new THREE.Vector3());
          const r = (ARM_RADIUS * 0.6) / ws.z; // a little inside the counted thickness
          const a = piece.worldToLocal(upper.getWorldPosition(new THREE.Vector3()));
          const c = piece.worldToLocal(fore.getWorldPosition(new THREE.Vector3()));
          let worst = 0;
          for (let i = 0; i < 8; i++) {
            const p = new THREE.Vector3().lerpVectors(a, c, i / 8);
            const back = backAt(p);
            if (back === Infinity) continue; // not over the shield
            worst = Math.max(worst, (p.z + r - Math.max(back, c.z + pushed / ws.z + r)) * ws.z);
          }
          return worst;
        };
        let pushes = 0;
        let frames = 0;
        for (const c of clips) {
          for (let k = 0; k < 12; k++) {
            if (typeof c === 'string') b.update(1 / 12, { kind: 'loco', speed: c === 'idle' ? 0 : c === 'walk' ? 1.6 : 4 });
            else b.update(1 / 60, { kind: 'clip', clip: c.clip, time: (k / 11) * c.dur, fade: 0 });
            b.root.updateMatrixWorld(true);
            // Without the guard (where the mount alone leaves it), then with it settled.
            const pushed = settle();
            frames++;
            if (c === 'idle' || c === 'walk' || c === 'run') pushes = Math.max(pushes, pushed);
            piece.position.addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(piece.quaternion), -pushed / (piece.parent!.getWorldScale(new THREE.Vector3()).x || 1));
            worstBefore = Math.max(worstBefore, inFront());
            expect(inFront(settle()), `${b.id} ${id} ${typeof c === 'string' ? c : c.clip} frame ${k}`).toBeLessThan(0.004);
          }
        }
        // Standing, walking and running, the arm is behind the shield: it stays strapped to the forearm, not held out off
        // it (11 Dec 2026: measured against its bounding box, the guard held every shield ~10 cm off the arm).
        expect(pushes, `${b.id} ${id} pushed out while moving`).toBeLessThan(0.01);
        expect(frames).toBeGreaterThan(0);
        piece.removeFromParent();
      }
    }
    // The arm did reach through somewhere before the guard (or this test would prove nothing).
    expect(worstBefore).toBeGreaterThan(0.004);
  }, 60_000);

  it('measures the forearm, so a shield is strapped against it', () => {
    for (const b of [body, slim]) {
      const top = forearmTop(b, 0.62);
      expect(top, b.id).not.toBeNull();
      expect(top!, `${b.id} forearm (m)`).toBeGreaterThan(0.025);
      // With the fist under the shield's face (playtest 2026-11-29), still a strap's width from the arm.
      expect(top!, `${b.id} forearm (m)`).toBeLessThan(0.08);
    }
  });

  /** A skinned cape's vertices back in rest-pose metres (undoing skinCape's move into the body's geometry space). */
  /** A piece's vertices in rest metres: a skinned piece through its bind; a cloth cape in the body root's space. */
  const capeMetres = (b: CharacterBody, m: THREE.Mesh): THREE.Vector3[] => {
    const P = m.geometry.getAttribute('position');
    if (!(m as THREE.SkinnedMesh).isSkinnedMesh) {
      b.root.updateMatrixWorld(true);
      return Array.from({ length: P.count }, (_, i) => b.root.worldToLocal(m.localToWorld(new THREE.Vector3().fromBufferAttribute(P, i))));
    }
    const f = BodySkin.of(b)!.f;
    const back = new THREE.Matrix4().makeScale(1 / f, 1 / f, 1 / f).multiply((m as THREE.SkinnedMesh).bindMatrix);
    return Array.from({ length: P.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(back));
  };
  const CAPES = FORGE.filter((x) => x.type === 'cape');
  const boneOf = (b: CharacterBody, n: string) => {
    let f: THREE.Object3D | null = null;
    b.root.traverse((o) => {
      if (!f && (o as THREE.Bone).isBone && o.name.replace(/^mixamorig:?/, '') === n) f = o;
    });
    return f! as THREE.Object3D;
  };

  it('keeps a cape below the hips when a runner starts and stops (playtest 3 Dec: it flew up to the shoulders)', () => {
    const f = CAPES.find((x) => x.spec.shape === undefined || x.spec.shape === 'cloak') ?? CAPES[0];
    for (const dt of [1 / 20, 1 / 60]) {
      const pieces = wearPiece(body, f.type, f.spec) as THREE.Mesh[];
      const cloth = pieces[0].userData.cloth as ClothCape;
      body.update(1 / 30, { kind: 'loco', speed: 0 });
      cloth.settle(1);
      const lowest = () => Math.min(...pieces.flatMap((m) => capeMetres(body, m)).map((p) => p.y));
      let worst = -Infinity;
      // Standing to a run in one frame (as the game's players do), a second's run, then a dead stop.
      for (let i = 0; i < 2.5 / dt; i++) {
        const speed = i < 1.2 / dt ? 4.6 : 0;
        body.root.position.z += speed * dt;
        body.root.updateMatrixWorld(true);
        body.update(dt, { kind: 'loco', speed });
        worst = Math.max(worst, lowest());
      }
      expect(worst, `${dt}: the cape's lowest point, at its highest (m)`).toBeLessThan(0.95);
      for (const p of pieces) p.removeFromParent();
      body.root.position.set(0, 0, 0);
      body.root.updateMatrixWorld(true);
    }
  }, 60_000);

  it('hangs a cape as cloth from the upper spine, the way the forge does (playtest 3 Dec)', () => {
    expect(CAPES.length).toBeGreaterThan(0);
    for (const b of [body, slim]) {
      for (const f of CAPES) {
        const pieces = wearPiece(b, f.type, f.spec) as THREE.Mesh[];
        expect(pieces.length, `${b.id} ${f.id}`).toBeGreaterThan(0);
        const cloth = pieces[0].userData.cloth as ClothCape;
        expect(cloth, `${b.id} ${f.id}: a cloth sheet, not a skinned chain`).toBeInstanceOf(ClothCape);
        for (const m of pieces) expect((m as THREE.SkinnedMesh).isSkinnedMesh, `${b.id} ${f.id}`).toBeFalsy();
        // Standing, it falls into a drape behind the back, its top still at the shoulders.
        const before = pieces.flatMap((m) => capeMetres(b, m));
        b.update(1 / 30, { kind: 'loco', speed: 0 });
        cloth.settle(1.5);
        const after = pieces.flatMap((m) => capeMetres(b, m));
        const top = (v: THREE.Vector3[]) => Math.max(...v.map((p) => p.y));
        // Rest metres are the skin's bind space: the top, moved to where the upper spine is now.
        const skin = BodySkin.of(b)!;
        const i2 = skin.boneIndex('Spine2');
        const restSpine2 = new THREE.Vector3().setFromMatrixPosition(skin.target.skeleton.boneInverses[i2].clone().invert()).divideScalar(skin.f);
        const nowSpine2 = b.root.worldToLocal(skin.target.skeleton.bones[i2].getWorldPosition(new THREE.Vector3()));
        expect(Math.abs(top(after) - (top(before) - restSpine2.y + nowSpine2.y)), `${b.id} ${f.id}: the top stays pinned`).toBeLessThan(0.05);
        const spine = b.root.worldToLocal(boneOf(b, 'Spine1').getWorldPosition(new THREE.Vector3()));
        const low = after.filter((p) => p.y < spine.y - 0.2 && Math.abs(p.x) < 0.1);
        expect(low.length, `${b.id} ${f.id}`).toBeGreaterThan(0);
        expect(Math.max(...low.map((p) => p.z)), `${b.id} ${f.id}: hangs behind the body`).toBeLessThan(spine.z);
        for (const p of after) expect(Number.isFinite(p.x + p.y + p.z), `${b.id} ${f.id}`).toBe(true);
        for (const p of pieces) p.removeFromParent();
      }
    }
  }, 60_000);

  it("keeps a cape's collar and clasps in shape on the upper spine (6 Dec: they folded into flaps at the shoulders)", () => {
    for (const b of [body, slim]) {
      for (const f of CAPES) {
        const pieces = wearPiece(b, f.type, f.spec) as THREE.Mesh[];
        const cloth = pieces[0].userData.cloth as ClothCape;
        const skin = BodySkin.of(b)!;
        const i2 = skin.boneIndex('Spine2');
        const restSpine2 = new THREE.Vector3().setFromMatrixPosition(skin.target.skeleton.boneInverses[i2].clone().invert()).divideScalar(skin.f);
        // The collar and clasps: the pieces reaching in front of the back.
        const front = pieces.map((m) => frontPieces(m.geometry, () => false, restSpine2.z - BACK_OF_SPINE));
        const before = pieces.map((m) => capeMetres(b, m));
        b.update(1 / 30, { kind: 'loco', speed: 0 });
        cloth.settle(1);
        const after = pieces.map((m) => capeMetres(b, m));
        // They ride the spine rigidly: the distances between their points are as built.
        let pairs = 0;
        let worst = 0;
        pieces.forEach((_, k) => {
          const idx = [...front[k].keys()].filter((i) => front[k][i]);
          for (let a = 0; a < idx.length; a += 5)
            for (let c = a + 1; c < idx.length; c += 13) {
              pairs++;
              worst = Math.max(worst, Math.abs(before[k][idx[a]].distanceTo(before[k][idx[c]]) - after[k][idx[a]].distanceTo(after[k][idx[c]])));
            }
        });
        expect(pairs, `${b.id} ${f.id}: a collar`).toBeGreaterThan(100);
        expect(worst, `${b.id} ${f.id}: the collar keeps its shape (m)`).toBeLessThan(0.002);
        for (const p of pieces) p.removeFromParent();
      }
    }
  }, 60_000);

  /** Where a mesh's vertices are now (skinned ones too), in the upper spine's rest frame (m): what a cape's top rides. */
  const onSpine = (b: CharacterBody, m: THREE.Mesh): THREE.Vector3[] => {
    const skin = BodySkin.of(b)!;
    const i2 = skin.boneIndex('Spine2');
    b.root.updateMatrixWorld(true);
    const toRest = skin.target.skeleton.boneInverses[i2].clone().invert().multiply(skin.target.skeleton.bones[i2].matrixWorld.clone().invert());
    const P = m.geometry.getAttribute('position');
    return Array.from({ length: P.count }, (_, k) => {
      const v = new THREE.Vector3();
      if ((m as THREE.SkinnedMesh).isSkinnedMesh) (m as THREE.SkinnedMesh).getVertexPosition(k, v);
      else v.fromBufferAttribute(P, k);
      return m.localToWorld(v).applyMatrix4(toRest).divideScalar(skin.f);
    });
  };

  it('keeps pauldrons from showing through a cape, standing and running, at its edges too (6 Dec)', () => {
    const pauldrons = FORGE.filter((x) => x.type === 'pauldrons');
    // Bodies of its own: it walks and runs them, and the tests after it expect the shared ones as they were.
    for (const b of [createBody('ybot', 1.8, playerAnims('maria').loco)!, createBody('xbot', 1.72, playerAnims('maria').loco)!]) {
      const joint = restMetres(b, 'LeftArm')!;
      for (const f of CAPES) {
        for (const p of pauldrons) {
          for (const speed of [0, 4.6]) {
            const worn = wearPiece(b, p.type, p.spec) as THREE.Mesh[];
            const capes = wearPiece(b, f.type, f.spec, { under: worn }) as THREE.Mesh[];
            for (let i = 0; i < 20; i++) b.update(1 / 30, { kind: 'loco', speed });
            (capes[0].userData.cloth as ClothCape).settle(1);
            // The cape and the back half of the pauldrons, in the upper spine's frame. A pauldron point that the cape
            // covers (below its top edge there: a pauldron may rise over the edge it hangs from), further back than the
            // cape right there, shows through it. At its side edges too.
            // The sheet: the collar is a cowl round the neck whose edge tucks under the pauldrons' (18 Dec 2026).
            const pts = capes.filter((m) => !/^Collar/.test(m.name)).flatMap((m) => {
              // Only what's drawn (a left-out collar's points are still in the buffer).
              const drawn = new Set(m.geometry.index ? Array.from(m.geometry.index.array) : []);
              return onSpine(b, m).filter((_, i) => !m.geometry.index || drawn.has(i));
            }).filter((v) => v.z < joint.z);
            const pv = worn.flatMap((m) => onSpine(b, m)).filter((q) => q.z < joint.z - 0.01 && q.y > joint.y - 0.12);
            let through = 0;
            let worst = 0;
            for (const q of pv) {
              const column = pts.filter((v) => Math.abs(v.x - q.x) < 0.015);
              if (!column.length || q.y > Math.max(...column.map((v) => v.y)) - 0.03) continue;
              const near = column.filter((v) => Math.abs(v.y - q.y) < 0.015);
              if (!near.length) continue;
              const gap = Math.min(...near.map((v) => v.z)) - q.z;
              if (gap > 0.002) {
                through++;
                worst = Math.max(worst, gap);
              }
            }
            const what = `${b.id} ${f.id} over ${p.id}, ${speed ? 'running' : 'standing'}`;
            expect(through, `${what}: pauldron points through the cape (deepest ${worst.toFixed(3)} m of ${pv.length})`).toBeLessThanOrEqual(6);
            expect(worst, `${what}: the deepest (m)`).toBeLessThan(0.02);
            for (const x of [...worn, ...capes]) x.removeFromParent();
          }
        }
      }
    }
  }, 120_000);

  it('keeps a breastplate from showing through a cape, standing and running (22 Dec: its flared hem came out of the cloth)', () => {
    const chests = FORGE.filter((x) => x.type === 'chest');
    const found: string[] = [];
    const [q, e1, e2, n, w] = [0, 0, 0, 0, 0].map(() => new THREE.Vector3());
    for (const b of [createBody('ybot', 1.8, playerAnims('maria').loco)!, createBody('xbot', 1.72, playerAnims('maria').loco)!]) {
      for (const f of CAPES) {
        for (const c of chests) {
          const worn = wearPiece(b, c.type, c.spec) as THREE.Mesh[];
          const capes = wearPiece(b, f.type, f.spec, { beneath: worn }) as THREE.Mesh[];
          for (const speed of [0, 4.6]) {
            for (let i = 0; i < 20; i++) b.update(1 / 30, { kind: 'loco', speed });
            (capes[0].userData.cloth as ClothCape).settle(1);
            b.root.updateMatrixWorld(true);
            const spine = boneOf(b, 'Spine1').getWorldPosition(new THREE.Vector3());
            const back = new THREE.Vector3(0, 0, -1).transformDirection(b.root.matrixWorld);
            // The cloth's triangles as they hang, each with its normal away from the body.
            const tris: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [];
            for (const m of capes) {
              if (/^Collar/.test(m.name)) continue;
              const pts = Array.from({ length: m.geometry.getAttribute('position').count }, (_, i) => m.localToWorld(new THREE.Vector3().fromBufferAttribute(m.geometry.getAttribute('position'), i)));
              const at = m.geometry.index ? Array.from(m.geometry.index.array) : pts.map((_, i) => i);
              for (let t = 0; t + 2 < at.length; t += 3) {
                const [x, y, z] = [pts[at[t]], pts[at[t + 1]], pts[at[t + 2]]];
                n.crossVectors(e1.subVectors(y, x), e2.subVectors(z, x));
                if (n.lengthSq() < 1e-12) continue;
                n.normalize();
                if (n.dot(e1.subVectors(x, spine)) < 0) n.negate();
                if (n.dot(back) > 0.3) tris.push([x, y, z, n.clone()]);
              }
            }
            let through = 0;
            let worst = 0;
            for (const m of worn) {
              const P = m.geometry.getAttribute('position');
              for (let i = 0; i < P.count; i += 2) {
                (m as THREE.SkinnedMesh).getVertexPosition(i, q);
                m.localToWorld(q);
                if (q.clone().sub(spine).dot(back) < 0.02) continue;
                // Out past every layer of the cloth where it is: seen through it.
                let out = Infinity;
                for (const [x, y, z, nn] of tris) {
                  const d = w.subVectors(q, x).dot(nn);
                  if (d < -0.08 || d > 0.08) continue;
                  w.addScaledVector(nn, -d);
                  e1.subVectors(y, x);
                  e2.subVectors(z, x);
                  const [d11, d12, d22, dw1, dw2] = [e1.dot(e1), e1.dot(e2), e2.dot(e2), w.dot(e1), w.dot(e2)];
                  const k = d11 * d22 - d12 * d12;
                  const [u, v] = [(d22 * dw1 - d12 * dw2) / k, (d11 * dw2 - d12 * dw1) / k];
                  if (u >= 0 && v >= 0 && u + v <= 1) out = Math.min(out, d);
                }
                if (out < Infinity && out > 0.002) {
                  through++;
                  worst = Math.max(worst, out);
                }
              }
            }
            if (through) found.push(`${b.id} ${f.id} over ${c.id}, ${speed ? 'running' : 'standing'}: ${through} points, the furthest ${(worst * 100).toFixed(1)} cm`);
          }
          for (const x of [...worn, ...capes]) x.removeFromParent();
        }
      }
    }
    expect(found).toEqual([]);
  }, 120_000);

  // 18 Dec 2026 (the creative director): the collar is a cowl round the neck, worn with pauldrons or without; until then it
  // spread over the shoulders, so it was left out while pauldrons were worn (6 Dec).
  it("keeps a cape's collar as a cowl round the neck, clear of the shoulders, and its clasps, with pauldrons or without", () => {
    const pauldrons = FORGE.find((x) => x.type === 'pauldrons')!;
    /** The widest piece in front of the back that's drawn (m across), and how many such pieces. */
    const front = (b: CharacterBody, capes: THREE.Mesh[]) => {
      const skin = BodySkin.of(b)!;
      const i2 = skin.boneIndex('Spine2');
      const backZ = new THREE.Vector3().setFromMatrixPosition(skin.target.skeleton.boneInverses[i2].clone().invert()).divideScalar(skin.f).z - BACK_OF_SPINE;
      let widest = 0;
      let pieces = 0;
      for (const m of capes) {
        const g = m.geometry;
        const P = g.getAttribute('position');
        const drawn = new Set(Array.from(g.index ? g.index.array : P.array.map((_, i) => i).slice(0, P.count)));
        const mask = frontPieces(g, () => false, backZ);
        const id = pieceIds(g);
        const span = new Map<number, [number, number]>();
        for (const i of drawn) {
          if (!mask[i]) continue;
          const sp = span.get(id[i]) ?? [Infinity, -Infinity];
          span.set(id[i], [Math.min(sp[0], P.getX(i)), Math.max(sp[1], P.getX(i))]);
        }
        pieces += span.size;
        for (const [lo, hi] of span.values()) widest = Math.max(widest, hi - lo);
      }
      return { widest, pieces };
    };
    for (const b of [body, slim]) {
      for (const f of CAPES) {
        const alone = wearPiece(b, f.type, f.spec) as THREE.Mesh[];
        const without = front(b, alone);
        expect(without.widest, `${b.id} ${f.id}: the collar, round the neck (m)`).toBeGreaterThan(0.18);
        expect(without.widest, `${b.id} ${f.id}: the collar, not over the shoulders (m)`).toBeLessThan(0.34);
        for (const x of alone) x.removeFromParent();
        const worn = wearPiece(b, pauldrons.type, pauldrons.spec);
        const capes = wearPiece(b, f.type, f.spec, { under: worn }) as THREE.Mesh[];
        const over = front(b, capes);
        expect(over.widest, `${b.id} ${f.id} over pauldrons: the collar, round the neck (m)`).toBeGreaterThan(0.18);
        expect(over.widest, `${b.id} ${f.id} over pauldrons: the collar, clear of them (m)`).toBeLessThan(0.34);
        expect(over.pieces, `${b.id} ${f.id} over pauldrons: the clasps`).toBeGreaterThan(0);
        for (const x of [...worn, ...capes]) x.removeFromParent();
      }
    }
  }, 60_000);

  it("hangs a cape as the forge does: its own cloth grid, the top rows pinned, the collar a cowl round the neck (18 Dec)", () => {
    for (const f of CAPES) {
      const capes = wearPiece(body, f.type, f.spec) as THREE.Mesh[];
      const cloth = capes[0].userData.cloth as unknown as { n: number; pinned: Uint8Array };
      if (capes.some((m) => m.userData.grid)) {
        // Every cloth layer follows the grid; only the top row of each sheet is pinned (not a band, not the front).
        const pinned = cloth.pinned.reduce((a: number, b: number) => a + b, 0);
        expect(pinned, `${f.id}: pinned`).toBeGreaterThan(5);
        expect(pinned / cloth.n, `${f.id}: share pinned`).toBeLessThan(0.15);
      }
      for (const x of capes) x.removeFromParent();
    }
    expect(CAPES.some((f) => (wearPiece(body, f.type, f.spec) as THREE.Mesh[]).some((m) => (m.removeFromParent(), m.userData.grid)))).toBe(true);
  });

  it('steps a cape cheaply enough for a world of players', () => {
    const f = CAPES.find((x) => x.spec.shape === undefined || x.spec.shape === 'cloak') ?? CAPES[0];
    const pieces = wearPiece(body, f.type, f.spec) as THREE.Mesh[];
    const cloth = pieces[0].userData.cloth as ClothCape;
    cloth.settle(0.5);
    const t0 = performance.now();
    for (let i = 0; i < 120; i++) cloth.step(1 / 60);
    const ms = (performance.now() - t0) / 120;
    console.log(`cloth step: ${ms.toFixed(2)} ms a frame`);
    // About 2 ms on a developer's machine. The limit only catches something far slower: shared CI machines vary a lot.
    expect(ms).toBeLessThan(40);
    for (const p of pieces) p.removeFromParent();
  });

  it('lets a cape trail and flutter when running, as in the forge (playtest 3 Dec)', () => {
    const f = CAPES.find((x) => x.spec.shape === undefined || x.spec.shape === 'cloak') ?? CAPES[0];
    const pieces = wearPiece(body, f.type, f.spec) as THREE.Mesh[];
    const cloth = pieces[0].userData.cloth as ClothCape;
    body.update(1 / 30, { kind: 'loco', speed: 0 });
    cloth.settle(1.5);
    const hem = () => {
      const pts = pieces.flatMap((m) => capeMetres(body, m));
      // The lower half of the cape.
      const lowY = Math.min(...pts.map((p) => p.y));
      const highY = Math.max(...pts.map((p) => p.y));
      const bottom = pts.filter((p) => p.y < (lowY + highY) / 2);
      return { z: bottom.reduce((a, p) => a + p.z, 0) / bottom.length, y: bottom.reduce((a, p) => a + p.y, 0) / bottom.length, x: bottom.reduce((a, p) => a + p.x, 0) / bottom.length };
    };
    const still = hem();
    const zs: number[] = [];
    const xs: number[] = [];
    for (let i = 0; i < 150; i++) {
      body.root.position.z += 5 / 60;
      body.root.updateMatrixWorld(true);
      body.update(1 / 60, { kind: 'loco', speed: 5 });
      if (i > 60) {
        const hm = hem();
        zs.push(hm.z);
        xs.push(hm.x);
      }
    }
    // Running straight, it streams back, not off to one side.
    expect(Math.max(...xs.map(Math.abs)), 'the lower cape stays behind, not off to a side (m)').toBeLessThan(0.12);
    const run = zs.reduce((a, z) => a + z, 0) / zs.length;
    // Back (the body faces +z) and up behind the runner...
    expect(run, 'the hem trails behind when running').toBeLessThan(still.z - 0.05);
    // ...and not stiff: it keeps moving.
    expect(Math.max(...zs) - Math.min(...zs), 'the hem moves while running').toBeGreaterThan(0.01);
    for (const p of pieces) p.removeFromParent();
    body.root.position.set(0, 0, 0);
    body.root.updateMatrixWorld(true);
  }, 60_000);

  it('lays a cape over the pauldrons at the shoulders, not under them (playtest, 2 Dec)', () => {
    for (const b of [body, slim]) {
      const pauldrons = FORGE.filter((x) => x.type === 'pauldrons');
      for (const f of CAPES) {
        for (const p of pauldrons) {
          const worn = wearPiece(b, p.type, p.spec);
          const capes = wearPiece(b, f.type, f.spec, { under: worn }) as THREE.Mesh[];
          // The sheet (18 Dec 2026: the collar is a cowl round the neck, and its edge tucks under the pauldrons' inner
          // edge as a scarf does).
          const pts = capes.filter((m) => !/^Collar/.test(m.name)).flatMap((m) => capeMetres(b, m));
          // Seen from behind, wherever the cape and a pauldron's back half overlap (within 1.5 cm), the cape is the one
          // further back: it lies over the pauldron.
          const pv = (worn as THREE.SkinnedMesh[]).flatMap((m) => capeMetres(b, m));
          const joint = restMetres(b, 'LeftArm')!;
          let through = 0;
          for (const q of pv) {
            if (q.z > joint.z - 0.01) continue; // the pauldron's back half
            // Inside the cape's cover, not at its side edge (where a pauldron wider than the cape shows beside it).
            const back = pts.filter((v) => v.z < joint.z && Math.abs(v.y - q.y) < 0.015);
            if (!back.some((v) => v.x > q.x + 0.03) || !back.some((v) => v.x < q.x - 0.03)) continue;
            const near = back.filter((v) => Math.abs(v.x - q.x) < 0.015);
            if (near.length && Math.min(...near.map((v) => v.z)) > q.z) through++;
          }
          expect(through, `${b.id} ${f.id} over ${p.id}: pauldron points in front of no cape`).toBe(0);
          for (const x of [...worn, ...capes]) x.removeFromParent();
        }
      }
    }
  }, 60_000);

  it('keeps a cape behind the knees and feet while running (playtest, 2 Dec)', () => {
    const f = CAPES.find((x) => x.spec.shape === undefined || x.spec.shape === 'cloak') ?? CAPES[0];
    const capes = wearPiece(body, f.type, f.spec) as THREE.Mesh[];
    (capes[0].userData.cloth as ClothCape).settle(1);
    const local = (o: THREE.Object3D) => body.root.worldToLocal(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
    let worst = Infinity;
    let checked = 0;
    for (let i = 0; i < 240; i++) {
      // Running forward at 4 m/s, as the game moves the player.
      body.root.position.z += 4 / 60;
      body.root.updateMatrixWorld(true);
      body.update(1 / 60, { kind: 'loco', speed: 4 });
      body.root.updateMatrixWorld(true);
      if (i < 60) continue;
      if (i % 6) continue;
      // Each knee and foot against the cloth level with it and beside it (within 8 cm): it's in front of the cloth.
      const pts = capes.flatMap((m) => capeMetres(body, m));
      for (const n of ['LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot']) {
        const p = local(boneOf(body, n));
        const beside = pts.filter((q) => Math.abs(q.y - p.y) < 0.05 && Math.abs(q.x - p.x) < 0.08);
        if (!beside.length) continue;
        checked++;
        worst = Math.min(worst, p.z - Math.min(...beside.map((q) => q.z)));
      }
    }
    for (const p of capes) p.removeFromParent();
    body.root.position.set(0, 0, 0);
    body.root.updateMatrixWorld(true);
    expect(checked, 'leg joints level with the cape were checked').toBeGreaterThan(0);
    expect(worst, 'how far the cloth stays behind a knee or foot level with it (m)').toBeGreaterThan(0);
  }, 30_000);
});
