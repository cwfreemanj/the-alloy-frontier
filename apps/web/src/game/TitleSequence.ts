/**
 * The title screen and its opening (title screen, 5 Dec 2026): the stage (ui/TitleStage.ts), the opening's timing
 * (ui/titleOpening.ts) and the camera's crane over Emberhold (titleCamera.ts). Game.ts shows the title through
 * `screen()`, calls `update()` every frame the title is up, and `played()` once the player goes into the world.
 */
import type * as THREE from 'three';
import { PATH, terrainHeight, type Collider, type ColliderWorld } from '@alloy/world';
import { TitleStage } from '../ui/TitleStage';
import { SETTLED, TITLE_SEEN_KEY, TitleOpening, openingKind, type OpeningKind } from '../ui/titleOpening';
import { TITLE_PATH, TITLE_TOUR, titleShotStart, titleTourShot, type Trail } from './titleCamera';

/** Is (x, z) within `pad` of a collider's footprint? */
function within(c: Collider, x: number, z: number, pad: number): boolean {
  if (c.type === 'circle') return Math.hypot(x - c.x, z - c.z) < c.r + pad;
  if (c.type === 'box') return x > c.minX - pad && x < c.maxX + pad && z > c.minZ - pad && z < c.maxZ + pad;
  const ox = x - c.x;
  const oz = z - c.z;
  return Math.abs(c.cos * ox - c.sin * oz) < c.hw + pad && Math.abs(c.sin * ox + c.cos * oz) < c.hd + pad;
}

/** The trail the tour flies (the same path as the workshop's "Fly the trail"). */
const TRAIL: Trail = (() => {
  const segs = PATH.slice(1).map((b, i) => {
    const a = PATH[i];
    return { a, b, L: Math.hypot(b.x - a.x, b.z - a.z) };
  });
  const length = segs.reduce((n, sg) => n + sg.L, 0);
  return {
    length,
    at(s: number) {
      let acc = 0;
      for (let i = 0; i < segs.length; i++) {
        const { a, b, L } = segs[i];
        if (acc + L >= s || i === segs.length - 1) {
          const u = Math.max(0, Math.min(1, (s - acc) / L));
          return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, tx: (b.x - a.x) / L, tz: (b.z - a.z) / L };
        }
        acc += L;
      }
      return { x: 0, z: 0, tx: 0, tz: 1 };
    },
  };
})();

/** A longer lens than the game's 60°, for the title's shots. */
const TITLE_FOV = 46;

function chooseKind(): OpeningKind {
  const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let seen = false;
  try {
    seen = localStorage.getItem(TITLE_SEEN_KEY) === '1';
    localStorage.setItem(TITLE_SEEN_KEY, '1');
  } catch {
    /* storage unavailable: the full opening every time */
  }
  // Automated browsers (the browser tests) get the short one: they aren't watching.
  return openingKind({ reducedMotion, seen, automated: navigator.webdriver === true });
}

export class TitleSequence {
  private readonly stage = new TitleStage();
  private opening: TitleOpening;
  private camT: number;
  private readonly still: boolean;
  /** The player has been in the world: the title no longer flies the camera (they may be anywhere by now). */
  private wasPlayed = false;
  private camera: THREE.PerspectiveCamera | null = null;
  private gameFov = 60;
  private lastNow: number | null = null;
  private lastVeil = 0;
  /** The world's colliders (Game sets them): the flight rises over the buildings and walls by the trail. */
  colliders: ColliderWorld | null = null;
  /** The ground under the flight, with what stands on it: not slim things (trunks, posts), which it passes. */
  private readonly flyGround = (x: number, z: number): number => {
    const g = terrainHeight(x, z);
    let h = g;
    for (const c of this.colliders?.near(x, z, 3) ?? []) {
      if (c.type === 'circle' && c.r < 1) continue;
      if (!within(c, x, z, 3)) continue;
      if (c.top > h && c.top < g + 30 && (c.bottom === undefined || c.bottom < g + 6)) h = c.top;
    }
    return h;
  };
  /** Where the camera is over the ground, while the title flies it (the world shows what's near it); null after. */
  focus: { x: number; y: number; z: number } | null = null;

  constructor(kind: OpeningKind = chooseKind()) {
    this.opening = new TitleOpening(kind);
    this.still = kind === 'still';
    this.camT = titleShotStart(kind);
    if (!this.opening.done) {
      window.addEventListener('keydown', this.skip, true);
      window.addEventListener('pointerdown', this.skip, true);
    }
    this.stage.apply(this.opening.look());
  }

  /** The title screen around this set of choices (it's the same screen each time, so the opening carries on). */
  screen(choices: HTMLElement): HTMLElement {
    return this.stage.frame(choices);
  }

  /** Any key or click skips the opening. */
  private readonly skip = (): void => {
    this.opening.skip();
    this.stopListening();
  };

  private stopListening(): void {
    window.removeEventListener('keydown', this.skip, true);
    window.removeEventListener('pointerdown', this.skip, true);
  }

  /**
   * Every frame the title is up: play the opening, and (before the first play) move the camera. It keeps to the clock
   * (not the game's step, which slows down below 20 fps), skipping no more than a quarter second at a hitch.
   */
  update(camera: THREE.PerspectiveCamera, now = performance.now()): void {
    const dt = this.lastNow === null ? 0 : Math.min(0.25, Math.max(0, (now - this.lastNow) / 1000));
    this.lastNow = now;
    if (!this.opening.done) {
      this.opening.step(dt);
      this.stage.apply(this.opening.look());
      if (this.opening.done) this.stopListening();
    }
    if (this.wasPlayed) return;
    if (!this.camera) {
      this.camera = camera;
      this.gameFov = camera.fov;
      camera.fov = TITLE_FOV;
      camera.updateProjectionMatrix();
    }
    this.camT += dt;
    const { shot: s, veil } = titleTourShot(this.camT, terrainHeight, TRAIL, TITLE_PATH, TITLE_TOUR, this.still, this.flyGround);
    camera.position.set(s.pos.x, s.pos.y, s.pos.z);
    camera.lookAt(s.look.x, s.look.y, s.look.z);
    this.focus = { x: s.pos.x, y: 0, z: s.pos.z };
    // The dip to black at the trail's end (once the opening is done: it has its own black).
    if (this.opening.done && (veil > 0 || this.lastVeil > 0)) this.stage.apply({ ...SETTLED, veil });
    this.lastVeil = veil;
  }

  /** The player went into the world: settle the title for good, and give the camera back. */
  played(): void {
    if (this.wasPlayed) return;
    this.wasPlayed = true;
    this.focus = null;
    this.stopListening();
    this.opening = new TitleOpening('none');
    this.stage.apply();
    if (this.camera) {
      this.camera.fov = this.gameFov;
      this.camera.updateProjectionMatrix();
    }
  }
}
