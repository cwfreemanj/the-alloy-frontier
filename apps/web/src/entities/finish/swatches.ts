/**
 * What gear is made of, close up (docs/gear-finish.md): one tileable swatch per stuff (ground steel, hammered iron,
 * leather, mail, ...), all in a single texture array, so a whole piece of gear draws with one material.
 *
 * Every swatch is worked out here from a height field; no image files, and nothing of three's, so that a worker can do it
 * while the game loads (grain.ts). A texel holds
 *   r, g  the surface's slope (a normal map's x and y),
 *   b     how open the spot is: 0.5 is plain surface, less is a crevice (dirt, shadow), more a worn high spot,
 *   a     how rough it is against the stuff's own roughness: 0.5 as it is, more is rougher.
 */
export const GRAIN = {
  /** Ground and polished steel: fine lines along the blade. */
  steel: 0,
  /** Hammered iron: shallow overlapping dents. */
  hammered: 1,
  /** Iron as it left the forge: scale and pits. */
  cast: 2,
  leather: 3,
  wood: 4,
  weave: 5,
  /** Riveted mail, four rings through each. */
  mail: 6,
  /** A leather strip wound round a grip (v: across the strip, once per turn). */
  wrap: 7,
  bone: 8,
  /** Pattern-welded steel: bright and dark layers forged together (b carries the layers). */
  welded: 9,
  /** Twisted cord or wire (u: once round, v: along). */
  twist: 10,
  /** Cut stone and light: no grain at all. */
  plain: 11,
  /** Skin: pores and the fine creases between them. */
  skin: 12,
  /** Hair, combed one way (v: along it). */
  hair: 13,
  /**
   * The inside of a cut stone, not a surface: the broken faces at its back (r, g: which way each is tipped; a: how bright)
   * and the veils and clouds that hang in it (b).
   */
  within: 14,
} as const;
export type Grain = keyof typeof GRAIN;
export const LAYERS = Object.keys(GRAIN).length;

/** How much of the surface one swatch covers, across and along (metres). `twist` and `wrap` count turns, not metres. */
export const GRAIN_TILE: Record<Grain, [number, number]> = {
  steel: [0.11, 0.3],
  hammered: [0.17, 0.17],
  cast: [0.13, 0.13],
  leather: [0.075, 0.075],
  wood: [0.085, 0.34],
  weave: [0.034, 0.034],
  mail: [0.062, 0.062],
  wrap: [0.05, 1],
  bone: [0.05, 0.16],
  welded: [0.05, 0.19],
  twist: [1, 1],
  plain: [1, 1],
  skin: [0.03, 0.03],
  hair: [0.021, 0.15],
  within: [1, 1],
};

const TAU = Math.PI * 2;
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const step = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** 4,096 random numbers, the same every time. */
const RND = (() => {
  const out = new Float32Array(4096);
  let s = 0x2f6e2b1;
  for (let i = 0; i < out.length; i++) {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x297a2d39) | 0;
    out[i] = ((s ^ (s >>> 12)) >>> 0) / 4294967296;
  }
  return out;
})();
const at = (x: number, y: number, seed: number): number => RND[(Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177)) >>> 20];

/** Smooth noise 0..1 that repeats every (px, py) cells; x and y in cells. */
function noise(x: number, y: number, px: number, py: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  let u = x - x0;
  let v = y - y0;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = ((x0 % px) + px) % px;
  const b = ((y0 % py) + py) % py;
  const a1 = a + 1 === px ? 0 : a + 1;
  const b1 = b + 1 === py ? 0 : b + 1;
  const p = at(a, b, seed) + (at(a1, b, seed) - at(a, b, seed)) * u;
  const q = at(a, b1, seed) + (at(a1, b1, seed) - at(a, b1, seed)) * u;
  return p + (q - p) * v;
}

/** Layered noise 0..1, `n` octaves, starting at (fx, fy) cells across the swatch. */
function layers(x: number, y: number, fx: number, fy: number, n: number, seed: number): number {
  let s = 0;
  let a = 0.5;
  let w = 0;
  for (let i = 0; i < n; i++) {
    s += a * noise(x * fx, y * fy, fx, fy, seed + i);
    w += a;
    a *= 0.5;
    fx *= 2;
    fy *= 2;
  }
  return s / w;
}

/** Distance to the nearest and the second nearest of a scatter of points, `n` cells across the swatch (cell units). */
const near: [number, number] = [0, 0];
/** Which one that nearest point was. */
const whose: [number, number] = [0, 0];
function scatter(x: number, y: number, n: number, seed: number, jitter = 0.85): [number, number] {
  const cx = Math.floor(x * n);
  const cy = Math.floor(y * n);
  let f1 = 9;
  let f2 = 9;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const gx = (((cx + i) % n) + n) % n;
      const gy = (((cy + j) % n) + n) % n;
      const dx = cx + i + 0.5 + (at(gx, gy, seed) - 0.5) * jitter - x * n;
      const dy = cy + j + 0.5 + (at(gx, gy, seed + 7) - 0.5) * jitter - y * n;
      const d = dx * dx + dy * dy;
      if (d < f1) ((f2 = f1), (f1 = d), (whose[0] = gx), (whose[1] = gy));
      else if (d < f2) f2 = d;
    }
  near[0] = Math.sqrt(f1);
  near[1] = Math.sqrt(f2);
  return near;
}

/** A spot of a swatch: its height, how open it is and how rough (both 0.5: as the stuff is). */
type Spot = [h: number, open: number, rough: number];
const spot: Spot = [0, 0.5, 0.5];
const set = (h: number, open: number, rough: number): Spot => ((spot[0] = h), (spot[1] = open), (spot[2] = rough), spot);

/** Each stuff's surface at (x, y), 0..1 across the swatch, and how steep its heights are drawn (or which way it leans, given outright). */
const SWATCH: Record<Grain, { steep: number; at: (x: number, y: number) => Spot; lean?: (x: number, y: number) => [number, number] }> = {
  steel: {
    steep: 1.1,
    at: (x, y) => {
      const fine = noise(x * 128, y * 3, 128, 3, 11) * 0.6 + noise(x * 64, y * 5, 64, 5, 12) * 0.4;
      const smear = layers(x, y, 3, 4, 3, 14);
      // A few long scratches, each across its own short run of the blade.
      const s = scatter(x + y * 0.13, y, 9, 15)[0];
      const scratch = step(0.09, 0, Math.abs(((x * 9 + y * 2.2) % 1) - 0.5)) * step(0.5, 0.1, s);
      return set(fine * 0.5 - scratch * 0.7, 0.5 + (fine - 0.5) * 0.1 - scratch * 0.12, 0.34 + smear * 0.42 + (fine - 0.5) * 0.14);
    },
  },
  hammered: {
    steep: 3,
    at: (x, y) => {
      // Each blow leaves a shallow round dish; together they leave no two spots alike, and no hard edges.
      const n = 7;
      const cx = Math.floor(x * n);
      const cy = Math.floor(y * n);
      let sum = 0;
      let deepest = 0;
      for (let j = -2; j <= 2; j++)
        for (let i = -2; i <= 2; i++) {
          const gx = (((cx + i) % n) + n) % n;
          const gy = (((cy + j) % n) + n) % n;
          const dx = cx + i + 0.5 + (at(gx, gy, 23) - 0.5) * 0.95 - x * n;
          const dy = cy + j + 0.5 + (at(gx, gy, 24) - 0.5) * 0.95 - y * n;
          const size = 0.42 + at(gx, gy, 27) * 0.4;
          const k = Math.exp(-(dx * dx + dy * dy) / (size * size)) * (0.45 + 0.55 * at(gx, gy, 28));
          sum += k;
          deepest = Math.max(deepest, k);
        }
      const pits = step(0.7, 0.9, layers(x, y, 28, 28, 2, 25)) * step(0.4, 0.7, layers(x, y, 4, 4, 2, 29));
      const fine = layers(x, y, 32, 32, 2, 26);
      const cloud = layers(x, y, 3, 3, 3, 30);
      const high = 1 - Math.min(1, sum * 0.8);
      return set(-sum * 0.36 + fine * 0.045 - pits * 0.04, 0.44 + high * 0.13 + (fine - 0.5) * 0.09 + (cloud - 0.5) * 0.2 - pits * 0.13, 0.46 + (fine - 0.5) * 0.26 + (cloud - 0.5) * 0.3 - high * 0.12 + pits * 0.2);
    },
  },
  cast: {
    steep: 3.2,
    at: (x, y) => {
      const lump = layers(x, y, 6, 6, 4, 31);
      const [a] = scatter(x + lump * 0.03, y, 19, 33, 1);
      const big = step(0.66, 0.8, layers(x, y, 9, 9, 3, 35));
      const pit = step(0.26, 0.08, a) * step(0.42, 0.6, noise(x * 11, y * 11, 11, 11, 34));
      return set(lump * 0.42 - pit * 0.18 - big * 0.12, 0.38 + lump * 0.24 - pit * 0.22 - big * 0.14, 0.48 + (lump - 0.5) * 0.34 + pit * 0.2);
    },
  },
  leather: {
    steep: 2.6,
    at: (x, y) => {
      const wx = x + (layers(x, y, 5, 5, 2, 41) - 0.5) * 0.03;
      const [a, b] = scatter(wx, y, 30, 42, 1);
      const crack = step(0.02, 0.24, b - a);
      const fold = Math.abs(layers(x, y, 4, 6, 3, 44) - 0.5) * 2;
      const crease = step(0.09, 0, fold);
      const wornIn = layers(x, y, 5, 5, 3, 45);
      return set(crack * 0.18 - crease * 0.3 + wornIn * 0.12, 0.33 + crack * 0.17 - crease * 0.16 + (wornIn - 0.5) * 0.26, 0.62 - (wornIn - 0.4) * 0.5 - crack * 0.06);
    },
  },
  wood: {
    steep: 2.2,
    at: (x, y) => {
      const bend = (layers(x, y, 2, 3, 3, 51) - 0.5) * 0.5;
      const ring = 0.5 + 0.5 * Math.sin(TAU * (x * 5 + bend * 2.6));
      const fibre = noise(x * 96, y * 6, 96, 6, 53) * 0.6 + noise(x * 48, y * 10, 48, 10, 54) * 0.4;
      const pore = step(0.7, 0.86, noise(x * 80, y * 9, 80, 9, 55));
      return set(ring * 0.14 + fibre * 0.22 - pore * 0.2, 0.36 + ring * 0.13 + (fibre - 0.5) * 0.24 - pore * 0.16, 0.54 + (fibre - 0.5) * 0.3 - ring * 0.08);
    },
  },
  weave: {
    steep: 3,
    at: (x, y) => {
      const n = 14;
      const u = x * n;
      const v = y * n;
      const i = Math.floor(u);
      const j = Math.floor(v);
      const fu = u - i - 0.5;
      const fv = v - j - 0.5;
      const over = (i + j) % 2 === 0;
      const slub = 0.85 + 0.3 * at(i, over ? 0 : j, 61);
      // The thread on top arches over the one it crosses.
      const across = over ? fu : fv;
      const along = over ? fv : fu;
      const h = Math.sqrt(Math.max(0, 1 - (across * 2.1) ** 2)) * (0.62 + 0.38 * Math.cos(along * Math.PI)) * slub;
      const fuzz = noise(x * 90, y * 90, 90, 90, 62);
      return set(h * 0.42 + fuzz * 0.06, 0.2 + h * 0.32 + (fuzz - 0.5) * 0.14, 0.6);
    },
  },
  mail: {
    steep: 5.4,
    at: (x, y) => {
      // Rows of rings, every other row shifted half a ring and leaning the other way, each over the row below it.
      const nx = 7;
      const ny = 12;
      let top = -1;
      let lit = 0;
      const R = 0.46;
      const w = 0.135;
      const cy = Math.floor(y * ny);
      for (let j = -2; j <= 2; j++) {
        const row = cy + j;
        const odd = ((row % 2) + 2) % 2;
        const cx = Math.floor(x * nx - odd * 0.5);
        for (let i = -1; i <= 1; i++) {
          const dx = x * nx - (cx + i + 0.5 + odd * 0.5);
          const dy = ((y * ny - (row + 0.5)) * nx) / ny;
          const r = Math.hypot(dx, dy * 1.06);
          const off = Math.abs(r - R);
          if (off > w) continue;
          const round = Math.sqrt(1 - (off / w) ** 2);
          const lean = (odd ? 1 : -1) * dy * 0.55;
          const z = lean + round * w * 1.5;
          if (z > top) ((top = z), (lit = round));
        }
      }
      if (top < -0.9) return set(-0.36, 0.05, 0.85);
      return set(top, 0.3 + lit * 0.24 + clamp01(top + 0.2) * 0.2, 0.42 - lit * 0.06);
    },
  },
  wrap: {
    steep: 2.8,
    at: (x, y) => {
      // One turn of the strip: it laps over the last one at y = 0.
      const lap = step(0, 0.1, y) * (1 - 0.32 * y) * (1 - step(0.93, 1, y) * 0.55);
      const [a, b] = scatter(x, y, 14, 72, 1);
      const pebble = step(0.02, 0.3, b - a);
      const soft = layers(x, y, 5, 3, 3, 73);
      const lip = step(0.05, 0.1, y) * step(0.22, 0.12, y);
      const gap = step(0.045, 0, Math.min(y, 1 - y));
      return set(lap * 0.62 + pebble * 0.035, 0.37 + pebble * 0.07 + (soft - 0.5) * 0.2 + lip * 0.14 - gap * 0.33, 0.6 - lip * 0.16 - (soft - 0.5) * 0.4);
    },
  },
  bone: {
    steep: 1.2,
    at: (x, y) => {
      const line = noise(x * 40, y * 3, 40, 3, 81) * 0.6 + noise(x * 80, y * 6, 80, 6, 82) * 0.4;
      const crack = step(0.035, 0, Math.abs(layers(x, y, 8, 2, 2, 83) - 0.5)) * step(0.45, 0.65, noise(x * 5, y * 4, 5, 4, 84));
      const age = layers(x, y, 3, 3, 3, 85);
      return set(line * 0.22 - crack * 0.24, 0.42 + (line - 0.5) * 0.14 + (age - 0.5) * 0.26 - crack * 0.2, 0.46 + (age - 0.5) * 0.3 + crack * 0.2);
    },
  },
  welded: {
    steep: 0.9,
    at: (x, y) => {
      // Layers folded and twisted, then ground flat: contour lines through a lumpy billet.
      const lump = layers(x, y, 3, 5, 2, 91);
      const eddy = layers(x, y, 9, 16, 2, 94);
      const s = Math.sin(TAU * (x * 9 + (lump - 0.5) * 9 + (eddy - 0.5) * 1.5));
      const band = step(-0.75, 0.75, s);
      const fine = noise(x * 128, y * 4, 128, 4, 96);
      const strength = 0.55 + 0.45 * layers(x, y, 4, 6, 2, 97);
      return set(band * 0.16 + fine * 0.16, 0.5 + (band - 0.5) * 0.62 * strength, 0.56 - (band - 0.5) * 0.2 + (fine - 0.5) * 0.12);
    },
  },
  twist: {
    steep: 3,
    at: (x, y) => {
      const f = (((x * 2 + y * 2) % 1) + 1) % 1;
      const h = Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2));
      return set(h * 0.4, 0.16 + h * 0.4, 0.55 - h * 0.12);
    },
  },
  plain: { steep: 0, at: () => set(0, 0.5, 0.5) },
  skin: {
    steep: 1.1,
    at: (x, y) => {
      const cells = noise(x * 34, y * 34, 34, 34, 121) * 0.6 + noise(x * 71, y * 71, 71, 71, 122) * 0.4;
      const crease = 1 - Math.abs(cells * 2 - 1);
      const pore = step(0.74, 0.9, noise(x * 52, y * 52, 52, 52, 123));
      const blotch = layers(x, y, 3, 3, 2, 124);
      return set(-(crease ** 6) * 0.16 - pore * 0.14, 0.5 + (blotch - 0.5) * 0.12 - pore * 0.06, 0.5 + (blotch - 0.5) * 0.3 + pore * 0.12);
    },
  },
  hair: {
    steep: 1.5,
    at: (x, y) => {
      const strand = noise(x * 46, y * 3, 46, 3, 131) * 0.6 + noise(x * 96, y * 5, 96, 5, 132) * 0.4;
      const gap = step(0.36, 0.2, noise(x * 14, y * 2, 14, 2, 133));
      return set(strand * 0.55 - gap * 0.4, 0.5 + (strand - 0.5) * 0.42 - gap * 0.22, 0.5 + (strand - 0.5) * 0.3 + gap * 0.2);
    },
  },
  within: {
    steep: 0,
    lean: (x, y) => {
      scatter(x, y, 6, 141, 1);
      return [(at(whose[0], whose[1], 142) - 0.5) * 1.7, (at(whose[0], whose[1], 143) - 0.5) * 1.7];
    },
    at: (x, y) => {
      scatter(x, y, 6, 141, 1);
      const own = at(whose[0], whose[1], 144);
      // Healed cracks, thin as paper and curling, and a cloud of fine bubbles here and there.
      const curl = layers(x, y, 3, 3, 3, 145);
      const sheet = step(0.045, 0, Math.abs(curl - 0.5)) * step(0.45, 0.75, layers(x, y, 4, 4, 2, 149));
      const cloud = step(0.55, 0.85, layers(x, y, 3, 3, 4, 152)) * (0.7 + 0.3 * noise(x * 60, y * 60, 60, 60, 157));
      return set(0, clamp01(sheet * 0.7 + cloud * 0.6), own);
    },
  },
};

/** Every swatch, `size` texels each way, one after the other: about a fifth of a second of work. */
export function drawSwatches(size: number): Uint8Array<ArrayBuffer> {
  const n = size;
  const data = new Uint8Array(n * n * 4 * LAYERS);
  const h = new Float32Array(n * n);
  const byte = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);
  for (const [name, layer] of Object.entries(GRAIN) as Array<[Grain, number]>) {
    const { steep, at: spotAt, lean } = SWATCH[name];
    const base = layer * n * n * 4;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const s = spotAt((x + 0.5) / n, (y + 0.5) / n);
        const i = y * n + x;
        h[i] = s[0];
        data[base + i * 4 + 2] = byte(s[1]);
        data[base + i * 4 + 3] = byte(s[2]);
      }
    const k = (steep * n) / 256;
    for (let y = 0; y < n; y++) {
      const up = (y === 0 ? n - 1 : y - 1) * n;
      const dn = (y === n - 1 ? 0 : y + 1) * n;
      for (let x = 0; x < n; x++) {
        const l = x === 0 ? n - 1 : x - 1;
        const r = x === n - 1 ? 0 : x + 1;
        const [nx, ny] = lean ? lean((x + 0.5) / n, (y + 0.5) / n) : [(h[y * n + l] - h[y * n + r]) * k, (h[up + x] - h[dn + x]) * k];
        const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
        const i = base + (y * n + x) * 4;
        data[i] = byte(nx * inv * 0.5 + 0.5);
        data[i + 1] = byte(ny * inv * 0.5 + 0.5);
      }
    }
  }
  return data;
}
