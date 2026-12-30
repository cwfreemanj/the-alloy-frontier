/**
 * Every part of a forge recipe, given its real form (docs/gear-finish.md). The recipe says "a box this big, here": a box
 * called a crossguard becomes one, a box called a fuller becomes the groove itself. Each maker shapes the part in the
 * part's own space at the recipe's own size and place, so grips, reaches and fits stay the generator's.
 *
 * A part with no maker of its own gets the plain finish for its shape: curves with enough facets, edges eased and rubbed.
 */
import * as THREE from 'three';
import type { Recipe, RecipePart } from '../../world/workshop/core.js';
import { Billet } from './Billet';
import { blade, bladeForm, knapped, prism, type BladeForm, type BladeSpec } from './blade';
import type { Grain } from './grain';
import { HARNESS, HARNESS_TYPES } from './harness';
import { glaze, lattice } from './panes';
import { boneOf, num, ptsOf } from './read';
import { around, bar, clamp, eased, hoop, lerp, loftSide, middleOf, plate, ramp, smoothed, stone, through, tube, turned, inwards, type Flat, type Girth, type Pt, type Station } from './shapes';

/** How a part came out: how sharp a bend stays a crease, and any change to what it's made of. */
export interface Made {
  crease?: number;
  grain?: Grain;
  /** The grain's uv is already in swatches (wound strips, twisted wire). */
  turns?: boolean;
  deep?: number;
  rough?: number;
  metal?: number;
  welded?: number;
  glow?: number;
  /** Its colour, darker (below 1) or lighter. */
  tone?: number;
  /** Turn the grain a quarter, to run across the part. */
  across?: boolean;
  /** Tilt each facet a little its own way (cut and struck stone), in radians. */
  facet?: number;
  /**
   * It's a mirror (glass, or a ground blade), so how each of its facets is shaded is what it shows. `bow`: a little rounded,
   * up the part's y and across it (radians a metre), so that it holds a picture of the world and not one spot of it. `flat`:
   * otherwise flat, though the sheet it's in is curved; `lean`: it faces that many times as far out as the sheet does
   * there; `tilt`: and a little its own way (radians).
   */
  mirror?: { bow: [along: number, across: number]; flat?: boolean; lean?: number; tilt?: number };
  /** Nothing to draw: another part has it (a carved fuller, one helix for a row of rings). */
  none?: boolean;
  /** Made where it stands in the recipe, not in the part's own space. */
  world?: boolean;
  /** Made of something else than the recipe says (a glove's fingers under their plates are leather). */
  mat?: string;
  tint?: string;
  /** What else is on it (Billet.stuff 1, 2, ...): its straps, its studs. */
  also?: Array<Pick<RecipePart, 'mat' | 'tint' | 'name'>>;
  /** Billet.stuff 1 is the same stuff in this colour (a blade's fuller, never ground bright as its faces are). */
  second?: string;
}
export type Maker = (b: Billet, p: RecipePart, s: Smith) => Made | void;

/** Ironglass where a blade is made of it: its colour in a piece that has no stone of its own. */
const IRONGLASS = '#7cb6d4';

/** The recipe being finished: what a maker may need to know about the other parts. */
export class Smith {
  readonly named = new Map<string, RecipePart[]>();
  readonly type: string;
  private seed: number;
  /** Is it a glasswright's piece: ironglass, and not only a little of it as inlay? Then its panes, plates and edges are glass. */
  readonly glazed: boolean;
  /** The colour of that glass in this piece. */
  readonly pane: string;
  /** The sword's blade: its shape, and where its base is. */
  readonly blade: { spec: BladeSpec; form: BladeForm; part: RecipePart } | null = null;

  constructor(
    readonly recipe: Recipe,
    /** 0 common .. 5 mythic. */
    readonly rarity: number,
  ) {
    const meta = (recipe as { meta?: { type?: unknown; ingredients?: { crystal?: unknown }; proportions?: { crystal?: number } } }).meta;
    this.type = String(meta?.type ?? '');
    this.glazed = meta?.ingredients?.crystal === 'ironglass' && (meta.proportions?.crystal ?? 0) > 0.2;
    this.pane = recipe.parts.find((p) => p.mat === 'crystal')?.tint ?? IRONGLASS;
    let h = 2166136261;
    for (const c of `${recipe.id}|${recipe.name}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    this.seed = h >>> 0;
    for (const p of recipe.parts) {
      const list = this.named.get(p.name);
      if (list) list.push(p);
      else this.named.set(p.name, [p]);
    }
    const part = this.first('Blade');
    if (part?.shape === 'blade') {
      const spec = bladeSpec(part, this);
      this.blade = { spec, form: bladeForm(spec), part };
    }
  }

  first(name: string): RecipePart | undefined {
    return this.named.get(name)?.[0];
  }
  has(name: string): boolean {
    return this.named.has(name);
  }
  /** Which one of its name a part is, on its bone. */
  indexOf(p: RecipePart): number {
    return (this.named.get(p.name) ?? []).filter((q) => boneOf(q) === boneOf(p)).indexOf(p);
  }
  /** The same run of random numbers for the same piece, every time. */
  rnd = (): number => {
    this.seed = (Math.imul(this.seed ^ (this.seed >>> 15), 0x2c1b3c6d) + 0x297a2d39) | 0;
    return ((this.seed ^ (this.seed >>> 12)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- turning a billet onto another axis

/** What was made up the y axis now lies along z (its y = 0 end at z = 0). */
const ontoZ = (b: Billet, from = 0): void => b.shift(from, (p) => p.set(p.x, -p.z, p.y));
/** What was made up the y axis now lies along x. */
const ontoX = (b: Billet, from = 0): void => b.shift(from, (p) => p.set(p.y, -p.x, p.z));

// ---------------------------------------------------------------- plain finishes, by shape

const STONES = new Set(['crystal', 'gem']);

/** A round part's outline, [radius, y], with its two ends eased. */
const drum = (rb: number, rt: number, h: number, ease: number): Pt[] => eased([[0, 0], [rb, 0], [rt, h], [0, h]], Math.min(ease, h * 0.3, Math.max(rb, rt) * 0.3));

const facetsFor = (r: number, lo = 10, hi = 32): number => clamp(Math.round(9 + Math.sqrt(r) * 95), lo, hi);

const SHAPE: Record<string, Maker> = {
  box: (b, p) => {
    const w = num(p, 'w', 1);
    const h = num(p, 'h', 1);
    const d = num(p, 'd', 1);
    const ease = Math.min(0.0024, Math.min(w, h, d) * 0.2);
    // Along its longest side.
    if (h >= w && h >= d) bar(b, [{ y: 0, w: w / 2, d: d / 2, round: ease }, { y: h, w: w / 2, d: d / 2, round: ease }], { ease });
    else if (w >= d) {
      bar(b, [{ y: -w / 2, w: h / 2, d: d / 2, round: ease }, { y: w / 2, w: h / 2, d: d / 2, round: ease }], { ease });
      ontoX(b);
      b.shift(0, (q) => (q.y += h / 2));
    } else {
      bar(b, [{ y: -d / 2, w: w / 2, d: h / 2, round: ease }, { y: d / 2, w: w / 2, d: h / 2, round: ease }], { ease });
      ontoZ(b);
      b.shift(0, (q) => (q.y += h / 2));
    }
  },
  cylinder: (b, p) => {
    const rt = num(p, 'rt', 0.5);
    const rb = num(p, 'rb', 0.5);
    const h = num(p, 'h', 1);
    if (STONES.has(p.mat)) {
      // A gem set flat into a surface: girdle down, table up.
      const n = clamp(Math.round(num(p, 'seg', 8)), 5, 10);
      stone(b, Math.max(rt, rb), h * 1.5, 0, n, 0.6);
      return { crease: 8 };
    }
    turned(b, drum(rb, rt, h, 0.0016), { seg: facetsFor(Math.max(rt, rb)) });
  },
  cone: (b, p, s) => {
    const r = num(p, 'r', 0.5);
    const h = num(p, 'h', 1);
    const n = cutsAsGlass(p, s) ? 5 : num(p, 'seg', 16);
    turned(b, eased([[0, 0], [r, 0], [r * 0.9, h * 0.08], [r * 0.07, h * 0.965], [0, h]], Math.min(0.0012, r * 0.12)), n <= 6 ? { seg: n * 1, facets: true } : { seg: facetsFor(r) });
    return n <= 6 ? { crease: 20 } : undefined;
  },
  sphere: (b, p, s) => {
    const r = num(p, 'r', 0.5);
    const hemi = Boolean(p.params.hemi);
    if (STONES.has(p.mat) && num(p, 'seg', 12) <= 8 && !hemi) {
      const n = clamp(Math.round(num(p, 'seg', 6)) + 2, 6, 10);
      const at = b.count;
      stone(b, r, r * 0.62, 0, n, 0.52);
      // The same crown on the other side, so it's cut whichever way it's seen from.
      const back = b.count;
      stone(b, r, r * 0.62, 0, n, 0.52);
      b.shift(back, (q) => q.set(q.x, -q.y, -q.z));
      ontoZ(b, at);
      return { crease: 8 };
    }
    // Small ones are everywhere (rivets, finials): no more facets than they show.
    const seg = r < 0.004 && s?.type !== 'ring' ? 8 : r < 0.008 ? 12 : clamp(Math.round(num(p, 'seg', 16) * 1.6), 16, 34);
    const rows = Math.max(4, Math.round((hemi ? 0.32 : 0.55) * seg));
    const prof: Pt[] = [];
    for (let i = 0; i <= rows; i++) {
      const a = lerp(hemi ? 0 : -Math.PI / 2, Math.PI / 2, i / rows);
      prof.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r, 0]);
    }
    turned(b, prof, { seg });
  },
  torus: (b, p, s) => {
    const R = num(p, 'r', 0.5);
    const t = num(p, 'tube', 0.1);
    const arc = num(p, 'arc', 360);
    // A finger ring is looked at close up, however small it is.
    if (s?.type === 'ring' && R > 0.008) hoop(b, R, t, { arc, seg: 56, sides: t < 0.0015 ? 8 : 12, wear: 0.42 });
    else hoop(b, R, t, { arc, seg: clamp(Math.round((arc / 360) * (14 + R * 260)), 10, 44), sides: t < 0.0022 ? 6 : t < 0.006 ? 8 : 10, wear: 0.42 });
  },
  tube: (b, p) => {
    const ro = num(p, 'ro', 0.5);
    const ri = num(p, 'ri', 0.4);
    const h = num(p, 'h', 0.2);
    // A turned collar: two beads and the waist between them.
    const fat = ro - ri;
    const k = Math.min(fat * 0.32, h * 0.16);
    const prof = h > 0.03 || ro > 0.05 ? eased([[ri, 0], [ro, 0], [ro, h], [ri, h]], Math.min(0.0022, fat * 0.3, h * 0.25)) : eased([[ri, 0], [ro - k * 0.6, 0], [ro, h * 0.16], [ro - k * 0.5, h * 0.32], [ro - k, h * 0.5], [ro - k * 0.5, h * 0.68], [ro, h * 0.84], [ro - k * 0.6, h], [ri, h]], Math.min(0.0009, k * 0.8));
    // The inside only where it can be seen (a crown's circlet is nine tenths open).
    if (ri >= ro * 0.899) prof.push([ri, 0]);
    turned(b, prof, { seg: facetsFor(ro, 14, 40) });
  },
  lathe: (b, p) => {
    turned(b, through(ptsOf(p).map(([r, y]): Pt => [Math.max(0, r), y]), 4), { seg: 24 });
  },
  blade: (b, p, s) => {
    const spec = bladeSpec(p, s);
    blade(b, spec, 16);
    return ground(spec.len);
  },
  extrude: (b, p) => cutPlate(b, p),
  sweep: (b, p, s) => {
    const pts = ptsOf(p).map(([x, y]) => new THREE.Vector3(x, y, 0));
    if (pts.length < 2) return;
    const r = num(p, 'r', 0.05);
    const r2 = num(p, 'r2', r);
    const flat = num(p, 'flat', 1);
    // Glass is cut six-sided, an edge to the inside of the curve and one to the outside.
    const sides = cutsAsGlass(p, s) ? 6 : s?.type === 'ring' ? 18 : clamp(Math.round(num(p, 'sides', 8) * 1.4), 6, 16);
    tube(b, pts, (t) => lerp(r, r2, t), { sides, steps: clamp((pts.length - 1) * 6, 10, 72), flat });
  },
  gear: (b, p) => {
    const r = num(p, 'r', 0.5);
    const teeth = Math.round(num(p, 'teeth', 10));
    const tooth = num(p, 'tooth', r * 0.2);
    const depth = num(p, 'depth', r * 0.3);
    const hole = num(p, 'hole', 0);
    const line: Flat = [];
    for (let i = 0; i < teeth; i++)
      for (const [k, rr] of [[0, r], [0.2, r + tooth], [0.55, r + tooth], [0.75, r]]) {
        const a = ((i + k) / teeth) * Math.PI * 2;
        line.push([Math.cos(a) * rr, Math.sin(a) * rr]);
      }
    const ease = Math.min(0.0016, depth * 0.2, tooth * 0.2);
    const ring: Flat = [];
    if (hole > 0) for (let i = 0; i < 20; i++) ring.push([Math.cos((i / 20) * Math.PI * 2) * hole, Math.sin((i / 20) * Math.PI * 2) * hole]);
    plate(b, line, { rings: [0, ease, ease * 2.4], wear: [0.7, 1, 0], half: (_x, _y, d) => depth / 2 - Math.max(0, ease - d) * 0.8, hole: ring.length ? ring : undefined });
    return { crease: 32 };
  },
  loft: (b, p, s) => shellLoft(b, p, { lined: s?.type === 'helmet' }),
  crystal: (b, p, s) => {
    grown(b, p, s);
    return { crease: 8 };
  },
};

/** A crystal grown to a point: uneven facets, one shoulder higher than the next. */
function grown(b: Billet, p: RecipePart, s: Smith): void {
  const r = num(p, 'r', 0.1);
  const h = num(p, 'h', 0.3);
  const n = clamp(Math.round(num(p, 'sides', 6)), 4, 9);
  const lean = num(p, 'lean', 0);
  const tip = clamp(num(p, 'tip', 0.3), 0.05, 0.9);
  const ring = (y: number, k: number, x: number, jag: number): number[] =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const yy = y + (s.rnd() - 0.5) * jag * h;
      return b.point(Math.sin(a) * r * k * (0.94 + s.rnd() * 0.12) + x * (yy / h), yy, Math.cos(a) * r * k, 0, 0, 0, 0.1 * (yy / h));
    });
  const rows = [ring(0, 0.72, 0, 0), ring(h * 0.16, 0.95, lean * 0.6, 0.02), ring(h * (1 - tip), 1, lean * 0.6, 0.12), ring(h * (1 - tip * 0.32), 0.44, lean, 0.05)];
  const top = b.point(lean, h, 0, 0, 0, 0, 0.12);
  for (let k = 0; k + 1 < rows.length; k++)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      b.quad(rows[k][i], rows[k][j], rows[k + 1][j], rows[k + 1][i]);
    }
  const last = rows[rows.length - 1];
  for (let i = 0; i < n; i++) b.tri(last[i], last[(i + 1) % n], top);
}

/** A flat part cut from plate, as the recipe's extrude has it: its outline smoothed, its edges eased, its wedge and curve kept. */
function cutPlate(b: Billet, p: RecipePart, o: { ease?: number; corner?: number; gap?: number; dome?: number; straight?: number } = {}): Made {
  const raw = ptsOf(p).map(([x, y]): [number, number] => [x, y]);
  if (raw.length < 3) return { none: true };
  const bevel = num(p, 'bevel', 0);
  const depth = num(p, 'depth', 0.02) + bevel * 2;
  const wedge = num(p, 'wedge', 0);
  const curve = num(p, 'curve', 0);
  let size = 0;
  let x0 = Infinity;
  let x1 = -Infinity;
  for (const [x, y] of raw) {
    size = Math.max(size, Math.abs(x - raw[0][0]), Math.abs(y - raw[0][1]));
    x0 = Math.min(x0, x - bevel);
    x1 = Math.max(x1, x + bevel);
  }
  const line = smoothed(raw, o.corner ?? 50, o.gap ?? clamp(size / 14, 0.004, 0.02), o.straight);
  // The recipe's bevel stands outside its outline.
  if (bevel > 0) grow(line, bevel * 0.7);
  const ease = Math.min(o.ease ?? 0.0022, depth * 0.28);
  const thin = (x: number): number => {
    if (!wedge) return 1;
    const t = clamp(wedge > 0 ? (x - x0) / (x1 - x0 || 1) : (x1 - x) / (x1 - x0 || 1), 0, 1);
    return 1 - Math.min(0.95, Math.abs(wedge)) * t ** 1.5;
  };
  const dome = o.dome ?? 0;
  const rings = curve || dome ? [0, ease, ease * 2.3, size * 0.05 + ease * 2.3, size * 0.12, size * 0.21, size * 0.32] : [0, ease, ease * 2.3];
  plate(b, line, {
    rings,
    wear: [0.75, 1, 0, 0, 0, 0, 0],
    half: (x, _y, d) => (depth / 2) * thin(x) * (1 + dome * ramp(0, size * 0.3, d)) - Math.max(0, ease - d) * 0.85 * thin(x),
    bow: curve ? (x, y) => -curve * (x * x + 0.35 * y * y) : undefined,
  });
  return {};
}

/** Move an outline out by `k` metres. */
function grow(line: Flat, k: number): void {
  const n = line.length;
  const out = line.map((q, i): [number, number] => {
    const a = line[(i + n - 1) % n];
    const c = line[(i + 1) % n];
    const dx = c[0] - a[0];
    const dy = c[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    return [q[0] + (dy / l) * k, q[1] - (dx / l) * k];
  });
  out.forEach((q, i) => (line[i] = q));
}

export interface Shell {
  /** Roll the open edges outward into a bead (plate armour): how big, as a multiple of the thickness. */
  roll?: number;
  seg?: number;
  gap?: number;
  /** Added to the surface, outward: at `t` (0 bottom .. 1 top) and angle `a` (90 degrees: the front). */
  swell?: (t: number, a: number) => number;
  /** How exposed the surface is there. */
  wear?: (t: number, a: number) => number;
  /** Extra angles (radians) to have points at, for a ridge. */
  at?: number[];
  /** All of its inside too, not only a turned-in lip: a hat's shows from below, and an empty helmet's from in front. */
  lined?: boolean;
}

/**
 * A shell round the body (or a head, a hand, a foot): the recipe's loft on smooth curves, its wall as thick as asked,
 * its open edges rolled over as an armourer does, so they catch the light and don't look cut from paper. One that ends
 * in a small ring (a helmet's crown) is closed over.
 */
export function shellLoft(b: Billet, p: RecipePart, o: Shell): void {
  const rings = ptsOf(p).filter((r) => r.length >= 6) as unknown as Girth[];
  if (rings.length < 2) return;
  const small = (g: Girth): boolean => (g[3] + (g[4] + g[5]) / 2) / 2 < 0.03;
  // A crown's last run is a straight one, up to a small ring: beaten out of plate it's a dome.
  rings.sort((x, y) => x[0] - y[0]);
  const [below, top] = [rings[rings.length - 2], rings[rings.length - 1]];
  if (small(top) && !small(below)) {
    const swelled = (t: number, k: number): Girth => below.map((v, i) => lerp(v, top[i], t) + (i > 2 ? k * (v - top[i]) : 0)) as Girth;
    rings.splice(-1, 0, swelled(0.42, 0.2), swelled(0.78, 0.17));
  }
  const power = num(p, 'power', 2);
  const thick = num(p, 'thick', 0);
  const wide = Math.max(...rings.map((r) => Math.max(r[3], (r[4] + r[5]) / 2)));
  const side = loftSide(rings);
  const S = side.length;
  const seg = o.seg ?? clamp(Math.round(16 + wide * 110), 18, 40);
  const angles: number[] = [];
  for (let j = 0; j <= seg; j++) angles.push(Math.PI / 2 - (j / seg) * Math.PI * 2);
  for (const a of o.at ?? []) {
    // Between the even ones, unless there's one there already.
    let x = a;
    while (x > Math.PI / 2 + 1e-6) x -= Math.PI * 2;
    while (x < -Math.PI * 1.5 - 1e-6) x += Math.PI * 2;
    if (!angles.some((y) => Math.abs(y - x) < 0.012)) angles.push(x);
  }
  angles.sort((x, y) => y - x);
  const roll = (o.roll ?? 0) * thick;
  const rows: number[][] = [];
  const middle = side.at(S / 2).girth;
  const round = angles.map((a) => around(middle, a, power));
  const run = [0];
  for (let j = 1; j < round.length; j++) run.push(run[j - 1] + Math.hypot(round[j][0] - round[j - 1][0], round[j][1] - round[j - 1][1]));
  const lay = (s: number, off: number, edge: number, plain = false, shut = 0): void => {
    const q = side.at(s);
    const t = clamp(s / S, 0, 1);
    rows.push(
      angles.map((a, j) => {
        const out = off + (plain ? 0 : (o.swell?.(t, a) ?? 0));
        const [x, z] = around(q.girth, a, power, -q.out[0] * out);
        const k = 1 - shut;
        const cz = q.girth[2] + (q.girth[4] - q.girth[5]) / 2;
        return b.point(q.girth[1] + (x - q.girth[1]) * k, q.girth[0] + q.out[1] * out, cz + (z - cz) * k, run[j], s, plain ? edge : Math.max(edge, o.wear?.(t, a) ?? 0));
      }),
    );
  };
  const crown = small(side.at(S).girth);
  const gap = o.gap ?? clamp(S / 9, 0.011, 0.034);
  const steps = Math.max(1, Math.round(S / gap));
  if (thick > 0) {
    // Up the inside of the bottom edge, round the bead, up the outside, over the top bead, and down inside.
    const lip = Math.max(roll, thick * 0.55);
    const deep = Math.min(S * 0.35, Math.max(0.014, lip * 3));
    if (o.lined) {
      // First down all of its inside: from the crown, closed over, or from where the top edge's lip will end.
      const from = crown ? S : S - deep;
      const n = Math.max(1, Math.round((from - deep) / (gap * 1.5)));
      if (crown) lay(S, -thick, 0, true, 0.999);
      for (let i = 0; i < n; i++) lay(from - (i / n) * (from - deep), -thick, 0, true);
    }
    lay(deep, -thick, 0, true);
    lay(lip * 0.4, -thick, -0.2, true);
    lay(-lip * 0.25, -thick * 0.6, 0.3, true);
    lay(-lip * 0.3, roll * 0.55, 1, true);
    lay(lip * 0.35, roll, 0.85, true);
    if (roll > 0) {
      lay(lip * 1.3, roll * 0.45, 0.1);
      lay(lip * 2, 0, -0.35);
    }
    for (let i = 0; i <= steps; i++) {
      const s = (i / steps) * S;
      if (s > lip * 2.8 && (crown || s < S - lip * 2.8)) lay(s, 0, 0);
    }
    if (crown) {
      lay(S, 0.0012, 0, true, 0.45);
      lay(S, 0.0018, 0, true, 0.999);
    } else {
      if (roll > 0) {
        lay(S - lip * 2, 0, -0.35);
        lay(S - lip * 1.3, roll * 0.45, 0.1);
      }
      lay(S - lip * 0.35, roll, 0.85, true);
      lay(S + lip * 0.3, roll * 0.55, 1, true);
      lay(S + lip * 0.25, -thick * 0.6, 0.3, true);
      lay(S - lip * 0.4, -thick, -0.2, true);
      lay(S - deep, -thick, 0, true);
    }
  } else {
    // Solid, with its two ends closed.
    const ease = Math.min(0.006, wide * 0.12, S * 0.08);
    lay(0, 0, 0, true, 0.999);
    lay(0, -ease, 0.2, true);
    lay(ease * 0.6, -ease * 0.2, 0.35, true);
    for (let i = 0; i <= steps; i++) {
      const s = (i / steps) * S;
      if (s > ease * 1.6 && s < S - ease * 1.6) lay(s, 0, 0);
    }
    lay(S - ease * 0.6, -ease * 0.2, 0.35, true);
    lay(S, -ease, 0.2, true);
    lay(S, 0, 0, true, 0.999);
  }
  b.skin(rows);
}

// ---------------------------------------------------------------- swords

function bladeSpec(p: RecipePart, s: Smith): BladeSpec {
  const pts = ptsOf(p);
  const w = num(p, 'w', 0.05);
  const fuller = s.first('Fuller') ?? s.first('Light fuller');
  const spec: BladeSpec = { len: num(p, 'len', 1), w, thick: num(p, 'thick', 0.01), bevel: num(p, 'bevel', 0.5), tip: num(p, 'tip', 0.1), taper: num(p, 'taper', 0.2), curve: num(p, 'curve', 0), pts: pts.length >= 2 ? pts.map(([a, c]): [number, number] => [a, c]) : undefined };
  if (fuller && p.name === 'Blade') {
    const from = Math.max(0, fuller.pos[1] - p.pos[1]);
    const light = fuller.name === 'Light fuller';
    spec.groove = { from: Math.min(from, 0.02), to: from + num(fuller, 'h', 0.3), half: w * (light ? 0.13 : 0.15), depth: light ? 0.62 : 0.5 };
  }
  return spec;
}

/** How strong a line of light is on a piece: any more on glass, and its glare is all there is to see. */
const calm = (s: Smith): number => (s.glazed ? 0.9 : 1.4);

/** A thin line of light laid along a blade's face: at `x(y)`, `half` wide, a hair above the surface. */
function inlayLine(b: Billet, f: BladeForm, from: number, to: number, x: (y: number) => number, half: (t: number) => number, lift = 0.0002, steps = 40): void {
  for (const side of [1, -1]) {
    const rows: number[][] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = lerp(from, to, t);
      const w = Math.max(1e-5, half(t));
      const c = x(y);
      const m = f.mid(y);
      rows.push([-1, 0, 1].map((k) => b.point(m + side * (c + k * w), y, side * (f.z(c + k * w, y) + (k === 0 ? lift * 1.8 : -lift * 1.2)), k, y)));
    }
    b.skin(rows);
  }
}

/**
 * A ground face is flat, with a hard line where it meets the next, and hollowed a little along its length: so each face has
 * its own piece of the world in it, sky running down into roofs and ground. Shaded as one curve, a blade looked painted.
 */
const ground = (len: number): Made => ({ crease: 6, mirror: { bow: [0.5 / len, 2 / len] } });
/** Blackened steel. */
const FULLER = '#3a3a40';
/** From rare up a blade's steel is pattern-welded: its folded layers show. */
const folded = (s: Smith): Made => (s.rarity >= 2 ? { grain: 'welded', welded: [0, 0, 0.6, 0.68, 0.76, 0.85][s.rarity], deep: 0.32, rough: 0.2 - s.rarity * 0.018 } : {});

/** The part a sword's blade begins with, however it's built. */
const rootOf = (s: Smith): RecipePart | undefined => s.first('Blade') ?? s.first('Fork root') ?? s.first('Blade segment');
/** The heights at which an outline crosses its own middle line (x = 0). */
const onMiddle = (raw: Array<[number, number]>): number[] =>
  raw.flatMap(([x, y], i) => {
    const [x2, y2] = raw[(i + 1) % raw.length];
    return x * x2 <= 0 && x !== x2 ? [y + ((y2 - y) * x) / (x - x2)] : [];
  });

const NAMED: Record<string, Maker> = {
  Blade: (b, p, s) => {
    if (p.shape === 'sweep') return sickleBlade(b, p, s);
    if (!s.blade || s.blade.part !== p) return SHAPE.blade(b, p, s);
    if (STONES.has(p.mat)) {
      prism(b, s.blade.spec, s.rnd);
      return { ...ground(s.blade.spec.len), crease: 0.4, mat: 'glass' };
    }
    blade(b, s.blade.spec, s.blade.spec.len > 0.6 ? 26 : 16);
    // A fuller is as dark as the recipe has it; one with light along it, dark steel for the light to stand on.
    const second = s.first('Fuller')?.tint ?? FULLER;
    return { ...ground(s.blade.spec.len), second, ...folded(s) };
  },
  Fuller: () => ({ none: true }),
  'Light fuller': (b, p, s) => {
    const f = s.blade;
    const g = f?.spec.groove;
    if (!f || !g) return SHAPE.box(b, p, s);
    // Its light lies along the floor of the groove.
    // (In mirror glass it's a thread: any more, and its glare is all there is to see of the blade.)
    const wide = s.glazed ? 0.16 : 0.34;
    const off = f.part.pos[1] - p.pos[1];
    inlayLine(b, f.form, g.from + 0.012, g.to - 0.012, () => 0, (t) => g.half * wide * Math.min(1, (1 - t) * 3.2, 0.4 + t * 8), 0.0004, 36);
    b.shift(0, (q) => ((q.y += off), (q.x += f.part.pos[0] - p.pos[0])));
    return { glow: s.glazed ? 1.1 : 2 };
  },
  // The temper line: where the hard edge meets the soft back, still hot. Down both edges, wandering as a real one does.
  'Heat seam': (b, p, s) => {
    const f = s.blade;
    if (!f) return SHAPE.box(b, p, s);
    const off = f.part.pos[1] - p.pos[1];
    const from = p.pos[1] - f.part.pos[1];
    const k = f.spec.bevel;
    const amp = f.spec.w * 0.028;
    for (const side of [1, -1])
      inlayLine(
        b,
        f.form,
        from + 0.012,
        from + num(p, 'h', 0.3) * 1.55,
        (y) => side * (f.form.half(y) * (1 - k * 0.52) + amp * (Math.sin(y * 74 + side) * 0.6 + Math.sin(y * 163 + 1.3) * 0.4)),
        (t) => f.spec.w * 0.02 * Math.min(1, (1 - t) * 2.4, 0.2 + t * 12),
        0.00016,
        40,
      );
    b.shift(0, (q) => ((q.y += off), (q.x += f.part.pos[0] - p.pos[0])));
    return { glow: STONES.has(p.mat) ? 0.9 : calm(s) };
  },
  // A sleeve gripping the blade, drawn up to a point on each face.
  'Blade collar': (b, p, s) => {
    const f = s.blade;
    if (!f) return SHAPE.box(b, p, s);
    const h = num(p, 'h', 0.03);
    const fat = Math.max(0.0011, f.spec.thick * 0.14);
    const hw = f.form.half(h * 0.5) + fat;
    const cols = 9;
    // Across the front from the left edge, round the right edge, across the back.
    const at = (u: number, out: number, y: number): [number, number] => {
      const front = u <= cols;
      const t = (front ? u : u - cols) / cols;
      const x = lerp(-1, 1, t) * (front ? 1 : -1);
      const inner = clamp(Math.abs(x) * hw, 0, hw - fat * 0.6);
      const z = f.form.z(Math.min(inner, f.form.half(y) * 0.985), y) + out;
      return [x * (hw + (out - fat) * 0.6), (front ? 1 : -1) * (Math.abs(x) > 0.999 ? 0 : Math.max(z, out))];
    };
    const top = (u: number): number => {
      const t = (u <= cols ? u : u - cols) / cols;
      return h * (0.56 + 0.62 * (1 - Math.abs(2 * t - 1)) ** 1.35);
    };
    const rows: number[][] = [];
    for (const [k, out, e] of [[0, fat * 0.6, 0.4], [0.02, fat * 1.05, 0.9], [0.12, fat, 0], [0.62, fat, 0], [0.78, fat, -0.3], [0.84, fat * 1.45, 0.7], [0.93, fat * 1.5, 0.9], [1, fat * 0.9, 0.6], [1.01, -fat * 0.2, -0.5]] as Array<[number, number, number]>) {
      const row: number[] = [];
      for (let u = 0; u <= cols * 2; u++) {
        const y = top(u) * k;
        const [x, z] = at(u, out, y);
        row.push(b.point(x, y, z, (u / cols) * hw * 2, y, e));
      }
      rows.push(row);
    }
    b.skin(rows);
    return { crease: 36 };
  },
  Crossguard: (b, p, s) => {
    const w = num(p, 'w', 0.2);
    const h = num(p, 'h', 0.02);
    const d = num(p, 'd', 0.02);
    crossbar(b, w, h, d, (s.blade?.spec.w ?? w * 0.22) * 0.62, s.has('Guard finial'));
    return { crease: 75 };
  },
  'Guard bar': (b, p, s) => {
    crossbar(b, num(p, 'w', 0.2), num(p, 'h', 0.02), num(p, 'd', 0.02), (s.blade?.spec.w ?? 0.04) * 0.62, false);
    return { crease: 75 };
  },
  'Guard block': (b, p) => {
    const w = num(p, 'w', 0.05) / 2;
    const h = num(p, 'h', 0.03);
    const d = num(p, 'd', 0.03) / 2;
    bar(b, [{ y: 0, w: w * 0.72, d: d * 0.74, round: 0.003 }, { y: h * 0.3, w, d, round: 0.004 }, { y: h * 0.6, w, d, round: 0.004 }, { y: h * 1.1, w: w * 0.62, d: d * 0.7, round: 0.003 }]);
  },
  'Guard finial': (b, p, s) => {
    const h = num(s.first('Crossguard') ?? p, 'h', 0);
    if (p.shape !== 'sphere') {
      SHAPE.box(b, p, s);
      b.shift(0, (q) => (q.y += h * GUARD_LEAN));
      return;
    }
    const r = num(p, 'r', 0.01);
    // A ball on a collar, turned on the guard's own line (its arms lean toward the point: crossbar).
    const out = p.pos[0] < 0 ? -1 : 1;
    turned(b, eased([[0, -r * 0.62], [r * 0.55, -r * 0.62], [r * 0.62, -r * 0.42], [r * 0.9, -r * 0.2], [r * 1.02, r * 0.18], [r * 0.9, r * 0.66], [r * 0.5, r * 1.04], [r * 0.24, r * 1.14], [r * 0.2, r * 1.3], [0, r * 1.36]], r * 0.07, 1, false), { seg: 16 });
    b.shift(0, (q) => q.set(q.y * out, -q.x * out + h * GUARD_LEAN, q.z));
  },
  'Winged guard': (b, p, s) => {
    const raw = ptsOf(p).map(([x, y]): [number, number] => [x, y]);
    const depth = num(p, 'depth', 0.02) + num(p, 'bevel', 0) * 2;
    const line = smoothed(raw, 58, 0.007);
    const heart = (s.blade?.spec.w ?? 0.05) * 0.62;
    // Its middle comes up to the blade, which begins as much as 3 mm above it.
    const root = rootOf(s);
    const short = root ? root.pos[1] - p.pos[1] - Math.max(...onMiddle(raw)) + 0.0015 : 0;
    if (short > 0) for (const q of line) if (q[1] > 0.004) q[1] += short * ramp(heart * 1.7, heart * 0.9, Math.abs(q[0]));
    const mid = (x: number): number => 0.62 + 0.55 * ramp(heart * 1.5, heart * 0.6, Math.abs(x));
    plate(b, line, {
      rings: [0, 0.0009, 0.0022, 0.0045, 0.008],
      wear: [0.6, 1, 0.2, 0, 0],
      // Ground to an edge along the wings, thick at the heart.
      half: (x, _y, dd) => (depth / 2) * mid(x) * (0.34 + 0.66 * ramp(0, 0.0085, dd)),
    });
    return { crease: 34 };
  },
  // The Workshop hangs a crescent by its horns, and its hollow stops 1 to 5 cm short of the blade: it's moved up to where
  // the grip ends and the blade begins, on a block that takes them both.
  'Crescent guard': (b, p, s) => {
    const raw = ptsOf(p).map(([x, y]): [number, number] => [x, y]);
    const depth = num(p, 'depth', 0.02) + num(p, 'bevel', 0) * 2;
    const middle = onMiddle(raw);
    const [under, hollow] = [Math.min(...middle), Math.max(...middle)];
    const root = rootOf(s);
    const up = root ? Math.max(0, root.pos[1] - p.pos[1] - hollow) + 0.002 : 0;
    const grip = s.first('Grip');
    const from = Math.min(under - 0.007, grip ? grip.pos[1] + num(grip, 'h', 0) - p.pos[1] - up - 0.003 : 0);
    const wide = s.blade ? s.blade.form.half(0) : num(root ?? p, 'w', 0.05) / 2;
    const line = smoothed(raw, 58, 0.007);
    plate(b, line, {
      rings: [0, 0.0009, 0.0022, 0.0045, 0.008],
      wear: [0.6, 1, 0.2, 0, 0],
      half: (_x, _y, dd) => (depth / 2) * (0.34 + 0.66 * ramp(0, 0.0085, dd)),
    });
    const [w, d] = [wide * 1.08, Math.max(depth * 0.56, (s.blade?.spec.thick ?? 0.012) * 0.8)];
    const tall = hollow - under;
    bar(b, [
      { y: from, w: w * 0.5, d: d * 0.78, round: 0.003 },
      { y: under + tall * 0.2, w: w * 0.94, d, round: 0.004 },
      { y: hollow - tall * 0.12, w, d, round: 0.004 },
      { y: hollow + 0.004, w: w * 0.9, d: d * 0.8, round: 0.003 },
    ]);
    b.shift(0, (q) => (q.y += up));
    return { crease: 34 };
  },
  Quillon: (b, p) => {
    const pts = ptsOf(p).map(([x, y]) => new THREE.Vector3(x, y, 0));
    const r = num(p, 'r', 0.01);
    const r2 = num(p, 'r2', r);
    // Slender arms that end in a knob.
    tube(b, pts, (t) => (t > 0.86 ? lerp(r2, r2 * 1.9, Math.sin(((t - 0.86) / 0.14) * Math.PI * 0.62)) : lerp(r * 1.1, r2 * 0.92, t / 0.86)), { sides: 12, steps: 34, wear: 0.4 });
  },
  'Disc guard': (b, p) => {
    const r = num(p, 'rt', 0.04);
    const h = num(p, 'h', 0.01);
    turned(b, eased([[0, 0], [r * 0.4, h * 0.05], [r * 0.9, h * 0.3], [r, h * 0.2], [r * 1.02, h * 0.62], [r * 0.93, h * 0.86], [r * 0.4, h], [0, h]], 0.0012), { seg: 30, flutes: [12, 0.05, 0] });
  },
  // Its grain runs out along it, as the pick's does.
  'Adze blade': (b, p) => ({ ...cutPlate(b, p), across: true }),
  'Blade segment': (b, p, s) => {
    const raw = ptsOf(p).map(([x, y]): [number, number] => [x, y]);
    const depth = num(p, 'depth', 0.01) + num(p, 'bevel', 0) * 2;
    let wide = 0;
    for (const [x] of raw) wide = Math.max(wide, Math.abs(x));
    const line = smoothed(raw, 24, 0.02);
    const ground = wide * 0.44;
    plate(b, line, { rings: [0, 0.0012, ground, ground + 0.0012, wide * 0.72], wear: [1, 0.7, 0.55, 0, 0.3], half: (_x, _y, d) => (depth / 2) * (0.1 + 0.9 * ramp(-ground * 0.25, ground, d)) });
    return { crease: 24, grain: 'steel', ...folded(s) };
  },
  // Light along an axe's edge, down a bow's limbs, up a haft, between the parts of a blade: the recipe's own, and calm
  // enough to see the piece by. (On mirror glass the edge's is a thread, as down a sword's.)
  'Edge glow': (b, p, s) => {
    SHAPE.sweep(b, s.glazed ? { ...p, params: { ...p.params, r: 0.0015, r2: 0.0015 } } : p, s);
    return { glow: calm(s) };
  },
  'Limb inlay': (b, p, s) => ({ ...SHAPE[p.shape](b, p, s), glow: calm(s) }),
  'Light rail': (b, p, s) => ({ ...SHAPE[p.shape](b, p, s), glow: calm(s) }),
  'Light seam': (b, p, s) => {
    const w = num(p, 'w', 0.03) / 2;
    const h = num(p, 'h', 0.01);
    const d = num(p, 'd', 0.008) / 2;
    bar(b, [{ y: -h * 0.1, w: w * 0.8, d: d * 0.75, round: d * 0.4 }, { y: h * 0.5, w, d, round: d * 0.4 }, { y: h * 1.1, w: w * 0.8, d: d * 0.75, round: d * 0.4 }], { ease: 0.001 });
    // (A whole joint of it, not a line: calmer again.)
    return { glow: calm(s) * 0.45 };
  },
  Grip: (b, p, s) => {
    const rb = num(p, 'rb', 0.015);
    const rt = num(p, 'rt', 0.015);
    const h = num(p, 'h', 0.2);
    // Waisted for the hand, and a little deeper than wide so the edge finds its own line.
    const prof: Pt[] = [];
    const n = 14;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      prof.push([lerp(rb, rt, t) * (0.9 + 0.15 * Math.sin(Math.PI * Math.min(1, t * 1.12)) ** 1.4), t * h, 0]);
    }
    if (p.mat === 'leather') {
      turned(b, prof, { seg: 18, oval: 1.1, wound: 0.0125 });
      return { grain: 'wrap', turns: true, deep: 1 };
    }
    if (p.mat === 'ivory') {
      turned(b, prof, { seg: 30, oval: 1.08, flutes: [10, 0.12, 24] });
      return { grain: 'bone' };
    }
    if (p.mat === 'timber_stock') {
      turned(b, prof, { seg: 24, oval: 1.1, flutes: [8, 0.07, 0] });
      return { grain: 'wood' };
    }
    // Metal: bound in twisted wire, unless it already has its own.
    if (s.has('Wire wrap')) {
      turned(b, prof, { seg: 16, oval: 1.08 });
      return { grain: 'leather', metal: 0, rough: 0.62, deep: 0.8, tone: 0.72 };
    }
    turned(b, prof, { seg: 26, oval: 1.08, flutes: [9, 0.13, 70] });
    return { grain: 'steel', rough: 0.34, deep: 0.4 };
  },
  // A row of rings becomes one wire wound from end to end.
  'Wire wrap': (b, p, s) => {
    const all = s.named.get('Wire wrap')!;
    if (all[0] !== p) return { none: true };
    const n = all.length;
    const y0 = 0;
    const y1 = all[n - 1].pos[1] - p.pos[1];
    const r = num(p, 'r', 0.015);
    const wire = num(p, 'tube', 0.0018) * 0.92;
    const turns = Math.max(3, n - 1);
    const path: THREE.Vector3[] = [];
    const per = 10;
    const g = s.first('Grip');
    const h = g ? num(g, 'h', 0.2) : 1;
    const off = g ? p.pos[1] - g.pos[1] : 0;
    for (let i = 0; i <= turns * per; i++) {
      const a = (i / per) * Math.PI * 2;
      const y = lerp(y0, y1, i / (turns * per));
      const t = clamp((y + off) / h, 0, 1);
      const rr = r * (0.9 + 0.15 * Math.sin(Math.PI * Math.min(1, t * 1.12)) ** 1.4) + wire * 0.35;
      path.push(new THREE.Vector3(Math.sin(a) * rr, y, Math.cos(a) * rr * 1.08));
    }
    tube(b, path, () => wire, { sides: 5, steps: path.length - 1, twist: 0.0052, straight: true, wear: 0.3 });
    // The rings lie flat: undo the first one's own tilt.
    const tilt = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...((p.rot as number[]).map((x) => THREE.MathUtils.degToRad(x)) as [number, number, number]))).invert();
    b.shift(0, (q) => q.applyMatrix4(tilt));
    return { grain: 'twist', turns: true, deep: 0.9, rough: 0.3 };
  },
  'Grip band': (b, p) => ringBand(b, num(p, 'r', 0.016), num(p, 'tube', 0.003)),
  Ferrule: (b, p, s) => {
    if (p.shape !== 'tube') return SHAPE[p.shape](b, p, s);
    const ro = num(p, 'ro', 0.018);
    const ri = num(p, 'ri', 0.012);
    const h = num(p, 'h', 0.01);
    turned(b, eased([[ri, -h * 0.05], [ro * 0.94, -h * 0.05], [ro * 1.05, h * 0.2], [ro * 0.95, h * 0.42], [ro * 0.95, h * 0.58], [ro * 1.05, h * 0.8], [ro * 0.94, h * 1.05], [ri, h * 1.05]], 0.0007, 1, false), { seg: 18, oval: 1.05 });
  },
  'Wheel pommel': (b, p, s) => wheel(b, num(p, 'rt', 0.02), num(p, 'h', 0.015), s.has('Pommel gem'), 30),
  'Gem pommel': (b, p, s) => {
    wheel(b, num(p, 'rt', 0.02), num(p, 'h', 0.015), s.has('Pommel gem'), Math.max(8, Math.round(num(p, 'seg', 12))));
    return { crease: 24 };
  },
  'Turned pommel': (b, p, s) => {
    const pts = ptsOf(p);
    const r = Math.max(...pts.map((q) => q[0]));
    const h = Math.max(...pts.map((q) => q[1]));
    // A pear of steel with a collar at its neck and the tang's end peened over below.
    const prof = eased([[0, -r * 0.16], [r * 0.2, -r * 0.16], [r * 0.24, -r * 0.02], [r * 0.4, r * 0.02], ...through([[r * 0.4, r * 0.02], [r * 0.78, r * 0.3], [r, r * 0.86], [r * 0.9, r * 1.24], [r * 0.62, r * 1.62], [r * 0.46, r * 1.78]], 2).slice(1), [r * 0.62, r * 1.84], [r * 0.62, r * 2], [r * 0.5, h], [0, h]], 0.0008, 1, false);
    turned(b, prof, { seg: 32, flutes: s.rarity >= 1 ? [8, 0.1, s.rarity >= 3 ? 26 : 0] : undefined });
  },
  'Faceted pommel': (b, p) => {
    const r = num(p, 'r', 0.02);
    turned(b, eased([[0, -r], [r * 0.5, -r * 0.94], [r * 0.98, -r * 0.3], [r, r * 0.12], [r * 0.52, r * 0.86], [0, r]], r * 0.05), { seg: 8, facets: true });
    return { crease: 20 };
  },
  Tang: (b, p, s) => {
    // It ends in a ring pommel's own metal, not in the hole.
    const ring = s.first('Ring pommel');
    const from = ring ? clamp(ring.pos[1] + num(ring, 'r', 0) - p.pos[1], 0, num(p, 'h', 0.03) * 0.8) : 0;
    turned(b, [[num(p, 'rb', 0.008), from], [num(p, 'rt', 0.008), num(p, 'h', 0.03)]], { seg: 10 });
  },
  // The metal rod a stone blade is set on: it shows as a rib down the back. (Mirror glass would hide it.)
  Spine: (b, p, s) => (s.blade && STONES.has(s.blade.part.mat) ? { none: true } : SHAPE.cylinder(b, p, s)),
  Rune: (b, p, s) => SHAPE.sphere(b, p, s),
  // ---------------------------------------------------------------- hafted tools
  Haft: (b, p) => {
    const rb = num(p, 'rb', 0.016);
    const rt = num(p, 'rt', 0.015);
    const h = num(p, 'h', 0.6);
    const prof: Pt[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      // A swell at the hand's end, thinnest above the grip, full again under the head.
      prof.push([lerp(rb, rt, t) * (1 + 0.13 * Math.exp(-(((t - 0.02) / 0.09) ** 2)) - 0.07 * Math.exp(-(((t - 0.42) / 0.2) ** 2))), t * h, 0]);
    }
    turned(b, prof, { seg: 18, oval: 1.16 });
  },
  'Grip wrap': (b, p) => {
    const r = num(p, 'rt', 0.018);
    const h = num(p, 'h', 0.15);
    const prof: Pt[] = [];
    for (let i = 0; i <= 10; i++) prof.push([r * (1.02 + 0.05 * Math.sin((i / 10) * Math.PI)), (i / 10) * h, 0]);
    turned(b, eased([[r * 0.8, 0], ...prof, [r * 0.8, h]], 0.0008), { seg: 18, oval: 1.12, wound: 0.0135 });
    return { grain: 'wrap', turns: true, deep: 1 };
  },
  'Wrap cord': (b, p) => {
    hoop(b, num(p, 'r', 0.018) * 1.04, num(p, 'tube', 0.0025), { seg: 20, sides: 6, twist: 0.006, wear: 0 });
    b.shift(0, (q) => (q.y *= 1.1));
    return { grain: 'twist', turns: true, metal: 0, rough: 0.85, deep: 0.9 };
  },
  'Head collar': (b, p) => {
    const ro = num(p, 'ro', 0.02);
    const ri = num(p, 'ri', 0.016);
    const h = num(p, 'h', 0.02);
    turned(b, eased([[ri, 0], [ro * 0.96, 0], [ro * 1.06, h * 0.18], [ro * 0.98, h * 0.34], [ro * 0.98, h * 0.7], [ro * 1.08, h * 0.86], [ro * 0.98, h], [ri, h]], 0.0008), { seg: 24, oval: 1.08 });
  },
};

// ---------------------------------------------------------------- axes, shields, helmets

Object.assign(NAMED, {
  // Hammered cheeks, thin toward the bit, and a broad ground edge along it.
  'Axe head': (b, p, s) => {
    const glass = cutsAsGlass(p, s);
    const raw = ptsOf(p).map(([x, y]): [number, number] => [x, y]);
    const depth = num(p, 'depth', 0.03) + num(p, 'bevel', 0) * 2;
    const far = Math.max(...raw.map(([x]) => Math.abs(x)));
    const tall = Math.max(...raw.map(([, y]) => Math.abs(y)));
    const line = smoothed(raw, 60, far / 16);
    // The bit: the far side of the outline.
    const bit = line.map(([x]) => ramp(0.62, 0.8, Math.abs(x) / far));
    const ground = tall * 0.17;
    const thin = (x: number): number => 1 - 0.86 * clamp(Math.abs(x) / far, 0, 1) ** 0.85;
    plate(b, line, {
      rings: (i) => [0, lerp(0.0012, 0.0022, bit[i]), lerp(0.0028, ground, bit[i]), lerp(0.0042, ground + 0.0016, bit[i]), lerp(0.012, ground + 0.012, bit[i]), tall * 0.34],
      // (Bare steel shows as far back as the stone took it; glass is bright only where it thins to nothing.)
      wear: (i, r) => (glass ? [0.8, 0.3, 0, 0, 0, 0] : [1, lerp(0.8, 0.92, bit[i]), lerp(0.1, 0.86, bit[i]), 0, 0, 0])[r],
      half: (x, _y, d, i) => {
        const body = (depth / 2) * thin(x) * (1 - 0.16 * ramp(0.2, 0.5, Math.abs(x) / far));
        const edge = lerp(body - Math.max(0, 0.002 - d) * 0.8, Math.min(body, 0.0005 + d * 0.3), bit[i]);
        return Math.max(0.0003, edge);
      },
    });
    return { crease: 7.5, grain: 'hammered', across: true, rough: 0.2, deep: 0.4, tone: 0.92 };
  },
  // Struck to shape, not forged, whatever it's made of: chipped facets from the eye to a broad bit.
  'Knapped head': (b, p, s) => {
    const r = num(p, 'r', 0.075);
    const [sx, sy, sz] = p.scale;
    // From inside the eye (narrow there, so none of it comes through) to the bit.
    const L = 1.95 * sx * r;
    const stone = STONES.has(p.mat);
    const spec: BladeSpec = { len: L, w: 2 * sy * r, thick: 2 * sz * r, bevel: 0.5, tip: L * 0.2, taper: 0.1, curve: 0 };
    // Stone is cut as a blade of it is, with a broad bit coming to a blunt point.
    if (stone) prism(b, { ...spec, pts: [[0, 0.44], [0.3, 0.6], [0.7, 1], [0.86, 0.96], [1, 0]] }, s.rnd);
    else knapped(b, { ...spec, pts: [[0, 0.4], [0.2, 0.5], [0.36, 0.84], [0.62, 1], [0.84, 0.9], [1, 0]] }, s.rnd, 7, 0);
    b.shift(0, (q) => q.set((q.y - 0.9 * sx * r) / sx, -q.x / sy, q.z / sz));
    return stone ? { crease: 0.4, mat: 'glass', mirror: { bow: [2.4, 1.6] } } : { crease: 4, facet: 0.08, grain: 'cast', deep: 0.3, rough: 0.3, tone: 1.2 };
  },
  // The eye: swelling round the haft, drawn down into langets.
  'Axe eye': (b, p) => {
    const w = num(p, 'w', 0.05) / 2;
    const h = num(p, 'h', 0.08);
    const d = num(p, 'd', 0.04) / 2;
    bar(b, [{ y: -h * 0.16, w: w * 0.5, d: d * 0.74, round: 0.004 }, { y: h * 0.02, w: w * 0.86, d: d * 0.9, round: 0.006 }, { y: h * 0.22, w, d: d * 1.04, round: 0.007 }, { y: h * 0.78, w, d: d * 1.04, round: 0.007 }, { y: h, w: w * 0.9, d: d * 0.92, round: 0.006 }], { ease: 0.002, flow: 12 });
    return { crease: 60, grain: 'hammered', deep: 0.5 };
  },
  'Hammer poll': (b, p) => {
    const w = num(p, 'w', 0.05);
    const h = num(p, 'h', 0.044) / 2;
    const d = num(p, 'd', 0.04) / 2;
    const out = p.pos[0] < 0 ? -1 : 1;
    // A neck off the eye, then a face spread by years of blows.
    bar(b, [{ y: -w * 0.5, w: h * 0.84, d: d * 0.84, round: 0.005 }, { y: w * 0.05, w: h * 0.74, d: d * 0.74, round: 0.006 }, { y: w * 0.28, w: h * 0.96, d: d * 0.94, round: 0.008 }, { y: w * 0.5, w: h, d, round: 0.009 }], { ease: 0.0026, flow: 9 });
    b.shift(0, (q) => q.set(q.y * out, -q.x * out + h, q.z));
    return { crease: 60, grain: 'hammered', deep: 0.5 };
  },
  // Planks, or one sheet, domed as the recipe curves it.
  'Shield face': (b, p, s) => {
    const glass = s.glazed || STONES.has(p.mat);
    // (A cog shield's is a round: the recipe turned it, so its grain ran out from the middle like a mushroom's gills.)
    const disc = p.shape === 'cylinder';
    if (p.shape !== 'extrude' && !disc) return SHAPE[p.shape](b, p, null as never);
    const f = shieldFace(p);
    // Cut to the rim's own curve (it's smoothed the same way), and a little further under it, or daylight shows between.
    const line = disc
      ? Array.from({ length: 48 }, (_, i): [number, number] => [Math.cos((i / 24) * Math.PI) * num(p, 'rt', 0.3), Math.sin((i / 24) * Math.PI) * num(p, 'rt', 0.3)])
      : smoothed(ptsOf(p).map(([x, y]): [number, number] => [x, y]), 40, 0.02);
    if (!disc) grow(line, 0.004);
    if (glass) {
      const boss = s.first('Boss');
      glaze(b, lattice(line, (boss ? num(boss, 'r', 0.06) * 1.24 : 0.05) + 0.02), { bow: f.bow, front: f.half, back: f.half - 0.012 });
      if (disc) b.shift(0, (q) => q.set(q.x, q.z + f.half, -q.y));
      const iron = s.first('Shield rim') ?? s.first('Cog rim');
      const tint = (STONES.has(p.mat) ? p.tint : null) ?? s.pane;
      const lead = { name: 'Shield rim', mat: iron?.mat ?? 'forged', tint: iron?.tint ?? null };
      return { crease: 38, mat: 'glass', tint, also: [lead, { name: p.name, mat: 'glass', tint }], mirror: { bow: [1.6, 1.6], flat: true, lean: 2.2, tilt: 0.05 } };
    }
    const planks = p.mat === 'timber_stock';
    // One sheet: a rim, then a web in to its middle. (Rings from the edge fold where they meet.) A crescent has no middle.
    const web = !planks && middleOf(line);
    // A board follows the curve from end to end, or what's set on it stands off it.
    const bent = planks && f.bow(0, 0.4) < -0.002;
    const w = Math.max(...line.map(([x]) => Math.abs(x)));
    const cuts = planks ? [-1.01, -0.62, -0.3, 0, 0.3, 0.62, 1.01].map((k) => k * w) : [-w * 1.01, w * 1.01];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const strip = between(line, cuts[i] + (planks ? 0.0006 : 0), cuts[i + 1] - (planks ? 0.0006 : 0));
      if (strip.length < 3) continue;
      const from = b.count;
      const e = planks ? 0.0022 : 0.0016;
      const cx = (cuts[i] + cuts[i + 1]) / 2;
      plate(b, smoothed(strip, 40, bent ? 0.07 : 0.026), {
        rings: planks ? (bent ? [0, e * 0.6, e * 1.7] : [0, e * 0.6, e * 1.7, 0.022]) : web ? [0, e, 0.03] : [0, e, 0.03, 0.075, 0.13, 0.19],
        wear: planks ? [-0.9, 0.35, 0, 0] : [0.6, 0.3, 0, 0, 0, 0],
        // Boards cup a little as they dry.
        half: (x, _y, d) => f.half - (planks ? Math.max(0, e - d) * 0.8 + 0.0009 * ((x - cx) / (cuts[i + 1] - cuts[i])) ** 2 * 4 : 0),
        back: () => f.half - 0.012,
        bow: f.bow,
        web: web ? 9 : bent ? 3 : 0,
      });
      // Each board its own piece of the tree.
      if (planks) for (let k = from; k < b.count; k++) ((b.uv[k * 2] += i * 0.37), (b.uv[k * 2 + 1] += i * 0.61));
    }
    // It lies flat on its foot in the recipe, and is turned up to face forward.
    if (disc) b.shift(0, (q) => q.set(q.x, q.z + f.half, -q.y));
    return planks ? { crease: 34, tone: 0.86 } : { crease: 50, across: false, grain: p.mat === 'cloth' ? 'leather' : undefined };
  },
  // Riveted to the back of the face, wherever its curve has put that.
  'Strap anchor': (b, p, s) => {
    const made = SHAPE[p.shape](b, p, s);
    const face = s.first('Shield face');
    if (face?.shape !== 'extrude') return made;
    const f = shieldFace(face);
    const bow = f.bow(p.pos[0] - face.pos[0], p.pos[1] - face.pos[1]);
    const to = face.pos[2] + bow - (f.half - 0.012) + 0.002 - p.pos[2] - num(p, 'd', 0.012) / 2;
    b.shift(0, (q) => (q.z += q.z > 0 ? to : bow));
    return made;
  },
  'Plank seam': () => ({ none: true }),
  // Painted on the boards, so it lies on every curve of them.
  'Heraldic pale': (b, p, s) => {
    const face = s.first('Shield face');
    if (!face || face.shape !== 'extrude') return SHAPE.extrude(b, p, s);
    // (Nobody paints a mirror.)
    if (s.glazed || STONES.has(face.mat)) return { none: true };
    const f = shieldFace(face);
    const pts = ptsOf(p);
    const x0 = Math.min(...pts.map((q) => q[0]));
    const x1 = Math.max(...pts.map((q) => q[0]));
    const y0 = Math.min(...pts.map((q) => q[1]));
    const y1 = Math.max(...pts.map((q) => q[1]));
    const rows: number[][] = [];
    for (let j = 0; j <= 18; j++) {
      const y = lerp(y0, y1, j / 18);
      rows.push(
        Array.from({ length: 7 }, (_, i) => {
          const x = lerp(x0, x1, i / 6);
          return b.point(x, y, f.bow(x, y) + f.half + 0.0009, x, y, i === 0 || i === 6 || j === 0 || j === 18 ? 0.8 : 0.25);
        }),
      );
    }
    b.skin(rows);
    // On boards it's paint, with their grain in it; on hide, more hide; on a sheet of iron, enamel.
    return face.mat === 'timber_stock' ? { grain: 'wood', deep: 0.8, rough: 0.5 } : face.mat === 'cloth' ? { grain: 'leather' } : { grain: 'plain', deep: 0, rough: 0.24 };
  },
  // An edging folded over the rim, front to back.
  'Shield rim': (b, p, s) => {
    const face = s.first('Shield face');
    const f = shieldFace(face?.shape === 'extrude' ? face : p);
    const cutTo = (q: RecipePart): Flat => smoothed(ptsOf(q).map(([x, y]): [number, number] => [x, y]), 40, 0.02);
    let line = cutTo(p);
    // A crescent's is only a larger crescent, so on the inside of the bow it ran down the middle of the boards: it's cut to
    // the boards themselves.
    const boards = face?.shape === 'extrude' ? cutTo(face) : null;
    if (boards && !middleOf(boards)) grow((line = boards), 0.022);
    const { dir, room } = inwards(line);
    const top = f.half;
    const prof: Array<[number, number, number]> = [[0.0285, top - 0.001, -0.6], [0.0278, top + 0.0022, 0.8], [0.0245, top + 0.0034, 0.5], [0.015, top + 0.0046, 0], [0.006, top + 0.003, 0.2], [0.0012, top - 0.002, 0.9], [0, top - 0.008, 0.5], [0, top - 0.019, 0.5], [0.0014, top - 0.0245, 0.9], [0.008, top - 0.0275, 0], [0.024, top - 0.0285, 0.6], [0.0255, top - 0.024, 0]];
    const off = p.pos[2] - (face?.pos[2] ?? 0);
    const rows = prof.map(([d, z, e]) =>
      Array.from({ length: line.length + 1 }, (_, j) => {
        const i = j % line.length;
        const k = Math.min(d, room[i] * 0.95);
        const x = line[i][0] + dir[i][0] * k;
        const y = line[i][1] + dir[i][1] * k;
        return b.point(x, y, f.bow(x, y) + z - off, d + Math.abs(z), j * 0.02, e);
      }),
    );
    b.skin(rows, true);
    return { crease: 40 };
  },
  // A bowl beaten out of plate, on a flange.
  Boss: (b, p, s) => {
    if (p.shape !== 'sphere') return SHAPE[p.shape](b, p, s);
    const r = num(p, 'r', 0.06);
    const prof: Pt[] = eased([[r * 1.22, -r * 0.12], [r * 1.24, r * 0.02], [r * 1.18, r * 0.12], [r * 0.98, r * 0.14], [r * 0.93, r * 0.36]], r * 0.03);
    for (let i = 1; i <= 9; i++) {
      const a = lerp(0.38, Math.PI / 2, i / 9);
      prof.push([Math.cos(a) * r, Math.sin(a) * r, 0]);
    }
    prof[prof.length - 1][0] = 0;
    turned(b, prof, { seg: 32 });
    return { grain: 'hammered', deep: 0.3 };
  },
  'Pressed gem': (b, p, s) => {
    const made = SHAPE.cylinder(b, p, s) as Made;
    const up = onBoss(p, s);
    if (up) b.shift(0, (q) => (q.y += up));
    return made;
  },
  'Gem bezel': (b, p, s) => {
    const R = num(p, 'r', 0.01);
    const t = num(p, 'tube', 0.001);
    // A thin collar pressed in over the stone's edge.
    turned(b, eased([[R + t * 1.5, -t * 1.6], [R + t * 1.3, t * 0.2], [R + t * 0.3, t * 1.3], [R - t * 0.9, t * 1.1], [R - t * 1.1, -t * 0.4]], t * 0.3, 1, false), { seg: clamp(Math.round(10 + R * 700), 12, 26) });
    ontoZ(b);
    const up = onBoss(p, s);
    if (up) b.shift(0, (q) => (q.z += up));
  },
  // A kettle hat's bowl: two halves joined along a comb.
  'Kettle dome': (b, p) => {
    const ridge = [0, 0.05, -0.05, 0.11, -0.11];
    shellLoft(b, p, {
      seg: 36,
      gap: 0.014,
      at: [Math.PI / 2, -Math.PI / 2].flatMap((a) => ridge.map((k) => a + k)),
      lined: true,
      swell: (t, a) => comb(a, 0.055) * 0.0062 * ramp(0.12, 0.45, t) * ramp(1, 0.84, t),
      wear: (t, a) => comb(a, 0.03) * 0.95 * ramp(0.12, 0.45, t) * ramp(1, 0.9, t),
    });
    return { grain: 'hammered', deep: 0.75, crease: 50 };
  },
  // Riveted round the foot of the bowl: on the recipe's oval where that's clear of the bowl, else on the bowl itself.
  'Brow band': (b, p, s) => {
    const dome = s.first('Kettle dome') ?? s.first('Helm');
    if (!dome || p.shape !== 'tube') return SHAPE[p.shape](b, p, s);
    const side = loftSide(ptsOf(dome) as unknown as Girth[]);
    const power = num(dome, 'power', 2);
    const h = num(p, 'h', 0.02);
    const girthAt = (y: number): Girth => {
      let [lo, hi] = [0, side.length];
      for (let i = 0; i < 24; i++) side.at((lo + hi) / 2).girth[0] < y - dome.pos[1] ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2);
      return side.at(lo).girth;
    };
    const [rx, rz] = [p.scale[0], p.scale[2]].map((k) => k * num(p, 'ro', 1));
    const seg = 40;
    const rows = ([[-0.5, -0.004, 0], [-0.5, 0.0004, 0.8], [-0.44, 0.0012, 0.9], [-0.3, 0.0005, 0.1], [0, 0.0003, 0], [0.3, 0.0005, 0.1], [0.44, 0.0012, 0.9], [0.5, 0.0004, 0.8], [0.5, -0.004, 0]] as Array<[number, number, number]>).map(([k, out, e]) => {
      const y = p.pos[1] + (k + 0.5) * h;
      const g = girthAt(y);
      return Array.from({ length: seg + 1 }, (_, i) => {
        const a = -(i / seg) * Math.PI * 2;
        const [x, z] = around(g, a, power, -0.0036);
        const r = Math.hypot(x, z);
        const [cx, cz] = [Math.cos(a) * rx, Math.sin(a) * rz + p.pos[2]];
        const w = Math.max(1, Math.hypot(cx, cz) / r) + out / r;
        return b.point(x * w, y, z * w, i * 0.02, k * h, e);
      });
    });
    b.skin(rows);
    return { world: true, crease: 40 };
  },
  Brim: (b, p) => {
    shellLoft(b, p, { roll: 1.5, seg: 44, gap: 0.02, lined: true });
    return { grain: 'hammered', deep: 0.7, crease: 60 };
  },
  Helm: (b, p) => {
    const ridge = [0, 0.05, -0.05, 0.11, -0.11];
    shellLoft(b, p, {
      roll: 1.2,
      seg: 36,
      gap: 0.016,
      at: [Math.PI / 2, -Math.PI / 2].flatMap((a) => ridge.map((k) => a + k)),
      lined: true,
      swell: (t, a) => comb(a, 0.06) * 0.005 * ramp(0.1, 0.4, t) * ramp(1, 0.84, t),
      wear: (t, a) => comb(a, 0.03) * 0.8 * ramp(0.1, 0.4, t) * ramp(1, 0.9, t),
    });
    return { grain: 'hammered', deep: 0.6, crease: 50 };
  },
} satisfies Record<string, Maker>);

/** How near an angle is to the line down the front or the back (1 on it, 0 past `w` radians). */
const comb = (a: number, w: number): number => {
  const d = Math.min(Math.abs(Math.sin((a - Math.PI / 2) / 2) * 2), Math.abs(Math.sin((a + Math.PI / 2) / 2) * 2));
  return Math.exp(-((d / w) ** 2));
};

/** A shield's face: how it curves away from its middle, and how far its front stands off that. */
function shieldFace(p: RecipePart): { bow: (x: number, y: number) => number; half: number } {
  const c = num(p, 'curve', 0);
  return { bow: (x, y) => -c * (x * x + 0.35 * y * y), half: num(p, 'depth', num(p, 'h', 0.03)) / 2 + num(p, 'bevel', 0) };
}

/** Stones set on a shield's boss were placed at its foot, inside it: how far up they go to sit on it. */
function onBoss(p: RecipePart, s: Smith): number {
  const boss = s.type === 'shield' ? s.first('Boss') : undefined;
  if (!boss) return 0;
  const r = num(boss, 'r', 0.06);
  const d = Math.hypot(p.pos[0] - boss.pos[0], p.pos[1] - boss.pos[1]);
  if (d > r * 0.9) return 0;
  return boss.pos[2] + boss.scale[1] * Math.sqrt(r * r - d * d) - p.pos[2] - 0.0006;
}

/** The part of an outline between two upright lines. */
function between(line: Flat, x0: number, x1: number): Flat {
  const cutAt = (p: Flat, x: number, keep: (v: number) => boolean): Flat => {
    const out: Flat = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const c = p[(i + 1) % p.length];
      if (keep(a[0])) out.push(a);
      if (keep(a[0]) !== keep(c[0])) out.push([x, lerp(a[1], c[1], (x - a[0]) / (c[0] - a[0]))]);
    }
    return out;
  };
  return cutAt(cutAt(line, x0, (v) => v >= x0), x1, (v) => v <= x1);
}

/** A half-round ring with a fine bead each side: in the xy plane, like the torus it stands in for. */
function ringBand(b: Billet, R: number, t: number): void {
  turned(b, eased([[R - t, -t * 1.5], [R + t * 0.25, -t * 1.5], [R + t * 0.55, -t * 1.15], [R + t * 0.2, -t * 0.8], [R + t * 0.85, -t * 0.35], [R + t * 0.85, t * 0.35], [R + t * 0.2, t * 0.8], [R + t * 0.55, t * 1.15], [R + t * 0.25, t * 1.5], [R - t, t * 1.5]], t * 0.14, 1, false), { seg: 20 });
  ontoZ(b);
}

/** A wheel pommel (Oakeshott's type J): a hollow-ground disc with a raised boss, or a seat for a gem, on each face. */
function wheel(b: Billet, r: number, h: number, gem: boolean, seg: number): void {
  const half: Pt[] = gem
    ? [[0, h * 0.16], [r * 0.4, h * 0.16], [r * 0.43, -h * 0.05], [r * 0.54, -h * 0.05], [r * 0.58, h * 0.1], [r * 0.9, h * 0.26], [r, h * 0.36]]
    : [[0, -h * 0.02], [r * 0.38, -h * 0.02], [r * 0.45, h * 0.08], [r * 0.5, h * 0.12], [r * 0.9, h * 0.24], [r, h * 0.35]];
  const prof: Pt[] = [...half, ...[...half].reverse().map(([x, y]): Pt => [x, h - y])];
  turned(b, eased(prof, Math.min(0.0013, r * 0.06)), seg < 16 ? { seg, facets: true } : { seg });
}

/** How far a crossguard's arms lean toward the point at their ends, as a share of its height. */
const GUARD_LEAN = 0.5;

/** A sword's crossguard: a block at the blade, arms drawn thinner and out again to flared ends, leaning a little toward the point. */
function crossbar(b: Billet, w: number, h: number, d: number, heart: number, knobs: boolean): void {
  const L = w / 2;
  const c = clamp(heart / L, 0.12, 0.45);
  const lean = h * GUARD_LEAN;
  const half: Array<[number, number, number]> = [
    [0, 0.66, 0.66],
    [c * 0.72, 0.64, 0.64],
    [c, 0.44, 0.46],
    [c * 1.25 + 0.04, 0.36, 0.38],
    [0.66, 0.33, 0.34],
    ...(knobs ? ([[0.9, 0.34, 0.34], [1, 0.36, 0.36]] as Array<[number, number, number]>) : ([[0.82, 0.37, 0.36], [0.92, 0.5, 0.42], [1, 0.58, 0.46]] as Array<[number, number, number]>)),
  ];
  const at = ([f, hh, dd]: [number, number, number], side: number): Station => ({ y: side * f * L, w: hh * h, d: dd * d, x: -lean * f ** 2.2, round: Math.min(hh * h, dd * d) * 0.3 });
  bar(b, [...half.slice(1).reverse().map((q) => at(q, -1)), ...half.map((q) => at(q, 1))], { ease: 0.0016, flow: 26 });
  ontoX(b);
  b.shift(0, (q) => (q.y += h / 2));
}

/** A sickle's or a claw's curved blade: a wedge along the recipe's path, its inside ground to an edge. */
function sickleBlade(b: Billet, p: RecipePart, s: Smith): Made {
  const pts = ptsOf(p).map(([x, y]) => new THREE.Vector3(x, y, 0));
  const r = num(p, 'r', 0.02);
  const r2 = num(p, 'r2', r);
  tube(b, pts, (t) => lerp(r, r2, t), { sides: cutsAsGlass(p, s) ? 6 : 12, steps: clamp((pts.length - 1) * 7, 16, 72), flat: num(p, 'flat', 1), wear: 0.4 });
  return { crease: 40 };
}

/** What laps and shows in a glasswright's suit is ironglass, laid over the iron that carries it. */
const GLAZED = new Set(['Lamellar row', 'Shoulder yoke', 'Lame', 'Pauldron lame', 'Finger lame', 'Hand plate', 'Sabaton lame', 'Fauld lame']);
/** A plate of it: the form it was given, in glass between the piece's own crystal and the colour its row had. */
function glazed(made: Made, p: RecipePart, s: Smith): Made {
  const own = new THREE.Color(s.pane);
  if (p.tint) own.lerp(new THREE.Color(p.tint), 0.55);
  return { ...made, ...BARE, mat: 'glaze', tint: `#${own.getHexString()}` };
}
/** Nothing of how the steel it takes the place of was worked. */
const BARE: Made = { grain: undefined, deep: undefined, rough: undefined, metal: undefined, tone: undefined, welded: undefined, glow: undefined };

/** What cuts and bites in a glasswright's weapon or tool: the recipe draws most of it in steel, and it's ironglass. */
const CUTS = new Set(['Blade', 'Blade segment', 'Fork tine', 'Axe head', 'Edge', 'Edge plate', 'Pick', 'Claw', 'Adze blade', 'Tooth', 'Hook', 'Flange', 'Spike', 'Top spike', 'Tine point']);
const cutsAsGlass = (p: RecipePart, s: Smith | null): boolean => Boolean(s?.glazed) && CUTS.has(p.name) && !HARNESS_TYPES.has(s!.type) && !STONES.has(p.mat);
/** One of those: the form it was given, cut in glass, with a hard line round every face. */
const cutGlass = (made: Made, p: RecipePart, s: Smith): Made => {
  const bent = p.shape === 'sweep';
  return { ...made, ...BARE, crease: bent ? 14 : Math.min(made.crease ?? 6, 7), mat: 'glass', tint: s.pane, mirror: made.mirror ?? (p.shape === 'extrude' ? { bow: [2.4, 1.6] } : undefined) };
};
/** Shape a part. Null: the finish has no form for it (cloth, a printed face): the workshop's own build stands. */
export function makePart(p: RecipePart, s: Smith): { billet: Billet; made: Made } | null {
  const billet = new Billet();
  if (HARNESS_TYPES.has(s.type)) {
    const made = HARNESS[p.name]?.(billet, p, s) ?? {};
    if (billet.faces.length || made.none || made.world) return { billet, made: s.glazed && GLAZED.has(p.name) ? glazed(made, p, s) : made };
  }
  const maker = NAMED[p.name] ?? SHAPE[p.shape];
  if (!maker) return null;
  const made = maker(billet, p, s) ?? {};
  return { billet, made: cutsAsGlass(p, s) ? cutGlass(made, p, s) : made };
}
