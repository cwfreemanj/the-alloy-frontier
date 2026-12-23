/**
 * The swatches (swatches.ts) as one texture array, shared by every renderer. They're drawn once, beside the game while
 * its files come (a worker's work: on the page itself they held the loading screen up for a fifth of a second).
 */
import * as THREE from 'three';
import { LAYERS, drawSwatches } from './swatches';

export { GRAIN, GRAIN_TILE, type Grain } from './swatches';

const SIZE = 256;
/** How long the worker is given before the page draws them itself (ms). */
const PATIENCE = 4000;
let grain: THREE.DataArrayTexture | null = null;
let coming: Promise<void> | null = null;

function asTexture(data: Uint8Array<ArrayBuffer>, size: number): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(data, size, size, LAYERS);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.name = 'gear_grain';
  t.needsUpdate = true;
  return t;
}

/** The texture: drawn here and now if it isn't in yet. */
export const grainTexture = (): THREE.DataArrayTexture => (grain ??= asTexture(drawSwatches(SIZE), SIZE));

/** Have it drawn in the background; done when it's in. Where there's no worker to be had, the page draws it. */
export function drawGrain(): Promise<void> {
  return (coming ??= new Promise((done) => {
    let worker: Worker | null = null;
    const finish = (data?: Uint8Array<ArrayBuffer>) => {
      clearTimeout(late);
      worker?.terminate();
      if (data) grain ??= asTexture(data, SIZE);
      else grainTexture();
      done();
    };
    const late = setTimeout(finish, PATIENCE);
    if (grain || typeof Worker === 'undefined') return finish();
    try {
      worker = new Worker(new URL('./grain.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<Uint8Array<ArrayBuffer>>) => finish(e.data);
      worker.onerror = () => finish();
      worker.postMessage(SIZE);
    } catch {
      finish(); // a page that isn't allowed workers
    }
  }));
}
