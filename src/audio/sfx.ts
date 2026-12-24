/** Procedural sound effects. Each one layers a transient, a body and a tail. */
export type SfxId =
  | 'swingLight' | 'swingHeavy' | 'hitLight' | 'hitHeavy' | 'hitCounter' | 'hitHiCounter'
  | 'block' | 'guardBreak' | 'hold' | 'grab' | 'slam' | 'land' | 'clash' | 'armor'
  | 'railBreak' | 'fallLand' | 'stone' | 'wall' | 'step' | 'gong' | 'taiko' | 'chime'
  | 'uiMove' | 'uiConfirm' | 'uiBack';

export interface Voice {
  ctx: BaseAudioContext;
  out: AudioNode;
  noise: AudioBuffer;
  at: number;
}

type Synth = (voice: Voice) => void;

const FLOOR = 0.0001;

function envelope({ ctx, out, at }: Voice, peak: number, attack: number, decay: number): GainNode {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(FLOOR, at);
  gain.gain.exponentialRampToValueAtTime(peak, at + attack);
  gain.gain.exponentialRampToValueAtTime(FLOOR, at + attack + decay);
  gain.connect(out);
  return gain;
}

interface ToneSpec { from: number; to?: number; peak: number; decay: number; attack?: number; type?: OscillatorType; delay?: number }

/** Pitched body: a sine that drops reads as weight, a steady one as metal or wood. */
function tone(voice: Voice, { from, to = from, peak, decay, attack = 0.002, type = 'sine', delay = 0 }: ToneSpec): void {
  const v = { ...voice, at: voice.at + delay };
  const osc = v.ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, v.at);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), v.at + decay * 0.7);
  osc.connect(envelope(v, peak, attack, decay));
  osc.start(v.at);
  osc.stop(v.at + attack + decay + 0.02);
}

interface NoiseSpec { filter: BiquadFilterType; from: number; to?: number; q?: number; peak: number; decay: number; attack?: number; delay?: number }

function noise(voice: Voice, { filter, from, to = from, q = 0.8, peak, decay, attack = 0.001, delay = 0 }: NoiseSpec): void {
  const v = { ...voice, at: voice.at + delay };
  const source = v.ctx.createBufferSource();
  source.buffer = v.noise;
  source.loop = true;
  const biquad = v.ctx.createBiquadFilter();
  biquad.type = filter;
  biquad.Q.value = q;
  biquad.frequency.setValueAtTime(from, v.at);
  biquad.frequency.exponentialRampToValueAtTime(to, v.at + attack + decay);
  source.connect(biquad).connect(envelope(v, peak, attack, decay));
  source.start(v.at, Math.random() * (v.noise.duration - 0.1));
  source.stop(v.at + attack + decay + 0.02);
}

/** Inharmonic partials: bells, gongs and struck blades. */
function metal(voice: Voice, base: number, ratios: readonly number[], peak: number, decay: number): void {
  ratios.forEach((ratio, i) => tone(voice, { from: base * ratio, to: base * ratio * 0.998, peak: peak / (1 + i * 0.7), decay: decay / (1 + i * 0.35) }));
}

function splinters(voice: Voice, count: number, spread: number, peak: number): void {
  for (let i = 0; i < count; i++) {
    const delay = Math.random() ** 1.6 * spread;
    noise(voice, { filter: 'bandpass', from: 700 + Math.random() * 2600, q: 5, peak: peak * (0.4 + Math.random() * 0.6), decay: 0.03 + Math.random() * 0.06, delay });
  }
}

const taiko = (v: Voice, peak = 0.9): void => {
  tone(v, { from: 150, to: 52, peak, decay: 0.55 });
  tone(v, { from: 236, to: 96, peak: peak * 0.35, decay: 0.18 });
  noise(v, { filter: 'lowpass', from: 1400, to: 200, peak: peak * 0.4, decay: 0.05 });
};

const slap = (v: Voice, peak: number, brightness: number): void => {
  noise(v, { filter: 'highpass', from: brightness, peak, decay: 0.035 });
  noise(v, { filter: 'bandpass', from: 1700, to: 500, q: 0.9, peak: peak * 1.2, decay: 0.09 });
};

export const SYNTHS: Readonly<Record<SfxId, Synth>> = {
  swingLight: (v) => noise(v, { filter: 'bandpass', from: 700, to: 2400, q: 1.6, peak: 0.5, attack: 0.045, decay: 0.09 }),
  swingHeavy: (v) => {
    noise(v, { filter: 'bandpass', from: 300, to: 1500, q: 1.3, peak: 0.7, attack: 0.07, decay: 0.15 });
    noise(v, { filter: 'highpass', from: 3500, peak: 0.05, attack: 0.08, decay: 0.08 });
  },
  hitLight: (v) => {
    slap(v, 0.4, 2600);
    tone(v, { from: 210, to: 85, peak: 0.55, decay: 0.12 });
  },
  hitHeavy: (v) => {
    slap(v, 0.55, 1900);
    tone(v, { from: 165, to: 46, peak: 0.95, decay: 0.3 });
    noise(v, { filter: 'lowpass', from: 900, to: 120, peak: 0.5, decay: 0.2 });
  },
  hitCounter: (v) => {
    SYNTHS.hitHeavy(v);
    metal(v, 880, [1, 2.76], 0.12, 0.4);
  },
  hitHiCounter: (v) => {
    SYNTHS.hitHeavy(v);
    taiko(v, 0.8);
    metal(v, 620, [1, 1.51, 2.76, 4.1], 0.2, 1);
  },
  block: (v) => {
    noise(v, { filter: 'bandpass', from: 1100, to: 420, q: 1.4, peak: 0.5, decay: 0.07 });
    tone(v, { from: 300, to: 170, peak: 0.35, decay: 0.08, type: 'triangle' });
  },
  guardBreak: (v) => {
    SYNTHS.hitHeavy(v);
    noise(v, { filter: 'highpass', from: 2400, to: 5200, peak: 0.45, decay: 0.4 });
    metal(v, 1240, [1, 1.34, 1.83, 2.7], 0.16, 0.5);
    splinters(v, 10, 0.25, 0.25);
  },
  hold: (v) => {
    noise(v, { filter: 'bandpass', from: 5200, to: 1800, q: 2, peak: 0.35, decay: 0.16 });
    metal(v, 1318, [1, 1.5, 2.67], 0.2, 0.9);
    tone(v, { from: 120, to: 60, peak: 0.5, decay: 0.25 });
  },
  grab: (v) => {
    noise(v, { filter: 'bandpass', from: 900, to: 380, q: 0.9, peak: 0.4, attack: 0.012, decay: 0.12 });
    tone(v, { from: 130, to: 80, peak: 0.3, decay: 0.1 });
  },
  slam: (v) => {
    taiko(v, 1);
    noise(v, { filter: 'lowpass', from: 700, to: 90, peak: 0.8, decay: 0.32 });
    splinters(v, 5, 0.12, 0.2);
  },
  land: (v) => {
    tone(v, { from: 120, to: 50, peak: 0.55, decay: 0.2 });
    noise(v, { filter: 'lowpass', from: 600, to: 150, peak: 0.35, decay: 0.14 });
  },
  clash: (v) => {
    SYNTHS.grab(v);
    metal(v, 740, [1, 1.41], 0.14, 0.3);
  },
  armor: (v) => {
    tone(v, { from: 190, to: 110, peak: 0.6, decay: 0.16, type: 'triangle' });
    metal(v, 330, [1, 2.2], 0.12, 0.3);
  },
  railBreak: (v) => {
    noise(v, { filter: 'bandpass', from: 1500, to: 300, q: 0.7, peak: 1, decay: 0.28 });
    tone(v, { from: 180, to: 40, peak: 0.9, decay: 0.5 });
    splinters(v, 34, 0.95, 0.55);
  },
  fallLand: (v) => {
    SYNTHS.slam(v);
    tone(v, { from: 70, to: 28, peak: 0.9, decay: 0.9 });
    splinters(v, 14, 0.6, 0.3);
  },
  stone: (v) => {
    noise(v, { filter: 'lowpass', from: 2600, to: 200, peak: 0.9, decay: 0.4 });
    tone(v, { from: 140, to: 48, peak: 0.8, decay: 0.35 });
    splinters(v, 22, 0.7, 0.35);
  },
  wall: (v) => {
    tone(v, { from: 170, to: 62, peak: 0.85, decay: 0.3 });
    noise(v, { filter: 'bandpass', from: 700, to: 220, peak: 0.7, decay: 0.16 });
    splinters(v, 6, 0.2, 0.2);
  },
  step: (v) => noise(v, { filter: 'bandpass', from: 420, to: 1100, q: 0.9, peak: 0.4, attack: 0.02, decay: 0.12 }),
  gong: (v) => {
    metal(v, 92, [1, 1.48, 2.09, 2.74, 3.9, 5.2], 0.6, 3.6);
    noise(v, { filter: 'bandpass', from: 900, to: 260, peak: 0.3, attack: 0.02, decay: 1.2 });
  },
  taiko: (v) => taiko(v, 1),
  chime: (v) => metal(v, 2093, [1, 2.4, 3.9], 0.08, 1.8),
  uiMove: (v) => tone(v, { from: 980, to: 860, peak: 0.12, decay: 0.05, type: 'triangle' }),
  uiConfirm: (v) => {
    tone(v, { from: 587, peak: 0.2, decay: 0.16, type: 'triangle' });
    tone(v, { from: 880, peak: 0.2, decay: 0.3, type: 'triangle', delay: 0.06 });
  },
  uiBack: (v) => tone(v, { from: 440, to: 290, peak: 0.18, decay: 0.14, type: 'triangle' }),
};
