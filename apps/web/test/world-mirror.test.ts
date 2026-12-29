/**
 * What polished gear mirrors (docs/gear-finish.md, "The mirror"): the live picture of the world round the player
 * (world/WorldMirror.ts), and the painted hall where there's no world (entities/finish/hall.ts). There's no graphics card
 * here, so the renderer is one that only writes down what it's asked to draw.
 */
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GEAR_SEEN, GEAR_WORLD } from '../src/entities/finish/GearMaterial';
import { halfFloat, paintHall } from '../src/entities/finish/hall';
import { gearRoom, hallIn } from '../src/entities/finish/room';
import { MIRROR_LAYER, WorldMirror, mirrorFires, showInMirrors, type MirrorPlace } from '../src/world/WorldMirror';

interface Drawn {
  target: THREE.WebGLRenderTarget | null;
  side: number;
  shadows: boolean;
  places: boolean;
  smaller: boolean;
  layers: number;
}
function notebook(scene: THREE.Scene) {
  const screen = new THREE.WebGLRenderTarget(8, 8);
  let now: { target: THREE.WebGLRenderTarget | null; side: number; level: number } = { target: screen, side: 0, level: 0 };
  const drawn: Drawn[] = [];
  const shadowMap = { autoUpdate: true };
  const renderer = {
    coordinateSystem: THREE.WebGLCoordinateSystem,
    shadowMap,
    getRenderTarget: () => now.target,
    getActiveCubeFace: () => now.side,
    getActiveMipmapLevel: () => now.level,
    setRenderTarget: (target: THREE.WebGLRenderTarget | null, side = 0, level = 0) => void (now = { target, side, level }),
    render: (_s: THREE.Scene, camera: THREE.Camera) =>
      void drawn.push({ target: now.target, side: now.side, shadows: shadowMap.autoUpdate, places: scene.matrixWorldAutoUpdate, smaller: now.target!.texture.mipmapsAutoUpdate, layers: camera.layers.mask }),
  };
  return { renderer: renderer as unknown as THREE.WebGLRenderer, drawn, screen, onto: () => now.target };
}

describe('the picture of the world that polished gear mirrors', () => {
  let scene: THREE.Scene;
  let book: ReturnType<typeof notebook>;
  let mirror: WorldMirror;
  let place: MirrorPlace;
  let time: number;
  beforeEach(() => {
    scene = new THREE.Scene();
    book = notebook(scene);
    mirror = new WorldMirror(book.renderer, scene, 64, 400);
    place = { at: new THREE.Vector3(0, 1.15, 0), floor: 1.15, reach: 16 };
    time = 100;
  });
  afterEach(() => {
    GEAR_SEEN.polished = false;
    WorldMirror.takeBack();
  });
  /** So many frames at 60 a second, with something polished in sight or not, walking so fast (m/s). */
  const play = (frames: number, polished: boolean, speed = 0, each?: () => void): void => {
    for (let i = 0; i < frames; i++) {
      time += 1 / 60;
      place.at.x += speed / 60;
      GEAR_SEEN.polished = polished;
      mirror.lend();
      each?.();
      WorldMirror.takeBack();
      mirror.keepUp(place, time);
    }
  };

  it('is never made while nothing polished is in sight', () => {
    play(300, false, 4);
    expect(book.drawn).toEqual([]);
    mirror.lend();
    expect(GEAR_WORLD.gearWorldHow.value.x).toBe(0);
  });

  it('is whole six frames after something polished comes into sight, each side once', () => {
    play(6, true);
    expect(book.drawn.map((d) => d.side)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(new Set(book.drawn.map((d) => d.target)).size).toBe(1);
    mirror.lend();
    expect(GEAR_WORLD.gearWorldHow.value.x).toBe(64);
    expect(GEAR_WORLD.gearWorld.value).toBe(book.drawn[0].target!.texture);
  });

  it('is kept up at no more than 24 sides a second, every other frame at most', () => {
    play(6, true);
    const from = book.drawn.length;
    play(600, true, 5);
    const sides = book.drawn.length - from;
    // (At 60 frames a second that comes to 15: two and a half pictures.)
    expect(sides).toBeGreaterThan(130);
    expect(sides).toBeLessThanOrEqual(241);
  });

  it('is left alone while the player stands still, but for one every two seconds or so', () => {
    play(6, true);
    const from = book.drawn.length;
    play(100, true);
    expect(book.drawn.length).toBe(from);
    play(500, true);
    // (Ten seconds in all.)
    expect(book.drawn.length - from).toBeGreaterThanOrEqual(3 * 6);
    expect(book.drawn.length - from).toBeLessThanOrEqual(5 * 6);
  });

  it('stops half a second after the last polished thing is gone', () => {
    play(60, true, 5);
    play(40, false, 5);
    const from = book.drawn.length;
    play(300, false, 5);
    expect(book.drawn.length).toBe(from);
  });

  it('gives way to the next one evenly, and never draws into one that’s showing', () => {
    let was = 0;
    let showing: THREE.Texture | null = null;
    let changes = 0;
    let lent: Array<THREE.Texture | null> = [];
    let looked = 0;
    play(900, true, 5, () => {
      const { gearWorld, gearWorldWas, gearWorldHow } = GEAR_WORLD;
      // (What was drawn since the last frame, against what that frame showed.)
      for (const d of book.drawn.slice(looked)) expect(lent).not.toContain(d.target!.texture);
      looked = book.drawn.length;
      lent = [gearWorld.value, gearWorldWas.value];
      if (!gearWorldHow.value.x) return;
      if (gearWorld.value !== showing) {
        // The new one takes over from nothing, and only once the last has fully come in.
        if (showing) {
          expect(gearWorldWas.value).toBe(showing);
          expect(was).toBe(1);
          expect(gearWorldHow.value.y).toBeLessThan(0.1);
          changes++;
        }
        showing = gearWorld.value;
      } else {
        expect(gearWorldHow.value.y).toBeGreaterThanOrEqual(was);
        expect(gearWorldHow.value.y - was).toBeLessThan(0.1);
      }
      was = gearWorldHow.value.y;
    });
    expect(changes).toBeGreaterThan(20);
  });

  it('leaves the renderer and the scene as it found them, and draws no shadows of its own', () => {
    play(30, true, 5);
    expect(book.drawn.every((d) => !d.shadows && !d.places)).toBe(true);
    // Only what shows in mirrors, and the smaller copies made once, with the last side.
    expect(book.drawn.every((d) => d.layers === 1 << MIRROR_LAYER)).toBe(true);
    expect(book.drawn.every((d) => d.smaller === (d.side === 5))).toBe(true);
    expect(book.onto()).toBe(book.screen);
    expect(book.renderer.shadowMap.autoUpdate).toBe(true);
    expect(scene.matrixWorldAutoUpdate).toBe(true);
  });

  it('has the trees near the player in it, not the far ones', () => {
    const trees = [10, 200].map((x) => {
      const t = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 1);
      t.setMatrixAt(0, new THREE.Matrix4().setPosition(x, 0, 0));
      t.computeBoundingSphere();
      return t;
    });
    mirror.trees = trees;
    play(1, true);
    expect(trees.map((t) => t.layers.isEnabled(MIRROR_LAYER))).toEqual([true, false]);
    place.at.x = 195;
    play(30, true);
    expect(trees.map((t) => t.layers.isEnabled(MIRROR_LAYER))).toEqual([false, true]);
  });

  it('shows what’s solid and what lights it, not what only casts a shadow', () => {
    const root = new THREE.Group();
    const [wall, caster, lamp] = [new THREE.Mesh(), new THREE.Mesh(), new THREE.PointLight()];
    caster.layers.set(1);
    root.add(wall, caster, lamp);
    showInMirrors(root);
    expect([wall, caster, lamp].map((o) => o.layers.isEnabled(MIRROR_LAYER))).toEqual([true, false, true]);
    expect(wall.layers.isEnabled(0)).toBe(true);
    // The plain flames show in mirrors alone.
    const fires = mirrorFires([{ at: new THREE.Vector3(3, 0, 4), scale: 0.5 }]);
    expect(fires.layers.mask).toBe(1 << MIRROR_LAYER);
    expect(fires.boundingSphere!.center.distanceTo(new THREE.Vector3(3, 0.6, 4))).toBeLessThan(0.5);
  });
});

describe('the hall that gear mirrors where there’s no world', () => {
  const value = (h: number): number => THREE.DataUtils.fromHalfFloat(h);
  const small = paintHall(128);

  it('writes half floats as three reads them', () => {
    for (const v of [0, 0.001, 0.0312, 0.25, 0.5, 1, 1.37, 5.3, 9, 60, 1000]) expect(Math.abs(value(halfFloat(v)) - v), String(v)).toBeLessThanOrEqual(v / 1000);
    expect(Number.isFinite(value(halfFloat(1e9)))).toBe(true);
  });

  it('has light in every pixel, and no number that isn’t one', () => {
    expect(small.length).toBe(128 * 64 * 4);
    let sum = 0;
    let most = 0;
    for (let i = 0; i < small.length; i += 4) {
      const [r, g, b, a] = [0, 1, 2, 3].map((k) => value(small[i + k]));
      expect(a).toBe(1);
      for (const c of [r, g, b]) expect(c > 0 && c < 20, `${i}: ${c}`).toBe(true);
      const l = r * 0.2126 + g * 0.7152 + b * 0.0722;
      sum += l;
      most = Math.max(most, l);
    }
    // Neither a cellar nor a studio, with windows many times brighter than the walls: that's what polish shows.
    expect(sum / (128 * 64)).toBeGreaterThan(0.4);
    expect(sum / (128 * 64)).toBeLessThan(0.95);
    expect(most).toBeGreaterThan(4);
  });

  it('meets itself behind: no seam where the picture’s two ends join', () => {
    const W = 512;
    const hall = paintHall(W);
    const row = (x: number): number[] => Array.from({ length: W / 2 }, (_, y) => value(hall[(y * W + x) * 4 + 1]));
    const apart = (a: number[], b: number[]): number => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
    const usual = [40, 130, 210, 300, 380, 470].map((x) => apart(row(x), row(x + 1)));
    expect(apart(row(W - 1), row(0))).toBeLessThan(Math.max(...usual) * 1.5);
  });

  it('is painted small, there and then, if the worker’s isn’t in', () => {
    const room = gearRoom();
    expect([room.image.width, room.image.height]).toEqual([384, 192]);
    expect(room.mapping).toBe(THREE.EquirectangularReflectionMapping);
    // Once gear has one, it keeps it: a late one from the worker would change what's already drawn.
    hallIn(paintHall(64), 64);
    expect(gearRoom()).toBe(room);
  });
});
