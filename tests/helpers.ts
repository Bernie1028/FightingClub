import { EMPTY_INPUT, type RawInput } from '../src/core/InputBuffer';
import { GAME_DATA } from '../src/data/gameData';
import { planCommand, toRawInput } from '../src/engine/aiController';
import { facesRight } from '../src/engine/context';
import { createMatch, stepMatch } from '../src/engine/match';
import type { FighterState, GameEvent, MatchConfig, MatchState, Move, PlayerIndex } from '../src/engine/types';

export const AO = 'ao_kannazuki';
export const SC = 'scarlett_walker';
export type Script = (state: MatchState, tick: number) => RawInput;
export const idle: Script = () => EMPTY_INPUT;

export function config(overrides: Partial<MatchConfig> = {}): MatchConfig {
  return { characters: [AO, SC], roundsToWin: 2, roundSeconds: 60, practice: false, ...overrides };
}

/** A match that is already in FIGHT with the fighters `distance` apart. */
export function fight(distance = 0.9, overrides: Partial<MatchConfig> = {}): MatchState {
  const state = createMatch(GAME_DATA, config(overrides));
  state.phase = 'FIGHT';
  state.fighters[0].pos.x = -distance / 2;
  state.fighters[1].pos.x = distance / 2;
  return state;
}

export function patch(state: MatchState, index: PlayerIndex, values: Partial<FighterState>): MatchState {
  Object.assign(state.fighters[index], values);
  return state;
}

export interface Trace {
  states: MatchState[];
  events: GameEvent[];
  final: MatchState;
}

export function run(state: MatchState, ticks: number, p1: Script = idle, p2: Script = idle): Trace {
  const states: MatchState[] = [];
  const events: GameEvent[] = [];
  let current = state;
  for (let i = 0; i < ticks; i++) {
    current = stepMatch(GAME_DATA, current, [p1(current, i), p2(current, i)]);
    states.push(current);
    events.push(...current.events);
  }
  return { states, events, final: current };
}

export function moveOf<T extends Move['kind']>(charId: string, id: string, kind: T): Extract<Move, { kind: T }> {
  const move = GAME_DATA.characters[charId]!.moves[id];
  if (move?.kind !== kind) throw new Error(`${id} is not a ${kind}`);
  return move as Extract<Move, { kind: T }>;
}

/** Script that inputs a root move's command starting at `start`. */
export function perform(charId: string, moveId: string, index: PlayerIndex, start = 0): Script {
  const command = GAME_DATA.characters[charId]!.moves[moveId]!.commands[0]!;
  const steps = planCommand(command).flatMap((s) => Array.from({ length: s.frames }, () => s));
  return (state, tick) => {
    const step = steps[tick - start];
    return step ? toRawInput(step.dir, step.button, facesRight(state, index)) : EMPTY_INPUT;
  };
}

export function eventsOf<T extends GameEvent['type']>(trace: Trace, type: T): Extract<GameEvent, { type: T }>[] {
  return trace.events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);
}
