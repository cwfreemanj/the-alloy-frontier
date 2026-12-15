/**
 * The title screen's camera (title screen, 5 Dec 2026): a slow crane down over Emberhold at golden hour, from high over
 * the valley to the village square, where it settles behind the player's character with the forge beyond, then keeps
 * swaying slowly. Plain numbers, no three.js, so the path can be tested.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TitleShot {
  pos: Vec3;
  look: Vec3;
}

/** One end of the crane: where the camera sits around the focus, and where it looks. */
export interface ShotPose {
  /** Bearing from the focus to the camera (radians; 0 = toward +z, like the game's yaw). */
  bearing: number;
  /** Distance from the focus across the ground (m). */
  distance: number;
  /** Height above the ground at the focus (m). */
  height: number;
  /** Where it looks: across from the focus (x, z), and up from the ground at the focus (y). */
  look: Vec3;
}

export interface TitlePath {
  /** The point the camera circles: the player's spot on the square. */
  focus: { x: number; z: number };
  from: ShotPose;
  to: ShotPose;
  /** How long the crane down takes (s). */
  crane: number;
  /** Afterwards, a slow sway: how far around (radians) and up (m), and how long one sway takes (s). */
  sway: { bearing: number; height: number; period: number };
  /** The camera stays this far above the ground under it (m). */
  clearance: number;
}

/**
 * Tuned by eye in the game: it starts high over the fields south of the village, looking out to the hills in the haze
 * past the clock tower, and sinks toward the square, ending behind the character's right shoulder (they stand on the
 * player's spawn, facing north) with the lit forge on the right and the chapterhouse beyond.
 */
export const TITLE_PATH: TitlePath = {
  focus: { x: 0, z: -4 },
  from: { bearing: 2.95, distance: 62, height: 30, look: { x: -30, y: 20, z: 44 } },
  to: { bearing: 2.71, distance: 7.6, height: 3.6, look: { x: -5, y: -1, z: 20 } },
  crane: 14,
  sway: { bearing: 0.16, height: 0.8, period: 48 },
  clearance: 1.4,
};

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;
/** Quick to start, slow to settle: the camera is already moving as the black lifts. */
const easeOut = (u: number): number => 1 - (1 - u) ** 2;
const smoother = (u: number): number => u * u * u * (u * (u * 6 - 15) + 10);

/**
 * The shot `t` seconds into the title. `ground` gives the terrain's height. `still` (reduced motion): the settled shot,
 * not moving.
 */
export function titleShot(t: number, ground: (x: number, z: number) => number, path: TitlePath = TITLE_PATH, still = false): TitleShot {
  const { focus, from, to } = path;
  const u = still ? 1 : easeOut(clamp01(t / path.crane));
  let bearing = lerp(from.bearing, to.bearing, u);
  let height = lerp(from.height, to.height, u);
  if (!still && t > path.crane) {
    // The sway comes in gently, so the camera never jerks as the crane ends.
    const s = t - path.crane;
    const ramp = smoother(clamp01(s / 8));
    const w = (2 * Math.PI) / path.sway.period;
    bearing += path.sway.bearing * Math.sin(w * s) * ramp;
    height += path.sway.height * 0.5 * (1 - Math.cos(w * 0.7 * s)) * ramp;
  }
  const distance = lerp(from.distance, to.distance, u);
  const base = ground(focus.x, focus.z);
  const x = focus.x + Math.sin(bearing) * distance;
  const z = focus.z + Math.cos(bearing) * distance;
  const y = Math.max(base + height, ground(x, z) + path.clearance);
  return {
    pos: { x, y, z },
    look: { x: focus.x + lerp(from.look.x, to.look.x, u), y: base + lerp(from.look.y, to.look.y, u), z: focus.z + lerp(from.look.z, to.look.z, u) },
  };
}

/** Where the camera starts for each opening: the whole crane, or just its end (returning players). */
export function titleShotStart(kind: 'full' | 'short' | 'still' | 'none', path: TitlePath = TITLE_PATH): number {
  return kind === 'full' ? 0 : kind === 'short' ? path.crane - 3.5 : path.crane;
}

/*
 * The tour (11 Dec 2026, the creative director's): after the crane and a moment's hover over the square, the camera
 * flies the trail the way the Model Workshop's "Fly the trail" does (world.js: beside the path, 2.5 m to its left and
 * 5.5 m up, looking 16 m ahead at 2.2 m, at 4.2 m/s, eased behind its aim), dips to black at the trail's end, comes back
 * to the square, hovers, and flies again, for as long as the title is up.
 */

/** The trail the tour flies: its point and direction `s` metres along, and its length. */
export interface Trail {
  at(s: number): { x: number; z: number; tx: number; tz: number };
  length: number;
}

/**
 * A trail through `points` as a smooth curve (14 Dec 2026: the flight was choppy). The path's corners made the camera
 * turn in jolts as it passed each one; through a Catmull-Rom curve (centripetal, so it doesn't overshoot) sampled every
 * `step` metres, its heading changes a little every metre instead. Positions are along the curve by distance.
 */
export function smoothTrail(points: ReadonlyArray<{ x: number; z: number }>, step = 1): Trail {
  const P = points.filter((p, i) => i === 0 || Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) > 1e-6);
  const pts: Array<{ x: number; z: number }> = [];
  const at = (i: number) => P[Math.max(0, Math.min(P.length - 1, i))];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = i === 0 ? { x: 2 * P[0].x - P[1].x, z: 2 * P[0].z - P[1].z } : at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = i + 2 >= P.length ? { x: 2 * p2.x - p1.x, z: 2 * p2.z - p1.z } : at(i + 2);
    const knot = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.max(1e-4, Math.sqrt(Math.hypot(b.x - a.x, b.z - a.z)));
    const t1 = knot(p0, p1);
    const t2 = t1 + knot(p1, p2);
    const t3 = t2 + knot(p2, p3);
    const n = Math.max(2, Math.ceil(Math.hypot(p2.x - p1.x, p2.z - p1.z) / (step * 0.5)));
    for (let k = 0; k < n; k++) {
      const t = t1 + ((t2 - t1) * k) / n;
      const L = (a: { x: number; z: number }, b: { x: number; z: number }, ta: number, tb: number) => ({ x: ((tb - t) * a.x + (t - ta) * b.x) / (tb - ta), z: ((tb - t) * a.z + (t - ta) * b.z) / (tb - ta) });
      const A1 = L(p0, p1, 0, t1);
      const A2 = L(p1, p2, t1, t2);
      const A3 = L(p2, p3, t2, t3);
      const B1 = L(A1, A2, 0, t2);
      const B2 = L(A2, A3, t1, t3);
      pts.push(L(B1, B2, t1, t2));
    }
  }
  pts.push(P[P.length - 1]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const length = cum[cum.length - 1];
  return {
    length,
    at(sv: number) {
      const s = Math.max(0, Math.min(length, sv));
      let lo = 0;
      let hi = cum.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (cum[mid] <= s) lo = mid;
        else hi = mid;
      }
      const a = pts[lo];
      const b = pts[hi];
      const L = cum[hi] - cum[lo] || 1;
      const u = (s - cum[lo]) / L;
      return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, tx: (b.x - a.x) / L, tz: (b.z - a.z) / L };
    },
  };
}

export interface TitleTour {
  /** How long it hovers over the square before each flight (s). */
  hover: number;
  /** How long the hover takes to hand over to the flight (s). */
  blend: number;
  /** Flight speed along the trail (m/s). */
  speed: number;
  /** The camera's place beside the trail: to its left (m) and up from the ground at the trail (m). */
  side: number;
  up: number;
  /** Where it looks: this far further along (m), this high above the ground there (m). */
  ahead: number;
  lookUp: number;
  /** Where along the trail each flight starts, and how far short of its end it stops (m). */
  startS: number;
  endMargin: number;
  /** How long the dip to black at the trail's end takes each way (s). */
  dip: number;
  /** How far behind its aim the camera trails (m): the workshop eases toward it; here it's an average over this stretch. */
  lag: number;
}

export const TITLE_TOUR: TitleTour = { hover: 6, blend: 5, speed: 4.2, side: 2.5, up: 5.5, ahead: 16, lookUp: 2.2, startS: 10, endMargin: 8, dip: 0.9, lag: 4.5 };

/**
 * How much higher the flight must be `s` metres along to clear what stands by the trail (the gate, walls, roofs), as a
 * smooth curve (14 Dec 2026, the creative director: "very choppy when it flies over the gate"). The camera used to be
 * pushed up to each wall top the moment it was over it, a step in height and in its aim. Here the lift each metre needs
 * is worked out once, taken as the most needed anywhere from `before` metres back to `after` metres ahead (so it rises
 * before it gets there and comes down after), and smoothed twice: a gentle rise and fall, never short of what it needs.
 */
export function liftProfile(trail: Trail, ground: (x: number, z: number) => number, flyGround: (x: number, z: number) => number, tour: TitleTour = TITLE_TOUR, clearance = TITLE_PATH.clearance, before = 10, after = 18, blur = 9): (s: number) => number {
  const n = Math.ceil(trail.length) + 1;
  const need = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = trail.at(i);
    const cx = p.x - p.tz * tour.side;
    const cz = p.z + p.tx * tour.side;
    const want = Math.max(flyGround(cx, cz), flyGround(p.x, p.z)) + clearance + 0.8;
    need[i] = Math.max(0, want - (ground(p.x, p.z) + tour.up));
  }
  const win = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let j = Math.max(0, i - before); j <= Math.min(n - 1, i + after); j++) m = Math.max(m, need[j]);
    win[i] = m;
  }
  const box = (src: Float64Array): Float64Array => {
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      let c = 0;
      for (let j = Math.max(0, i - blur); j <= Math.min(n - 1, i + blur); j++) ((sum += src[j]), c++);
      out[i] = sum / c;
    }
    return out;
  };
  const smooth = box(box(win));
  return (sv: number) => {
    const x = Math.max(0, Math.min(n - 1, sv));
    const i = Math.floor(x);
    const k = x - i;
    return smooth[i] * (1 - k) + smooth[Math.min(n - 1, i + 1)] * k;
  };
}

/** The flight's shot `s` metres along: the workshop's offset and aim, averaged over the last `lag` metres. `lift`: liftProfile. */
export function flightShot(s: number, ground: (x: number, z: number) => number, trail: Trail, tour: TitleTour = TITLE_TOUR, clearance = TITLE_PATH.clearance, lift: ((s: number) => number) | null = null): TitleShot {
  const N = 8;
  const pos = { x: 0, y: 0, z: 0 };
  const look = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < N; i++) {
    const si = Math.max(0, s - (tour.lag * i) / (N - 1));
    const p = trail.at(si);
    const a = trail.at(si + tour.ahead);
    pos.x += p.x - p.tz * tour.side;
    pos.y += ground(p.x, p.z) + tour.up + (lift?.(si) ?? 0);
    pos.z += p.z + p.tx * tour.side;
    look.x += a.x;
    // Its aim rises a little with it, so the horizon stays steady over a wall.
    look.y += ground(a.x, a.z) + tour.lookUp + (lift?.(si) ?? 0) * 0.5;
    look.z += a.z;
  }
  for (const v of [pos, look]) {
    v.x /= N;
    v.y /= N;
    v.z /= N;
  }
  pos.y = Math.max(pos.y, ground(pos.x, pos.z) + clearance);
  return { pos, look };
}

const mix = (a: TitleShot, b: TitleShot, k: number): TitleShot => ({
  pos: { x: lerp(a.pos.x, b.pos.x, k), y: lerp(a.pos.y, b.pos.y, k), z: lerp(a.pos.z, b.pos.z, k) },
  look: { x: lerp(a.look.x, b.look.x, k), y: lerp(a.look.y, b.look.y, k), z: lerp(a.look.z, b.look.z, k) },
});

/** How long one flight takes (s). */
export const flightLength = (trail: Trail, tour: TitleTour = TITLE_TOUR): number => Math.max(1, (trail.length - tour.endMargin - tour.startS) / tour.speed);

/**
 * The title's shot `t` seconds in, with the tour: the crane and its hover (titleShot), then flights along the trail,
 * each followed by a dip to black, a cut back to the square and a hover. `veil` is the black over the world (0 to 1).
 * `still` (reduced motion): the settled shot, no tour.
 */
export function titleTourShot(
  t: number,
  ground: (x: number, z: number) => number,
  trail: Trail,
  path: TitlePath = TITLE_PATH,
  tour: TitleTour = TITLE_TOUR,
  still = false,
  /** What the flight keeps above: the ground, and what stands on it (TitleSequence adds buildings and walls). */
  flyGround: (x: number, z: number) => number = ground,
  /** The flight's smooth lift over what stands by the trail (liftProfile); without one, it keeps above flyGround as it goes. */
  lift: ((s: number) => number) | null = null,
): { shot: TitleShot; veil: number } {
  const first = path.crane + tour.hover;
  if (still || t < first) return { shot: titleShot(t, ground, path, still), veil: 0 };
  const fly = flightLength(trail, tour);
  const lap = fly + tour.dip + tour.hover;
  const u = (t - first) % lap;
  // The hover (the settled crane and its sway) keeps the title's own clock, so it never jumps while it's seen.
  const hover = titleShot(t, ground, path);
  if (u < fly) {
    const s = tour.startS + u * tour.speed;
    const flight = lift ? flightShot(s, ground, trail, tour, TITLE_PATH.clearance, lift) : flightShot(s, flyGround, trail, tour);
    const k = smoother(clamp01(u / tour.blend));
    const shot = k < 1 ? mix(hover, flight, k) : flight;
    // Fade out over the flight's last `dip` seconds.
    return { shot, veil: clamp01((u - (fly - tour.dip)) / tour.dip) };
  }
  // Back over the square, out of the black, and a hover before the next flight.
  return { shot: hover, veil: 1 - clamp01((u - fly) / tour.dip) };
}
