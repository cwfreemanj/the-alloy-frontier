/**
 * Marks on the ground that fade (docs/combat-effects.md): cracks under a slam, scorch, the burn lightning leaves, frost,
 * a glow, a shockwave rolling out. A small fixed pool of patches, each bent to the ground under it, so nothing is made
 * in a fight. The oldest mark gives way when all are in use.
 */
import * as THREE from 'three';
import { terrainHeight } from '@alloy/world';
import { MARK, MARK_GRID, type MarkKind } from './fxTextures';

export interface MarkSpec {
  kind: MarkKind;
  /** Centre; its height is the ground there (marks bend to the terrain near it, and lie flat on decks and floors). */
  at: THREE.Vector3;
  radius: number;
  /** Grows from radius to this over its life (a shockwave), or stays. */
  radiusEnd?: number;
  /** Linear colour (may go above 1 when `glow`). */
  color: THREE.Color;
  opacity?: number;
  life: number;
  /** Share of the life spent fading in. */
  fadeIn?: number;
  /** Adds light (glowing burns, rings) instead of darkening. */
  glow?: boolean;
  rotation?: number;
}

const GRID = 6;

interface Slot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  pos: Float32Array;
  age: number;
  spec: MarkSpec | null;
  /** The ground under each vertex, worked out once when placed. */
  heights: Float32Array;
  serial: number;
}

/** The ground at (x, z) near a mark made at height y: the terrain when it's close, else y (a bridge, a deck, a floor). */
export function groundNear(x: number, z: number, y: number): number {
  const h = terrainHeight(x, z);
  return Math.abs(h - y) < 0.75 ? h : y;
}

export class GroundMarks {
  readonly group = new THREE.Group();
  private readonly slots: Slot[] = [];
  private serial = 0;

  constructor(size: number, map: THREE.Texture) {
    this.group.name = 'fx-marks';
    const verts = (GRID + 1) * (GRID + 1);
    const index: number[] = [];
    for (let j = 0; j < GRID; j++)
      for (let i = 0; i < GRID; i++) {
        const a = j * (GRID + 1) + i;
        index.push(a, a + GRID + 1, a + 1, a + 1, a + GRID + 1, a + GRID + 2);
      }
    for (let k = 0; k < size; k++) {
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(verts * 3);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(verts * 2), 2).setUsage(THREE.DynamicDrawUsage));
      geo.setIndex(index);
      const mat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 3;
      mesh.name = 'fx-mark';
      this.group.add(mesh);
      this.slots.push({ mesh, mat, pos, age: 0, spec: null, heights: new Float32Array(verts), serial: 0 });
    }
  }

  get active(): number {
    return this.slots.filter((s) => s.spec).length;
  }

  get size(): number {
    return this.slots.length;
  }

  add(spec: MarkSpec): void {
    if (!this.slots.length) return;
    // A free one, or the one that has been down longest.
    const s = this.slots.find((x) => !x.spec) ?? this.slots.reduce((a, b) => (a.serial < b.serial ? a : b));
    s.spec = spec;
    s.age = 0;
    s.serial = ++this.serial;
    s.mat.blending = spec.glow ? THREE.AdditiveBlending : THREE.NormalBlending;
    s.mat.color.copy(spec.color);
    // Its picture in the atlas.
    const cell = MARK[spec.kind];
    const cx = cell % MARK_GRID.cols;
    const cy = Math.floor(cell / MARK_GRID.cols);
    const uv = s.mesh.geometry.getAttribute('uv') as THREE.BufferAttribute;
    for (let j = 0; j <= GRID; j++)
      for (let i = 0; i <= GRID; i++) {
        const k = j * (GRID + 1) + i;
        uv.setXY(k, (cx + i / GRID) / MARK_GRID.cols, (MARK_GRID.rows - cy - 1 + j / GRID) / MARK_GRID.rows);
      }
    uv.needsUpdate = true;
    // The ground under each vertex at its widest, so a growing ring needn't look it up every frame.
    const R = Math.max(spec.radius, spec.radiusEnd ?? spec.radius);
    const rot = spec.rotation ?? 0;
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    for (let j = 0; j <= GRID; j++)
      for (let i = 0; i <= GRID; i++) {
        const lx = (i / GRID - 0.5) * 2 * R;
        const lz = (j / GRID - 0.5) * 2 * R;
        const x = spec.at.x + lx * c - lz * sn;
        const z = spec.at.z + lx * sn + lz * c;
        s.heights[j * (GRID + 1) + i] = groundNear(x, z, spec.at.y);
      }
    this.place(s, spec.radius);
    s.mesh.visible = true;
  }

  update(dt: number): void {
    for (const s of this.slots) {
      const spec = s.spec;
      if (!spec) continue;
      s.age += dt;
      const k = s.age / spec.life;
      if (k >= 1) {
        s.spec = null;
        s.mesh.visible = false;
        continue;
      }
      const fin = spec.fadeIn ?? 0.05;
      const fade = k < fin ? k / fin : 1 - (k - fin) / (1 - fin);
      s.mat.opacity = (spec.opacity ?? 1) * Math.max(0, fade) * (spec.glow ? fade : 1);
      if (spec.radiusEnd !== undefined) this.place(s, spec.radius + (spec.radiusEnd - spec.radius) * (1 - Math.pow(1 - k, 2)));
    }
  }

  /** Lay the patch out at this radius over the ground worked out when it was placed. */
  private place(s: Slot, r: number): void {
    const spec = s.spec!;
    const R = Math.max(spec.radius, spec.radiusEnd ?? spec.radius);
    const rot = spec.rotation ?? 0;
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    // Each mark a hair above the last, so two overlapping don't flicker.
    const lift = 0.03 + (s.serial % 8) * 0.004;
    const h = s.heights;
    const W = GRID + 1;
    for (let j = 0; j <= GRID; j++)
      for (let i = 0; i <= GRID; i++) {
        const k = j * W + i;
        const lx = (i / GRID - 0.5) * 2 * r;
        const lz = (j / GRID - 0.5) * 2 * r;
        s.pos[k * 3] = spec.at.x + lx * c - lz * sn;
        s.pos[k * 3 + 2] = spec.at.z + lx * sn + lz * c;
        // The ground under this vertex: read between the heights found at the widest (a growing ring hugs a slope).
        const gi = (lx / (2 * R) + 0.5) * GRID;
        const gj = (lz / (2 * R) + 0.5) * GRID;
        const i0 = Math.max(0, Math.min(GRID - 1, Math.floor(gi)));
        const j0 = Math.max(0, Math.min(GRID - 1, Math.floor(gj)));
        const fi = Math.max(0, Math.min(1, gi - i0));
        const fj = Math.max(0, Math.min(1, gj - j0));
        const top = h[j0 * W + i0] * (1 - fi) + h[j0 * W + i0 + 1] * fi;
        const bot = h[(j0 + 1) * W + i0] * (1 - fi) + h[(j0 + 1) * W + i0 + 1] * fi;
        s.pos[k * 3 + 1] = top * (1 - fj) + bot * fj + lift;
      }
    const p = s.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    p.needsUpdate = true;
  }

  clear(): void {
    for (const s of this.slots) {
      s.spec = null;
      s.mesh.visible = false;
    }
  }
}
