/**
 * The title screen and its opening (title screen, 5 Dec 2026): the stage (ui/TitleStage.ts), the opening's timing
 * (ui/titleOpening.ts) and the camera's crane over Emberhold (titleCamera.ts). Game.ts shows the title through
 * `screen()`, calls `update()` every frame the title is up, and `played()` once the player goes into the world.
 */
import type * as THREE from 'three';
import { terrainHeight } from '@alloy/world';
import { TitleStage } from '../ui/TitleStage';
import { TITLE_SEEN_KEY, TitleOpening, openingKind, type OpeningKind } from '../ui/titleOpening';
import { TITLE_PATH, titleShot, titleShotStart } from './titleCamera';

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
    const s = titleShot(this.camT, terrainHeight, TITLE_PATH, this.still);
    camera.position.set(s.pos.x, s.pos.y, s.pos.z);
    camera.lookAt(s.look.x, s.look.y, s.look.z);
  }

  /** The player went into the world: settle the title for good, and give the camera back. */
  played(): void {
    if (this.wasPlayed) return;
    this.wasPlayed = true;
    this.stopListening();
    this.opening = new TitleOpening('none');
    this.stage.apply();
    if (this.camera) {
      this.camera.fov = this.gameFov;
      this.camera.updateProjectionMatrix();
    }
  }
}
