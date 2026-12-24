import { describe, expect, test } from 'vitest';
import { cuesFor } from '../src/audio/cues';
import { degree, TRACKS } from '../src/audio/score';
import { SYNTHS } from '../src/audio/sfx';
import { GAME_DATA } from '../src/data/gameData';
import type { GameEvent } from '../src/engine/types';
import { fight } from './helpers';

const pos = { x: 0, y: 1, z: 0 };
const hit = { type: 'hit', attacker: 0, defender: 1, moveId: 'AO_P', damage: 10, level: 'HIGH', stun: false, combo: 1, pos } as const;
const ids = (event: GameEvent): string[] => cuesFor(event, fight(), GAME_DATA).map((c) => c.id);

describe('sound cues', () => {
  test('hits sound different by weight and counter type', () => {
    const variants = [
      ids({ ...hit, counter: 'NORMAL', heavy: false }),
      ids({ ...hit, counter: 'NORMAL', heavy: true }),
      ids({ ...hit, counter: 'COUNTER', heavy: false }),
      ids({ ...hit, counter: 'HI_COUNTER', heavy: false }),
    ];
    expect(new Set(variants.map(String)).size).toBe(4);
  });

  test('block, guard break, hold, railing and landing each have their own sound', () => {
    expect(ids({ type: 'block', attacker: 0, defender: 1, pos })).toEqual(['block']);
    expect(ids({ type: 'guardBreak', attacker: 0, defender: 1, pos })).toEqual(['guardBreak']);
    expect(ids({ type: 'holdSuccess', fighter: 0, moveId: 'AO_7H', pos })).toContain('hold');
    expect(ids({ type: 'railBreak', defender: 1, damage: 18, side: 'right', pos })).toEqual(['railBreak']);
    expect(ids({ type: 'dropLand', defender: 1, damage: 12, pos })).toEqual(['fallLand']);
  });

  test('heavier moves swing later and louder', () => {
    const [light] = cuesFor({ type: 'strikeStart', fighter: 0, moveId: 'AO_P' }, fight(), GAME_DATA);
    const [heavy] = cuesFor({ type: 'strikeStart', fighter: 0, moveId: 'AO_4PK' }, fight(), GAME_DATA);
    expect([light!.id, heavy!.id]).toEqual(['swingLight', 'swingHeavy']);
    expect(heavy!.delay!).toBeGreaterThan(light!.delay!);
  });
});

describe('score', () => {
  test.each(['title', 'battle'] as const)('%s stays inside its loop and in the scale', (id) => {
    const { notes, steps } = TRACKS[id];
    const scale = new Set([0, 1, 2, 3, 4].map((d) => degree(d) % 12));
    for (const note of notes) {
      expect(note.step).toBeGreaterThanOrEqual(0);
      expect(note.step).toBeLessThan(steps);
      if (note.pitch > 0) expect(scale.has(note.pitch % 12)).toBe(true);
    }
  });

  test('degrees wrap by octave', () => {
    expect(degree(5) - degree(0)).toBe(12);
    expect(Object.keys(SYNTHS).length).toBeGreaterThan(20);
  });
});
