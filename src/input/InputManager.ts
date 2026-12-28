/** Keyboard and Gamepad API → RawInput, plus discrete menu events. */
import { EMPTY_INPUT, type RawInput } from '../core/InputBuffer';
import { DUO_KEYS_P1, DUO_KEYS_P2, type GameAction, type KeyBindings, PAD_BUTTONS, SOLO_KEYS } from './bindings';

export type InputDevice = 'keyboard' | 'gamepad';
export type PanelKey = 'moves' | 'frames' | 'boxes' | 'help';
export type MenuEvent = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | 'pause' | PanelKey;

const STICK_THRESHOLD = 0.45;
const ACTIONS = Object.keys(PAD_BUTTONS) as GameAction[];
const PAD_DIRECTIONS: ReadonlySet<number> = new Set([12, 13, 14, 15]);
const PAD_MENU: readonly (readonly [number, MenuEvent])[] = [
  [12, 'up'],
  [13, 'down'],
  [14, 'left'],
  [15, 'right'],
  [0, 'confirm'],
  [1, 'back'],
  [9, 'pause'],
  [8, 'moves'],
  [10, 'frames'],
  [11, 'boxes'],
];

const KEY_MENU: Readonly<Record<string, MenuEvent>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',
};
const KEY_PANELS: Readonly<Record<string, PanelKey>> = { Digit1: 'moves', Digit2: 'frames', Digit3: 'boxes', Digit4: 'help' };

type Held = Record<GameAction, boolean>;

function toRaw(held: Held): RawInput {
  const { pk, ...raw } = held;
  return { ...raw, p: raw.p || pk, k: raw.k || pk };
}

export class InputManager {
  private readonly keys = new Set<string>();
  /** Keys tapped between two ticks, so very short presses are never lost. */
  private readonly tapped = new Set<string>();
  private readonly menuListeners = new Set<(event: MenuEvent) => void>();
  private readonly padPressed = new Map<number, Set<MenuEvent>>();
  /** Per pad: buttons still down from a menu, ignored until released. */
  private readonly heldFromMenu = new Map<number, Set<number>>();
  private device: InputDevice = 'keyboard';
  /** While true, game keys do not scroll the page or trigger focused buttons. */
  captureKeys = false;
  onDeviceChange: (device: InputDevice) => void = () => {};
  onBlur: () => void = () => {};

  constructor() {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  onMenu(listener: (event: MenuEvent) => void): () => void {
    this.menuListeners.add(listener);
    return () => this.menuListeners.delete(listener);
  }

  private emitMenu(event: MenuEvent): void {
    for (const listener of [...this.menuListeners]) listener(event);
  }

  private setDevice(device: InputDevice): void {
    if (device === this.device) return;
    this.device = device;
    this.onDeviceChange(device);
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    this.setDevice('keyboard');
    if (!this.captureKeys) return this.handleMenuKey(event);
    if (event.code !== 'Tab' && !/^F\d+$/.test(event.code)) event.preventDefault();
    if (event.repeat) return;
    if (event.code === 'Escape') return this.emitMenu('pause');
    const panel = KEY_PANELS[event.code];
    if (panel) return this.emitMenu(panel);
    this.keys.add(event.code);
    this.tapped.add(event.code);
  };

  private handleMenuKey(event: KeyboardEvent): void {
    if (event.code === 'Escape' && !event.repeat) return this.emitMenu('back');
    const menu = KEY_MENU[event.code];
    if (!menu) return;
    event.preventDefault();
    this.emitMenu(menu);
  }

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private readonly handleBlur = (): void => {
    this.keys.clear();
    this.tapped.clear();
    this.onBlur();
  };

  private keyboard(bindings: KeyBindings): Held {
    const isDown = (code: string): boolean => this.keys.has(code) || this.tapped.has(code);
    return Object.fromEntries(ACTIONS.map((a) => [a, bindings[a].some(isDown)])) as Held;
  }

  private pads(): Gamepad[] {
    return navigator.getGamepads().filter((pad): pad is Gamepad => pad !== null && pad.connected);
  }

  private pad(pad: Gamepad | undefined): Held {
    const ignored = pad && this.heldFromMenu.get(pad.index);
    for (const i of ignored ?? []) if (!pad?.buttons[i]?.pressed) ignored?.delete(i);
    const pressed = (a: GameAction): boolean => PAD_BUTTONS[a].some((i) => !ignored?.has(i) && (pad?.buttons[i]?.pressed ?? false));
    const held = Object.fromEntries(ACTIONS.map((a) => [a, pressed(a)])) as Held;
    const [x = 0, y = 0] = pad?.axes ?? [];
    return {
      ...held,
      left: held.left || x < -STICK_THRESHOLD,
      right: held.right || x > STICK_THRESHOLD,
      up: held.up || y < -STICK_THRESHOLD,
      down: held.down || y > STICK_THRESHOLD,
    };
  }

  private combine(keyboard: Held, pad: Held): RawInput {
    return toRaw(Object.fromEntries(ACTIONS.map((a) => [a, keyboard[a] || pad[a]])) as Held);
  }

  /** Call when a menu closes, so the button that closed it does not also attack. */
  ignoreHeldButtons(): void {
    for (const pad of this.pads()) {
      const held = pad.buttons.flatMap((b, i) => (b.pressed && !PAD_DIRECTIONS.has(i) ? [i] : []));
      this.heldFromMenu.set(pad.index, new Set(held));
    }
  }

  /** Read both players for one tick. With a single pad in 2P mode, the pad belongs to 2P. */
  read(isTwoPlayer: boolean): [RawInput, RawInput] {
    const pads = this.pads();
    let result: [RawInput, RawInput];
    if (isTwoPlayer) {
      const [first, second] = pads.length > 1 ? pads : [undefined, pads[0]];
      result = [this.combine(this.keyboard(DUO_KEYS_P1), this.pad(first)), this.combine(this.keyboard(DUO_KEYS_P2), this.pad(second))];
    } else {
      result = [this.combine(this.keyboard(SOLO_KEYS), this.pad(pads[0])), EMPTY_INPUT];
    }
    this.tapped.clear();
    return result;
  }

  /** Call once per rendered frame: turns pad presses into menu events. */
  pollMenus(): void {
    for (const pad of this.pads()) {
      const before = this.padPressed.get(pad.index) ?? new Set<MenuEvent>();
      const now = new Set<MenuEvent>(PAD_MENU.filter(([i]) => pad.buttons[i]?.pressed).map(([, e]) => e));
      const [x = 0, y = 0] = pad.axes;
      if (x < -0.6) now.add('left');
      if (x > 0.6) now.add('right');
      if (y < -0.6) now.add('up');
      if (y > 0.6) now.add('down');
      this.padPressed.set(pad.index, now);
      if (now.size > 0 || pad.buttons.some((b) => b.pressed)) this.setDevice('gamepad');
      for (const event of now) if (!before.has(event)) this.emitMenu(event);
    }
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.menuListeners.clear();
  }
}
