/**
 * How held weapons are held (entities/Holds.ts, playtest 10 Dec 2026) and the two-bone reach behind the poses
 * (entities/Reach.ts): the maths on its own, then the holds on the four playable characters and on another player, run
 * in Node on the real models as characters.test.ts runs them (no GPU).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { ATTACKS } from '@alloy/game-rules';
import type { AvatarState } from '@alloy/protocol';
import { gripQuaternion, reachArm, reachWithFrame, solveReach } from '../src/entities/Reach';
import { ARROW_REST, Grip, STANDING, TWO_HAND_SPACING, chestFacing, drawOf, gripShift, holdHand, holdOf, holdTurn, type Hold } from '../src/entities/Holds';
import { gearLook, holdable } from '../src/entities/Gear';
import { buildWorkshopWeapon, type SwordVisual } from '../src/entities/Weapons';
import { CharacterBody, PLAYER_CHARACTERS, clipMeta, createBody, loadCharacters, phaseClipTime, type PlayerCharacterId } from '../src/entities/models/Characters';
import { heldAnims, playerAnims } from '../src/entities/models/animSets';
import { STANDING_INPUT, playerAnimRequest, type PlayerAnimInput } from '../src/entities/Player';
import { RemotePlayer } from '../src/entities/RemotePlayer';

const MODELS = resolve(__dirname, '../public/models');
const manifest = JSON.parse(readFileSync(resolve(MODELS, 'manifest.json'), 'utf8')) as { clips: Record<string, { duration: number; peak: number }> };
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = v(0, 1, 0);
const FWD = v(0, 0, 1);

describe('two-bone reach', () => {
  const out = { elbow: new THREE.Vector3(), end: new THREE.Vector3() };

  it('reaches a point in range, keeping both lengths, with the elbow bent toward the pole', () => {
    const root = v(0, 1.4, 0);
    const target = v(0.2, 1.1, 0.35);
    solveReach(root, 0.3, 0.28, target, v(0, -1, 0), out);
    expect(out.end.distanceTo(target)).toBeLessThan(1e-6);
    expect(out.elbow.distanceTo(root)).toBeCloseTo(0.3, 6);
    expect(out.end.distanceTo(out.elbow)).toBeCloseTo(0.28, 6);
    const line = target.clone().sub(root).normalize();
    const side = out.elbow.clone().sub(root);
    side.addScaledVector(line, -side.dot(line));
    expect(side.dot(v(0, -1, 0))).toBeGreaterThan(0.05);
  });

  it('points straight at a point out of reach, and folds as far as it can for one too close', () => {
    const root = v(0, 0, 0);
    solveReach(root, 0.3, 0.28, v(2, 0, 0), v(0, 1, 0), out);
    expect(out.end.x).toBeCloseTo(0.58, 3);
    expect(Math.abs(out.end.y) + Math.abs(out.end.z)).toBeLessThan(1e-6);
    expect(out.elbow.distanceTo(root)).toBeCloseTo(0.3, 6);
    solveReach(root, 0.3, 0.28, v(0.001, 0, 0), v(0, 1, 0), out);
    expect(out.end.length()).toBeCloseTo(0.02, 3);
    expect(out.elbow.distanceTo(root)).toBeCloseTo(0.3, 6);
    expect(out.end.distanceTo(out.elbow)).toBeCloseTo(0.28, 6);
  });

  it('still bends one way when the pole lies along the line', () => {
    solveReach(v(0, 0, 0), 0.3, 0.28, v(0, -0.4, 0), v(0, -1, 0), out);
    expect(Number.isFinite(out.elbow.x + out.elbow.y + out.elbow.z)).toBe(true);
    expect(out.elbow.length()).toBeCloseTo(0.3, 6);
    expect(out.end.distanceTo(v(0, -0.4, 0))).toBeLessThan(1e-6);
  });

  /** An arm like a Mixamo one: bones along their own +Y, in a model scaled to centimetres, turned and moved. */
  function arm() {
    const model = new THREE.Group();
    model.position.set(3, 0, -2);
    model.rotation.y = 0.7;
    model.scale.setScalar(0.01);
    const upper = new THREE.Bone();
    upper.position.set(18, 140, 0);
    upper.rotation.z = -Math.PI / 2; // a T-pose arm
    const fore = new THREE.Bone();
    fore.position.set(0, 30, 0);
    const hand = new THREE.Bone();
    hand.position.set(0, 28, 0);
    upper.add(fore);
    fore.add(hand);
    model.add(upper);
    model.updateMatrixWorld(true);
    return { upper, fore, hand };
  }
  const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());

  it('moves the bones so the wrist lands on the target, the bones keeping their lengths', () => {
    const a = arm();
    const target = at(a.upper).add(v(0.1, -0.35, 0.25));
    expect(reachArm(a, target, v(0, -1, -1))).toBeLessThan(1e-4);
    expect(at(a.hand).distanceTo(target)).toBeLessThan(1e-4);
    expect(at(a.upper).distanceTo(at(a.fore))).toBeCloseTo(0.3, 5);
    expect(at(a.fore).distanceTo(at(a.hand))).toBeCloseTo(0.28, 5);
  });

  it('puts a frame riding on the hand at a point, turned as asked', () => {
    const a = arm();
    const grip = new THREE.Group();
    grip.position.set(3, 8, 2);
    grip.quaternion.setFromEuler(new THREE.Euler(0.3, -0.2, 1.1));
    grip.scale.setScalar(100);
    a.hand.add(grip);
    a.upper.updateMatrixWorld(true);
    const q = gripQuaternion(v(0, 1, 0.2), FWD);
    const target = at(a.upper).add(v(-0.05, -0.1, 0.45));
    expect(reachWithFrame(a, grip, target, q, v(1, -1, 0))).toBeLessThan(1e-4);
    expect(grip.getWorldQuaternion(new THREE.Quaternion()).angleTo(q)).toBeLessThan(1e-4);
  });

  it('makes a grip frame with its thumb side up the handle and its knuckles toward a way', () => {
    const q = gripQuaternion(v(0, 2, 0), v(0.3, 0.5, 1));
    expect(v(0, -1, 0).applyQuaternion(q).distanceTo(UP)).toBeLessThan(1e-6);
    expect(v(-1, 0, 0).applyQuaternion(q).distanceTo(v(0.3, 0, 1).normalize())).toBeLessThan(1e-6);
  });
});

describe('holds', () => {
  it('holds a bow in the left hand, a staff and a greatsword their own way, and the rest as before', () => {
    expect(holdOf('bow')).toBe('bow');
    expect(holdOf('staff')).toBe('staff');
    expect(holdOf('greatsword')).toBe('two_hand');
    for (const t of ['long_sword', 'short_sword', 'dagger', 'axe', 'mace', 'pickaxe', undefined]) expect(holdOf(t), String(t)).toBe('one_hand');
    const hands = { rHand: new THREE.Group(), lHand: new THREE.Group() };
    expect(holdHand(hands, 'bow')).toBe(hands.lHand);
    for (const h of ['one_hand', 'two_hand', 'staff'] as Hold[]) expect(holdHand(hands, h), h).toBe(hands.rHand);
    expect(gripShift('two_hand')).toBeGreaterThan(0);
    expect(gripShift('one_hand')).toBe(0);
  });

  it('turns a bow so its string faces the archer, and a blade so its edge leads', () => {
    const q = (h: Hold) => new THREE.Quaternion().setFromEuler(holdTurn(h));
    // Built standing: the upper limb (or the head) along +Y, a bow's string and a blade's edge along +X. In the grip frame
    // the knuckles are -X and the thumb's side is -Y.
    expect(v(0, 1, 0).applyQuaternion(q('bow')).distanceTo(v(0, -1, 0))).toBeLessThan(1e-9);
    expect(v(1, 0, 0).applyQuaternion(q('bow')).distanceTo(v(1, 0, 0))).toBeLessThan(1e-9);
    for (const h of ['one_hand', 'two_hand', 'staff'] as Hold[]) {
      expect(v(0, 1, 0).applyQuaternion(q(h)).distanceTo(v(0, -1, 0)), h).toBeLessThan(1e-9);
      expect(v(1, 0, 0).applyQuaternion(q(h)).distanceTo(v(-1, 0, 0)), h).toBeLessThan(1e-9);
    }
  });

  it('holds the forged bow by its grip with the string on the archer’s side, kept apart to be drawn', async () => {
    for (const id of ['ironwood_bow', 'ironglass_bow']) {
      const look = await gearLook(id, 'common');
      expect(look, id).not.toBeNull();
      const held = holdable(look!, 'bow');
      held.group.updateMatrixWorld(true);
      const s = held.group.getObjectByName('String') as THREE.Mesh;
      expect(s, id).toBeTruthy();
      s.geometry.computeBoundingBox();
      const a = v(0, s.geometry.boundingBox!.min.y, 0).applyMatrix4(s.matrixWorld);
      const b = v(0, s.geometry.boundingBox!.max.y, 0).applyMatrix4(s.matrixWorld);
      // A brace height away from the fist, on the side away from the knuckles.
      expect(Math.min(a.x, b.x), id).toBeGreaterThan(0.08);
      expect(Math.max(a.x, b.x), id).toBeLessThan(0.25);
      // Nock to nock through the fist's height, the upper limb out of the thumb's side.
      expect(Math.min(a.y, b.y), id).toBeLessThan(-0.45);
      expect(Math.max(a.y, b.y), id).toBeGreaterThan(0.45);
      // The arrow rest sits between the fist and the string.
      expect(ARROW_REST.x).toBeGreaterThan(0);
      expect(ARROW_REST.x).toBeLessThan(Math.min(a.x, b.x));
    }
  });

  it('draws, lets go and lowers the bow through a shot', () => {
    const at = (phase: string, k: number) => drawOf({ ...STANDING, phase, attackId: 'shot', k });
    expect(drawOf(STANDING)).toEqual({ raise: 0, pull: 0, loose: 0, nocked: false });
    expect(at('windup', 0)).toMatchObject({ raise: 0, pull: 0, nocked: true });
    expect(at('windup', 1)).toMatchObject({ raise: 1, pull: 1, nocked: true });
    expect(at('active', 0)).toMatchObject({ raise: 1, pull: 1, loose: 0, nocked: false });
    expect(at('active', 1).loose).toBe(1);
    expect(at('recovery', 0).loose).toBe(1);
    expect(at('recovery', 1)).toMatchObject({ raise: 0, loose: 0 });
    let last = -1;
    for (let k = 0; k <= 1; k += 0.05) {
      expect(at('windup', k).pull).toBeGreaterThanOrEqual(last);
      last = at('windup', k).pull;
    }
  });
});

describe('the clips that go with a hold', () => {
  it('moves a greatsword with the Great Sword pack, and a staff and a bow like a caster, from clips in the library', () => {
    const gs = heldAnims('maria', 'two_hand');
    expect(gs.loco).toMatchObject({ idle: 'bo_idle', walk: 'bo_walk', run: 'bo_run' });
    expect(gs.attacks.light1.clip).toBe('bo_sweep');
    const staff = heldAnims('exo', 'staff');
    expect(staff.loco.idle).toBe('mg_idle');
    // The bow stands upright on the casters' clips (Neal, 11 Dec), not in the sword-and-shield crouch; its shots are the player's.
    const bow = heldAnims('xbot', 'bow');
    expect(bow.loco).toEqual(staff.loco);
    expect(bow.loco.idle).not.toBe(playerAnims('xbot').loco.idle);
    expect(bow.attacks).toEqual(playerAnims('xbot').attacks);
    for (const r of [gs, staff, bow]) {
      for (const c of [...Object.values(r.loco), ...Object.values(r.attacks).map((a) => a.clip)]) expect(manifest.clips[c!], c).toBeTruthy();
      for (const id of Object.keys(ATTACKS)) expect(r.attacks[id], id).toBeTruthy();
    }
    expect(heldAnims('ybot', 'one_hand')).toEqual(playerAnims('ybot'));
    expect(playerAnimRequest({ ...STANDING_INPUT, hold: 'bow' })).toMatchObject({ kind: 'loco', set: { idle: 'mg_idle' } });
    expect(playerAnimRequest({ ...STANDING_INPUT, hold: 'two_hand' })).toMatchObject({ kind: 'loco', set: { idle: 'bo_idle' } });
    expect(playerAnimRequest({ ...STANDING_INPUT, phase: 'active', attackId: 'light2', k: 0.5, hold: 'two_hand' })).toMatchObject({ kind: 'clip', clip: 'bo_lunge' });
  });
});

describe('held on the four characters', () => {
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
    (globalThis as Record<string, unknown>).Image = class {
      width = 1;
      height = 1;
      onload?: () => void;
      set src(_v: string) {
        setTimeout(() => this.onload?.());
      }
    };
    THREE.TextureLoader.prototype.load = function (_url: string, onLoad?: (t: THREE.Texture) => void) {
      const t = new THREE.Texture();
      setTimeout(() => onLoad?.(t));
      return t;
    } as typeof THREE.TextureLoader.prototype.load;
    delete (globalThis as Record<string, unknown>).createImageBitmap;
    expect(await loadCharacters()).toBe(true);
  }, 60_000);

  const body = (id: PlayerCharacterId) => {
    const a = playerAnims(id);
    return createBody(a.model, a.heightM, a.loco)!;
  };
  const stub = (hold: Hold): SwordVisual => ({ group: new THREE.Group(), bladeMaterial: new THREE.MeshStandardMaterial(), tip: new THREE.Object3D(), hold });
  /** Play a state for a while (half a second), as the game does each frame. */
  const play = (b: CharacterBody, grip: Grip, input: PlayerAnimInput, frames = 15) => {
    grip.input = input;
    for (let i = 0; i < frames; i++) b.update(1 / 30, playerAnimRequest(input));
    b.root.updateMatrixWorld(true);
  };
  const pos = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
  const rot = (o: THREE.Object3D) => o.getWorldQuaternion(new THREE.Quaternion());
  const axis = (o: THREE.Object3D, x: number, y: number, z: number) => v(x, y, z).applyQuaternion(rot(o));
  /** A forged bow, once its look has loaded. */
  const bow = async (id = 'ironwood_bow') => {
    await gearLook(id, 'common');
    const visual = buildWorkshopWeapon(id, 'common');
    for (let i = 0; i < 50 && !visual.group.getObjectByName('String'); i++) await new Promise((r) => setTimeout(r, 10));
    expect(visual.group.getObjectByName('String'), id).toBeTruthy();
    return visual;
  };
  /** The bow's string ends and its nocking point at rest, in the world. */
  const stringOf = (visual: SwordVisual) => {
    const s = visual.group.getObjectByName('String') as THREE.Mesh;
    s.geometry.computeBoundingBox();
    const toGrip = visual.group.matrixWorld.clone().invert().multiply(s.matrixWorld);
    const lo = v(0, s.geometry.boundingBox!.min.y, 0).applyMatrix4(toGrip);
    const hi = v(0, s.geometry.boundingBox!.max.y, 0).applyMatrix4(toGrip);
    const line = hi.clone().sub(lo);
    const nock = lo.clone().addScaledVector(line, ARROW_REST.clone().sub(lo).dot(line) / line.lengthSq());
    return { lo: visual.group.localToWorld(lo), hi: visual.group.localToWorld(hi), nock: visual.group.localToWorld(nock), mesh: s };
  };
  const named = (root: THREE.Object3D, name: string) => {
    const found: THREE.Object3D[] = [];
    root.traverse((o) => o.name === name && found.push(o));
    return found;
  };
  /** How far a point is from the string's straight line at rest, between its tips. */
  const offString = (p: THREE.Vector3, st: ReturnType<typeof stringOf>) => {
    const line = st.hi.clone().sub(st.lo);
    const t = THREE.MathUtils.clamp(p.clone().sub(st.lo).dot(line) / line.lengthSq(), 0, 1);
    return st.lo.clone().addScaledVector(line, t).distanceTo(p);
  };
  /** Where points are from the hips along the chest's way (as the pose sees it at rest: the clip's shoulders). */
  const fromChest = (b: CharacterBody) => {
    const c = chestFacing(pos(b.bone('LeftArm')!), pos(b.bone('RightArm')!), { fwd: v(0, 0, 1), up: v(0, 1, 0), left: v(1, 0, 0) });
    const hips = pos(b.bone('Hips')!);
    return (p: THREE.Vector3) => {
      const d = p.clone().sub(hips);
      return { left: d.dot(c.left), up: d.dot(c.up), fwd: d.dot(c.fwd) };
    };
  };
  /** Of a forearm's points within the chest's width, the one nearest the body: how far in front of the hips it is (m). */
  const forearmFront = (b: CharacterBody, side: 'Left' | 'Right', at: ReturnType<typeof fromChest>) => {
    const elbow = pos(b.bone(`${side}ForeArm`)!);
    const wrist = pos(b.bone(`${side}Hand`)!);
    let front = Infinity;
    for (let k = 0; k <= 20; k++) {
      const p = at(elbow.clone().lerp(wrist, k / 20));
      if (Math.abs(p.left) < 0.19) front = Math.min(front, p.fwd);
    }
    return front;
  };

  it('mirrors the right hand’s grip into the left hand', () => {
    for (const { id } of PLAYER_CHARACTERS) {
      const b = body(id);
      b.root.updateMatrixWorld(true);
      const r = pos(b.rHand);
      const l = pos(b.lHand);
      expect(r.x, id).toBeLessThan(-0.3); // the right hand is on the character's right (-X) in the T-pose
      expect(l.x, id).toBeCloseTo(-r.x, 3);
      expect(l.y, id).toBeCloseTo(r.y, 3);
      expect(l.z, id).toBeCloseTo(r.z, 3);
      // The thumb's side and the knuckles mirror too; the frame is still in metres.
      for (const [x, y, z] of [
        [0, -1, 0],
        [-1, 0, 0],
      ]) {
        const ra = axis(b.rHand, x, y, z);
        const la = axis(b.lHand, x, y, z);
        expect(la.distanceTo(v(-ra.x, ra.y, ra.z)), `${id} ${x},${y}`).toBeLessThan(1e-3);
      }
      expect(b.lHand.getWorldScale(new THREE.Vector3()).x, id).toBeCloseTo(1, 3);
      b.dispose();
    }
  });

  it('puts the left hand on a greatsword’s grip below the right, standing, walking, running, swinging and rolling', () => {
    const states: Array<Partial<PlayerAnimInput>> = [
      {},
      { speed: 2 },
      { speed: 7 },
      { speed: 3, dirX: 1, dirZ: 0 },
      { speed: 3, dirX: -1, dirZ: 0 },
      { speed: 3, dirX: 0, dirZ: -1 },
      { phase: 'active', attackId: 'light1', k: 0.5 },
      { phase: 'active', attackId: 'light2', k: 0.5 },
      { phase: 'windup', attackId: 'heavy', k: 0.7 },
      { phase: 'recovery', attackId: 'light3', k: 0.3 },
      { phase: 'active', attackId: 'storm_arc', k: 0.5 },
      { phase: 'dodge', k: 0.5 },
      { phase: 'stagger', t: 0.2 },
      { blocking: true },
      { airTime: 0.3 },
    ];
    for (const { id } of PLAYER_CHARACTERS) {
      const b = body(id);
      const grip = new Grip();
      grip.put(b, stub('two_hand'));
      for (const s of states) {
        play(b, grip, { ...STANDING_INPUT, hold: 'two_hand', ...s });
        const want = pos(b.rHand).addScaledVector(axis(b.rHand, 0, 1, 0), TWO_HAND_SPACING);
        expect(pos(b.lHand).distanceTo(want), `${id} ${JSON.stringify(s)}`).toBeLessThan(0.01);
        expect(rot(b.lHand).angleTo(rot(b.rHand)), `${id} ${JSON.stringify(s)}`).toBeLessThan(0.03);
      }
      grip.drop();
      b.dispose();
    }
  });

  it('holds a staff upright at the side, and points it at the target to cast', () => {
    for (const { id } of PLAYER_CHARACTERS) {
      const b = body(id);
      const grip = new Grip();
      grip.put(b, stub('staff'));
      for (const s of [{}, { speed: 2 }, { speed: 7 }]) {
        play(b, grip, { ...STANDING_INPUT, hold: 'staff', ...s });
        const head = axis(b.rHand, 0, -1, 0);
        expect(head.dot(UP), `${id} ${JSON.stringify(s)}`).toBeGreaterThan(0.98);
        // At the right side (-X), a little ahead.
        expect(pos(b.rHand).x, id).toBeLessThan(-0.1);
        expect(pos(b.rHand).z, id).toBeGreaterThan(0.05);
      }
      play(b, grip, { ...STANDING_INPUT, hold: 'staff', phase: 'active', attackId: 'bolt', k: 1 });
      const head = axis(b.rHand, 0, -1, 0);
      expect(head.dot(FWD), id).toBeGreaterThan(0.7);
      expect(head.dot(UP), id).toBeGreaterThan(0.4);
      grip.drop();
      b.dispose();
    }
  });

  it('holds a bow low across the front with the right hand on the string, and draws it to the cheek with an arrow on it', async () => {
    for (const { id } of PLAYER_CHARACTERS) {
      const b = body(id);
      const visual = await bow(id === 'exo' ? 'ironglass_bow' : 'ironwood_bow');
      const grip = new Grip();
      grip.put(b, visual);
      expect(visual.group.parent, id).toBe(b.lHand);
      // Standing, as in the references Neal sent (11 Dec): the right hand rests on the string in front of the belly, on its
      // own side; the left holds the bow low at the left hip; the bow lies across the front, its upper limb out to the left
      // and its lower one before the right thigh; the elbows at the sides, and neither forearm through the body.
      play(b, grip, { ...STANDING_INPUT, hold: 'bow' });
      let st = stringOf(visual);
      const at = fromChest(b);
      expect(offString(pos(b.rHand), st), `${id} hand on the string`).toBeLessThan(0.02);
      const rh = at(pos(b.rHand));
      const lh = at(pos(b.lHand));
      expect(rh.left, `${id} string hand on its own side`).toBeLessThan(0.02);
      expect(rh.fwd, `${id} string hand before the belly`).toBeGreaterThan(0.2);
      expect(lh.left, `${id} bow hand at the left hip`).toBeGreaterThan(0.12);
      expect(Math.abs(lh.up), `${id} bow hand low`).toBeLessThan(0.12);
      expect(lh.fwd, `${id} bow hand before the hip`).toBeGreaterThan(0.2);
      expect(at(pos(b.bone('RightForeArm')!)).left, `${id} right elbow at its side`).toBeLessThan(-0.15);
      expect(at(pos(b.bone('LeftForeArm')!)).left, `${id} left elbow at its side`).toBeGreaterThan(0.15);
      expect(forearmFront(b, 'Right', at), `${id} right forearm before the body`).toBeGreaterThan(0.15);
      expect(forearmFront(b, 'Left', at), `${id} left forearm before the body`).toBeGreaterThan(0.15);
      const upper = at(st.lo.y < st.hi.y ? st.hi : st.lo);
      const lower = at(st.lo.y < st.hi.y ? st.lo : st.hi);
      expect(upper.left, `${id} upper limb out to the left`).toBeGreaterThan(lh.left + 0.2);
      expect(upper.up, `${id} upper tip about head high`).toBeLessThan(at(pos(b.bone('Head')!)).up + 0.2);
      expect(lower.left, `${id} lower limb across to the right`).toBeLessThan(-0.2);
      expect(lower.fwd, `${id} lower limb before the thigh`).toBeGreaterThan(0.25);
      expect(lower.up, `${id} lower limb off the ground`).toBeGreaterThan(-0.6);
      expect(at(st.nock).up, `${id} string toward the body`).toBeGreaterThan(lh.up + 0.05);
      expect(st.mesh.visible, id).toBe(false); // drawn as two lengths instead
      expect(named(visual.group, 'Nocked arrow').every((a) => !a.visible), id).toBe(true);
      // The full draw.
      play(b, grip, { ...STANDING_INPUT, hold: 'bow', phase: 'windup', attackId: 'shot', k: 1 });
      expect(axis(b.lHand, 0, -1, 0).dot(UP), `${id} bow upright`).toBeGreaterThan(0.98);
      expect(axis(b.lHand, -1, 0, 0).dot(FWD), `${id} knuckles to the target`).toBeGreaterThan(0.98);
      st = stringOf(visual);
      expect(Math.max(st.lo.z, st.hi.z), `${id} string toward the archer`).toBeLessThan(pos(b.lHand).z - 0.05);
      expect(pos(b.rHand).distanceTo(pos(b.bone('Head')!)), `${id} drawn to the cheek`).toBeLessThan(0.17);
      expect(pos(b.lHand).z - pos(b.rHand).z, `${id} draw length`).toBeGreaterThan(0.45);
      const l1 = pos(b.bone('LeftArm')!).distanceTo(pos(b.bone('LeftForeArm')!));
      const l2 = pos(b.bone('LeftForeArm')!).distanceTo(pos(b.bone('LeftHand')!));
      expect(pos(b.bone('LeftArm')!).distanceTo(pos(b.bone('LeftHand')!)), `${id} bow arm straight`).toBeGreaterThan(0.9 * (l1 + l2));
      const [arrow] = named(visual.group, 'Nocked arrow');
      expect(arrow?.visible, id).toBe(true);
      expect(axis(arrow, 0, 0, 1).dot(FWD), `${id} arrow ahead`).toBeGreaterThan(0.97);
      const pieces = named(visual.group, 'Drawn string');
      expect(pieces.length, id).toBe(2);
      expect(axis(pieces[0], 0, 1, 0).dot(axis(pieces[1], 0, 1, 0)), `${id} string drawn`).toBeLessThan(0.95);
      // Let go: the arrow is gone (it's flying, from where it lay) and the string is straight again.
      const lay = pos(arrow);
      play(b, grip, { ...STANDING_INPUT, hold: 'bow', phase: 'active', attackId: 'shot', k: 0.5 });
      expect(arrow.visible, id).toBe(false);
      const from = new THREE.Vector3();
      expect(grip.arrowFrom(from), id).toBe(true);
      expect(from.distanceTo(lay), `${id} shot leaves from the string`).toBeLessThan(0.1);
      expect(axis(pieces[0], 0, 1, 0).dot(axis(pieces[1], 0, 1, 0)), `${id} string straight`).toBeGreaterThan(0.9999);
      grip.drop();
      expect(st.mesh.visible, `${id} its own string back`).toBe(true);
      b.dispose();
    }
  }, 30_000);


  it('keeps the string hand on the string standing, walking, running, strafing and stepping back on the casters’ clips', async () => {
    // The pose goes by the chest, which the casters' stance turns well to the right: the hand stays on the string anyway.
    for (const { id } of PLAYER_CHARACTERS) {
      const b = body(id);
      const visual = await bow(id === 'exo' ? 'ironglass_bow' : 'ironwood_bow');
      const grip = new Grip();
      grip.put(b, visual);
      const moves = [['standing', 0, 0, 1], ['walking', 1.5, 0, 1], ['running', 4.5, 0, 1], ['strafing left', 1.5, 1, 0], ['strafing right', 1.5, -1, 0], ['stepping back', 1.5, 0, -1]] as const;
      for (const [how, speed, dirX, dirZ] of moves) {
        const input: PlayerAnimInput = { ...STANDING_INPUT, hold: 'bow', speed, dirX, dirZ };
        expect(playerAnimRequest(input)).toMatchObject({ kind: 'loco', set: { idle: 'mg_idle' } });
        play(b, grip, input);
        for (let i = 0; i < 30; i++) {
          play(b, grip, input, 1);
          expect(offString(pos(b.rHand), stringOf(visual)), `${id} ${how}`).toBeLessThan(0.02);
          expect(fromChest(b)(pos(b.rHand)).left, `${id} ${how}: string hand on its own side`).toBeLessThan(0.05);
        }
      }
      grip.drop();
      b.dispose();
    }
  }, 30_000);

  /**
   * How far the arms go into the body (m): along each arm (past the first third of the upper arm, which the shoulder
   * covers), the deepest a point is inside the torso (a box between the shoulders as they are now, hips to shoulders,
   * 0.13 m before and behind) or the head (a 0.11 m ball just above the head bone). And how near the string forearm passes
   * the neck (the line from the neck bone to the head bone).
   */
  const armDepth = (b: CharacterBody) => {
    const l = pos(b.bone('LeftArm')!), r = pos(b.bone('RightArm')!);
    const c = chestFacing(l, r, { fwd: v(0, 0, 1), up: v(0, 1, 0), left: v(1, 0, 0) });
    const mid = l.clone().add(r).multiplyScalar(0.5);
    const halfW = 0.9 * 0.5 * Math.hypot(l.x - r.x, l.z - r.z);
    const lo = pos(b.bone('Hips')!).y, hi = Math.max(l.y, r.y);
    const head = pos(b.bone('Head')!).add(v(0, 0.08, 0));
    const deep = (p: THREE.Vector3) => {
      const d = p.clone().sub(mid);
      const lat = Math.abs(d.dot(c.left)), dep = Math.abs(d.dot(c.fwd));
      const torso = p.y > lo && p.y < hi && lat < halfW && dep < 0.13 ? Math.min(halfW - lat, 0.13 - dep) : 0;
      return Math.max(torso, 0.11 - p.distanceTo(head));
    };
    const arm = (side: 'Left' | 'Right') => {
      const sh = pos(b.bone(`${side}Arm`)!), el = pos(b.bone(`${side}ForeArm`)!), wr = pos(b.bone(`${side}Hand`)!);
      let upper = 0, fore = 0;
      for (let k = 0; k <= 16; k++) {
        upper = Math.max(upper, deep(sh.clone().lerp(el, 0.35 + (0.65 * k) / 16)));
        fore = Math.max(fore, deep(el.clone().lerp(wr, k / 16)));
      }
      return { upper, fore };
    };
    const neck = pos(b.bone('Neck')!), top = pos(b.bone('Head')!), line = top.clone().sub(neck);
    const el = pos(b.bone('RightForeArm')!), wr = pos(b.bone('RightHand')!);
    let byNeck = Infinity;
    for (let k = 0; k <= 16; k++) {
      const q = el.clone().lerp(wr, k / 16);
      const t = THREE.MathUtils.clamp(q.clone().sub(neck).dot(line) / line.lengthSq(), 0, 1);
      byNeck = Math.min(byNeck, neck.clone().addScaledVector(line, t).distanceTo(q));
    }
    return { right: arm('Right'), left: arm('Left'), byNeck };
  };
  /** A way's angle about up from the target (+Z), to the left positive (degrees). */
  const yawDeg = (w: THREE.Vector3) => (Math.atan2(w.x, w.z) * 180) / Math.PI;

  it('keeps both arms out of the body through a shot, and the string forearm off the neck', async () => {
    // Neal, 11 Dec: raising the bow put the string arm through the chest, and at the full draw it still went into the body.
    const steps = [['standing', 'idle', 0], ['raising', 'windup', 0.2], ['raising', 'windup', 0.35], ['raising', 'windup', 0.5], ['drawing', 'windup', 0.7], ['drawn', 'windup', 1], ['letting go', 'active', 0.5], ['lowering', 'recovery', 0.3], ['lowering', 'recovery', 0.6]] as const;
    for (const { id } of PLAYER_CHARACTERS) {
      const b = body(id);
      const visual = await bow(id === 'exo' ? 'ironglass_bow' : 'ironwood_bow');
      const grip = new Grip();
      grip.put(b, visual);
      for (const [how, phase, k] of steps) {
        play(b, grip, { ...STANDING_INPUT, hold: 'bow', phase, attackId: phase === 'idle' ? null : 'shot', k }, 8);
        const d = armDepth(b);
        const at = `${id} ${how} (${phase} ${k})`;
        expect(d.right.upper, `${at}: right upper arm`).toBeLessThan(0.02);
        expect(d.right.fore, `${at}: right forearm`).toBeLessThan(0.02);
        expect(d.left.upper, `${at}: left upper arm`).toBeLessThan(0.02);
        expect(d.left.fore, `${at}: left forearm`).toBeLessThan(0.03);
        if (how === 'drawn') expect(d.byNeck, `${at}: string forearm off the neck`).toBeGreaterThan(0.1);
      }
      grip.drop();
      b.dispose();
    }
  }, 30_000);

  it('turns square across the shot and looks down the arrow, however far the stance had turned the body', async () => {
    for (const { id } of PLAYER_CHARACTERS) {
      const b = body(id);
      const visual = await bow(id === 'exo' ? 'ironglass_bow' : 'ironwood_bow');
      const grip = new Grip();
      grip.put(b, visual);
      play(b, grip, { ...STANDING_INPUT, hold: 'bow' });
      // The casters' stance stands the body well round to the right already.
      expect(yawDeg(chestFacing(pos(b.bone('LeftArm')!), pos(b.bone('RightArm')!), { fwd: v(0, 0, 1), up: v(0, 1, 0), left: v(1, 0, 0) }).fwd), id).toBeLessThan(-40);
      play(b, grip, { ...STANDING_INPUT, hold: 'bow', phase: 'windup', attackId: 'shot', k: 1 });
      const chest = chestFacing(pos(b.bone('LeftArm')!), pos(b.bone('RightArm')!), { fwd: v(0, 0, 1), up: v(0, 1, 0), left: v(1, 0, 0) });
      expect(Math.abs(yawDeg(chest.fwd) + 90), `${id} chest square across the shot`).toBeLessThan(6);
      expect(Math.abs(yawDeg(axis(b.bone('Head')!, 0, 0, 1))), `${id} looking down the arrow`).toBeLessThan(6);
      grip.drop();
      b.dispose();
    }
  }, 30_000);

  it('lays a pose on the same way each frame while a clip holds still', async () => {
    // The mixer leaves a bone alone while its clip's value doesn't change: the pose mustn't build on itself.
    const b = body('exo');
    const grip = new Grip();
    grip.put(b, await bow());
    const input: PlayerAnimInput = { ...STANDING_INPUT, hold: 'bow', phase: 'windup', attackId: 'shot', k: 1 };
    play(b, grip, input, 30);
    const before = [pos(b.lHand), pos(b.rHand), pos(b.bone('Head')!)];
    play(b, grip, input, 7);
    const after = [pos(b.lHand), pos(b.rHand), pos(b.bone('Head')!)];
    for (let i = 0; i < 3; i++) expect(after[i].distanceTo(before[i])).toBeLessThan(1e-4);
    grip.drop();
    b.dispose();
  });

  it('gives way to the clip while gathering, as if nothing were held', () => {
    const held = body('ybot');
    const free = body('ybot');
    const grip = new Grip();
    const visual = stub('bow');
    grip.put(held, visual);
    play(held, grip, { ...STANDING_INPUT, hold: 'bow' });
    visual.group.visible = false; // the tool is out (Player.holdTool)
    const gathering: PlayerAnimInput = { ...STANDING_INPUT, hold: 'bow', gather: { t: 0.4, total: 3 } };
    play(held, grip, gathering, 30);
    play(free, new Grip(), gathering, 30);
    for (const n of ['LeftHand', 'RightHand', 'Head']) expect(pos(held.bone(n)!).distanceTo(pos(free.bone(n)!)), n).toBeLessThan(1e-4);
    grip.drop();
    held.dispose();
    free.dispose();
  });

  it('animates every hold through every combat state without NaNs', () => {
    const base = { ...STANDING_INPUT };
    const states: PlayerAnimInput[] = [base, { ...base, speed: 4.6 }, { ...base, speed: 7.6 }, ...Object.keys(ATTACKS).flatMap((atk) => (['windup', 'active', 'recovery'] as const).map((phase) => ({ ...base, phase, attackId: atk, k: 0.5 }))), { ...base, phase: 'dodge', k: 0.5 }, { ...base, phase: 'stagger', t: 0.2 }, { ...base, blocking: true }, { ...base, airTime: 0.3 }, { ...base, emote: 'cheer' }, { ...base, alive: false, deadTime: 1.5 }];
    for (const hold of ['two_hand', 'staff', 'bow'] as Hold[]) {
      const b = body('xbot');
      const grip = new Grip();
      grip.put(b, stub(hold));
      for (const s of states) {
        play(b, grip, { ...s, hold }, 3);
        for (const o of [b.lHand, b.rHand]) {
          const p = pos(o);
          expect(Number.isFinite(p.x + p.y + p.z), `${hold} ${JSON.stringify(s)}`).toBe(true);
          expect(p.length()).toBeLessThan(5);
        }
      }
      grip.drop();
      b.dispose();
    }
  });

  it('shows another player’s bow in their left hand, drawn as they shoot', async () => {
    await gearLook('ironwood_bow', 'common');
    const r = new RemotePlayer('p2', 'Archer', 1);
    const s: AvatarState = { x: 0, y: 0, z: 0, yaw: 0, spd: 0, ph: 'idle', atk: null, pr: 0, hp: 100, mhp: 100, wpn: { bp: 'ironwood_bow', spec: 'balanced', imb: false, rar: 'common' }, mdl: 'xbot' };
    r.push(s, 1000);
    for (let i = 0; i < 5; i++) r.update(1 / 30, 1200 + i * 33);
    expect(r.blade.hold).toBe('bow');
    expect(r.blade.group.parent).toBe(r.body.lHand);
    for (let i = 0; i < 50 && !r.blade.group.getObjectByName('String'); i++) await new Promise((res) => setTimeout(res, 10));
    r.push({ ...s, ph: 'windup', atk: 'shot', pr: 1 }, 1400);
    for (let i = 0; i < 15; i++) r.update(1 / 30, 1500 + i * 33);
    expect(named(r.blade.group, 'Nocked arrow')[0]?.visible).toBe(true);
    r.push({ ...s, ph: 'active', atk: 'shot', pr: 0.5 }, 2100);
    for (let i = 0; i < 5; i++) r.update(1 / 30, 2200 + i * 33);
    expect(named(r.blade.group, 'Nocked arrow')[0]?.visible).toBe(false);
  });

  it('keeps a greatsword’s strike frames inside the rules’ active window', () => {
    for (const a of Object.values(heldAnims('maria', 'two_hand').attacks)) {
      const peak = clipMeta(a.clip)!.peak;
      expect(peak, a.clip).toBeGreaterThanOrEqual(phaseClipTime(a.clip, 'active', 0, a.shape));
      expect(peak, a.clip).toBeLessThanOrEqual(phaseClipTime(a.clip, 'active', 1, a.shape));
    }
  });
});
