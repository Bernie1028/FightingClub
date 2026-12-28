import { create } from 'zustand';
import type { Difficulty, DummyBehavior } from '../engine/aiController';
import type { InputDevice } from '../input/InputManager';
import { isQuality, type Quality } from '../rendering/quality';

export type Screen = 'title' | 'select' | 'fight' | 'result';
export type GameMode = 'cpu' | 'versus' | 'practice';

export interface MatchSetup {
  mode: GameMode;
  characters: [string, string];
  difficulty: Difficulty;
  dummy: DummyBehavior;
}

export interface Settings {
  musicOn: boolean;
  musicVolume: number;
  sfxVolume: number;
  quality: Quality;
}

const SETTINGS_KEY = 'moonlit-crimson-settings';
const DEFAULT_SETTINGS: Settings = { musicOn: true, musicVolume: 0.55, sfxVolume: 0.8, quality: 'high' };

const volume = (value: unknown, fallback: number): number =>
  typeof value === 'number' && value >= 0 && value <= 1 ? value : fallback;

/** Stored settings come from outside the app, so every field is checked. */
export function parseSettings(raw: string | null): Settings {
  if (!raw) return DEFAULT_SETTINGS;
  try {
    const data = JSON.parse(raw) as Partial<Record<keyof Settings, unknown>> | null;
    if (typeof data !== 'object' || data === null) return DEFAULT_SETTINGS;
    return {
      musicOn: typeof data.musicOn === 'boolean' ? data.musicOn : DEFAULT_SETTINGS.musicOn,
      musicVolume: volume(data.musicVolume, DEFAULT_SETTINGS.musicVolume),
      sfxVolume: volume(data.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
      quality: isQuality(data.quality) ? data.quality : DEFAULT_SETTINGS.quality,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Storage can be blocked (private mode, embedded views); the game then just forgets settings. */
function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function saveSettings(settings: Settings): void {
  try {
    storage()?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (error) {
    console.warn('Settings could not be saved.', error);
  }
}

export interface Panels {
  moves: boolean;
  frames: boolean;
  boxes: boolean;
  help: boolean;
}

interface AppState {
  screen: Screen;
  setup: MatchSetup;
  settings: Settings;
  panels: Panels;
  paused: boolean;
  device: InputDevice;
  loading: boolean;
  setScreen(screen: Screen): void;
  updateSetup(change: Partial<MatchSetup>): void;
  updateSettings(change: Partial<Settings>): void;
  togglePanel(panel: keyof Panels): void;
  setPaused(paused: boolean): void;
  setDevice(device: InputDevice): void;
  setLoading(loading: boolean): void;
}

export const useAppStore = create<AppState>()((set, get) => ({
  screen: 'title',
  setup: { mode: 'cpu', characters: ['ao_kannazuki', 'scarlett_walker'], difficulty: 'normal', dummy: 'stand' },
  settings: parseSettings(typeof window === 'undefined' ? null : (storage()?.getItem(SETTINGS_KEY) ?? null)),
  panels: { moves: false, frames: false, boxes: false, help: true },
  paused: false,
  device: 'keyboard',
  loading: true,
  setScreen: (screen) => set({ screen, paused: false }),
  updateSetup: (change) => set({ setup: { ...get().setup, ...change } }),
  updateSettings: (change) => {
    const settings = { ...get().settings, ...change };
    set({ settings });
    saveSettings(settings);
  },
  togglePanel: (panel) => set({ panels: { ...get().panels, [panel]: !get().panels[panel] } }),
  setPaused: (paused) => set({ paused }),
  setDevice: (device) => set({ device }),
  setLoading: (loading) => set({ loading }),
}));
