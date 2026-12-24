import { describe, expect, test } from 'vitest';
import { EMPTY_INPUT } from '../src/core/InputBuffer';
import { GAME_DATA } from '../src/data/gameData';
import { toRawInput } from '../src/engine/aiController';
import { isNeutral } from '../src/engine/stateMachine';
import type { MatchState, StrikeMove } from '../src/engine/types';
import { AO, SC, eventsOf, fight, moveOf, patch, perform, run, type Script, type Trace } from './helpers';

const guardStand: Script = () => ({ ...EMPTY_INPUT, h: true });
const guardLow: Script = () => ({ ...EMPTY_INPUT, h: true, down: true });
const HP = GAME_DATA.system.baseHp;

/** Tick at which each fighter can act again, ignoring hitstop. */
function advantage(trace: Trace): number {
  const unfrozen = trace.states.filter((_, i) => i === 0 || trace.states[i - 1]!.hitstop === 0);
  const contact = unfrozen.findIndex((s) => s.events.some((e) => e.type === 'hit' || e.type === 'block' || e.type === 'guardBreak'));
  const freeAt = (i: 0 | 1): number => unfrozen.findIndex((s, t) => t > contact && isNeutral(s.fighters[i]));
  return freeAt(1) - freeAt(0);
}

describe('frame data', () => {
  test('a 9F jab connects on its 9th frame', () => {
    const trace = run(fight(), 12, perform(AO, 'AO_P', 0));
    expect(trace.states.findIndex((s) => s.events.some((e) => e.type === 'hit'))).toBe(8);
  });

  const roots = (charId: string): StrikeMove[] =>
    Object.values(GAME_DATA.characters[charId]!.moves).filter(
      (m): m is StrikeMove => m.kind === 'strike' && m.commands.length > 0 && !m.requiresBackTurned,
    );

  test.each([...roots(AO).map((m) => [AO, m] as const), ...roots(SC).map((m) => [SC, m] as const)])(
    '%s on-block advantage matches the JSON',
    (charId, move) => {
      const foe = charId === AO ? SC : AO;
      const trace = run(
        fight(0.8, { characters: [charId, foe] }),
        110,
        perform(charId, move.id, 0),
        move.level === 'LOW' ? guardLow : guardStand,
      );
      expect(eventsOf(trace, 'hit')).toHaveLength(0);
      expect(advantage(trace)).toBe(move.onBlock);
    },
  );

  test('on-hit advantage matches the JSON', () => {
    expect(advantage(run(fight(), 60, perform(AO, 'AO_P', 0)))).toBe(5);
    expect(advantage(run(fight(0.9, { characters: [SC, AO] }), 60, perform(SC, 'SC_K', 0)))).toBe(5);
  });
});

describe('guard heights', () => {
  test('mids beat crouch guard, lows beat stand guard, highs whiff over crouchers', () => {
    expect(eventsOf(run(fight(), 40, perform(AO, 'AO_6P', 0), guardLow), 'hit')).toHaveLength(1);
    expect(eventsOf(run(fight(), 40, perform(AO, 'AO_2K', 0), guardStand), 'hit')).toHaveLength(1);
    const high = run(fight(), 40, perform(AO, 'AO_P', 0, 3), guardLow);
    expect(eventsOf(high, 'hit').length + eventsOf(high, 'block').length).toBe(0);
  });
});

describe('triangle: STRIKE > THROW > HOLD > STRIKE', () => {
  test('a strike beats a throw attempt for hi-counter damage', () => {
    // Scarlett's 11F throw is still starting up when the 9F jab lands.
    // The motion takes 10 ticks, so the throw itself starts on tick 10.
    const trace = run(fight(), 40, perform(AO, 'AO_P', 0, 10), perform(SC, 'SC_41236T', 1, 0));
    const [hit] = eventsOf(trace, 'hit');
    expect(hit?.counter).toBe('HI_COUNTER');
    expect(hit?.damage).toBe(15);
    expect(eventsOf(trace, 'throwStart')).toHaveLength(0);
  });

  test('strike and throw active on the same frame: the strike wins', () => {
    const throwStartup = moveOf(SC, 'SC_T', 'throw').frames.startup;
    const jabStartup = moveOf(AO, 'AO_P', 'strike').frames.startup;
    const trace = run(fight(), 40, perform(AO, 'AO_P', 0), perform(SC, 'SC_T', 1, jabStartup - throwStartup));
    expect(eventsOf(trace, 'throwStart')).toHaveLength(0);
    expect(eventsOf(trace, 'hit')[0]?.counter).toBe('HI_COUNTER');
  });

  test('a throw beats a hold for 1.5x', () => {
    const trace = run(fight(0.8, { characters: [SC, AO] }), 130, perform(SC, 'SC_41236T', 0), perform(AO, 'AO_4H', 1, 6));
    const [impact] = eventsOf(trace, 'throwImpact');
    expect(impact?.counter).toBe('HI_COUNTER');
    expect(impact?.damage).toBe(96);
  });

  test('a matching hold beats a strike, a wrong one gets countered', () => {
    const good = run(fight(), 80, perform(AO, 'AO_P', 0), perform(SC, 'SC_7H', 1, 2));
    expect(eventsOf(good, 'holdSuccess')).toHaveLength(1);
    expect(good.final.fighters[0].hp).toBe(HP - 28);
    expect(good.final.fighters[1].hp).toBe(HP);
    const wrong = run(fight(), 80, perform(AO, 'AO_P', 0), perform(SC, 'SC_1H', 1, 2));
    expect(eventsOf(wrong, 'holdSuccess')).toHaveLength(0);
    expect(eventsOf(wrong, 'hit')[0]?.counter).toBe('COUNTER');
  });

  test('mid punch and mid kick need different holds for Ao', () => {
    const base = () => fight(0.9, { characters: [SC, AO] });
    expect(eventsOf(run(base(), 80, perform(SC, 'SC_6P', 0), perform(AO, 'AO_4H', 1, 4)), 'holdSuccess')).toHaveLength(1);
    expect(eventsOf(run(base(), 80, perform(SC, 'SC_6P', 0), perform(AO, 'AO_6H', 1, 4)), 'holdSuccess')).toHaveLength(0);
    expect(eventsOf(run(base(), 80, perform(SC, 'SC_4K', 0), perform(AO, 'AO_6H', 1, 6)), 'holdSuccess')).toHaveLength(1);
  });

  test('interrupting a strike is a 1.25x counter hit', () => {
    const trace = run(fight(), 40, perform(AO, 'AO_P', 0), perform(SC, 'SC_K', 1));
    expect(eventsOf(trace, 'hit')[0]).toMatchObject({ counter: 'COUNTER', damage: 13 });
  });

  test('simultaneous strikes trade and simultaneous throws clash', () => {
    const trade = run(fight(), 40, perform(AO, 'AO_P', 0, 1), perform(SC, 'SC_P', 1, 0));
    expect(eventsOf(trade, 'hit')).toHaveLength(2);
    const clash = run(fight(), 40, perform(AO, 'AO_T', 0), perform(SC, 'SC_T', 1));
    expect(eventsOf(clash, 'throwClash')).toHaveLength(1);
    expect(clash.final.fighters.map((f) => f.hp)).toEqual([HP, HP]);
  });

  test('high throws whiff on crouchers, low throws only grab crouchers', () => {
    const crouch: Script = () => ({ ...EMPTY_INPUT, down: true });
    expect(eventsOf(run(fight(), 40, perform(AO, 'AO_T', 0, 3), crouch), 'throwStart')).toHaveLength(0);
    expect(eventsOf(run(fight(), 40, perform(AO, 'AO_2T', 0, 3), crouch), 'throwStart')).toHaveLength(1);
    expect(eventsOf(run(fight(), 40, perform(AO, 'AO_2T', 0)), 'throwStart')).toHaveLength(0);
  });
});

describe('critical stun', () => {
  test('lasts 25–35F, cannot guard, but can hold', () => {
    const trace = run(fight(), 90, perform(AO, 'AO_6P', 0), guardStand);
    // Guarding from the start would block, so stun via an unguarded target instead.
    expect(eventsOf(trace, 'block')).toHaveLength(1);
    const stunned = run(fight(), 90, perform(AO, 'AO_6P', 0));
    const frames = stunned.states.filter((s) => s.fighters[1].action === 'CRITICAL_STUN' && s.hitstop === 0).length;
    expect(frames).toBeGreaterThanOrEqual(25);
    expect(frames).toBeLessThanOrEqual(36);

    const withHold: Script = (s, t) => perform(SC, 'SC_7H', 1, 40)(s, t);
    const held = run(fight(), 60, perform(AO, 'AO_6P', 0), withHold);
    expect(held.states.some((s) => s.fighters[1].action === 'HOLD')).toBe(true);
    const guarding = run(fight(), 60, perform(AO, 'AO_6P', 0), (_, t) => (t > 25 ? { ...EMPTY_INPUT, h: true } : EMPTY_INPUT));
    const during = guarding.states.filter((s) => s.fighters[1].action === 'CRITICAL_STUN');
    expect(during.every((s) => s.fighters[1].guard === 'none')).toBe(true);
  });

  test('the hit after two stuns always knocks down', () => {
    const state = patch(fight(), 1, { action: 'CRITICAL_STUN', duration: 60, stunCount: 2 });
    const trace = run(state, 60, perform(AO, 'AO_6P', 0));
    expect(trace.states.some((s) => s.fighters[1].action === 'KNOCKDOWN')).toBe(true);
    const afterHit = trace.states.slice(trace.states.findIndex((s) => s.events.some((e) => e.type === 'hit')));
    expect(afterHit.some((s) => s.fighters[1].action === 'CRITICAL_STUN')).toBe(false);
  });
});

describe('special properties', () => {
  test('super armor absorbs a jab during 6–14F', () => {
    const trace = run(fight(), 50, perform(AO, 'AO_P', 0), perform(SC, 'SC_PK', 1));
    expect(eventsOf(trace, 'armor')).toHaveLength(1);
    expect(eventsOf(trace, 'hit').some((e) => e.attacker === 1)).toBe(true);
  });

  test('guard break staggers a guarding opponent', () => {
    const trace = run(fight(0.9, { characters: [SC, AO] }), 40, perform(SC, 'SC_PK', 0), guardStand);
    expect(eventsOf(trace, 'guardBreak')).toHaveLength(1);
  });

  test('sidestep evades linear strikes', () => {
    const step: Script = (_, t) => (t === 2 ? { ...EMPTY_INPUT, step: true } : EMPTY_INPUT);
    expect(eventsOf(run(fight(), 30, perform(AO, 'AO_P', 0), step), 'hit')).toHaveLength(0);
  });

  test('low crush sweeps go under highs and jumps go over lows', () => {
    const under = run(fight(), 40, perform(AO, 'AO_2K', 0), perform(SC, 'SC_P', 1, 3));
    expect(eventsOf(under, 'hit').map((e) => e.attacker)).toEqual([0]);
    const over = run(fight(1.2), 40, perform(AO, 'AO_9K', 0), perform(SC, 'SC_2K', 1));
    expect(eventsOf(over, 'hit').map((e) => e.attacker)).toEqual([0]);
  });

  test('strings combo naturally and cancel by command', () => {
    const mash: Script = (_, t) => ({ ...EMPTY_INPUT, p: t % 6 < 2 });
    const trace = run(fight(), 70, mash);
    expect(eventsOf(trace, 'hit').slice(0, 3).map((e) => e.moveId)).toEqual(['AO_P', 'AO_PP', 'AO_PPP']);
    expect(eventsOf(trace, 'launch')).not.toHaveLength(0);
  });

  test('pressing K right after P becomes P+K', () => {
    const chord: Script = (s, t) => {
      if (t > 4) return EMPTY_INPUT;
      const base = toRawInput(4, null, s.fighters[0].pos.x < s.fighters[1].pos.x);
      return { ...base, p: true, k: t >= 2 };
    };
    const trace = run(fight(), 10, chord);
    expect(trace.final.fighters[0].moveId).toBe('AO_4PK');
  });

  test('back-turned P comes out as the elbow', () => {
    const state = patch(fight(), 0, { facing: -Math.PI / 2, backTurned: true });
    expect(run(state, 3, perform(AO, 'AO_BT_P', 0)).final.fighters[0].moveId).toBe('AO_BT_P');
  });
});

test('stepMatch never mutates the previous state', () => {
  let state: MatchState = fight();
  for (let i = 0; i < 80; i++) {
    const before = structuredClone(state);
    const next = run(state, 1, perform(AO, 'AO_6T', 0, -i), idleHold).final;
    expect(state).toEqual(before);
    state = next;
  }
});

const idleHold: Script = () => EMPTY_INPUT;
