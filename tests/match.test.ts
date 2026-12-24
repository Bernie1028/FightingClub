import { describe, expect, test } from 'vitest';
import { createRng } from '../src/core/rng';
import { GAME_DATA } from '../src/data/gameData';
import { AiController, type Difficulty, type DummyBehavior } from '../src/engine/aiController';
import { createMatch, stepMatch } from '../src/engine/match';
import type { GameEvent, MatchState } from '../src/engine/types';
import { AO, config, eventsOf, fight, patch, perform, run, SC, type Script } from './helpers';

describe('match flow', () => {
  test('intro leads into the fight', () => {
    const trace = run(createMatch(GAME_DATA, config()), 200);
    expect(eventsOf(trace, 'roundIntro')).toHaveLength(1);
    expect(eventsOf(trace, 'fight')).toHaveLength(1);
    expect(trace.final.phase).toBe('FIGHT');
  });

  test('two knockouts win the match', () => {
    const state = patch(fight(), 1, { hp: 5 });
    const first = run(state, 260, perform(AO, 'AO_P', 0));
    expect(eventsOf(first, 'ko')).toEqual([{ type: 'ko', loser: 1 }]);
    expect(first.final.wins).toEqual([1, 0]);
    expect(first.final.round).toBe(2);
    expect(first.final.fighters[1].hp).toBe(GAME_DATA.system.baseHp);
    const second = patch(structuredClone(first.final), 1, { hp: 5 });
    second.phase = 'FIGHT';
    second.fighters[0].pos.x = -0.45;
    second.fighters[1].pos.x = 0.45;
    const end = run(second, 260, perform(AO, 'AO_P', 0));
    expect(eventsOf(end, 'matchEnd')).toEqual([{ type: 'matchEnd', winner: 0 }]);
    expect(end.final.phase).toBe('MATCH_END');
  });

  test('time up goes to the healthier fighter; a tie replays the round', () => {
    const ahead = patch(fight(3), 1, { hp: 100 });
    ahead.timer = 3;
    expect(run(ahead, 220).final.wins).toEqual([1, 0]);
    const tie = fight(3);
    tie.timer = 3;
    const replay = run(tie, 220).final;
    expect(replay.wins).toEqual([0, 0]);
    expect(replay.round).toBe(1);
  });

  test('practice mode never ends and refills health', () => {
    const state = patch(fight(0.9, { practice: true }), 1, { hp: 5 });
    const trace = run(state, 260, perform(AO, 'AO_P', 0));
    expect(eventsOf(trace, 'ko')).toHaveLength(0);
    expect(trace.final.fighters[1].hp).toBe(GAME_DATA.system.baseHp);
  });
});

function simulate(levels: [Difficulty, Difficulty], seed: number, maxTicks: number) {
  const cpus = [new AiController(GAME_DATA, createRng(seed), levels[0]), new AiController(GAME_DATA, createRng(seed + 999), levels[1])] as const;
  let state: MatchState = createMatch(GAME_DATA, config({ characters: seed % 2 ? [AO, SC] : [SC, AO] }));
  const events: GameEvent[] = [];
  let ticks = 0;
  for (; ticks < maxTicks && state.phase !== 'MATCH_END'; ticks++) {
    state = stepMatch(GAME_DATA, state, [cpus[0].next(state, 0), cpus[1].next(state, 1)]);
    events.push(...state.events);
    for (const f of state.fighters) {
      const healthy =
        Number.isFinite(f.pos.x + f.pos.y + f.pos.z + f.facing + f.vel.x + f.vel.y) &&
        f.hp >= 0 &&
        f.pos.y > -0.01 &&
        (state.drop !== null || Math.abs(f.pos.x - state.stage.centerX) < state.stage.halfWidth);
      if (!healthy) throw new Error(`Bad state at tick ${ticks} (seed ${seed}): ${JSON.stringify(f)}`);
    }
  }
  return { state, events, ticks };
}

describe('CPU soak', () => {
  test.concurrent.each([1, 2, 3, 4, 5, 6, 7, 8])('CPU vs CPU match %i finishes cleanly', async (seed) => {
    const { state, events } = simulate(['hard', 'normal'], seed, 40000);
    expect(state.phase).toBe('MATCH_END');
    const kinds = new Set(events.map((e) => e.type));
    for (const kind of ['hit', 'block', 'throwStart'] as const) expect(kinds).toContain(kind);
  });

  test('hard beats easy most of the time', () => {
    const wins = Array.from({ length: 12 }, (_, i) => simulate(['hard', 'easy'], 50 + i, 40000).state.wins[0]);
    expect(wins.filter((w) => w === 2).length).toBeGreaterThanOrEqual(9);
  });
});

describe('training dummy', () => {
  const dummy = (behavior: DummyBehavior): Script => {
    const ai = new AiController(GAME_DATA, createRng(3), 'normal', behavior);
    return (state) => ai.next(state, 1);
  };
  const jabs: Script = (_, t) => ({ left: false, right: false, up: false, down: false, p: t % 45 === 10, k: false, h: false, t: false, step: false });

  test('stand takes hits, guard blocks, randomHold counters', () => {
    const start = () => fight(0.8, { practice: true });
    expect(eventsOf(run(start(), 60, jabs, dummy('stand')), 'hit').length).toBeGreaterThan(0);
    const guarded = run(start(), 60, jabs, dummy('guard'));
    expect(eventsOf(guarded, 'hit')).toHaveLength(0);
    expect(eventsOf(guarded, 'block').length).toBeGreaterThan(0);
    expect(eventsOf(run(start(), 900, jabs, dummy('randomHold')), 'holdSuccess').length).toBeGreaterThan(0);
  });
});
