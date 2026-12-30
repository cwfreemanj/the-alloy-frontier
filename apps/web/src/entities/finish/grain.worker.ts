/**
 * Draws what gear is made of (swatches.ts) or the hall it mirrors (hall.ts) off the page: sent the size of one of them, it
 * says it has started, and sends that back (grain.ts).
 */
import { paintHall } from './hall';
import { drawSwatches } from './swatches';

self.onmessage = (e: MessageEvent<{ swatch: number } | { hall: number }>) => {
  self.postMessage('started');
  const made = 'hall' in e.data ? paintHall(e.data.hall) : drawSwatches(e.data.swatch);
  self.postMessage(made, { transfer: [made.buffer] });
};
