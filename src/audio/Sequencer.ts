/** Look-ahead scheduler: a slow timer queues notes on the precise audio clock. */
import type { Instruments } from './instruments';
import { type Note, TRACKS, type TrackId } from './score';

const LOOK_AHEAD_SECONDS = 0.3;
const TIMER_MS = 70;

export class Sequencer {
  private timer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private nextTime = 0;
  private byStep: Note[][] = [];

  constructor(private readonly ctx: AudioContext, private readonly instruments: Instruments) {}

  play(id: TrackId): void {
    this.stop();
    const track = TRACKS[id];
    this.byStep = Array.from({ length: track.steps }, (_, step) => track.notes.filter((note) => note.step === step));
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    const stepSeconds = 60 / track.bpm / 4;
    const schedule = (): void => {
      if (this.ctx.state !== 'running') return;
      // After a stall (background tab) jump forward instead of firing a burst of late notes.
      if (this.nextTime < this.ctx.currentTime) this.nextTime = this.ctx.currentTime + 0.05;
      while (this.nextTime < this.ctx.currentTime + LOOK_AHEAD_SECONDS) {
        for (const note of this.byStep[this.step] ?? []) this.instruments.play(note, this.nextTime, stepSeconds);
        this.step = (this.step + 1) % track.steps;
        this.nextTime += stepSeconds;
      }
    };
    schedule();
    this.timer = setInterval(schedule, TIMER_MS);
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }
}
