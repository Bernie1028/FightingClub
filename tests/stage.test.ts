import { describe, expect, test } from 'vitest';
import { GAME_DATA } from '../src/data/gameData';
import { JUGGLE_LIMIT } from '../src/engine/constants';
import { sideKind } from '../src/engine/stagePhysics';
import type { FighterState, MatchState } from '../src/engine/types';
import { AO, eventsOf, fight, patch, perform, run } from './helpers';

const HP = GAME_DATA.system.baseHp;
const flying = (vx: number, vz = 0, extra: Partial<FighterState> = {}): Partial<FighterState> => ({
  action: 'KNOCKBACK',
  flight: 'KNOCKBACK',
  duration: Infinity,
  vel: { x: vx, y: 3, z: vz },
  ...extra,
});

describe('upper deck hazards', () => {
  test('side layout follows the stage design', () => {
    expect(sideKind('TIER_UPPER', 'left')).toBe('WALL');
    expect(sideKind('TIER_UPPER', 'right')).toBe('BREAKABLE');
    expect(sideKind('TIER_UPPER', 'front')).toBe('BREAKABLE');
    expect(sideKind('TIER_LOWER', 'right')).toBe('WALL');
  });

  test.each(['right', 'front'] as const)('breaking the %s railing deals 18 + 12 and moves the fight down', (side) => {
    const state = fight();
    const pos = side === 'right' ? { x: 5.2, y: 0, z: 1 } : { x: 1, y: 0, z: 5.2 };
    patch(state, 1, { pos, ...flying(side === 'right' ? 9 : 0, side === 'front' ? 9 : 0) });
    const trace = run(state, 170);
    expect(eventsOf(trace, 'railBreak')).toEqual([expect.objectContaining({ side, damage: 18 })]);
    expect(eventsOf(trace, 'dropLand')[0]?.damage).toBe(12);
    const { stage, fighters, drop } = trace.final;
    expect(drop).toBeNull();
    expect(stage.tierId).toBe('TIER_LOWER');
    expect(fighters[1].hp).toBe(HP - 30);
    for (const f of fighters) {
      expect(Math.abs(f.pos.x - stage.centerX)).toBeLessThan(stage.halfWidth);
      expect(Math.abs(f.pos.z - stage.centerZ)).toBeLessThan(stage.halfDepth);
      expect(f.pos.y).toBe(0);
    }
  });

  test('the corridor wall bounces for +10 only once per combo', () => {
    const state = patch(fight(), 1, { pos: { x: -5.2, y: 0, z: 0 }, ...flying(-9) });
    const trace = run(state, 20);
    expect(eventsOf(trace, 'wallHit')).toEqual([expect.objectContaining({ damage: 10, side: 'left' })]);
    expect(trace.final.fighters[1].action).toBe('LAUNCHED');
    const again = patch(fight(), 1, { pos: { x: -5.2, y: 0, z: 0 }, wallHitUsed: true, ...flying(-9) });
    expect(eventsOf(run(again, 60), 'wallHit')).toHaveLength(0);
  });

  test('WALL_SPLAT pins the target to the wall', () => {
    const state = patch(fight(), 1, { pos: { x: -5.2, y: 0, z: 0 }, ...flying(-9, 0, { flight: 'WALL_SPLAT' }) });
    expect(run(state, 15).final.fighters[1].action).toBe('WALL_SPLAT');
  });

  test('a lantern shatters for +14 with extra stun', () => {
    const state = fight();
    const lantern = state.stage.lanterns[0]!;
    patch(state, 1, { pos: { x: lantern.x, y: 0, z: lantern.z + 1.4 }, ...flying(0, -9) });
    const trace = run(state, 20);
    expect(eventsOf(trace, 'lanternBreak')[0]?.damage).toBe(14);
    expect(trace.final.stage.lanterns[0]!.broken).toBe(true);
    expect(state.stage.lanterns[0]!.broken).toBe(false);
  });

  test('command throw wall bonus is paid at the wall', () => {
    const state = patch(fight(), 1, { pos: { x: -5.2, y: 0, z: 0 }, pendingWallBonus: 14, ...flying(-9) });
    expect(eventsOf(run(state, 20), 'wallHit')[0]?.damage).toBe(24);
  });

  test("Ao's 6T can throw the opponent through the railing", () => {
    const state = fight();
    patch(state, 0, { pos: { x: 3, y: 0, z: 0 } });
    patch(state, 1, { pos: { x: 3.8, y: 0, z: 0 } });
    const trace = run(state, 260, perform(AO, 'AO_6T', 0));
    expect(eventsOf(trace, 'railBreak')).toHaveLength(1);
    expect(trace.final.fighters[1].hp).toBe(HP - 40 - 18 - 12);
  });
});

test('juggled targets become untouchable at the limit', () => {
  const make = (juggleCount: number): MatchState =>
    patch(fight(), 1, { action: 'LAUNCHED', juggleCount, duration: Infinity, pos: { x: 0.45, y: 1, z: 0 }, vel: { x: 0, y: 2, z: 0 } });
  expect(eventsOf(run(make(0), 14, perform(AO, 'AO_P', 0)), 'hit')).toHaveLength(1);
  expect(eventsOf(run(make(JUGGLE_LIMIT), 14, perform(AO, 'AO_P', 0)), 'hit')).toHaveLength(0);
});
