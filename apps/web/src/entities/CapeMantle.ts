/**
 * A cape's mantle and clasps (14 Dec 2026, the creative director: "the cape and the gap between the upper back and
 * shoulder ... some kind of physical connection like maybe even some pins"). A short shoulder-cape of the cape's own
 * cloth wraps the back of the neck and the tops of the shoulders, over the cape's top edge and over whatever is worn
 * under it, and comes round to the collarbones, where two round clasps pin it, joined by a cord across the chest. So
 * the cape reads as fastened on, not floating off the back.
 *
 * It's built on this body in rest-pose metres: a band of rows from the base of the neck down over the shoulders, each
 * point pushed out past the body, the armour under it and the cape's own top (with a little room), then smoothed. It
 * rides the upper spine rigidly, as the cape's pinned top does (ClothCape).
 */
import * as THREE from 'three';
import { BodySkin } from './ArmourSkin';
import type { CharacterBody } from './models/Characters';

/** Rows down the band and points round it; how far round it goes from the middle of the back (rad, each way). */
const ROWS = 7;
const COLS = 28;
const AROUND = Math.PI * 0.64;
/** Its depth down from the base of the neck, and the room kept over what's under it (m, for a 1.8 m body). */
const DEPTH = 0.125;
const ROOM = 0.01;
/** How far a point looks round and up and down for what it must clear (rad, m). */
const SECTOR = 0.16;
const BAND = 0.03;

export interface MantleParts {
  mantle: THREE.Mesh;
  clasps: THREE.Mesh[];
  cord: THREE.Mesh;
}

let claspGeometry: THREE.CylinderGeometry | null = null;
let claspMaterial: THREE.MeshStandardMaterial | null = null;

/**
 * Build the mantle for a cape on `body` (rest metres): `cloth`, the cape's material; `capeTops`, the cape's own
 * geometries as placed (rest metres); `under`, points of what's worn under it. Null if the body can't be measured.
 */
export function buildMantle(body: CharacterBody, cloth: THREE.Material, capeTops: THREE.BufferGeometry[], under: THREE.Vector3[], restM: (name: string) => THREE.Vector3 | null): MantleParts | null {
  const neck = restM('Neck');
  const head = restM('Head');
  const armL = restM('LeftArm');
  const armR = restM('RightArm');
  const skin = BodySkin.of(body);
  if (!neck || !head || !armL || !armR || !skin) return null;
  const k = body.heightM / 1.8;
  const top = neck.y - 0.005 * k;
  const bottom = top - DEPTH * k;
  // What it must clear, near its height: the body, the armour under the cape and the cape's top.
  const obstacles: number[] = [];
  const keep = (x: number, y: number, z: number) => {
    if (y > top + 0.04 * k || y < bottom - 0.04 * k) return;
    // Not the arms below the shoulders (they move; the mantle sits on the shoulders, not round the arms).
    if (Math.abs(x - neck.x) > Math.abs(armL.x - neck.x) * 1.05) return;
    obstacles.push(x, y, z);
  };
  skin.forEachPoint((x, y, z) => keep(x, y, z));
  for (const p of under) keep(p.x, p.y, p.z);
  for (const g of capeTops) {
    const P = g.getAttribute('position');
    for (let i = 0; i < P.count; i++) keep(P.getX(i), P.getY(i), P.getZ(i));
  }
  // The middle it wraps round: over the neck, a little behind it (the trapezius slopes back).
  const cx = neck.x;
  const cz = neck.z - 0.015 * k;
  const halfWidth = Math.abs(armL.x - armR.x) / 2;
  const radius = (row: number, theta: number): number => {
    const t = row / (ROWS - 1);
    const y = top - (top - bottom) * t;
    // An ellipse widening down to the shoulders.
    const ax = THREE.MathUtils.lerp(0.075 * k, halfWidth * 0.92, Math.pow(t, 0.7));
    const az = THREE.MathUtils.lerp(0.07 * k, 0.13 * k, t);
    const sx = Math.sin(theta);
    const sz = Math.cos(theta);
    let r = 1 / Math.sqrt((sx * sx) / (ax * ax) + (sz * sz) / (az * az));
    // Out past whatever is in this direction at this height.
    for (let i = 0; i < obstacles.length; i += 3) {
      const dy = obstacles[i + 1] - y;
      if (dy > BAND * k || dy < -BAND * k) continue;
      const dx = obstacles[i] - cx;
      const dz = obstacles[i + 2] - cz;
      const a = Math.atan2(dx, -dz);
      let da = a - theta;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > SECTOR) continue;
      const along = dx * sx + -dz * sz;
      if (along + ROOM * k > r) r = along + ROOM * k;
    }
    // A slight flare at the hem.
    return r + t * t * 0.008 * k;
  };
  const R: number[][] = [];
  for (let row = 0; row < ROWS; row++) {
    const line: number[] = [];
    for (let c = 0; c < COLS; c++) line.push(radius(row, -AROUND + (2 * AROUND * c) / (COLS - 1)));
    R.push(line);
  }
  // Smoothed round and down, never pulled in past what it cleared.
  for (let pass = 0; pass < 6; pass++) {
    const S = R.map((l) => l.slice());
    for (let row = 0; row < ROWS; row++)
      for (let c = 0; c < COLS; c++) {
        const n = [R[row][Math.max(0, c - 1)], R[row][Math.min(COLS - 1, c + 1)], R[Math.max(0, row - 1)][c], R[Math.min(ROWS - 1, row + 1)][c]];
        S[row][c] = Math.max(R[row][c], (R[row][c] * 2 + n.reduce((a, b) => a + b, 0)) / 6);
      }
    for (let row = 0; row < ROWS; row++) R[row] = S[row];
  }
  const pos: number[] = [];
  const uv: number[] = [];
  const point = (row: number, c: number, out = new THREE.Vector3()) => {
    const t = row / (ROWS - 1);
    const theta = -AROUND + (2 * AROUND * c) / (COLS - 1);
    const r = R[row][c];
    return out.set(cx + Math.sin(theta) * r, top - (top - bottom) * t, cz - Math.cos(theta) * r);
  };
  const v = new THREE.Vector3();
  for (let row = 0; row < ROWS; row++)
    for (let c = 0; c < COLS; c++) {
      point(row, c, v);
      pos.push(v.x, v.y, v.z);
      uv.push(c / (COLS - 1), 1 - row / (ROWS - 1));
    }
  const index: number[] = [];
  for (let row = 0; row < ROWS - 1; row++)
    for (let c = 0; c < COLS - 1; c++) {
      const a = row * COLS + c;
      index.push(a, a + COLS, a + 1, a + 1, a + COLS, a + COLS + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  const mat = (cloth as THREE.MeshStandardMaterial).clone();
  mat.side = THREE.DoubleSide;
  const mantle = new THREE.Mesh(g, mat);
  mantle.name = 'Cape mantle';
  mantle.castShadow = true;
  // The clasps at its two front ends, a third of the way down, facing out; the cord between them across the chest.
  claspGeometry ??= new THREE.CylinderGeometry(1, 1, 0.35, 14).rotateX(Math.PI / 2) as THREE.CylinderGeometry;
  claspMaterial ??= new THREE.MeshStandardMaterial({ color: '#e0b860', metalness: 0.8, roughness: 0.28, emissive: '#5a4010', emissiveIntensity: 0.5 });
  const clasps: THREE.Mesh[] = [];
  const ends: THREE.Vector3[] = [];
  const row = Math.round((ROWS - 1) * 0.4);
  for (const c of [0, COLS - 1]) {
    const at = point(row, c);
    const out = new THREE.Vector3(at.x - cx, 0, at.z - cz).normalize();
    const m = new THREE.Mesh(claspGeometry, claspMaterial);
    m.name = 'Cape clasp';
    m.scale.setScalar(0.028 * k);
    m.position.copy(at).addScaledVector(out, 0.008 * k);
    m.lookAt(m.position.clone().add(out));
    clasps.push(m);
    ends.push(m.position.clone().addScaledVector(out, 0.004 * k));
  }
  // The cord sags a little and stays in front of the chest.
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 8; i++) {
    const s = i / 8;
    const p = ends[0].clone().lerp(ends[1], s);
    p.y -= Math.sin(s * Math.PI) * 0.035 * k;
    let front = p.z;
    for (let j = 0; j < obstacles.length; j += 3) {
      if (Math.abs(obstacles[j] - p.x) < 0.03 * k && Math.abs(obstacles[j + 1] - p.y) < 0.03 * k) front = Math.max(front, obstacles[j + 2] + 0.012 * k);
    }
    p.z = front;
    pts.push(p);
  }
  const cordMat = claspMaterial.clone();
  cordMat.color.set('#7a5a30');
  cordMat.metalness = 0.4;
  const cord = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.0045 * k, 5), cordMat);
  cord.name = 'Cape cord';
  return { mantle, clasps, cord };
}
