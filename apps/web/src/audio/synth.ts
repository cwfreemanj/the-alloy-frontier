/**
 * The game's sounds are made, not recorded: no files. Each is a few oscillators and some filtered noise, shaped by
 * envelopes. A sound is a recipe: a function given a `SynthLike` (GameAudio's table, and the effects' in fxSounds.ts).
 * `Synth` plays a recipe at a moment into an output. In tests a recorder stands in for it.
 */

/** What a sound is made of: tones and filtered noise. `at` is seconds after the sound starts. */
export interface SynthLike {
  /** An oscillator gliding from f0 to f1 Hz: it rises to `peak` over `attack`, then dies away over `decay`. */
  tone(type: OscillatorType, f0: number, f1: number, at: number, peak: number, attack: number, decay: number): void;
  /** Filtered noise, the filter's frequency sweeping from f0 to f1 Hz, with the same envelope as a tone. */
  noise(filter: BiquadFilterType, f0: number, f1: number, q: number, at: number, peak: number, attack: number, decay: number): void;
}

/** A sound, built from tones and noise. */
export type SoundRecipe = (s: SynthLike) => void;

/** One second of white noise, which every noisy sound shares. */
export function noiseBuffer(c: BaseAudioContext): AudioBuffer {
  const b = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

/** Builds a sound from oscillators and filtered noise, starting at `t`, into `out`. */
export class Synth implements SynthLike {
  constructor(
    readonly c: BaseAudioContext,
    readonly out: AudioNode,
    private noiseBuf: AudioBuffer,
    readonly t: number,
  ) {}

  /** A gain envelope: attack to `peak`, then exponential decay over `decay` seconds. */
  env(at: number, peak: number, attack: number, decay: number): GainNode {
    const g = this.c.createGain();
    const s = this.t + at;
    g.gain.setValueAtTime(0.0001, s);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), s + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, s + attack + decay);
    g.connect(this.out);
    return g;
  }

  tone(type: OscillatorType, f0: number, f1: number, at: number, peak: number, attack: number, decay: number): void {
    const o = this.c.createOscillator();
    o.type = type;
    const s = this.t + at;
    o.frequency.setValueAtTime(f0, s);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), s + attack + decay);
    o.connect(this.env(at, peak, attack, decay));
    o.start(s);
    o.stop(s + attack + decay + 0.05);
  }

  noise(filter: BiquadFilterType, f0: number, f1: number, q: number, at: number, peak: number, attack: number, decay: number): void {
    const src = this.c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.c.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    const s = this.t + at;
    f.frequency.setValueAtTime(f0, s);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), s + attack + decay);
    src.connect(f);
    f.connect(this.env(at, peak, attack, decay));
    src.start(s, Math.random() * 0.5);
    src.stop(s + attack + decay + 0.05);
  }
}
