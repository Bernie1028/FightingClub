/**
 * Pure input buffer. Holds the recent direction history (for motions such as 66 / 63214)
 * and the latest attack command for BUFFER_FRAMES so strings and punishes feel responsive.
 */
import type { CommandButton, Direction, Motion } from '../engine/types';

/** Buttons as seen on screen; left/right are resolved to back/forward by the engine. */
export interface RawInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  p: boolean;
  k: boolean;
  h: boolean;
  t: boolean;
  /** Dedicated sidestep key (same as double-tapping up/down). */
  step: boolean;
}

export const EMPTY_INPUT: RawInput = Object.freeze({
  left: false,
  right: false,
  up: false,
  down: false,
  p: false,
  k: false,
  h: false,
  t: false,
  step: false,
});

/** Commands stay valid this long after the press (spec asks for 8–12F). */
export const BUFFER_FRAMES = 10;
/** P and K pressed within this many frames count as P+K. */
export const CHORD_FRAMES = 3;
const HISTORY_LENGTH = 14;
const TAP_MAX_FRAMES = 12;
const TAP_GAP_FRAMES = 10;
const MOTION_WINDOW_FRAMES = 32;
const MOTION_END_GRACE = 8;
const DASH_ATTACK_GRACE = 14;

interface DirectionRun {
  dir: Direction;
  frames: number;
}

export interface BufferedCommand {
  button: CommandButton;
  dir: Direction;
  motions: readonly Motion[];
  age: number;
}

export interface InputBufferState {
  held: RawInput;
  dir: Direction;
  history: readonly DirectionRun[];
  command: BufferedCommand | null;
  /** -1 = into the screen, 1 = toward the camera. */
  sidestep: { dir: -1 | 1; age: number } | null;
  dash: { kind: 'forward' | 'back'; age: number } | null;
}

export function createInputBuffer(): InputBufferState {
  return {
    held: EMPTY_INPUT,
    dir: 5,
    history: [{ dir: 5, frames: 1 }],
    command: null,
    sidestep: null,
    dash: null,
  };
}

export function toDirection(raw: RawInput, facingRight: boolean): Direction {
  const horizontal = Number(raw.right) - Number(raw.left);
  const x = facingRight ? horizontal : -horizontal;
  const y = Number(raw.up) - Number(raw.down);
  return (5 + x + y * 3) as Direction;
}

function pushDirection(history: readonly DirectionRun[], dir: Direction): DirectionRun[] {
  const last = history[history.length - 1];
  if (last && last.dir === dir) {
    return [...history.slice(0, -1), { dir, frames: last.frames + 1 }];
  }
  return [...history, { dir, frames: 1 }].slice(-HISTORY_LENGTH);
}

/** Frames since the second tap of a double-tap began, or null if there is none. */
export function doubleTapAge(history: readonly DirectionRun[], dir: Direction): number | null {
  let age = 0;
  for (let i = history.length - 1; i >= 2; i--) {
    const run = history[i]!;
    age += run.frames;
    if (run.dir !== dir) continue;
    const gap = history[i - 1]!;
    const first = history[i - 2]!;
    const isDoubleTap =
      gap.dir === 5 && gap.frames <= TAP_GAP_FRAMES && first.dir === dir && first.frames <= TAP_MAX_FRAMES;
    return isDoubleTap ? age : null;
  }
  return null;
}

/** Half-circle check on the cardinal directions; diagonals may be skipped on a keyboard. */
export function matchesHalfCircle(history: readonly DirectionRun[], from: 4 | 6, to: 4 | 6): boolean {
  const sequence: Direction[] = [to, 2, from];
  let step = 0;
  let elapsed = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const run = history[i]!;
    if (step === 0 && elapsed > MOTION_END_GRACE) return false;
    if (elapsed > MOTION_WINDOW_FRAMES) return false;
    if (run.dir === sequence[step]) {
      step += 1;
      if (step === sequence.length) return true;
    }
    elapsed += run.frames;
  }
  return false;
}

function detectMotions(history: readonly DirectionRun[]): Motion[] {
  const motions: Motion[] = [];
  const dashAge = doubleTapAge(history, 6);
  if (dashAge !== null && dashAge <= DASH_ATTACK_GRACE) motions.push('66');
  if (matchesHalfCircle(history, 6, 4)) motions.push('63214');
  if (matchesHalfCircle(history, 4, 6)) motions.push('41236');
  return motions;
}

function pressedButton(prev: RawInput, next: RawInput): CommandButton | null {
  const p = next.p && !prev.p;
  const k = next.k && !prev.k;
  if (next.t && !prev.t) return 'T';
  if (next.h && !prev.h) return 'H';
  if (p && k) return 'PK';
  if (p) return 'P';
  if (k) return 'K';
  return null;
}

function isLateChord(command: BufferedCommand | null, button: CommandButton): boolean {
  if (!command || command.age > CHORD_FRAMES) return false;
  return (command.button === 'P' && button === 'K') || (command.button === 'K' && button === 'P');
}

/**
 * Record one tick of input. `frozen` (hitstop) stops commands from ageing, so inputs made
 * during the freeze still come out afterwards.
 */
export function pushInput(
  prev: InputBufferState,
  raw: RawInput,
  facingRight: boolean,
  frozen: boolean,
): InputBufferState {
  const dir = toDirection(raw, facingRight);
  const history = pushDirection(prev.history, dir);
  const ageBy = frozen ? 0 : 1;
  const alive = <T extends { age: number }>(entry: T | null): T | null =>
    entry && entry.age + ageBy <= BUFFER_FRAMES ? { ...entry, age: entry.age + ageBy } : null;

  let command = alive(prev.command);
  const button = pressedButton(prev.held, raw);
  if (button) {
    const chord = isLateChord(prev.command, button);
    command = { button: chord ? 'PK' : button, dir, motions: detectMotions(history), age: 0 };
  }

  let sidestep = alive(prev.sidestep);
  if (raw.step && !prev.held.step) sidestep = { dir: raw.down ? 1 : -1, age: 0 };
  else if (doubleTapAge(history, 8) === 1) sidestep = { dir: -1, age: 0 };
  else if (doubleTapAge(history, 2) === 1) sidestep = { dir: 1, age: 0 };

  let dash = alive(prev.dash);
  if (doubleTapAge(history, 6) === 1) dash = { kind: 'forward', age: 0 };
  else if (doubleTapAge(history, 4) === 1) dash = { kind: 'back', age: 0 };

  return { held: raw, dir, history, command, sidestep, dash };
}
