/** Lowers render resolution when frames keep missing 60 FPS. Pure logic, no renderer access. */
const WINDOW_FRAMES = 45;
const SLOW_FRAME_SECONDS = 1 / 50;
const FAST_FRAME_SECONDS = 1 / 57;
/** Longer gaps are tab switches or loading, not rendering cost. */
const IGNORE_ABOVE_SECONDS = 0.12;
/** Shader compilation makes the first moments after a change unrepresentative. */
const WARM_UP_FRAMES = 60;
const STEP = 0.84;
const MIN_SCALE = 0.5;
/** Good windows needed before trying a higher resolution again; doubles after every failure. */
const RECOVERY_WINDOWS = 8;
const MAX_RECOVERY_WINDOWS = 128;

export class ResolutionGovernor {
  private total = 0;
  private frames = 0;
  private current = 1;
  private warmUp = WARM_UP_FRAMES;
  private goodWindows = 0;
  private needed = RECOVERY_WINDOWS;
  private justRaised = false;

  get scale(): number {
    return this.current;
  }

  reset(): void {
    this.current = 1;
    this.needed = RECOVERY_WINDOWS;
    this.goodWindows = 0;
    this.justRaised = false;
    this.restart();
  }

  private restart(): void {
    this.total = 0;
    this.frames = 0;
    this.warmUp = WARM_UP_FRAMES;
  }

  /** Feed real frame time. Returns true when the scale just changed. */
  sample(seconds: number): boolean {
    if (seconds <= 0 || seconds > IGNORE_ABOVE_SECONDS) return false;
    if (this.warmUp > 0) {
      this.warmUp -= 1;
      return false;
    }
    this.total += seconds;
    this.frames += 1;
    if (this.frames < WINDOW_FRAMES) return false;
    const average = this.total / this.frames;
    this.total = 0;
    this.frames = 0;
    if (average > SLOW_FRAME_SECONDS) return this.lower();
    return average < FAST_FRAME_SECONDS && this.raise();
  }

  private lower(): boolean {
    this.goodWindows = 0;
    if (this.justRaised) this.needed = Math.min(MAX_RECOVERY_WINDOWS, this.needed * 2);
    this.justRaised = false;
    if (this.current <= MIN_SCALE) return false;
    this.current = Math.max(MIN_SCALE, this.current * STEP);
    this.restart();
    return true;
  }

  private raise(): boolean {
    if (this.current >= 1) return false;
    this.goodWindows += 1;
    if (this.goodWindows < this.needed) return false;
    this.goodWindows = 0;
    this.justRaised = true;
    this.current = Math.min(1, this.current / STEP);
    this.restart();
    return true;
  }
}
