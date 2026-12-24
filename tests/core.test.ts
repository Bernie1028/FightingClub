import { describe, expect, test } from 'vitest';
import { FixedTimestep } from '../src/core/GameLoop';
import { BUFFER_FRAMES, createInputBuffer, EMPTY_INPUT, pushInput, type RawInput } from '../src/core/InputBuffer';
import { createRng } from '../src/core/rng';
import { toRawInput } from '../src/engine/aiController';
import type { Direction } from '../src/engine/types';

const feed = (inputs: RawInput[], right = true) =>
  inputs.reduce((state, raw) => pushInput(state, raw, right, false), createInputBuffer());
const dirs = (...list: Direction[]): RawInput[] => list.map((d) => toRawInput(d, null, true));

describe('FixedTimestep', () => {
  test.each([30, 60, 144, 240])('simulates 60 ticks per second at %i Hz', (hz) => {
    const step = new FixedTimestep();
    let ticks = 0;
    for (let i = 0; i < hz * 2; i++) ticks += step.advance(1 / hz).ticks;
    expect(Math.abs(ticks - 120)).toBeLessThanOrEqual(1);
  });

  test('caps catch-up work after a stall and honours time scale', () => {
    const step = new FixedTimestep();
    expect(step.advance(3).ticks).toBe(5);
    step.setTimeScale(0.5);
    let ticks = 0;
    for (let i = 0; i < 60; i++) ticks += step.advance(1 / 60).ticks;
    expect(ticks).toBe(30);
  });
});

describe('InputBuffer', () => {
  test('keeps a press for the buffer window and then drops it', () => {
    const pressed = feed([{ ...EMPTY_INPUT, p: true }]);
    const held = (n: number) => Array.from({ length: n }).reduce<typeof pressed>((s) => pushInput(s, EMPTY_INPUT, true, false), pressed);
    expect(held(BUFFER_FRAMES).command?.button).toBe('P');
    expect(held(BUFFER_FRAMES + 1).command).toBeNull();
  });

  test('does not age commands while frozen', () => {
    let state = feed([{ ...EMPTY_INPUT, k: true }]);
    for (let i = 0; i < 40; i++) state = pushInput(state, EMPTY_INPUT, true, true);
    expect(state.command?.button).toBe('K');
  });

  test('merges P and K pressed a couple of frames apart into P+K', () => {
    const state = feed([{ ...EMPTY_INPUT, p: true }, { ...EMPTY_INPUT, p: true, k: true }]);
    expect(state.command?.button).toBe('PK');
  });

  test('recognises 66, 63214 and 41236, mirrored by side', () => {
    expect(feed([...dirs(6, 6, 5, 5, 6), toRawInput(6, 'K', true)]).command?.motions).toContain('66');
    expect(feed([...dirs(6, 3, 2, 1, 4), toRawInput(4, 'T', true)]).command?.motions).toContain('63214');
    expect(feed([...dirs(4, 1, 2, 3, 6), toRawInput(6, 'T', true)]).command?.motions).toContain('41236');
    const mirrored = ([6, 3, 2, 1, 4] as Direction[]).map((d) => toRawInput(d, null, false));
    expect(feed([...mirrored, toRawInput(4, 'T', false)], false).command?.motions).toContain('63214');
  });

  test('ignores a slow double tap', () => {
    const slow = [...dirs(6), ...dirs(...Array<Direction>(20).fill(5)), ...dirs(6)];
    expect(feed(slow).dash).toBeNull();
  });
});

test('rng is reproducible and respects weights', () => {
  const a = createRng(7);
  const b = createRng(7);
  expect([a.next(), a.next()]).toEqual([b.next(), b.next()]);
  const picks = Array.from({ length: 200 }, () => a.weighted([['x', 1], ['never', 0]] as const));
  expect(picks).not.toContain('never');
});
