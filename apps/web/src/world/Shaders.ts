/**
 * Building shaders ahead of time, side by side (docs/perf/2026-12-13-loading-and-frame-rate.md).
 *
 * three.js builds a shader the first time something is drawn with it, and waits for it there. One after another, sixty
 * of them took more than half the time to the title screen. Asked for all at once, the browser builds them on several
 * threads, in about a fifth of the time. So everything the scene can need is asked for here, and nothing is drawn with
 * it until it's done.
 *
 * A shader belongs to where it's drawn, not only to its material: into the post-processing's picture it has no tone
 * mapping, straight to the screen it has, and the shadow map has one of its own. Asking for the wrong one builds one
 * that nobody uses. So each is asked for as it will be drawn:
 * - the scene, into the post-processing's first picture (to the screen on low, which has no post-processing);
 * - what casts shadows, with the depth materials the shadow map gives it;
 * - the post-processing's own passes.
 */
import * as THREE from 'three';
import type { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { Post } from './workshop/fx.js';

/** Build the shaders of things that aren't in the scene yet, so they can be drawn as soon as they are (models that load late). */
export type Prepare = (what: THREE.Object3D[]) => Promise<void>;

type Drawn = THREE.Mesh<THREE.BufferGeometry, THREE.Material | THREE.Material[]>;

/** Stands for several objects without taking them from their parents: three only walks over what it compiles. */
class These extends THREE.Object3D {
  constructor(private readonly list: THREE.Object3D[]) {
    super();
  }
  override traverse(f: (o: THREE.Object3D) => void): void {
    for (const o of this.list) f(o);
  }
  /** Walked only to look for lights, and those come from the scene. */
  override traverseVisible(): void {}
}

/** What besides its material decides an object's shader: how it's drawn, and what its geometry carries. */
function kindOf(o: Drawn): number {
  const g = o.geometry;
  const a = g.attributes;
  const im = o as unknown as THREE.InstancedMesh;
  let k = im.isInstancedMesh ? (im.instanceColor ? 3 : 1) : 0;
  if ((o as unknown as THREE.SkinnedMesh).isSkinnedMesh) k |= 4;
  if (a.tangent) k |= 8;
  if (a.normal) k |= 16;
  if (a.uv) k |= 32;
  if (a.color?.itemSize === 4) k |= 64;
  const morph = g.morphAttributes.position ?? g.morphAttributes.normal;
  return k | ((morph?.length ?? 0) << 8);
}

/** Does it reflect a picture of a room (gear: WorkshopModels.ts gearBank)? */
const reflects = (o: Drawn): number => ((Array.isArray(o.material) ? o.material : [o.material]).some((m) => (m as THREE.MeshStandardMaterial).envMap) ? 1 : 0);

/**
 * One object for each material and way it's drawn: thousands of things share a few hundred. What reflects comes first:
 * three prepares the reflections when the first of them is asked for, and waits for three small shaders of its own, which
 * behind all the others took most of a second.
 */
function oneOfEach(roots: THREE.Object3D[], wanted: (o: Drawn) => boolean = () => true): Drawn[] {
  const seen = new Map<THREE.Material, Set<number>>();
  const out: Drawn[] = [];
  const look = (x: THREE.Object3D) => {
    const o = x as Drawn;
    if (!o.material || !o.geometry || !wanted(o)) return;
    const kind = kindOf(o);
    let fresh = false;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      let kinds = seen.get(m);
      if (!kinds) seen.set(m, (kinds = new Set()));
      if (kinds.has(kind)) continue;
      kinds.add(kind);
      fresh = true;
    }
    if (fresh) out.push(o);
  };
  for (const r of roots) r.traverse(look);
  return out.sort((a, b) => reflects(b) - reflects(a));
}

const SHADOW_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide } as const;

/** The depth materials asked for so far, by what tells their shaders apart. Kept: a shader is freed with its last material. */
const depths = new Map<string, THREE.MeshDepthMaterial>();
/** The material the shadow map draws this one's shadow with (three's WebGLShadowMap, getDepthMaterial). */
function depthOf(m: THREE.Material): THREE.MeshDepthMaterial {
  const s = m as THREE.MeshStandardMaterial;
  const side = s.shadowSide ?? SHADOW_SIDE[s.side];
  const key = `${side}|${s.map ? s.map.channel : '-'}|${s.alphaMap ? s.alphaMap.channel : '-'}|${s.alphaTest > 0}`;
  let d = depths.get(key);
  if (!d) depths.set(key, (d = new THREE.MeshDepthMaterial({ side, map: s.map ?? null, alphaMap: s.alphaMap ?? null, alphaTest: s.alphaTest })));
  return d;
}

/** The post-processing's own materials, and whether each draws to the screen (the last one does). */
function passes(post: Post): Array<[THREE.Material, boolean]> {
  const { bloom } = post;
  const out: Array<[THREE.Material, boolean]> = [bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial].map((m) => [m, false]);
  const output = post.composer.passes.find((p) => (p as OutputPass).isOutputPass) as OutputPass | undefined;
  if (output) {
    // It writes its own settings into its material only when it first draws: the game's are always these.
    const m = output.material.clone();
    m.defines = { SRGB_TRANSFER: '', ACES_FILMIC_TONE_MAPPING: '' };
    out.push([m, false]);
  }
  out.push([post.grade.material, true]);
  return out;
}

/** Stands for every picture that isn't the screen: what's drawn into one has no tone mapping (the shadow map is one). */
const PICTURE = new THREE.WebGLRenderTarget(1, 1);

/** Shaders three has made. `isReady` (three's own, not in its types) asks the browser without waiting. */
type Built = { isReady?: () => boolean | null; getUniforms: () => unknown };

/**
 * Resolves once every shader asked for so far is built. A browser that can't say (no KHR_parallel_shader_compile) counts
 * as done, and after `most` milliseconds we stop waiting: the first frame then waits for what's left, as it used to.
 */
function built(renderer: THREE.WebGLRenderer, most = 30_000): Promise<void> {
  const left = new Set<Built>((renderer.info.programs ?? []) as unknown as Built[]);
  const until = performance.now() + most;
  return new Promise((done) => {
    const look = () => {
      for (const p of left) {
        if (p.isReady?.() === false) continue;
        // Read what it takes now: at its first draw this would wait for everything handed over before it.
        p.getUniforms();
        left.delete(p);
      }
      if (left.size === 0 || performance.now() > until) done();
      else setTimeout(look, 8);
    };
    look();
  });
}

/**
 * Ask for the shaders three prepares a room's reflections with (its PMREMGenerator). It makes them only when it needs
 * them, and then waits for each: a third of a second. Asked for at the very start, they're built while the world is.
 * Which they are is found by letting a generator loose on a renderer that only takes notes of what it would draw.
 */
export function askForReflections(renderer: THREE.WebGLRenderer, room: THREE.Texture): void {
  const before = renderer.getRenderTarget();
  const drawn = new Map<THREE.ShaderMaterial, THREE.BufferGeometry>();
  const notes = Object.create(renderer, { render: { value: (o: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>) => void drawn.set(o.material, o.geometry) } }) as THREE.WebGLRenderer;
  const generator = new THREE.PMREMGenerator(notes);
  generator.fromEquirectangular(room).dispose();
  // Copies, which are never disposed of: a shader is freed with its last material, before the real ones could ask.
  const copies = [...drawn].map(([m, shape]) => {
    for (const u of Object.values(m.uniforms)) if ((u.value as THREE.Texture | null)?.isTexture) u.value = null;
    return new THREE.Mesh(shape.clone(), m.clone());
  });
  generator.dispose();
  renderer.setRenderTarget(PICTURE);
  renderer.compile(new These(copies), new THREE.PerspectiveCamera());
  renderer.setRenderTarget(before);
}

const PICTURES = ['map', 'alphaMap', 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'emissiveMap'] as const;

/** Send the pictures of what's in the scene to the graphics card (while its shaders are being built, there's time). */
export function uploadPictures(renderer: THREE.WebGLRenderer, root: THREE.Object3D): void {
  const seen = new Set<THREE.Texture>();
  root.traverse((o) => {
    const ms = (o as THREE.Mesh).material;
    for (const m of ms ? (Array.isArray(ms) ? ms : [ms]) : [])
      for (const k of PICTURES) {
        const t = (m as unknown as Record<string, THREE.Texture | null | undefined>)[k];
        if (t && !seen.has(t)) seen.add(t);
      }
  });
  for (const t of seen) renderer.initTexture(t);
}

/** Things to ask for, and how: `ask` sets the renderer up as it will draw them, asks for some, and puts everything back. */
interface Batch {
  things: THREE.Object3D[];
  ask: (some: THREE.Object3D[]) => void;
}

/** All that has to be asked for (see buildShaders). `shadows`: the shadow map's own shaders too. */
function batches(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, picture: boolean, shadows: boolean, what: THREE.Object3D[], post: Post | null): Batch[] {
  const compile = (some: THREE.Object3D[], toPicture: boolean, lit?: THREE.Scene): void => {
    const before = renderer.getRenderTarget();
    const { enabled } = renderer.shadowMap;
    renderer.shadowMap.enabled = shadows;
    renderer.setRenderTarget(toPicture ? PICTURE : null);
    renderer.compile(new These(some), camera, lit);
    renderer.setRenderTarget(before);
    renderer.shadowMap.enabled = enabled;
  };
  const out: Batch[] = [{ things: oneOfEach(what, (o) => o.layers.test(camera.layers)), ask: (some) => compile(some, picture, scene) }];
  if (shadows)
    out.push({
      things: oneOfEach(what, (o) => o.castShadow && o.isMesh),
      // The shadow map draws with its own materials, and without fog.
      ask: (some) => {
        const casters = some as Drawn[];
        const own = casters.map((o) => o.material);
        const fog = scene.fog;
        scene.fog = null;
        for (const o of casters) o.material = Array.isArray(o.material) ? o.material.map(depthOf) : depthOf(o.material);
        compile(casters, true, scene);
        casters.forEach((o, i) => (o.material = own[i]));
        scene.fog = fog;
      },
    });
  if (post) {
    const quad = new THREE.BufferGeometry();
    quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
    quad.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
    const all = passes(post);
    for (const toScreen of [false, true]) out.push({ things: all.filter(([, s]) => s === toScreen).map(([m]) => new THREE.Mesh(quad, m)), ask: (some) => compile(some, !toScreen) });
  }
  return out;
}

/**
 * Ask for every shader `what` needs, hidden things included, and resolve when they're built. They're built for the lights
 * and fog of `scene`, which `what` needn't be in (yet). `picture`: they're drawn into the post-processing's picture, not
 * straight to the screen. `post`: ask for its own passes too.
 */
export function buildShaders(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, picture: boolean, what: THREE.Object3D[], post: Post | null = null): Promise<void> {
  for (const b of batches(renderer, scene, camera, picture, renderer.shadowMap.enabled, what, post)) b.ask(b.things);
  return built(renderer);
}

/**
 * How long a frame of play may go on asking: half as long as the game's own frames take, so that a slow computer isn't kept
 * waiting the longest for its simpler picture, and at least and at most this (ms). One thing is always asked for.
 */
const ASK_LEAST = 4;
const ASK_MOST = 200;
const nextFrame = (): Promise<void> => new Promise((go) => requestAnimationFrame(() => go()));

/**
 * The same while the game is played, for the `shadows` it will have: a few things a frame, as asking is work too. Another
 * preset is some 1,800 things and 60 new shaders. All at once, they held the game up for a quarter of a second at best, and
 * over a second on a busy computer (docs/perf/2026-12-13-loading-and-frame-rate.md, section 5).
 */
export async function buildShadersInPlay(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, picture: boolean, shadows: boolean, what: THREE.Object3D[], post: Post | null = null, frame = nextFrame): Promise<void> {
  let stopped = performance.now();
  for (const { things, ask } of batches(renderer, scene, camera, picture, shadows, what, post))
    for (let i = 0; i < things.length; ) {
      await frame();
      const now = performance.now();
      const until = now + Math.min(ASK_MOST, Math.max(ASK_LEAST, (now - stopped) / 2));
      do ask([things[i++]]);
      while (i < things.length && performance.now() < until);
      stopped = performance.now();
    }
  return built(renderer);
}
