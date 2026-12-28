import { describe, expect, test } from 'vitest';
import { EMPTY_INPUT } from '../src/core/InputBuffer';
import { fight, perform, run, AO } from './helpers';

describe('command buffer during a throw', () => {
  test('a button pressed early in the throw has expired when it ends', () => {
    const throwScript = perform(AO, 'AO_T', 0);
    let grappleTicks = 0;
    const { states, events } = run(fight(0.7), 160, (state, tick) => {
      if (state.grapple) grappleTicks += 1;
      return grappleTicks === 3 ? { ...EMPTY_INPUT, p: true } : grappleTicks > 0 ? EMPTY_INPUT : throwScript(state, tick);
    });
    expect(events.some((e) => e.type === 'throwStart')).toBe(true);
    expect(states.at(-1)!.grapple).toBeNull();
    expect(states.some((s) => s.fighters[0].moveId === 'AO_P')).toBe(false);
  });
});
