import { describe, expect, test } from 'vitest';
import { EMPTY_INPUT } from '../src/core/InputBuffer';
import { ResolutionGovernor } from '../src/core/ResolutionGovernor';
import { GAME_DATA } from '../src/data/gameData';
import { stepMatch } from '../src/engine/match';
import { FrameMeter } from '../src/game/FrameMeter';
import { DUO_KEYS_P1, DUO_KEYS_P2, keyLabel, SOLO_KEYS } from '../src/input/bindings';
import { parseSettings } from '../src/state/appStore';
import type { LastExchange } from '../src/state/hudStore';
import { fight } from './helpers';

describe('ResolutionGovernor', () => {
  const feed = (g: ResolutionGovernor, seconds: number, n: number): number => Array.from({ length: n }, () => g.sample(seconds)).filter(Boolean).length;

  test('keeps full resolution at 60 FPS', () => {
    const g = new ResolutionGovernor();
    expect(feed(g, 1 / 60, 600)).toBe(0);
    expect(g.scale).toBe(1);
  });

  test('steps down while frames are slow but never below half', () => {
    const g = new ResolutionGovernor();
    feed(g, 1 / 30, 2000);
    expect(g.scale).toBe(0.5);
  });

  test('ignores pauses and tab switches', () => {
    const g = new ResolutionGovernor();
    expect(feed(g, 0.25, 200) + feed(g, 0, 200)).toBe(0);
  });
});

describe('settings', () => {
  test.each([null, '', '{broken', 'null', '[]', '{"musicVolume":7,"quality":"ultra"}'])('falls back safely for %s', (raw) => {
    expect(parseSettings(raw)).toMatchObject({ musicVolume: 0.55, quality: 'high', musicOn: true });
  });

  test('keeps valid stored values', () => {
    expect(parseSettings('{"musicOn":false,"musicVolume":0,"sfxVolume":1,"quality":"low"}')).toEqual({ musicOn: false, musicVolume: 0, sfxVolume: 1, quality: 'low' });
  });
});

describe('key bindings', () => {
  test('no key is used twice in a layout, including both 2P halves', () => {
    const solo = Object.values(SOLO_KEYS).flat();
    const duo = [...Object.values(DUO_KEYS_P1), ...Object.values(DUO_KEYS_P2)].flat();
    expect(new Set(solo).size).toBe(solo.length);
    expect(new Set(duo).size).toBe(duo.length);
  });

  test('labels are readable', () => {
    expect([keyLabel('KeyJ'), keyLabel('Numpad1'), keyLabel('ArrowUp')]).toEqual(['J', 'Num 1', '↑']);
  });
});

describe('FrameMeter', () => {
  test('measures the advantage written in the data', () => {
    for (const isGuarding of [false, true]) {
      const meter = new FrameMeter(GAME_DATA);
      let state = fight(0.9);
      let last: LastExchange | null = null;
      for (let i = 0; i < 90; i++) {
        state = stepMatch(GAME_DATA, state, [{ ...EMPTY_INPUT, p: i === 12 }, { ...EMPTY_INPUT, h: isGuarding }]);
        last = meter.tick(state) ?? last;
      }
      const move = GAME_DATA.characters.ao_kannazuki!.moves.AO_P!;
      if (move.kind !== 'strike') throw new Error('AO_P must be a strike');
      expect(last).toMatchObject({ name: move.name, result: isGuarding ? 'block' : 'hit', advantage: isGuarding ? move.onBlock : move.onHit });
    }
  });

  test('stops measuring when the round ends', () => {
    const meter = new FrameMeter(GAME_DATA);
    let state = fight(0.9);
    state = { ...state, fighters: [state.fighters[0], { ...state.fighters[1], hp: 1 }] };
    const seen: LastExchange[] = [];
    for (let i = 0; i < 900; i++) {
      state = stepMatch(GAME_DATA, state, [{ ...EMPTY_INPUT, p: i === 12 }, EMPTY_INPUT]);
      const exchange = meter.tick(state);
      if (exchange) seen.push(exchange);
    }
    expect(state.round).toBe(2);
    expect(seen.map((e) => e.advantage)).toEqual([null]);
  });
});
