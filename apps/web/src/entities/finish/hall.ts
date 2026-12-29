/**
 * The hall that gear mirrors where there's no world round it: in the menus, at the forge, and on low graphics
 * (docs/gear-finish.md). Polished metal is only as good as what's in it, so this is a smith's hall seen from its middle, as
 * the evening comes in: tall leaded windows, posts and a tie beam on dim stone, tools hung in a row, the hearth lit, rafters
 * with a skylight between them, and flagstones with the light of all that on them.
 *
 * Painted as light (a window is far brighter than white) all the way round and up, half floats. Nothing of three's, so that
 * a worker can do it (grain.worker.ts).
 */
type Light = readonly [number, number, number];

interface Window {
  /** Which way it is (radians round, 0: +x, a quarter: +z), and half its width. */
  at: number;
  half: number;
  light: Light;
}
const RAD = Math.PI / 180;
const TAU = Math.PI * 2;
/** All round the walls, so there's always one for an arm or a blade to catch. */
const WINDOWS: Window[] = [
  { at: 62 * RAD, half: 0.2, light: [7.4, 6.7, 5.7] },
  { at: 118 * RAD, half: 0.11, light: [5.4, 5.1, 4.8] },
  { at: 172 * RAD, half: 0.13, light: [4.2, 4.6, 5.4] },
  { at: 268 * RAD, half: 0.17, light: [6.2, 5.7, 5.0] },
  { at: 330 * RAD, half: 0.19, light: [4.2, 4.6, 5.3] },
];
const HEARTH = 217 * RAD;
const LANTERNS: Array<[at: number, up: number]> = [[22 * RAD, 0.42], [91 * RAD, 0.5], [146 * RAD, 0.38], [294 * RAD, 0.46]];
/** Heights as tangents seen from the middle: the floor's edge, a window's sill and head, the tie beam, the eaves. */
const [FLOOR, SILL, HEAD, BEAM, EAVES] = [-0.3, 0.02, 0.98, 0.7, 1.12];
const POSTS = 9;

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const step = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Always the same number for the same stone. */
const stone = (a: number, b: number): number => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** How far round from one way to another, the short way. */
const round = (a: number, b: number): number => {
  const d = (a - b) % TAU;
  return d > Math.PI ? d - TAU : d < -Math.PI ? d + TAU : d;
};

const F = new Float32Array(1);
const U = new Uint32Array(F.buffer);
/** A number of 0 or more as a half float. */
export function halfFloat(v: number): number {
  F[0] = v;
  const e = ((U[0] >> 23) & 255) - 112;
  return e <= 0 ? 0 : e > 30 ? 0x7bff : (e << 10) | ((U[0] >> 13) & 1023);
}

/** The hall as an all-round picture `W` wide and half as high: four half floats a pixel, from straight down to straight up. */
export function paintHall(W: number): Uint16Array<ArrayBuffer> {
  const H = W / 2;
  const out = new Uint16Array(W * H * 4);
  /** A pixel, in radians: every edge is as soft as that. */
  const px = TAU / W;
  /** Inside (1) or outside (0) of an edge this far off (below 0: in). */
  const within = (d: number): number => Math.max(0, Math.min(1, 0.5 - d / px));
  const c: [number, number, number] = [0, 0, 0];
  const lay = (r: number, g: number, b: number, k: number): void => {
    if (k <= 0) return;
    c[0] += (r - c[0]) * k;
    c[1] += (g - c[1]) * k;
    c[2] += (b - c[2]) * k;
  };
  const add = (r: number, g: number, b: number, k: number): void => {
    c[0] += r * k;
    c[1] += g * k;
    c[2] += b * k;
  };

  const wall = (lon: number, v: number): void => {
    // Coursed stone, no two alike, darker into the corners by the floor and the roof.
    const row = Math.floor(v / 0.085);
    const along = lon / 0.17 + (row & 1) * 0.5;
    const each = stone(Math.floor(along), row);
    const joint = Math.min((along - Math.floor(along)) * 0.17, (1 - along + Math.floor(along)) * 0.17, v - row * 0.085, (row + 1) * 0.085 - v);
    const dim = mix(0.55, 1, step(FLOOR, 0.25, v)) * mix(1, 0.6, step(0.6, EAVES, v)) * (0.75 + 0.5 * each) * mix(0.6, 1, step(0, 0.009, joint));
    c[0] = 0.24 * dim;
    c[1] = 0.228 * dim;
    c[2] = 0.232 * dim;
    // Oak boards along the bottom, under a rail.
    if (v < 0) {
      const plank = lon / 0.105;
      const gap = Math.abs(plank - Math.round(plank)) * 0.105;
      const k = (0.7 + 0.6 * stone(Math.floor(plank), 3)) * mix(0.35, 1, step(0, 0.007, gap));
      lay(0.15 * k, 0.1 * k, 0.066 * k, within(v + 0.012));
      lay(0.2, 0.145, 0.1, within(Math.abs(v + 0.006) - 0.008));
    }
    // Hammers and tongs, hung in a row between two of the windows.
    const rack = round(lon, 296 * RAD) + 0.21;
    if (rack > 0 && rack < 0.36 && v > 0.04 && v < 0.36) {
      const n = Math.floor(rack / 0.06);
      const x = rack - (n + 0.5) * 0.06;
      const low = 0.08 + 0.09 * stone(n, 9);
      lay(0.03, 0.022, 0.016, Math.max(within(Math.abs(x) - 0.0045) * within(Math.abs(v - (low + 0.3) / 2) - (0.3 - low) / 2), within(Math.abs(v - 0.3) - 0.006)));
      lay(0.34, 0.33, 0.35, within(Math.abs(x) - 0.012 - 0.008 * stone(n, 5)) * within(Math.abs(v - low) - 0.013 - 0.008 * stone(n, 7)));
    }
    for (const w of WINDOWS) {
      const x = round(lon, w.at);
      if (Math.abs(x) > w.half + 0.4) continue;
      // The light it lets in, on the stone round it.
      const near = Math.hypot(Math.max(0, Math.abs(x) - w.half), Math.max(0, SILL - v, v - HEAD));
      add(w.light[0], w.light[1], w.light[2], 0.035 * Math.exp(-((near / 0.13) ** 2)));
      // A pointed head: two arcs, each struck from the other side's foot.
      const spring = HEAD - w.half * 1.5;
      const side = v < spring ? Math.abs(x) - w.half : Math.hypot(Math.abs(x) + w.half * 0.62, v - spring) - w.half * 1.62;
      const edge = Math.max(side, SILL - v);
      lay(0.3 + 0.06 * w.light[0], 0.28 + 0.06 * w.light[1], 0.27 + 0.06 * w.light[2], within(edge - 0.028));
      // Sky, paling down to the evening along the hills.
      const hills = 0.1 + 0.022 * Math.sin(lon * 9 + 1) + 0.012 * Math.sin(lon * 23);
      const sky = mix(1.18, 0.62, step(0.12, 0.95, v));
      const land = within(v - hills);
      const [r, g, b] = [w.light[0] * sky * mix(1.08, 0.86, v), w.light[1] * sky * mix(1, 0.95, v), w.light[2] * sky * mix(0.86, 1.1, v)];
      lay(mix(r, 0.42, land), mix(g, 0.36, land), mix(b, 0.36, land), within(edge));
      // Leaded: a mullion, and bars across.
      const bar = (v - SILL) / 0.155;
      const lead = Math.min(Math.abs(x) - (w.half > 0.15 ? 0.011 : 0.007), Math.abs(bar - Math.round(bar)) * 0.155 - 0.006, w.half > 0.15 ? Math.abs(Math.abs(x) - w.half * 0.5) - 0.005 : 1);
      lay(0.05, 0.045, 0.045, within(lead) * within(edge));
    }
    // Posts, lit down one side, and the tie beam they carry.
    const post = ((lon / TAU) * POSTS + 0.06) % 1;
    const x = (post < 0 ? post + 1 : post) - 0.5;
    const across = x * (TAU / POSTS);
    if (WINDOWS.every((w) => Math.abs(round(lon, w.at)) > w.half + 0.03) && Math.abs(round(lon, HEARTH)) > 0.5) {
      lay(0.062, 0.043, 0.03, within(Math.abs(across) - 0.036));
      lay(0.24, 0.18, 0.13, within(Math.abs(across - 0.03) - 0.006));
    }
    if (WINDOWS.every((w) => Math.abs(round(lon, w.at)) > w.half + 0.02)) {
      lay(0.056, 0.039, 0.028, within(Math.abs(v - BEAM) - 0.04));
      lay(0.21, 0.155, 0.11, within(Math.abs(v - BEAM + 0.036) - 0.006));
    }
    hearth(lon, v);
  };

  const hearth = (lon: number, v: number): void => {
    const x = round(lon, HEARTH);
    if (Math.abs(x) > 0.62) return;
    // Its hood, drawing in to the chimney.
    const hood = mix(0.46, 0.2, step(0.24, EAVES, v));
    if (v > 0.2) {
      const k = 0.75 + 0.5 * stone(Math.floor(x / 0.12 + (Math.floor(v / 0.075) & 1) * 0.5), Math.floor(v / 0.075));
      lay(0.15 * k, 0.112 * k, 0.09 * k, within(Math.abs(x) - hood));
      lay(0.46, 0.27, 0.15, within(Math.abs(v - 0.225) - 0.016) * within(Math.abs(x) - 0.47));
    }
    // The arch, its stones red with the light under them.
    const arch = v < 0 ? Math.abs(x) - 0.35 : Math.hypot(x, v * 1.75) - 0.35;
    const joint = Math.abs(((Math.atan2(v * 1.75, x) / 0.24) % 1) - 0.5) < 0.42 ? 1 : 0.6;
    lay(0.52 * joint, 0.25 * joint, 0.12 * joint, within(arch - 0.055) * within(v - 0.24));
    // Flame thinning into the dark of the flue, over a bed of coals.
    const up = (v - FLOOR) / 0.5;
    const lick = 0.75 + 0.25 * Math.sin(x * 31 + 2) * Math.sin(x * 13 + v * 16);
    const flame = Math.max(0, 1 - up * 1.35 * (1.25 - 0.5 * Math.cos(x * 4)) * (1.3 - 0.4 * lick));
    const coal = within(v + 0.17 - 0.018 * Math.sin(x * 21) - 0.012 * Math.sin(x * 47 + 1)) * (0.45 + 0.9 * stone(Math.floor(x / 0.03), Math.floor(v / 0.024)));
    lay(0.09 + 4.6 * flame + 3.4 * coal, 0.03 + 1.75 * flame ** 1.25 + 1.25 * coal, 0.012 + 0.42 * flame ** 1.8 + 0.22 * coal, within(arch));
  };

  const roof = (x: number, z: number): void => {
    // Boards, with the rafters under them and the purlins across.
    const board = 0.75 + 0.5 * stone(Math.floor(x / 0.11), 1);
    const far = Math.hypot(x, z);
    const dim = board * mix(1, 0.5, step(0.3, 1.1, far));
    c[0] = 0.24 * dim;
    c[1] = 0.188 * dim;
    c[2] = 0.15 * dim;
    // The skylight, with its bars, and the light it throws along the rafters.
    const [sx, sz] = [x - 0.04, z - 0.12];
    const sky = Math.max(Math.abs(sx) - 0.52, Math.abs(sz) - 0.36);
    add(3.6, 3.4, 3.1, 0.04 * Math.exp(-((Math.max(0, sky) / 0.14) ** 2)));
    lay(3.9, 3.7, 3.45, within(sky * 0.9));
    const [bx, bz] = [sx / 0.173, sz / 0.24];
    lay(0.07, 0.06, 0.055, Math.max(within(Math.abs(bx - Math.round(bx)) * 0.173 - 0.012), within(Math.abs(bz - Math.round(bz)) * 0.24 - 0.012)) * within(sky * 0.9));
    const rafter = x / 0.36 - 0.61;
    const off = Math.abs(rafter - Math.round(rafter)) * 0.36;
    lay(0.05, 0.035, 0.026, within(off - 0.034) * (1 - within(sky * 0.9)));
    lay(0.03, 0.022, 0.017, within(Math.abs(Math.abs(z) - 0.7) - 0.04));
  };

  const floor = (x: number, z: number, lon: number): void => {
    const row = Math.floor(z / 0.19);
    const u = x / 0.25 + stone(row, 2);
    const flag = stone(Math.floor(u), row);
    const joint = Math.min((u - Math.floor(u)) * 0.25, (1 - u + Math.floor(u)) * 0.25, z - row * 0.19, (row + 1) * 0.19 - z);
    const k = (0.7 + 0.6 * flag) * mix(0.45, 1, step(0, 0.012, joint));
    const far = Math.hypot(x, z);
    c[0] = 0.15 * k;
    c[1] = 0.128 * k;
    c[2] = 0.114 * k;
    // The windows lie across the flags in long panes of light, and the hearth's glow in front of it.
    for (const w of WINDOWS) {
      const s = round(lon, w.at);
      const pane = step(w.half * 1.25, w.half * 0.8, Math.abs(s)) * step(0.22, 0.4, far) * step(0.95, 0.7, far) * (Math.abs(s) < 0.014 ? 0.3 : 1);
      add(w.light[0], w.light[1] * 0.92, w.light[2] * 0.82, 0.075 * pane * k);
    }
    add(1, 0.36, 0.1, 1.15 * k * Math.exp(-((round(lon, HEARTH) / 0.5) ** 2)) * step(0.1, 0.95, far));
  };

  for (let j = 0; j < H; j++) {
    const lat = ((j + 0.5) / H - 0.5) * Math.PI;
    const v = Math.tan(lat);
    for (let i = 0; i < W; i++) {
      const lon = ((i + 0.5) / W - 0.5) * TAU;
      if (v > EAVES) roof((Math.cos(lon) / v) * EAVES, (Math.sin(lon) / v) * EAVES);
      else if (v < FLOOR) floor((Math.cos(lon) / v) * FLOOR, (Math.sin(lon) / v) * FLOOR, lon);
      else wall(lon, v);
      // The fire warms that whole side of the hall, and a lantern the wall behind it.
      const fire = Math.exp(-((round(lon, HEARTH) / 0.75) ** 2) - ((v + 0.05) / 0.75) ** 2);
      add(0.2, 0.075, 0.022, fire);
      for (const [at, up] of LANTERNS) {
        const d = Math.hypot(round(lon, at), v - up);
        if (d > 0.4) continue;
        add(0.75, 0.42, 0.17, Math.exp(-((d / 0.11) ** 2)));
        lay(9, 5.6, 2.5, within(d - 0.02));
      }
      const o = (j * W + i) * 4;
      out[o] = halfFloat(c[0]);
      out[o + 1] = halfFloat(c[1]);
      out[o + 2] = halfFloat(c[2]);
      out[o + 3] = 0x3c00;
    }
  }
  return out;
}
