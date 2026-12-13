/**
 * Two things Neal saw in the Quarry Sentinel's clip (12 Dec 2026), on the real models:
 * - an enemy that's stunned keeps reeling until the rules end it. The clip used to run out first, and the enemy stood
 *   still as if it had come round (the Sentinel for a second and a half after its guard was broken);
 * - a swing keeps the player where they stand. The third one used to draw them 1.3 m ahead, inside what they struck.
 */
import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { ATTACKS, ENEMIES } from '@alloy/game-rules';
import { ColliderWorld, type EnemySpawn } from '@alloy/world';
import { Enemy } from '../src/entities/Enemy';
import { createBody, loadCharacters, phaseClipTime, PLAYER_CHARACTERS, retargetClip } from '../src/entities/models/Characters';
import { CREATURES, CreatureBody, loadCreatures } from '../src/entities/models/Creatures';
import { ENEMY_ANIMS, heldAnims } from '../src/entities/models/animSets';
import { reelTime } from '../src/entities/models/reel';
import { serveModels } from './realModels';

const FRAME = 1 / 60;

/** Degrees between two turns. (angleTo reads a still bone as turning a little, from rounding.) */
function turn(a: THREE.Quaternion, b: THREE.Quaternion): number {
  const same = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z, a.w - b.w);
  const flipped = Math.hypot(a.x + b.x, a.y + b.y, a.z + b.z, a.w + b.w);
  return THREE.MathUtils.radToDeg(4 * Math.asin(Math.min(1, Math.min(same, flipped) / 2)));
}

beforeAll(async () => {
  serveModels();
  expect(await loadCharacters()).toBe(true);
  expect(await loadCreatures()).toBe(true);
}, 60_000);

describe('a stunned enemy', () => {
  it.each([
    ['later in its clip', 0.1, 0.5],
    ['earlier in its clip', 0.5, 0.1],
  ])('plays to its most rocked back, then sways between there and half of it, less each time: %s', (_, most, half) => {
    const at = (t: number) => reelTime(t, [most, half]);
    for (const t of [0, most / 2, most]) expect(at(t)).toBeCloseTo(t, 6);
    /** 1 where it's most rocked back, 0 at half of it. */
    const back = (t: number) => (at(t) - half) / (most - half);
    for (let s = 0; s < 6; s += 0.01) {
      expect(back(most + s)).toBeGreaterThanOrEqual(-1e-9);
      expect(back(most + s)).toBeLessThanOrEqual(1 + 1e-9);
    }
    // Back again after a whole sway, but not as far as at first; and again, less far.
    expect(back(most + 0.425)).toBeCloseTo(0, 2);
    expect(back(most + 0.85)).toBeCloseTo(0.7, 1);
    expect(back(most + 1.7)).toBeCloseTo(0.45, 1);
    expect(at(Number.NaN)).toBe(0);
  });

  // Every enemy whose stagger is a clip. (A model without one rocks whole, over its idle.)
  const types = Object.keys(ENEMIES).filter((t) => CREATURES[t]?.stagger || (!CREATURES[t] && ENEMY_ANIMS[t]?.stagger));

  it('covers the Sentinel, the Warden and the rest', () => {
    for (const t of ['sentinel', 'warden', 'frost_colossus', 'magma_warden', 'mere_keeper', 'scavenger']) expect(types).toContain(t);
  });

  it.each(types)('keeps reeling until the stun ends: %s', (type) => {
    const e = new Enemy({ id: `t-${type}`, type, pos: { x: 0, z: 0 }, yaw: 0 } as EnemySpawn, new ColliderWorld(), new THREE.Scene());
    expect(e.body).toBeInstanceOf(CREATURES[type] ? CreatureBody : Object);
    const away = { pos: { x: 0, z: 400 }, alive: true };
    for (let i = 0; i < 20; i++) e.update(FRAME, away);
    // The longest there is: its guard broken, if it has one.
    if (e.def.guard) e.brain.state = 'guard';
    expect(e.brain.receiveHit({ damage: 1, stagger: 1e6, guardBreak: !!e.def.guard }).staggered).toBe(true);

    const bones: THREE.Object3D[] = [];
    e.object.traverse((o) => (o as THREE.Bone).isBone && bones.push(o));
    let before = bones.map((b) => b.quaternion.clone());
    let frames = 0;
    let turned = 0;
    let fastest = 0;
    let stun = 0;
    while (stun < 5) {
      e.update(FRAME, away);
      if (e.brain.state !== 'stagger') break;
      stun += FRAME;
      const step = Math.max(...bones.map((b, i) => turn(b.quaternion, before[i])));
      turned += step;
      fastest = Math.max(fastest, step);
      before = bones.map((b) => b.quaternion.clone());
      if (++frames % 15) continue;
      // In every quarter of a second it has moved: some part of it has turned, there or back.
      expect(turned, `${type}, ${stun.toFixed(2)} s into its stun`).toBeGreaterThan(2);
      turned = 0;
    }
    // Nothing on it flips over from one frame to the next (the greatsword stagger's arm does, later in its clip).
    expect(fastest, type).toBeLessThan(45);
    expect(stun).toBeGreaterThan(e.def.staggerDuration - 0.1);
    e.dispose(new THREE.Scene());
  });
});

describe("a player's swing", () => {
  const attacks = ATTACKS as Record<string, { windup: number; active: number; recovery: number }>;

  it.each(PLAYER_CHARACTERS.map((c) => c.id))('keeps the body within reach of where they stand: %s', (id) => {
    for (const hold of [undefined, 'staff', 'two_hand']) {
      const A = heldAnims(id, hold);
      const body = createBody(A.model, A.heightM, A.loco)!;
      const hips = body.bone('Hips')!;
      const at = new THREE.Vector3();
      for (const [attack, anim] of Object.entries(A.attacks)) {
        const d = attacks[attack];
        if (!d) continue;
        let furthest = 0;
        for (const phase of ['windup', 'active', 'recovery'] as const)
          for (let k = 0; k <= 1; k += 0.1) {
            for (let i = 0; i < 4; i++) body.update(0.05, { kind: 'clip', clip: anim.clip, time: phaseClipTime(anim.clip, phase, k, anim.shape), fade: 0.01 });
            body.root.updateMatrixWorld(true);
            hips.getWorldPosition(at);
            furthest = Math.max(furthest, Math.hypot(at.x, at.z));
          }
        expect(furthest, `${hold ?? 'one hand'}: ${attack} (${anim.clip})`).toBeLessThan(0.7);
      }
      body.dispose();
    }
  });

  it('is brought nearer whole, its height and timing kept', () => {
    const rest = { Hips: { q: new THREE.Quaternion(), p: new THREE.Vector3(0, 100, 0) } };
    const leap = new THREE.AnimationClip('leap', 2, [new THREE.VectorKeyframeTrack('Hips.position', [0, 1, 2], [0, 0, 0, 0.3, 0.2, 1.2, 0, 0, 0.4])]);
    const plain = retargetClip(leap, rest).tracks[0];
    const near = retargetClip(leap, rest, 0.5).tracks[0];
    const round = (t: THREE.KeyframeTrack) => Array.from(t.values).map((x) => Math.round(x));
    expect(round(plain)).toEqual([0, 100, 0, 30, 120, 120, 0, 100, 40]);
    expect(round(near)).toEqual([0, 100, 0, 12, 120, 49, 0, 100, 16]);
    expect(Array.from(near.times)).toEqual([0, 1, 2]);
    // One that keeps near already is left as it is.
    expect(round(retargetClip(leap, rest, 2).tracks[0])).toEqual(round(plain));
  });
});
