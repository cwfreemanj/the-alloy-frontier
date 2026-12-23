/**
 * A billet: a piece of gear being shaped (docs/gear-finish.md). The shapes (shapes.ts) lay points and faces on it; done()
 * turns it into geometry whose shading is smooth over curves and crisp at real edges, however the faces were laid.
 */
import * as THREE from 'three';

/** Points this near each other are the same point (metres). */
const SAME = 2e-6;

/** Which points are in the same place: each point's id is the first point there. */
export function weld(at: ArrayLike<number>, count = at.length / 3, same = SAME): Uint32Array {
  let size = 16;
  while (size < count * 2) size *= 2;
  const table = new Int32Array(size).fill(-1);
  const q = new Int32Array(count * 3);
  const id = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const x = (q[i * 3] = Math.round(at[i * 3] / same));
    const y = (q[i * 3 + 1] = Math.round(at[i * 3 + 1] / same));
    const z = (q[i * 3 + 2] = Math.round(at[i * 3 + 2] / same));
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1);
    for (;;) {
      const j = table[h];
      if (j < 0) {
        table[h] = id[i] = i;
        break;
      }
      if (q[j * 3] === x && q[j * 3 + 1] === y && q[j * 3 + 2] === z) {
        id[i] = j;
        break;
      }
      h = (h + 1) & (size - 1);
    }
  }
  return id;
}

export class Billet {
  readonly at: number[] = [];
  readonly uv: number[] = [];
  /** How exposed each point is: 1 a sharp edge (rubbed bright), 0 plain, below 0 a crevice (dark). */
  readonly edge: number[] = [];
  /** Its own light, 0..1, on top of what its stuff gives off. */
  readonly glow: number[] = [];
  /** What each point is made of: 0 the part's own stuff, 1 the second one its maker named (a strap on a plate). */
  readonly kind: number[] = [];
  /** What the points laid from now on are made of. */
  stuff = 0;
  readonly faces: number[] = [];
  /**
   * The surface the faces laid from now on belong to: 0, creased wherever it bends sharply; or one of a pair from
   * surfaces(), smooth all over however it bends, with a crease all along where the two meet (a plate and its rolled edge).
   */
  surface = 0;
  private pairs = 0;
  private readonly of: number[] = [];
  /** Each face's other half: a patch of four is two faces. (A face laid alone is its own.) */
  private readonly half: number[] = [];

  point(x: number, y: number, z: number, u: number, v: number, edge = 0, glow = 0): number {
    this.at.push(x, y, z);
    this.uv.push(u, v);
    this.edge.push(edge);
    this.glow.push(glow);
    this.kind.push(this.stuff);
    return this.edge.length - 1;
  }

  /** A pair of surfaces of their own (the second is the first + 1). */
  surfaces(): number {
    return ++this.pairs * 2;
  }

  tri(a: number, b: number, c: number): void {
    this.half.push(this.half.length);
    this.of.push(this.surface);
    this.faces.push(a, b, c);
  }

  quad(a: number, b: number, c: number, d: number): void {
    this.half.push(this.half.length + 1, this.half.length);
    this.of.push(this.surface, this.surface);
    this.faces.push(a, b, c, a, c, d);
  }

  /** Rows of points, each as long as the next, joined into a skin. It faces the side where a row runs left to right and the rows go up. */
  skin(rows: number[][], flip = false): void {
    for (let r = 0; r + 1 < rows.length; r++) {
      const a = rows[r];
      const b = rows[r + 1];
      for (let c = 0; c + 1 < a.length; c++) flip ? this.quad(a[c], b[c], b[c + 1], a[c + 1]) : this.quad(a[c], a[c + 1], b[c + 1], b[c]);
    }
  }

  /** Move every point laid since `from` (a count of points). */
  shift(from: number, fn: (p: THREE.Vector3) => void): void {
    const p = new THREE.Vector3();
    for (let i = from; i < this.edge.length; i++) {
      p.set(this.at[i * 3], this.at[i * 3 + 1], this.at[i * 3 + 2]);
      fn(p);
      this.at[i * 3] = p.x;
      this.at[i * 3 + 1] = p.y;
      this.at[i * 3 + 2] = p.z;
    }
  }

  get count(): number {
    return this.edge.length;
  }

  /**
   * The finished geometry. Faces that meet at less than `crease` degrees shade as one smooth surface, larger faces
   * counting for more (so a flat stays flat right up to its bevel, and the bevel turns the light).
   */
  done(crease = 42): THREE.BufferGeometry {
    const { at, faces, half, of } = this;
    const n = this.count;
    const id = weld(at, n);
    const nf = faces.length / 3;
    const N = new Float32Array(nf * 3);
    const W = new Float32Array(nf * 3);
    const keep: number[] = [];
    // Each face's normal, and how much it counts at each corner (its area x the corner's angle).
    for (let f = 0; f < nf; f++) {
      const a = faces[f * 3] * 3;
      const b = faces[f * 3 + 1] * 3;
      const c = faces[f * 3 + 2] * 3;
      const abx = at[b] - at[a];
      const aby = at[b + 1] - at[a + 1];
      const abz = at[b + 2] - at[a + 2];
      const acx = at[c] - at[a];
      const acy = at[c + 1] - at[a + 1];
      const acz = at[c + 2] - at[a + 2];
      const x = aby * acz - abz * acy;
      const y = abz * acx - abx * acz;
      const z = abx * acy - aby * acx;
      const area = Math.hypot(x, y, z);
      if (area < 1e-13) continue; // a sliver of nothing
      keep.push(f);
      N[f * 3] = x / area;
      N[f * 3 + 1] = y / area;
      N[f * 3 + 2] = z / area;
      const ab = Math.hypot(abx, aby, abz);
      const ac = Math.hypot(acx, acy, acz);
      const bc = Math.hypot(at[c] - at[b], at[c + 1] - at[b + 1], at[c + 2] - at[b + 2]);
      const A = Math.acos(Math.max(-1, Math.min(1, (abx * acx + aby * acy + abz * acz) / (ab * ac || 1))));
      const B = Math.acos(Math.max(-1, Math.min(1, (ab * ab + bc * bc - ac * ac) / (2 * ab * bc || 1))));
      W[f * 3] = area * A;
      W[f * 3 + 1] = area * B;
      W[f * 3 + 2] = area * Math.max(0, Math.PI - A - B);
    }
    const cos = Math.cos((crease * Math.PI) / 180);
    // Which way each patch faces. Its two halves decide together what's a crease: each by itself, one could take a rolled
    // edge for part of its own surface and the other not, and then the edge showed as a row of teeth.
    const D = N.slice();
    for (const f of keep) {
      const o = half[f];
      if (o === f || (!of[f] && N[f * 3] * N[o * 3] + N[f * 3 + 1] * N[o * 3 + 1] + N[f * 3 + 2] * N[o * 3 + 2] < cos)) continue;
      const wf = W[f * 3] + W[f * 3 + 1] + W[f * 3 + 2];
      const wo = W[o * 3] + W[o * 3 + 1] + W[o * 3 + 2];
      const x = N[f * 3] * wf + N[o * 3] * wo;
      const y = N[f * 3 + 1] * wf + N[o * 3 + 1] * wo;
      const z = N[f * 3 + 2] * wf + N[o * 3 + 2] * wo;
      const l = Math.hypot(x, y, z) || 1;
      D[f * 3] = x / l;
      D[f * 3 + 1] = y / l;
      D[f * 3 + 2] = z / l;
    }
    // The corners at each place, as a linked list.
    const head = new Int32Array(n).fill(-1);
    const next = new Int32Array(faces.length);
    for (const f of keep)
      for (let k = 0; k < 3; k++) {
        const w = id[faces[f * 3 + k]];
        next[f * 3 + k] = head[w];
        head[w] = f * 3 + k;
      }
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const edge: number[] = [];
    const glow: number[] = [];
    const kind: number[] = [];
    const from: number[] = [];
    const index: number[] = [];
    // Points already made from each laid point, by their normal.
    const made: Array<number[] | undefined> = new Array(n);
    for (const f of keep)
      for (let k = 0; k < 3; k++) {
        const c = f * 3 + k;
        const v = faces[c];
        const fx = N[f * 3];
        const fy = N[f * 3 + 1];
        const fz = N[f * 3 + 2];
        let x = 0;
        let y = 0;
        let z = 0;
        for (let o = head[id[v]]; o >= 0; o = next[o]) {
          const g = (o / 3) | 0;
          const [s, t] = [of[f], of[g]];
          if (s && (s ^ t) === 1) continue;
          if ((!s || s !== t) && D[g * 3] * D[f * 3] + D[g * 3 + 1] * D[f * 3 + 1] + D[g * 3 + 2] * D[f * 3 + 2] < cos) continue;
          x += N[g * 3] * W[o];
          y += N[g * 3 + 1] * W[o];
          z += N[g * 3 + 2] * W[o];
        }
        const l = Math.hypot(x, y, z);
        if (l < 1e-20) ((x = fx), (y = fy), (z = fz));
        else ((x /= l), (y /= l), (z /= l));
        const list = (made[v] ??= []);
        let i = -1;
        for (const j of list)
          if (nor[j * 3] * x + nor[j * 3 + 1] * y + nor[j * 3 + 2] * z > 0.9995) {
            i = j;
            break;
          }
        if (i < 0) {
          i = edge.length;
          pos.push(at[v * 3], at[v * 3 + 1], at[v * 3 + 2]);
          nor.push(x, y, z);
          uv.push(this.uv[v * 2], this.uv[v * 2 + 1]);
          edge.push(this.edge[v]);
          glow.push(this.glow[v]);
          kind.push(this.kind[v]);
          from.push(v);
          list.push(i);
        }
        index.push(i);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('edge', new THREE.Float32BufferAttribute(edge, 1));
    g.setAttribute('glow', new THREE.Float32BufferAttribute(glow, 1));
    g.setAttribute('kind', new THREE.Uint8BufferAttribute(kind, 1));
    g.setIndex(index);
    // Which laid point each one came from.
    g.userData.from = from;
    return g;
  }
}
