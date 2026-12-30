/**
 * Body armour, given its real form (docs/gear-finish.md). The recipe lays rings of plate round its mannequin; these are the
 * plates an armourer would cut to go there: a breastplate and a backplate with arm holes and rolled edges, strapped
 * together; lames that ride over each other down the shoulder; knee cops with a wing; fluted hands. Sizes, places, gaps to
 * the body and colours stay the recipe's, so the game's fitting works on them as before.
 *
 * Everything here is measured in the recipe's own space: metres on the mannequin, arms out, y up, +z the way it faces.
 */
import * as THREE from 'three';
import type { RecipePart } from '../../world/workshop/core.js';
import type { Billet } from './Billet';
import type { Maker, Smith } from './parts';
import { boneOf, num, placeOf, ptsOf } from './read';
import { around, clamp, lerp, ramp, stone, tube, turned, type Girth } from './shapes';
import { binding, railOf, ribbon, sheet, type Crease, type Rail, type Skin } from './sheet';

type V3 = THREE.Vector3;
const vec = (x: number, y: number, z: number): V3 => new THREE.Vector3(x, y, z);
const FRONT = Math.PI / 2;
const TAU = Math.PI * 2;
const bell = (x: number, at: number, wide: number): number => Math.exp(-(((x - at) / wide) ** 2));

/** A loft's rings as one smooth surface: what's at a height, all the way round. */
export class Trunk {
  readonly lo: number;
  readonly hi: number;
  private readonly slope: number[][];

  constructor(
    readonly rings: Girth[],
    readonly power: number,
  ) {
    this.lo = rings[0][0];
    this.hi = rings[rings.length - 1][0];
    this.slope = rings.map((r, i) => {
      const a = rings[Math.max(0, i - 1)];
      const b = rings[Math.min(rings.length - 1, i + 1)];
      return r.map((_, k) => (b[k] - a[k]) / (b[0] - a[0] || 1));
    });
  }

  static of(p: RecipePart): Trunk {
    return new Trunk([...ptsOf(p)].filter((r) => r.length >= 6).sort((a, b) => a[0] - b[0]) as unknown as Girth[], num(p, 'power', 2));
  }

  /**
   * The same surface evened out along its length, as plate is: the rings follow every muscle of the mannequin, and steel
   * is hammered to one clean curve over them. Never more than 4 mm inside the rings it's given.
   */
  even(by: number): Trunk {
    const n = Math.max(6, Math.round((this.hi - this.lo) / 0.02));
    const rings = Array.from({ length: n + 1 }, (_, i): Girth => {
      const y = lerp(this.lo, this.hi, i / n);
      const own = this.girth(y);
      const reach = Math.min(by, y - this.lo + 0.004, this.hi - y + 0.004);
      const sum = own.map(() => 0);
      let of = 0;
      for (let j = -4; j <= 4; j++) {
        const w = Math.exp(-((j / 4) ** 2) * 2);
        this.girth(y + (j / 4) * reach).forEach((x, k) => (sum[k] += x * w));
        of += w;
      }
      return own.map((x, k) => (k === 0 ? y : k < 3 ? sum[k] / of : Math.max(sum[k] / of, x - 0.004))) as unknown as Girth;
    });
    return new Trunk(rings, this.power);
  }

  girth(y: number): Girth {
    const { rings, slope } = this;
    let i = 0;
    while (i < rings.length - 2 && y > rings[i + 1][0]) i++;
    const a = rings[i];
    const b = rings[i + 1] ?? a;
    const h = b[0] - a[0] || 1;
    const t = (y - a[0]) / h;
    if (t < 0 || t > 1) return a.map((v, k) => (k ? (t < 0 ? v : b[k]) : y)) as unknown as Girth;
    const t2 = t * t;
    const t3 = t2 * t;
    return a.map((v, k) => (k ? v * (2 * t3 - 3 * t2 + 1) + slope[i][k] * h * (t3 - 2 * t2 + t) + b[k] * (3 * t2 - 2 * t3) + slope[i + 1][k] * h * (t3 - t2) : y)) as unknown as Girth;
  }

  /** The surface at height y, `a` round it (90 degrees: the front). */
  point(y: number, a: number): V3 {
    const g = this.girth(y);
    const [x, z] = around(g, a, this.power);
    return vec(x, y, z);
  }

  /** Which way is out of it there. */
  out(y: number, a: number): V3 {
    const e = 0.004;
    const along = this.point(y, a - e).sub(this.point(y, a + e));
    const up = this.point(Math.min(this.hi, y + e), a).sub(this.point(Math.max(this.lo, y - e), a));
    return along.cross(up).normalize();
  }

  /** Off the surface by so much. */
  off(y: number, a: number, by: number): V3 {
    return this.point(y, a).addScaledVector(this.out(y, a), by);
  }

  /** Round it at height y, the angle where it's `x` from the middle, on the front. */
  angleAt(y: number, x: number): number {
    const g = this.girth(y);
    return Math.acos(clamp((Math.abs(x) / g[3]) ** (this.power / 2), 0, 1));
  }

  middle(y: number): V3 {
    const g = this.girth(y);
    return vec(g[1], y, g[2] + (g[4] - g[5]) / 2);
  }
}

const trunks = new WeakMap<Smith, Trunk | null>();
/** The chest armour's outside, belt to neck. */
function trunkOf(s: Smith): Trunk | null {
  let t = trunks.get(s);
  if (t !== undefined) return t;
  const shell = ['Cuirass', 'Boiler cuirass', 'Jerkin', 'Robe', 'Brigandine', 'Undercoat'].map((n) => s.first(n)).find(Boolean);
  if (shell) t = Trunk.of(shell).even(0.07);
  else {
    // Rows of lames: each one's top ring, where it lies on the one above, and the yoke over them.
    const rings: number[][] = [];
    for (const row of s.named.get('Lamellar row') ?? []) rings.push(ptsOf(row).at(-1)!);
    for (const r of ptsOf(s.first('Shoulder yoke') ?? ({ params: {} } as RecipePart))) if (r[0] > (rings.at(-1)?.[0] ?? 0) + 0.012) rings.push(r);
    t = rings.length > 2 ? new Trunk(rings.sort((a, b) => a[0] - b[0]) as unknown as Girth[], 2.5) : null;
  }
  trunks.set(s, t);
  return t;
}

const LEATHER = '#4a3324';
/** The piece's own trim and leather, for the fittings on its plates. */
const trimOf = (s: Smith): Pick<RecipePart, 'mat' | 'tint' | 'name'> => {
  const p = s.recipe.parts.find((x) => ['Gorget', 'Buckle', 'Rim', 'Pauldron rim', 'Cuff rim', 'Rivet', 'Poleyn'].includes(x.name));
  return { mat: p?.mat ?? 'forged', tint: p?.tint ?? '#b8913a', name: 'Buckle' };
};
const leatherOf = (s: Smith): Pick<RecipePart, 'mat' | 'tint' | 'name'> => ({ mat: 'leather', tint: s.recipe.parts.find((x) => x.mat === 'leather')?.tint ?? LEATHER, name: 'Strap' });

/** A buckle's frame and its tongue, lying on a strap: `t` along the strap, `n` out. */
export function buckle(b: Billet, at: V3, t: V3, n: V3, w: number, h: number, r = 0.0021): void {
  const across = t.clone().cross(n).normalize();
  const c = (x: number, y: number): V3 => at.clone().addScaledVector(t, x).addScaledVector(across, y).addScaledVector(n, r);
  const x = w / 2;
  const y = h / 2;
  const k = Math.min(x, y) * 0.35;
  tube(b, [c(-x + k, -y), c(x - k, -y), c(x, -y + k), c(x, y - k), c(x - k, y), c(-x + k, y), c(-x, y - k), c(-x, -y + k), c(-x + k, -y)], () => r, { sides: 6, steps: 8, straight: true, ends: false, wear: 0.5 });
  tube(b, [c(-x, 0).addScaledVector(n, r * 0.4), c(x * 1.05, 0).addScaledVector(n, r * 0.9)], (q) => r * lerp(0.75, 0.5, q), { sides: 5, steps: 2, straight: true, wear: 0.5 });
}

/** A round-headed rivet standing on a surface. */
export function stud(b: Billet, at: V3, n: V3, r: number): void {
  const from = b.count;
  turned(b, [[r, 0, 0.1], [r * 0.94, r * 0.36, 0.5], [r * 0.6, r * 0.68, 0.7], [0, r * 0.82, 0.6]], { seg: 8 });
  const q = new THREE.Quaternion().setFromUnitVectors(vec(0, 1, 0), n);
  b.shift(from, (p) => p.applyQuaternion(q).add(at));
}

// ---------------------------------------------------------------- the body

/** How far round each side a breastplate or backplate reaches from its middle (radians). */
const HALF = 1.5;
const WAIST = 0.984;
/** A chest plate's upper edge, `k` of the way from its middle to its side: the scoop of the neck, the shoulder, the arm hole. */
function topline(k: number, front: boolean): number {
  const shoulder = 1.48;
  if (k <= 0.43) return lerp(front ? 1.436 : 1.462, shoulder, ramp(0.08, 0.36, k));
  return lerp(shoulder, front ? 1.3 : 1.312, 1 - (1 - clamp((k - 0.43) / 0.57, 0, 1)) ** 2.2);
}
const chestSkin =
  (t: Trunk, front: boolean): Skin =>
  (u, v) => {
    const s = 2 * u - 1;
    return t.point(lerp(WAIST, topline(Math.abs(s), front), v), (front ? FRONT : -FRONT) - s * HALF);
  };

/** How far a chest plate stands off its rings, `s` across from the middle (-1..1), at height y: its fullness and its ridges are why. */
function chestLift(front: boolean, s: number, y: number): number {
  const k = Math.abs(s);
  if (front) return 0.011 * bell(y, 1.262, 0.085) * (1 - k * k) + 0.003 * bell(y, 1.34, 0.05) * bell(k, 0.34, 0.2);
  return 0.009 * bell(y, 1.37, 0.075) * bell(k, 0.36, 0.2) - 0.003 * bell(y, 1.1, 0.06);
}

/** The ridges on a chest plate: a keel down the front, a groove down the spine, and flutes fanning out from the waist on finer work. */
function chestCreases(front: boolean, rarity: number): Crease[] {
  const out: Crease[] = [front ? { u: 0.5, w: 0.085, h: (v) => 0.0075 * ramp(0, 0.12, v) * (1 - ramp(0.72, 0.98, v)), soft: 1.35 } : { u: 0.5, w: 0.05, h: (v) => -0.0045 * ramp(0.02, 0.2, v) * (1 - ramp(0.75, 0.97, v)), soft: 1.6 }];
  const n = rarity >= 4 ? 3 : rarity >= 2 ? 2 : 0;
  for (let i = 0; i < n; i++)
    for (const side of [-1, 1]) {
      const reach = 0.86 - i * 0.12;
      out.push({ u: 0.5 + side * (0.125 + i * 0.085), w: 0.02, h: (v) => 0.003 * ramp(0.02, 0.16, v) * (1 - ramp(reach - 0.3, reach, v)), soft: 1.2 });
    }
  return out;
}

const Cuirass: Maker = (b, p, s) => {
  const t = trunkOf(s);
  if (!t) return { none: true };
  const thick = Math.max(0.0035, num(p, 'thick', 0.006) * 0.7);
  for (const front of [true, false])
    sheet(b, chestSkin(t, front), {
      thick,
      bead: [0.003, 0.003, 0.0026, 0.0042],
      cols: 18,
      rows: 13,
      creases: chestCreases(front, s.rarity),
      lift: (u, v) => chestLift(front, 2 * u - 1, lerp(WAIST, topline(Math.abs(2 * u - 1), front), v)),
      wear: (u, v) => {
        const y = lerp(WAIST, topline(Math.abs(2 * u - 1), front), v);
        const k = Math.abs(2 * u - 1);
        return front ? 0.36 * bell(y, 1.28, 0.1) * (1 - k * k) : 0.36 * bell(y, 1.38, 0.08) * bell(k, 0.36, 0.25);
      },
      inner: t.middle(1.2),
    });
  // Strapped at the sides and over the shoulders.
  const on = thick + 0.0035;
  for (const side of [1, -1]) {
    const round = (a: number): number => (side > 0 ? a : Math.PI - a);
    for (const y of [1.075, 1.2]) {
      const steps = Array.from({ length: 9 }, (_, i) => round(lerp(0.44, -0.44, i / 8)));
      b.stuff = 1;
      ribbon(b, steps.map((a) => t.off(y, a, on)), steps.map((a) => t.out(y, a)), 0.024, 0.0032);
      b.stuff = 2;
      const a = round(0.24);
      buckle(b, t.off(y, a, on + 0.0036), t.point(y, a - 0.01).sub(t.point(y, a + 0.01)).normalize(), t.out(y, a), 0.021, 0.031);
      for (const e of [0.4, -0.4]) stud(b, t.off(y, round(e), on + 0.003), t.out(y, round(e)), 0.0036);
    }
    const X = 0.119;
    let peak = 1.5;
    while (peak < t.hi && t.girth(peak)[3] > X + 0.002) peak += 0.001;
    const path: V3[] = [];
    const up: V3[] = [];
    for (let i = 0; i <= 14; i++) {
      const q = i / 14;
      const y = lerp(1.452, peak, Math.sin(q * Math.PI) ** 0.7);
      const a = round((q < 0.5 ? 1 : -1) * t.angleAt(y, X));
      // Over the plate's edge at each end, down on the shoulder between.
      path.push(t.off(y, a, on - 0.0045 * Math.sin(q * Math.PI) ** 0.5));
      up.push(t.out(y, a));
    }
    b.stuff = 1;
    ribbon(b, path, up, 0.03, 0.0034);
    b.stuff = 2;
    for (const i of [1, 13]) stud(b, path[i].clone().addScaledVector(up[i], 0.003), up[i], 0.0045);
  }
  b.stuff = 0;
  return { world: true, also: [leatherOf(s), trimOf(s)] };
};

/** A plate collar: a skirt lying close round the foot of the neck, under a standing collar with a rolled top. */
const Gorget: Maker = (b, p, s) => {
  const t = trunkOf(s);
  if (!t || p.mat === 'leather') return undefined;
  const NECK = 1.526;
  const top = t.girth(NECK + 0.001);
  // How low the skirt comes: it ends as far out from the neck all round (the shoulders are nearly flat up there, so ended
  // at one height it ran out over them like a hat's brim), and comes down in a point on the breast.
  const ends = new Map<number, number>();
  const low = (a: number): number => {
    const key = Math.round(a * 1e4);
    let y = ends.get(key);
    if (y === undefined) {
      const reach = 1 / Math.hypot(Math.cos(a) / 0.106, Math.sin(a) / (Math.sin(a) > 0 ? 0.101 : 0.092));
      let [under, over] = [1.44, NECK - 0.004];
      for (let i = 0; i < 14; i++) {
        const m = (under + over) / 2;
        const q = t.point(m, a);
        if (Math.hypot(q.x - top[1], q.z - top[2]) > reach) under = m;
        else over = m;
      }
      ends.set(key, (y = over));
    }
    return y;
  };
  const S: Skin = (u, v) => {
    const a = -FRONT - u * TAU;
    if (v < 0.5) return t.off(lerp(low(a), NECK, v / 0.5), a, lerp(0.0095, 0.004, v / 0.5));
    // The collar leans in to the neck, and its lip turns out again.
    const k = (v - 0.5) / 0.5;
    const lean = lerp(1, 0.8, ramp(0, 0.75, k)) + 0.05 * ramp(0.8, 1, k);
    const g: Girth = [lerp(1.527, 1.553, k), top[1], top[2] + 0.004 * k, top[3] * lean + 0.003, top[4] * lean + 0.003, top[5] * lean + 0.003];
    const [x, z] = around(g, a, 2.15);
    return vec(x, g[0], z);
  };
  sheet(b, S, { thick: 0.0028, bead: [0, 0, 0.003, 0.003], cols: 28, rows: 8, wrap: true, creases: [{ u: 0.5, w: 0.05, h: (v) => 0.004 * (1 - ramp(0.4, 0.62, v)) }, { u: 0.25, w: 0.012, h: () => -0.0012 }, { u: 0.75, w: 0.012, h: () => -0.0012 }], inner: vec(top[1], 1.49, top[2]) });
  return { world: true };
};

/** A hoop of plate below the waist, arched up in front so the thighs can move. */
const Fauld: Maker = (b, p) => {
  const t = Trunk.of(p);
  const thick = num(p, 'thick', 0.004) * 0.75;
  sheet(b, (u, v) => {
    const a = -FRONT - u * TAU;
    const arch = 0.011 * Math.max(0, Math.sin(a)) ** 5 - 0.004 * Math.abs(Math.cos(a)) ** 3;
    return t.point(lerp(t.lo + arch, t.hi, v), a);
  }, { thick, bead: [0, 0, 0.003, 0], cols: 34, rows: 2, wrap: true, creases: [{ u: 0.5, w: 0.06, h: () => 0.004 }], inner: t.middle((t.lo + t.hi) / 2) });
  return { world: true };
};

/** The sword belt, over the seam between the breastplate and its skirt, its loose end through the buckle and hanging. */
const Belt: Maker = (b, _p, s) => {
  const t = s.type === 'chest' ? trunkOf(s) : null;
  if (!t) return undefined;
  // Over plate it clears the seam; on leather and cloth it's drawn close.
  const close = s.has('Cuirass') ? 0 : 0.006;
  const lie = (a: number): number => 0.0105 - close + 0.0025 * Math.abs(Math.cos(a));
  sheet(b, (u, v) => {
    const a = -FRONT - u * TAU;
    return t.off(lerp(WAIST - 0.022, WAIST + 0.015, v), a, lie(a));
  }, { thick: 0.0032, cols: 32, rows: 1, wrap: true, inner: t.middle(WAIST) });
  const y = WAIST - 0.0035;
  const path = [0.02, 0.05, 0.075].map((x) => t.off(y, t.angleAt(y, x), 0.0142 - close));
  const out = [0.02, 0.05, 0.075].map((x) => t.out(y, t.angleAt(y, x)));
  const drop = path[2];
  for (const [dx, dy, dz] of [[0.012, -0.022, 0.006], [0.013, -0.06, 0.012], [0.011, -0.1, 0.012]]) {
    path.push(vec(drop.x + dx, drop.y + dy, drop.z + dz));
    out.push(vec(0.25, 0.05, 1).normalize());
  }
  ribbon(b, path, out, 0.022, 0.0028);
  return { world: true };
};

const Buckle: Maker = (b, p, s) => {
  const w = num(p, 'w', 0.04);
  const h = num(p, 'h', 0.04);
  const t = s.type === 'chest' && p.pos[1] < 1 ? trunkOf(s) : null;
  if (t) {
    const y = WAIST - 0.0035;
    buckle(b, t.off(y, FRONT, s.has('Cuirass') ? 0.0142 : 0.0082), vec(1, 0, 0), t.out(y, FRONT), w * 0.98, h * 1.12, 0.0036);
    return { world: true };
  }
  buckle(b, vec(0, h / 2, 0), vec(1, 0, 0), vec(0, 0, 1), w * 0.94, h * 0.9, Math.min(0.0032, h * 0.09));
};

/** The chest's rivets go where its plates are held: the shoulders and the sides (they were in a row under the belt). */
const ChestRivet: Maker = (b, p, s) => {
  const t = s.type === 'chest' && s.has('Cuirass') ? trunkOf(s) : null;
  if (!t) return undefined;
  const i = s.indexOf(p);
  const spots: Array<[number, number]> = [[-0.62, 1.4], [0.62, 1.4], [-0.86, 1.03], [0.86, 1.03]];
  const [k, y] = spots[i % spots.length];
  const a = FRONT - k * HALF;
  stud(b, t.off(y, a, 0.0042 + chestLift(true, k, y)), t.out(y, a), 0.0048);
  return { world: true };
};

/** Rows of small plates laced one beside the next, each lapping its neighbour, each row hanging over the one below. */
const LamellarRow: Maker = (b, p, s) => {
  const t = Trunk.of(p);
  const n = 26;
  const tall = t.hi - t.lo;
  const Q = [-1, -0.62, 0, 0.62, 1];
  const turn = s.indexOf(p) % 2 ? 0.5 : 0;
  for (let i = 0; i < n; i++) {
    const mid = -FRONT - ((i + turn) / n) * TAU;
    const half = (TAU / n) * 0.56;
    // Where the arm comes out there's no room for them.
    if (Math.abs(Math.cos(mid)) > 0.9 && t.hi > 1.36) continue;
    const at = (q: number, v: number, back = 0): V3 => {
      const round = 0.0105 * Math.max(0, Math.abs(q) - 0.45) ** 2 * 3.2;
      const y = lerp(t.lo + round * (1 - v), t.hi, v);
      const a = mid - q * half;
      return t.off(y, a, 0.0032 + 0.0013 * -q + 0.0018 * (1 - q * q) * (1 - v * 0.6) - back);
    };
    const rows = [0, 0.1, 0.5, 1].map((v, r) => Q.map((q) => { const c = at(q, v); return b.point(c.x, c.y, c.z, (i + (q + 1) / 2) * 0.03, v * tall, r === 0 ? 0.9 : Math.abs(q) === 1 ? 0.6 : q === 0 ? 0.35 : 0); }));
    b.skin(rows);
    const low = Q.map((q) => { const c = at(q, 0, 0.003); return b.point(c.x, c.y, c.z, (i + (q + 1) / 2) * 0.03, 0, -0.2); });
    b.skin([low, rows[0]]);
    const side = [0, 0.5, 1].map((v) => { const c = at(-1, v, 0.003); return b.point(c.x, c.y, c.z, i * 0.03, v * tall, 0); });
    b.quad(side[0], rows[0][0], rows[2][0], side[1]);
    b.quad(side[1], rows[2][0], rows[3][0], side[2]);
  }
  // The lacing, in and out through the plates.
  const y = lerp(t.lo, t.hi, 0.6);
  const cord: V3[] = [];
  for (let i = 0; i <= n * 2; i++) {
    const a = -FRONT - (i / (n * 2)) * TAU;
    cord.push(t.off(y, a, i % 2 ? 0.0068 : 0.0024));
  }
  b.stuff = 1;
  tube(b, cord, () => 0.0017, { sides: 4, steps: n * 2, straight: true, ends: false });
  b.stuff = 0;
  return { world: true, crease: 30, also: [{ ...leatherOf(s), name: 'Lacing' }] };
};

const Yoke: Maker = (b, p) => {
  const t = Trunk.of(p);
  sheet(b, (u, v) => t.point(lerp(t.lo, t.hi, v), -FRONT - u * TAU), {
    thick: 0.0035,
    bead: [0, 0, 0.003, 0],
    cols: 32,
    rows: 8,
    wrap: true,
    creases: [0.5, 0.39, 0.61, 0, 0.11, 0.89].map((u) => ({ u, w: 0.022, h: (v: number) => 0.0022 * ramp(0.05, 0.3, v) * (1 - ramp(0.6, 0.95, v)) })),
    inner: t.middle((t.lo + t.hi) / 2),
  });
  return { world: true };
};

// ---------------------------------------------------------------- limbs

interface Shell {
  t: Trunk;
  S: Skin;
  inner: V3;
}
/** The surface a limb's plate, cuff or boot shaft lies on: its loft's rings, cut as that piece is cut. In the loft's own space. */
function limbSkin(p: RecipePart): Shell {
  const plated = p.name === 'Plate' || p.name === 'Cuff';
  const t = plated ? Trunk.of(p).even(0.05) : p.name === 'Shaft' ? bootleg(p) : Trunk.of(p);
  const thigh = /UpLeg$/.test(boneOf(p));
  const arm = Math.abs(p.rot[2]) > 45;
  // A leg's inner side: toward the other leg.
  const inward = t.girth((t.lo + t.hi) / 2)[1] > 0 ? Math.PI : 0;
  const up = p.rot[2] < 0 ? Math.PI : 0;
  const S: Skin = (u, v) => {
    const a = -FRONT - u * TAU;
    let lo = t.lo;
    let hi = t.hi;
    if (arm) {
      // A gauntlet's cuff runs to a point up the outside of the arm.
      if (p.name === 'Cuff') lo -= 0.026 * Math.max(0, Math.cos(a - up)) ** 3;
    } else if (p.name === 'Plate') {
      if (thigh) hi -= 0.085 * Math.max(0, Math.cos(a - inward)) ** 1.6;
      else lo += 0.014 * Math.max(0, Math.sin(a)) ** 4;
    }
    // Drawn in toward the knee from above and below, so the knee's own plate rides over both.
    const drawn = p.name !== 'Plate' || arm ? 0 : 0.0095 * (thigh ? 1 - ramp(0, 0.28, v) : ramp(0.72, 1, v));
    return drawn ? t.off(lerp(lo, hi, v), a, -drawn) : t.point(lerp(lo, hi, v), a);
  };
  return { t, S, inner: t.middle((t.lo + t.hi) / 2) };
}
/** A boot's leg, closer to the calf the higher it goes: the greave comes down over it. */
function bootleg(p: RecipePart): Trunk {
  const t = Trunk.of(p);
  // Below the instep the upper takes over: the leg starts just inside it.
  const from = t.girth(0.088);
  const rings = t.lo < 0.08 && t.hi > 0.12 ? [from, ...t.rings.filter((r) => r[0] > 0.1)] : t.rings;
  return new Trunk(rings.map((r) => r.map((x, k) => (k > 2 ? x * lerp(1, 0.92, ramp(0.17, 0.29, r[0])) : x)) as unknown as Girth), t.power);
}

const LimbPlate: Maker = (b, p, s) => {
  const { S, inner } = limbSkin(p);
  const arm = Math.abs(p.rot[2]) > 45;
  const bound = s.recipe.parts.some((x) => x.name === 'Rim' && boneOf(x) === boneOf(p));
  const creases: Crease[] = [
    { u: 0.5, w: 0.075, h: (v) => (arm ? 0.003 : 0.006) * ramp(0, 0.12, v) * (1 - ramp(0.86, 1, v)), soft: 1.35 },
    { u: 0.25, w: 0.009, h: () => -0.0016, soft: 1 },
    { u: 0.75, w: 0.009, h: () => -0.0016, soft: 1 },
  ];
  if (s.rarity >= 2) for (const d of [0.105, -0.105]) creases.push({ u: 0.5 + d, w: 0.022, h: (v) => 0.0022 * ramp(0.08, 0.25, v) * (1 - ramp(0.7, 0.92, v)), soft: 1.2 });
  sheet(b, S, { thick: 0.003, bead: bound ? [0, 0, 0, 0] : [0, 0, 0.003, 0.003], cols: 22, rows: 8, wrap: true, creases, wear: (u, v) => 0.34 * bell(Math.abs(u - 0.5), 0, 0.06) * bell(v, 0.5, 0.3), inner });
};

const LimbLame: Maker = (b, p) => {
  const { S, inner } = limbSkin(p);
  sheet(b, S, { thick: 0.0026, bead: [0, 0, 0.0024, 0], cols: 22, rows: 2, wrap: true, creases: [{ u: 0.5, w: 0.08, h: () => 0.0035, soft: 1.4 }], inner });
};

const Cuff: Maker = (b, p, s) => {
  if (p.mat === 'leather' || p.mat === 'cloth') return undefined;
  const { S, inner } = limbSkin(p);
  const up = p.rot[2] < 0 ? 0.25 : 0.75;
  // Fluted up the outside of the wrist.
  const creases = [0, 0.075, -0.075, 0.15, -0.15].map((d): Crease => ({ u: up + d, w: 0.028, h: (v) => 0.0026 * ramp(0.1, 0.3, v) * (1 - ramp(0.55, 0.85, v)), soft: 1.25 }));
  const bound = s.has('Rim');
  sheet(b, S, { thick: 0.0028, bead: [0, 0, bound ? 0 : 0.003, 0.0022], cols: 18, rows: 7, wrap: true, creases, lift: (_u, v) => 0.0022 * bell(v, 0.93, 0.035), back: 'full', inner });
};

/** The bright metal folded over a plate's edge, traced from the plate itself. */
const Rim: Maker = (b, p) => {
  const s = smithNow;
  const at = vec(p.pos[0], p.pos[1], p.pos[2]);
  let best: { part: RecipePart; end: 't' | 'b'; d: number } | null = null;
  for (const q of s?.recipe.parts ?? []) {
    if (q.shape !== 'loft' || boneOf(q) !== boneOf(p) || !['Plate', 'Cuff', 'Shaft'].includes(q.name)) continue;
    const t = Trunk.of(q);
    const m = placeOf(q);
    for (const end of ['b', 't'] as const) {
      const d = t.middle(end === 'b' ? t.lo : t.hi).applyMatrix4(m).distanceTo(at);
      if (!best || d < best.d) best = { part: q, end, d };
    }
  }
  if (!best || best.d > 0.04) return undefined;
  const { S, inner } = limbSkin(best.part);
  const m = placeOf(best.part);
  const rail = railOf(S, best.end, 30, inner);
  const boot = best.part.name === 'Shaft';
  binding(b, rail, boot ? 0.007 : 0.0085, boot ? 0.003 : 0.0032, true);
  b.shift(0, (q) => q.applyMatrix4(m));
  return { world: true };
};

/** A knee cop: a ridged dome over the joint, with a fluted wing that guards its outer side. */
const Poleyn: Maker = (b, p, s) => {
  const loft = s.recipe.parts.find((x) => x.name === 'Shin' && boneOf(x) === boneOf(p));
  if (!loft) return undefined;
  const shin = Trunk.of(loft);
  const thigh = s.recipe.parts.find((x) => x.name === 'Thigh' && Math.sign(x.pos[0] || ptsOf(x)[0][1]) === Math.sign(p.pos[0]));
  const over = thigh ? Trunk.of(thigh) : shin;
  const sx = p.pos[0] > 0 ? 1 : -1;
  const from = -1.2;
  const to = 1.86;
  const y = p.pos[1] + 0.002;
  const tall = (q: number): number => (q < 0 ? lerp(0.058, 0.034, ramp(0, 1.2, -q)) : lerp(0.058, 0.043, ramp(0.1, 1, q)) + 0.012 * bell(q, 1.42, 0.24) - 0.028 * ramp(1.6, 1.86, q));
  const S: Skin = (u, v) => {
    const q = lerp(from, to, u);
    const k = 2 * v - 1;
    const h = y + k * tall(q);
    // The leg there: shin and thigh, run together over the joint.
    const w = ramp(-0.03, 0.03, h - y);
    const g = shin.girth(clamp(h, shin.lo, shin.hi)).map((x, i) => lerp(x, over.girth(clamp(h, over.lo, over.hi))[i], w));
    const dome = (1 - k * k) ** 0.8 * Math.max(0, Math.cos(q * 0.95)) ** 1.3;
    const swell = 0.0225 + 0.02 * dome + 0.011 * bell(q, 1.6, 0.4);
    const [x, z] = around([h, g[1], g[2], g[3] + swell, g[4] + swell, g[5] + swell], FRONT - sx * q, 2.15);
    return vec(x, h, z);
  };
  const fan = (q: number): number => (q - from) / (to - from);
  const mid = shin.girth(Math.min(shin.hi, y));
  sheet(b, S, {
    thick: 0.003,
    bead: [0.0026, 0.0026, 0.0026, 0.0026],
    cols: 18,
    rows: 9,
    creases: [
      { u: fan(0), w: 0.1, h: (v) => 0.0075 * (1 - (2 * v - 1) ** 2), soft: 1.3 },
      ...[-0.42, 0.42].map((q) => ({ u: fan(q), w: 0.03, h: (v: number) => 0.0026 * (1 - (2 * v - 1) ** 2), soft: 1.2 })),
      ...[1.24, 1.46, 1.68].map((q) => ({ u: fan(q), w: 0.026, h: () => 0.0028, soft: 1.2 })),
    ],
    wear: (u, v) => 0.6 * bell(u, fan(0), 0.16) * bell(v, 0.5, 0.35),
    inner: vec(mid[1], y, mid[2]),
  });
  return { world: true };
};

const Tasset: Maker = (b, _p, s) => {
  const S: Skin = (u, v) => {
    const k = 2 * u - 1;
    const low = -0.13 - 0.024 * (1 - Math.abs(k) ** 1.5) + 0.02 * Math.max(0, Math.abs(k) - 0.75) ** 2 * 9;
    const y = lerp(low, 0.006, v);
    const x = k * 0.066 * lerp(0.93, 1, v);
    return vec(x, y, -4.6 * x * x - 0.55 * y * y);
  };
  const inner = vec(0, -0.07, -0.2);
  sheet(b, S, { thick: 0.0034, bead: s.rarity >= 2 ? [0, 0, 0, 0] : [0.003, 0.003, 0.003, 0], cols: 10, rows: 7, creases: [{ u: 0.5, w: 0.16, h: (v) => 0.006 * (1 - ramp(0.75, 1, v)), soft: 1.35 }], inner });
  if (s.rarity >= 2) {
    b.stuff = 2;
    binding(b, railOf(S, 'l', 7, inner).concat(railOf(S, 'b', 12, inner), railOf(S, 'r', 7, inner)), 0.0075, 0.0034, false);
  }
  for (const x of [-0.036, 0.036]) {
    const at = (y: number, off: number): V3 => vec(x, y, -4.6 * x * x - 0.55 * y * y + off);
    b.stuff = 1;
    ribbon(b, [at(-0.026, 0.0036), at(-0.005, 0.0042), at(0.02, 0.001)], [0, 1, 2].map(() => vec(x * -8, 0, 1).normalize()), 0.019, 0.003);
    b.stuff = 2;
    stud(b, at(-0.019, 0.0066), vec(0, 0, 1), 0.0036);
  }
  b.stuff = 0;
  return { also: [leatherOf(s), trimOf(s)] };
};

// ---------------------------------------------------------------- shoulders

/** Along the arm, metres out from the middle of the body: where a shoulder's cap starts and ends, and how big it is there. */
const CAP: Array<[x: number, up: number, side: number]> = [
  [0.084, 0.1, 0.142],
  [0.106, 0.104, 0.141],
  [0.135, 0.109, 0.133],
  [0.165, 0.11, 0.121],
  [0.195, 0.105, 0.108],
  [0.222, 0.095, 0.097],
  [0.242, 0.084, 0.087],
];
const capAt = (x: number): [number, number] => {
  let i = 0;
  while (i < CAP.length - 2 && x > CAP[i + 1][0]) i++;
  const t = clamp((x - CAP[i][0]) / (CAP[i + 1][0] - CAP[i][0]), -0.3, 1.3);
  const w = (k: 1 | 2): number => {
    const a = CAP[Math.max(0, i - 1)][k];
    const c = CAP[i][k];
    const d = CAP[i + 1][k];
    const e = CAP[Math.min(CAP.length - 1, i + 2)][k];
    return 0.5 * (2 * c + (d - a) * t + (2 * a - 5 * c + 4 * d - e) * t * t + (3 * c - a - 3 * d + e) * t ** 3);
  };
  return [w(1), w(2)];
};
const ARM_UP = 1.43;
const ARM_FRONT = -0.0535;
/** A point round the arm: `q` from straight up (0), forward (+) or back (-). */
const roundArm = (sx: number, x: number, q: number, up: number, side: number): V3 => {
  const c = Math.cos(q);
  const n = Math.sin(q);
  return vec(sx * x, ARM_UP + Math.sign(c) * Math.abs(c) ** 0.92 * up, ARM_FRONT + Math.sign(n) * Math.abs(n) ** 0.92 * side);
};
const capSkin =
  (sx: number, big: number): Skin =>
  (u, v) => {
    const k = 2 * u - 1;
    // Its neck side is cut back in a curve, its arm side hangs lower at the outside.
    const x = lerp(0.086 + 0.03 * Math.abs(k) ** 2.2, 0.238 + 0.012 * (1 - k * k), v);
    const [up, side] = capAt(x);
    return roundArm(sx, x, k * lerp(1.42, 1.9, ramp(0, 0.75, v)), up * big, side * big);
  };
const LAME = 0.037;
const lameSkin =
  (sx: number, i: number, big: number): Skin =>
  (u, v) => {
    const k = 2 * u - 1;
    const x = 0.224 + i * LAME + v * (LAME + 0.017) + 0.013 * (1 - k * k) * v;
    const r = lerp(0.089, 0.071, clamp((x - 0.224) / 0.14, 0, 1)) * big;
    const flare = lerp(-0.004, 0.0045, v);
    return roundArm(sx, x, k * lerp(1.9, 1.66, (i + v) / 4), r + flare, r * 1.03 + flare);
  };
const capCreases = (rarity: number): Crease[] =>
  [0, ...(rarity >= 2 ? [0.105, -0.105, 0.21, -0.21] : [])].map((d) => ({ u: 0.5 + d, w: d ? 0.026 : 0.06, h: (v) => (d ? 0.003 : 0.0052) * ramp(0.12 + Math.abs(d), 0.45 + Math.abs(d), v) * (1 - ramp(0.76, 0.9, v)), soft: 1.25 }));

/** The shoulder's cap and the lames under it, down the arm. */
function shoulder(b: Billet, p: RecipePart, s: Smith, cap: boolean, lames: number[]): void {
  const sx = p.pos[0] > 0 ? 1 : -1;
  const big = 1 + (num(p, 'r', 0.12) - 0.12) * 1.5;
  const inner = vec(sx * 0.17, ARM_UP, ARM_FRONT);
  const bound = s.has('Pauldron rim');
  for (const i of [...lames].reverse()) sheet(b, lameSkin(sx, i, big), { thick: 0.0026, bead: [0, 0, 0, 0.0026], cols: 14, rows: 2, creases: [{ u: 0.5, w: 0.07, h: () => 0.0035, soft: 1.35 }], back: 'none', inner: vec(sx * (0.24 + i * LAME), ARM_UP, ARM_FRONT) });
  if (cap) sheet(b, capSkin(sx, big), { thick: 0.0034, bead: bound ? [0, 0, 0, 0] : [0.003, 0.003, 0.0034, 0.0034], cols: 20, rows: 10, creases: capCreases(s.rarity), wear: (u, v) => 0.36 * bell(u, 0.5, 0.22) * bell(v, 0.5, 0.3), back: 'none', inner });
}

const Pauldron: Maker = (b, p, s) => {
  if (p.shape !== 'sphere' || !boneOf(p).endsWith('Shoulder')) return undefined;
  shoulder(b, p, s, true, [0, 1, 2]);
  return { world: true };
};
const PauldronLame: Maker = (b, p, s) => {
  const i = s.indexOf(p);
  shoulder(b, { ...p, params: { ...p.params, r: 0.1216 } }, s, i === 0, i === 0 ? [] : [i - 1]);
  return { world: true };
};
const PauldronRim: Maker = (b, p, s) => {
  const cap = s.recipe.parts.find((x) => x.name === 'Pauldron' && boneOf(x) === boneOf(p));
  if (!cap) return undefined;
  const sx = p.pos[0] > 0 ? 1 : -1;
  const big = 1 + (num(cap, 'r', 0.12) - 0.12) * 1.5;
  binding(b, railOf(capSkin(sx, big), 'brtl', 24, vec(sx * 0.17, ARM_UP, ARM_FRONT)), 0.0085, 0.0034, true, 0.002);
  return { world: true };
};
/** Rivets at the ends of the shoulder's lames, where they turn. */
function shoulderRivet(b: Billet, p: RecipePart, s: Smith): void {
  const sx = p.pos[0] > 0 ? 1 : -1;
  const i = s.indexOf(p);
  const cap = s.recipe.parts.find((x) => x.name === 'Pauldron' && boneOf(x) === boneOf(p));
  const big = 1 + (num(cap ?? p, 'r', 0.12) - 0.12) * 1.5;
  const [S, u, v] = i < 2 ? [capSkin(sx, big), i ? 0.94 : 0.06, 0.88] : i < 4 ? [lameSkin(sx, 0, big), i % 2 ? 0.93 : 0.07, 0.62] : [lameSkin(sx, 1, big), 0.93, 0.62];
  const at = S(u as number, v as number).clone();
  const n = at.clone().sub(vec(at.x, ARM_UP, ARM_FRONT)).normalize();
  stud(b, at.addScaledVector(n, 0.0032), n, 0.0046);
}

const Rivet: Maker = (b, p, s) => {
  if (boneOf(p).endsWith('Shoulder')) {
    shoulderRivet(b, p, s);
    return { world: true };
  }
  const chest = ChestRivet(b, p, s);
  if (chest) return chest;
  // On a limb: standing on the plate it holds.
  const loft = s.recipe.parts.find((x) => x.name === 'Plate' && boneOf(x) === boneOf(p));
  if (!loft) return undefined;
  const { t } = limbSkin(loft);
  const m = placeOf(loft);
  const at = vec(p.pos[0], p.pos[1], p.pos[2]).applyMatrix4(m.clone().invert());
  const g = t.girth(at.y);
  const a = Math.atan2(at.z - g[2], at.x - g[1]);
  stud(b, t.off(at.y, a, 0.003), t.out(at.y, a), 0.0042);
  b.shift(0, (q) => q.applyMatrix4(m));
  return { world: true };
};

// ---------------------------------------------------------------- hands

const PALM_Z = -0.057;
/** Where each finger's knuckle is across the hand (z), index first. */
const KNUCKLES = [-0.0285, -0.0535, -0.0765, -0.0945];
/** The back of a hand, wrist to knuckles. */
const handSkin =
  (sx: number, off: number): Skin =>
  (u, v) => {
    const q = 2 * u - 1;
    const x = lerp(0.672, 0.798 - 0.008 * q * q, v);
    const wide = lerp(0.044, 0.0505, ramp(0, 0.4, v));
    const high = 0.0285 - 0.005 * ramp(0.6, 1, v) - 0.003 * (1 - ramp(0, 0.3, v)) + off;
    return vec(sx * x, 1.434 + 0.004 + high * Math.max(0, 1 - Math.abs(q) ** 2.6) ** 0.55, PALM_Z + 0.002 + q * (wide + off));
  };
const HandPlate: Maker = (b, p) => {
  const sx = p.pos[0] > 0 ? 1 : -1;
  const creases = KNUCKLES.map((z): Crease => ({ u: clamp((z - PALM_Z - 0.002) / 0.0555 / 2 + 0.5, 0.06, 0.94), w: 0.085, h: (v) => 0.0032 * ramp(0.25, 0.75, v), soft: 1.4 }));
  sheet(b, handSkin(sx, 0.005), { thick: 0.0024, bead: [0.0018, 0.0018, 0.0018, 0], cols: 10, rows: 6, creases, lift: (_u, v) => 0.0016 * Math.max(0, Math.sin(v * Math.PI * 4.5)) ** 2 * (1 - ramp(0.45, 0.6, v)), inner: vec(sx * 0.735, 1.425, PALM_Z) });
  return { world: true };
};
/** The middle of a knuckle's dome. */
const knuckleAt = (sx: number, z: number): V3 => handSkin(sx, 0.005)(clamp((z - PALM_Z - 0.002) / 0.0555 / 2 + 0.5, 0.06, 0.94), 0.97).clone();
/** The knuckle a stone is set on, if there is one. */
const JEWELLED = 1;
/** A row of small domes over the knuckles; the one a stone goes on is a seat for it. */
const KnucklePlate: Maker = (b, p, s) => {
  const sx = p.pos[0] > 0 ? 1 : -1;
  KNUCKLES.forEach((z, i) => {
    const at = knuckleAt(sx, z);
    const from = b.count;
    const r = 0.0118;
    if (i === JEWELLED && s.has('Knuckle gem')) turned(b, [[r * 1.06, -0.002, 0], [r * 1.06, 0.0016, 0.5], [r * 0.98, 0.0052, 0.8], [r * 0.78, 0.0058, 0.8], [r * 0.7, 0.003, -0.5], [0, 0.003, -0.6]], { seg: 14 });
    else turned(b, [[r, -0.002, 0], [r, 0.0014, 0.5], [r * 0.8, 0.0046, 0.4], [r * 0.45, 0.0078, 0.6], [0, 0.0098, 0.9]], { seg: 10 });
    b.shift(from, (q) => q.set(at.x + q.x * 1.12 + sx * 0.001, at.y + q.y - 0.001, at.z + q.z * 0.92));
  });
  return { world: true };
};
/** The stone on the knuckles, set down in its seat with its table up. */
const KnuckleGem: Maker = (b, p, s) => {
  if (!s.has('Knuckle plate')) return undefined;
  const sx = p.pos[0] > 0 ? 1 : -1;
  const at = knuckleAt(sx, KNUCKLES[JEWELLED]);
  stone(b, 0.0086, 0.0058, 0, 8, 0.55);
  b.shift(0, (q) => q.set(at.x + q.x * 1.12 + sx * 0.001, at.y + 0.0036 + q.y, at.z + q.z * 0.92));
  return { world: true, crease: 8 };
};
/** A finger's plate: curved over it, lapping the next, with a ridge down it. */
const FingerLame: Maker = (b, p) => {
  const w = num(p, 'w', 0.03);
  const d = num(p, 'd', 0.025);
  const r = d / 1.9;
  const sx = p.pos[0] > 0 ? 1 : -1;
  const S: Skin = (u, v) => {
    const q = (2 * u - 1) * 1.2;
    const x = sx * lerp(-w / 2 - 0.0015, w / 2 + 0.003 + 0.0035 * (1 - (q / 1.2) ** 2), v);
    const R = r * 1.05 + 0.0012 + lerp(0, 0.0012, v);
    return vec(x, -r * 0.75 + Math.cos(q) * R, Math.sin(q) * R);
  };
  sheet(b, S, { thick: 0.0013, cols: 6, rows: 1, creases: [{ u: 0.5, w: 0.17, h: () => 0.0012, soft: 1.2 }], sharp: true, inner: vec(0, -r * 0.75, 0) });
  return { crease: 24 };
};
const GLOVE = { mat: 'leather', tone: 0.8 } as const;
const Finger: Maker = (b, p) => {
  const rt = num(p, 'rt', 0.01);
  const rb = num(p, 'rb', 0.012);
  const h = num(p, 'h', 0.03);
  turned(b, [[rb * 0.98, 0], [rb * 1.02, h * 0.22], [lerp(rb, rt, 0.5) * 0.985, h * 0.5], [rt * 1.02, h * 0.8], [rt, h]], { seg: 9 });
  return p.mat === 'leather' ? undefined : GLOVE;
};
const Knuckle: Maker = (b, p) => {
  const r = num(p, 'r', 0.012);
  turned(b, Array.from({ length: 6 }, (_, i): [number, number] => { const a = lerp(-FRONT, FRONT, i / 5); return [Math.max(0, Math.cos(a) * r), Math.sin(a) * r]; }), { seg: 9 });
  return p.mat === 'leather' ? undefined : GLOVE;
};
const Palm: Maker = (b, p) => {
  // Its cuff goes on up the wrist, under the gauntlet's: bend the hand and there's leather there, not skin.
  const own = Trunk.of(p).rings;
  const w = own[0];
  const t = new Trunk([[w[0] - 0.05, w[1], w[2] + 0.003, 0.031, 0.036, 0.036], [w[0] - 0.024, w[1], w[2] + 0.002, 0.0285, 0.0375, 0.0375], ...own], num(p, 'power', 2));
  sheet(b, (u, v) => t.point(lerp(t.lo, t.hi, v), -FRONT - u * TAU), { thick: 0.0005, cols: 14, rows: 6, wrap: true, back: 'none', inner: t.middle((t.lo + t.hi) / 2) });
  return p.mat === 'leather' ? undefined : GLOVE;
};

// ---------------------------------------------------------------- feet

/** The top of the foot, `z` along it (heel to toe), `q` round over it (-1 the inner side .. 1 the outer). */
function footOf(p: RecipePart): (z: number, q: number, off: number) => V3 {
  const t = Trunk.of(p);
  return (z, q, off) => {
    const g = t.girth(z);
    const a = q * 1.36;
    const h = g[4] + off;
    return vec(g[1] + Math.sin(a) * (g[3] + off), p.pos[1] - g[2] + Math.cos(a) ** 0.86 * h, z);
  };
}
/** Boot leather is walked in: darker than a glove or a strap of the same hide. The foot's darker than its leg (30 Dec 2026: two
 * tones read as a made boot, one as a sock). */
const BOOT = 0.66;
const BOOT_LEG = 0.8;

/** A row of stitches: short dashes along a line on a surface, `out` off it at each place. */
function stitches(b: Billet, line: V3[], out: V3[], every = 0.0058): void {
  let run = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const c = line[i];
    const len = a.distanceTo(c);
    for (let d = Math.ceil(run / every) * every - run; d + every * 0.55 < len; d += every) {
      const p0 = a.clone().lerp(c, d / len);
      const p1 = a.clone().lerp(c, (d + every * 0.55) / len);
      const n = out[i - 1].clone().lerp(out[i], d / len).normalize();
      ribbon(b, [p0.addScaledVector(n, 0.0006), p1.addScaledVector(n, 0.0006)], [n, n], 0.0017, 0.0008);
    }
    run += len;
  }
}

/** How high the top of a boot's upper stands at (x, z), on its foot's own rings: null off it. */
function footTop(foot: RecipePart): (x: number, z: number) => number | null {
  const t = Trunk.of(foot);
  const k = 2 / t.power;
  return (x, z) => {
    if (z < t.lo || z > t.hi) return null;
    const g = t.girth(z);
    const c = (Math.abs(x - g[1]) / g[3]) ** (1 / k);
    return c >= 1 ? null : foot.pos[1] - g[2] + (1 - c * c) ** (k / 2) * g[4];
  };
}

/** A boot's upper: its surface `z` along it and `a` round it (and `off` out of it), and where its toe cap and heel counter end. */
function upperOf(p: RecipePart) {
  const own = Trunk.of(p);
  const [heel, toe] = [own.rings[0], own.rings[own.rings.length - 1]];
  // An end's ring, `out` past it and smaller by `k`, standing on the same sole.
  const end = (r: Girth, out: number, k: number, low: number): Girth => [r[0] + out, r[1], r[2] + r[5] * (1 - low), r[3] * k, r[4] * low, r[5] * low];
  const t = new Trunk([end(heel, -0.0125, 0.42, 0.6), end(heel, -0.0095, 0.72, 0.8), end(heel, -0.004, 0.93, 0.95), ...own.rings, end(toe, 0.006, 0.9, 0.93), end(toe, 0.0115, 0.66, 0.8), end(toe, 0.0145, 0.36, 0.62)], own.power);
  const soft = p.mat === 'leather' || p.mat === 'cloth';
  // A leather boot is cut and sewn (30 Dec 2026, the creative director: "bland"): a toe cap laid over the vamp, its edge
  // swept back along the sides, and a heel counter round the back, each a layer proud of the upper.
  const capAt = (c: number): number => own.hi - 0.046 + 0.026 * c * c;
  const counterAt = (c: number): number => own.lo + 0.036 - 0.014 * c * c;
  const layer = (z: number, c: number, s: number): number => (!soft || s < -0.35 ? 0 : 0.0024 * (ramp(-0.001, 0.001, z - capAt(c)) + ramp(-0.001, 0.001, counterAt(c) - z)));
  /** On the upper `z` along it and `a` round it, `off` out of it. */
  const at = (z: number, a: number, off = 0): [number, number, number, number] => {
    const g = t.girth(z);
    const c = Math.cos(a);
    const s = Math.sin(a);
    const pow = 2 / (s < 0 ? 5 : own.power);
    // Leather gives where the toes bend.
    const fold = soft && s > 0 ? 0.0016 * Math.sin(z * 260 + c) * bell(z, 0.075, 0.03) * s : 0;
    const up = layer(z, c, s) + off;
    return [g[1] + Math.sign(c) * Math.abs(c) ** pow * g[3] + c * up, p.pos[1] - g[2] + Math.sign(s) * Math.abs(s) ** pow * g[4] + fold - (s < 0 ? 0.002 : 0) + Math.max(0, s) * up, c, s];
  };
  return { own, t, soft, at, capAt, counterAt };
}

/** The upper: flat underneath, where it meets the sole, and rounded in at the heel and the toe. */
const Foot: Maker = (b, p) => {
  const { own, t, soft, at, capAt, counterAt } = upperOf(p);
  const n = 24;
  const rows = [];
  const zs = [t.lo, own.lo - 0.0095, own.lo - 0.004, own.lo, ...Array.from({ length: 15 }, (_, i) => lerp(own.lo, own.hi, (i + 1) / 16)), own.hi, own.hi + 0.006, own.hi + 0.0115, t.hi];
  for (const z of zs) {
    const row = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU - FRONT;
      const [x, y, , s] = at(z, a);
      row.push(b.point(x, y, z, (i / n) * 0.3, z, s > 0.86 ? 0.25 : 0));
    }
    rows.push(row);
  }
  b.skin(rows);
  for (const [row, flip] of [[rows[0], false], [rows[rows.length - 1], true]] as const) {
    const z = row === rows[0] ? t.lo - 0.0012 : t.hi + 0.0012;
    const g = t.girth(z);
    const mid = b.point(g[1], p.pos[1] - g[2], z, 0.15, z, 0);
    for (let i = 0; i < n; i++) flip ? b.tri(row[i], row[i + 1], mid) : b.tri(row[i + 1], row[i], mid);
  }
  if (soft) {
    // Sewn along the cap's and the counter's edges, just inside them.
    for (const [seam, inside] of [[capAt, 0.0035], [counterAt, -0.0035]] as const) {
      const line: V3[] = [];
      const out: V3[] = [];
      for (let i = 0; i <= 28; i++) {
        const a = lerp(-0.25, Math.PI + 0.25, i / 28);
        const c = Math.cos(a);
        const z = seam(c) + inside;
        const [x, y] = at(z, a, 0.0003);
        line.push(vec(x, y, z));
        out.push(vec(c, Math.max(0, Math.sin(a)), 0).normalize());
      }
      stitches(b, line, out);
    }
  }
  return { world: true, crease: 50, deep: soft ? 0.5 : undefined, tone: soft ? BOOT : undefined };
};
/** A steel toe cap: a shell over the toe, its edge where the leather one's is (it was a box, whose corners stood out of it). */
const ToeCap: Maker = (b, p, s) => {
  const foot = s.recipe.parts.find((x) => x.name === 'Foot' && boneOf(x) === boneOf(p));
  if (!foot) return undefined;
  const { t, at, capAt } = upperOf(foot);
  const S: Skin = (u, v) => {
    const a = lerp(-1.42, Math.PI + 1.42, u);
    const z = lerp(capAt(Math.cos(a)) - 0.0035, t.hi + 0.0008, v ** 0.7);
    const [x, y] = at(z, a, 0.0026);
    return vec(x, y, z);
  };
  const mid = at(lerp(t.hi - 0.03, t.hi, 0.5), FRONT, 0);
  sheet(b, S, { thick: 0.0022, bead: [0.0016, 0.0016, 0.0022, 0], cols: 18, rows: 9, creases: [{ u: 0.5, w: 0.09, h: (v) => 0.0016 * (1 - v), soft: 1.3 }], back: 'lip', inner: vec(mid[0], mid[1] - 0.02, t.hi - 0.03) });
  return { world: true };
};
/** Lames over the foot, each riding over the next toward the toe. */
const SabatonLame: Maker = (b, p, s) => {
  const foot = s.recipe.parts.find((x) => x.name === 'Foot' && boneOf(x) === boneOf(p));
  if (!foot) return undefined;
  const at = footOf(foot);
  const i = s.indexOf(p);
  for (const n of [i * 2 + 1, i * 2]) {
    const z0 = lerp(-0.004, 0.158, n / 8);
    const S: Skin = (u, v) => {
      const q = 2 * u - 1;
      return at(z0 + lerp(0, 0.031, v) + 0.011 * (1 - q * q) * v, q, lerp(0.0012, 0.0046, v));
    };
    sheet(b, S, { thick: 0.002, bead: [0, 0, 0, 0.0017], cols: 9, rows: 1, creases: [{ u: 0.5, w: 0.13, h: () => 0.003, soft: 1.3 }], back: 'lip', inner: vec(at(0.05, 0, 0).x, 0.01, z0) });
  }
  return { world: true, tint: foot.tint ?? undefined, mat: foot.mat };
};
/**
 * A boot's leg grown out of its foot (30 Dec 2026, the creative director: it stood off the middle of the foot, and met it in a
 * step). Its lowest part flares out and down until it lies on the upper all round: furthest over the instep, as a boot's
 * vamp does, least at the heel. Above that, the leg as it was.
 */
const FLARE = 0.32;
function flared(S: Skin, t: Trunk, foot: RecipePart): Skin {
  const top = footTop(foot);
  const y1 = Math.min(t.hi - 0.04, t.lo + 0.045);
  const vOf = (y: number): number => clamp((y - t.lo) / (t.hi - t.lo), 0, 1);
  const v1 = vOf(y1);
  const c = t.middle(y1);
  const feet = new Map<number, V3>();
  /** Where it lies on the foot, `u` round. */
  const onFoot = (u: number): V3 => {
    const key = Math.round(u * 1e5);
    const known = feet.get(key);
    if (known) return known;
    const p1 = S(u, v1);
    const rl = Math.hypot(p1.x - c.x, p1.z - c.z) || 1e-4;
    const ux = (p1.x - c.x) / rl;
    const uz = (p1.z - c.z) / rl;
    let r = rl + 0.009 + 0.026 * Math.max(0, uz) ** 1.4;
    let h = top(c.x + ux * r, c.z + uz * r);
    while (h === null && r > rl) h = top(c.x + ux * (r -= 0.0015), c.z + uz * r);
    const q = vec(c.x + ux * r, Math.min(y1 - 0.012, (h ?? t.lo) - 0.0012), c.z + uz * r);
    feet.set(key, q);
    return q;
  };
  return (u, v) => {
    if (v >= FLARE) return S(u, lerp(v1, 1, (v - FLARE) / (1 - FLARE)));
    const k = v / FLARE;
    const f = onFoot(u);
    const y = lerp(f.y, y1, k);
    const leg = S(u, vOf(y));
    // Out fast near the foot, as leather is drawn over a last.
    const w = (1 - k) ** 2;
    const q = vec(lerp(leg.x, f.x, w), y, lerp(leg.z, f.z, w));
    const h = top(q.x, q.z);
    if (h !== null) q.y = Math.max(q.y, h - 0.0012);
    return q;
  };
}

const Shaft: Maker = (b, p, s) => {
  const { S: leg, t, inner } = limbSkin(p);
  const foot = s.recipe.parts.find((x) => x.name === 'Foot' && boneOf(x) === boneOf(p));
  const S = foot ? flared(leg, t, foot) : leg;
  const soft = p.mat === 'leather' || p.mat === 'cloth';
  const yOf = (v: number): number => (v < FLARE ? lerp(t.lo - 0.03, t.lo + 0.045, v / FLARE) : lerp(t.lo + 0.045, t.hi, (v - FLARE) / (1 - FLARE)));
  sheet(b, S, {
    thick: 0.003,
    bead: [0, 0, foot ? 0.0018 : 0, soft ? 0.003 : 0.0022],
    cols: 22,
    rows: soft ? 20 : 12,
    wrap: true,
    // Leather folds where the ankle bends.
    lift: soft ? (u, v) => { const y = yOf(v); return 0.0022 * Math.sin(y * 210 + Math.sin(u * TAU) * 1.6) * bell(y, 0.125, 0.04) * ramp(0.05, 0.2, v); } : undefined,
    creases: soft ? [{ u: 0.25, w: 0.012, h: () => 0.0014 }, { u: 0.75, w: 0.012, h: () => 0.0014 }, { u: 0, w: 0.01, h: () => -0.0012 }, { u: 1, w: 0.01, h: () => -0.0012 }] : [{ u: 0.5, w: 0.08, h: (v) => 0.004 * ramp(0.2, 0.5, v), soft: 1.35 }],
    inner,
  });
  if (soft) {
    const centre = (q: V3): V3 => { const m = t.middle(clamp(q.y, t.lo, t.hi)); return vec(q.x - m.x, 0, q.z - m.z).normalize(); };
    // Sewn where it lies on the foot, and up the seam at its back.
    if (foot) {
      const line = Array.from({ length: 49 }, (_, i) => S(i / 48, 0.035));
      stitches(b, line, line.map((q) => centre(q).setY(0.6).normalize()));
    }
    for (const side of [0.012, -0.012]) {
      const u = (side + 1) % 1;
      const line = Array.from({ length: 25 }, (_, i) => S(u, lerp(FLARE * 0.4, 0.86, i / 24)));
      stitches(b, line, line.map(centre), 0.0048);
    }
    // A turned-down cuff at the top, when it has none of its own: a fold of the same hide, a little proud and flared.
    if (!s.has('Cuff')) {
      const lo = t.hi - 0.036;
      const hi = t.hi - 0.004;
      const C: Skin = (u, v) => t.off(lerp(lo, hi, v), -FRONT - u * TAU, 0.0042 + 0.0035 * v);
      sheet(b, C, { thick: 0.0024, bead: [0, 0, 0.0028, 0.0016], cols: 22, rows: 4, wrap: true, creases: [0.1, 0.35, 0.6, 0.85].map((u): Crease => ({ u, w: 0.03, h: (v) => -0.0016 * (1 - v), soft: 1.3 })), inner });
      const line = Array.from({ length: 49 }, (_, i) => C(i / 48, 0.16));
      stitches(b, line, line.map(centre));
    }
  }
  return soft ? { deep: 0.5, tone: BOOT_LEG } : undefined;
};
/** A boot's sole: a leather slab a little proud of the upper all round. */
const Sole: Maker = (b, p) => {
  const t = Trunk.of(p);
  const n = 26;
  const line = (grow: number): Array<[number, number]> =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU;
      const z = lerp(t.lo, t.hi, (1 - Math.cos(a)) / 2);
      const g = t.girth(z);
      const end = Math.abs(Math.sin(a)) ** 0.55;
      return [g[1] + Math.sign(Math.sin(a)) * (g[3] + grow) * end, z + (z - (t.lo + t.hi) / 2) * grow * 8];
    });
  const y = p.pos[1];
  // Off the ground under the waist of the foot (30 Dec 2026): the heel stands as a block of its own, as a boot's does.
  const waist = lerp(t.lo, t.hi, 0.46);
  const arch = (z: number): number => 0.0062 * clamp(1.6 * bell(z, waist, 0.042), 0, 1);
  const rows = ([[0, -0.0022, 0.2, 1], [0.0012, 0.0008, 0.5, 1], [y * 0.62, 0.0012, 0.35, 0.5], [y * 0.78, -0.0004, -0.35, 0.3], [y * 1.05, 0.0002, 0.3, 0], [y * 1.3, -0.0026, 0.1, 0], [y * 1.35, -0.012, -0.3, 0]] as Array<[number, number, number, number]>).map(([h, grow, e, lifts]) => {
    const l = line(grow);
    return [...l, l[0]].map(([x, z], i) => b.point(x, h + arch(z) * lifts, z, i * 0.02, h, e));
  });
  b.skin(rows, true);
  const mid = b.point(t.girth((t.lo + t.hi) / 2)[1], arch(waist), (t.lo + t.hi) / 2, 0, 0, 0);
  for (let i = 0; i < n; i++) b.tri(rows[0][i + 1], rows[0][i], mid);
  // Its welt, stitched all round.
  const welt = line(0.0014);
  const ring = [...welt, welt[0]].map(([x, z]) => vec(x, y * 0.92, z));
  const c = vec(t.girth((t.lo + t.hi) / 2)[1], 0, (t.lo + t.hi) / 2);
  stitches(b, ring, ring.map((q) => vec(q.x - c.x, 0, q.z - c.z).normalize()), 0.0046);
  return { world: true, mat: 'leather', tone: 0.48 };
};

// ---------------------------------------------------------------- what's worn under it

/** A forearm's sleeve goes on up inside the upper arm's: they only just met at the elbow, and a bent one showed a gap. */
function upInside(own: Trunk, p: RecipePart, s: Smith): Trunk {
  const upper = s.named.get('Sleeve')?.find((q) => boneOf(q).slice(0, 4) === boneOf(p).slice(0, 4));
  if (!upper) return own;
  const over = Trunk.of(upper);
  const less = (g: Girth, by: number): Girth => [g[0], g[1], g[2], g[3] - by, g[4] - by, g[5] - by];
  const [first, ...rest] = own.rings;
  return new Trunk([...[0.062, 0.042, 0.022].map((up) => less(over.girth(first[0] - up), 0.0085)), less(first, 0.0065), ...rest], own.power);
}
/** Cloth or mail round a limb or the body: it hangs in folds where the joint bends, and has no need of more points than it shows. */
const Soft: Maker = (b, p, s) => {
  const own = Trunk.of(p);
  const top = own.rings[own.rings.length - 1];
  // A shirt comes up round the neck: a hollow showed between it and a gorget.
  const collar = p.name === 'Undershirt' && top[0] > 1.5;
  const t = collar ? new Trunk([...own.rings, [top[0] + 0.012, 0, top[2] + 0.004, 0.062, 0.056, 0.056], [top[0] + 0.027, 0, top[2] + 0.008, 0.05, 0.05, 0.05]], own.power) : p.name === 'Forearm sleeve' ? upInside(own, p, s) : own;
  const long = t.hi - t.lo;
  const cloth = p.mat === 'cloth';
  const arm = Math.abs(p.rot[2]) > 45;
  // An elbow bends right over: enough rows there to turn in, not fold.
  const rows = clamp(Math.round(long / (cloth && arm ? 0.017 : arm ? 0.024 : 0.045)), 2, 22);
  sheet(b, (u, v) => t.point(lerp(t.lo, t.hi, v), -FRONT - u * TAU), {
    thick: 0.0024,
    cols: arm || /Leg$/.test(boneOf(p)) ? 16 : 24,
    rows,
    // Over the shoulders it turns in sharply: a row for each of its rings there.
    vs: collar ? t.rings.filter((r) => r[0] > 1.47 && r[0] < t.hi).map((r) => (r[0] - t.lo) / long) : undefined,
    wrap: true,
    back: 'none',
    lift: cloth && arm ? (u, v) => 0.0024 * Math.sin(v * long * 150 + 2.2 * Math.sin(u * TAU + v * 3)) * (0.35 + 0.65 * ramp(0.15, 0.95, v)) + 0.0014 * Math.sin(v * 21 + u * TAU * 2) : undefined,
    inner: t.middle((t.lo + t.hi) / 2),
  });
};
/** The sleeve's head: the recipe's ball over the shoulder, drawn down onto the sleeve to end in an even hem round the arm. */
const ShoulderCap: Maker = (b, p, s) => {
  const r = num(p, 'r', 0.06);
  const sleeve = s.named.get('Sleeve')?.find((q) => boneOf(q) === boneOf(p));
  if (!sleeve) {
    turned(b, Array.from({ length: 9 }, (_, i): [number, number] => { const a = lerp(-FRONT, FRONT, i / 8); return [Math.max(0, Math.cos(a) * r), Math.sin(a) * r]; }), { seg: 14 });
    return;
  }
  const t = Trunk.of(sleeve);
  // The sleeve runs along the arm: its own height is the arm's length, its own width the arm's height.
  const side = sleeve.rot[2] < 0 ? 1 : -1;
  const ball = vec(-side * p.pos[1], side * p.pos[0], p.pos[2]);
  const size = vec(r * p.scale[1], r * p.scale[0], r * p.scale[2]);
  // Evenly along the ball where it's round, then straight down the arm, or the mail over its top would stretch.
  const down = (v: number): number => (v < 0.64 ? Math.sin(lerp(-0.92, 0.35, v / 0.64)) : lerp(Math.sin(0.35), 1.02, (v - 0.64) / 0.36));
  sheet(
    b,
    (u, v) => {
      const y = ball.y + size.y * down(v);
      const g = t.girth(clamp(y, t.lo, t.hi));
      const mid = vec(g[1], y, g[2]);
      const out = t.point(clamp(y, t.lo, t.hi), -FRONT - u * TAU);
      out.y = y;
      out.sub(mid);
      const own = out.length() || 1e-6;
      out.divideScalar(own);
      // How far out the ball reaches that way.
      const o = mid.clone().sub(ball).divide(size);
      const d = out.clone().divide(size);
      const [A, B, C] = [d.dot(d), o.dot(d), o.dot(o) - 1];
      const D = B * B - A * C;
      const round = D > 0 ? (-B + Math.sqrt(D)) / A : 0;
      const hem = own + 0.0045;
      const near = Math.max(0, 0.016 - Math.abs(hem - round)) / 0.016;
      const at = mid.addScaledVector(out, Math.max(hem, round) + near * near * 0.004);
      return vec(side * at.y, -side * at.x, at.z);
    },
    { thick: 0.0026, cols: 20, rows: 9, wrap: true, back: 'none', inner: new THREE.Vector3().fromArray(p.pos) },
  );
  return { world: true };
};

/** The smith at work: a few makers are called without one. */
let smithNow: Smith | null = null;
const none: Maker = () => ({ none: true });
/** Only when the piece is body armour (a ring has a Buckle's name on nothing, a sword's Rim is something else). */
const worn =
  (m: Maker): Maker =>
  (b, p, s) => {
    smithNow = s;
    return m(b, p, s);
  };

/** What each part of a suit is made as, by its name; undefined from a maker: the plain finish for its shape. */
export const HARNESS: Record<string, Maker> = Object.fromEntries(
  Object.entries({
    Cuirass,
    Gorget,
    'Fauld lame': Fauld,
    Belt,
    Buckle,
    Rivet,
    Ridge: none,
    'Lamellar row': LamellarRow,
    'Shoulder yoke': Yoke,
    Plate: LimbPlate,
    Lame: LimbLame,
    Rim,
    'Cuff rim': Rim,
    Cuff,
    Poleyn,
    Tasset,
    Pauldron,
    'Pauldron lame': PauldronLame,
    'Pauldron rim': PauldronRim,
    'Hand plate': HandPlate,
    'Knuckle plate': KnucklePlate,
    'Knuckle gem': KnuckleGem,
    'Finger lame': FingerLame,
    Finger,
    Thumb: Finger,
    Knuckle,
    Fingertip: Knuckle,
    'Thumb pad': Knuckle,
    Palm,
    'Sabaton lame': SabatonLame,
    'Toe cap': ToeCap,
    Foot,
    Shaft,
    Sole,
    Undershirt: Soft,
    Sleeve: Soft,
    'Forearm sleeve': Soft,
    Waist: Soft,
    Gusset: Soft,
    Thigh: Soft,
    Shin: Soft,
    Padding: Soft,
    'Shoulder cap': ShoulderCap,
  }).map(([k, m]) => [k, worn(m)]),
);
/** The types of gear it's for. */
export const HARNESS_TYPES = new Set(['chest', 'pauldrons', 'legs', 'greaves', 'gloves', 'bracers', 'boots']);

/** How far parts laid on the breastplate (its badge) must move out to stand on it. */
export function proudOf(p: RecipePart, s: Smith): V3 | null {
  if (s.type !== 'chest' || !s.has('Cuirass') || p.shape === 'loft' || p.pos[1] < 1.05 || p.pos[2] < 0.05 || Math.abs(p.pos[0]) > 0.12) return null;
  const t = trunkOf(s);
  if (!t) return null;
  const y = p.pos[1];
  const a = t.angleAt(y, p.pos[0]) || FRONT;
  const k = (FRONT - a) / HALF;
  const on = t.point(y, a).z + 0.0042 + chestLift(true, k, y);
  return vec(0, 0, Math.max(0, on - p.pos[2] - 0.001) + 0.002);
}
export type { Rail };
