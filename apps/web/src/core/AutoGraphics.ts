/**
 * Automatic graphics: on a computer that can't keep up, the picture gets simpler by itself, a step at a time, until it
 * can. Only while the player hasn't picked a preset themselves (Game.ts keeps that with the settings).
 *
 * The rule: when the frame rate has stayed under 45 for four seconds of play, take the next step and give it three
 * seconds to settle. First fewer pixels, which barely shows, then the low preset. A step has to earn its keep:
 * - if fewer pixels didn't help, it isn't the pixels: they come back, and the preset is next;
 * - if nothing changed the frame rate at all, something else sets the pace (a browser saving the battery runs everything
 *   at 30), so the full picture comes back for good.
 * Only rates from one slow stretch are compared: the next place may be twice as heavy.
 */
export type Preset = 'low' | 'medium' | 'high';

export interface GraphicsStep {
  preset: Preset;
  /** The picture's width and height, as a share of what the preset draws. */
  scale: number;
}

export const AUTO_STEPS: readonly GraphicsStep[] = [
  { preset: 'medium', scale: 1 },
  { preset: 'medium', scale: 0.85 },
  { preset: 'medium', scale: 0.7 },
  { preset: 'low', scale: 1 },
];
const LAST = AUTO_STEPS.length - 1;

/** Frames a second it should keep. */
export const KEEP_FPS = 45;
/** Seconds in a row under that before a step, and seconds after one before judging again. */
export const SLOW_FOR = 4;
export const SETTLE_FOR = 3;
/** How much faster it must run after a step for the step to have helped, and how close two rates are the same one. */
const HELPED = 1.08;
const SAME = 0.05;
/** What's remembered in place of a step when nothing helps. */
export const GIVEN_UP = -1;

export class AutoGraphics {
  private at: number;
  /** Nothing helps here: leave the picture alone. */
  private givenUp = false;
  private settling = SETTLE_FOR;
  /** This second of play so far, and the slow ones in a row before it (their frame rates). */
  private time = 0;
  private frames = 0;
  private slow: number[] = [];
  /** In this slow stretch: the frame rate with the full picture, before the last step, and whether they're all the same. */
  private fullRate = 0;
  private rateBefore = 0;
  private unmoved = false;

  /** `start`: the `index` it had before (the same day: see Game.ts). */
  constructor(start = 0) {
    this.givenUp = start === GIVEN_UP;
    this.at = Math.min(LAST, Math.max(0, Math.floor(start) || 0));
  }

  get step(): GraphicsStep {
    return AUTO_STEPS[this.at];
  }

  /** Which step that is, or GIVEN_UP. */
  get index(): number {
    return this.givenUp ? GIVEN_UP : this.at;
  }

  /** Not being played (a menu, another tab, a new preset's shaders): what was counted so far says nothing. */
  pause(): void {
    this.time = this.frames = 0;
    this.slow = [];
  }

  /** A frame of play, `seconds` after the one before. The step to change to, when it's time for one. */
  frame(seconds: number): GraphicsStep | null {
    if (this.givenUp) return null;
    // The tab was away.
    if (seconds > 1) {
      this.pause();
      return null;
    }
    if (this.settling > 0) {
      this.settling -= seconds;
      return null;
    }
    this.time += seconds;
    this.frames++;
    if (this.time < 1) return null;
    const rate = this.frames / this.time;
    this.time = this.frames = 0;
    if (rate >= KEEP_FPS) {
      this.slow = [];
      this.fullRate = this.rateBefore = 0;
      this.unmoved = false;
      return null;
    }
    this.slow.push(rate);
    return this.slow.length < SLOW_FOR ? null : this.next(this.slow.reduce((a, b) => a + b, 0) / this.slow.length);
  }

  private next(rate: number): GraphicsStep | null {
    this.slow = [];
    if (this.at === 0) {
      this.fullRate = rate;
      this.unmoved = true;
    } else if (Math.abs(rate - this.fullRate) > this.fullRate * SAME) this.unmoved = false;
    if (this.at === LAST) {
      if (!this.unmoved) return null;
      this.givenUp = true;
      return this.go(0, rate);
    }
    const helped = this.at === 0 || this.rateBefore === 0 || rate >= this.rateBefore * HELPED;
    return this.go(helped ? this.at + 1 : LAST, rate);
  }

  private go(to: number, rate: number): GraphicsStep {
    this.at = to;
    this.rateBefore = rate;
    this.settling = SETTLE_FOR;
    return this.step;
  }
}

/** The line under the settings that says what the graphics are doing by themselves. */
export function graphicsNote(picked: boolean, { step, index }: AutoGraphics): string {
  if (picked) return 'You picked this graphics preset, so it stays. Changes apply right away.';
  if (index === GIVEN_UP) return 'Automatic graphics: the full picture, as simpler ones ran no faster.';
  const keep = 'Pick a preset to keep it.';
  if (step.preset === 'low') return `Automatic graphics: low, as the frame rate stayed under ${KEEP_FPS}. ${keep}`;
  if (step.scale < 1) return `Automatic graphics: ${Math.round(step.scale * 100)}% size, as the frame rate stayed under ${KEEP_FPS}. ${keep}`;
  return `Automatic graphics: simpler if the frame rate stays under ${KEEP_FPS}. ${keep}`;
}
