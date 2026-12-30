/**
 * What polished gear mirrors: a live picture of the world round the player (docs/gear-finish.md, "The mirror").
 *
 * Six small views (ahead, behind, left, right, up and down) make one picture of everything there is to see from where the
 * player stands. One view is drawn at a time, every other frame at most, after the frame's own picture, so the sun's
 * shadows and everything's place are already worked out. Gear is drawn with the last two pictures, the older fading into
 * the newer, so nothing jumps as the player walks. While they stand still a new one is made only now and then.
 *
 * It costs nothing when nothing shines: gear says when something polished was drawn (`GEAR_SEEN`), and without
 * that no picture is made. What's too small or too dear to be worth it isn't in it: grass, shrubs, far trees, sparks,
 * people, their gear. Whatever is, is on a layer of its own (`showInMirrors`), lamps included: with other lamps every
 * shader would be rebuilt.
 */
import * as THREE from 'three';
import { GEAR_SEEN, GEAR_WORLD } from '../entities/finish/GearMaterial';

/** The layer of what shows in polished gear. */
export const MIRROR_LAYER = 2;

/** Let `root` and what's under it show in mirrors: solid things, and the lamps that light them. */
export function showInMirrors(root: THREE.Object3D): void {
  root.traverse((o) => {
    // What only casts a shadow (Bake.ts) stays unseen.
    if (((o as THREE.Mesh).isMesh && o.layers.isEnabled(0)) || (o as THREE.Light).isLight) o.layers.enable(MIRROR_LAYER);
  });
}

/** The flames as mirrors see them: a plain glowing tongue for each. The real ones are a hundred see-through sheets apiece. */
export function mirrorFires(fires: ReadonlyArray<{ at: THREE.Vector3; scale: number }>): THREE.InstancedMesh {
  const outline = [[0, 0], [0.42, 0.22], [0.5, 0.6], [0.36, 1.15], [0.16, 1.8], [0, 2.5]].map(([x, y]) => new THREE.Vector2(x, y));
  const tongues = new THREE.InstancedMesh(new THREE.LatheGeometry(outline, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 3.3, 0.7), fog: false }), fires.length);
  const m = new THREE.Matrix4();
  fires.forEach((f, i) => tongues.setMatrixAt(i, m.makeScale(f.scale, f.scale, f.scale).setPosition(f.at)));
  tongues.name = 'mirror-fires';
  tongues.layers.set(MIRROR_LAYER);
  tongues.computeBoundingSphere();
  return tongues;
}

/** How far the player walks before the picture is out of date (m), and how old it gets while they stand (s). */
const WALKED = 0.4;
const STALE = 2;
/** The most views drawn a second (six make a picture), and how fast the older picture gives way to the newer (a second). */
const PACE = 24;
const FADE = 4;
/** How long after the last polished thing was drawn it goes on being kept up (frames). */
const PATIENCE = 30;
/** Trees farther off than this (m) are a few pixels, and thousands of triangles. */
const TREES = 55;

export interface MirrorPlace {
  /** The middle of the picture: about the player's chest. */
  at: THREE.Vector3;
  /** How far below it the ground is, and how far off the things round it are, more or less (m). */
  floor: number;
  reach: number;
}

export class WorldMirror {
  private readonly cubes: THREE.WebGLCubeRenderTarget[];
  private readonly places: MirrorPlace[];
  private readonly eyes: THREE.CubeCamera;
  /** The one being drawn, and which of its sides is next. */
  private drawing = 0;
  private side = 0;
  /** The newest whole one, and the one before it (-1: none yet). */
  private now = -1;
  private was = -1;
  private fade = 1;
  private made = -Infinity;
  private idle = PATIENCE;
  private frames = 0;
  private last = 0;
  private drawn = -Infinity;
  /** What shows only from nearby. */
  trees: readonly THREE.InstancedMesh[] = [];

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    readonly size: number,
    far: number,
  ) {
    this.cubes = [0, 1, 2].map(() => {
      const t = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
      t.texture.name = 'world_mirror';
      return t;
    });
    this.places = this.cubes.map(() => ({ at: new THREE.Vector3(), floor: 1, reach: 10 }));
    this.eyes = new THREE.CubeCamera(0.12, far, this.cubes[0]);
    this.eyes.coordinateSystem = renderer.coordinateSystem;
    this.eyes.updateCoordinateSystem();
    this.eyes.layers.set(MIRROR_LAYER);
  }

  /** Lend the picture to the gear that's drawn next. */
  lend(): void {
    if (this.now < 0) return;
    const m = GEAR_WORLD;
    const a = this.places[this.now];
    const b = this.places[this.was < 0 ? this.now : this.was];
    m.gearWorld.value = this.cubes[this.now].texture;
    m.gearWorldWas.value = this.cubes[this.was < 0 ? this.now : this.was].texture;
    m.gearWorldAt.value.set(a.at.x, a.at.y, a.at.z, a.floor);
    m.gearWorldWasAt.value.set(b.at.x, b.at.y, b.at.z, b.floor);
    m.gearWorldHow.value.set(this.size, this.fade, a.reach, b.reach);
  }

  /** Take it back: the menus' own little scenes can't see this renderer's pictures. */
  static takeBack(): void {
    GEAR_WORLD.gearWorld.value = GEAR_WORLD.gearWorldWas.value = null;
    GEAR_WORLD.gearWorldHow.value.set(0, 1, 1, 1);
  }

  /** After the frame's own picture: the next side of the next one, if there's any call for it. `time` in seconds. */
  keepUp(place: MirrorPlace, time: number): void {
    this.fade = Math.min(1, this.fade + Math.min(0.1, Math.max(0, time - this.last)) * FADE);
    this.last = time;
    this.idle = GEAR_SEEN.polished ? 0 : this.idle + 1;
    if (this.idle > PATIENCE) {
      // Nothing polished in sight. When there is again, it starts afresh.
      this.side = 0;
      return;
    }
    // (The first is wanted soon: something polished has just come into sight, and shows a painted room until it's done.)
    if (this.now >= 0 && (this.frames++ % 2 || Math.abs(time - this.drawn) < 1 / PACE)) return;
    if (this.side === 0) {
      const last = this.now < 0 ? null : this.places[this.now];
      if (last && last.at.distanceTo(place.at) < WALKED && time - this.made < STALE) return;
      this.drawing = [0, 1, 2].find((i) => i !== this.now && i !== this.was)!;
      const p = this.places[this.drawing];
      p.at.copy(place.at);
      p.floor = place.floor;
      p.reach = place.reach;
      this.eyes.position.copy(place.at);
      this.eyes.updateMatrixWorld();
      for (const t of this.trees) {
        const s = t.boundingSphere!;
        if (Math.hypot(s.center.x - place.at.x, s.center.z - place.at.z) - s.radius < TREES) t.layers.enable(MIRROR_LAYER);
        else t.layers.disable(MIRROR_LAYER);
      }
    }
    this.drawn = time;
    this.draw();
    if (this.side === 0) this.made = time;
  }

  private draw(): void {
    const r = this.renderer;
    const cube = this.cubes[this.drawing];
    const target = r.getRenderTarget();
    const side = r.getActiveCubeFace();
    const level = r.getActiveMipmapLevel();
    const shadows = r.shadowMap.autoUpdate;
    const places = this.scene.matrixWorldAutoUpdate;
    // The sun's shadows were drawn for this frame, and everything stands where it stood.
    r.shadowMap.autoUpdate = false;
    this.scene.matrixWorldAutoUpdate = false;
    cube.texture.mipmapsAutoUpdate = this.side === 5;
    r.setRenderTarget(cube, this.side);
    r.render(this.scene, this.eyes.children[this.side] as THREE.PerspectiveCamera);
    r.setRenderTarget(target, side, level);
    this.scene.matrixWorldAutoUpdate = places;
    r.shadowMap.autoUpdate = shadows;
    this.side = (this.side + 1) % 6;
    if (this.side !== 0) return;
    this.was = this.now;
    this.now = this.drawing;
    this.fade = this.was < 0 ? 1 : 0;
  }

  dispose(): void {
    for (const c of this.cubes) c.dispose();
  }
}
