/**
 * Fewer draws with the same picture (world/Bake.ts), and shaders asked for as they'll be drawn (world/Shaders.ts):
 * docs/perf/2026-12-13-loading-and-frame-rate.md.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { SHADOW_LAYER, bakeGroup, oneShadow } from '../src/world/Bake';
import { buildShaders, buildShadersInPlay } from '../src/world/Shaders';
import { GEAR_STUFFS, gearScraps } from '../src/entities/GearBuild';
import { gearMaterial } from '../src/entities/finish';
import { stuffOf } from '../src/entities/finish/stuff';
import { DEFAULT_MATERIALS } from '../src/world/workshop/core.js';
import { EQUIPMENT_TYPES, RARITIES, generateEquipment } from '../src/world/workshop/equipment.js';
import type { RecipePart } from '../src/world/workshop/core.js';
import { BLUEPRINTS } from '@alloy/item-gen';

const stone = new THREE.MeshStandardMaterial({ name: 'stone' });
const brass = new THREE.MeshStandardMaterial({ name: 'brass' });
const cloth = new THREE.MeshStandardMaterial({ name: 'cloth', side: THREE.DoubleSide });
const leaves = new THREE.MeshStandardMaterial({ name: 'leaves', alphaTest: 0.5 });
const glass = new THREE.MeshStandardMaterial({ name: 'glass', transparent: true, opacity: 0.4 });

function box(m: THREE.Material, x: number, cast = true): THREE.Mesh {
  const b = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 3), m);
  b.position.set(x, x / 2, -x);
  b.rotation.set(0.1 * x, 0.2, 0);
  b.castShadow = cast;
  b.receiveShadow = true;
  return b;
}

/** Every corner of every triangle under `root`, where it is in the world, by what it's made of. */
function corners(root: THREE.Object3D, wanted: (m: THREE.Mesh) => boolean): string[] {
  root.updateMatrixWorld(true);
  const out: string[] = [];
  const v = new THREE.Vector3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !wanted(m)) return;
    const pos = m.geometry.getAttribute('position');
    const ix = m.geometry.index;
    for (let i = 0; i < (ix ? ix.count : pos.count); i++) {
      v.fromBufferAttribute(pos, ix ? ix.getX(i) : i).applyMatrix4(m.matrixWorld);
      out.push(v.toArray().map((n) => (Math.abs(n) < 5e-4 ? 0 : n).toFixed(2)).join());
    }
  });
  return out.sort();
}
const drawn = (m: THREE.Mesh) => m.layers.test(new THREE.Layers());

describe('baking still things together', () => {
  const build = () => {
    const root = new THREE.Group();
    root.position.set(40, 2, -7);
    root.rotation.y = 0.7;
    const inner = new THREE.Group();
    inner.position.y = 3;
    root.add(box(stone, 0), box(stone, 1), box(brass, 2), box(cloth, 3), box(glass, 4), box(brass, 5, false), inner);
    inner.add(box(stone, 6), box(leaves, 7));
    return { root, inner };
  };

  it('keeps every triangle where it was, in one mesh a material', () => {
    const was = corners(build().root, () => true);
    const { root } = build();
    bakeGroup(root);
    expect(corners(root, drawn)).toEqual(was);
    const names = root.children.filter((c) => (c as THREE.Mesh).isMesh && drawn(c as THREE.Mesh)).map((c) => ((c as THREE.Mesh).material as THREE.Material).name);
    expect(names.sort()).toEqual(['brass', 'cloth', 'glass', 'leaves', 'stone']);
  });

  it('casts the same shadows, from meshes only the sun sees', () => {
    const casts = (m: THREE.Mesh) => m.castShadow;
    const was = corners(build().root, casts);
    const { root } = build();
    bakeGroup(root);
    expect(corners(root, casts)).toEqual(was);
    const shadows = (root.children as THREE.Mesh[]).filter((m) => m.isMesh && !drawn(m));
    // One for what's solid, one for cloth (both of whose sides cast); leaves cast their own, with their holes.
    expect(shadows.map((m) => (m.material as THREE.Material).side).sort()).toEqual([THREE.FrontSide, THREE.DoubleSide].sort());
    for (const m of shadows) expect(m.layers.mask).toBe(1 << SHADOW_LAYER);
  });

  it('leaves what moves, or comes and goes, as it was', () => {
    const { root, inner } = build();
    const before = [...inner.children];
    bakeGroup(root, new Set([inner]));
    expect(inner.parent).toBe(root);
    expect(inner.children).toEqual(before);
  });

  it('can join only the shadows of something already baked', () => {
    const g = new THREE.Group();
    g.add(box(stone, 0), box(brass, 1), box(leaves, 2), box(glass, 3, false));
    const casts = (m: THREE.Mesh) => m.castShadow;
    const was = corners(g, casts);
    oneShadow(g);
    expect(corners(g, casts)).toEqual(was);
    expect((g.children as THREE.Mesh[]).filter(casts)).toHaveLength(2); // the leaves' own, and the rest's
  });
});

describe('asking for shaders ahead of time', () => {
  /** A renderer that only writes down what it's asked to build, and for where. */
  function rig(enabled = true) {
    const asked: Array<{ materials: THREE.Material[]; picture: boolean; fog: boolean; shadows: boolean }> = [];
    let target: THREE.WebGLRenderTarget | null = null;
    let ready = false;
    const read = vi.fn();
    const r = {
      info: { programs: [{ isReady: () => ready, getUniforms: read }] },
      shadowMap: { enabled },
      getRenderTarget: () => target,
      setRenderTarget: (t: THREE.WebGLRenderTarget | null) => void (target = t),
      compile: (root: THREE.Object3D, _camera: THREE.Camera, scene?: THREE.Scene) => {
        const materials: THREE.Material[] = [];
        root.traverse((o) => materials.push((o as THREE.Mesh).material as THREE.Material));
        asked.push({ materials, picture: target !== null, fog: !!scene?.fog, shadows: r.shadowMap.enabled });
      },
    };
    return { r: r as unknown as THREE.WebGLRenderer, asked, read, finish: () => (ready = true), target: () => target };
  }
  const camera = new THREE.PerspectiveCamera();
  const stage = () => {
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0, 0.01);
    const hidden = box(brass, 3);
    hidden.visible = false;
    scene.add(box(stone, 0), box(stone, 1), box(leaves, 2), hidden, box(glass, 4, false));
    return scene;
  };

  it('asks once for each material, hidden things too, for the picture or for the screen', () => {
    for (const picture of [true, false]) {
      const { r, asked, target } = rig(false);
      const scene = stage();
      void buildShaders(r, scene, camera, picture, [scene]);
      expect(asked).toHaveLength(1);
      expect(asked[0].materials.map((m) => m.name).sort()).toEqual(['brass', 'glass', 'leaves', 'stone']);
      expect(asked[0]).toMatchObject({ picture, fog: true });
      expect(target()).toBeNull(); // as it was
    }
  });

  it("asks for the shadow map's own shaders as the shadow map will use them, and puts everything back", () => {
    const { r, asked } = rig();
    const scene = stage();
    const fog = scene.fog;
    const before = scene.children.map((c) => (c as THREE.Mesh).material);
    void buildShaders(r, scene, camera, true, [scene]);
    expect(asked).toHaveLength(2);
    const depth = asked[1];
    expect(depth).toMatchObject({ picture: true, fog: false });
    expect(depth.materials.every((m) => (m as THREE.MeshDepthMaterial).isMeshDepthMaterial)).toBe(true);
    expect(depth.materials).toHaveLength(3); // stone, brass and leaves; the glass casts none
    expect(depth.materials.filter((m) => m.alphaTest > 0)).toHaveLength(1);
    expect(depth.materials.every((m) => m.side === THREE.BackSide)).toBe(true); // a solid wall's far side casts
    expect(scene.children.map((c) => (c as THREE.Mesh).material)).toEqual(before);
    expect(scene.fog).toBe(fog);
  });

  it('is done only when they are built', async () => {
    const { r, read, finish } = rig();
    const scene = stage();
    let done = false;
    const built = buildShaders(r, scene, camera, true, [scene]).then(() => (done = true));
    await new Promise((res) => setTimeout(res, 40));
    expect(done).toBe(false);
    expect(read).not.toHaveBeenCalled();
    finish();
    await built;
    expect(done).toBe(true);
    expect(read).toHaveBeenCalledTimes(1);
  });

  describe('during play', () => {
    afterEach(() => void vi.restoreAllMocks());

    /** A stage of thirty materials, half of them casting shadows, and a clock that each thing asked for moves on by `ms`. */
    function play(ms: number, enabled = true) {
      const it = rig(enabled);
      let clock = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => clock);
      const compile = it.r.compile.bind(it.r);
      it.r.compile = ((...a: Parameters<typeof compile>) => ((clock += ms), compile(...a))) as typeof compile;
      const scene = new THREE.Scene();
      for (let i = 0; i < 30; i++) scene.add(box(new THREE.MeshStandardMaterial({ name: `m${i}`, alphaTest: i / 100 }), i, i % 2 === 0));
      const lights = new THREE.Scene();
      lights.fog = new THREE.FogExp2(0, 0.01);
      it.finish();
      return { ...it, scene, lights, wait: (t: number) => (clock += t) };
    }
    const what = (a: { materials: THREE.Material[]; picture: boolean; fog: boolean; shadows: boolean }) => a.materials.map((m) => `${m.name || `${m.type} ${m.alphaTest}`} ${a.picture} ${a.fog} ${a.shadows}`);

    it('asks for the same things as in one go, a few a frame, with everything back as it was in between', async () => {
      const { r, asked, scene, lights, target } = play(3);
      const own = scene.children.map((c) => (c as THREE.Mesh).material);
      const fog = lights.fog;
      const frames: number[] = [];
      await buildShadersInPlay(r, lights, camera, true, true, [scene], null, async () => {
        frames.push(asked.length);
        expect([target(), r.shadowMap.enabled, lights.fog]).toEqual([null, true, fog]);
        expect(scene.children.map((c) => (c as THREE.Mesh).material)).toEqual(own);
      });
      // Two of 3 ms each are past the 4 ms a frame may take.
      const each = [...frames, asked.length].slice(1).map((n, i) => n - frames[i]);
      expect(Math.max(...each)).toBe(2);
      expect(each.reduce((a, b) => a + b, 0)).toBe(30 + 15);

      const inOneGo = play(3);
      void buildShaders(inOneGo.r, inOneGo.lights, camera, true, [inOneGo.scene]);
      expect(asked.flatMap(what).sort()).toEqual(inOneGo.asked.flatMap(what).sort());
    });

    it('asks for more a frame on a slow computer, up to half as long as its frames take', async () => {
      const { r, asked, scene, lights, wait } = play(10);
      const frames: number[] = [];
      await buildShadersInPlay(r, lights, camera, true, false, [scene], null, async () => {
        frames.push(asked.length);
        wait(120);
      });
      // 60 ms of each 120, and so in five frames what would have taken thirty.
      expect(frames).toEqual([0, 6, 12, 18, 24]);
      expect(asked).toHaveLength(30);
      // Back from another tab: not all of it at once.
      const away = play(10);
      let most = 0;
      let before = 0;
      await buildShadersInPlay(away.r, away.lights, camera, true, false, [away.scene], null, async () => {
        most = Math.max(most, away.asked.length - before);
        before = away.asked.length;
        away.wait(60_000);
      });
      expect(most).toBe(20);
    });

    it('asks for one thing a frame when each takes longer than that, and never for none', async () => {
      const { r, asked, scene, lights } = play(40);
      let frames = 0;
      await buildShadersInPlay(r, lights, camera, true, false, [scene], null, async () => void frames++);
      expect(asked).toHaveLength(30);
      expect(frames).toBe(30);
    });

    it('asks as the next preset will draw, while the shadows of this one stay on', async () => {
      // From medium to low: no shadow map, and straight to the screen.
      const { r, asked, scene, lights } = play(1);
      await buildShadersInPlay(r, lights, camera, false, false, [scene], null, async () => expect(r.shadowMap.enabled).toBe(true));
      expect(asked).toHaveLength(30);
      expect(asked.every((a) => !a.picture && !a.shadows && a.fog)).toBe(true);
      // And back: with them, though there are none now.
      const back = play(1, false);
      await buildShadersInPlay(back.r, back.lights, camera, true, true, [back.scene], null, async () => expect(back.r.shadowMap.enabled).toBe(false));
      expect(back.asked).toHaveLength(45);
      expect(back.asked.every((a) => a.picture && a.shadows)).toBe(true);
    });
  });
});

describe("gear's shaders", () => {
  it('are all among those built once the title is up, held and worn, whatever is forged or found', () => {
    /** What in a stuff decides its shader (workshop/core.js, MaterialBank.get). */
    const kind = (key: string): string => {
      const d = (DEFAULT_MATERIALS[key] ?? DEFAULT_MATERIALS.chapter_stone) as { tex?: string | null; bump?: number; flat?: boolean; double?: boolean; opacity?: number };
      return JSON.stringify({ picture: !!d.tex, bumps: !!(d.tex && d.bump), flat: !!d.flat, double: !!d.double, clear: (d.opacity ?? 1) < 1 });
    };
    const built = new Set(GEAR_STUFFS.map(kind));
    // The finish draws all of it with one material, but for what it leaves to the workshop's own.
    const used = new Set<string>();
    let finished = 0;
    // Every type there's a design of (a potion is only ever a picture).
    const types = new Set(Object.values(BLUEPRINTS).flatMap((b) => (b.look ? [b.look.type] : [])));
    expect(EQUIPMENT_TYPES.filter((t) => types.has(t.id as never)).length).toBe(types.size);
    for (const id of types)
      for (const r of RARITIES)
        for (let i = 0; i < 12; i++)
          for (const p of generateEquipment(id, { seed: `${id}-${i}`, rarity: r.id }).parts as RecipePart[]) {
            if (stuffOf(p)) finished++;
            else if (p.mat) used.add(p.mat);
          }
    expect(finished).toBeGreaterThan(5000);
    expect(used.size).toBeGreaterThan(0);
    expect([...used].filter((m) => !built.has(kind(m)))).toEqual([]);
    const scraps = gearScraps();
    for (const worn of [false, true]) {
      const some = scraps.filter((s) => !!(s as THREE.SkinnedMesh).isSkinnedMesh === worn);
      // Its own material, that from both sides (pauldrons), what's left to the workshop's, and the lightning in a held weapon.
      expect(some.slice(0, 2).map((s) => s.material)).toEqual([gearMaterial(), gearMaterial(true)]);
      expect(some.slice(2).map((s) => (s.material as THREE.Material).name)).toEqual([...GEAR_STUFFS, ...(worn ? [] : ['storm-arc-weapon'])]);
    }
  });
});
