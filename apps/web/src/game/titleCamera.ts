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
