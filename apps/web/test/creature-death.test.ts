import { describe, expect, it } from 'vitest';
import { deathMotion } from '../src/entities/models/Creatures';

// 12 Dec 2026, the creative director: creatures with no death clip fell over "stiff as a board". They now rear, buckle,
// topple faster as they go, bounce and settle, each its own way down.
describe('a creature dying with no death clip of its own', () => {
  const tilt = (m: ReturnType<typeof deathMotion>) => Math.hypot(m.pitch, m.roll);

  it('rears back at the blow, then buckles before it falls', () => {
    for (const fall of [0, 1, 2, 3] as const) {
      const hit = deathMotion(0.12, fall, 0, 2);
      expect(hit.lift).toBeGreaterThan(0); // the blow lifts it a touch
      const buckled = deathMotion(0.45, fall, 0, 2);
      expect(buckled.squash).toBeLessThan(0.97); // its legs give
      expect(buckled.lift).toBeLessThan(0);
      expect(tilt(buckled)).toBeLessThan(0.5); // not yet over
    }
  });

  it('falls faster as it goes, ends lying down, and bounces once', () => {
    for (const fall of [0, 1, 2, 3] as const) {
      const a = tilt(deathMotion(0.5, fall, 0, 2));
      const b = tilt(deathMotion(0.65, fall, 0, 2));
      const c = tilt(deathMotion(0.8, fall, 0, 2));
      expect(c - b).toBeGreaterThan(b - a); // accelerating
      const end = deathMotion(3, fall, 0, 2);
      expect(tilt(end)).toBeGreaterThan(1.4);
      expect(end.squash).toBeCloseTo(1, 3);
      expect(end.limp).toBeGreaterThan(0.5);
      const angles = Array.from({ length: 30 }, (_, i) => tilt(deathMotion(0.9 + i * 0.02, fall, 0, 2)));
      expect(Math.min(...angles)).toBeLessThan(tilt(end) - 0.05); // the bounce
    }
  });

  it('goes down different ways', () => {
    const ends = ([0, 1, 2, 3] as const).map((f) => deathMotion(3, f, 0, 2));
    expect(ends[0].pitch).toBeGreaterThan(1.4);
    expect(ends[1].pitch).toBeLessThan(-1.4);
    expect(ends[2].roll).toBeGreaterThan(1.4);
    expect(ends[3].roll).toBeLessThan(-1.4);
  });

  it('a flier drops out of the air before it lands', () => {
    expect(deathMotion(0, 0, 1.5, 2).lift).toBeCloseTo(1.5, 1);
    expect(deathMotion(0.6, 0, 1.5, 2).lift).toBeLessThan(0.05);
    expect(deathMotion(3, 0, 1.5, 2).lift).toBeCloseTo(0, 3);
  });

  it('moves smoothly, frame to frame', () => {
    for (const fall of [0, 1, 2, 3] as const) {
      let prev = deathMotion(0, fall, 0, 2);
      for (let k = 1 / 60; k < 3; k += 1 / 60) {
        const m = deathMotion(k, fall, 0, 2);
        expect(Math.abs(m.pitch - prev.pitch) + Math.abs(m.roll - prev.roll)).toBeLessThan(0.12);
        expect(Math.abs(m.lift - prev.lift)).toBeLessThan(0.05);
        prev = m;
      }
    }
  });
});
