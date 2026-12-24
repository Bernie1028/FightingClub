/** Lowers render resolution when frames keep missing 60 FPS. Pure logic, no renderer access. */
const WINDOW_FRAMES = 45;
const SLOW_FRAME_SECONDS = 1 / 50;
/** Longer gaps are tab switches or loading, not rendering cost. */
const IGNORE_ABOVE_SECONDS = 0.12;
const STEP = 0.84;
const MIN_SCALE = 0.5;

export class ResolutionGovernor {
  private total = 0;
  private frames = 0;
  private current = 1;

  get scale(): number {
    return this.current;
  }

  reset(): void {
    this.current = 1;
    this.total = 0;
    this.frames = 0;
  }

  /** Feed real frame time. Returns true when the scale just changed. */
  sample(seconds: number): boolean {
    if (seconds <= 0 || seconds > IGNORE_ABOVE_SECONDS) return false;
    this.total += seconds;
    this.frames += 1;
    if (this.frames < WINDOW_FRAMES) return false;
    const average = this.total / this.frames;
    this.total = 0;
    this.frames = 0;
    if (average <= SLOW_FRAME_SECONDS || this.current <= MIN_SCALE) return false;
    this.current = Math.max(MIN_SCALE, this.current * STEP);
    return true;
  }
}
