/** Application-level flow: screens, pausing, audio and settings around one GameSession. */
import { AudioManager } from '../audio/AudioManager';
import { GAME_DATA } from '../data/gameData';
import { InputManager, type MenuEvent } from '../input/InputManager';
import { type MatchSetup, useAppStore } from '../state/appStore';
import { GameSession } from './GameSession';

export class GameController {
  readonly input = new InputManager();
  readonly audio: AudioManager;
  readonly session: GameSession;
  private isBusy = false;
  private readonly cleanups: (() => void)[] = [];

  constructor(container: HTMLElement) {
    const { setup, settings } = useAppStore.getState();
    this.audio = new AudioManager(GAME_DATA, settings);
    this.session = new GameSession(container, GAME_DATA, this.input, setup);
    this.session.setQuality(settings.quality);
    this.session.onMatchOver = () => this.showResult();
    this.input.onDeviceChange = (device) => useAppStore.getState().setDevice(device);
    this.input.onBlur = () => this.pause();
    document.addEventListener('visibilitychange', this.handleVisibility);
    this.cleanups.push(
      this.session.onEvent((event, state) => this.audio.handleEvent(event, state)),
      this.input.onMenu((event) => this.handleMenu(event)),
      useAppStore.subscribe((state, before) => {
        if (state.settings !== before.settings) {
          this.audio.applySettings(state.settings);
          if (state.settings.quality !== before.settings.quality) this.session.setQuality(state.settings.quality);
        }
        if (state.panels !== before.panels) this.session.setDebug(state.panels);
      }),
      () => document.removeEventListener('visibilitychange', this.handleVisibility),
    );
  }

  async start(): Promise<void> {
    this.session.start();
    await this.toTitle();
  }

  private readonly handleVisibility = (): void => {
    this.audio.setHidden(document.hidden);
    if (document.hidden) this.pause();
  };

  private handleMenu(event: MenuEvent): void {
    const { screen, paused, togglePanel } = useAppStore.getState();
    if (screen !== 'fight') return;
    if (event === 'pause') return paused ? this.resume() : this.pause();
    if (!paused && (event === 'moves' || event === 'frames' || event === 'boxes' || event === 'help')) togglePanel(event);
  }

  private async load(task: () => Promise<void>): Promise<void> {
    const { setLoading } = useAppStore.getState();
    if (this.isBusy) return;
    this.isBusy = true;
    setLoading(true);
    // Let the loading screen paint before the models are built.
    await new Promise((resolve) => setTimeout(resolve, 40));
    try {
      await task();
    } finally {
      this.isBusy = false;
      setLoading(false);
    }
  }

  async startFight(): Promise<void> {
    const { setup, setScreen } = useAppStore.getState();
    await this.load(async () => {
      await this.session.startMatch(setup);
      setScreen('fight');
      this.input.captureKeys = true;
      this.input.ignoreHeldButtons();
      this.audio.setDucked(false);
      this.audio.playMusic('battle');
    });
  }

  async toTitle(): Promise<void> {
    this.input.captureKeys = false;
    await this.load(async () => {
      await this.enterMenus();
      useAppStore.getState().setScreen('title');
    });
  }

  async toSelect(): Promise<void> {
    this.input.captureKeys = false;
    const { screen, setScreen } = useAppStore.getState();
    if (screen !== 'title') await this.enterMenus();
    setScreen('select');
  }

  private async enterMenus(): Promise<void> {
    await this.session.showTitle();
    this.session.setPaused(false);
    this.audio.setDucked(false);
    this.audio.playMusic('title');
  }

  private showResult(): void {
    this.input.captureKeys = false;
    this.audio.setDucked(true);
    useAppStore.getState().setScreen('result');
  }

  pause(): void {
    const { screen, paused, loading, setPaused } = useAppStore.getState();
    if (screen !== 'fight' || paused || loading) return;
    this.input.captureKeys = false;
    this.session.setPaused(true);
    this.audio.setDucked(true);
    setPaused(true);
  }

  resume(): void {
    const { setup, setPaused } = useAppStore.getState();
    this.input.captureKeys = true;
    this.input.ignoreHeldButtons();
    if (setup.mode === 'practice') this.session.setDummy(setup);
    this.session.setPaused(false);
    this.audio.setDucked(false);
    setPaused(false);
  }

  updateSetup(change: Partial<MatchSetup>): void {
    useAppStore.getState().updateSetup(change);
  }

  dispose(): void {
    for (const cleanup of this.cleanups) cleanup();
    this.session.dispose();
    this.audio.dispose();
    this.input.dispose();
  }
}
