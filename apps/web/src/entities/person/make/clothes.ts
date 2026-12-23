/**
 * The smiths' clothes (docs/gear-finish.md, "The smiths"): a linen shirt with its sleeves rolled, wool trousers over knitted
 * hose, a split leather apron on a neck strap, a belt with a pouch, boots, and the bare arms and hands between them.
 *
 * Shirt, trousers and apron are cut as nets a little looser than the body, dropped on it with its arms down (cloth.ts), and
 * carried back to the arms-out pose. Everything is measured in metres on a body 1.8 m tall, its hips near the origin.
 */
import * as THREE from 'three';
import type { BodySkin } from '../../ArmourSkin';
import { Billet } from '../../finish/Billet';
import { GRAIN, GRAIN_TILE } from '../../finish/grain';
import { buckle, stud } from '../../finish/harness';
import { tube } from '../../finish/shapes';
import { binding, ribbon, sheet, type Rail } from '../../finish/sheet';
import { BRASS, HIDE, LINEN, NAIL, SKIN, STRAP, STUFFS, WOOL } from '../stuffs';
import { blend, drape, facing, joined, jointOf, moved, smooth, stand, strongest, weighNet, type Drape, type Weights } from './cloth';
import { bell, block, clamp, join, lerp, mottle, open, outward, press, ramp, reach, type Field } from './field';
import { facesOf, halves, joinFaces, type Flesh } from './flesh';
import { cut, Solid, type Box, type Net } from './solid';

type V3 = THREE.Vector3;
const vec = (x: number, y: number, z: number): V3 => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
export type RGB = [number, number, number];
export const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as RGB;
const mix = (a: RGB, b: RGB, t: number): RGB => [0, 1, 2].map((k) => lerp(a[k], b[k], clamp(t, 0, 1))) as RGB;
const shade = (a: RGB, by: number): RGB => a.map((x) => clamp(x * by, 0, 1)) as RGB;

export type Slot = 'head' | 'hair' | 'chest' | 'shirt' | 'sleeves' | 'forearms' | 'wrists' | 'hands' | 'bib' | 'skirt' | 'belt' | 'waistband' | 'trousers' | 'hose' | 'boots';

export interface Colours {
  skin: string;
  shirt: string;
  apron: string;
  belt: string;
  trousers: string;
  boots: string;
}

/** Work that needs more than this file has: thinning a mesh out (the tool brings meshoptimizer). */
export interface Tools {
  /** The same surface in about `target` faces, keeping only points it was given; `attrs` (`per` a point) are kept true too. */
  thin(tris: Uint32Array, at: Float32Array, attrs: Float32Array, per: number, weights: number[], target: number, error: number): Uint32Array;
}

/** A finished piece: shaded, coloured and hung, at rest, in metres. */
export interface Part {
  slot: Slot;
  geometry: THREE.BufferGeometry;
}

/** A point of a piece as its stuff and colour are chosen. */
export interface Spot {
  p: V3;
  n: V3;
  stuff: number;
  /** 1 in the open, less in a fold. */
  open: number;
}

const byte = (x: number): number => clamp(Math.round(x * 255), 0, 255);

/** Points, faces and what each point is, as the geometry the game draws. `u`, `v` in metres. */
export function finished(
  bones: string[],
  at: ArrayLike<number>,
  nor: ArrayLike<number>,
  uv: ArrayLike<number>,
  tris: ArrayLike<number>,
  look: (i: number) => { stuff: number; colour: RGB; open: number; rough?: number },
  hang: (i: number) => Array<[string, number]>,
): THREE.BufferGeometry {
  const n = at.length / 3;
  const tint = new Uint8Array(n * 4);
  const kind = new Uint8Array(n * 4);
  const wear = new Uint8Array(n * 4);
  const own = new Float32Array(n * 2);
  const I = new Float32Array(n * 4);
  const W = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const l = look(i);
    const s = STUFFS[l.stuff];
    const [w, h] = GRAIN_TILE[s.grain];
    own[i * 2] = uv[i * 2] / w;
    own[i * 2 + 1] = uv[i * 2 + 1] / h;
    tint.set([byte(l.colour[0]), byte(l.colour[1]), byte(l.colour[2]), 0], i * 4);
    kind.set([GRAIN[s.grain], byte(s.metal), byte(l.rough ?? s.rough), byte(s.deep)], i * 4);
    wear.set([0, byte(l.open), 0, 0], i * 4);
    const on = hang(i)
      .filter(([, x]) => x > 0.004)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const sum = on.reduce((a, [, x]) => a + x, 0) || 1;
    on.forEach(([b, x], k) => {
      I[i * 4 + k] = Math.max(0, bones.indexOf(b));
      W[i * 4 + k] = x / sum;
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(at), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(nor), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(own, 2));
  g.setAttribute('gearTint', new THREE.BufferAttribute(tint, 4, true));
  g.setAttribute('gearKind', new THREE.BufferAttribute(kind, 4, true));
  g.setAttribute('gearWear', new THREE.BufferAttribute(wear, 4, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4));
  g.setIndex(Array.from(tris));
  return g;
}

/** A net at rest with its bones, and where it lay with the arms down. */
interface Laid {
  net: Net;
  weights: Weights;
  stood: Float32Array;
}
const hungFrom = (w: Weights, i: number): Array<[string, number]> => w.bones.map((b, k): [string, number] => [b, w.w[i * w.bones.length + k]]);

/** The nearest of a net's points to a place, quickly, over and over. */
class Near {
  private readonly cells = new Map<string, number[]>();
  constructor(
    private readonly at: Float32Array,
    private readonly cell = 0.03,
  ) {
    for (let i = 0; i < at.length / 3; i++) {
      const k = this.key(at[i * 3], at[i * 3 + 1], at[i * 3 + 2]);
      const c = this.cells.get(k);
      if (c) c.push(i);
      else this.cells.set(k, [i]);
    }
  }
  private key(x: number, y: number, z: number, a = 0, b = 0, c = 0): string {
    return `${Math.floor(x / this.cell) + a},${Math.floor(y / this.cell) + b},${Math.floor(z / this.cell) + c}`;
  }
  /** [the point, how far], or [-1, Infinity] with none within `rings` cells. */
  to(x: number, y: number, z: number, rings = 3): [number, number] {
    let best = -1;
    let d = Infinity;
    for (let r = 0; r <= rings; r++) {
      for (let a = -r; a <= r; a++)
        for (let b = -r; b <= r; b++)
          for (let c = -r; c <= r; c++) {
            if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) !== r) continue;
            for (const i of this.cells.get(this.key(x, y, z, a, b, c)) ?? []) {
              const q = Math.hypot(this.at[i * 3] - x, this.at[i * 3 + 1] - y, this.at[i * 3 + 2] - z);
              if (q < d) ((d = q), (best = i));
            }
          }
      if (best >= 0 && d < r * this.cell) break;
    }
    return [best, d];
  }
}

/** Which points are on a net's border. */
function border(quads: Uint32Array, n: number): Uint8Array {
  const seen = new Map<number, number>();
  for (let q = 0; q < quads.length; q += 4)
    for (let k = 0; k < 4; k++) {
      const a = quads[q + k];
      const b = quads[q + ((k + 1) & 3)];
      const key = Math.min(a, b) * n + Math.max(a, b);
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
  const out = new Uint8Array(n);
  for (const [key, c] of seen) if (c === 1) ((out[Math.floor(key / n)] = 1), (out[key % n] = 1));
  return out;
}
/** A net's borders, each as a ring of points in order. */
function rims(quads: Uint32Array, n: number): number[][] {
  const next = new Map<number, number>();
  const both = new Set<number>();
  for (let q = 0; q < quads.length; q += 4) for (let k = 0; k < 4; k++) both.add(quads[q + k] * n + quads[q + ((k + 1) & 3)]);
  for (const e of both) {
    const a = Math.floor(e / n);
    const b = e % n;
    if (!both.has(b * n + a)) next.set(a, b);
  }
  const out: number[][] = [];
  while (next.size) {
    const start = next.keys().next().value as number;
    const ring = [start];
    let at = next.get(start)!;
    next.delete(start);
    while (at !== start && next.has(at)) {
      ring.push(at);
      const to = next.get(at)!;
      next.delete(at);
      at = to;
    }
    if (ring.length > 8) out.push(ring);
  }
  return out.sort((a, b) => b.length - a.length);
}
/** Even out a cut edge: cells leave it stepped. */
function trimEdge(net: Net, rounds: number): void {
  const { at } = net;
  for (const ring of rims(net.quads, at.length / 3))
    for (let r = 0; r < rounds; r++) {
      const was = ring.map((i) => [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]]);
      ring.forEach((i, k) => {
        const a = was[(k + ring.length - 1) % ring.length];
        const b = was[(k + 1) % ring.length];
        for (let c = 0; c < 3; c++) at[i * 3 + c] = was[k][c] * 0.4 + (a[c] + b[c]) * 0.3;
      });
    }
}

/** Points at even steps along a line of points. */
function evenly(pts: V3[], step: number, closed: boolean): V3[] {
  const line = closed ? [...pts, pts[0]] : pts;
  const run = [0];
  for (let i = 1; i < line.length; i++) run.push(run[i - 1] + line[i].distanceTo(line[i - 1]));
  const long = run[run.length - 1];
  const n = Math.max(closed ? 6 : 2, Math.round(long / step));
  const out: V3[] = [];
  let j = 0;
  for (let i = 0; i < (closed ? n : n + 1); i++) {
    const s = (i / n) * long;
    while (j < line.length - 2 && run[j + 1] < s) j++;
    out.push(line[j].clone().lerp(line[j + 1], clamp((s - run[j]) / (run[j + 1] - run[j] || 1), 0, 1)));
  }
  return out;
}

export class Tailor {
  readonly parts: Part[] = [];
  private readonly moves: Map<string, THREE.Matrix4>;
  /** The body with its arms down: its faces. */
  private readonly standing: Float32Array;
  private readonly resting: Float32Array;
  private readonly bones: string[];
  private readonly j: (bone: string) => V3;
  /** What's been dressed so far, standing and at rest. */
  private worn: Array<{ stood: Float32Array; rest: Float32Array }> = [];
  private readonly waist: number;
  private readonly shoes: { stood: Float32Array; rest: Float32Array };

  constructor(
    private readonly skin: BodySkin,
    private readonly flesh: Flesh,
    private readonly look: Colours,
    private readonly tools: Tools,
    /** The boots' faces, at rest. */
    shoes: Float32Array,
    private readonly log: (s: string) => void = () => undefined,
  ) {
    this.bones = flesh.weights.bones;
    this.j = (b) => jointOf(skin, b);
    this.moves = stand(skin, { LeftShoulder: [0, 0, -4], RightShoulder: [0, 0, 4], LeftArm: [0, 0, -60], RightArm: [0, 0, 60], LeftForeArm: [0, -20, 0], RightForeArm: [0, 20, 0], LeftUpLeg: [0, 0, 8], RightUpLeg: [0, 0, -8] });
    const n = flesh.at.length / 3;
    this.standing = facesOf(moved(flesh.at, blend(flesh.weights, this.moves, n)), flesh.tris);
    this.resting = facesOf(flesh.at, flesh.tris);
    // A boot stands as its shin does.
    const v = new THREE.Vector3();
    const stood = Float32Array.from(shoes);
    for (let i = 0; i < stood.length; i += 9) {
      const m = this.moves.get(shoes[i] + shoes[i + 3] + shoes[i + 6] > 0 ? 'LeftLeg' : 'RightLeg');
      if (m) for (let k = 0; k < 9; k += 3) v.fromArray(shoes, i + k).applyMatrix4(m).toArray(stood, i + k);
    }
    this.shoes = { stood, rest: shoes };
    this.waist = this.j('Hips').y + 0.034;
  }

  /** The body's own form in a box, its joints' gaps closed. */
  private form(tris: Float32Array, box: Box, cell: number, span: number): Solid {
    return Solid.around(tris, box, cell, span);
  }

  private time<T>(what: string, fn: () => T): T {
    const t = Date.now();
    const out = fn();
    this.log(`${what} ${((Date.now() - t) / 1000).toFixed(1)}s`);
    return out;
  }

  /** Hang a net on the body, let it fall with the arms down, and bring it back to rest. */
  private lay(net: Net, bones: string[], rounds: number, o: Pick<Drape, 'slack' | 'held' | 'gap' | 'stiff' | 'time' | 'cling'> & { on: Solid; even?: number; hung?(w: Weights): void; calm?(i: number): boolean }): Laid {
    const n = net.at.length / 3;
    const weights = weighNet(this.skin, net, bones, rounds);
    o.hung?.(weights);
    const m = blend(weights, this.moves, n);
    const from = moved(net.at, m);
    // Nothing falls in folds from a perfect start.
    for (let i = 0; i < n; i++) if (!o.held(i)) for (let k = 0; k < 3; k++) from[i * 3 + k] += 0.0012 * mottle(net.at[i * 3] * 41 + k * 9, net.at[i * 3 + 1] * 41, net.at[i * 3 + 2] * 41);
    const stood = drape({ ...o, net, from });
    const soft: Net = { at: stood, quads: net.quads };
    if (o.even) smooth(soft, o.even, 0.5, (i) => o.held(i));
    if (o.calm) smooth(soft, 7, 0.5, (i) => o.held(i) || !o.calm!(i));
    return { net: { at: moved(stood, m, true), quads: net.quads }, weights, stood };
  }

  /** What's worn so far (and the body under it), for the next layer to lie on. */
  private under(box: Box, cell: number, span: number, standing: boolean): Solid {
    return this.form(joinFaces(standing ? this.standing : this.resting, ...this.worn.map((w) => (standing ? w.stood : w.rest))), box, cell, span);
  }

  /** At the belt, cloth goes with the hips, as the belt does, and nowhere else: `full` of it at one height, none at the other. */
  private belted(l: Laid, full: number, none: number): void {
    const { bones, w } = l.weights;
    const k = bones.length;
    const hips = bones.indexOf('Hips');
    for (let i = 0; i < w.length / k; i++) {
      const h = ramp(none, full, l.net.at[i * 3 + 1]);
      if (h <= 0) continue;
      for (let b = 0; b < k; b++) w[i * k + b] *= 1 - h;
      w[i * k + hips] += h;
    }
    strongest(l.weights);
  }

  /** Down in the boots, a trouser leg goes with the shin, as they do. */
  private booted(w: Weights, at: Float32Array, full: number, none: number): void {
    const k = w.bones.length;
    const shin = [w.bones.indexOf('RightLeg'), w.bones.indexOf('LeftLeg')];
    for (let i = 0; i < at.length / 3; i++) {
      const h = ramp(none, full, at[i * 3 + 1]);
      if (h <= 0) continue;
      for (let b = 0; b < k; b++) w.w[i * k + b] *= 1 - h;
      w.w[i * k + shin[at[i * 3] > 0 ? 1 : 0]] += h;
    }
    strongest(w);
  }

  private wearing(l: Laid): void {
    const t = halves(l.net.quads);
    this.worn.push({ stood: facesOf(l.stood, t), rest: facesOf(l.net.at, t) });
  }

  /** How shut in each point of a cloth is: under other cloth, or down in a fold of its own. */
  private folds(l: Laid, all: Field): Float32Array {
    const { at, quads } = { at: l.stood, quads: l.net.quads };
    const nor = facing(at, quads);
    const [start, ids] = joined({ at, quads });
    const n = at.length / 3;
    let dip = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      let c = 0;
      for (let e = start[i]; e < start[i + 1]; e++) {
        // Two rounds out: a fold is a few cells wide.
        const j = ids[e];
        for (let f = start[j]; f < start[j + 1]; f++) {
          const q = ids[f];
          s += (at[q * 3] - at[i * 3]) * nor[i * 3] + (at[q * 3 + 1] - at[i * 3 + 1]) * nor[i * 3 + 1] + (at[q * 3 + 2] - at[i * 3 + 2]) * nor[i * 3 + 2];
          c++;
        }
      }
      dip[i] = c ? s / c : 0;
    }
    for (let r = 0; r < 2; r++) {
      const was = dip;
      dip = was.map((d, i) => {
        let s = d;
        for (let e = start[i]; e < start[i + 1]; e++) s += was[ids[e]];
        return s / (1 + start[i + 1] - start[i]);
      });
    }
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const nn: [number, number, number] = [nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]];
      const room = open(all, at[i * 3] + nn[0] * 0.002, at[i * 3 + 1] + nn[1] * 0.002, at[i * 3 + 2] + nn[2] * 0.002, nn);
      out[i] = clamp(lerp(room, 1, 0.25) * (1 - clamp(dip[i] * 80, -0.08, 0.26)), 0.34, 1);
    }
    return out;
  }

  /**
   * A cloth thinned out to about `faces`, its folds kept in its shading, and unrolled for its weave: `turn` gives a place's
   * piece of the pattern (a sleeve, a side of the body), the angle round it (0..1), and how far along it is.
   */
  private sew(slot: Slot, l: Laid, faces: number, shut: Float32Array, turn: (x: number, y: number, z: number, of: number) => [number, number], pieceOf: (x: number, y: number, z: number) => number, round: number, colour: (s: Spot) => RGB, stuff: number, skip?: (i: number) => boolean, bend?: (i: number, nor: Float32Array) => void): void {
    const { at, quads } = l.net;
    const n = at.length / 3;
    const nor = facing(at, quads);
    if (bend) for (let i = 0; i < n; i++) bend(i, nor);
    let tris = halves(quads);
    if (skip) {
      const gone = Uint8Array.from({ length: n }, (_, i) => (skip(i) ? 1 : 0));
      const kept: number[] = [];
      for (let t = 0; t < tris.length; t += 3) if (!(gone[tris[t]] && gone[tris[t + 1]] && gone[tris[t + 2]])) kept.push(tris[t], tris[t + 1], tris[t + 2]);
      tris = kept;
    }
    const attrs = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) attrs.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], shut[i]], i * 4);
    const thin = this.tools.thin(Uint32Array.from(tris), at, attrs, 4, [0.55, 0.55, 0.55, 0.35], faces, 0.006);
    const id = new Map<string, number>();
    const src: number[] = [];
    const uv: number[] = [];
    const out: number[] = [];
    const tile = GRAIN_TILE[STUFFS[stuff].grain][0];
    // Its weave meets itself where the pattern closes: a whole number of tiles round.
    const span = Math.max(1, Math.round(round / tile)) * tile;
    for (let t = 0; t < thin.length; t += 3) {
      const c = [0, 1, 2].map((k) => (at[thin[t] * 3 + k] + at[thin[t + 1] * 3 + k] + at[thin[t + 2] * 3 + k]) / 3);
      const of = pieceOf(c[0], c[1], c[2]);
      let first = 0;
      for (let k = 0; k < 3; k++) {
        const v = thin[t + k];
        let [a, h] = turn(at[v * 3], at[v * 3 + 1], at[v * 3 + 2], of);
        if (k === 0) first = a;
        else if (a - first > 0.5) a -= 1;
        else if (first - a > 0.5) a += 1;
        const key = `${v}|${of}|${Math.round(a * 4096)}`;
        let i = id.get(key);
        if (i === undefined) {
          id.set(key, (i = src.length));
          src.push(v);
          uv.push(a * span, h);
        }
        out.push(i);
      }
    }
    const P = src.flatMap((v) => [at[v * 3], at[v * 3 + 1], at[v * 3 + 2]]);
    const N = src.flatMap((v) => [nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]]);
    const geometry = finished(
      this.bones,
      P,
      N,
      uv,
      out,
      (i) => ({ stuff, open: shut[src[i]], colour: colour({ p: vec(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), n: vec(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]), stuff, open: shut[src[i]] }) }),
      (i) => hungFrom(l.weights, src[i]),
    );
    this.parts.push({ slot, geometry });
    this.log(`  ${slot}: ${out.length / 3} faces, ${src.length} points (from ${tris.length / 3})`);
  }

  /** Something shaped on a billet (a belt, a collar), its stuffs coloured and hung. */
  private fit(slot: Slot, b: Billet, crease: number, colour: (s: Spot) => RGB, hang: (p: V3, laid: number) => Array<[string, number]>, shut?: (p: V3) => number): void {
    if (!b.faces.length) return;
    const g = b.done(crease);
    const from = g.userData.from as number[];
    const P = g.attributes.position as THREE.BufferAttribute;
    const N = g.attributes.normal as THREE.BufferAttribute;
    const E = g.attributes.edge as THREE.BufferAttribute;
    const K = g.attributes.kind as THREE.BufferAttribute;
    const at = (i: number): V3 => new THREE.Vector3().fromBufferAttribute(P, i);
    const geometry = finished(
      this.bones,
      P.array,
      N.array,
      g.attributes.uv.array,
      g.index!.array,
      (i) => {
        const p = at(i);
        const e = E.getX(i);
        const o = clamp((shut?.(p) ?? 1) * (e < 0 ? 1 + e * 0.7 : 1), 0.2, 1);
        const c = colour({ p, n: new THREE.Vector3().fromBufferAttribute(N, i), stuff: K.getX(i), open: o });
        // Leather rubs pale along its edges, brass bright.
        return { stuff: K.getX(i), open: o, colour: e > 0 ? mix(c, shade(c, K.getX(i) === BRASS ? 1.25 : 1.4), e * 0.7) : c };
      },
      (i) => hang(at(i), from[i]),
    );
    this.parts.push({ slot, geometry });
    this.log(`  ${slot}: ${g.index!.count / 3} faces, ${P.count} points (fittings)`);
  }

  // ------------------------------------------------------------------------------------------------ the shirt

  private neckline = { wide: 0.08, fore: 0.08, aft: 0.08 };
  private shirtLaid: Laid | null = null;
  shirt(): void {
    const { j, waist } = this;
    const neck = j('Neck');
    const elbow = j('LeftForeArm').x;
    const end = elbow - 0.072;
    const hem = waist - 0.008;
    const box: Box = { min: [-end - 0.05, hem - 0.05, -0.26], max: [end + 0.05, neck.y + 0.12, 0.26] };
    const cell = 0.007;
    const net = this.time('shirt cut', () => {
      const body = this.form(this.resting, box, cell, 0.018);
      const loose = (x: number, y: number, z: number): number => {
        const a = Math.abs(x);
        const arm = ramp(0.16, 0.24, a);
        const trunk = lerp(0.006, 0.02, ramp(hem, waist + 0.09, y)) * lerp(1, 0.55, ramp(waist + 0.22, neck.y - 0.06, y));
        return lerp(trunk, lerp(0.017, 0.022, ramp(0.24, end, a)), arm) + (z < 0 ? 0.003 : 0) * (1 - arm);
      };
      const slack = body.map((x, y, z, d) => d - loose(x, y, z)).soften(0.012);
      // Round the neck, as wide as this one is, and open a hand's breadth down the front.
      const above = neck.y + 0.035;
      const wide = reach(body.field, 0, above, neck.z + 0.012, 1, 0, 0, 0.14) + 0.017;
      const fore = reach(body.field, 0, above, neck.z + 0.012, 0, 0, 1, 0.16) + 0.02;
      const aft = reach(body.field, 0, above, neck.z + 0.012, 0, 0, -1, 0.16) + 0.017;
      this.neckline = { wide, fore, aft };
      const inside = (x: number, y: number, z: number): boolean => {
        if (Math.abs(x) > end || y < hem || (y > neck.y + 0.045 && Math.abs(x) < 0.12)) return false;
        const dx = x / wide;
        const dz = z - neck.z - 0.012;
        if (y > neck.y - 0.085 && dx * dx + (dz / (dz > 0 ? fore : aft)) ** 2 < 1) return false;
        const down = (y - (neck.y - 0.155)) / 0.13;
        return !(z > 0 && down > 0 && Math.abs(x) < 0.027 * Math.min(1, down) ** 0.8);
      };
      const got = cut(slack.net(), inside);
      trimEdge(got, 14);
      smooth(got, 3);
      return got;
    });
    const { at } = net;
    const n = at.length / 3;
    const edge = border(net.quads, n);
    const start = Float32Array.from(at);
    const held = (i: number): boolean => {
      const [x, y] = [start[i * 3], start[i * 3 + 1]];
      return y < hem + 0.014 || (edge[i] === 1 && Math.abs(x) < 0.12 && y > neck.y - 0.17);
    };
    const on = this.under({ min: [-0.56, -0.12, -0.3], max: [0.56, neck.y + 0.12, 0.34] }, 0.006, 0.006, true);
    const l = this.time('shirt drape', () =>
      this.lay(net, ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'RightShoulder', 'RightArm', 'RightForeArm'], 16, {
        on,
        gap: 0.0045,
        stiff: 0.32,
        time: 1.5,
        held,
        even: 1,
        // Full in the back and the sleeves, long enough in the body to blouse over the belt.
        slack: (dx, dy, _dz, x, y) => {
          const arm = ramp(0.17, 0.26, Math.abs(x));
          const along = Math.abs(dx);
          if (arm > 0.5) return lerp(1.05, 1.13, along);
          return y < neck.y - 0.13 ? 1.02 + 0.07 * dy * dy : 1.015;
        },
      }),
    );
    this.belted(l, waist + 0.006, waist + 0.07);
    this.shirtLaid = l;
    this.wearing(l);
    this.ends(l, end, neck);
  }

  /** Its collar, its lace and its rolled cuffs. */
  private ends(l: Laid, end: number, neck: V3): void {
    const { net } = l;
    const linen = hex(this.look.shirt);
    const near = new Near(net.at);
    const with_ = (p: V3): Array<[string, number]> => {
      const [i] = near.to(p.x, p.y, p.z, 5);
      return i < 0 ? [['Spine2', 1]] : hungFrom(l.weights, i);
    };
    const n = net.at.length / 3;
    const at = (i: number): V3 => vec(net.at[i * 3], net.at[i * 3 + 1], net.at[i * 3 + 2]);
    const nor = facing(net.at, net.quads);
    const rings = rims(net.quads, n);
    // The neck's edge, from one side of the opening round the back to the other.
    const throat = rings.find((r) => r.every((i) => Math.abs(net.at[i * 3]) < 0.14 && net.at[i * 3 + 1] > neck.y - 0.24));
    const b = new Billet();
    if (throat) {
      const pts = evenly(throat.map(at), 0.011, true);
      const low = pts.reduce((a, p, i) => (p.y < pts[a].y ? i : a), 0);
      const ring = pts.map((_, i) => pts[(low + i) % pts.length]);
      const outAt = (p: V3): V3 => {
        const [i] = near.to(p.x, p.y, p.z, 4);
        return vec(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]);
      };
      const mid = vec(0, neck.y, neck.z + 0.004);
      const rail: Rail[] = ring.map((p, i) => {
        const t = ring[(i + 1) % ring.length].clone().sub(ring[(i + ring.length - 1) % ring.length]).normalize();
        const o = outAt(p);
        const off = t.clone().cross(o).normalize();
        // Off the edge is into the hole.
        if (off.dot(mid.clone().sub(p)) < 0) off.negate();
        return { p, n: o, off };
      });
      b.stuff = LINEN;
      binding(b, rail, 0.0095, 0.0022, true, 0.0014);
      // The collar stands from the neck's edge, all but the slit: it leans in at the back and lies open at the front.
      const top = ring.filter((p) => p.y > neck.y - 0.062);
      if (top.length > 8) {
        const base = evenly(top, 0.012, false);
        const S = (u: number, v: number): V3 => {
          const f = u * (base.length - 1);
          const i = Math.min(base.length - 2, Math.floor(f));
          const p = base[i].clone().lerp(base[i + 1], f - i);
          const away = p.clone().sub(mid).setY(0).normalize();
          const front = ramp(0.02, 0.09, p.z - mid.z);
          const tall = lerp(0.031, 0.026, front) * (1 - 0.35 * bell(u, 0, 0.05) - 0.35 * bell(u, 1, 0.05));
          return p.addScaledVector(away, 0.0025 + lerp(-0.004, 0.011, front) * v + 0.0035 * Math.sin(v * Math.PI)).setY(p.y - 0.004 + tall * v);
        };
        sheet(b, S, { thick: 0.0026, bead: [0.0016, 0.0016, 0, 0.0018], cols: 20, rows: 2, back: 'full', inner: mid, wear: () => 0 });
      }
      // A lace through three pairs of eyes, tied off and hanging.
      const slit = ring.filter((p) => p.y <= neck.y - 0.05);
      const side = (s: number, y: number): V3 => {
        const own = slit.filter((p) => p.x * s > 0);
        const p = own.reduce((a, q) => (Math.abs(q.y - y) < Math.abs(a.y - y) ? q : a), own[0] ?? ring[0]).clone();
        return p.add(vec(s * 0.0065, 0, 0.0052));
      };
      if (slit.length > 6) {
        const ys = [neck.y - 0.118, neck.y - 0.094, neck.y - 0.07];
        const path = [side(-1, ys[0]), side(1, ys[1]), side(-1, ys[2])];
        const back = [side(1, ys[0]), side(-1, ys[1]), side(1, ys[2])];
        b.stuff = STRAP;
        for (const [line, lift] of [[path, 0.0012], [back, 0.0002]] as const) {
          const long = [...line.map((p) => p.clone().add(vec(0, 0, lift))), line[2].clone().add(vec(line[2].x > 0 ? 0.004 : -0.004, -0.022, 0.006)), line[2].clone().add(vec(line[2].x > 0 ? 0.003 : -0.007, -0.062, 0.008))];
          tube(b, long, () => 0.0014, { sides: 5, steps: 20 });
        }
        for (const y of ys) for (const s of [-1, 1]) stud(b, side(s, y).add(vec(0, 0, -0.001)), vec(0, 0, 1), 0.0026);
      }
    }
    // A sleeve rolled twice: a soft band round the forearm, thicker than the sleeve and never quite even.
    b.stuff = LINEN;
    for (const s of [1, -1]) {
      const ring = rings.find((r) => r.every((i) => net.at[i * 3] * s > end * 0.7));
      if (!ring) continue;
      const pts = ring.map(at);
      const c = pts.reduce((a, p) => a.add(p), vec(0, 0, 0)).divideScalar(pts.length);
      // How far out the sleeve is, by angle, at its end and a little up it.
      const table = [0, 0.02, 0.042].map((back) => {
        const x = c.x - s * back;
        const far = new Float32Array(24);
        for (let i = 0; i < n; i++) {
          if (Math.abs(net.at[i * 3] - x) > 0.008) continue;
          const dy = net.at[i * 3 + 1] - c.y;
          const dz = net.at[i * 3 + 2] - c.z;
          const k = Math.floor(((Math.atan2(dy, dz) / TAU + 1) % 1) * 24);
          far[k] = Math.max(far[k], Math.hypot(dy, dz));
        }
        const mean = far.reduce((a, x) => a + x, 0) / Math.max(1, far.filter((x) => x > 0).length);
        return Float32Array.from(far, (_, k) => {
          let sum = 0;
          for (const d of [-2, -1, 0, 1, 2]) sum += far[(k + d + 24) % 24] || mean;
          return sum / 5;
        });
      });
      const out = (row: Float32Array, q: number): number => {
        const f = (((q % 1) + 1) % 1) * 24 - 0.5;
        const i = Math.floor(f);
        return lerp(row[(i + 24) % 24], row[(i + 25) % 24], f - i);
      };
      const S = (u: number, v: number): V3 => {
        const q = u * s;
        const f = v * 2;
        const i = Math.min(1, Math.floor(f));
        const r = lerp(out(table[i], q), out(table[i + 1], q), f - i) + 0.0032 + 0.0034 * Math.sin(Math.min(1, v * 1.08) * Math.PI) ** 0.6 + 0.0011 * Math.sin(u * TAU * 3 + v * 4 + s) + 0.0008 * Math.sin(u * TAU * 7 - v * 6);
        const skew = 0.004 * Math.sin(u * TAU + 0.7 * s);
        return vec(c.x + s * (0.006 + skew - v * 0.043), c.y + Math.sin(q * TAU) * r, c.z + Math.cos(q * TAU) * r);
      };
      sheet(b, S, { thick: 0.002, bead: [0, 0, 0.0036, 0.0026], cols: 20, rows: 4, wrap: true, lift: (u, v) => -0.0016 * bell(v, 0.52 + 0.1 * Math.sin(u * TAU + s), 0.12), back: 'full', inner: c });
    }
    const soot = this.grime(0.5);
    this.fit('shirt', b, 50, ({ p, stuff }) => (stuff === STRAP ? hex('#3a2a1e') : shade(mix(linen, hex('#5a4a3c'), soot(p) * (Math.abs(p.x) > 0.3 ? 0.4 : 0.2)), 1.03)), with_);
  }

  /** Smoke and dust, in soft patches. */
  private grime(much: number): (p: V3) => number {
    return (p) => clamp(ramp(0.05, 0.75, mottle(p.x * 11 + 3, p.y * 9, p.z * 11) * 0.6 + mottle(p.x * 31, p.y * 27 + 5, p.z * 31) * 0.4) * much * 1.6, 0, 1);
  }

  // ------------------------------------------------------------------------------------------------ the trousers

  private trousersLaid: Laid | null = null;
  trousers(bootTop: number): void {
    const { j, waist } = this;
    const hip = j('LeftUpLeg');
    const knee = j('LeftLeg');
    const low = bootTop - 0.03;
    const top = waist + 0.022;
    const box: Box = { min: [-0.27, low - 0.04, -0.25], max: [0.27, top + 0.05, 0.25] };
    const net = this.time('trousers cut', () => {
      const body = this.form(this.resting, box, 0.007, 0.012);
      const slack = body
        .map((_x, y, z, d) => {
          const leg = lerp(0.012, 0.021, ramp(hip.y + 0.05, hip.y - 0.12, y)) + 0.004 * bell(y, knee.y, 0.07) + 0.011 * bell(y, bootTop + 0.045, 0.036);
          const boot = ramp(bootTop + 0.036, bootTop + 0.004, y);
          return d - lerp(lerp(leg, 0.0055, boot), 0.004, ramp(waist - 0.06, top, y)) - (z < 0 ? 0.002 : 0) * (1 - boot);
        })
        .soften(0.012);
      // Two legs, however near they stand: parted from a little under where the body's own meet.
      let crotch = hip.y + 0.02;
      const between = (y: number): boolean => Array.from({ length: 30 }, (_, i) => body.at(0, y, -0.12 + i * 0.008)).some((d) => d < 0);
      while (crotch > hip.y - 0.2 && between(crotch)) crotch -= 0.004;
      this.log(`crotch ${crotch.toFixed(3)} (hip ${hip.y.toFixed(3)})`);
      crotch -= 0.02;
      const legs = slack.map((x, y, _z, d) => Math.max(d, Math.min(0.0085 - Math.abs(x), crotch - y)));
      const got = cut(legs.net(), (_x, y) => y > low && y < top);
      trimEdge(got, 8);
      smooth(got, 3);
      return got;
    });
    const start = Float32Array.from(net.at);
    const on = this.form(joinFaces(this.standing, this.shoes.stood), { min: [-0.34, low - 0.06, -0.3], max: [0.34, top + 0.06, 0.32] }, 0.006, 0.009);
    const l = this.time('trousers drape', () =>
      this.lay(net, ['Hips', 'Spine', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'], 14, {
        on,
        gap: 0.0035,
        stiff: 0.5,
        time: 1.4,
        cling: 0.45,
        hung: (w) => this.booted(w, start, bootTop + 0.045, bootTop + 0.11),
        held: (i) => start[i * 3 + 1] > top - 0.03 || start[i * 3 + 1] < bootTop + 0.007,
        even: 1,
        calm: (i) => start[i * 3 + 1] < bootTop + 0.055,
        // Long in the leg: it stacks over the boot and breaks at the knee.
        slack: (_dx, dy, _dz, _x, y) => 1.012 + dy * dy * (0.05 + 0.05 * bell(y, knee.y, 0.08)) * ramp(bootTop + 0.02, bootTop + 0.1, y),
      }),
    );
    this.belted(l, waist - 0.022, waist - 0.075);
    this.trousersLaid = l;
    this.wearing(l);
  }

  /** Knitted hose, from up inside the trousers to the ankle: what shows above boots cut lower than the smith's own. */
  hose(bootTop: number): void {
    const knee = this.j('LeftLeg');
    const ankle = this.j('LeftFoot');
    const [low, high] = [ankle.y + 0.004, bootTop - 0.004];
    const f = this.form(this.resting, { min: [-0.3, low - 0.05, -0.24], max: [0.3, high + 0.05, 0.24] }, 0.005, 0.008).field;
    const [ROWS, COLS] = [9, 20];
    const [at, nor, uv, tris]: [number[], number[], number[], number[]] = [[], [], [], []];
    for (const s of [1, -1])
      for (let r = 0; r <= ROWS; r++) {
        const y = lerp(high, low, r / ROWS);
        const t = clamp((y - ankle.y) / (knee.y - ankle.y), 0, 1);
        const [x, z] = [lerp(ankle.x, knee.x, t) * s, lerp(ankle.z, knee.z, t)];
        for (let c = 0; c <= COLS; c++) {
          const a = (c / COLS) * TAU;
          const [dx, dz] = [Math.sin(a), Math.cos(a)];
          // Never as far as the other leg. A little slack gathers toward the ankle.
          const d = reach(f, x, y, z, dx, 0, dz, dx * s < 0 ? Math.min(0.11, (Math.abs(x) - 0.004) / Math.abs(dx)) : 0.11) + 0.0026 + 0.0016 * ramp(high - 0.03, low, y) * mottle(dx * 2.2, y * 60, dz * 2.2);
          const p = [x + dx * d, y, z + dz * d] as const;
          if (r && c) at.length && tris.push(...((i) => [i - COLS - 2, i - 1, i - COLS - 1, i - COLS - 1, i - 1, i])(at.length / 3));
          at.push(...p);
          nor.push(...outward(f, ...p, 0.003));
          uv.push((c / COLS) * 0.3, y);
        }
      }
    const knit = shade(mix(hex(this.look.shirt), hex(this.look.trousers), 0.42), 0.86);
    const grime = this.grime(0.5);
    this.parts.push({
      slot: 'hose',
      geometry: finished(
        this.bones,
        at,
        nor,
        uv,
        tris,
        (i) => ({ stuff: WOOL, colour: shade(mix(knit, hex('#4e4034'), 0.3 * grime(vec(at[i * 3], at[i * 3 + 1], at[i * 3 + 2]))), 1 + 0.05 * mottle(at[i * 3] * 30, at[i * 3 + 1] * 30, at[i * 3 + 2] * 30)), open: 1 - 0.5 * ramp(bootTop - 0.075, bootTop - 0.025, at[i * 3 + 1]) }),
        (i) => {
          const foot = 0.5 * ramp(ankle.y + 0.05, ankle.y, at[i * 3 + 1]);
          const side = at[i * 3] > 0 ? 'Left' : 'Right';
          return [[`${side}Leg`, 1 - foot], [`${side}Foot`, foot]];
        },
      ),
    });
  }

  // ------------------------------------------------------------------------------------------------ the apron

  private apronLaid: (Laid & { cols: number; rows: number; split: number }) | null = null;
  apron(): void {
    const { j, waist } = this;
    const chest = j('Spine2').y;
    const knee = j('LeftLeg').y;
    const top = chest - 0.005;
    const hem = knee + 0.085;
    const fork = j('LeftUpLeg').y - 0.075;
    const step = 0.0115;
    const half = 17;
    const rows = Math.round((top - hem) / step) + 1;
    const wide = (y: number): number => lerp(lerp(lerp(0.092, 0.108, ramp(top, top - 0.05, y)), 0.158, ramp(top - 0.05, waist + 0.015, y)), lerp(0.205, 0.222, ramp(waist - 0.05, hem, y)), ramp(waist + 0.02, waist - 0.07, y));
    const box: Box = { min: [-0.4, hem - 0.05, -0.32], max: [0.4, top + 0.08, 0.36] };
    // Where it starts: round the front of the clothes, standing, with the hollows it would span closed.
    const wideOn = this.time('apron on', () => this.under(box, 0.008, 0.05, true).soften(0.012));
    const at: number[] = [];
    const id: number[][] = [];
    const pattern: number[] = [];
    const left: number[] = [];
    let split = rows;
    // It's cut away between the legs, round at the top, as a farrier's is: two halves of a plain slit fold over each other
    // as soon as the legs part.
    const apex = lerp(top, hem, Math.ceil(((top - fork) / (top - hem)) * (rows - 1) - 1) / (rows - 1));
    const gone = (y: number): number => (apex - y < 0.024 ? Math.sqrt(0.024 ** 2 - (0.024 - (apex - y)) ** 2) : lerp(0.024, 0.036, (apex - y) / (apex - hem)));
    for (let r = 0; r < rows; r++) {
      const y = lerp(top, hem, r / (rows - 1));
      const zc = -0.03;
      const N = 48;
      const line: V3[] = [];
      for (let i = 0; i <= N; i++) {
        const a = lerp(-1.95, 1.95, i / N);
        const [dx, dz] = [Math.sin(a), Math.cos(a)];
        const d = reach(wideOn.field, 0, y, zc, dx, 0, dz, 0.34);
        line.push(vec(dx * (d + 0.006), y, zc + dz * (d + 0.006)));
      }
      const run = [0];
      for (let i = 1; i <= N; i++) run.push(run[i - 1] + line[i].distanceTo(line[i - 1]));
      const zero = run[N / 2];
      const place = (s: number): V3 => {
        const want = clamp(zero + s, 0, run[N]);
        let k = 0;
        while (k < N - 1 && run[k + 1] < want) k++;
        return line[k].clone().lerp(line[k + 1], (want - run[k]) / (run[k + 1] - run[k] || 1));
      };
      const parted = y < fork;
      if (parted && split === rows) split = r;
      const row: number[] = [];
      const cols = parted ? [...Array.from({ length: half + 1 }, (_, i) => i - half), ...Array.from({ length: half + 1 }, (_, i) => i)] : Array.from({ length: 2 * half + 1 }, (_, i) => i - half);
      cols.forEach((c, i) => {
        const side = parted ? (i <= half ? -1 : 1) : Math.sign(c);
        // The corners of the hem are cut round.
        const f = Math.abs(c) / half;
        const lift = 0.05 * ramp(0.8, 1, r / (rows - 1)) * Math.max(0, f - 0.72) ** 2 * 12;
        const s = parted ? side * lerp(gone(y), wide(y), f) : (c / half) * wide(y);
        const p = place(s);
        row.push(at.length / 3);
        at.push(p.x, p.y + lift, p.z);
        pattern.push(s, y + lift, 0);
        left.push(side);
      });
      id.push(row);
    }
    const quads: number[] = [];
    for (let r = 0; r + 1 < rows; r++) {
      const [a, b] = [id[r], id[r + 1]];
      for (let c = 0; c < 2 * half; c++) {
        // The first row under the fork has two middles: the right half goes to its own.
        const low = (k: number, right: boolean): number => (b.length > 2 * half + 1 ? b[right ? k + 1 : k] : b[k]);
        const up = (k: number, right: boolean): number => (a.length > 2 * half + 1 ? a[right ? k + 1 : k] : a[k]);
        const right = c >= half;
        quads.push(low(c, right), low(c + 1, right), up(c + 1, right), up(c, right));
      }
    }
    const net: Net = { at: Float32Array.from(at), quads: Uint32Array.from(quads) };
    const n = net.at.length / 3;
    // What its threads measure is the pattern, cut flat.
    const flat: Net = { at: Float32Array.from(pattern), quads: net.quads };
    const on = this.under(box, 0.006, 0.006, true);
    const stood = this.time('apron drape', () =>
      drape({
        net: flat,
        from: net.at,
        slack: () => 1.004,
        held: (i) => Math.abs(pattern[i * 3 + 1] - waist) < 0.012 || (i < 2 * half + 1 && Math.abs(i - half) > half - 2),
        on,
        gap: 0.009,
        stiff: 0.86,
        time: 1.3,
        cling: 0.3,
      }),
    );
    smooth({ at: stood, quads: net.quads }, 2);
    // The bib goes with the chest; under the belt each half of the skirt goes with its own leg.
    const bones = ['Hips', 'Spine', 'Spine1', 'Spine2', 'LeftUpLeg', 'RightUpLeg'];
    const trunk = weighNet(this.skin, { at: stood, quads: net.quads }, bones.slice(0, 4), 12);
    const legs = this.trousersLaid!;
    const cloth = new Near(legs.stood);
    const [hips, mineL, mineR] = ['Hips', 'LeftUpLeg', 'RightUpLeg'].map((b) => legs.weights.bones.indexOf(b));
    const per = legs.weights.bones.length;
    let w = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const y = pattern[i * 3 + 1];
      const bib = ramp(waist - 0.006, waist + 0.05, y);
      for (let k = 0; k < 4; k++) w[i * 6 + k] = trunk.w[i * 4 + k] * bib;
      // Under the belt it goes as the cloth under it does, each half as its own leg.
      const x = y < fork ? left[i] * Math.max(stood[i * 3] * left[i], 0.035) : stood[i * 3];
      const [at_] = cloth.to(x, stood[i * 3 + 1], stood[i * 3 + 2], 4);
      let l = at_ < 0 ? 0 : legs.weights.w[at_ * per + mineL];
      let r = at_ < 0 ? 0 : legs.weights.w[at_ * per + mineR];
      const h = at_ < 0 ? 1 : legs.weights.w[at_ * per + hips];
      const all = l + r + h || 1;
      l /= all;
      r /= all;
      w[i * 6] += (1 - bib) * (1 - l - r);
      w[i * 6 + 4] = (1 - bib) * l;
      w[i * 6 + 5] = (1 - bib) * r;
    }
    const [near_, ids_] = joined(net);
    // Thick leather goes over the bend of a thigh in one long curve, where the cloth under it creases.
    const bend = (y: number): number => ramp(fork - 0.12, fork - 0.05, y) * ramp(waist - 0.012, waist - 0.05, y);
    for (let round = 0; round < 6 + 20; round++) {
      const was = w;
      w = was.slice();
      for (let i = 0; i < n; i++) {
        const by = round < 6 ? 0.5 : 0.5 * bend(pattern[i * 3 + 1]);
        if (by <= 0) continue;
        const c = near_[i + 1] - near_[i];
        for (let k = 0; k < 6; k++) {
          let sum = 0;
          for (let e = near_[i]; e < near_[i + 1]; e++) sum += was[ids_[e] * 6 + k];
          w[i * 6 + k] = lerp(was[i * 6 + k], sum / c, by);
        }
      }
    }
    const weights = strongest({ bones, w });
    const l = { net: { at: moved(stood, blend(weights, this.moves, n), true), quads: net.quads }, weights, stood, cols: 2 * half + 1, rows, split };
    this.apronLaid = l;
    this.wearing(l);
    this.apronSewn(l, id, half, split, flat.at);
  }

  private apronSewn(l: Laid, id: number[][], half: number, split: number, pattern: Float32Array): void {
    const { waist } = this;
    const { at, quads } = l.net;
    const n = at.length / 3;
    const nor = facing(at, quads);
    const hide = hex(this.look.apron);
    const thick = 0.0032;
    const p3 = (i: number, off = 0): V3 => vec(at[i * 3] + nor[i * 3] * off, at[i * 3 + 1] + nor[i * 3 + 1] * off, at[i * 3 + 2] + nor[i * 3 + 2] * off);
    const grime = this.grime(0.7);
    const seam = border(quads, n);
    const leather = (p: V3, i: number): RGB => {
      const [s, y] = [pattern[i * 3], pattern[i * 3 + 1]];
      // Rubbed pale where work leans on it, burnt in spots, dark at the hem and the edges.
      const rub = bell(s, 0.015, 0.09) * (bell(y, waist + 0.1, 0.09) * 0.7 + bell(y, waist - 0.18, 0.11) * 0.55);
      const burn = ramp(0.52, 0.75, mottle(s * 46 + 7, y * 46, 2.5));
      let c = mix(hide, hex('#a5794f'), rub * (0.55 + 0.45 * mottle(s * 60, y * 22, 0.4)));
      c = mix(c, hex('#1d1510'), burn * 0.55 + grime(p) * 0.3 + 0.35 * ramp(-0.28, -0.42, y));
      return shade(c, 1 + 0.07 * mottle(s * 24, y * 24, 5.1));
    };
    // Front and back, and no wall between them: its edges are bound. They're the same faces, 3 mm apart, so neither comes
    // through the other where it bends.
    const attrs = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) attrs.set([nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], seam[i]], i * 4);
    const thin = this.tools.thin(Uint32Array.from(halves(quads)), at, attrs, 4, [0.4, 0.4, 0.4, 0.2], 1900, 0.005);
    for (const back of [false, true]) {
      const slotOf = (t: number): Slot => ((pattern[thin[t] * 3 + 1] + pattern[thin[t + 1] * 3 + 1] + pattern[thin[t + 2] * 3 + 1]) / 3 > waist ? 'bib' : 'skirt');
      for (const slot of ['bib', 'skirt'] as const) {
        const src: number[] = [];
        const of = new Map<number, number>();
        const out: number[] = [];
        for (let t = 0; t < thin.length; t += 3) {
          if (slotOf(t) !== slot) continue;
          const c = [0, 1, 2].map((k) => {
            const v = thin[t + k];
            let i = of.get(v);
            if (i === undefined) (of.set(v, (i = src.length)), src.push(v));
            return i;
          });
          out.push(...(back ? [c[0], c[2], c[1]] : c));
        }
        const s = back ? -1 : 1;
        const P = src.map((v) => p3(v, back ? 0 : thick));
        this.parts.push({
          slot,
          geometry: finished(
            this.bones,
            P.flatMap((p) => [p.x, p.y, p.z]),
            src.flatMap((v) => [nor[v * 3] * s, nor[v * 3 + 1] * s, nor[v * 3 + 2] * s]),
            src.flatMap((v) => [pattern[v * 3], pattern[v * 3 + 1]]),
            out,
            (i) => ({ stuff: HIDE, rough: back ? 1 : undefined, open: back ? 0.42 : 1 - 0.3 * bell(pattern[src[i] * 3 + 1], waist, 0.035), colour: back ? shade(hide, 0.75) : leather(P[i], src[i]) }),
            (i) => hungFrom(l.weights, src[i]),
          ),
        });
        this.log(`  ${slot}: ${out.length / 3} faces, ${src.length} points${back ? ' (inside)' : ''}`);
      }
    }
    // The binding, folded over its edge: up one side, over the top, down the other, and round each half of the skirt.
    const rows = id.length;
    const last = (r: number): number => id[r].length - 1;
    const around: number[] = [];
    for (let r = rows - 1; r >= 0; r--) around.push(id[r][0]);
    for (let c = 1; c <= last(0); c++) around.push(id[0][c]);
    for (let r = 1; r < rows; r++) around.push(id[r][last(r)]);
    if (split < rows) {
      for (let c = last(rows - 1) - 1; c > half; c--) around.push(id[rows - 1][c]);
      for (let r = rows - 2; r >= split; r--) around.push(id[r][half + 1]);
      around.push(id[split - 1][half]);
      for (let r = split; r < rows; r++) around.push(id[r][half]);
      for (let c = half - 1; c > 0; c--) around.push(id[rows - 1][c]);
    }
    const near = new Near(at);
    const [start, ids] = joined({ at, quads });
    const rail: Rail[] = around.map((i, k) => {
      const t = p3(around[(k + 1) % around.length]).sub(p3(around[(k + around.length - 1) % around.length])).normalize();
      const o = vec(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]);
      const off = t.clone().cross(o).normalize();
      const inward = vec(0, 0, 0);
      for (let e = start[i]; e < start[i + 1]; e++) inward.add(p3(ids[e]).sub(p3(i)));
      if (off.dot(inward) > 0) off.negate();
      return { p: p3(i), n: o, off };
    });
    const parts: Record<'bib' | 'skirt', Billet> = { bib: new Billet(), skirt: new Billet() };
    const edges: Record<'bib' | 'skirt', number[]> = { bib: [], skirt: [] };
    // One binding for the bib and one for the skirt, each a run along its own side of the belt.
    let from = 0;
    const slotAt = (k: number): 'bib' | 'skirt' => (pattern[around[k % around.length] * 3 + 1] > waist ? 'bib' : 'skirt');
    for (let k = 1; k <= rail.length; k++) {
      if (k < rail.length && slotAt(k) === slotAt(from)) continue;
      const b = parts[slotAt(from)];
      b.stuff = STRAP;
      const run = rail.slice(from, Math.min(rail.length, k + 1));
      if (k >= rail.length) run.push(rail[0]);
      if (run.length > 2) {
        binding(b, run, 0.0105, thick, false, 0.0013);
        // Five points across it at each place along the edge.
        for (const i of [...around.slice(from, Math.min(around.length, k + 1)), ...(k >= rail.length ? [around[0]] : [])]) edges[slotAt(from)].push(i, i, i, i, i);
      }
      from = k;
    }
    // The neck strap: from a stud at each corner of the bib, over the shoulders, round behind the neck.
    const neck = this.j('Neck');
    const rest = this.under({ min: [-0.26, waist, -0.26], max: [0.26, neck.y + 0.13, 0.26] }, 0.006, 0.012, false);
    const on = (x: number, y: number, z: number): V3 => {
      const c = vec(0, Math.min(y, neck.y - 0.06), neck.z + 0.01);
      const d = vec(x, y, z).sub(c);
      const far = d.length() + 0.09;
      d.normalize();
      return c.addScaledVector(d, reach(rest.field, c.x, c.y, c.z, d.x, d.y, d.z, far) + 0.002);
    };
    const corner = p3(id[0][2], thick);
    const half_ = [vec(-corner.x, corner.y - 0.012, corner.z), on(0.094, neck.y - 0.1, 0.11), on(0.092, neck.y - 0.035, 0.065), on(0.09, neck.y + 0.01, 0.01), on(0.078, neck.y + 0.012, -0.07), on(0.045, neck.y + 0.002, -0.13), on(0, neck.y - 0.004, -0.15)];
    const strap = [...half_, ...half_.slice(0, -1).reverse().map((p) => vec(-p.x, p.y, p.z))];
    const path = new THREE.CatmullRomCurve3(strap, false, 'centripetal').getSpacedPoints(46).map((p, i, a) => {
      if (i < 2 || i > a.length - 3) return p;
      const q = on(p.x, p.y, p.z);
      return q;
    });
    for (let r = 0; r < 3; r++) for (let i = 1; i + 1 < path.length; i++) path[i].lerp(path[i - 1].clone().add(path[i + 1]).multiplyScalar(0.5), 0.5);
    const outs = path.map((p) => vec(...outward(rest.field, p.x, p.y, p.z, 0.006)));
    const shirt = this.shirtLaid!;
    const cloth = new Near(shirt.net.at);
    const strapped = new Billet();
    strapped.stuff = STRAP;
    ribbon(strapped, path, outs, 0.021, 0.0032);
    strapped.stuff = BRASS;
    for (const s of [0, path.length - 1]) {
      const inn = path[s].clone().lerp(path[s === 0 ? 1 : s - 1], 0.35);
      stud(strapped, inn.addScaledVector(outs[s === 0 ? 1 : s - 1], 0.003), outs[s === 0 ? 1 : s - 1], 0.0058);
    }
    const brown = shade(hide, 0.62);
    const brass = hex('#a98545');
    this.fit('bib', strapped, 40, ({ stuff, p }) => (stuff === BRASS ? brass : shade(brown, 1 + 0.12 * mottle(p.x * 40, p.y * 40, p.z * 40))), (p) => {
      const [i, d] = cloth.to(p.x, p.y, p.z, 4);
      const [a, e] = near.to(p.x, p.y, p.z, 4);
      return a >= 0 && e < d + 0.004 ? hungFrom(l.weights, a) : i >= 0 ? hungFrom(shirt.weights, i) : [['Spine2', 1]];
    });
    for (const slot of ['bib', 'skirt'] as const) this.fit(slot, parts[slot], 40, ({ p }) => shade(brown, 1 + 0.14 * mottle(p.x * 50, p.y * 50, p.z * 50)), (_p, i) => hungFrom(l.weights, edges[slot][i]));
  }

  // ------------------------------------------------------------------------------------------------ the belt

  belt(): void {
    const { waist } = this;
    const [legs, , front] = this.worn;
    const on = this.form(joinFaces(this.resting, legs.rest, front.rest), { min: [-0.26, waist - 0.12, -0.28], max: [0.26, waist + 0.12, 0.3] }, 0.005, 0.016);
    const zc = -0.025;
    const N = 48;
    const level = (y: number): Float32Array => {
      let r = Float32Array.from({ length: N }, (_, i) => {
        const a = (i / N) * TAU;
        return reach(on.field, 0, y, zc, Math.sin(a), 0, Math.cos(a), 0.25);
      });
      // Pulled tight, a strap spans every hollow.
      for (let k = 0; k < 8; k++) r = r.map((x, i) => Math.max(x, ((r[(i + 1) % N] + r[(i + N - 1) % N]) / 2) * Math.cos(TAU / N) + 0.00002));
      return r;
    };
    const [mid, up, low] = [level(waist), level(waist + 0.016), level(waist - 0.016)];
    const both = mid.map((x, i) => Math.max(x, up[i] * 0.985, low[i] * 0.985));
    // The shirt is pulled in under it, and ends there: its tail showed below the belt when the back bent.
    const tail = this.shirtLaid!.net.at;
    for (let i = 0; i < tail.length; i += 3) {
      const under = ramp(waist + 0.042, waist + 0.02, tail[i + 1]);
      if (under <= 0) continue;
      const [x, z] = [tail[i], tail[i + 2] - zc];
      const f = ((Math.atan2(x, z) / TAU + 1) % 1) * N;
      const k = Math.floor(f);
      const r = Math.hypot(x, z);
      const s = lerp(1, Math.min(1, (lerp(both[k % N], both[(k + 1) % N], f - k) - 0.0035) / r), under);
      tail[i] = x * s;
      tail[i + 2] = zc + z * s;
      tail[i + 1] = Math.max(tail[i + 1], waist - 0.011);
    }
    const S = (u: number, v: number): V3 => {
      const f = (((u % 1) + 1) % 1) * N;
      const i = Math.floor(f);
      const r = lerp(both[i % N], both[(i + 1) % N], f - i) + 0.0026;
      const a = u * TAU;
      return vec(Math.sin(a) * r, waist + lerp(-0.021, 0.021, v), zc + Math.cos(a) * r);
    };
    const b = new Billet();
    b.stuff = STRAP;
    sheet(b, S, { thick: 0.0042, bead: [0, 0, 0.0014, 0.0014], cols: 40, rows: 2, wrap: true, back: 'none', inner: vec(0, waist, zc) });
    // Its end, through the keeper and hanging a little.
    const at = (deg: number, y = 0, off = 0): V3 => {
      const p = S(deg / 360, 0.5 + y / 0.042);
      return p.addScaledVector(p.clone().sub(vec(0, p.y, zc)).normalize(), off);
    };
    const outAt = (deg: number): V3 => vec(Math.sin((deg / 360) * TAU), 0, Math.cos((deg / 360) * TAU));
    const tongue = [4, 10, 17, 24, 31, 37].map((d, i) => at(d, i > 3 ? -(i - 3) * 0.004 : 0, 0.0045));
    ribbon(b, tongue, [4, 10, 17, 24, 31, 37].map(outAt), 0.034, 0.0036);
    const keep = [-0.026, -0.013, 0, 0.013, 0.026].map((y) => at(20, y, 0.0092 - Math.abs(y) * 0.12));
    ribbon(b, keep, keep.map(() => outAt(20)), 0.011, 0.0022);
    b.stuff = BRASS;
    buckle(b, at(0, 0, 0.0052), vec(1, 0, 0), vec(0, 0, 1), 0.044, 0.05, 0.0032);
    const dark = hex(this.look.belt);
    const brass = hex('#b08a48');
    // A pouch on the right hip, its flap held by a stud.
    const hipAt = at(-68, 0, 0.026);
    const o = outAt(-68);
    const t = vec(o.z, 0, -o.x);
    const inBag = (x: number, y: number, z: number): [number, number, number] => {
      const q = vec(x, y, z).sub(hipAt);
      return [q.dot(t), q.y + 0.047, q.dot(o)];
    };
    const bag: Field = (x, y, z) => {
      const [a, h, d] = inBag(x, y, z);
      const sag = 1 + 0.16 * ramp(0.03, -0.045, h);
      const body = block(a / sag, h, d + 0.002, 0.043, 0.05, 0.019, 3.4);
      const flap = Math.max(block(a, h - 0.004, d + 0.0005, 0.0455, 0.05, 0.0228, 3.6), -(h + 0.004 + 0.012 * Math.min(1, (a / 0.045) ** 2)));
      return join(body, flap, 0.003);
    };
    const bagNet = new Solid([hipAt.x - 0.075, hipAt.y - 0.12, hipAt.z - 0.075], 0.0034, [45, 42, 45]).map((x, y, z) => bag(x, y, z)).net();
    smooth(bagNet, 2);
    const nn = facing(bagNet.at, bagNet.quads);
    const thin = this.tools.thin(Uint32Array.from(halves(bagNet.quads)), bagNet.at, nn, 3, [0.5, 0.5, 0.5], 620, 0.02);
    const of = new Map<number, number>();
    b.stuff = HIDE;
    const give = (v: number): number => {
      let i = of.get(v);
      if (i === undefined) {
        const [a, h, d] = inBag(bagNet.at[v * 3], bagNet.at[v * 3 + 1], bagNet.at[v * 3 + 2]);
        of.set(v, (i = b.point(bagNet.at[v * 3], bagNet.at[v * 3 + 1], bagNet.at[v * 3 + 2], a + d, h, 0)));
      }
      return i;
    };
    for (let k = 0; k < thin.length; k += 3) b.tri(give(thin[k]), give(thin[k + 1]), give(thin[k + 2]));
    b.stuff = BRASS;
    stud(b, hipAt.clone().addScaledVector(o, 0.0205).add(vec(0, -0.044, 0)), o, 0.0055);
    this.fit(
      'belt',
      b,
      44,
      ({ p, stuff, n }) => (stuff === BRASS ? brass : stuff === HIDE ? shade(mix(hex('#6b4a31'), hex('#33241a'), 0.35 + 0.35 * mottle(p.x * 30, p.y * 30, p.z * 30) - 0.2 * n.y), 1) : shade(dark, 1.15 + 0.12 * mottle(p.x * 40, p.y * 40, p.z * 40))),
      () => [['Hips', 1]],
    );
  }

  // ------------------------------------------------------------------------------------------------ bare arms and hands

  arms(): void {
    const { flesh, bones } = this;
    const elbow = this.j('LeftForeArm').x;
    const wrist = this.j('LeftHand');
    const skinTone = hex(this.look.skin);
    for (const s of [1, -1]) {
      const side = s > 0 ? 'Left' : 'Right';
      const chain = bones.filter((b) => b.startsWith(side) && /Arm|Hand/.test(b));
      const mine = new Set(chain.map((b) => bones.indexOf(b)));
      const from = elbow - 0.15;
      const far = 1.0;
      const box: Box = { min: s > 0 ? [from - 0.02, wrist.y - 0.115, wrist.z - 0.13] : [-far, wrist.y - 0.115, wrist.z - 0.13], max: s > 0 ? [far, wrist.y + 0.085, wrist.z + 0.13] : [-from + 0.02, wrist.y + 0.085, wrist.z + 0.13] };
      const tris = facesOf(flesh.at, flesh.tris, (c) => mine.has(flesh.main[c]));
      const net = this.time(`${side} arm`, () => {
        const f = this.form(tris, box, 0.0021, 0.0019);
        // The joints' rings pressed flat into flesh; fingers less than the arm, so they stay fingers.
        const soft = f.soften(0.0042);
        const softer = f.soften(0.012);
        const blendIn = f.map((x, y, z) => {
          const k = ramp(wrist.x + 0.03, wrist.x - 0.05, Math.abs(x));
          return lerp(soft.at(x, y, z) - 0.0003, softer.at(x, y, z) - 0.001, k);
        });
        const got = cut(blendIn.net(), (x) => Math.abs(x) > from);
        trimEdge(got, 4);
        smooth(got, 3);
        return got;
      });
      const n = net.at.length / 3;
      const weights = weighNet(this.skin, net, chain, 3);
      const nor = facing(net.at, net.quads);
      const tips = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].flatMap((f) => {
        const a = this.skin.boneIndex(`${side}Hand${f}3`);
        const b = this.skin.boneIndex(`${side}Hand${f}4`);
        if (a < 0) return [];
        const p = this.j(`${side}Hand${f}3`);
        const q = b >= 0 ? this.j(`${side}Hand${f}4`) : p.clone().add(vec(s * 0.024, 0, 0));
        return [{ f, p, q }];
      });
      // Knuckles and fingertips redder, veins on the back of the hand, a nail on each finger.
      const nail = (p: V3, m: V3): number => {
        for (const { f, p: a, q } of tips) {
          const t = q.clone().sub(a);
          const long = t.length() || 1;
          t.divideScalar(long);
          const d = p.clone().sub(a);
          const along = d.dot(t);
          if (along < long * 0.25 || along > long * 1.35) continue;
          const up = f === 'Thumb' ? vec(0, 0.55, 0.83) : vec(0, 1, 0);
          up.addScaledVector(t, -up.dot(t)).normalize();
          const across = Math.abs(d.clone().addScaledVector(t, -along).dot(t.clone().cross(up)));
          if (across > 0.0062 || m.dot(up) < 0.72) continue;
          const e = ramp(0.0062, 0.005, across) * ramp(long * 0.42, long * 0.56, along) * ramp(long * 1.3, long * 1.12, along);
          if (e > 0) return e;
        }
        return 0;
      };
      const l: Laid = { net, weights, stood: net.at };
      const shut = new Float32Array(n).fill(1);
      const [start, ids] = joined(net);
      for (let i = 0; i < n; i++) {
        let d = 0;
        for (let e = start[i]; e < start[i + 1]; e++) d += (net.at[ids[e] * 3] - net.at[i * 3]) * nor[i * 3] + (net.at[ids[e] * 3 + 1] - net.at[i * 3 + 1]) * nor[i * 3 + 1] + (net.at[ids[e] * 3 + 2] - net.at[i * 3 + 2]) * nor[i * 3 + 2];
        shut[i] = clamp(1 - (d / Math.max(1, start[i + 1] - start[i])) * 900, 0.45, 1);
      }
      const joints = tips.flatMap(({ f }) => [1, 2, 3].map((k) => `${side}Hand${f}${k}`).filter((b) => this.skin.boneIndex(b) >= 0).map((b) => this.j(b)));
      const red = hex('#a34a38');
      const colour = ({ p, n: m }: Spot): RGB => {
        const near = joints.reduce((a, q) => Math.min(a, q.distanceTo(p)), 1);
        const hand = ramp(wrist.x - 0.02, wrist.x + 0.03, Math.abs(p.x));
        const flush = hand * (0.1 + 0.16 * ramp(0.016, 0.008, near) * clamp(m.y + 0.4, 0, 1)) + 0.05 * (1 - hand);
        let c = mix(skinTone, red, flush);
        const soot = this.grime(0.8)(p) * lerp(0.12, 0.3, hand);
        c = mix(c, hex('#3a2a20'), soot);
        c = shade(c, 1 + 0.05 * mottle(p.x * 45, p.y * 45, p.z * 45) - 0.05 * clamp(-m.y, 0, 1));
        return mix(c, hex('#e2b8a0'), nail(p, m) * 0.6);
      };
      const cutAt = wrist.x - 0.012;
      const turn = (x: number, y: number, z: number): [number, number] => [(Math.atan2(y - wrist.y, z - wrist.z) / TAU + 1) % 1, x];
      const whole = this.parts.length;
      this.sew('hands', l, 5200, shut, turn, () => 0, 0.2, colour, SKIN);
      const made = this.parts.splice(whole, 1)[0].geometry;
      // Nails shine a little.
      const P = made.attributes.position;
      const M = made.attributes.normal;
      const K = made.attributes.gearKind as THREE.BufferAttribute;
      for (let i = 0; i < P.count; i++) {
        const e = nail(vec(P.getX(i), P.getY(i), P.getZ(i)), vec(M.getX(i), M.getY(i), M.getZ(i)));
        if (e > 0.4) (K.array as Uint8Array)[i * 4 + 2] = byte(STUFFS[NAIL].rough);
      }
      // One skin, drawn as three: a gauntlet takes the hand's place and the wrist's, a sleeve of mail the forearm's. The
      // sleeve stops short of the wrist and a gauntlet's cuff reaches well up the arm, so the wrist goes with the hand.
      const ix = made.index!.array;
      const lists: Record<'hands' | 'wrists' | 'forearms', number[]> = { hands: [], wrists: [], forearms: [] };
      for (let t = 0; t < ix.length; t += 3) {
        const x = (Math.abs(P.getX(ix[t])) + Math.abs(P.getX(ix[t + 1])) + Math.abs(P.getX(ix[t + 2]))) / 3;
        lists[x > cutAt ? 'hands' : x > cutAt - WRIST ? 'wrists' : 'forearms'].push(ix[t], ix[t + 1], ix[t + 2]);
      }
      for (const slot of ['hands', 'wrists', 'forearms'] as const) this.parts.push({ slot, geometry: only(made, lists[slot]) });
    }
  }

  /**
   * The skin round the neck, down inside the shirt, and the chest where it's open. `neckSkin` is the head's own neck as a
   * form, which this runs up into, and `hang` how that bends.
   */
  throat(neckSkin: Field, bottom: number, hang: (p: V3) => Array<[string, number]>, like: (p: V3) => { colour: RGB; open: number; near: number; n: V3 }): void {
    const neck = this.j('Neck');
    const box: Box = { min: [-0.2, neck.y - 0.24, -0.24], max: [0.2, neck.y + 0.12, 0.22] };
    const cell = 0.0055;
    const body = this.form(this.resting, box, cell, 0.014).soften(0.012);
    const { wide, fore, aft } = this.neckline;
    const away = (x: number, z: number): number => {
      const dz = z - neck.z - 0.012;
      return Math.hypot(x / wide, dz / (dz > 0 ? fore : aft));
    };
    // The mannequin's own neck is cut away and the smith's put in its place, the shoulders running up into it.
    const whole = body.map((x, y, z, d) => {
      const own = neckSkin(x, y, z);
      const rest = press(d + 0.0025 + 0.017 * ramp(0.92, 1.36, away(x, z)), Math.max(own - 0.011, bottom - 0.004 - y), 0.01);
      // It slips in under the neck's own skin just above where that ends.
      return join(rest, own + 0.0004 + 0.4 * Math.max(0, y - bottom - 0.005), 0.02);
    });
    const got = cut(whole.net(), (x, y, z) => {
      if (y > bottom + 0.004 && neckSkin(x, y, z) < -0.004) return false;
      if (y > bottom + 0.07) return false;
      const dz = z - neck.z - 0.012;
      return away(x, z) < 1.36 || (dz > 0 && y < neck.y - 0.03 && Math.abs(x) < 0.05 && y > neck.y - 0.19);
    });
    smooth(got, 12);
    const n = got.at.length / 3;
    const w = new Float32Array(n * 3);
    const bones = ['Head', 'Neck', 'Spine2'];
    for (let i = 0; i < n; i++) for (const [b, x] of hang(vec(got.at[i * 3], got.at[i * 3 + 1], got.at[i * 3 + 2]))) w[i * 3 + bones.indexOf(b)] = x;
    const l: Laid = { net: got, weights: { bones, w }, stood: got.at };
    // Dim down inside the collar.
    const shut = Float32Array.from({ length: n }, (_, i) => {
      const dz = got.at[i * 3 + 2] - neck.z - 0.012;
      const out = Math.sqrt((got.at[i * 3] / wide) ** 2 + (dz / (dz > 0 ? fore : aft)) ** 2);
      const o = 1 - 0.5 * ramp(0.72, 1.05, out) * (dz > 0.03 ? ramp(0.02, 0.06, Math.abs(got.at[i * 3])) : 1);
      const l = like(vec(got.at[i * 3], got.at[i * 3 + 1], got.at[i * 3 + 2]));
      return lerp(l.open, o, ramp(0.004, 0.045, l.near));
    });
    this.sew('chest', l, 760, shut, (x, y) => [(x + 0.5) % 1, y], () => 0, 1, ({ p }) => like(p).colour, SKIN, undefined, (i, nor) => {
      // Shaded as the neck is where it meets it.
      const l = like(vec(got.at[i * 3], got.at[i * 3 + 1], got.at[i * 3 + 2]));
      vec(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]).lerp(l.n, ramp(0.02, 0.005, l.near)).normalize().toArray(nor, i * 3);
    });
  }

  /** Cut, coloured and thinned, once everything that lies over them is on. */
  finish(): void {
    const { j } = this;
    const all = this.time('all worn', () => this.under({ min: [-0.56, -0.95, -0.34], max: [0.56, 0.75, 0.38] }, 0.008, 0.008, true)).field;
    const shirt = this.shirtLaid!;
    const apron = this.apronLaid!;
    const linen = hex(this.look.shirt);
    const wool = hex(this.look.trousers);
    const grime = this.grime(0.55);
    // Under the bib nobody will ever see the shirt.
    const bib = new Near(apron.net.at);
    const rim = border(apron.net.quads, apron.net.at.length / 3);
    // How many cells in from its edge each place on the apron is.
    const deep = new Uint8Array(rim.length);
    const [start, ids] = joined(apron.net);
    let ring = rim;
    for (let r = 0; r < 5; r++) {
      ring.forEach((x, i) => (deep[i] += x ? 0 : 1));
      const next = Uint8Array.from(ring);
      for (let i = 0; i < ring.length; i++) if (ring[i]) for (let e = start[i]; e < start[i + 1]; e++) next[ids[e]] = 1;
      ring = next;
    }
    const armY = j('LeftArm').y;
    const armZ = j('LeftArm').z;
    const edgeOf = 0.19;
    this.time('shirt sewn', () =>
      this.sew(
        'shirt',
        shirt,
        5200,
        this.folds(shirt, all),
        (x, y, z, of) => (of === 0 ? [(Math.atan2(x, z + 0.03) / TAU + 1) % 1, y] : [(Math.atan2(y - armY, z - armZ) / TAU + 1) % 1, x]),
        (x, y) => (Math.abs(x) > edgeOf && y > 0.3 ? Math.sign(x) : 0),
        0.6,
        ({ p, n, open: o }) => {
          const cuff = ramp(0.3, 0.42, Math.abs(p.x));
          let c = mix(linen, hex('#4e4034'), grime(p) * lerp(0.16, 0.42, cuff) + 0.1 * (1 - o));
          // Washed thin over the shoulders, where the sun gets it.
          c = mix(c, hex('#e0d3ba'), 0.22 * clamp(n.y, 0, 1));
          return shade(c, 1 + 0.045 * mottle(p.x * 18, p.y * 18, p.z * 18));
        },
        LINEN,
        (i) => {
          const [k, d] = bib.to(shirt.net.at[i * 3], shirt.net.at[i * 3 + 1], shirt.net.at[i * 3 + 2], 1);
          return k >= 0 && d < 0.024 && deep[k] > 3;
        },
      ),
    );
    const trousers = this.trousersLaid!;
    const face = facing(trousers.net.at, trousers.net.quads);
    // Under the apron they lie closer to the leg, and over the bend of the thigh they go as the leather does: cloth that
    // creased its own way there came out through it.
    const [T, A] = [trousers.weights, apron.weights];
    const [per, own] = [T.bones.length, T.bones.map((b) => A.bones.indexOf(b))];
    const spine = T.bones.indexOf('Spine');
    const thigh = j('LeftUpLeg').y;
    const m = trousers.net.at.length / 3;
    const goes = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      const y = trousers.net.at[i * 3 + 1];
      const [k, d] = bib.to(trousers.net.at[i * 3], y, trousers.net.at[i * 3 + 2], 2);
      if (k < 0 || d > 0.03) continue;
      goes[i] = ramp(thigh - 0.22, thigh - 0.15, y);
      for (let b = 0; b < per; b++) {
        let as = own[b] < 0 ? 0 : A.w[k * A.bones.length + own[b]];
        if (b === spine) for (const up of ['Spine1', 'Spine2']) as += A.w[k * A.bones.length + A.bones.indexOf(up)];
        T.w[i * per + b] = lerp(T.w[i * per + b], as, goes[i]);
      }
      for (let c = 0; c < 3; c++) trousers.net.at[i * 3 + c] -= face[i * 3 + c] * 0.0032 * deep[k];
    }
    const [from, to] = joined(trousers.net);
    for (let round = 0; round < 8; round++) {
      const was = Float32Array.from(T.w);
      for (let i = 0; i < m; i++) {
        let much = goes[i];
        for (let e = from[i]; e < from[i + 1]; e++) much = Math.max(much, goes[to[e]]);
        if (much <= 0) continue;
        for (let b = 0; b < per; b++) {
          let sum = 0;
          for (let e = from[i]; e < from[i + 1]; e++) sum += was[to[e] * per + b];
          T.w[i * per + b] = lerp(was[i * per + b], sum / (from[i + 1] - from[i]), 0.5 * much);
        }
      }
    }
    strongest(T);
    const leg = j('LeftUpLeg');
    const knee = j('LeftLeg');
    this.time('trousers sewn', () =>
      this.sew(
        'trousers',
        trousers,
        4200,
        this.folds(trousers, all),
        (x, y, z, of) => [(Math.atan2((x - of * leg.x) * of, z + 0.015) / TAU + 1) % 1, y],
        (x) => (x < 0 ? -1 : 1),
        0.5,
        ({ p, open: o }) => {
          const dusty = bell(p.y, knee.y, 0.07) * clamp(p.z * 14, 0, 1);
          let c = mix(wool, hex('#8a7763'), dusty * 0.42 + 0.1 * grime(p));
          c = mix(c, shade(wool, 0.55), 0.35 * (1 - o));
          return shade(c, 1 + 0.07 * mottle(p.x * 22, p.y * 22, p.z * 22));
        },
        WOOL,
      ),
    );
    // Their top is a piece of its own: it still shows between a shirt's hem and leg armour.
    const whole = this.parts.pop()!.geometry;
    const P = whole.attributes.position;
    const ix = whole.index!.array;
    const lists: Record<'waistband' | 'trousers', number[]> = { waistband: [], trousers: [] };
    for (let t = 0; t < ix.length; t += 3) {
      const y = (P.getY(ix[t]) + P.getY(ix[t + 1]) + P.getY(ix[t + 2])) / 3;
      lists[y > this.waist - WAISTBAND ? 'waistband' : 'trousers'].push(ix[t], ix[t + 1], ix[t + 2]);
    }
    for (const slot of ['waistband', 'trousers'] as const) this.parts.push({ slot, geometry: only(whole, lists[slot]) });
    // So are the shirt's sleeves: they come out from under a jerkin's short ones. Cut where its shoulder covers the ends.
    const arm = j('LeftArm');
    for (const part of this.parts.filter((p) => p.slot === 'shirt')) {
      const Q = part.geometry.attributes.position;
      const own: [number[], number[]] = [[], []];
      const at = part.geometry.index!.array;
      for (let t = 0; t < at.length; t += 3) {
        const x = (Math.abs(Q.getX(at[t])) + Math.abs(Q.getX(at[t + 1])) + Math.abs(Q.getX(at[t + 2]))) / 3;
        own[x > arm.x + SLEEVE && Q.getY(at[t]) > arm.y - 0.2 ? 1 : 0].push(at[t], at[t + 1], at[t + 2]);
      }
      if (!own[1].length) continue;
      const sleeves = only(part.geometry, own[1]);
      part.geometry = only(part.geometry, own[0]);
      this.parts.push({ slot: 'sleeves', geometry: sleeves });
    }
  }
}
/** How much of the arm goes with the hand, and of the trousers with the belt (metres). */
const WRIST = 0.105;
const WAISTBAND = 0.09;
/** How far out from the shoulder's joint the shirt becomes a sleeve: well up inside a jerkin's, however the arm is raised. */
const SLEEVE = 0.07;

/** Some of a geometry's faces, and only the points they use. */
export function only(g: THREE.BufferGeometry, faces: number[]): THREE.BufferGeometry {
  const id = new Map<number, number>();
  const src: number[] = [];
  const out = faces.map((v) => {
    let i = id.get(v);
    if (i === undefined) (id.set(v, (i = src.length)), src.push(v));
    return i;
  });
  const h = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes) as Array<[string, THREE.BufferAttribute]>) {
    const arr = new (a.array.constructor as new (n: number) => Float32Array)(src.length * a.itemSize);
    src.forEach((v, i) => {
      for (let k = 0; k < a.itemSize; k++) arr[i * a.itemSize + k] = a.array[v * a.itemSize + k];
    });
    h.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
  }
  h.setIndex(out);
  return h;
}
