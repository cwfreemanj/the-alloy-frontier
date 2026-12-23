/**
 * The room finished gear reflects (docs/gear-finish.md): worked metal is only as good as what it mirrors. A dim workshop
 * with a few strong lights, so a blade carries bright streaks that run along it as it turns, over dark, not an even grey.
 * Painted here, in light brighter than white (half floats); each renderer prepares its own copy.
 */
import * as THREE from 'three';

interface Lamp {
  /** Which way it is: degrees round (0: +x, 90: +z) and up. */
  az: number;
  el: number;
  /** Half its width and height, as tangents. */
  w: number;
  h: number;
  light: [number, number, number];
}

const LAMPS: Lamp[] = [
  // A broad soft light overhead.
  { az: 70, el: 82, w: 0.62, h: 0.42, light: [3.6, 3.4, 3.1] },
  // Tall windows round the walls, so there's always one to catch.
  { az: 62, el: 24, w: 0.13, h: 0.62, light: [7.4, 6.9, 6.1] },
  { az: 118, el: 30, w: 0.07, h: 0.5, light: [5.2, 5.0, 4.8] },
  { az: 190, el: 20, w: 0.12, h: 0.55, light: [4.3, 4.7, 5.4] },
  { az: 262, el: 26, w: 0.1, h: 0.6, light: [6.2, 5.8, 5.2] },
  { az: 330, el: 18, w: 0.12, h: 0.5, light: [4.4, 4.7, 5.2] },
];

const RAD = Math.PI / 180;
const soft = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

let room: THREE.DataTexture | null = null;

export function gearRoom(): THREE.DataTexture {
  if (room) return room;
  const W = 384;
  const H = 192;
  const data = new Uint16Array(W * H * 4);
  const half = THREE.DataUtils.toHalfFloat;
  const lamps = LAMPS.map((l) => {
    const d = [Math.cos(l.el * RAD) * Math.cos(l.az * RAD), Math.sin(l.el * RAD), Math.cos(l.el * RAD) * Math.sin(l.az * RAD)];
    // Across and up, as seen facing it.
    const across = l.el > 80 ? [1, 0, 0] : [-Math.sin(l.az * RAD), 0, Math.cos(l.az * RAD)];
    const up = [d[1] * across[2] - d[2] * across[1], d[2] * across[0] - d[0] * across[2], d[0] * across[1] - d[1] * across[0]];
    return { ...l, d, across, up };
  });
  for (let j = 0; j < H; j++) {
    const lat = ((j + 0.5) / H - 0.5) * Math.PI;
    const y = Math.sin(lat);
    const c = Math.cos(lat);
    for (let i = 0; i < W; i++) {
      const lon = ((i + 0.5) / W - 0.5) * Math.PI * 2;
      const x = Math.cos(lon) * c;
      const z = Math.sin(lon) * c;
      // Walls fading up into a paler ceiling, down into a warm dark floor.
      const up = soft(-0.12, 0.9, y);
      const down = soft(0.1, -0.7, y);
      // Paler and darker bays along the walls, so a flat face is never one even tone.
      const bay = 0.86 + 0.24 * Math.cos(lon * 3 + 0.7) * (1 - y * y) + 0.1 * Math.cos(lon * 7 + 2.1) * (1 - y * y);
      let r = (0.275 + 0.24 * up - 0.14 * down) * bay;
      let g = (0.28 + 0.25 * up - 0.152 * down) * bay;
      let b = (0.3 + 0.27 * up - 0.178 * down) * bay;
      // A little of the forge's fire, low on one side.
      const fire = Math.max(0, x * Math.cos(215 * RAD) * 0.97 + z * Math.sin(215 * RAD) * 0.97 - y * 0.24) ** 14;
      r += fire * 1.5;
      g += fire * 0.6;
      b += fire * 0.18;
      for (const l of lamps) {
        const f = x * l.d[0] + y * l.d[1] + z * l.d[2];
        if (f < 0.2) continue;
        const u = Math.abs((x * l.across[0] + y * l.across[1] + z * l.across[2]) / f);
        const v = Math.abs((x * l.up[0] + y * l.up[1] + z * l.up[2]) / f);
        const k = soft(l.w * 1.35, l.w * 0.8, u) * soft(l.h * 1.2, l.h * 0.8, v);
        r += l.light[0] * k;
        g += l.light[1] * k;
        b += l.light[2] * k;
      }
      const o = (j * W + i) * 4;
      data[o] = half(r);
      data[o + 1] = half(g);
      data[o + 2] = half(b);
      data[o + 3] = half(1);
    }
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.name = 'gear_room';
  t.needsUpdate = true;
  return (room = t);
}
