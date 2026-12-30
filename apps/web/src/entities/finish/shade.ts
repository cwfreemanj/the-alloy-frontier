/**
 * Contact shadow (docs/gear-finish.md): how open to the light each point of a piece is, worked out once when the piece
 * is made. The piece is laid into a coarse grid of cells; from each point a couple of dozen directions are followed a few
 * centimetres out, and each one that runs into the piece itself darkens the point, nearer more than farther.
 */
import * as THREE from 'three';

const DIRS: Array<[number, number, number]> = [];
for (let x = -1; x <= 1; x++)
  for (let y = -1; y <= 1; y++)
    for (let z = -1; z <= 1; z++) {
      const l = Math.hypot(x, y, z);
      if (l) DIRS.push([x / l, y / l, z / l]);
    }

export interface Shaded {
  geometry: THREE.BufferGeometry;
  matrix: THREE.Matrix4;
  /** Where the openness goes: the geometry's gearWear.y. None: it only casts. */
  wear?: THREE.BufferAttribute;
}

/** Fill in how open every point is. `reach`: how far away something still shades it (metres). */
export function shadeContacts(parts: Shaded[], reach = 0.03): void {
  const p = new THREE.Vector3();
  const box = new THREE.Box3();
  const world: Float32Array[] = [];
  for (const s of parts) {
    const a = s.geometry.attributes.position;
    const out = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) {
      p.fromBufferAttribute(a, i).applyMatrix4(s.matrix);
      box.expandByPoint(p);
      out[i * 3] = p.x;
      out[i * 3 + 1] = p.y;
      out[i * 3 + 2] = p.z;
    }
    world.push(out);
  }
  if (box.isEmpty()) return;
  const size = box.getSize(p.clone());
  const big = Math.max(size.x, size.y, size.z);
  const cell = Math.max(0.0028, Math.min(0.0075, big / 190));
  const far = Math.max(4, Math.min(11, Math.round(reach / cell)));
  const pad = 2;
  const nx = Math.ceil(size.x / cell) + pad * 2 + 1;
  const ny = Math.ceil(size.y / cell) + pad * 2 + 1;
  const nz = Math.ceil(size.z / cell) + pad * 2 + 1;
  const ox = box.min.x - pad * cell;
  const oy = box.min.y - pad * cell;
  const oz = box.min.z - pad * cell;
  const full = new Uint8Array(nx * ny * nz);
  const inv = 1 / cell;
  // Lay every triangle into the grid.
  parts.forEach((s, k) => {
    const w = world[k];
    const index = s.geometry.index;
    const n = index ? index.count : w.length / 3;
    for (let t = 0; t < n; t += 3) {
      const a = (index ? index.getX(t) : t) * 3;
      const b = (index ? index.getX(t + 1) : t + 1) * 3;
      const c = (index ? index.getX(t + 2) : t + 2) * 3;
      const ab = Math.hypot(w[b] - w[a], w[b + 1] - w[a + 1], w[b + 2] - w[a + 2]);
      const ac = Math.hypot(w[c] - w[a], w[c + 1] - w[a + 1], w[c + 2] - w[a + 2]);
      const bc = Math.hypot(w[c] - w[b], w[c + 1] - w[b + 1], w[c + 2] - w[b + 2]);
      const m = Math.max(1, Math.ceil((Math.max(ab, ac, bc) * inv) / 0.95));
      for (let i = 0; i <= m; i++)
        for (let j = 0; j <= m - i; j++) {
          const u = i / m;
          const v = j / m;
          const x = ((w[a] + (w[b] - w[a]) * u + (w[c] - w[a]) * v - ox) * inv) | 0;
          const y = ((w[a + 1] + (w[b + 1] - w[a + 1]) * u + (w[c + 1] - w[a + 1]) * v - oy) * inv) | 0;
          const z = ((w[a + 2] + (w[b + 2] - w[a + 2]) * u + (w[c + 2] - w[a + 2]) * v - oz) * inv) | 0;
          full[(z * ny + y) * nx + x] = 1;
        }
    }
  });
  const N = new THREE.Vector3();
  const M = new THREE.Matrix3();
  parts.forEach((s, k) => {
    if (!s.wear) return;
    const w = world[k];
    const normal = s.geometry.attributes.normal;
    M.getNormalMatrix(s.matrix);
    const seen = new Map<number, number>();
    for (let i = 0; i < normal.count; i++) {
      N.fromBufferAttribute(normal, i).applyMatrix3(M).normalize();
      const gx = (w[i * 3] - ox) * inv + N.x * 1.7;
      const gy = (w[i * 3 + 1] - oy) * inv + N.y * 1.7;
      const gz = (w[i * 3 + 2] - oz) * inv + N.z * 1.7;
      // Points in the same half cell facing the same way share an answer.
      const key = ((gx * 2) | 0) + ((gy * 2) | 0) * 1024 + ((gz * 2) | 0) * 1048576 + (Math.round(N.x * 2 + 2) + Math.round(N.y * 2 + 2) * 5 + Math.round(N.z * 2 + 2) * 25) * 1073741824;
      let open = seen.get(key);
      if (open === undefined) {
        let shut = 0;
        let all = 0;
        for (const [dx, dy, dz] of DIRS) {
          const dot = dx * N.x + dy * N.y + dz * N.z;
          if (dot < 0.16) continue;
          all += dot;
          for (let t = 1; t <= far; t++) {
            const x = (gx + dx * t) | 0;
            const y = (gy + dy * t) | 0;
            const z = (gz + dz * t) | 0;
            if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) break;
            if (full[(z * ny + y) * nx + x]) {
              shut += dot * (1 - (t - 1) / (far + 1));
              break;
            }
          }
        }
        open = all > 0 ? 1 - shut / all : 1;
        seen.set(key, open);
      }
      const was = s.wear.getY(i);
      s.wear.setY(i, was * (0.14 + 0.86 * open));
    }
  });
}
