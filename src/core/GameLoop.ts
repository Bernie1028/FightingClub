export const TICK_RATE = 60;
export const TICK_SECONDS = 1 / TICK_RATE;
/** Avoid a spiral of death after a background tab or a long stall. */
const MAX_TICKS_PER_FRAME = 5;

/**
 * Fixed-timestep accumulator. Pure bookkeeping: feed it real elapsed seconds and it says
 * how many 60 Hz ticks to run and how far (alpha) rendering sits between two ticks.
 */
export class FixedTimestep {
  private accumulator = 0;
  private scale = 1;

  setTimeScale(scale: number): void {
    this.scale = scale;
  }

  advance(elapsedSeconds: number): { ticks: number; alpha: number } {
    this.accumulator += Math.max(0, elapsedSeconds) * this.scale;
    // Epsilon keeps 1/60 s frames from drifting into a 0-tick/2-tick pattern.
    let ticks = Math.floor(this.accumulator / TICK_SECONDS + 1e-6);
    if (ticks > MAX_TICKS_PER_FRAME) {
      ticks = MAX_TICKS_PER_FRAME;
      this.accumulator = 0;
    } else {
      this.accumulator = Math.max(0, this.accumulator - ticks * TICK_SECONDS);
    }
    return { ticks, alpha: Math.min(1, this.accumulator / TICK_SECONDS) };
  }

  reset(): void {
    this.accumulator = 0;
  }
}

export interface LoopCallbacks {
  tick(): void;
  render(alpha: number, realDeltaSeconds: number): void;
}

/** requestAnimationFrame driver around FixedTimestep. */
export class GameLoop {
  readonly timestep = new FixedTimestep();
  private handle = 0;
  private last = 0;
  paused = false;

  constructor(private readonly callbacks: LoopCallbacks) {}

  start(): void {
    this.last = performance.now();
    const frame = (now: number): void => {
      this.handle = requestAnimationFrame(frame);
      // The first frame after start() can carry a timestamp from before it.
      const delta = Math.min(0.25, Math.max(0, now - this.last) / 1000);
      this.last = now;
      let alpha = 1;
      if (!this.paused) {
        const step = this.timestep.advance(delta);
        for (let i = 0; i < step.ticks; i++) this.callbacks.tick();
        alpha = step.alpha;
      }
      this.callbacks.render(alpha, delta);
    };
    this.handle = requestAnimationFrame(frame);
  }

  stop(): void {
    cancelAnimationFrame(this.handle);
  }
}
