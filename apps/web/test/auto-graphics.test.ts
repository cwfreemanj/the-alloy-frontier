/** Automatic graphics (core/AutoGraphics.ts): when the picture gets simpler by itself, and when it doesn't. */
import { describe, expect, it } from 'vitest';
import { AUTO_STEPS, AutoGraphics, GIVEN_UP, KEEP_FPS, SETTLE_FOR, SLOW_FOR, graphicsNote, type GraphicsStep } from '../src/core/AutoGraphics';

/** Play for so many seconds at a frame rate: the steps taken, and when. */
function play(auto: AutoGraphics, seconds: number, fps: number | ((step: GraphicsStep) => number)): Array<{ at: number; step: GraphicsStep }> {
  const taken: Array<{ at: number; step: GraphicsStep }> = [];
  for (let t = 0; t < seconds; ) {
    const dt = 1 / (typeof fps === 'number' ? fps : fps(auto.step));
    t += dt;
    const step = auto.frame(dt);
    if (step) taken.push({ at: t, step });
  }
  return taken;
}

describe('automatic graphics', () => {
  it('leaves a computer that keeps up alone', () => {
    const auto = new AutoGraphics();
    expect(play(auto, 120, 60)).toEqual([]);
    expect(play(auto, 60, KEEP_FPS + 1)).toEqual([]);
    expect(auto.step).toEqual({ preset: 'medium', scale: 1 });
  });

  it('draws fewer pixels once the frame rate has stayed low for several seconds, not before', () => {
    const auto = new AutoGraphics();
    expect(play(auto, SETTLE_FOR + SLOW_FOR - 0.5, 30)).toEqual([]);
    const [first, ...more] = play(auto, 2, 30);
    expect(first.step).toEqual(AUTO_STEPS[1]);
    expect(first.step).toMatchObject({ preset: 'medium', scale: 0.85 });
    expect(more).toEqual([]);
  });

  it('is not moved by a hitch, or by a few slow seconds with a good one among them', () => {
    const auto = new AutoGraphics();
    play(auto, SETTLE_FOR, 60);
    for (let i = 0; i < 20; i++) {
      expect(play(auto, SLOW_FOR - 1, 30)).toEqual([]);
      expect(play(auto, 2.2, 60)).toEqual([]);
    }
    for (let i = 0; i < 20; i++) {
      expect(auto.frame(0.4)).toBeNull(); // a stall
      expect(play(auto, 3, 60)).toEqual([]);
    }
    expect(auto.index).toBe(0);
  });

  it('goes on step by step, pixels first and then the preset, and stops as soon as it keeps up', () => {
    // Each step helps: a computer whose graphics card is what's slow.
    const slow = (s: GraphicsStep) => (s.preset === 'low' ? 60 : 23 / s.scale ** 2);
    const auto = new AutoGraphics();
    expect(play(auto, 60, slow).map((t) => t.step)).toEqual([AUTO_STEPS[1], AUTO_STEPS[2]]); // 23, 32, then 47
    const slower = (s: GraphicsStep) => slow(s) * 0.8;
    const other = new AutoGraphics();
    expect(play(other, 120, slower).map((t) => t.step)).toEqual([AUTO_STEPS[1], AUTO_STEPS[2], AUTO_STEPS[3]]);
    expect(other.step.preset).toBe('low');
  });

  it('gives each step time to settle before judging it', () => {
    const auto = new AutoGraphics();
    const taken = play(auto, 60, (s) => (s.preset === 'low' ? 60 : 18 / s.scale ** 2));
    expect(taken).toHaveLength(3);
    for (let i = 1; i < taken.length; i++) expect(taken[i].at - taken[i - 1].at).toBeGreaterThanOrEqual(SETTLE_FOR + SLOW_FOR - 0.1);
  });

  it('gives the pixels back when fewer of them did not help, and simplifies the scene instead', () => {
    // A slow processor: how many pixels there are makes no difference.
    const auto = new AutoGraphics();
    const taken = play(auto, 60, (s) => (s.preset === 'low' ? 52 : 33)).map((t) => t.step);
    expect(taken).toEqual([AUTO_STEPS[1], { preset: 'low', scale: 1 }]);
  });

  it('puts the full picture back for good when nothing helps (a browser saving the battery holds games to 30)', () => {
    const auto = new AutoGraphics();
    const taken = play(auto, 240, 30).map((t) => t.step);
    expect(taken).toEqual([AUTO_STEPS[1], AUTO_STEPS[3], AUTO_STEPS[0]]);
    expect(auto.step).toEqual({ preset: 'medium', scale: 1 });
    // And the next start the same day doesn't try it all again.
    expect(auto.index).toBe(GIVEN_UP);
    const later = new AutoGraphics(auto.index);
    expect(later.step).toEqual(AUTO_STEPS[0]);
    expect(play(later, 120, 30)).toEqual([]);
  });

  it('never compares one place with another', () => {
    // Low keeps up in the village. Deeper in the woods it doesn't, and low is still the best there is.
    const village = (s: GraphicsStep) => (s.preset === 'low' ? 54 : 40);
    const auto = new AutoGraphics();
    play(auto, 40, village);
    expect(auto.step.preset).toBe('low');
    expect(play(auto, 120, 31)).toEqual([]);
    // One that was fine at 85% takes the next step there, not the last one.
    const other = new AutoGraphics();
    play(other, 40, (s) => (s.scale < 1 ? 50 : 43));
    expect(other.step).toEqual(AUTO_STEPS[1]);
    expect(play(other, SLOW_FOR + 2, 30).map((t) => t.step)).toEqual([AUTO_STEPS[2]]);
    // And crossing from place to place between the steps isn't taken for a frame rate that nothing changes.
    const third = new AutoGraphics();
    for (const fps of [40, 31, 40]) play(third, SETTLE_FOR + SLOW_FOR + 0.5, fps);
    expect(third.step.preset).toBe('low');
    expect(play(third, 120, 40)).toEqual([]);
  });

  it('stays on low when low is the best it can do', () => {
    const auto = new AutoGraphics();
    const taken = play(auto, 240, (s) => (s.preset === 'low' ? 38 : 20)).map((t) => t.step);
    expect(taken[taken.length - 1]).toEqual(AUTO_STEPS[3]);
    expect(auto.step.preset).toBe('low');
  });

  it('does not count menus or time away', () => {
    const auto = new AutoGraphics();
    play(auto, SETTLE_FOR, 60);
    for (let i = 0; i < 10; i++) {
      expect(play(auto, SLOW_FOR - 0.5, 30)).toEqual([]);
      auto.pause(); // a menu opened
      expect(play(auto, SLOW_FOR - 0.5, 30)).toEqual([]);
      expect(auto.frame(30)).toBeNull(); // the tab was in the background
    }
    expect(auto.index).toBe(0);
  });

  it('starts where it was earlier the same day, and stays there if that keeps up', () => {
    const auto = new AutoGraphics(2);
    expect(auto.step).toEqual(AUTO_STEPS[2]);
    expect(play(auto, 60, 55)).toEqual([]);
    expect(play(auto, 60, (s) => (s.preset === 'low' ? 60 : 35)).map((t) => t.step)).toEqual([AUTO_STEPS[3]]);
    // Whatever was stored, it's a step.
    for (const odd of [-3, 99, NaN, 1.5]) expect(AUTO_STEPS).toContain(new AutoGraphics(odd).step);
  });

  it('says what it is doing, in one line', () => {
    const note = (index: number, picked = false) => graphicsNote(picked, new AutoGraphics(index));
    expect(note(0)).toContain('Automatic graphics');
    expect(note(1)).toContain('85% size');
    expect(note(3)).toContain(': low');
    expect(note(GIVEN_UP)).toContain('full picture');
    expect(note(0, true)).not.toContain('Automatic');
    // The settings' panel is about 95 letters wide.
    for (const index of [GIVEN_UP, 0, 1, 2, 3]) expect(note(index).length).toBeLessThan(95);
  });
});
