/** Long work done a little each frame, so the game runs smoothly meanwhile. */
export class Turns {
  private since = performance.now();

  /** `ms`: how long to work in one frame. */
  constructor(private readonly ms = 5) {}

  /** Between two pieces of work: waits for the next frame if this one has had its share. */
  async take(): Promise<void> {
    if (performance.now() - this.since < this.ms) return;
    await new Promise((next) => requestAnimationFrame(next));
    this.since = performance.now();
  }
}
