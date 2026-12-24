/** Owns the AudioContext. Every sound is synthesised unless a sample file is registered for it. */
import type { GameData, GameEvent, MatchState } from '../engine/types';
import { cuesFor } from './cues';
import { Instruments } from './instruments';
import type { TrackId } from './score';
import { Sequencer } from './Sequencer';
import { SYNTHS, type SfxId } from './sfx';

/**
 * Put .mp3/.ogg files in public/audio/ and list them here to replace the synthesised version:
 *   { hitHeavy: 'audio/hit_heavy.ogg', battle: 'audio/battle.mp3' }
 */
export const SAMPLE_FILES: Readonly<Partial<Record<SfxId | TrackId, string>>> = {};

export interface AudioSettings {
  musicOn: boolean;
  musicVolume: number;
  sfxVolume: number;
}

interface Graph {
  ctx: AudioContext;
  sfx: GainNode;
  music: GainNode;
  duck: GainNode;
  ambience: GainNode;
  noise: AudioBuffer;
  sequencer: Sequencer;
}

const MUSIC_LEVEL = 0.6;
const AMBIENCE_LEVEL = 0.35;
const FADE_SECONDS = 0.12;

function createNoise(ctx: BaseAudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  buffer.getChannelData(0).forEach((_, i, data) => {
    data[i] = Math.random() * 2 - 1;
  });
  return buffer;
}

export class AudioManager {
  private graph: Graph | null = null;
  private track: TrackId | null = null;
  private trackSource: AudioBufferSourceNode | null = null;
  private readonly samples = new Map<string, AudioBuffer>();
  private chimeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly data: GameData, private settings: AudioSettings) {
    // Browsers only allow sound after a user gesture.
    window.addEventListener('pointerdown', this.unlock);
    window.addEventListener('keydown', this.unlock);
  }

  readonly unlock = (): void => {
    if (!this.graph) {
      this.graph = this.createGraph();
      this.applySettings(this.settings);
      this.startAmbience(this.graph);
      void this.loadSamples(this.graph.ctx);
      if (this.track) this.startTrack(this.track);
    }
    if (this.graph.ctx.state === 'suspended' && !document.hidden) {
      this.graph.ctx.resume().catch((error: unknown) => console.warn('Audio could not start.', error));
    }
  };

  private createGraph(): Graph {
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.14;
    limiter.connect(ctx.destination);
    const bus = (target: AudioNode): GainNode => {
      const node = ctx.createGain();
      node.connect(target);
      return node;
    };
    const sfx = bus(limiter);
    const music = bus(limiter);
    const duck = bus(music);
    const ambience = bus(sfx);
    const noise = createNoise(ctx);
    return { ctx, sfx, music, duck, ambience, noise, sequencer: new Sequencer(ctx, new Instruments(ctx, duck, noise)) };
  }

  /** Night wind with a slow swell, plus an occasional wind chime. */
  private startAmbience({ ctx, ambience, noise }: Graph): void {
    ambience.gain.value = AMBIENCE_LEVEL;
    const wind = ctx.createBufferSource();
    wind.buffer = noise;
    wind.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 380;
    filter.Q.value = 0.7;
    const swell = ctx.createOscillator();
    swell.frequency.value = 0.09;
    const depth = ctx.createGain();
    depth.gain.value = 190;
    swell.connect(depth).connect(filter.frequency);
    const level = ctx.createGain();
    level.gain.value = 0.12;
    wind.connect(filter).connect(level).connect(ambience);
    wind.start();
    swell.start();
    const chime = (): void => {
      if (ctx.state === 'running') SYNTHS.chime({ ctx, out: ambience, noise, at: ctx.currentTime });
      this.chimeTimer = setTimeout(chime, 7000 + Math.random() * 11000);
    };
    this.chimeTimer = setTimeout(chime, 4000);
  }

  private async loadSamples(ctx: AudioContext): Promise<void> {
    await Promise.all(
      Object.entries(SAMPLE_FILES).map(async ([id, file]) => {
        try {
          const response = await fetch(`${import.meta.env.BASE_URL}${file}`);
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          this.samples.set(id, await ctx.decodeAudioData(await response.arrayBuffer()));
          if (id === this.track) this.startTrack(this.track);
        } catch (error) {
          console.warn(`Could not load ${file}; keeping the synthesised sound.`, error);
        }
      }),
    );
  }

  play(id: SfxId, delay = 0, gain = 1): void {
    const { graph } = this;
    if (!graph || graph.ctx.state !== 'running' || this.settings.sfxVolume === 0) return;
    const at = graph.ctx.currentTime + delay;
    const out = graph.ctx.createGain();
    out.gain.value = gain;
    out.connect(graph.sfx);
    const sample = this.samples.get(id);
    if (!sample) return SYNTHS[id]({ ctx: graph.ctx, out, noise: graph.noise, at });
    const source = graph.ctx.createBufferSource();
    source.buffer = sample;
    source.connect(out);
    source.start(at);
  }

  handleEvent(event: GameEvent, state: MatchState): void {
    for (const cue of cuesFor(event, state, this.data)) this.play(cue.id, cue.delay, cue.gain);
  }

  playMusic(id: TrackId): void {
    if (this.track === id) return;
    this.track = id;
    if (this.graph) this.startTrack(id);
  }

  private startTrack(id: TrackId): void {
    const { graph } = this;
    if (!graph) return;
    graph.sequencer.stop();
    this.trackSource?.stop();
    this.trackSource = null;
    const sample = this.samples.get(id);
    if (!sample) return graph.sequencer.play(id);
    const source = graph.ctx.createBufferSource();
    source.buffer = sample;
    source.loop = true;
    source.connect(graph.duck);
    source.start();
    this.trackSource = source;
  }

  /** Lower the music behind menus. */
  setDucked(isDucked: boolean): void {
    this.graph?.duck.gain.setTargetAtTime(isDucked ? 0.3 : 1, this.graph.ctx.currentTime, FADE_SECONDS);
  }

  applySettings(settings: AudioSettings): void {
    this.settings = settings;
    if (!this.graph) return;
    const { ctx, music, sfx } = this.graph;
    music.gain.setTargetAtTime(settings.musicOn ? settings.musicVolume * MUSIC_LEVEL : 0, ctx.currentTime, FADE_SECONDS);
    sfx.gain.setTargetAtTime(settings.sfxVolume, ctx.currentTime, 0.02);
  }

  /** Silence everything while the page is in the background. */
  setHidden(isHidden: boolean): void {
    if (!this.graph) return;
    const change = isHidden ? this.graph.ctx.suspend() : this.graph.ctx.resume();
    change.catch((error: unknown) => console.warn('Audio state change failed.', error));
  }

  dispose(): void {
    window.removeEventListener('pointerdown', this.unlock);
    window.removeEventListener('keydown', this.unlock);
    if (this.chimeTimer) clearTimeout(this.chimeTimer);
    this.graph?.sequencer.stop();
    void this.graph?.ctx.close();
    this.graph = null;
  }
}
