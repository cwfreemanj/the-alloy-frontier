/**
 * The title screen's opening (title screen, 5 Dec 2026), as plain numbers so it can be tested: from black, the world
 * fades in under a slow camera move, the title rises in, lifts to its place, and the account and guest choices appear.
 *
 * - `full`: the first time in this browser (about 6 seconds).
 * - `short`: every time after that, and in automated browsers (about 1.3 seconds).
 * - `still`: reduced motion (prefers-reduced-motion): a plain fade, nothing moves.
 * - `none`: the title shown again after playing (signed out, or sent back to it): no opening.
 *
 * Any key or click skips: everything eases to its place in SKIP_S.
 */

export type OpeningKind = 'full' | 'short' | 'still' | 'none';

/** Set once the opening has played in this browser; after that it's the short one. */
export const TITLE_SEEN_KEY = 'alloy-frontier.title-seen.v1';

/** How long a skip takes to settle (s). */
export const SKIP_S = 0.4;

export interface OpeningLook {
  /** Black over the world: 1 = all black. */
  veil: number;
  /** The letterbox bars at the top and bottom: 1 = in, 0 = gone. */
  bars: number;
  /** The title word's opacity. */
  word: number;
  /** How far below its place the word still is (px). */
  rise: number;
  /** Extra letter spacing on the word (em), closing up as it rises. */
  spread: number;
  /** 0 = the title centred on the screen, 1 = in its place beside the choices. */
  lift: number;
  /** The line under the word ("The First Forge" and the rule). */
  tagline: number;
  /** The account and guest choices. */
  choices: number;
  /** The "any key" hint. */
  hint: number;
  /** The choices take clicks and keys (not while they're still appearing, so a skipping click can't land on one). */
  live: boolean;
}

/** Where everything ends up. */
export const SETTLED: Readonly<OpeningLook> = { veil: 0, bars: 0, word: 1, rise: 0, spread: 0, lift: 1, tagline: 1, choices: 1, hint: 0, live: true };

/** How long each opening runs before it has settled (s). */
export const OPENING_LENGTH: Record<OpeningKind, number> = { full: 6.2, short: 1.4, still: 1.0, none: 0 };

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
/** 0 before a, 1 after b, eased between. */
const span = (t: number, a: number, b: number, ease: (u: number) => number = smooth): number => ease(clamp01((t - a) / (b - a)));
const smooth = (u: number): number => u * u * (3 - 2 * u);
const out = (u: number): number => 1 - (1 - u) ** 3;
const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;

/** How the title looks `t` seconds into an opening. */
export function openingLook(kind: OpeningKind, t: number): OpeningLook {
  if (kind === 'none' || t >= OPENING_LENGTH[kind]) return { ...SETTLED };
  if (kind === 'still') {
    // Reduced motion: a plain fade, with everything already in its place.
    const f = span(t, 0, 0.9);
    return { ...SETTLED, veil: 1 - f, word: f, tagline: f, choices: f, live: t >= 0.3 };
  }
  if (kind === 'short') {
    const word = span(t, 0.15, 0.9);
    return {
      veil: 1 - span(t, 0, 1.0),
      bars: 0,
      word,
      rise: lerp(14, 0, span(t, 0.15, 1.0, out)),
      spread: lerp(0.12, 0, span(t, 0.15, 1.1, out)),
      lift: 1,
      tagline: span(t, 0.35, 1.0),
      choices: span(t, 0.55, 1.25),
      hint: 0,
      live: t >= 0.8,
    };
  }
  // The full opening.
  return {
    veil: 1 - span(t, 0.3, 3.2),
    bars: 1 - span(t, 4.4, 5.6),
    word: span(t, 1.5, 3.1),
    rise: lerp(40, 0, span(t, 1.5, 3.7, out)),
    spread: lerp(0.55, 0, span(t, 1.5, 4.0, out)),
    lift: span(t, 4.2, 5.5),
    tagline: span(t, 2.9, 3.9),
    choices: span(t, 5.0, 6.0),
    hint: span(t, 0.9, 1.7) * (1 - span(t, 4.6, 5.1)),
    live: t >= 5.3,
  };
}

/** Partway (u, 0..1) from one look to another (a skip easing to SETTLED). */
export function blendLook(a: OpeningLook, b: OpeningLook, u: number): OpeningLook {
  const k = smooth(clamp01(u));
  return {
    veil: lerp(a.veil, b.veil, k),
    bars: lerp(a.bars, b.bars, k),
    word: lerp(a.word, b.word, k),
    rise: lerp(a.rise, b.rise, k),
    spread: lerp(a.spread, b.spread, k),
    lift: lerp(a.lift, b.lift, k),
    tagline: lerp(a.tagline, b.tagline, k),
    choices: lerp(a.choices, b.choices, k),
    hint: lerp(a.hint, b.hint, k),
    live: u >= 1 ? b.live : a.live && b.live,
  };
}

/** Which opening to play. */
export function openingKind(o: { reducedMotion: boolean; seen: boolean; automated: boolean }): OpeningKind {
  if (o.reducedMotion) return 'still';
  return o.seen || o.automated ? 'short' : 'full';
}

/** An opening playing out: step it every frame, skip it on any key or click. */
export class TitleOpening {
  private t = 0;
  private skipFrom: OpeningLook | null = null;
  private skipT = 0;

  constructor(readonly kind: OpeningKind) {}

  /** Seconds since it started. */
  get time(): number {
    return this.t;
  }

  /** Settled: nothing left to play. */
  get done(): boolean {
    return this.skipFrom ? this.skipT >= SKIP_S : this.t >= OPENING_LENGTH[this.kind];
  }

  step(dt: number): void {
    this.t += dt;
    if (this.skipFrom) this.skipT += dt;
  }

  /** Any key or click: ease everything to its place. Returns false if there was nothing to skip. */
  skip(): boolean {
    if (this.done || this.skipFrom) return false;
    this.skipFrom = openingLook(this.kind, this.t);
    this.skipT = 0;
    return true;
  }

  look(): OpeningLook {
    if (this.skipFrom) return blendLook(this.skipFrom, SETTLED, this.skipT / SKIP_S);
    return openingLook(this.kind, this.t);
  }
}
