/** Short camera accents layered on top of the normal fight camera. */
export type BeatKind = 'hiCounter' | 'guardBreak' | 'hold' | 'throwImpact' | 'ko';

interface BeatSpec {
  seconds: number;
  /** Fraction of the distance the camera closes in. */
  push: number;
  /** Extra turn around the fighters, radians. */
  orbit: number;
  /** Degrees taken off the field of view. */
  zoom: number;
  lower: number;
}

export interface BeatOffset {
  push: number;
  orbit: number;
  zoom: number;
  lower: number;
}

export const BEATS: Readonly<Record<BeatKind, BeatSpec>> = {
  hiCounter: { seconds: 0.7, push: 0.16, orbit: 0.12, zoom: 3, lower: 0.08 },
  guardBreak: { seconds: 1.05, push: 0.26, orbit: 0.34, zoom: 5, lower: 0.18 },
  hold: { seconds: 0.95, push: 0.24, orbit: -0.32, zoom: 5, lower: 0.14 },
  throwImpact: { seconds: 0.6, push: 0.1, orbit: 0.08, zoom: 2, lower: 0.05 },
  ko: { seconds: 1.7, push: 0.3, orbit: 0.5, zoom: 7, lower: 0.25 },
};

const NONE: BeatOffset = { push: 0, orbit: 0, zoom: 0, lower: 0 };
const ATTACK = 0.14;

const smooth = (t: number): number => t * t * (3 - 2 * t);

/** 0 → 1 quickly, then a long ease back to 0. */
export function beatEnvelope(progress: number): number {
  if (progress <= 0 || progress >= 1) return 0;
  return progress < ATTACK ? smooth(progress / ATTACK) : 1 - smooth((progress - ATTACK) / (1 - ATTACK));
}

export class CinematicBeat {
  private kind: BeatKind | null = null;
  private age = 0;

  /** A bigger moment replaces a smaller one; a smaller one never interrupts. */
  play(kind: BeatKind): void {
    if (this.kind && BEATS[this.kind].seconds > BEATS[kind].seconds) return;
    this.kind = kind;
    this.age = 0;
  }

  stop(): void {
    this.kind = null;
  }

  update(delta: number): BeatOffset {
    if (!this.kind) return NONE;
    const spec = BEATS[this.kind];
    this.age += delta;
    if (this.age >= spec.seconds) this.kind = null;
    const amount = beatEnvelope(this.age / spec.seconds);
    return { push: spec.push * amount, orbit: spec.orbit * amount, zoom: spec.zoom * amount, lower: spec.lower * amount };
  }
}
