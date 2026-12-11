/** The Shield Throw's flight (game/ShieldThrow.ts): off the arm, to the target, a bounce to one more, and back. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ATTACKS } from '@alloy/game-rules';
import { ShieldThrow } from '../src/game/ShieldThrow';
import { WORN_SHIELD } from '../src/entities/Gear';
import type { Enemy } from '../src/entities/Enemy';
import type { Effects } from '../src/fx/Effects';

const foe = (name: string, x: number, z: number) =>
  ({ name, position: new THREE.Vector3(x, 0, z), pos2: { x, z }, brain: { alive: true }, def: { scale: 1, radius: 0.5 } }) as unknown as Enemy & { name: string };
const effects = { sound: () => {}, sparks: () => {}, far: () => false } as unknown as Effects;

function rig(enemies: Array<Enemy & { name: string }>) {
  const scene = new THREE.Scene();
  const body = new THREE.Group();
  const worn = new THREE.Group();
  worn.name = WORN_SHIELD;
  body.add(worn);
  scene.add(body);
  const struck: string[] = [];
  const t = new ShieldThrow({ scene, effects, enemies: () => enemies, body: () => body, hand: () => new THREE.Vector3(0, 1.2, 0), land: (e) => void struck.push((e as Enemy & { name: string }).name) });
  const fly = (seconds: number) => {
    for (let s = 0; s < seconds; s += 1 / 60) t.update(1 / 60);
  };
  return { t, worn, struck, fly };
}

describe('the Shield Throw’s flight', () => {
  it('leaves the arm, strikes the target, bounces to the nearest within reach, and comes back to the arm', () => {
    const a = foe('a', 0, 8);
    const near = foe('near', 0, 12);
    const far = foe('far', 0, 40);
    const r = rig([a, near, far]);
    r.t.throw(ATTACKS.shield_throw, a, new THREE.Vector3(0, 1.2, 14));
    expect(r.t.away).toBe(true);
    expect(r.worn.visible).toBe(false);
    r.fly(3);
    expect(r.struck).toEqual(['a', 'near']);
    expect(r.t.away).toBe(false);
    expect(r.worn.visible).toBe(true);
  });

  it('with nothing aimed at, flies out and back without striking anyone', () => {
    const r = rig([foe('behind', 0, -10)]);
    r.t.throw(ATTACKS.shield_throw, null, new THREE.Vector3(0, 1.2, 14));
    r.fly(3);
    expect(r.struck).toEqual([]);
    expect(r.t.away).toBe(false);
  });

  it('isn’t thrown again while it’s away', () => {
    const a = foe('a', 0, 8);
    const r = rig([a]);
    r.t.throw(ATTACKS.shield_throw, a, new THREE.Vector3(0, 1.2, 14));
    r.t.throw(ATTACKS.shield_throw, a, new THREE.Vector3(0, 1.2, 14));
    r.fly(3);
    expect(r.struck).toEqual(['a']);
  });
});
