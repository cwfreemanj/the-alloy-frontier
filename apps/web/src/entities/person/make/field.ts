/**
 * Shapes as distances (docs/gear-finish.md, "The smiths"): how far a point is outside a form (below 0: inside). Forms run
 * together softly where they meet, as flesh does over bone, so a head is a skull, a jaw, a nose and lids pressed into one.
 */
export type Field = (x: number, y: number, z: number) => number;

export const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const ramp = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const bell = (x: number, at: number, wide: number): number => Math.exp(-(((x - at) / wide) ** 2));

/** The nearer of two forms, run together over `k` metres. */
export const join = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
/** `a` with `b` pressed out of it, its rim softened over `k` metres. */
export const press = (a: number, b: number, k: number): number => -join(-a, b, k);

/** An egg, from its middle. */
export const egg = (x: number, y: number, z: number, rx: number, ry: number, rz: number): number => {
  const a = x / rx;
  const b = y / ry;
  const c = z / rz;
  const k0 = Math.sqrt(a * a + b * b + c * c);
  const k1 = Math.sqrt((a / rx) ** 2 + (b / ry) ** 2 + (c / rz) ** 2);
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
};
/** An egg with fuller corners (`n` above 2), as a skull is: broad over the ears and flat on top. */
export const block = (x: number, y: number, z: number, rx: number, ry: number, rz: number, n: number): number => {
  const a = Math.abs(x) / rx;
  const b = Math.abs(y) / ry;
  const c = Math.abs(z) / rz;
  const s = a ** n + b ** n + c ** n;
  if (s < 1e-9) return -Math.min(rx, ry, rz);
  const k = s ** (1 / n);
  const g = k ** (1 - n);
  return (k - 1) / Math.sqrt((((g * a ** (n - 1)) / rx) ** 2 + ((g * b ** (n - 1)) / ry) ** 2 + ((g * c ** (n - 1)) / rz) ** 2));
};
export const ball = (x: number, y: number, z: number, r: number): number => Math.sqrt(x * x + y * y + z * z) - r;
/** A round bar from a to b, `ra` thick at a and `rb` at b. */
export const rod = (x: number, y: number, z: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, ra: number, rb: number): number => {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const px = x - ax;
  const py = y - ay;
  const pz = z - az;
  const t = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
  return ball(px - dx * t, py - dy * t, pz - dz * t, ra + (rb - ra) * t);
};

/** How far along a ray (from a point inside) the form's outermost skin is. */
export function reach(f: Field, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number): number {
  let out = far;
  let t = far;
  for (let i = 0; i < 90; i++) {
    const d = f(ox + dx * t, oy + dy * t, oz + dz * t);
    if (d < 0) {
      let a = t;
      let b = out;
      for (let k = 0; k < 14; k++) {
        const m = (a + b) / 2;
        if (f(ox + dx * m, oy + dy * m, oz + dz * m) < 0) a = m;
        else b = m;
      }
      return (a + b) / 2;
    }
    out = t;
    t -= Math.max(d * 0.7, 0.0004);
    if (t <= 0) return 0;
  }
  return Math.max(0, t);
}

/** The way out of a form at a point (its skin's normal there). */
export function outward(f: Field, x: number, y: number, z: number, e = 0.0006): [number, number, number] {
  // Four looks at the corners of a small tetrahedron, rather than six along the axes.
  const p = f(x + e, y - e, z - e);
  const q = f(x - e, y - e, z + e);
  const r = f(x - e, y + e, z - e);
  const s = f(x + e, y + e, z + e);
  const a = p - q - r + s;
  const b = r + s - p - q;
  const c = q + s - p - r;
  const l = Math.sqrt(a * a + b * b + c * c) || 1;
  return [a / l, b / l, c / l];
}
/** The nearest place on a form's skin (a few steps toward it). */
export function onSkin(f: Field, x: number, y: number, z: number, off = 0): [number, number, number] {
  for (let i = 0; i < 5; i++) {
    const d = f(x, y, z) - off;
    if (Math.abs(d) < 0.00003) break;
    const n = outward(f, x, y, z);
    x -= n[0] * d * 0.9;
    y -= n[1] * d * 0.9;
    z -= n[2] * d * 0.9;
  }
  return [x, y, z];
}
/** How open to the light a spot is, 0..1: how much room there is above it. */
export function open(f: Field, x: number, y: number, z: number, n: [number, number, number]): number {
  let shut = 0;
  let w = 1;
  for (const h of [0.004, 0.01, 0.02, 0.036]) {
    shut += w * Math.max(0, (h - f(x + n[0] * h, y + n[1] * h, z + n[2] * h)) / h);
    w *= 0.72;
  }
  return clamp(1 - shut * 0.5, 0.3, 1);
}

/** Smooth unevenness, -1..1. */
export function mottle(x: number, y: number, z: number): number {
  const s = (a: number, b: number, c: number): number => {
    const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const f = (t: number): number => t * t * (3 - 2 * t);
  const u = f(x - ix);
  const v = f(y - iy);
  const w = f(z - iz);
  const at = (c: number): number => lerp(lerp(s(ix, iy, c), s(ix + 1, iy, c), u), lerp(s(ix, iy + 1, c), s(ix + 1, iy + 1, c), u), v);
  return lerp(at(iz), at(iz + 1), w) * 2 - 1;
}
