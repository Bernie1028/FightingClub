/** Synthesised Japanese instruments used by the sequencer. */
import type { Instrument, Note } from './score';
import { SYNTHS, type Voice } from './sfx';

const frequency = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** Karplus–Strong plucked string, rendered once per pitch and cached by the caller. */
export function pluckBuffer(ctx: BaseAudioContext, midi: number, kind: 'shamisen' | 'koto'): AudioBuffer {
  const rate = ctx.sampleRate;
  const seconds = kind === 'koto' ? 2.2 : 0.7;
  const damping = kind === 'koto' ? 0.4985 : 0.49;
  const buffer = ctx.createBuffer(1, Math.floor(rate * seconds), rate);
  const data = buffer.getChannelData(0);
  const period = Math.max(2, Math.round(rate / frequency(midi) - 0.5));
  let smooth = 0;
  for (let i = 0; i < period; i++) {
    const raw = Math.random() * 2 - 1;
    // The koto is plucked softly; the shamisen's plectrum keeps the harsh attack.
    smooth = kind === 'koto' ? smooth * 0.5 + raw * 0.5 : raw;
    data[i] = smooth;
  }
  for (let i = period; i < data.length; i++) data[i] = (data[i - period]! + data[i - period + 1]!) * damping;
  const fade = Math.floor(rate * 0.03);
  for (let i = 0; i < fade; i++) data[data.length - 1 - i] = data[data.length - 1 - i]! * (i / fade);
  return buffer;
}

export class Instruments {
  private readonly strings = new Map<string, AudioBuffer>();

  constructor(private readonly ctx: BaseAudioContext, private readonly out: AudioNode, private readonly noise: AudioBuffer) {}

  play(note: Note, at: number, stepSeconds: number): void {
    const players: Readonly<Record<Instrument, () => void>> = {
      shamisen: () => this.pluck('shamisen', note, at, 0.5),
      koto: () => this.pluck('koto', note, at, 0.6),
      flute: () => this.flute(note, at, note.length * stepSeconds),
      bass: () => this.bass(note, at, note.length * stepSeconds),
      taiko: () => this.drum('taiko', note.velocity * 0.6, at),
      shime: () => this.shime(note.velocity, at),
      kane: () => this.drum('chime', note.velocity, at),
    };
    players[note.instrument]();
  }

  private gain(value: number): GainNode {
    const node = this.ctx.createGain();
    node.gain.value = value;
    node.connect(this.out);
    return node;
  }

  private pluck(kind: 'shamisen' | 'koto', note: Note, at: number, level: number): void {
    const key = `${kind}${note.pitch}`;
    const buffer = this.strings.get(key) ?? pluckBuffer(this.ctx, note.pitch, kind);
    this.strings.set(key, buffer);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.gain(note.velocity * level));
    source.start(at);
  }

  private flute(note: Note, at: number, seconds: number): void {
    const { ctx } = this;
    const pitch = frequency(note.pitch);
    const out = this.gain(0);
    const peak = note.velocity * 0.22;
    out.gain.setValueAtTime(0, at);
    out.gain.linearRampToValueAtTime(peak, at + 0.09);
    out.gain.setValueAtTime(peak, at + Math.max(0.1, seconds - 0.12));
    out.gain.linearRampToValueAtTime(0, at + seconds + 0.08);
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    // Shakuhachi-style scoop into the note, then a slow vibrato.
    osc.frequency.setValueAtTime(pitch * 0.955, at);
    osc.frequency.exponentialRampToValueAtTime(pitch, at + 0.11);
    const vibrato = ctx.createOscillator();
    vibrato.frequency.value = 5.2;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, at);
    depth.gain.linearRampToValueAtTime(pitch * 0.009, at + 0.5);
    vibrato.connect(depth).connect(osc.frequency);
    const breath = ctx.createBufferSource();
    breath.buffer = this.noise;
    breath.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = pitch * 2;
    band.Q.value = 3;
    const air = ctx.createGain();
    air.gain.value = 0.35;
    breath.connect(band).connect(air).connect(out);
    osc.connect(out);
    for (const node of [osc, vibrato, breath]) {
      node.start(at);
      node.stop(at + seconds + 0.1);
    }
  }

  private bass(note: Note, at: number, seconds: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = frequency(note.pitch);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(700, at);
    filter.frequency.exponentialRampToValueAtTime(140, at + seconds);
    const out = this.gain(0);
    out.gain.setValueAtTime(note.velocity * 0.32, at);
    out.gain.exponentialRampToValueAtTime(0.001, at + seconds);
    osc.connect(filter).connect(out);
    osc.start(at);
    osc.stop(at + seconds + 0.02);
  }

  private drum(id: 'taiko' | 'chime', level: number, at: number): void {
    const voice: Voice = { ctx: this.ctx, out: this.gain(level), noise: this.noise, at };
    SYNTHS[id](voice);
  }

  private shime(velocity: number, at: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, at);
    osc.frequency.exponentialRampToValueAtTime(380, at + 0.06);
    const out = this.gain(0);
    out.gain.setValueAtTime(velocity * 0.16, at);
    out.gain.exponentialRampToValueAtTime(0.001, at + 0.09);
    osc.connect(out);
    osc.start(at);
    osc.stop(at + 0.1);
  }
}
