/** Glue between engine, renderer, input and HUD. React only starts, pauses and configures it. */
import { GameLoop } from '../core/GameLoop';
import { EMPTY_INPUT, type RawInput } from '../core/InputBuffer';
import { createRng } from '../core/rng';
import { AiController } from '../engine/aiController';
import { createMatch, stepMatch } from '../engine/match';
import type { GameData, GameEvent, MatchState } from '../engine/types';
import type { InputManager } from '../input/InputManager';
import type { Quality } from '../rendering/quality';
import type { MatchSetup } from '../state/appStore';
import { HudPresenter } from './HudPresenter';
import { StageRenderer } from './StageRenderer';

const ROUNDS_TO_WIN = 2;
const ROUND_SECONDS = 60;
const RESULT_DELAY_SECONDS = 2.6;

/** Slow motion per event: time scale and real-time duration. */
const SLOW_MOTION = {
  counter: { scale: 0.55, seconds: 0.18 },
  hiCounter: { scale: 0.3, seconds: 0.4 },
  guardBreak: { scale: 0.35, seconds: 0.45 },
  hold: { scale: 0.4, seconds: 0.4 },
  rail: { scale: 0.35, seconds: 0.5 },
  ko: { scale: 0.25, seconds: 1.1 },
} as const;

export type SessionEventListener = (event: GameEvent, state: MatchState) => void;

export class GameSession {
  private readonly renderer: StageRenderer;
  private readonly hud: HudPresenter;
  private readonly loop: GameLoop;
  private readonly listeners = new Set<SessionEventListener>();
  private state: MatchState;
  private previous: MatchState;
  private setup: MatchSetup;
  private ais: [AiController | null, AiController | null] = [null, null];
  private mode: 'fight' | 'title' = 'title';
  private slow = { scale: 1, remaining: 0 };
  private resultTimer: number | null = null;
  private startToken = 0;
  onMatchOver: () => void = () => {};

  constructor(container: HTMLElement, private readonly data: GameData, private readonly input: InputManager, setup: MatchSetup) {
    this.setup = setup;
    this.renderer = new StageRenderer(container, data);
    this.hud = new HudPresenter(data);
    this.state = this.createIdleState(setup.characters);
    this.previous = this.state;
    this.loop = new GameLoop({ tick: () => this.tick(), render: (alpha, delta) => this.render(alpha, delta) });
    window.addEventListener('resize', this.handleResize);
  }

  private readonly handleResize = (): void => this.renderer.resize();

  onEvent(listener: SessionEventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private createIdleState(characters: [string, string]): MatchState {
    const match = createMatch(this.data, { characters, roundsToWin: ROUNDS_TO_WIN, roundSeconds: ROUND_SECONDS, practice: true });
    return { ...match, phase: 'FIGHT' };
  }

  start(): void {
    this.loop.start();
  }

  /** Attract mode behind the menus: both fighters idle on the deck. */
  async showTitle(): Promise<void> {
    const token = ++this.startToken;
    await this.renderer.setFighters(this.setup.characters);
    if (token !== this.startToken) return;
    this.mode = 'title';
    this.ais = [null, null];
    this.replaceState(this.createIdleState(this.setup.characters));
    this.renderer.resetRound();
  }

  async startMatch(setup: MatchSetup): Promise<void> {
    const token = ++this.startToken;
    this.setup = setup;
    await this.renderer.setFighters(setup.characters);
    if (token !== this.startToken) return;
    const isPractice = setup.mode === 'practice';
    this.mode = 'fight';
    this.setDummy(setup);
    this.replaceState(
      createMatch(this.data, { characters: setup.characters, roundsToWin: ROUNDS_TO_WIN, roundSeconds: ROUND_SECONDS, practice: isPractice }),
    );
    this.setPaused(false);
  }

  /** Swap the opponent brain; also used live from the practice menu. */
  setDummy(setup: MatchSetup): void {
    this.setup = setup;
    const seed = (Date.now() ^ (this.state.frame * 7919)) >>> 0;
    const isVersus = setup.mode === 'versus';
    const behavior = setup.mode === 'practice' ? setup.dummy : 'cpu';
    this.ais = [null, isVersus ? null : new AiController(this.data, createRng(seed), setup.difficulty, behavior)];
  }

  private replaceState(state: MatchState): void {
    this.state = state;
    this.previous = state;
    this.slow = { scale: 1, remaining: 0 };
    this.resultTimer = null;
    this.loop.timestep.reset();
    this.hud.reset(state);
  }

  setPaused(paused: boolean): void {
    this.loop.paused = paused;
  }

  setQuality(quality: Quality): void {
    this.renderer.setQuality(quality);
  }

  setDebug(options: { boxes: boolean; frames: boolean }): void {
    this.renderer.setDebugBoxes(options.boxes);
    this.hud.showReadouts = options.frames;
  }

  private readInputs(): [RawInput, RawInput] {
    if (this.mode === 'title') return [EMPTY_INPUT, EMPTY_INPUT];
    const humans = this.input.read(this.setup.mode === 'versus');
    return [this.ais[0]?.next(this.state, 0) ?? humans[0], this.ais[1]?.next(this.state, 1) ?? humans[1]];
  }

  private tick(): void {
    this.previous = this.state;
    this.state = stepMatch(this.data, this.state, this.readInputs());
    if (this.mode === 'title') return;
    for (const event of this.state.events) {
      this.renderer.handleEvent(event, this.state);
      this.hud.handleEvent(event, this.state);
      this.triggerSlowMotion(event);
      if (event.type === 'matchEnd') this.resultTimer = RESULT_DELAY_SECONDS;
      for (const listener of this.listeners) listener(event, this.state);
    }
    this.hud.sync(this.state);
  }

  private triggerSlowMotion(event: GameEvent): void {
    const pick = (): { scale: number; seconds: number } | null => {
      if (event.type === 'ko') return SLOW_MOTION.ko;
      if (event.type === 'railBreak') return SLOW_MOTION.rail;
      if (event.type === 'guardBreak') return SLOW_MOTION.guardBreak;
      if (event.type === 'holdSuccess') return SLOW_MOTION.hold;
      if (event.type !== 'hit' && event.type !== 'throwStart') return null;
      if (event.counter === 'HI_COUNTER') return SLOW_MOTION.hiCounter;
      return event.counter === 'COUNTER' ? SLOW_MOTION.counter : null;
    };
    const slow = pick();
    if (slow) this.slow = { scale: slow.scale, remaining: Math.max(this.slow.remaining, slow.seconds) };
  }

  private render(alpha: number, realDelta: number): void {
    this.input.pollMenus();
    const isPaused = this.loop.paused;
    if (!isPaused && this.slow.remaining > 0) this.slow = { ...this.slow, remaining: this.slow.remaining - realDelta };
    const scale = this.slow.remaining > 0 ? this.slow.scale : 1;
    this.loop.timestep.setTimeScale(scale);
    const delta = isPaused ? 0 : realDelta;
    this.renderer.render(this.previous, this.state, alpha, delta * scale, delta, this.mode);
    if (this.resultTimer !== null && !isPaused) {
      this.resultTimer -= realDelta;
      if (this.resultTimer <= 0) {
        this.resultTimer = null;
        this.onMatchOver();
      }
    }
  }

  /** Read-only snapshot for tools and automated checks. */
  get snapshot(): MatchState {
    return this.state;
  }

  dispose(): void {
    this.startToken += 1;
    this.loop.stop();
    window.removeEventListener('resize', this.handleResize);
    this.listeners.clear();
    this.hud.dispose();
    this.renderer.dispose();
  }
}
