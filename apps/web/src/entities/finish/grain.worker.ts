/** Draws the gear's swatches (swatches.ts) off the page: sent their size, it sends them back (grain.ts). */
import { drawSwatches } from './swatches';

self.onmessage = (e: MessageEvent<number>) => {
  const data = drawSwatches(e.data);
  self.postMessage(data, { transfer: [data.buffer] });
};
