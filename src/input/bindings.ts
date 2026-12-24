import type { RawInput } from '../core/InputBuffer';

export type GameAction = keyof RawInput | 'pk';
export type KeyBindings = Readonly<Record<GameAction, readonly string[]>>;

/** Single player: left hand moves, right hand attacks. Arrow keys also move. */
export const SOLO_KEYS: KeyBindings = {
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  p: ['KeyJ'],
  k: ['KeyK'],
  h: ['KeyL'],
  t: ['KeyI'],
  pk: ['KeyU'],
  step: ['Space'],
};

export const DUO_KEYS_P1: KeyBindings = {
  left: ['KeyA'],
  right: ['KeyD'],
  up: ['KeyW'],
  down: ['KeyS'],
  p: ['KeyF'],
  k: ['KeyG'],
  h: ['KeyH'],
  t: ['KeyT'],
  pk: ['KeyR'],
  step: ['KeyV'],
};

/** Laptop keys and numpad both work. */
export const DUO_KEYS_P2: KeyBindings = {
  left: ['ArrowLeft'],
  right: ['ArrowRight'],
  up: ['ArrowUp'],
  down: ['ArrowDown'],
  p: ['KeyK', 'Numpad1'],
  k: ['KeyL', 'Numpad2'],
  h: ['Semicolon', 'Numpad3'],
  t: ['KeyO', 'Numpad5'],
  pk: ['KeyP', 'Numpad6'],
  step: ['Slash', 'Numpad0'],
};

/** Standard-mapping gamepad button indices. */
export const PAD_BUTTONS: Readonly<Record<GameAction, readonly number[]>> = {
  left: [14],
  right: [15],
  up: [12],
  down: [13],
  p: [2],
  k: [3],
  h: [0],
  t: [1],
  pk: [5, 7],
  step: [4, 6],
};

export const PAD_LABELS: Readonly<Record<GameAction, string>> = {
  left: '←',
  right: '→',
  up: '↑',
  down: '↓',
  p: 'X / □',
  k: 'Y / △',
  h: 'A / ✕',
  t: 'B / ○',
  pk: 'RB / R1',
  step: 'LB / L1',
};

const KEY_NAMES: Readonly<Record<string, string>> = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Space: 'Space',
  Semicolon: ';',
  Slash: '/',
};

export function keyLabel(code: string): string {
  return KEY_NAMES[code] ?? code.replace(/^Key/, '').replace(/^Numpad/, 'Num ');
}
