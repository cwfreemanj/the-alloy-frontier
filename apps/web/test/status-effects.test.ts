/** The looks of what elements leave on enemies (fx/statusEffects.ts): a steady rate a second, whatever the frame rate. */
import { describe, expect, it } from 'vitest';
import { perFrame, STATUS_RATE } from '../src/fx/statusEffects';

describe('status looks', () => {
  it('shed their rate a second, the fraction left over as a chance of one more', () => {
    expect(perFrame(28, 0.05, 1, 0.99)).toBe(1); // 1.4 a frame: one, and 40% of the time two
    expect(perFrame(28, 0.05, 1, 0.1)).toBe(2);
    expect(perFrame(28, 0.05, 0.4, 0.99)).toBe(0); // low quality: 0.56 a frame
    expect(perFrame(28, 0, 1)).toBe(0);
  });

  it('come to about the same a second at 30 and at 144 frames a second', () => {
    const second = (fps: number) => {
      // Rolls spread evenly over 0..1 (the golden-ratio sequence), standing in for Math.random.
      let n = 0;
      for (let i = 0; i < fps; i++) n += perFrame(STATUS_RATE.embers, 1 / fps, 1, (i * 0.6180339887) % 1);
      return n;
    };
    expect(Math.abs(second(30) - STATUS_RATE.embers)).toBeLessThanOrEqual(6);
    expect(Math.abs(second(144) - STATUS_RATE.embers)).toBeLessThanOrEqual(6);
  });
});
