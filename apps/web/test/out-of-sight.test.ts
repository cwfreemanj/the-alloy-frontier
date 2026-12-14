/**
 * What isn't in the picture isn't worked out or drawn (docs/perf/2026-12-13-loading-and-frame-rate.md): frozen things
 * (core/still.ts), who could be seen (game/Sight.ts), and the ball that holds a body in any pose (models/skins.ts).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { ColliderWorld, type EnemySpawn } from '@alloy/world';
import { freeze, frozen, thaw } from '../src/core/still';
import { BODY_SIGHT, Sight } from '../src/game/Sight';
import { Enemy } from '../src/entities/Enemy';
import { CharacterBody, createBody, loadCharacters, type AnimRequest, type CharacterId } from '../src/entities/models/Characters';
import { CREATURES, createCreature, loadCreatures } from '../src/entities/models/Creatures';
import { ENEMY_ANIMS } from '../src/entities/models/animSets';
import { serveModels } from './realModels';

describe('things that stay where they are', () => {
  const family = () => {
    const scene = new THREE.Scene();
    const [a, b, c] = [new THREE.Group(), new THREE.Group(), new THREE.Mesh()];
    a.position.x = 10;
    b.position.x = 1;
    c.position.x = 0.1;
    scene.add(a);
    a.add(b);
    b.add(c);
    return { scene, a, b, c };
  };
  const x = (o: THREE.Object3D) => o.matrixWorld.elements[12];

  it('are worked out once, wherever their parents stand, and then left alone with all that is under them', () => {
    const { scene, b, c } = family();
    freeze(b);
    expect(frozen(b)).toBe(true);
    expect(x(c)).toBeCloseTo(11.1);
    const work = vi.spyOn(c, 'updateMatrix');
    c.position.x = 5;
    for (let i = 0; i < 3; i++) scene.updateMatrixWorld();
    expect(work).not.toHaveBeenCalled();
    expect(x(c)).toBeCloseTo(11.1);
  });

  it('move again once thawed, and can be frozen again in a new place', () => {
    const { scene, a, b, c } = family();
    freeze(b);
    a.position.x = 20;
    thaw(b);
    expect(frozen(b)).toBe(false);
    scene.updateMatrixWorld();
    expect(x(c)).toBeCloseTo(21.1);
    freeze(b);
    a.position.x = 30;
    scene.updateMatrixWorld();
    expect(x(c)).toBeCloseTo(21.1);
    freeze(b);
    expect(x(c)).toBeCloseTo(31.1);
  });
});

describe('who could be in the picture', () => {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 600);
  camera.position.set(0, 2, 0);
  camera.lookAt(0, 1.5, 50);
  const sight = new Sight();
  sight.look(camera);
  const sees = (x: number, z: number, height = 1.8) => sight.sees(new THREE.Vector3(x, 0, z), height);

  it('is who stands in front of the camera, not behind it or well to the side', () => {
    expect(sees(0, 20)).toBe(true);
    expect(sees(8, 20)).toBe(true);
    expect(sees(0, -20)).toBe(false);
    expect(sees(60, 20)).toBe(false);
  });

  it('counts someone just outside, whose arm or long shadow may reach in', () => {
    const edge = 20 * Math.tan(Math.atan(Math.tan(Math.PI / 6) * (16 / 9)));
    expect(sees(edge + 3, 20)).toBe(true);
    expect(sees(0, -3)).toBe(true);
  });

  it('stops where a body is only a speck, farther for a bigger one', () => {
    expect(sees(0, BODY_SIGHT - 5)).toBe(true);
    expect(sees(0, BODY_SIGHT + 5)).toBe(false);
    expect(sees(0, BODY_SIGHT + 5, 3.6)).toBe(true);
    expect(sees(0, BODY_SIGHT * 2 + 10, 3.6)).toBe(false);
  });
});

describe('bodies from the real model files', () => {
  beforeAll(async () => {
    serveModels();
    expect(await loadCharacters(undefined, { bases: false })).toBe(true);
    expect(await loadCreatures()).toBe(true);
  }, 60_000);

  /** Every so many points of a body as it's posed now, in the world. */
  const points = (root: THREE.Object3D, every: number): THREE.Vector3[] => {
    root.updateMatrixWorld(true);
    const out: THREE.Vector3[] = [];
    root.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      m.skeleton.update();
      for (let i = 0; i < m.geometry.getAttribute('position').count; i += every) out.push(m.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(m.matrixWorld));
    });
    return out;
  };
  const skins = (root: THREE.Object3D): THREE.SkinnedMesh[] => {
    const out: THREE.SkinnedMesh[] = [];
    root.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && out.push(o as THREE.SkinnedMesh));
    return out;
  };
  /** How far the farthest point of a body is from the middle of its ball, as a share of the ball's size. */
  const filled = (root: THREE.Object3D, every = 37): number => {
    const at = points(root, every);
    const ball = skins(root)[0].boundingSphere!.clone().applyMatrix4(skins(root)[0].matrixWorld);
    return Math.max(...at.map((p) => p.distanceTo(ball.center))) / ball.radius;
  };

  it('are held by their ball in every pose an enemy takes', () => {
    for (const [type, A] of Object.entries(ENEMY_ANIMS)) {
      if (!A) continue;
      const clips: AnimRequest[] = [A.stagger, A.death, A.guard, ...Object.values(A.attacks).map((a) => a.clip)].filter((c): c is string => !!c).flatMap((clip) => [0.15, 0.6, 1.2, 4].map((time) => ({ kind: 'clip' as const, clip, time, fade: 0.01 })));
      const body = createBody(A.model, A.heightM, A.loco)!;
      expect(skins(body.root).every((m) => m.frustumCulled && !!m.boundingSphere), type).toBe(true);
      for (const req of [{ kind: 'loco', speed: 0 }, { kind: 'loco', speed: 4 }, ...clips] as AnimRequest[]) {
        for (let i = 0; i < 2; i++) body.update(0.2, req);
        expect(filled(body.root), `${type} ${JSON.stringify(req)}`).toBeLessThan(1);
      }
      body.dispose();
    }
    for (const type of Object.keys(CREATURES)) {
      const body = createCreature(type)!;
      for (const state of ['idle', 'move', 'windup', 'strike', 'recover', 'stagger', 'guard', 'dead'] as const)
        for (const k of [0.1, 0.6, 1, 3]) {
          body.update(0.2, { state, speed: 2, k });
          expect(filled(body.root), `${type} ${state} ${k}`).toBeLessThan(1);
        }
      body.dispose();
    }
  }, 60_000);

  it('are drawn in fewer pieces, in exactly the same shape', async () => {
    const raw = async (file: string) => (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`/models/${file}`)).scene;
    for (const [id, pieces] of [['heraklios', 2], ['demon', 1]] as Array<[CharacterId, number]>) {
      const was = await raw(`${id}.glb`);
      const body = createBody(id, 1, ENEMY_ANIMS.scavenger!.loco)!;
      expect(skins(body.root), id).toHaveLength(pieces);
      expect(skins(was).length, id).toBeGreaterThan(pieces);
      const scale = new THREE.Vector3().setFromMatrixScale(skins(body.root)[0].matrixWorld.clone()).x || 1;
      const order = (v: THREE.Vector3[], k: number) => v.map((p) => p.clone().multiplyScalar(k)).sort((a, b) => a.y - b.y || a.x - b.x || a.z - b.z);
      const now = points(body.root, 1);
      const then = points(was, 1);
      expect(now, id).toHaveLength(then.length);
      // The body is a metre tall here, the file in its own units: the same shape, to a tenth of a millimetre.
      const tall = (v: THREE.Vector3[]) => Math.max(...v.map((p) => p.y)) - Math.min(...v.map((p) => p.y));
      const k = tall(now) / tall(then);
      const box = (v: THREE.Vector3[]) => new THREE.Box3().setFromPoints(v);
      const a = box(now);
      const b = box(order(then, k));
      expect(a.min.distanceTo(b.min), id).toBeLessThan(1e-3);
      expect(a.max.distanceTo(b.max), id).toBeLessThan(1e-3);
      const mean = (v: THREE.Vector3[]) => v.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(v.length);
      expect(mean(now).distanceTo(mean(order(then, k))), id).toBeLessThan(1e-3);
      expect(scale).toBeGreaterThan(0);
      body.dispose();
    }
  }, 60_000);

  it("leave out the Puckfist's see-through handles", () => {
    const body = createCreature('puckfist')!;
    let meshes = 0;
    body.root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (!m) return;
      meshes++;
      expect(m.opacity).toBeGreaterThan(0);
    });
    expect(meshes).toBeGreaterThan(0);
    body.dispose();
  });

  it('keep their rules running out of sight, unposed, and stand as they should when seen again', () => {
    const scene = new THREE.Scene();
    const spawn: EnemySpawn = { id: 'test-1', type: 'scavenger', pos: { x: 0, z: 0 }, yaw: 0 };
    const e = new Enemy(spawn, new ColliderWorld(), scene);
    expect(e.body).toBeInstanceOf(CharacterBody);
    const away = { pos: { x: 500, z: 500 }, alive: true, y: 0 };
    const run = (seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 30) e.update(1 / 30, away);
    };
    run(1);
    const arm = (e.body as CharacterBody).bone('RightArm')!;
    e.setSeen(false);
    expect(e.body.root.visible).toBe(false);
    expect(frozen(e.object)).toBe(true);
    const held = arm.quaternion.clone();
    e.brain.state = 'dead';
    run(2);
    expect(arm.quaternion.equals(held)).toBe(true); // not posed
    expect(e.deadTime).toBeGreaterThan(1.9); // but the time passes
    e.setSeen(true);
    expect(e.body.root.visible).toBe(true);
    expect(frozen(e.object)).toBe(false);
    expect(arm.quaternion.equals(held)).toBe(false); // lying where it fell, at once
    e.dispose(scene);
  });

  it('that come back to life far away are not shown until the player is near, and then they stand', () => {
    const scene = new THREE.Scene();
    const spawn: EnemySpawn = { id: 'test-2', type: 'scavenger', pos: { x: 0, z: 0 }, yaw: 0 };
    for (const online of [false, true]) {
      const e = new Enemy(spawn, new ColliderWorld(), scene);
      const net = { id: e.id, x: 0, z: 0, yaw: 0, a: null, st: 0, p2: false };
      e.setFar(true);
      if (online) {
        e.applyNet({ ...net, s: 'dead', hp: 0 });
        e.applyNet({ ...net, s: 'idle', hp: 50 });
      } else {
        e.brain.state = 'dead';
        e.respawn();
      }
      expect(e.brain.alive).toBe(true);
      expect(e.object.visible, online ? 'online' : 'alone').toBe(false); // it would lie there as it fell
      e.setFar(false);
      expect(e.object.visible).toBe(true);
      e.dispose(scene);
    }
  });

  it('that go back to where they began stop walking', () => {
    const scene = new THREE.Scene();
    const e = new Enemy({ id: 'test-3', type: 'clinker', pos: { x: 0, z: 0 }, yaw: 0 }, new ColliderWorld(), scene);
    const asked = vi.spyOn(e.body as unknown as { update: (dt: number, r: { state: string }) => void }, 'update');
    const last = () => asked.mock.lastCall?.[1].state;
    for (let t = 0; t < 10 && last() !== 'move'; t += 1 / 30) e.update(1 / 30, { pos: { x: 8, z: 0 }, alive: true, y: 0 });
    expect(last()).toBe('move'); // after the player
    e.respawn();
    asked.mockClear();
    e.presentIdle(1 / 30); // behind the title
    expect(asked.mock.calls.map(([, r]) => r.state)).toEqual(['idle']);
    e.dispose(scene);
  });
});
