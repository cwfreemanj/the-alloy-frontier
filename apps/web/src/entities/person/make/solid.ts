/**
 * Solid forms cut into cells (docs/gear-finish.md, "The smiths"): how far each cell is outside a form (below 0: inside).
 * A body made of loose shells becomes one closed form, hollows a cloth would span are filled, and the skin of any form
 * can be drawn out as an even net of points: the start of a shirt, a hand or a boot.
 *
 * Only the tool that makes the smiths' files uses this (tools/asset-pipeline/smiths.mjs); none of it is in the game's own code.
 */
import { clamp, type Field } from './field';

export type Box = { min: [number, number, number]; max: [number, number, number] };

/** A mesh of four-cornered faces, before it's a garment or a hand: points (x, y, z) and the corners of each face, outward. */
export interface Net {
  at: Float32Array;
  quads: Uint32Array;
}

const FAR = 1e12;
/** Squared distance to the nearest marked cell, along one line of cells (Felzenszwalb and Huttenlocher). */
function sweep(f: Float32Array, n: number, out: Float32Array, v: Int32Array, z: Float32Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -FAR;
  z[1] = FAR;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (k > 0 && s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = FAR;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    out[q] = (q - v[k]) ** 2 + f[v[k]];
  }
}

export class Solid {
  readonly d: Float32Array;

  constructor(
    readonly min: [number, number, number],
    readonly cell: number,
    readonly n: [number, number, number],
    d?: Float32Array,
  ) {
    this.d = d ?? new Float32Array(n[0] * n[1] * n[2]);
  }

  static over(box: Box, cell: number): Solid {
    return new Solid([...box.min], cell, [0, 1, 2].map((k) => Math.ceil((box.max[k] - box.min[k]) / cell) + 1) as [number, number, number]);
  }

  /** Between cells, evenly; past the edge, the edge's own. */
  at(x: number, y: number, z: number): number {
    const { min, cell, n, d } = this;
    const fx = clamp((x - min[0]) / cell, 0, n[0] - 1.001);
    const fy = clamp((y - min[1]) / cell, 0, n[1] - 1.001);
    const fz = clamp((z - min[2]) / cell, 0, n[2] - 1.001);
    const ix = fx | 0;
    const iy = fy | 0;
    const iz = fz | 0;
    const u = fx - ix;
    const v = fy - iy;
    const w = fz - iz;
    const sy = n[0];
    const sz = n[0] * n[1];
    const i = iz * sz + iy * sy + ix;
    const a = d[i] + (d[i + 1] - d[i]) * u;
    const b = d[i + sy] + (d[i + sy + 1] - d[i + sy]) * u;
    const c = d[i + sz] + (d[i + sz + 1] - d[i + sz]) * u;
    const e = d[i + sz + sy] + (d[i + sz + sy + 1] - d[i + sz + sy]) * u;
    const lo = a + (b - a) * v;
    const hi = c + (e - c) * v;
    return lo + (hi - lo) * w;
  }

  readonly field: Field = (x, y, z) => this.at(x, y, z);

  /** The same cells, holding something worked out from each one's place and distance. */
  map(fn: (x: number, y: number, z: number, d: number) => number): Solid {
    const { min, cell, n } = this;
    const out = new Solid(min, cell, n);
    let i = 0;
    for (let k = 0; k < n[2]; k++)
      for (let j = 0; j < n[1]; j++)
        for (let h = 0; h < n[0]; h++, i++) out.d[i] = fn(min[0] + h * cell, min[1] + j * cell, min[2] + k * cell, this.d[i]);
    return out;
  }

  /** Softened: each cell the mean of those within about `by` metres (three passes of a running mean along each axis). */
  soften(by: number, passes = 2): Solid {
    const r = Math.max(1, Math.round(by / this.cell));
    const [nx, ny, nz] = this.n;
    const out = new Solid(this.min, this.cell, this.n, Float32Array.from(this.d));
    const line = new Float32Array(Math.max(nx, ny, nz));
    const run = (start: number, step: number, count: number): void => {
      for (let i = 0; i < count; i++) line[i] = out.d[start + i * step];
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += line[clamp(i, 0, count - 1)];
      for (let i = 0; i < count; i++) {
        out.d[start + i * step] = sum / (2 * r + 1);
        sum += line[Math.min(count - 1, i + r + 1)] - line[Math.max(0, i - r)];
      }
    };
    for (let p = 0; p < passes; p++) {
      for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) run((k * ny + j) * nx, 1, nx);
      for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) run(k * ny * nx + i, nx, ny);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) run(j * nx + i, nx * ny, nz);
    }
    return out;
  }

  /** How far each cell is from the marked ones, in metres. */
  private away(marked: Uint8Array): Float32Array {
    const [nx, ny, nz] = this.n;
    const g = new Float32Array(marked.length);
    for (let i = 0; i < g.length; i++) g[i] = marked[i] ? 0 : FAR;
    const m = Math.max(nx, ny, nz);
    const f = new Float32Array(m);
    const o = new Float32Array(m);
    const v = new Int32Array(m);
    const z = new Float32Array(m + 1);
    const run = (start: number, step: number, count: number): void => {
      let any = false;
      for (let i = 0; i < count; i++) {
        f[i] = g[start + i * step];
        if (f[i] < FAR) any = true;
      }
      if (!any) return;
      sweep(f, count, o, v, z);
      for (let i = 0; i < count; i++) g[start + i * step] = o[i];
    };
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) run((k * ny + j) * nx, 1, nx);
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) run(k * ny * nx + i, nx, ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) run(j * nx + i, nx * ny, nz);
    for (let i = 0; i < g.length; i++) g[i] = Math.sqrt(g[i]) * this.cell;
    return g;
  }

  /**
   * Loose shells (triangles, nine numbers each) as one closed form, with every hollow narrower than `span` twice over
   * filled, as cloth stretched over it would. The outside is found from the block's front and back, so the shells may run
   * out through its other sides.
   */
  static around(tris: Float32Array, box: Box, cell: number, span: number): Solid {
    const s = Solid.over(box, cell);
    const { min } = s;
    const [nx, ny, nz] = s.n;
    const mark = new Uint8Array(nx * ny * nz);
    const inv = 1 / cell;
    for (let t = 0; t < tris.length; t += 9) {
      let out = false;
      for (let k = 0; k < 3; k++) {
        const lo = Math.min(tris[t + k], tris[t + 3 + k], tris[t + 6 + k]);
        const hi = Math.max(tris[t + k], tris[t + 3 + k], tris[t + 6 + k]);
        if (hi < box.min[k] - cell || lo > box.max[k] + cell) out = true;
      }
      if (out) continue;
      const long = Math.max(
        Math.hypot(tris[t + 3] - tris[t], tris[t + 4] - tris[t + 1], tris[t + 5] - tris[t + 2]),
        Math.hypot(tris[t + 6] - tris[t], tris[t + 7] - tris[t + 1], tris[t + 8] - tris[t + 2]),
        Math.hypot(tris[t + 6] - tris[t + 3], tris[t + 7] - tris[t + 4], tris[t + 8] - tris[t + 5]),
      );
      const m = Math.max(1, Math.ceil(long * inv * 1.4));
      for (let i = 0; i <= m; i++)
        for (let j = 0; j <= m - i; j++) {
          const a = i / m;
          const b = j / m;
          const c = 1 - a - b;
          const x = Math.round((tris[t] * c + tris[t + 3] * a + tris[t + 6] * b - min[0]) * inv);
          const y = Math.round((tris[t + 1] * c + tris[t + 4] * a + tris[t + 7] * b - min[1]) * inv);
          const z = Math.round((tris[t + 2] * c + tris[t + 5] * a + tris[t + 8] * b - min[2]) * inv);
          if (x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz) mark[(z * ny + y) * nx + x] = 1;
        }
    }
    const near = s.away(mark);
    // The open air: everything reached from the front and the back without coming within `span` of a shell.
    const air = new Uint8Array(mark.length);
    const stack: number[] = [];
    const visit = (i: number): void => {
      if (!air[i] && near[i] > span) {
        air[i] = 1;
        stack.push(i);
      }
    };
    const layer = nx * ny;
    for (let i = 0; i < layer; i++) {
      visit(i);
      visit((nz - 1) * layer + i);
    }
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % nx;
      const y = ((i / nx) | 0) % ny;
      const z = (i / layer) | 0;
      if (x > 0) visit(i - 1);
      if (x < nx - 1) visit(i + 1);
      if (y > 0) visit(i - nx);
      if (y < ny - 1) visit(i + nx);
      if (z > 0) visit(i - layer);
      if (z < nz - 1) visit(i + layer);
    }
    const shut = s.away(air);
    for (let i = 0; i < s.d.length; i++) s.d[i] = air[i] ? Math.max(span, near[i]) : span - shut[i];
    return s;
  }

  /** The form's skin as an even net, one point to a cell (surface nets). */
  net(): Net {
    const { min, cell, n, d } = this;
    const [nx, ny, nz] = n;
    const layer = nx * ny;
    const id = new Int32Array(d.length).fill(-1);
    const at: number[] = [];
    for (let k = 0; k + 1 < nz; k++)
      for (let j = 0; j + 1 < ny; j++)
        for (let i = 0; i + 1 < nx; i++) {
          const o = k * layer + j * nx + i;
          let sx = 0;
          let sy = 0;
          let sz = 0;
          let c = 0;
          const cross = (a: number, b: number, x: number, y: number, z: number, ax: number): void => {
            const p = d[a];
            const q = d[b];
            if (p < 0 === q < 0) return;
            const t = p / (p - q);
            sx += x + (ax === 0 ? t : 0);
            sy += y + (ax === 1 ? t : 0);
            sz += z + (ax === 2 ? t : 0);
            c++;
          };
          for (let y = 0; y < 2; y++) for (let z = 0; z < 2; z++) cross(o + y * nx + z * layer, o + y * nx + z * layer + 1, 0, y, z, 0);
          for (let x = 0; x < 2; x++) for (let z = 0; z < 2; z++) cross(o + x + z * layer, o + x + z * layer + nx, x, 0, z, 1);
          for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) cross(o + x + y * nx, o + x + y * nx + layer, x, y, 0, 2);
          if (!c) continue;
          id[o] = at.length / 3;
          at.push(min[0] + (i + sx / c) * cell, min[1] + (j + sy / c) * cell, min[2] + (k + sz / c) * cell);
        }
    const quads: number[] = [];
    const face = (a: number, b: number, c: number, e: number, out: boolean): void => {
      if (a < 0 || b < 0 || c < 0 || e < 0) return;
      if (out) quads.push(a, b, c, e);
      else quads.push(a, e, c, b);
    };
    for (let k = 1; k + 1 < nz; k++)
      for (let j = 1; j + 1 < ny; j++)
        for (let i = 1; i + 1 < nx; i++) {
          const o = k * layer + j * nx + i;
          const p = d[o] < 0;
          if (p !== d[o + 1] < 0) face(id[o - nx - layer], id[o - layer], id[o], id[o - nx], p);
          if (p !== d[o + nx] < 0) face(id[o - 1 - layer], id[o - 1], id[o], id[o - layer], p);
          if (p !== d[o + layer] < 0) face(id[o - 1 - nx], id[o - nx], id[o], id[o - 1], p);
        }
    return { at: Float32Array.from(at), quads: Uint32Array.from(quads) };
  }
}

/** Only the faces whose middle passes, and the points they use. `kept` says which point each new one was. */
export function cut(net: Net, keep: (x: number, y: number, z: number) => boolean): Net & { kept: Uint32Array } {
  const { at, quads } = net;
  const id = new Int32Array(at.length / 3).fill(-1);
  const kept: number[] = [];
  const out: number[] = [];
  for (let q = 0; q < quads.length; q += 4) {
    let x = 0;
    let y = 0;
    let z = 0;
    for (let k = 0; k < 4; k++) {
      x += at[quads[q + k] * 3] / 4;
      y += at[quads[q + k] * 3 + 1] / 4;
      z += at[quads[q + k] * 3 + 2] / 4;
    }
    if (!keep(x, y, z)) continue;
    for (let k = 0; k < 4; k++) {
      const v = quads[q + k];
      if (id[v] < 0) {
        id[v] = kept.length;
        kept.push(v);
      }
      out.push(id[v]);
    }
  }
  return biggest({ at: Float32Array.from(kept.flatMap((v) => [at[v * 3], at[v * 3 + 1], at[v * 3 + 2]])), quads: Uint32Array.from(out) }, Uint32Array.from(kept));
}

/** A cut can leave scraps: only the largest piece is the garment. */
function biggest(net: Net, kept: Uint32Array): Net & { kept: Uint32Array } {
  const n = kept.length;
  const up = Uint32Array.from({ length: n }, (_, i) => i);
  const top = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  for (let q = 0; q < net.quads.length; q += 4) for (let k = 1; k < 4; k++) up[top(net.quads[q + k])] = top(net.quads[q]);
  const size = new Map<number, number>();
  for (let i = 0; i < n; i++) size.set(top(i), (size.get(top(i)) ?? 0) + 1);
  const best = [...size].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (size.size < 2 || best === undefined) return { ...net, kept };
  const id = new Int32Array(n).fill(-1);
  const keep: number[] = [];
  for (let i = 0; i < n; i++) if (top(i) === best) ((id[i] = keep.length), keep.push(i));
  const quads: number[] = [];
  for (let q = 0; q < net.quads.length; q += 4) if (id[net.quads[q]] >= 0) for (let k = 0; k < 4; k++) quads.push(id[net.quads[q + k]]);
  return { at: Float32Array.from(keep.flatMap((v) => [...net.at.subarray(v * 3, v * 3 + 3)])), quads: Uint32Array.from(quads), kept: Uint32Array.from(keep.map((v) => kept[v])) };
}
