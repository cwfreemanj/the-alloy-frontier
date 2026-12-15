/**
 * The sounds of the combat effects (docs/combat-effects.md, part 4): the Storm Arc's thunder, a voice for each kind of
 * weapon skill, bows and staffs, Slow Match's explosion, and each enemy element's blows. Made like the game's other
 * sounds (synth.ts): tones and filtered noise, no files. The effects play them where they happen (Effects.sound), so
 * they fade with distance like the effects themselves.
 *
 * A first pass for the owner and the creative director to listen to: every sound is one entry here, easy to change.
 */
import type { SoundRecipe, SynthLike } from './synth';

const rnd = (lo: number, hi: number): number => lo + Math.random() * (hi - lo);

/** A deep thump: a sine falling in pitch. */
function thump(s: SynthLike, at: number, f0: number, f1: number, peak: number, decay: number): void {
  s.tone('sine', f0, f1, at, peak, 0.004, decay);
}

/** Clicks of bright noise scattered over `span` seconds: electric crackle, fire spitting, frost. */
function crackle(s: SynthLike, at: number, span: number, n: number, freq: number, peak: number): void {
  for (let i = 0; i < n; i++) s.noise('highpass', freq, freq * 0.7, 0.7, at + Math.random() * span, peak * rnd(0.5, 1), 0.001, rnd(0.012, 0.03));
}

/** Bits ringing as they fall: high tones between `lo` and `hi` Hz scattered over `span` (glass, ice, shards of a guard). */
function tinkle(s: SynthLike, at: number, span: number, n: number, lo: number, hi: number, peak: number, ring: number): void {
  for (let i = 0; i < n; i++) {
    const f = rnd(lo, hi);
    s.tone('sine', f, f * 0.985, at + Math.random() * span, peak * rnd(0.6, 1), 0.001, ring * rnd(0.6, 1.2));
  }
}

/** Stones and debris knocking about: short bands of noise over `span`. */
function rubble(s: SynthLike, at: number, span: number, n: number, lo: number, hi: number, peak: number): void {
  for (let i = 0; i < n; i++) s.noise('bandpass', rnd(lo, hi), lo * 0.8, 3, at + Math.random() * span, peak * rnd(0.5, 1), 0.002, rnd(0.03, 0.07));
}

/** A blow driven into the ground: the thud, the earth thrown up, stones landing. */
const slam: SoundRecipe = (s) => {
  thump(s, 0, 110, 32, 0.5, 0.55);
  s.noise('lowpass', 2000, 180, 0.8, 0, 0.45, 0.004, 0.45);
  rubble(s, 0.05, 0.3, 5, 900, 2300, 0.16);
};

export const FX_SOUNDS = {
  // ---------------------------------------------------------------- the Storm Arc
  /** The wind-up: a rising whine, the charge humming up, sparks crackling off the blade. */
  stormCharge: (s) => {
    s.tone('sine', 260, 1300, 0, 0.09, 0.24, 0.1);
    s.tone('sawtooth', 130, 650, 0, 0.03, 0.24, 0.08);
    s.noise('bandpass', 250, 900, 1.6, 0, 0.38, 0.22, 0.12);
    crackle(s, 0.02, 0.26, 6, 4500, 0.2);
  },
  /** The discharge: a crack torn in a few quick rips, the boom, a long roll of thunder, a sizzle where it grounded. */
  stormCrack: (s) => {
    s.noise('highpass', 2600, 1200, 0.7, 0, 0.5, 0.002, 0.09);
    for (let i = 0; i < 4; i++) s.noise('bandpass', 3200 - i * 450, 1400, 1.3, i * 0.028 + Math.random() * 0.012, 0.28 - i * 0.05, 0.001, 0.05);
    s.noise('lowpass', 1800, 160, 0.8, 0.01, 0.42, 0.012, 0.5);
    thump(s, 0, 95, 34, 0.4, 0.7);
    // The roll: low enough to rumble, with enough in it for a small speaker to carry.
    s.noise('lowpass', 520, 90, 1.2, 0.08, 0.6, 0.25, 2.1);
    s.noise('bandpass', 260, 120, 0.9, 0.15, 0.3, 0.3, 1.6);
    s.noise('highpass', 6500, 5000, 0.7, 0.04, 0.08, 0.02, 0.45);
  },
  /** A bolt striking again, or the arcs clinging to what it hit. */
  stormZap: (s) => {
    s.tone('square', 2300, 520, 0, 0.045, 0.002, 0.08);
    s.noise('highpass', 4500, 2500, 0.8, 0, 0.24, 0.001, 0.06);
    s.noise('bandpass', 1300, 800, 3, 0.008, 0.13, 0.001, 0.05);
  },
  /** An imbued edge crackling at rest: a tick. */
  edgeTick: (s) => {
    s.noise('highpass', 6000, 4200, 0.8, 0, 0.35, 0.001, 0.02);
    s.tone('square', 3100, 1600, 0, 0.03, 0.001, 0.02);
  },

  // ---------------------------------------------------------------- weapon skills: a voice for each motion
  /** Thrust: the air pierced, a thin whistle down the line. */
  skillThrust: (s) => {
    s.noise('bandpass', 700, 3800, 1.3, 0, 0.6, 0.015, 0.18);
    s.noise('lowpass', 900, 400, 0.7, 0, 0.2, 0.01, 0.12);
    s.tone('sine', 2300, 3600, 0.01, 0.05, 0.01, 0.12);
  },
  /** Cut: a bright shing off the edge. */
  skillCut: (s) => {
    s.noise('highpass', 3500, 2400, 0.9, 0, 0.45, 0.003, 0.1);
    s.tone('triangle', 2900, 2760, 0.004, 0.12, 0.002, 0.35);
    s.tone('triangle', 4350, 4200, 0.004, 0.06, 0.002, 0.25);
  },
  /** Sweep: a wide whoosh and the dust it raises (also a dash). */
  skillSweep: (s) => {
    s.noise('bandpass', 350, 1900, 0.7, 0, 0.6, 0.09, 0.3);
    s.noise('lowpass', 500, 250, 0.7, 0.05, 0.35, 0.05, 0.35);
  },
  /** Knock: a heavy thunk and a ring of metal. */
  skillKnock: (s) => {
    thump(s, 0, 170, 60, 0.42, 0.2);
    s.noise('bandpass', 1100, 600, 1.5, 0, 0.4, 0.002, 0.09);
    s.tone('triangle', 780, 760, 0, 0.09, 0.002, 0.25);
  },
  /** Overhead and landings: driven into the ground. */
  skillSlam: slam,
  /** The hardest blows (Felling Cut): the slam, and the ground rumbling after it. */
  skillQuake: (s) => {
    slam(s);
    s.noise('lowpass', 300, 60, 1, 0.08, 0.36, 0.2, 1.2);
    thump(s, 0.05, 55, 28, 0.3, 1);
    rubble(s, 0.2, 0.7, 6, 600, 1600, 0.1);
  },
  /** Spin: the blade whirling round, coming and going. */
  skillSpin: (s) => {
    s.noise('bandpass', 500, 1800, 0.9, 0, 0.55, 0.12, 0.12);
    s.noise('bandpass', 700, 2200, 0.9, 0.1, 0.45, 0.08, 0.15);
    s.noise('bandpass', 1800, 600, 0.9, 0.2, 0.5, 0.06, 0.2);
  },
  /** Knell: a struck bell. Its partials are a bell's (hum, prime, tierce, quint, nominal), the low ones ringing longest. */
  skillBell: (s) => {
    const f = 330;
    for (const [m, p, d] of [
      [0.5, 0.1, 2.4],
      [1, 0.085, 2],
      [1.2, 0.052, 1.5],
      [1.5, 0.036, 1.1],
      [2, 0.065, 1.3],
      [2.01, 0.03, 1.2],
      [2.5, 0.023, 0.8],
      [3, 0.02, 0.6],
    ] as const)
      s.tone('sine', f * m, f * m * 0.998, 0, p, 0.002, d);
    s.noise('bandpass', 2500, 1800, 1.5, 0, 0.12, 0.001, 0.03);
  },
  /** A finisher's kill: a shimmer of gold. */
  skillShine: (s) => {
    [1568, 2093, 2637, 3136].forEach((f, i) => s.tone('triangle', f, f, i * 0.035, 0.09, 0.004, 0.45));
    s.noise('highpass', 7000, 6000, 0.7, 0, 0.08, 0.05, 0.4);
  },
  /** A guard broken, or armour pierced: the crack, and the shards ringing. */
  skillBreak: (s) => {
    s.noise('highpass', 2000, 1200, 0.8, 0, 0.55, 0.001, 0.07);
    thump(s, 0, 140, 60, 0.35, 0.15);
    tinkle(s, 0.02, 0.18, 6, 2800, 6800, 0.055, 0.25);
  },
  /** A counter: the clang of the parry. */
  skillParry: (s) => {
    s.tone('triangle', 1250, 1230, 0, 0.18, 0.001, 0.45);
    s.tone('triangle', 1870, 1850, 0, 0.11, 0.001, 0.35);
    s.tone('sine', 3150, 3120, 0, 0.045, 0.001, 0.25);
    s.noise('bandpass', 3500, 2500, 2.5, 0, 0.2, 0.001, 0.04);
  },
  /** A long wind-up gathering (Felling Cut, Clout...). */
  skillCharge: (s) => {
    s.tone('sine', 110, 260, 0, 0.11, 0.45, 0.15);
    s.noise('bandpass', 300, 1600, 1.5, 0, 0.18, 0.5, 0.1);
    s.tone('triangle', 440, 880, 0.1, 0.03, 0.4, 0.1);
  },

  // ---------------------------------------------------------------- bows and staffs
  /** An arrow loosed: the string's twang, and the arrow away. */
  bowRelease: (s) => {
    s.tone('triangle', 260, 200, 0, 0.18, 0.002, 0.16);
    s.tone('sawtooth', 130, 110, 0, 0.035, 0.002, 0.1);
    s.noise('bandpass', 1500, 3200, 1.8, 0.01, 0.2, 0.01, 0.12);
    s.noise('highpass', 4000, 3000, 0.7, 0, 0.13, 0.001, 0.015);
  },
  /** The arrow away (14 Dec 2026): a heavier twang and the arrow's whistle falling away as it flies. */
  arrowLoose: (s) => {
    s.tone('triangle', 230, 170, 0, 0.2, 0.002, 0.2);
    s.noise('highpass', 4200, 3000, 0.7, 0, 0.12, 0.001, 0.02);
    s.tone('sine', 2300, 1500, 0.03, 0.035, 0.05, 0.38);
    s.noise('bandpass', 2600, 1300, 4, 0.03, 0.12, 0.04, 0.4);
  },
  /** The Ironwood Staff's bolt: a woody knock and a warm, rising hum with leaves rustling in it. */
  castWood: (s) => {
    s.tone('sine', 180, 120, 0, 0.2, 0.002, 0.12);
    s.noise('bandpass', 900, 700, 3, 0, 0.18, 0.002, 0.06);
    s.tone('triangle', 320, 640, 0.02, 0.09, 0.04, 0.28);
    s.noise('bandpass', 3000, 4500, 0.8, 0.03, 0.08, 0.06, 0.22);
  },
  /** The Ironglass Conduit's bolt: a ringing crystal chime and a bright swell. */
  castGlass: (s) => {
    s.tone('sine', 1760, 1760, 0, 0.1, 0.002, 0.5);
    s.tone('sine', 2640, 2600, 0, 0.06, 0.002, 0.35);
    s.tone('triangle', 880, 1760, 0.02, 0.06, 0.03, 0.2);
    tinkle(s, 0.03, 0.15, 4, 3000, 5600, 0.04, 0.3);
  },
  /** A storm-charged staff's bolt: a crackling snap and a buzzing rise. */
  castStorm: (s) => {
    s.noise('highpass', 3000, 2000, 0.8, 0, 0.3, 0.001, 0.05);
    s.tone('sawtooth', 220, 880, 0, 0.05, 0.01, 0.2);
    crackle(s, 0.02, 0.22, 7, 4800, 0.16);
  },
  /** Any other staff's bolt: the plain shimmer, a touch deeper. */
  castArcane: (s) => {
    s.tone('sine', 700, 1500, 0, 0.12, 0.01, 0.18);
    s.tone('triangle', 1050, 2100, 0.02, 0.06, 0.01, 0.16);
    s.noise('bandpass', 1800, 4200, 1, 0, 0.3, 0.02, 0.16);
  },
  /** An arrow striking home. */
  arrowHit: (s) => {
    s.tone('sine', 320, 120, 0, 0.26, 0.002, 0.07);
    s.noise('bandpass', 1400, 900, 1.6, 0, 0.3, 0.001, 0.05);
    s.noise('highpass', 3500, 2500, 0.7, 0, 0.09, 0.001, 0.02);
  },
  /** A staff's bolt let go: a rising shimmer. */
  castRelease: (s) => {
    s.tone('sine', 900, 1800, 0, 0.12, 0.01, 0.15);
    s.tone('triangle', 1350, 2700, 0.02, 0.07, 0.01, 0.14);
    s.noise('bandpass', 2000, 5000, 1, 0, 0.35, 0.02, 0.15);
  },
  /** A staff's bolt bursting. */
  castBurst: (s) => {
    s.tone('sine', 1600, 700, 0, 0.14, 0.002, 0.18);
    s.noise('bandpass', 3000, 1500, 1, 0, 0.42, 0.002, 0.12);
    tinkle(s, 0.02, 0.12, 4, 2400, 4800, 0.05, 0.2);
  },
  /** Petard: a small blast. */
  blast: (s) => {
    thump(s, 0, 120, 45, 0.4, 0.35);
    s.noise('lowpass', 2500, 300, 0.8, 0, 0.42, 0.003, 0.35);
    s.noise('highpass', 3000, 1500, 0.7, 0, 0.26, 0.001, 0.05);
    tinkle(s, 0.03, 0.15, 3, 2400, 4800, 0.03, 0.2);
  },
  /** Slow Match bursting: the crack, the boom, a rumbling roar, and what it threw coming down. */
  explosion: (s) => {
    s.noise('highpass', 2500, 1000, 0.7, 0, 0.4, 0.001, 0.08);
    thump(s, 0, 75, 26, 0.5, 0.9);
    s.noise('lowpass', 3000, 120, 0.8, 0, 0.5, 0.006, 1.1);
    s.noise('lowpass', 500, 80, 1, 0.1, 0.3, 0.2, 1.2);
    s.noise('bandpass', 400, 250, 0.8, 0.05, 0.16, 0.1, 0.9);
    rubble(s, 0.15, 0.5, 7, 900, 2400, 0.1);
  },
  /** Fire driven out: Slow Match's fireball away, Bellows Blast. */
  fireWhoosh: (s) => {
    s.noise('lowpass', 400, 1600, 0.9, 0, 0.6, 0.08, 0.4);
    s.noise('bandpass', 900, 500, 0.8, 0.05, 0.35, 0.05, 0.4);
    crackle(s, 0.05, 0.35, 4, 3000, 0.14);
  },
  /** Slow Match's second of wind-up: fire swelling at the staff, spitting. */
  fireGather: (s) => {
    s.noise('lowpass', 200, 900, 0.9, 0, 0.5, 0.8, 0.25);
    crackle(s, 0.1, 0.85, 6, 3000, 0.12);
  },

  // ---------------------------------------------------------------- the enemies' elements, where a blow lands
  /** Fire: a whump of flame, a thud, spitting embers, a hiss. */
  fireBurst: (s) => {
    s.noise('lowpass', 1800, 250, 0.8, 0, 0.42, 0.01, 0.5);
    thump(s, 0, 100, 40, 0.34, 0.35);
    crackle(s, 0.03, 0.4, 5, 3000, 0.11);
    s.noise('highpass', 5000, 3000, 0.7, 0.05, 0.06, 0.05, 0.5);
  },
  /** Ice: a crack, a thud, shards tinkling, frost hissing. */
  iceCrack: (s) => {
    s.noise('highpass', 3000, 1800, 0.8, 0, 0.5, 0.001, 0.06);
    thump(s, 0, 150, 70, 0.35, 0.15);
    tinkle(s, 0.03, 0.22, 5, 3500, 7500, 0.06, 0.22);
    s.noise('highpass', 6000, 5000, 0.7, 0.02, 0.08, 0.05, 0.4);
  },
  /** Glass: a crack and a spill of chiming pieces. */
  glassShatter: (s) => {
    s.noise('highpass', 3500, 2500, 0.8, 0, 0.55, 0.001, 0.05);
    thump(s, 0, 180, 90, 0.25, 0.12);
    tinkle(s, 0, 0.35, 8, 2000, 8000, 0.07, 0.45);
  },
  /** The grove: a soft whump, a woody crack, leaves and thorns rustling. */
  groveBurst: (s) => {
    s.noise('lowpass', 900, 400, 0.8, 0, 0.3, 0.01, 0.35);
    thump(s, 0, 110, 50, 0.26, 0.25);
    s.tone('triangle', 420, 300, 0, 0.09, 0.002, 0.08);
    for (let i = 0; i < 6; i++) s.noise('bandpass', rnd(2500, 4500), 1800, 1.2, i * 0.05 + Math.random() * 0.04, 0.1, 0.01, 0.08);
  },
  /** Stone and steel: a thud, the dust, stones knocking. */
  stoneBurst: (s) => {
    thump(s, 0, 120, 40, 0.42, 0.35);
    s.noise('lowpass', 1500, 200, 0.8, 0, 0.4, 0.003, 0.3);
    rubble(s, 0.04, 0.35, 6, 700, 1600, 0.16);
  },
  /** The mere: a splash, bubbles, spray falling back. */
  mereSplash: (s) => {
    s.noise('lowpass', 2500, 500, 0.8, 0, 0.6, 0.005, 0.3);
    for (let i = 0; i < 5; i++) {
      const f = rnd(350, 850);
      s.tone('sine', f, f * 1.8, 0.05 + i * 0.05 + Math.random() * 0.04, 0.09, 0.005, 0.06);
    }
    s.noise('bandpass', 1500, 800, 1, 0.08, 0.25, 0.05, 0.35);
  },
  /** Spores: a soft puff swelling, and a hiss. */
  sporePuff: (s) => {
    s.noise('lowpass', 600, 1200, 0.7, 0, 0.55, 0.1, 0.5);
    s.noise('bandpass', 2500, 1500, 1, 0.05, 0.12, 0.15, 0.5);
  },
  /** Claws and bites: three quick rakes. */
  claw: (s) => {
    for (let i = 0; i < 3; i++) s.noise('bandpass', 1600 + i * 200, 3200, 1.2, i * 0.06, 0.55, 0.008, 0.07);
    thump(s, 0.12, 140, 70, 0.2, 0.08);
  },
  /** A gust of wind. */
  gust: (s) => {
    s.noise('bandpass', 400, 1400, 0.8, 0, 0.55, 0.15, 0.35);
    s.noise('bandpass', 1400, 600, 1.2, 0.1, 0.3, 0.1, 0.3);
  },
} satisfies Record<string, SoundRecipe>;

export type FxSound = keyof typeof FX_SOUNDS;
