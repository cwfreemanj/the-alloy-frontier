/**
 * Worn armour on the base bodies (docs/armour-lab.md), run on the real models in Node:
 * - every bone a forge piece's parts name has a place on the workshop mannequin (the right side is the left
 *   mirrored), so both halves of a pair are worn, not just the left;
 * - the body is tucked in under what's worn (and only the body: the armour keeps its shape), and put back after;
 * - boots reach this body's toes and heels (Y Bot's foot is longer than the mannequin's), and helmets cover the skull.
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
import { helmetFit, skullOf } from '../src/entities/Gear';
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
  });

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
  });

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
  });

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
  });
});
