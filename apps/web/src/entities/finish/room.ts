/**
 * What finished gear mirrors where there's no world round it (docs/gear-finish.md): the painted hall (hall.ts) as a texture.
 * Each renderer prepares its own copy.
 */
import * as THREE from 'three';
import { paintHall } from './hall';

/** Its width in pixels: as sharp as three prepares it, painted by the worker (grain.ts), and small enough to paint on the page. */
export const HALL = 1024;
const SMALL = 384;

let room: THREE.DataTexture | null = null;

/** The hall is painted. */
export function hallIn(data: Uint16Array<ArrayBuffer>, width: number): void {
  if (room) return;
  const t = new THREE.DataTexture(data, width, width / 2, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.LinearSRGBColorSpace;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.name = 'gear_room';
  t.needsUpdate = true;
  room = t;
}

/** The room gear reflects: a smaller one, painted here and now, if the hall isn't in. */
export function gearRoom(): THREE.DataTexture {
  if (!room) hallIn(paintHall(SMALL), SMALL);
  return room!;
}
