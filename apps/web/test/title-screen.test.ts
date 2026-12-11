/** The title screen's opening and its camera (title screen, 5 Dec 2026): timings, skipping, and the crane's path. */
import { describe, expect, it } from 'vitest';
import { OPENING_LENGTH, SETTLED, SKIP_S, TITLE_SEEN_KEY, TitleOpening, blendLook, openingKind, openingLook, type OpeningKind } from '../src/ui/titleOpening';
import { TITLE_PATH, TITLE_TOUR, flightLength, flightShot, titleShot, titleShotStart, titleTourShot, type TitleShot, type Trail } from '../src/game/titleCamera';

const KINDS: OpeningKind[] = ['full', 'short', 'still', 'none'];
const flat = () => 0;
const dist = (a: TitleShot['pos'], b: TitleShot['pos']) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe('which opening plays', () => {
  it('is the full one the first time, the short one after, and a plain fade with reduced motion', () => {
    expect(openingKind({ reducedMotion: false, seen: false, automated: false })).toBe('full');
    expect(openingKind({ reducedMotion: false, seen: true, automated: false })).toBe('short');
    expect(openingKind({ reducedMotion: true, seen: false, automated: false })).toBe('still');
    expect(openingKind({ reducedMotion: true, seen: true, automated: true })).toBe('still');
    // The browser tests aren't watching: they get the short one.
    expect(openingKind({ reducedMotion: false, seen: false, automated: true })).toBe('short');
  });

  it('remembers under the game’s own storage prefix', () => {
    expect(TITLE_SEEN_KEY.startsWith('alloy-frontier.')).toBe(true);
  });

  it('keeps the returning player’s wait short', () => {
    expect(OPENING_LENGTH.full).toBeLessThanOrEqual(7);
    expect(OPENING_LENGTH.short).toBeLessThanOrEqual(1.5);
    expect(OPENING_LENGTH.still).toBeLessThanOrEqual(1.5);
    expect(OPENING_LENGTH.none).toBe(0);
  });
});

describe('the opening', () => {
  it('starts from black and ends settled, for every kind', () => {
    for (const k of KINDS) {
      if (k !== 'none') expect(openingLook(k, 0).veil, k).toBe(1);
      expect(openingLook(k, OPENING_LENGTH[k]), k).toEqual(SETTLED);
      expect(openingLook(k, OPENING_LENGTH[k] + 100), k).toEqual(SETTLED);
    }
    expect(openingLook('none', 0)).toEqual(SETTLED);
  });

  it('shows the world, then the title rising, then the choices (full)', () => {
    const at = (t: number) => openingLook('full', t);
    const firstSeen = (f: (t: number) => boolean) => {
      for (let t = 0; t <= OPENING_LENGTH.full; t += 0.05) if (f(t)) return t;
      return Infinity;
    };
    const world = firstSeen((t) => at(t).veil < 0.9);
    const word = firstSeen((t) => at(t).word > 0.1);
    const lifted = firstSeen((t) => at(t).lift > 0.1);
    const choices = firstSeen((t) => at(t).choices > 0.1);
    expect(world).toBeLessThan(word);
    expect(word).toBeLessThan(lifted);
    expect(lifted).toBeLessThan(choices);
    // The word rises (from below its place) and closes up as it comes in.
    expect(at(1.6).rise).toBeGreaterThan(at(3).rise);
    expect(at(1.6).spread).toBeGreaterThan(at(3).spread);
    // The choices can't be clicked while they're still appearing, and can once they're there.
    expect(at(choices).live).toBe(false);
    expect(at(OPENING_LENGTH.full - 0.3).live).toBe(true);
  });

  it('moves nothing with reduced motion: only fades', () => {
    for (let t = 0; t <= OPENING_LENGTH.still; t += 0.1) {
      const l = openingLook('still', t);
      expect(l.rise).toBe(0);
      expect(l.spread).toBe(0);
      expect(l.lift).toBe(1);
      expect(l.bars).toBe(0);
    }
    expect(openingLook('still', 0.45).veil).toBeGreaterThan(0);
    expect(openingLook('still', 0.45).veil).toBeLessThan(1);
  });

  it('never runs a value outside its range', () => {
    for (const k of KINDS)
      for (let t = 0; t <= 8; t += 0.05) {
        const l = openingLook(k, t);
        for (const v of [l.veil, l.bars, l.word, l.lift, l.tagline, l.choices, l.hint]) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
        expect(l.rise).toBeGreaterThanOrEqual(0);
        expect(l.spread).toBeGreaterThanOrEqual(0);
      }
  });
});

describe('skipping', () => {
  it('eases to settled in SKIP_S, and the choices only take clicks once it has', () => {
    const o = new TitleOpening('full');
    o.step(1.2);
    expect(o.skip()).toBe(true);
    expect(o.skip()).toBe(false); // a second key does nothing more
    const start = o.look();
    expect(start.veil).toBeGreaterThan(0.5);
    o.step(SKIP_S / 2);
    const mid = o.look();
    expect(mid.veil).toBeLessThan(start.veil);
    expect(mid.veil).toBeGreaterThan(0);
    expect(mid.live).toBe(false);
    expect(o.done).toBe(false);
    o.step(SKIP_S / 2 + 0.01);
    expect(o.done).toBe(true);
    expect(o.look()).toEqual(SETTLED);
  });

  it('has nothing to skip once settled', () => {
    const o = new TitleOpening('short');
    o.step(OPENING_LENGTH.short + 0.1);
    expect(o.done).toBe(true);
    expect(o.skip()).toBe(false);
    expect(new TitleOpening('none').skip()).toBe(false);
  });

  it('blends between two looks', () => {
    const a = openingLook('full', 0);
    expect(blendLook(a, SETTLED, 0)).toEqual({ ...a, live: false });
    expect(blendLook(a, SETTLED, 1)).toEqual(SETTLED);
  });
});

describe('the title camera', () => {
  it('cranes down from high over the valley to the square', () => {
    const start = titleShot(0, flat);
    const end = titleShot(TITLE_PATH.crane, flat);
    expect(start.pos.y).toBeGreaterThan(20);
    expect(end.pos.y).toBeLessThan(5);
    expect(dist(start.pos, end.pos)).toBeGreaterThan(40);
    // It ends a few steps from the character (on the player's spawn), and looks past them.
    const focus = { x: TITLE_PATH.focus.x, y: 0, z: TITLE_PATH.focus.z };
    expect(dist(end.pos, focus)).toBeLessThan(10);
    expect(dist(end.look, focus)).toBeGreaterThan(dist(end.pos, focus));
  });

  it('never jumps: each frame moves it only a little, through the crane and into the sway', () => {
    const dt = 1 / 30;
    let prev = titleShot(0, flat);
    for (let t = dt; t < TITLE_PATH.crane + 60; t += dt) {
      const s = titleShot(t, flat);
      expect(dist(prev.pos, s.pos), `at ${t.toFixed(2)} s`).toBeLessThan(0.6);
      prev = s;
    }
  });

  it('slows to a stop as the crane ends, then sways only a little around its resting place', () => {
    const rest = titleShot(TITLE_PATH.crane, flat);
    expect(dist(titleShot(TITLE_PATH.crane - 0.1, flat).pos, rest.pos)).toBeLessThan(0.01);
    for (let t = TITLE_PATH.crane; t < TITLE_PATH.crane + 200; t += 0.5) expect(dist(titleShot(t, flat).pos, rest.pos)).toBeLessThan(2.5);
  });

  it('keeps above the ground', () => {
    const hill = (x: number, z: number) => 6 + Math.sin(x * 0.1) * 4 + Math.cos(z * 0.13) * 3;
    for (let t = 0; t < TITLE_PATH.crane + 30; t += 0.25) {
      const s = titleShot(t, hill);
      expect(s.pos.y).toBeGreaterThanOrEqual(hill(s.pos.x, s.pos.z) + TITLE_PATH.clearance - 1e-9);
    }
  });

  it('holds still with reduced motion', () => {
    const a = titleShot(0, flat, TITLE_PATH, true);
    const b = titleShot(37, flat, TITLE_PATH, true);
    expect(a).toEqual(b);
    expect(a).toEqual(titleShot(TITLE_PATH.crane, flat));
  });

  it('starts the returning player near the end of the crane', () => {
    expect(titleShotStart('full')).toBe(0);
    expect(titleShotStart('short')).toBeGreaterThan(0);
    expect(titleShotStart('short')).toBeLessThan(TITLE_PATH.crane);
    expect(titleShotStart('still')).toBe(TITLE_PATH.crane);
  });
});

describe('the tour along the trail (11 Dec 2026)', () => {
  // A straight trail north, 200 m long, like the workshop's path in miniature.
  const trail: Trail = { length: 200, at: (s: number) => ({ x: 0, z: Math.min(200, Math.max(0, s)), tx: 0, tz: 1 }) };
  const first = TITLE_PATH.crane + TITLE_TOUR.hover;

  it('hovers over the square first, then hands over to the flight without a jump', () => {
    expect(titleTourShot(first - 0.01, flat, trail).shot).toEqual(titleShot(first - 0.01, flat));
    const a = titleTourShot(first - 0.01, flat, trail).shot;
    const b = titleTourShot(first + 0.01, flat, trail).shot;
    expect(dist(a.pos, b.pos)).toBeLessThan(0.05);
  });

  it('flies beside the trail like the workshop: to its left, 5.5 m up, looking ahead', () => {
    const s = titleTourShot(first + TITLE_TOUR.blend + 10, flat, trail).shot;
    expect(s.pos.x).toBeCloseTo(-TITLE_TOUR.side, 5);
    expect(s.pos.y).toBeCloseTo(TITLE_TOUR.up, 5);
    expect(s.look.z).toBeGreaterThan(s.pos.z + 10);
    expect(flightShot(50, flat, trail).pos.z).toBeLessThan(50); // it trails behind its aim
  });

  it('dips to black at the trail’s end, comes back to the square, and flies again', () => {
    const fly = flightLength(trail);
    const lap = fly + TITLE_TOUR.dip + TITLE_TOUR.hover;
    expect(titleTourShot(first + fly / 2, flat, trail).veil).toBe(0);
    expect(titleTourShot(first + fly - 0.001, flat, trail).veil).toBeGreaterThan(0.99);
    const back = titleTourShot(first + fly + TITLE_TOUR.dip + 0.5, flat, trail);
    expect(back.veil).toBe(0);
    expect(back.shot).toEqual(titleShot(first + fly + TITLE_TOUR.dip + 0.5, flat));
    // The second flight is the same as the first.
    const one = titleTourShot(first + TITLE_TOUR.blend + 3, flat, trail).shot;
    const two = titleTourShot(first + lap + TITLE_TOUR.blend + 3, flat, trail).shot;
    expect(dist(one.pos, two.pos)).toBeLessThan(1e-6);
  });

  it('keeps reduced motion still', () => {
    const s = titleTourShot(first + 30, flat, trail, TITLE_PATH, TITLE_TOUR, true);
    expect(s.veil).toBe(0);
    expect(s.shot).toEqual(titleShot(0, flat, TITLE_PATH, true));
  });
});
