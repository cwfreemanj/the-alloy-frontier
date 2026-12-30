/**
 * The swatches (swatches.ts) as one texture array, shared by every renderer. They're drawn once, beside the game while
 * its files come (a worker's work: on the page itself they held the loading screen up for a fifth of a second), and so is
 * the hall that gear mirrors in the menus (hall.ts), by a worker of its own: after the swatches, it kept a busy computer's
 * title screen waiting for up to a second.
 */
import * as THREE from 'three';
import { HALL, hallIn } from './room';
import { LAYERS, drawSwatches } from './swatches';

export { GRAIN, GRAIN_TILE, type Grain } from './swatches';

const SIZE = 256;
/** How long a worker is given before the page does its work itself: ms in which the page was free to hear from it. */
const PATIENCE = 4000;
/** How long the page stays free for the workers to get going (ms). */
const START = 400;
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

/** Resolved, one for each worker, when it has started, or won't. */
const started: Promise<void>[] = [];

/** What a worker makes of `job` (grain.worker.ts), or nothing: there's none to be had, or it takes too long. */
function fromWorker<T>(job: { swatch: number } | { hall: number }): Promise<T | null> {
  let start = () => {};
  started.push(new Promise((done) => (start = done)));
  return new Promise((done) => {
    let worker: Worker | null = null;
    const finish = (made: T | null) => {
      clearInterval(clock);
      worker?.terminate();
      start();
      done(made);
    };
    // (Counted in steps: however long the page is busy raising the world, that's one.)
    let steps = PATIENCE / 250;
    const clock = setInterval(() => --steps || finish(null), 250);
    if (typeof Worker === 'undefined') return finish(null);
    try {
      worker = new Worker(new URL('./grain.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<T | 'started'>) => (e.data === 'started' ? start() : finish(e.data));
      worker.onerror = () => finish(null);
      worker.postMessage(job);
    } catch {
      finish(null); // a page that isn't allowed workers
    }
  });
}

/** Have both drawn in the background; done when they're in. What no worker brings, the page draws (the hall when it's first asked for). */
export function drawGrain(): Promise<void> {
  return (coming ??= Promise.all([fromWorker<Uint8Array<ArrayBuffer>>({ swatch: SIZE }), fromWorker<Uint16Array<ArrayBuffer>>({ hall: HALL })]).then(([swatches, hall]) => {
    if (swatches) grain ??= asTexture(swatches, SIZE);
    grainTexture();
    if (hall) hallIn(hall, HALL);
  }));
}

/**
 * The workers are at it: from here the page can be busy without holding them up. (A worker only starts while its page is
 * free. Asked for just before the world is raised, they began when it stood, one to three seconds later.)
 */
export const grainStarted = (): Promise<unknown> => Promise.race([Promise.all(started), new Promise((done) => setTimeout(done, START))]);
