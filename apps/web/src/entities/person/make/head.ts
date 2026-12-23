/**
 * A smith's head (docs/gear-finish.md, "The smiths"): skull, brow, nose, lids, lips, jaw, ears and neck, sculpted here in
 * code, with real eyes in it, and brows, hair and a beard laid lock by lock. It stands where the mannequin's own head was
 * and is no bigger, so every helmet fits it as before.
 *
 * Measured from the middle of the head: +x its left, +y up, +z the way it looks, in metres, for a head 25.8 cm tall.
 */
import * as THREE from 'three';
import { Billet } from '../../finish/Billet';
import { ball, bell, block, clamp, egg, join, lerp, mottle, onSkin, open, outward, press, ramp, reach, rod, type Field } from './field';

const RAD = Math.PI / 180;
export type RGB = [number, number, number];

/** What a spot of a head is, for its material (person/index.ts). */
export const FLESH = 0;
export const EYE = 1;
export const HAIR = 2;
export const DARK = 3;

export interface Face {
  skin: string;
  hair: string;
  beard?: string;
  eyes: string;
  /** 0: soft and narrow, 1: broad and heavy-boned. */
  heavy: number;
  /** Lips: how full, and how far from the skin's own colour. */
  lips: number;
  /** Hair swept back short, or drawn up into a bun. */
  cut: 'swept' | 'bun';
}

/** The middle of an eye, and its size. */
const EX = 0.0315;
const EY = -0.001;
const EZ = 0.0545;
const ER = 0.0138;
/** Its opening, by the angle round the head's middle: where it's centred, and to each corner (degrees). */
const EC = 25.6;
const EW = 11.3;

/** The lids' edges at an angle round the head (u: -1 the inner corner, 1 the outer). */
function lids(deg: number, f: Face): { u: number; up: number; low: number } {
  const u = (deg - EC) / EW;
  const k = clamp(Math.abs(u), 0, 1);
  const lift = 0.0009 * u + 0.0004 * (1 - f.heavy) * u;
  const skew = clamp(u + 0.12, -1, 1);
  return {
    u,
    up: EY + lift + lerp(0.0057, 0.0047, f.heavy) * (1 - Math.abs(skew) ** 2.3) * (1 - k ** 8),
    low: EY + lift - lerp(0.0045, 0.004, f.heavy) * (1 - Math.abs(clamp(u - 0.1, -1, 1)) ** 2.5) * (1 - k ** 8),
  };
}
/** The mouth: its line, and the lips' outer edges, at an angle round the head (degrees). */
const MOUTH = 19;
function mouth(deg: number, f: Face): { line: number; up: number; low: number } {
  const k = clamp(deg / MOUTH, 0, 1);
  const line = -0.0655 - 0.0014 * k * k + 0.0008 * bell(deg, 0, 3);
  const full = lerp(1.12, 0.84, f.heavy) * f.lips;
  return {
    line,
    up: line + full * (0.0086 * (1 - k ** 1.7) + 0.0011 * bell(deg, 3.8, 2.2) - 0.0008 * bell(deg, 0, 1.8)) + 0.0002,
    low: line - full * 0.0122 * (1 - k ** 2.4) - 0.0002,
  };
}
/** The jaw's lower edge at an angle round the head: chin, up to the corner of the jaw, and on round the nape. */
const jawline = (deg: number, f: Face): number => {
  const pts: Array<[number, number]> = [[0, -0.1165], [16, -0.1155], [34, -0.1085], [55, -0.097], [76, -0.083], [96, -0.0715], [116, -0.0735], [180, -0.084]];
  const up = (1 - f.heavy) * 0.0075 * ramp(80, 20, deg);
  for (let i = 1; i < pts.length; i++) if (deg <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], ramp(pts[i - 1][0], pts[i][0], deg)) + up;
  return pts[pts.length - 1][1];
};

/** Head and neck as one form. */
export function headField(f: Face): Field {
  const h = f.heavy;
  const wide = lerp(0.945, 1, h);
  const jw = lerp(0.0425, 0.0495, h);
  const jr = lerp(0.0125, 0.0155, h);
  const nk = lerp(0.0425, 0.0595, h);
  return (X, y, z) => {
    const x = Math.abs(X);
    // The skull, the brow and the block of the face.
    let d = block(x, y - 0.026, z + 0.03, 0.0765 * wide, 0.0925, 0.0905, 2.45);
    d = join(d, block(x, y - 0.042, z - 0.008, 0.0615 * wide, 0.052, 0.063, 2.3), 0.03);
    if (y < 0.075) {
      d = join(d, egg(x, y + 0.038, z - 0.018, 0.0555 * wide, 0.08, 0.0605), 0.03);
      if (y > -0.13) {
        // Jaw and chin.
        d = join(d, rod(x, y, z, jw, -0.056, -0.006, lerp(0.0125, 0.019, h), lerp(-0.0985, -0.1055, h), 0.0555, jr, lerp(0.0115, 0.0145, h)), 0.022);
        d = join(d, egg(x, y + lerp(0.0965, 0.104, h), z - 0.0665, lerp(0.0155, 0.0225, h), lerp(0.0142, 0.015, h), lerp(0.0185, 0.0205, h)), 0.016);
        // Cheekbones, the cheeks under them, and the round of the mouth over the teeth.
        d = join(d, egg(x - 0.0445 * wide, y + 0.0165, z - 0.044, 0.0185, 0.0122, 0.0232), lerp(0.03, 0.022, h));
        d = join(d, egg(x - 0.05 * wide, y - 0.004, z - 0.026, 0.0165, 0.016, 0.024), 0.026);
        d = join(d, egg(x - 0.034, y + 0.045, z - 0.044, 0.021, 0.027, 0.0235), 0.024);
        d = join(d, egg(x, y + 0.064, z - 0.058, 0.03, 0.0245, 0.027), 0.018);
      }
      // The brow's ridge, in two runs so it turns round the eye.
      const br = lerp(0.0074, 0.0096, h);
      d = join(d, Math.min(rod(x, y, z, 0.007, 0.0185, 0.0742, 0.03, 0.0228, 0.0662, br * 0.95, br), rod(x, y, z, 0.03, 0.0228, 0.0662, 0.0515, 0.014, 0.0432, br, br * 0.85)), 0.013);
      if (z > 0.02 && y > -0.03) {
        // The sockets, and the lids over the eyes in them.
        d = press(d, -egg(x - EX, y - EY + 0.0005, z - 0.0815, 0.0195, 0.0122, 0.0175) * -1, 0.011);
      }
      if (z > 0.03) {
        // The nose: bridge, tip, wings, and the pillar between the nostrils.
        d = join(d, rod(x, y, z, 0, 0.0125, 0.0698, 0, lerp(-0.0245, -0.026, h), lerp(0.0975, 0.1022, h), lerp(0.0052, 0.0064, h), lerp(0.0064, 0.0082, h)), 0.0095);
        d = join(d, ball(x, y + lerp(0.0298, 0.0315, h), z - lerp(0.0995, 0.1045, h), lerp(0.0088, 0.0108, h)), 0.0085);
        d = join(d, egg(x - lerp(0.0104, 0.0122, h), y + lerp(0.0352, 0.0372, h), z - lerp(0.0895, 0.0935, h), lerp(0.006, 0.007, h), 0.0064, 0.0095), 0.0055);
        d = join(d, rod(x, y, z, 0, lerp(-0.034, -0.0355, h), lerp(0.0985, 0.1035, h), 0, lerp(-0.041, -0.0428, h), 0.0865, 0.0044, 0.0046), 0.006);
        // The fold from the nose's wing to the mouth's corner.
        d = press(d, rod(x, y, z, 0.0185, -0.034, 0.0925, 0.0315, -0.064, 0.0775, 0.0016, 0.0012), 0.0085);
        // Lips, and the line between them.
        const full = lerp(1.1, 0.86, h) * f.lips;
        d = join(d, rod(x, y, z, 0, -0.0607, 0.0885, 0.0252, -0.0668, 0.0722, 0.0046 * full, 0.0014), 0.0052);
        d = join(d, rod(x, y, z, 0, -0.0718, 0.0862, 0.0238, -0.0675, 0.0728, 0.0056 * full, 0.0016), 0.0066);
        d = press(d, rod(x, y, z, 0, -0.0653, 0.095, 0.0258, -0.0669, 0.0762, 0.0009, 0.0007), 0.0034);
        // Two dimples: under the nose, and under the lower lip.
        d = press(d, rod(x, y, z, 0, -0.0485, 0.0925, 0, -0.0555, 0.0948, 0.0012, 0.0012), 0.0045);
        d = press(d, egg(x, y + 0.0845, z - 0.0905, 0.016, 0.0036, 0.006), 0.011);
      }
      if (z > 0.03 && y > -0.03 && y < 0.03) {
        const ex = x - EX;
        const ey = y - EY;
        const ez = z - EZ;
        const r = Math.sqrt(ex * ex + ey * ey + ez * ez);
        d = join(d, r - (ER + 0.0023), 0.0042);
        const deg = Math.atan2(x, z) / RAD;
        const l = lids(deg, f);
        if (Math.abs(l.u) < 1.02) d = Math.max(d, -Math.max(y - l.up, l.low - y, (Math.abs(l.u) - 1) * 0.02, EZ + 0.002 - z));
        d = Math.min(d, r - (ER - 0.0007));
      }
    }
    if (y < -0.02) {
      // The neck, leaning forward to the head, with the two cords from behind the ears to the breastbone.
      const t = clamp((-0.06 - y) / 0.13, -0.3, 1.2);
      const cz = lerp(-0.024, -0.04, t);
      const base = ramp(-0.15, -0.205, y);
      const rx = nk * (1 + 0.42 * base);
      const rz = nk * lerp(1.0, 1.06, t) * (1 + 0.08 * base);
      const nx = x / rx;
      const nz = (z - cz) / rz;
      const neck = Math.max((Math.sqrt(nx * nx + nz * nz) - 1) * Math.min(rx, rz), y - 0.0);
      d = join(d, neck, 0.02);
      d = join(d, rod(x, y, z, 0.05 * lerp(0.92, 1.1, h), -0.052, -0.034, 0.0105, -0.198, lerp(0.004, 0.012, h), lerp(0.0075, 0.0105, h), lerp(0.006, 0.0085, h)), 0.014);
      if (h > 0.5) d = join(d, egg(x, y + 0.142, z - (cz + rz - 0.0035), 0.0085, 0.0125, 0.0075), 0.012);
    }
    return d;
  };
}

/** The angles round the head its columns stand at: close together over the eyes and the mouth. */
const HALF = [0, 1.7, 3.5, 5.3, 7.1, 8.9, 10.8, 12.9, EC - EW, 17.6, 19.6, 22.2, 25, 28, 31, 33.8, EC + EW, 39, 43, 48, 54, 61, 69, 78, 88, 99, 111, 124, 138, 153, 167, 180];

interface Ring {
  /** Its height at an angle round the head (degrees), or null: it's made from the rings either side of it. */
  y: ((deg: number) => number) | null;
  /** Where on the head's axis it's cast from, and how far up (degrees). */
  z: number;
  up?: number;
}

function rings(f: Face): Ring[] {
  const out: Ring[] = [];
  // The crown.
  for (const up of [89.5, 75, 62, 50, 39, 29]) out.push({ y: () => 0.046, z: lerp(0, -0.03, up / 90), up });
  const flat = (y: number, back = 0.92): Ring => ({ y: (deg) => y * lerp(1, back, ramp(60, 130, deg)), z: 0 });
  for (const y of [0.071, 0.058, 0.046, 0.036, 0.0282, 0.0216, 0.0154]) out.push(flat(y));
  // Over the eye the rings follow its lids; away from it they spread out evenly again.
  const near = (deg: number): number => 1 - ramp(1.02, 1.5, Math.abs((deg - EC) / EW));
  const lid = (plain: number, at: (l: { up: number; low: number }) => number): Ring => ({ y: (deg) => lerp(plain * lerp(1, 0.92, ramp(60, 130, deg)), at(lids(clamp(deg, EC - EW, EC + EW), f)), near(deg)), z: 0 });
  out.push(
    lid(0.0106, (l) => l.up + 0.0044),
    lid(0.0078, (l) => l.up + 0.0021),
    lid(0.0052, (l) => l.up + 0.0003),
    lid(0.0028, (l) => l.up - 0.0003),
    lid(0.0002, (l) => (l.up + l.low) / 2),
    lid(-0.0024, (l) => l.low + 0.0003),
    lid(-0.005, (l) => l.low - 0.0003),
    lid(-0.0078, (l) => l.low - 0.0021),
  );
  for (const y of [-0.0112, -0.0165, -0.0222, -0.0278, -0.0328, -0.0375, -0.0418, -0.0452, -0.0492]) out.push(flat(y));
  // Round the mouth, the lips.
  const lip = (plain: number, at: (m: { line: number; up: number; low: number }) => number): Ring => ({ y: (deg) => lerp(at(mouth(Math.min(deg, MOUTH), f)), plain, ramp(MOUTH, MOUTH + 12, deg)) * lerp(1, 0.92, ramp(60, 130, deg)), z: 0 });
  out.push(
    lip(-0.0525, (m) => m.up + 0.0024),
    lip(-0.0558, (m) => m.up),
    lip(-0.0592, (m) => (m.up + m.line) / 2),
    lip(-0.0626, (m) => m.line + 0.0005),
    lip(-0.066, (m) => m.line - 0.0005),
    lip(-0.0694, (m) => (m.low + m.line) / 2),
    lip(-0.0728, (m) => m.low),
    lip(-0.0762, (m) => m.low - 0.0028),
  );
  // Down to the jaw's edge, under it, and down the neck.
  const from = out[out.length - 1].y!;
  for (const k of [0.2, 0.42, 0.62, 0.8, 0.92, 1]) out.push({ y: (deg) => lerp(from(deg), jawline(deg, f), k), z: 0 });
  out.push({ y: null, z: 0 }, { y: null, z: 0 });
  for (const [k, y] of [[0.0, 0], [0.24, -0.137], [0.5, -0.153], [0.74, -0.17], [0.9, -0.187], [1, -0.202]]) out.push({ y: (deg) => (k === 0 ? jawline(deg, f) - 0.0135 : lerp(jawline(deg, f) - 0.0135, y, clamp(k * 1.25, 0, 1))), z: -0.012 - 0.02 * k });
  return out;
}

const hex = (s: string): RGB => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255) as RGB;
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const tone = (a: RGB, k: number): RGB => [clamp(a[0] * k, 0, 1), clamp(a[1] * k, 0, 1), clamp(a[2] * k, 0, 1)];

export interface Painted {
  billet: Billet;
  /** A colour for each point laid. */
  paint: RGB[];
  /** The way a point faces, where the sculpted form knows better than the faces laid on it. */
  face: Array<[number, number, number] | undefined>;
}
const lay = (): Painted => ({ billet: new Billet(), paint: [], face: [] });

export interface Sculpt {
  /** Head, neck, ears, eyes, brows and beard. */
  head: Painted;
  /** What a helmet hides. */
  hair: Painted;
}

/** Where the hair begins at an angle round the head: over the brow, back at the temples, round the ears, down the nape. */
export const hairline = (deg: number, f: Face): number => {
  const pts: Array<[number, number]> = f.heavy > 0.5 ? [[0, 0.07], [18, 0.072], [34, 0.062], [48, 0.04], [60, 0.02], [72, 0.006], [84, 0.022], [100, 0.016], [114, -0.026], [135, -0.066], [180, -0.076]] : [[0, 0.069], [9, 0.0735], [24, 0.071], [38, 0.054], [50, 0.034], [62, 0.013], [73, -0.004], [84, 0.016], [102, 0.012], [116, -0.022], [135, -0.056], [180, -0.066]];
  for (let i = 1; i < pts.length; i++) if (deg <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], ramp(pts[i - 1][0], pts[i][0], deg));
  return pts[pts.length - 1][1];
};
/** The middle of a brow, from the nose (0) out to the temple (1). */
const browline = (k: number, f: Face): number => lerp(0.0172, 0.0236, ramp(0, 0.6, k)) - lerp(0.0062, 0.0085, f.heavy) * ramp(0.62, 1, k) + (1 - f.heavy) * 0.002;
/** Where a beard grows, 0..1. */
function bearded(x: number, y: number, z: number, f: Face): number {
  if (!f.beard) return 0;
  const deg = Math.abs(Math.atan2(x, z)) / RAD;
  const m = mouth(Math.min(deg, MOUTH), f);
  // Its upper edge: under the nose, down past the mouth's corner, and up the jaw to the hair in front of the ear.
  const top = deg < 12 ? -0.0462 : deg < 30 ? lerp(-0.0462, -0.058, ramp(12, 30, deg)) : deg < 62 ? lerp(-0.058, -0.036, ramp(30, 62, deg)) : lerp(-0.036, 0.02, ramp(62, 76, deg));
  if (deg > 92) return 0;
  const lips = deg < MOUTH + 1 ? ramp(0.0022, 0.0002, Math.max(y - m.up, m.low - y)) : 0;
  return ramp(top + 0.007, top - 0.005, y) * ramp(jawline(deg, f) - 0.03, jawline(deg, f) - 0.018, y) * ramp(92, 84, deg) * (1 - lips);
}

export function sculpt(f: Face): Sculpt {
  const field = headField(f);
  const head = lay();
  const hair = lay();
  const skin = hex(f.skin);
  const locks = hex(f.hair);
  const whiskers = hex(f.beard ?? f.hair);
  const b = head.billet;
  const put = (p: Painted, x: number, y: number, z: number, u: number, v: number, c: RGB, shut = 0): number => {
    p.paint.push(c);
    return p.billet.point(x, y, z, u, v, shut);
  };

  // ---- the head and neck, ring by ring: half of it, and the other half its mirror
  const all = rings(f);
  const half: Array<Array<[number, number, number]>> = [];
  all.forEach((r, i) => {
    if (!r.y) return void half.push([]);
    const up = (r.up ?? 0) * RAD;
    half[i] = HALF.map((deg) => {
      const y = r.y!(deg);
      const a = deg * RAD;
      const dx = Math.sin(a) * Math.cos(up);
      const dy = Math.sin(up);
      const dz = Math.cos(a) * Math.cos(up);
      const t = reach(field, 0, y, r.z, dx, dy, dz, 0.17);
      return [dx * t, y + dy * t, r.z + dz * t];
    });
  });
  // Under the jaw: between its edge and the neck, drawn onto the form.
  for (let i = 0; i < all.length; i++) {
    if (all[i].y) continue;
    let a = i;
    let c = i;
    while (!all[a].y) a--;
    while (!all[c].y) c++;
    half[i] = HALF.map((_, k) => {
      const t = (i - a) / (c - a);
      const p = half[a][k];
      const q = half[c][k];
      return onSkin(field, lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t));
    });
  }
  // Where the form is steep (the nose's sides) cast points bunch and jump: let each settle between its neighbours, on the skin.
  const held = (i: number, k: number): number => {
    const p = half[i][k];
    return ramp(0.02, 0.012, Math.abs(p[1] + 0.02) - 0.012) * ramp(0.03, 0.022, p[0]) * ramp(0.02, 0.05, p[2]);
  };
  for (let pass = 0; pass < 14; pass++) {
    const next = half.map((r) => r.slice());
    for (let i = 1; i < half.length - 1; i++)
      for (let k = 0; k < HALF.length - 1; k++) {
        const w = held(i, k) * 0.55;
        if (w < 0.02) continue;
        const p = half[i][k];
        const l = k ? half[i][k - 1] : ([-half[i][1][0], half[i][1][1], half[i][1][2]] as const);
        const r = half[i][k + 1];
        const u = half[i - 1][k];
        const o = half[i + 1][k];
        const q: [number, number, number] = [0, 1, 2].map((a) => lerp(p[a], (l[a] + r[a] + u[a] + o[a]) / 4, w)) as [number, number, number];
        next[i][k] = onSkin(field, k ? q[0] : 0, q[1], q[2]);
        if (!k) next[i][k][0] = 0;
      }
    for (let i = 0; i < half.length; i++) half[i] = next[i];
  }
  const colour = (x: number, y: number, z: number): RGB => {
    const deg = Math.abs(Math.atan2(x, z)) / RAD;
    const ax = Math.abs(x);
    let c = skin;
    // Blood near the skin: nose, cheeks, ears and round the eyes. A little sallow at the jaw and the brow.
    const flush = 0.42 * bell(y, -0.034, 0.014) * bell(ax, 0, 0.018) * ramp(0.085, 0.1, z) + 0.3 * bell(y, -0.03, 0.02) * bell(ax, 0.042, 0.018) * ramp(0.02, 0.05, z) + 0.25 * bell(y, -0.012, 0.008) * bell(ax, 0.03, 0.014);
    c = mix(c, [c[0] * 1.03, c[1] * 0.74, c[2] * 0.68], clamp(flush, 0, 1));
    c = mix(c, [c[0] * 0.96, c[1] * 0.97, c[2] * 0.9], 0.6 * ramp(-0.075, -0.1, y));
    // Shadow in the sockets, over the lids.
    const l = lids(deg, f);
    if (z > 0.03) c = tone(c, 1 - ramp(1.3, 0.75, Math.abs(l.u)) * (0.18 * bell(y, l.up + 0.004, 0.0045) + 0.08 * bell(y, l.low - 0.004, 0.004)));
    if (z > 0.03 && Math.abs(l.u) <= 1.001) {
      if (y > l.up && y < l.up + 0.0011) c = mix(c, [0.09, 0.06, 0.045], 0.86 * ramp(-0.72, -0.25, l.u));
      else if (y < l.low && y > l.low - 0.0009) c = mix(c, [0.42, 0.24, 0.19], 0.45 * ramp(-1, -0.6, l.u));
    }
    // Lips.
    if (deg < MOUTH + 0.5 && z > 0.05) {
      const m = mouth(deg, f);
      const on = ramp(m.up + 0.0006, m.up - 0.0004, y) * ramp(m.low - 0.0006, m.low + 0.0004, y);
      c = mix(c, [skin[0] * 0.86, skin[1] * 0.56, skin[2] * 0.53], on * lerp(0.78, 0.5, f.heavy));
      c = tone(c, 1 - 0.55 * bell(y, m.line, 0.0011));
    }
    // The brows, under their own hairs.
    if (z > 0.02 && y > 0.008 && y < 0.036) {
      const k = clamp((deg - 7) / 34, 0, 1);
      const at = browline(k, f);
      c = mix(c, tone(whiskers, 0.85), lerp(0.6, 0.72, f.heavy) * bell(y, at, lerp(0.0036, 0.0022, k) * lerp(1, 1.15, f.heavy)) * ramp(4.5, 9, deg) * ramp(lerp(41, 45, f.heavy), lerp(33, 37, f.heavy), deg));
    }
    // The scalp and the jaw under hair.
    const line = hairline(deg, f);
    c = mix(c, tone(locks, 0.62), 0.96 * ramp(line - 0.004, line + 0.013, y) ** 1.6);
    c = mix(c, tone(whiskers, 0.7), 0.94 * bearded(x + 0.0015 * mottle(x * 300, y * 300, z * 300), y + 0.002 * mottle(y * 320, z * 320, x * 320), z, f));
    // Uneven, as skin is; and a smith's never quite clean.
    const soot = f.heavy > 0.5 ? 0.34 * ramp(0.15, 0.6, mottle(x * 46 + 7.2, y * 38 + 1.7, z * 46)) * (0.35 * bell(y, 0.05, 0.03) + bell(x, 0.052, 0.018) * bell(y, -0.026, 0.018)) : 0;
    c = mix(c, [0.16, 0.13, 0.11], soot);
    return tone(c, 1 + 0.035 * mottle(x * 90, y * 90, z * 90) + 0.02 * mottle(x * 340, y * 340, z * 340));
  };
  const last = HALF.length - 1;
  const grid: number[][] = half.map((row) => {
    const line: number[] = [];
    for (let k = -last; k <= last; k++) {
      const p = row[Math.abs(k)];
      const x = k < 0 ? -p[0] : p[0];
      const n = outward(field, x, p[1], p[2]);
      const shut = open(field, x, p[1], p[2], n) - 1;
      const deg = (k < 0 ? -HALF[-k] : HALF[k]) * RAD;
      const at = put(head, x, p[1], p[2], deg * 0.075, p[1], colour(x, p[1], p[2]), shut);
      head.face[at] = outward(field, x, p[1], p[2], 0.0011);
      line.push(at);
    }
    return line;
  });
  b.skin(grid.slice().reverse());

  // ---- eyes
  for (const s of [-1, 1]) eye(head, s, hex(f.eyes), put);
  // ---- ears
  for (const s of [-1, 1]) ear(head, s, f, skin, put);
  // ---- nostrils: two dark hollows under the tip
  b.stuff = DARK;
  for (const s of [-1, 1]) {
    const cx = s * lerp(0.0066, 0.0078, f.heavy);
    const cz = lerp(0.0935, 0.0975, f.heavy);
    // Straight up from below the nose to its skin.
    const under = (x: number, z: number): [number, number, number] => {
      let y = -0.0505;
      for (let i = 0; i < 40 && field(x, y, z) > 0.00004; i++) y += Math.max(0.00005, field(x, y, z) * 0.75);
      return [x, y - 0.00025, z];
    };
    const at = under(cx, cz);
    if (at[1] > -0.03) continue;
    const mid = put(head, at[0], at[1], at[2], 0, 0, [0.07, 0.03, 0.022], -0.6);
    const rim = Array.from({ length: 11 }, (_, i) => {
      const a = (i / 10) * Math.PI * 2;
      // A bean, narrow at the tip and turned in toward it.
      const l = Math.cos(a) * 0.0046;
      const w = Math.sin(a) * 0.0024 * (1 - 0.25 * Math.cos(a));
      const q = under(cx + s * (w - l * 0.38), cz + l);
      return put(head, q[0], q[1], q[2], 0, 0, [0.2, 0.09, 0.065], -0.4);
    });
    for (let i = 0; i < 10; i++) {
      if (s > 0) b.tri(rim[i], rim[i + 1], mid);
      else b.tri(rim[i + 1], rim[i], mid);
    }
  }
  b.stuff = FLESH;

  // ---- hair
  const lay1 = strands(field, f);
  lay1.brows(head, mix(tone(whiskers, 0.9), skin, 0.26 * (1 - f.heavy)));
  if (f.beard) lay1.beard(head, whiskers);
  lay1.crown(hair, locks);
  return { head, hair };
}

type Put = (p: Painted, x: number, y: number, z: number, u: number, v: number, c: RGB, shut?: number) => number;

/** An eye: a white ball with its iris and pupil in it as rings, so they stay sharp at any distance. */
function eye(p: Painted, s: number, iris: RGB, put: Put): void {
  const b = p.billet;
  b.stuff = EYE;
  const seg = 20;
  // How far round from straight ahead (degrees), and its colour there.
  const deep = tone(iris, 0.42);
  const pale = tone(iris, 1.45);
  const white: RGB = [0.83, 0.8, 0.75];
  const line: Array<[number, RGB]> = [[0, [0.015, 0.012, 0.01]], [9.5, [0.015, 0.012, 0.01]], [10.5, deep], [16, pale], [22, iris], [25, tone(iris, 0.3)], [27, mix(white, tone(iris, 0.5), 0.5)], [30, white], [44, white], [62, [0.76, 0.66, 0.6]], [84, [0.6, 0.42, 0.37]]];
  // It looks a little out, as eyes at rest do.
  const turn = s * 2.2 * RAD;
  const rows = line.map(([deg, c]) => {
    const a = deg * RAD;
    const r = ER * (1 + 0.03 * bell(deg, 0, 22));
    return Array.from({ length: seg + 1 }, (_, i) => {
      const t = (i / seg) * Math.PI * 2;
      const x = Math.sin(a) * Math.cos(t) * r;
      const y = Math.sin(a) * Math.sin(t) * r;
      const z = Math.cos(a) * r;
      const xx = x * Math.cos(turn) + z * Math.sin(turn);
      const zz = -x * Math.sin(turn) + z * Math.cos(turn);
      // The upper lid shades it.
      const shade = 1 - 0.5 * ramp(0.0005, 0.0062, y);
      const fleck = deg > 11 && deg < 24 ? 1 + 0.22 * Math.sin(t * 9 + deg) : 1;
      // The wet corner by the nose.
      const wet = ramp(0.55, 0.9, -s * Math.cos(t)) * ramp(34, 48, deg);
      return put(p, s * EX + xx, EY + y, EZ + zz, 0, 0, tone(mix(c, [0.7, 0.38, 0.33], wet), shade * fleck), 0);
    });
  });
  b.skin(rows, true);
  b.stuff = FLESH;
}

/** An ear: a shell folded round its rim, hollow in the middle, soft at the lobe. */
function ear(p: Painted, s: number, f: Face, skin: RGB, put: Put): void {
  const b = p.billet;
  b.stuff = FLESH;
  const at = new THREE.Vector3(0.0705 * lerp(0.95, 1, f.heavy), -0.0135, -0.0075);
  // Its own frame: up along its height (leaning back), back along its width (standing off the head), out from it.
  const up = new THREE.Vector3(0.06, 0.965, -0.24).normalize();
  const out = new THREE.Vector3(0.9, -0.02, 0.44).normalize();
  const back = new THREE.Vector3().crossVectors(out, up).normalize();
  if (back.z > 0) back.negate();
  const n = 26;
  const rim = (a: number): number => {
    // Round and full over the top, narrow at the lobe, nearly straight where it joins the cheek.
    const c = Math.cos(a);
    const t = Math.sin(a);
    const w = c > 0 ? 0.0215 : 0.0085;
    const h = t > 0 ? 0.0295 : 0.0315;
    return 1 / Math.sqrt((c / w) ** 2 + (t / h) ** 2) * (1 - 0.1 * bell(a > Math.PI ? a - Math.PI * 2 : a, -0.75, 0.35));
  };
  // From the middle out: how far (share of the rim), how high, how shut in.
  const rows: Array<[number, (a: number) => number, number]> = [
    [0.0, () => -0.0065, -0.75],
    [0.26, () => -0.006, -0.68],
    [0.44, (a) => -0.001 + 0.003 * Math.max(0, Math.cos(a)), -0.4],
    [0.58, (a) => 0.0036 * Math.max(0, Math.cos(a) * 0.9 + 0.35 * Math.sin(a)) + 0.0008, -0.1],
    [0.74, (a) => 0.0005 + 0.0016 * ramp(-0.4, -0.9, Math.sin(a)), -0.42],
    [0.88, (a) => 0.0046 * ramp(-0.95, -0.35, Math.sin(a)) + 0.0022, 0],
    [0.98, (a) => 0.0042 * ramp(-0.95, -0.35, Math.sin(a)) + 0.0008, 0],
    [1.0, () => -0.0022, -0.05],
    [0.86, () => -0.0058, -0.45],
    [0.5, () => -0.0135, -0.8],
  ];
  const v = new THREE.Vector3();
  const grid = rows.map(([k, h, shut]) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const r = rim(a) * k;
      v.copy(at).addScaledVector(back, Math.cos(a) * r - 0.0015).addScaledVector(up, Math.sin(a) * r).addScaledVector(out, h(a) + (Math.cos(a) > 0 ? 0.0045 * k * Math.cos(a) : -0.003 * k));
      const red = mix(skin, [skin[0] * 1.02, skin[1] * 0.7, skin[2] * 0.64], 0.42);
      return put(p, s * v.x, v.y, v.z, a * 0.02, r, tone(red, 1 + shut * 0.12), shut);
    }),
  );
  b.skin(grid, s > 0);
}

type V = THREE.Vector3;

/** Hair laid lock by lock over a head. */
function strands(field: Field, f: Face): { brows(p: Painted, c: RGB): void; beard(p: Painted, c: RGB): void; crown(p: Painted, c: RGB): void } {
  let seed = 7;
  const rnd = (): number => {
    seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x297a2d39) | 0;
    return ((seed ^ (seed >>> 12)) >>> 0) / 4294967296;
  };
  const surface = (deg: number, y: number, z0 = 0): V => {
    const a = deg * RAD;
    const t = reach(field, 0, y, z0, Math.sin(a), 0, Math.cos(a), 0.17);
    return new THREE.Vector3(Math.sin(a) * t, y, z0 + Math.cos(a) * t);
  };
  const normal = (v: V): V => new THREE.Vector3(...outward(field, v.x, v.y, v.z, 0.002));
  const settle = (v: V, off: number): V => new THREE.Vector3(...onSkin(field, v.x, v.y, v.z, off));

  /** Across a lock, from edge to edge: how far out, and how high. */
  const BIG = [[-1, -0.3], [-0.42, 0.78], [0.3, 0.92], [1, -0.3]] as const;
  const FINE = [[-1, -0.25], [0.05, 1], [1, -0.25]] as const;
  /** One lock along a path: a flat ribbon, round on top, that rises out of the skin, swells and then tapers. */
  const lock = (p: Painted, path: V[], up: V[], w: (t: number) => number, thick: number, c: RGB, o: { root?: number; tip?: number; fine?: boolean; rise?: number } = {}): void => {
    const b = p.billet;
    b.stuff = HAIR;
    const n = path.length - 1;
    const across = new THREE.Vector3();
    const along = new THREE.Vector3();
    const q = new THREE.Vector3();
    const u0 = rnd();
    const rows: number[][] = [];
    const cut = o.fine ? FINE : BIG;
    const rise = o.rise ?? 0.2;
    let run = 0;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      along.subVectors(path[Math.min(n, i + 1)], path[Math.max(0, i - 1)]).normalize();
      across.crossVectors(along, up[i]).normalize();
      const ww = w(t);
      const hh = thick * Math.min(1, ww / Math.max(1e-6, w(0.4))) * ramp(-0.06, rise, t);
      if (i) run += path[i].distanceTo(path[i - 1]);
      const shade = lerp(o.root ?? 0.72, o.tip ?? 1.12, ramp(0, 0.75, t));
      rows.push(
        cut.map(([x, h]) => {
          q.copy(path[i]).addScaledVector(across, x * ww).addScaledVector(up[i], h * hh);
          const side = Math.abs(x) === 1;
          p.paint.push(tone(c, shade * (side ? 0.74 : 1)));
          return b.point(q.x, q.y, q.z, u0 + x * ww, run, side ? -0.32 : t < 0.15 ? -0.25 : 0);
        }),
      );
    }
    b.skin(rows);
    b.stuff = FLESH;
  };
  /** A path over the skin from `at`, going the way `flow` points at each step, standing off it by `off`. */
  const comb = (at: V, len: number, n: number, off: (t: number) => number, flow: (v: V, nrm: V, t: number) => V): { path: V[]; up: V[] } => {
    const path: V[] = [];
    const up: V[] = [];
    let v = at.clone();
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const nrm = normal(v);
      path.push(v.clone().addScaledVector(nrm, off(t)));
      up.push(nrm);
      if (i === n) break;
      const go = flow(v, nrm, t);
      go.addScaledVector(nrm, -go.dot(nrm)).normalize();
      v = settle(v.clone().addScaledVector(go, len / n), 0);
    }
    return { path, up };
  };
  const shades = (c: RGB): RGB => tone(c, 0.86 + rnd() * 0.32);

  return {
    brows(p, c) {
      // Fine hairs that lie along the brow, up and out near the nose.
      for (const s of [-1, 1])
        for (let i = 0; i < 26; i++) {
          const k = Math.min(1, (i + rnd() * 0.6) / 25);
          const off = ((i * 0.618) % 1) * 2 - 1;
          const deg = lerp(6.5, lerp(35, 38, f.heavy), k);
          const wide = lerp(0.0021, 0.0007, ramp(0.25, 1, k)) * lerp(0.95, 1.25, f.heavy);
          const at = surface(s * deg, browline(k, f) + off * wide);
          const lean = lerp(0.8, -0.2, ramp(0, 0.55, k)) - off * 0.16;
          const { path, up } = comb(at, lerp(0.0085, 0.0105, k) * (0.85 + rnd() * 0.3), 3, (t) => -0.0004 + 0.0011 * Math.sin(Math.PI * Math.min(1, t * 1.1)), (v) => new THREE.Vector3(s, lean - 0.3 * ramp(0.6, 1, k), v.z > 0.05 ? -0.5 : -0.9));
          lock(p, path, up, (t) => lerp(0.0014, 0.0011, k) * lerp(0.95, 1.15, f.heavy) * (1 - ramp(0.4, 1, t) * 0.88), lerp(0.0003, 0.0005, f.heavy), shades(c), { root: 0.85, tip: 1, fine: true });
        }
    },
    beard(p, c) {
      for (const s of [-1, 1]) {
        // The jaw, from in front of the ear to the chin, in rows from under upward so each lies on the one below.
        for (let row = 5; row >= 0; row--)
          for (let i = 0; i < 11; i++) {
            const k = (i + (row % 2) * 0.5) / 11;
            const deg = lerp(3, 84, k);
            const top = deg < 30 ? lerp(-0.082, -0.064, ramp(6, 30, deg)) : lerp(-0.064, 0.012, ramp(30, 84, deg));
            const y = lerp(top, jawline(deg, f) - 0.004, row / 5.2) + (rnd() - 0.5) * 0.003;
            const at = surface(s * deg, y);
            // Short and close in front of the ear, long at the chin.
            const long = lerp(0.036, 0.021, k ** 0.8) * (0.85 + rnd() * 0.3);
            const { path, up } = comb(at, long, 4, (t) => -0.0016 + 0.0024 * ramp(0, 0.2, t) + lerp(0.0082, 0.002, k) * Math.sin(Math.PI * 0.62 * t), (v) => new THREE.Vector3(-s * 0.28 * k + (rnd() - 0.5) * 0.25, -1, 0.22 + 0.25 * (1 - k) - v.z * 0.4));
            lock(p, path, up, (t) => lerp(0.0062, 0.0036, k) * Math.sin(Math.PI * clamp(0.22 + t * 0.78, 0, 1)) ** 0.8, lerp(0.0028, 0.0014, k), shades(c), { fine: k > 0.55 });
          }
        // The moustache: out from under the nose and down past the mouth.
        for (let i = 0; i < 8; i++) {
          const k = i / 7;
          const at = surface(s * lerp(1, 15, k), lerp(-0.0498, -0.053, k) + (rnd() - 0.5) * 0.0008);
          const { path, up } = comb(at, lerp(0.02, 0.026, k), 5, (t) => -0.001 + 0.0018 * ramp(0, 0.2, t) + 0.0032 * Math.sin(Math.PI * 0.75 * t), (_v, _n, t) => new THREE.Vector3(s * lerp(1, 0.3, ramp(0.2, 0.9, t + k * 0.3)), lerp(-0.28, -1, ramp(0.1, 0.9, t + k * 0.3)), 0));
          lock(p, path, up, (t) => 0.0034 * Math.sin(Math.PI * clamp(0.25 + t * 0.75, 0, 1)) ** 0.8, 0.0018, shades(c), { fine: true });
        }
      }
    },
    crown(p, c) {
      if (f.cut === 'bun') {
        const knot = new THREE.Vector3(0, 0.07, -0.118);
        // Drawn back from the hairline all round, in two layers: a close one over the whole scalp, looser ones over it.
        for (const over of [0, 1]) {
          const n = over ? 34 : 60;
          for (let i = 0; i < n; i++) {
            const deg = ((i + 0.5 + (over ? rnd() * 0.5 : 0)) / n) * 360 - 180;
            const a = Math.abs(deg);
            const from = surface(deg, hairline(a, f) + (over ? 0.009 + rnd() * 0.012 : (rnd() - 0.6) * 0.005));
            const path: V[] = [];
            const up: V[] = [];
            const steps = 10;
            for (let k = 0; k <= steps; k++) {
              const t = k / steps;
              // Over the skull, not through it: up and back from the brow, back along the sides.
              const v = from.clone().lerp(knot, t).add(new THREE.Vector3(0, 0.052 * Math.sin(Math.PI * t) * ramp(150, 40, a), 0));
              const on = settle(v, 0);
              const nrm = normal(on);
              path.push(on.addScaledVector(nrm, -0.0022 + (0.003 + over * 0.0022) * ramp(0, 0.16, t) + (0.0052 + 0.003 * ((i * 7) % 3) * 0.5) * Math.sin(Math.PI * Math.min(0.72, t * 0.78))));
              up.push(nrm);
            }
            lock(p, path, up, (t) => lerp(over ? 0.0062 : 0.0104, 0.005, t) * lerp(0.42, 1, ramp(0, 0.2, t)), over ? 0.003 : 0.0034, shades(c), { root: 0.84, tip: 0.98, rise: 0.32, fine: !over });
          }
        }
        // The bun: coils wound round and over.
        const axis = new THREE.Vector3(0, 0.42, -0.9).normalize();
        const side = new THREE.Vector3(1, 0, 0);
        const over = new THREE.Vector3().crossVectors(axis, side).normalize();
        const heart = knot.clone().addScaledVector(axis, 0.013);
        for (let i = 0; i < 9; i++) {
          const start = (i / 9) * Math.PI * 2;
          const path: V[] = [];
          const up: V[] = [];
          for (let k = 0; k <= 11; k++) {
            const t = k / 11;
            const a = start + t * 3.6;
            const lat = lerp(-0.62, 1.35, t);
            const nrm = new THREE.Vector3().addScaledVector(side, Math.cos(a) * Math.cos(lat)).addScaledVector(over, Math.sin(a) * Math.cos(lat)).addScaledVector(axis, Math.sin(lat) * 0.8).normalize();
            path.push(heart.clone().addScaledVector(nrm, 0.0265));
            up.push(nrm);
          }
          lock(p, path, up, (t) => 0.0098 * (1 - 0.45 * t) * ramp(-0.05, 0.1, t), 0.0042, shades(c), { root: 0.8, tip: 1.05 });
        }
        // One loose lock before each ear, two strands that run together down the cheek.
        for (const s of [-1, 1])
          for (let j = 0; j < 2; j++) {
            const { path, up } = comb(
              surface(s * (60 + j * 1.5), hairline(60, f) + 0.013 - j * 0.0012),
              0.058 - j * 0.012,
              9,
              (t) => -0.0015 + 0.0028 * ramp(0, 0.12, t) + (0.0044 - j * 0.0006) * Math.sin(Math.PI * Math.min(1, t * 1.02)) ** 0.7,
              (_v, _n, t) => new THREE.Vector3(0, -1, 0.42 * Math.sin(t * 5 + 0.4) - 0.1 - j * 0.03),
            );
            lock(p, path, up, (t) => 0.0019 * (1 - ramp(0.4, 1, t) * 0.92), 0.0009, shades(c), { root: 0.9, tip: 1.05, fine: true });
          }
        return;
      }
      // Swept back: long locks that lie on one another from the brow to the nape.
      const roots: Array<{ at: V; long: number; high: number; w: number; edge: number }> = [];
      const o = new THREE.Vector3(0, 0.03, -0.028);
      /** A root on the scalp: `el` degrees up from the brow, over the crown and down behind (180: the back). */
      const over = (el: number, x: number): V => {
        const e = el * RAD;
        const wide = x * (0.35 + 0.75 * Math.sin(Math.min(Math.PI, Math.max(0.35, e))));
        const dir = new THREE.Vector3(wide, Math.sin(e), Math.cos(e)).normalize();
        const t = reach(field, o.x, o.y, o.z, dir.x, dir.y, dir.z, 0.17);
        return o.clone().addScaledVector(dir, t);
      };
      // Along the hairline, from temple to temple.
      for (let i = 0; i < 27; i++) {
        const deg = lerp(-60, 60, i / 26);
        const a = Math.abs(deg);
        roots.push({ at: surface(deg + (rnd() - 0.5) * 2, hairline(a, f) - 0.001 + (rnd() - 0.5) * 0.004), long: lerp(0.078, 0.056, ramp(20, 60, a)), high: lerp(0.0125, 0.006, ramp(15, 60, a)), w: 0.0078, edge: 1 });
      }
      // Over the top and down the back.
      for (let row = 0; row < 8; row++) {
        const el = lerp(44, 186, row / 7);
        const n = 15 - (row > 5 ? 2 : 0);
        for (let i = 0; i < n; i++) {
          const x = ((i + 0.5 + (row % 2 ? 0.25 : -0.25)) / n) * 2 - 1;
          const at = over(el + (rnd() - 0.5) * 7, x * 1.05);
          if (at.y < hairline(Math.abs(Math.atan2(at.x, at.z)) / RAD, f) + 0.004) continue;
          roots.push({ at, long: lerp(0.066, 0.046, row / 7) * (0.85 + rnd() * 0.3), high: lerp(0.0105, 0.0065, row / 7), w: 0.0086, edge: 0 });
        }
      }
      // The sides, over the ears, down to the nape.
      for (const s of [-1, 1])
        for (let row = 0; row < 5; row++)
          for (let i = 0; i < 10; i++) {
            const a = lerp(54, 172, (i + (row % 2) * 0.5) / 10);
            const line = hairline(a, f);
            const y = lerp(0.07, line + 0.006, row / 4) + (rnd() - 0.5) * 0.004;
            if (y < line + 0.001) continue;
            roots.push({ at: surface(s * a, y, -0.02), long: lerp(0.046, 0.03, row / 4) * (0.85 + rnd() * 0.3), high: lerp(0.0065, 0.0035, row / 4), w: lerp(0.0074, 0.0062, row / 4), edge: 0 });
          }
      for (const r of roots) {
        const s = Math.sign(r.at.x) || 1;
        const sway = (rnd() - 0.5) * 0.3;
        const { path, up } = comb(
          r.at,
          r.long,
          r.edge ? 8 : 6,
          (t) => (r.edge ? -0.0022 : -0.0036) * (1 - ramp(0, 0.2, t)) + 0.0004 + r.high * Math.sin(Math.PI * clamp(t * (r.edge ? 0.74 : 0.7), 0, 1)) ** (r.edge ? 0.75 : 0.9),
          (v) => {
            const side = ramp(0.04, 0.068, Math.abs(v.x));
            const behind = ramp(-0.05, -0.11, v.z);
            return new THREE.Vector3(s * 0.1 + sway + 0.1, lerp(lerp(0.3, -0.5, side), -1, behind), -1 + behind * 0.85);
          },
        );
        lock(p, path, up, (t) => r.w * (r.edge ? 1 : lerp(0.3, 1, ramp(0, 0.24, t))) * Math.sin(Math.PI * clamp(0.2 + t * 0.78, 0, 1)) ** 0.75, r.w * 0.4, shades(c), { root: 0.64, rise: 0.3, fine: !r.edge });
      }
    },
  };
}
