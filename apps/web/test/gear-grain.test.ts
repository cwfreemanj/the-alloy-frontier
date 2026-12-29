/**
 * What gear is drawn with is painted beside the game while it loads (finish/grain.ts): the swatches and the hall, each by a
 * worker of its own, or by the page if a worker won't.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LAYERS } from '../src/entities/finish/swatches';

/** A worker that says only what a test has it say. */
class Quiet {
  static all: Quiet[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  job: { swatch?: number; hall?: number } = {};
  ended = false;
  constructor() {
    Quiet.all.push(this);
  }
  postMessage(job: { swatch?: number; hall?: number }): void {
    this.job = job;
  }
  terminate(): void {
    this.ended = true;
  }
  say(data: unknown): void {
    this.onmessage?.({ data });
  }
}
const worker = (does: 'swatch' | 'hall'): Quiet => Quiet.all.find((w) => w.job[does])!;

beforeEach(() => {
  Quiet.all = [];
  vi.resetModules(); // (what's painted is kept for as long as the page is open)
  vi.useFakeTimers();
  vi.stubGlobal('Worker', Quiet);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the workers that paint what gear is drawn with', () => {
  it('have both started before the page gets busy raising the world', async () => {
    const { drawGrain, grainStarted } = await import('../src/entities/finish/grain');
    void drawGrain();
    let busy = false;
    void grainStarted().then(() => (busy = true));
    worker('swatch').say('started');
    await vi.advanceTimersByTimeAsync(100);
    expect(busy).toBe(false);
    worker('hall').say('started');
    await vi.advanceTimersByTimeAsync(1);
    expect(busy).toBe(true);
  });

  it('hold the world up for less than half a second if they never start', async () => {
    const { drawGrain, grainStarted } = await import('../src/entities/finish/grain');
    void drawGrain();
    let busy = false;
    void grainStarted().then(() => (busy = true));
    await vi.advanceTimersByTimeAsync(499);
    expect(busy).toBe(true);
  });

  it('paint what gear is then drawn with, whichever is done first', async () => {
    const { drawGrain, grainTexture } = await import('../src/entities/finish/grain');
    const { HALL, gearRoom } = await import('../src/entities/finish/room');
    let done = false;
    const drawn = drawGrain().then(() => (done = true));
    const swatches = new Uint8Array(worker('swatch').job.swatch! ** 2 * 4 * LAYERS);
    const hall = new Uint16Array((HALL * HALL) / 2 * 4);
    worker('hall').say(hall);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(false);
    worker('swatch').say(swatches);
    await drawn;
    expect(grainTexture().image.data).toBe(swatches);
    expect(gearRoom().image.data).toBe(hall);
    expect(Quiet.all.map((w) => w.ended)).toEqual([true, true]);
  });

  it('are given four seconds, and then the page does it', async () => {
    const { drawGrain, grainTexture } = await import('../src/entities/finish/grain');
    const { gearRoom } = await import('../src/entities/finish/room');
    let done = false;
    void drawGrain().then(() => (done = true));
    Quiet.all.forEach((w) => w.say('started'));
    await vi.advanceTimersByTimeAsync(3700);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(400);
    expect(done).toBe(true);
    // The swatches, all of them, and a smaller hall when it's asked for.
    expect((grainTexture().image.data as Uint8Array).some((v) => v > 0)).toBe(true);
    expect(gearRoom().image.width).toBeLessThan(1024);
    expect(Quiet.all.map((w) => w.ended)).toEqual([true, true]);
  });

  it('aren’t waited for where the page has none', async () => {
    vi.stubGlobal('Worker', undefined);
    const { drawGrain, grainStarted, grainTexture } = await import('../src/entities/finish/grain');
    await drawGrain();
    await grainStarted();
    expect((grainTexture().image.data as Uint8Array).length).toBe(256 * 256 * 4 * LAYERS);
  });
});
