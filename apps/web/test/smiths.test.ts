/**
 * The two smiths (entities/person): sculpted heads and real clothes on the base bodies. Their files are made ahead of time
 * by tools/asset-pipeline/smiths.mjs, so they're checked against the code that made them. The mannequin under them is
 * what armour is measured on: it must stay whole, and nothing may take the smith for the body.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { BLUEPRINTS } from '@alloy/item-gen';
import { createBody, loadCharacters, type CharacterBody } from '../src/entities/models/Characters';
import { playerAnims } from '../src/entities/models/animSets';
import { GearRack, lookMaterials, skullOf } from '../src/entities/Gear';
import { setGearFinish } from '../src/entities/GearBuild';
import { girthOf, wearPiece } from '../src/entities/WornArmour';
import { coversOf } from '../src/entities/BodyTuck';
import { BodySkin } from '../src/entities/ArmourSkin';
import { restPoints } from '../src/entities/CapeCloth';
import { readSmith, smithMade } from '../src/entities/person';
import { SMITH_FILES } from '../src/entities/person/files';
// @ts-expect-error A script, without types.
import { madeWith } from '../../../tools/asset-pipeline/smiths.mjs';
import { serveModels } from './realModels';

const IDS = ['ybot', 'xbot'] as const;

beforeAll(async () => {
  serveModels();
  expect(await loadCharacters()).toBe(true);
}, 120_000);
afterEach(() => setGearFinish(true));

const bodyOf = (id: (typeof IDS)[number]): CharacterBody => createBody(id, 1.8, playerAnims(id).loco) as CharacterBody;
const skinned = (body: CharacterBody): THREE.SkinnedMesh[] => {
  const out: THREE.SkinnedMesh[] = [];
  body.root.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && out.push(o as THREE.SkinnedMesh));
  return out;
};
/** Every point the smith is drawn with, in its body's rest pose, and where a joint is in it (metres). */
const resting = (body: CharacterBody): { points: () => THREE.Vector3[]; joint: (bone: string) => THREE.Vector3 } => {
  const skin = BodySkin.of(body)!;
  const mesh = body.person!.mesh;
  const toMetres = new THREE.Matrix4().makeScale(1 / skin.f, 1 / skin.f, 1 / skin.f).multiply(skin.target.bindMatrix);
  return {
    points: () => [...new Set(mesh.geometry.index!.array)].map((i) => new THREE.Vector3().fromBufferAttribute(mesh.geometry.getAttribute('position'), i).applyMatrix4(toMetres)),
    joint: (bone) => {
      const rest = skin.target.skeleton.boneInverses[skin.boneIndex(bone)].clone().invert();
      return new THREE.Vector3().setFromMatrixPosition(rest).divideScalar(skin.f);
    },
  };
};
/** The triangles of what's worn, in the rest pose (metres). */
const trianglesOf = (body: CharacterBody, worn: THREE.Object3D[]): THREE.Vector3[][] =>
  worn.flatMap((m) => {
    const at = restPoints(body, [m]);
    const index = (m as THREE.SkinnedMesh).geometry.index!.array;
    return Array.from({ length: index.length / 3 }, (_, t) => [0, 1, 2].map((k) => at[index[t * 3 + k]]));
  });
/** Of the points beside a stretch of a limb, how many lie under what's worn there, and how many come out through it. */
function comesThrough(body: CharacterBody, worn: THREE.Object3D[], from: THREE.Vector3, to: THREE.Vector3, points: THREE.Vector3[]): { under: number; out: number } {
  const along = to.clone().sub(from);
  const long = along.length();
  along.divideScalar(long);
  const tris = trianglesOf(body, worn).filter((t) => t.some((p) => Math.sign(p.x) === Math.sign(from.x) && Math.abs(p.clone().sub(from).dot(along) - long / 2) < long));
  const ray = new THREE.Ray();
  const hit = new THREE.Vector3();
  let [under, out] = [0, 0];
  for (const p of points) {
    const s = p.clone().sub(from).dot(along);
    if (Math.sign(p.x) !== Math.sign(from.x) || s < 0 || s > long) continue;
    ray.origin.copy(from).addScaledVector(along, s);
    const far = p.distanceTo(ray.origin);
    if (far < 0.01 || far > 0.16) continue;
    ray.direction.copy(p).sub(ray.origin).divideScalar(far);
    let shell = 0;
    for (const [a, b, c] of tris) if (ray.intersectTriangle(a, b, c, false, hit)) shell = Math.max(shell, hit.distanceTo(ray.origin));
    if (!shell || shell > 0.2) continue;
    under++;
    if (far > shell + 0.001) out++;
  }
  return { under, out };
}
const faces = (body: CharacterBody): number => body.person!.mesh.geometry.index!.count / 3;
/** The smith's points a while into a pose (or at rest), and which way each faces: by their numbers in the file, in metres. */
function posed(id: (typeof IDS)[number], pose?: string, when = 0): { at: (i: number) => THREE.Vector3; out: (i: number) => THREE.Vector3 } {
  const body = bodyOf(id);
  for (let t = 0; pose && t < when; t += 1 / 60) body.update(1 / 60, { kind: 'loop', clip: pose, fade: 0.2 });
  body.root.updateMatrixWorld(true);
  const mesh = body.person!.mesh;
  mesh.skeleton.update();
  const skin = BodySkin.of(body)!;
  const whole = pose ? mesh.matrixWorld : new THREE.Matrix4().makeScale(1 / skin.f, 1 / skin.f, 1 / skin.f).multiply(skin.target.bindMatrix);
  const [P, N] = [mesh.geometry.getAttribute('position'), mesh.geometry.getAttribute('normal')];
  const put = (i: number, off: number): THREE.Vector3 => {
    const v = new THREE.Vector3().fromBufferAttribute(N, i).multiplyScalar(off).add(new THREE.Vector3().fromBufferAttribute(P, i));
    return (pose ? mesh.applyBoneTransform(i, v) : v).applyMatrix4(whole);
  };
  const kept = new Map<number, THREE.Vector3>();
  const at = (i: number): THREE.Vector3 => kept.get(i) ?? (kept.set(i, put(i, 0)), kept.get(i)!);
  return { at, out: (i) => put(i, 0.5).sub(at(i)).normalize() };
}

describe('the smiths', () => {
  // 22 Dec 2026: in a wide stance the apron's halves folded over each other, and the trousers creased out through them.
  for (const id of IDS)
    it(`${id}: the trousers stay behind the apron, standing, running, striking and blocking`, async () => {
      const raw = readFileSync(resolve(__dirname, `../public/models/smiths/${id}.bin`));
      const f = await readSmith(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
      const of = (name: string): Uint32Array => f.header.slots.filter((s) => s.name === name).map((s) => f.index.subarray(s.start, s.start + s.count))[0];
      const apron = of('skirt');
      const ray = new THREE.Ray();
      const hit = new THREE.Vector3();
      /** How far the apron is from a point, the way it faces or the other way. */
      const off = (p: ReturnType<typeof posed>, i: number, way: 1 | -1): number => {
        ray.origin.copy(p.at(i));
        ray.direction.copy(p.out(i)).multiplyScalar(way);
        let d = Infinity;
        for (let t = 0; t < apron.length; t += 3) {
          const a = p.at(apron[t]);
          if (Math.abs(a.x - ray.origin.x) + Math.abs(a.y - ray.origin.y) + Math.abs(a.z - ray.origin.z) > 0.12) continue;
          if (ray.intersectTriangle(a, p.at(apron[t + 1]), p.at(apron[t + 2]), false, hit)) d = Math.min(d, hit.distanceTo(ray.origin));
        }
        return d;
      };
      const rest = posed(id);
      const behind = [...new Set(of('trousers'))].filter((i) => off(rest, i, 1) < 0.05);
      expect(behind.length).toBeGreaterThan(250);
      const poses: Array<[string, number]> = [['p_idle', 0.4], ['p_idle', 1.2], ['p_run', 0.2], ['p_run', 0.5], ['p_run', 0.8], ['p_light1', 0.6], ['p_block', 1]];
      const through = poses.map(([pose, when]) => {
        const p = posed(id, pose, when);
        return behind.filter((i) => off(p, i, -1) < 0.022 && off(p, i, 1) > 0.05).length;
      });
      expect(through.reduce((a, x) => a + x, 0), `${through} of ${behind.length}`).toBeLessThanOrEqual(behind.length * poses.length * 0.005);
    }, 60_000);

  it('are made with the code that is here, and the game asks for these very files', () => {
    for (const id of IDS) {
      expect(smithMade(id), `${id}: run node tools/asset-pipeline/smiths.mjs`).toBe(madeWith());
      const file = readFileSync(resolve(__dirname, `../public/models/smiths/${id}.bin`));
      expect(SMITH_FILES[id]).toBe(createHash('sha256').update(file).digest('hex').slice(0, 10));
    }
  });

  for (const id of IDS) {
    it(`${id}: one drawn mesh on the body's own bones; the mannequin is whole, and not drawn`, () => {
      const body = bodyOf(id);
      const [own, worn] = [skinned(body).filter((m) => !m.userData.worn), skinned(body).filter((m) => m.userData.worn)];
      expect(own.length).toBe(2);
      for (const m of own) expect(m.visible).toBe(false);
      expect(worn).toEqual([body.person!.mesh]);
      expect(worn[0].visible).toBe(true);
      expect(new Set(worn[0].skeleton.bones)).toEqual(new Set(own[0].skeleton.bones));
      // Every point has weights that add up, on bones there are.
      const [B, W] = [worn[0].geometry.getAttribute('skinIndex'), worn[0].geometry.getAttribute('skinWeight')];
      for (let i = 0; i < B.count; i += 7) {
        expect(W.getX(i) + W.getY(i) + W.getZ(i) + W.getW(i)).toBeCloseTo(1, 1);
        expect(Math.max(B.getX(i), B.getY(i), B.getZ(i), B.getW(i))).toBeLessThan(worn[0].skeleton.bones.length);
      }
      // Two of them share their points and not their material: a hit's flash is one smith's own.
      const other = bodyOf(id);
      expect(other.person!.mesh.geometry.getAttribute('position')).toBe(worn[0].geometry.getAttribute('position'));
      expect(other.person!.materials[0]).not.toBe(body.person!.materials[0]);
    });

    it(`${id}: measures exactly as the bare mannequin does`, () => {
      const dressed = bodyOf(id);
      setGearFinish(false);
      const bare = bodyOf(id);
      expect(bare.person).toBeNull();
      expect(skullOf(dressed)).toEqual(skullOf(bare));
      expect(girthOf(dressed)!.summary()).toEqual(girthOf(bare)!.summary());
    });

    it(`${id}: clothes and hair give way to what is worn, and come back`, () => {
      const body = bodyOf(id);
      const all = faces(body);
      body.showHair(false);
      expect(faces(body)).toBeLessThan(all);
      body.showHair(true);
      expect(faces(body)).toBe(all);
      let last = all;
      for (const worn of [['chest'], ['chest', 'legs'], ['chest', 'legs', 'gloves'], ['chest', 'legs', 'gloves', 'boots']]) {
        body.wearing(worn, []);
        expect(faces(body), worn.join()).toBeLessThan(last);
        last = faces(body);
      }
      body.wearing([], []);
      expect(faces(body)).toBe(all);
    });

    it(`${id}: no gap shows at the wrist or under the belt when one piece is worn alone`, () => {
      const body = bodyOf(id);
      const { points, joint } = resting(body);
      const count = (inside: (v: THREE.Vector3) => boolean): number => points().filter(inside).length;
      // A mail sleeve stops 6 or 7 cm short of the wrist: the bare wrist goes up into it.
      const hand = Math.abs(joint('LeftHand').x);
      const wrist = (v: THREE.Vector3): boolean => Math.abs(v.x) > hand - 0.085 && Math.abs(v.x) < hand - 0.02;
      const there = count(wrist);
      expect(there).toBeGreaterThan(100);
      body.wearing(['chest'], []);
      expect(count(wrist)).toBe(there);
      body.wearing(['chest', 'gloves'], []);
      expect(count(wrist)).toBe(0);
      // Leg armour starts below the belt: the trousers' top still shows between them, and nothing of them lower down.
      const waist = joint('Hips').y + 0.034;
      const band = (v: THREE.Vector3): boolean => v.y < waist - 0.03 && v.y > waist - 0.085 && Math.abs(v.x) < 0.2;
      body.wearing(['legs'], []);
      expect(count(band)).toBeGreaterThan(60);
      expect(count((v) => v.y < waist - 0.16 && v.y > waist - 0.5 && Math.abs(v.x) < 0.3)).toBe(0);
      body.wearing(['chest', 'legs'], []);
      expect(count(band)).toBe(0);
    });

    it(`${id}: clothes still showing are drawn in under the armour beside them, a little, and let go after`, () => {
      const body = bodyOf(id);
      const read = (): Float32Array => Float32Array.from(body.person!.mesh.geometry.getAttribute('position').array);
      const skin = BodySkin.of(body)!;
      const unit = new THREE.Vector3().setFromMatrixScale(skin.target.bindMatrix).x / skin.f;
      const loose = read();
      const boots = BLUEPRINTS.iron_sabatons.look!;
      const covers = coversOf(wearPiece(body, 'boots', { seed: 'iron_sabatons', rarity: 'rare', shape: boots.shape, blend: boots.blend }));
      body.wearing(['boots'], covers);
      const drawn = read();
      let most = 0;
      let moved = 0;
      for (let i = 0; i < loose.length; i += 3) {
        const d = Math.hypot(drawn[i] - loose[i], drawn[i + 1] - loose[i + 1], drawn[i + 2] - loose[i + 2]) * unit;
        if (d > 1e-5) moved++;
        most = Math.max(most, d);
      }
      expect(moved).toBeGreaterThan(50);
      expect(moved).toBeLessThan(loose.length / 12);
      expect(most).toBeGreaterThan(0.01);
      // (2.7 cm until 30 Dec 2026, when a boot's leg came to flare down over its foot: the ankle under it is drawn in a little further.)
      expect(most).toBeLessThan(0.031);
      body.wearing([], []);
      expect(read()).toEqual(loose);
    });

    // 22 Dec 2026: letting go of one smith's drawn-in clothes freed the buffers every smith dressed alike was drawn from.
    it(`${id}: lets go of its own clothes only, when it changes and when it leaves`, () => {
      const [one, two] = [bodyOf(id), bodyOf(id)];
      const look = BLUEPRINTS.iron_sabatons.look!;
      const covers = coversOf(wearPiece(one, 'boots', { seed: 'iron_sabatons', rarity: 'rare', ...lookMaterials(look) }));
      for (const leave of [() => two.wearing([], []), () => two.dispose()]) {
        one.wearing(['boots'], covers);
        two.wearing(['boots'], covers);
        const shared = one.person!.mesh.geometry;
        const own = two.person!.mesh.geometry;
        expect(own).not.toBe(shared);
        expect(own.getAttribute('normal')).toBe(shared.getAttribute('normal'));
        // What three frees with it: whatever it still holds at that moment.
        const freed: string[] = [];
        own.addEventListener('dispose', () => freed.push(...Object.keys(own.attributes), ...(own.index ? ['index'] : [])));
        leave();
        expect(freed).toEqual(['position']);
        expect(two.person!.mesh.geometry).not.toBe(own);
        expect(shared.index).toBeTruthy();
      }
      one.wearing([], []);
    });

    // 22 Dec 2026: a chest piece that couldn't be made took the shirt off all the same, and left no body there.
    it(`${id}: keeps its clothes where a piece of armour can't be made`, async () => {
      const body = bodyOf(id);
      const wearing = vi.spyOn(body, 'wearing');
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const good = BLUEPRINTS.iron_sabatons.look!;
      // Reading its colours throws, as any fault in making it would.
      const bad = { type: 'chest', shape: 'cuirass', toJSON: () => 'bad', get blend(): string { throw new Error('no such blend'); } };
      const rack = new GearRack(() => body);
      (rack as unknown as { gear: unknown }).gear = { armour: [{ bp: 'bad', rar: 'common', look: bad }, { bp: 'iron_sabatons', rar: 'common', look: good }] };
      rack.refresh();
      await vi.waitFor(() => expect(wearing).toHaveBeenCalled(), { timeout: 20_000 });
      expect(wearing.mock.calls.at(-1)![0]).toEqual(['boots']);
      warn.mockRestore();
    }, 30_000);

    // 22 Dec 2026: the box round a shoulder plate takes in the collar and half the chest, and all of the shirt in it was drawn in.
    it(`${id}: a shirt under shoulder plates alone gives way to the plates, and to nothing else`, () => {
      const body = bodyOf(id);
      const { points, joint } = resting(body);
      for (const bp of ['iron_pauldrons', 'ironglass_pauldrons']) {
        body.wearing([], []);
        const loose = points();
        const look = BLUEPRINTS[bp].look!;
        const plates = wearPiece(body, 'pauldrons', { seed: bp, rarity: 'rare', ...lookMaterials(look) });
        body.wearing(['pauldrons'], coversOf(plates));
        const drawn = points();
        expect(drawn.length).toBe(loose.length);
        const moved = drawn.map((p, i) => p.distanceTo(loose[i]));
        expect(moved.filter((d) => d > 1e-4).length, bp).toBeGreaterThan(200);
        expect(Math.max(...moved), bp).toBeLessThan(0.05);
        // Cloth clear of the plates stays as it was, though a box round them would take it in.
        const near = restPoints(body, plates);
        const clear = loose.map((p, i) => [p, moved[i]] as const).filter(([p]) => coversOf(plates).some((c) => c.containsPoint(p)) && near.every((q) => q.distanceTo(p) > 0.05));
        expect(clear.length, bp).toBeGreaterThan(200);
        expect(Math.max(...clear.map(([, d]) => d)), bp).toBeLessThan(1e-4);
        // And no cloth comes out through a plate: looking out from the shoulder's joint, the plate is always the farther.
        for (const [k, side] of (['Left', 'Right'] as const).entries()) {
          const j = joint(`${side}Arm`);
          const tris = trianglesOf(body, plates).filter((t) => Math.sign(t[0].x) === (k ? -1 : 1) * Math.sign(joint('LeftArm').x));
          const ray = new THREE.Ray(j);
          const hit = new THREE.Vector3();
          let through = 0;
          let under = 0;
          for (const p of drawn) {
            const far = p.distanceTo(j);
            if (far < 0.03 || far > 0.2 || p.y > joint('Neck').y) continue;
            ray.direction.copy(p).sub(j).divideScalar(far);
            let plate = Infinity;
            for (const [a, b, c] of tris) if (ray.intersectTriangle(a, b, c, false, hit)) plate = Math.min(plate, hit.distanceTo(j));
            if (plate === Infinity) continue;
            under++;
            if (far > plate + 0.001) through++;
          }
          expect(under, `${bp} ${side}`).toBeGreaterThan(120);
          expect(through, `${bp} ${side}: of ${under} under the plate`).toBeLessThanOrEqual(under * 0.01);
        }
      }
      body.wearing([], []);
    });

    // 22 Dec 2026: a woodland jerkin's sleeves stop short of the elbow, and the shirt's were hidden with the rest of it: no arm.
    it(`${id}: the shirt's sleeves come out from under short ones, and are gone under a mail shirt's`, () => {
      const body = bodyOf(id);
      const { points, joint } = resting(body);
      const [shoulder, elbow] = [Math.abs(joint('LeftArm').x), Math.abs(joint('LeftForeArm').x)];
      const arm = (v: THREE.Vector3): boolean => Math.abs(v.x) > shoulder + 0.11 && Math.abs(v.x) < elbow + 0.06;
      const wear = (blend: string): THREE.Object3D[] => {
        const look = { type: 'chest', shape: 'jerkin', blend };
        const worn = wearPiece(body, 'chest', { seed: 'jerkin', rarity: 'rare', ...lookMaterials(look as never) });
        body.wearing(['chest'], coversOf(worn));
        return worn;
      };
      wear('emberhold_smithy');
      expect(points().filter(arm).length).toBe(0);
      const jerkin = wear('ironwood_ranger');
      expect(points().filter(arm).length).toBeGreaterThan(400);
      const through = comesThrough(body, jerkin, joint('LeftArm'), joint('LeftForeArm'), points());
      expect(through.under).toBeGreaterThan(60);
      expect(through.out, `of ${through.under} under the sleeve`).toBeLessThanOrEqual(through.under * 0.02);
    });

    // 22 Dec 2026: the tops of the smith's boots came through cloth legs; and in boots shorter than the smith's own there was
    // no leg at all between them and the trousers.
    it(`${id}: boots go up inside leg armour, and there is a leg inside boots`, () => {
      const body = bodyOf(id);
      const { points, joint } = resting(body);
      for (const [shape, blend] of [['trousers', 'emberhold_smithy'], ['breeches', 'ironwood_ranger'], ['platelegs', 'emberhold_smithy']]) {
        const worn = wearPiece(body, 'legs', { seed: shape, rarity: 'rare', shape, blend, ...lookMaterials({ type: 'legs', shape, blend } as never) } as never);
        body.wearing(['legs'], coversOf(worn));
        const { under, out } = comesThrough(body, worn, joint('LeftFoot').lerp(joint('LeftLeg'), 0.2), joint('LeftLeg'), points());
        expect(under, shape).toBeGreaterThan(300);
        expect(out, `${shape}: of ${under} under it`).toBeLessThanOrEqual(under * 0.01);
      }
      const [ankle, knee] = [joint('LeftFoot'), joint('LeftLeg')];
      const shin = (v: THREE.Vector3): boolean => v.y > ankle.y + 0.06 && v.y < ankle.y + 0.18 && Math.abs(v.x - ankle.x) < 0.09;
      body.wearing(['boots'], []);
      expect(points().filter(shin).length).toBeGreaterThan(60);
      expect(points().filter((v) => shin(v) && Math.hypot(v.x - ankle.x, v.z - ankle.z) > 0.11).length).toBe(0);
      body.wearing(['boots', 'legs'], []);
      expect(points().filter((v) => shin(v) || (v.y > ankle.y + 0.06 && v.y < knee.y)).length).toBe(0);
      body.wearing([], []);
    });
  }
});
