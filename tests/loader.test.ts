import { describe, expect, test } from 'vitest';
import rawMoves from '../data/moves_data.json';
import rawStage from '../data/stage_data.json';
import { GAME_DATA } from '../src/data/gameData';
import { loadGameData } from '../src/data/loader';
import { parseInput } from '../src/data/notation';
import { AO, SC, moveOf } from './helpers';

describe('notation parser', () => {
  test('splits alternatives, strings, directions and motions', () => {
    expect(parseInput('9K / 66K').alternatives).toEqual([
      [{ button: 'K', dir: 9, motion: null }],
      [{ button: 'K', dir: null, motion: '66' }],
    ]);
    expect(parseInput('P, P, 6P').alternatives[0]).toHaveLength(3);
    expect(parseInput('4P+K').alternatives[0]![0]).toEqual({ button: 'PK', dir: 4, motion: null });
    expect(parseInput('BT P').requiresBackTurned).toBe(true);
  });

  test('rejects unknown notation instead of guessing', () => {
    expect(() => parseInput('5Z')).toThrow(/Unsupported command/);
    expect(() => parseInput('236P')).toThrow(/Unsupported motion/);
  });
});

describe('move data loader', () => {
  test('keeps every JSON entry reachable with its own numbers', () => {
    for (const json of rawMoves.characters) {
      const def = GAME_DATA.characters[json.id]!;
      for (const strike of json.strikes) {
        const move = moveOf(json.id, strike.id, 'strike');
        expect(move.frames).toEqual(strike.frames);
        expect(move.damage).toBe(strike.damage.at(-1));
        expect(move.level).toBe(strike.hitLevels.at(-1));
        expect(move.onBlock).toBe(strike.onBlock);
        const isLinked = Object.values(def.moves).some(
          (m) => m.kind === 'strike' && m.followUps.some((f) => f.moveId === strike.id),
        );
        expect(move.commands.length > 0 || isLinked).toBe(true);
      }
      for (const entry of json.throwsAndHolds) expect(def.moves[entry.id]?.damage).toBe(entry.damage);
    }
  });

  test('expands strings into a shared tree', () => {
    expect(moveOf(AO, 'AO_P', 'strike').followUps.map((f) => f.moveId)).toEqual(['AO_PP']);
    expect(moveOf(AO, 'AO_PP', 'strike').followUps.map((f) => f.moveId).sort()).toEqual(['AO_2K', 'AO_PPK', 'AO_PPP']);
    expect(moveOf(AO, 'AO_KKK#1', 'strike').damage).toBe(16);
    expect(moveOf(AO, 'AO_KKK#2', 'strike').level).toBe('MID');
    expect(moveOf(SC, 'SC_P', 'strike').followUps.map((f) => f.moveId).sort()).toEqual(['SC_P2K', 'SC_PP']);
  });

  test('rejects malformed data', () => {
    const broken = structuredClone(rawMoves);
    broken.characters[0]!.strikes[0]!.frames.startup = -1;
    expect(() => loadGameData(broken, rawStage)).toThrow();
    const mismatched = structuredClone(rawMoves);
    mismatched.characters[0]!.strikes[1]!.damage = [10];
    expect(() => loadGameData(mismatched, rawStage)).toThrow(/one entry per hit/);
  });
});
