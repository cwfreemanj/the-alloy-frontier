/**
 * Worn armour on the base bodies (docs/armour-lab.md), run on the real models in Node:
 * - every bone a forge piece's parts name has a place on the workshop mannequin (the right side is the left
 *   mirrored), so both halves of a pair are worn, not just the left;
 * - the body is tucked in under what's worn (and only the body: the armour keeps its shape), and put back after;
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
import { forearmTop, helmetFit, skullOf } from '../src/entities/Gear';
import { buildModel } from '../src/world/workshop/core.js';
import { workshopBank } from '../src/world/WorkshopModels';
import { coversOf, tuckBody } from '../src/entities/BodyTuck';
import { generateEquipment } from '../src/world/workshop/equipment.js';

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
    for (const b of [body, slim]) {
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
  const capeMetres = (b: CharacterBody, m: THREE.SkinnedMesh): THREE.Vector3[] => {
    const f = BodySkin.of(b)!.f;
    const back = new THREE.Matrix4().makeScale(1 / f, 1 / f, 1 / f).multiply(m.bindMatrix);
    const P = m.geometry.getAttribute('position');
    return Array.from({ length: P.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(back));
  };
  const CAPES = FORGE.filter((x) => x.type === 'cape');

  it('hangs a cape from its own chain under the spine, not from the legs (playtest, 2 Dec)', () => {
    expect(CAPES.length).toBeGreaterThan(0);
    for (const b of [body, slim]) {
      for (const f of CAPES) {
        const pieces = wearPiece(b, f.type, f.spec) as THREE.SkinnedMesh[];
        expect(pieces.length, `${b.id} ${f.id}`).toBeGreaterThan(0);
        for (const m of pieces) {
          const names = m.skeleton.bones.map((x) => x.name.replace(/^mixamorig:?/, ''));
          expect(names.filter((n) => n.startsWith('cape')), `${b.id} ${f.id}`).toHaveLength(4);
          // No vertex takes a weight from a leg bone (it used to: the cloth followed the thighs and calves).
          const I = m.geometry.getAttribute('skinIndex');
          const W = m.geometry.getAttribute('skinWeight');
          for (let v = 0; v < I.count; v++)
            for (let k = 0; k < 4; k++) if (W.getComponent(v, k) > 0) expect(names[I.getComponent(v, k)], `${b.id} ${f.id}`).not.toMatch(/Leg|Foot|Toe/);
        }
        for (const p of pieces) p.removeFromParent();
      }
    }
  }, 30_000);

  it('lays a cape over the pauldrons at the shoulders, not under them (playtest, 2 Dec)', () => {
    for (const b of [body, slim]) {
      const pauldrons = FORGE.filter((x) => x.type === 'pauldrons');
      for (const f of CAPES) {
        for (const p of pauldrons) {
          const worn = wearPiece(b, p.type, p.spec);
          const capes = wearPiece(b, f.type, f.spec, { under: worn }) as THREE.SkinnedMesh[];
          const pts = capes.flatMap((m) => capeMetres(b, m));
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
    const capes = wearPiece(body, f.type, f.spec) as THREE.SkinnedMesh[];
    const bones = capes[0].skeleton.bones;
    const bone = (n: string) => bones.find((x) => x.name.replace(/^mixamorig:?/, '') === n)!;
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
      const cloth = capes[0];
      const P = cloth.geometry.getAttribute('position');
      const pts: THREE.Vector3[] = [];
      for (let v = 0; v < P.count; v += 3) pts.push(body.root.worldToLocal(cloth.localToWorld(cloth.getVertexPosition(v, new THREE.Vector3()))));
      for (const n of ['LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot']) {
        const p = local(bone(n));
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
