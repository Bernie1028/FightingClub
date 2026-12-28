import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { InputManager, type MenuEvent } from '../src/input/InputManager';

interface FakePad {
  index: number;
  connected: boolean;
  axes: number[];
  buttons: { pressed: boolean }[];
}

const createPad = (index: number, pressed: readonly number[] = [], axes = [0, 0]): FakePad => ({
  index,
  connected: true,
  axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })),
});

let pads: FakePad[] = [];
let input: InputManager;
let menu: MenuEvent[];

function key(type: 'keydown' | 'keyup', code: string, extra: Record<string, unknown> = {}): Event {
  const event = Object.assign(new Event(type, { cancelable: true }), { code, ...extra });
  window.dispatchEvent(event);
  return event;
}

beforeEach(() => {
  pads = [];
  menu = [];
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('navigator', { getGamepads: () => pads });
  input = new InputManager();
  input.onMenu((event) => menu.push(event));
});

afterEach(() => {
  input.dispose();
  vi.unstubAllGlobals();
});

describe('keyboard', () => {
  beforeEach(() => {
    input.captureKeys = true;
  });

  test('a tap shorter than one tick is still read once', () => {
    key('keydown', 'KeyJ');
    key('keyup', 'KeyJ');
    expect(input.read(false)[0].p).toBe(true);
    expect(input.read(false)[0].p).toBe(false);
  });

  test('the P+K key presses both buttons', () => {
    key('keydown', 'KeyU');
    expect(input.read(false)[0]).toMatchObject({ p: true, k: true });
  });

  test('two players share one keyboard', () => {
    key('keydown', 'KeyF');
    key('keydown', 'ArrowLeft');
    const [first, second] = input.read(true);
    expect([first.p, first.left, second.p, second.left]).toEqual([true, false, false, true]);
  });

  test('keys are released when the window loses focus', () => {
    const onBlur = vi.fn();
    input.onBlur = onBlur;
    key('keydown', 'KeyD');
    window.dispatchEvent(new Event('blur'));
    expect(input.read(false)[0].right).toBe(false);
    expect(onBlur).toHaveBeenCalledOnce();
  });

  test('browser shortcuts are left alone', () => {
    const event = key('keydown', 'KeyR', { metaKey: true });
    expect(event.defaultPrevented).toBe(false);
  });

  test('Escape pauses in a fight and goes back in a menu', () => {
    key('keydown', 'Escape');
    input.captureKeys = false;
    key('keydown', 'Escape');
    key('keydown', 'ArrowDown');
    expect(menu).toEqual(['pause', 'back', 'down']);
  });
});

describe('gamepad', () => {
  test('buttons and the stick drive the fighter', () => {
    pads = [createPad(0, [2], [0.9, 0])];
    expect(input.read(false)[0]).toMatchObject({ p: true, right: true, left: false });
  });

  test('a single pad belongs to player two, two pads are shared out', () => {
    pads = [createPad(0, [2])];
    expect(input.read(true).map((r) => r.p)).toEqual([false, true]);
    pads = [createPad(0, [2]), createPad(1, [3])];
    expect(input.read(true).map((r) => [r.p, r.k])).toEqual([[true, false], [false, true]]);
  });

  test('menu events fire once per press and switch the hints to the pad', () => {
    const onDeviceChange = vi.fn();
    input.onDeviceChange = onDeviceChange;
    pads = [createPad(0, [0])];
    input.pollMenus();
    input.pollMenus();
    expect(menu).toEqual(['confirm']);
    expect(onDeviceChange).toHaveBeenCalledExactlyOnceWith('gamepad');
  });
});

describe('leaving a menu with the pad', () => {
  test('a button still held from the menu does nothing until it is pressed again', () => {
    pads = [createPad(0, [1, 15])];
    input.ignoreHeldButtons();
    expect(input.read(false)[0]).toMatchObject({ t: false, right: true });
    pads = [createPad(0)];
    input.read(false);
    pads = [createPad(0, [1])];
    expect(input.read(false)[0].t).toBe(true);
  });
});
