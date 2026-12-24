/** Match flow: rounds, timer, hitstop, and the order in which a 60 Hz tick is simulated. */
import { createInputBuffer, pushInput, type RawInput } from '../core/InputBuffer';
import { resolveCombat, tickGrapple } from './combatResolver';
import {
  FIGHT_CALL_FRAME_OFFSET,
  INTRO_FRAMES,
  INTRO_FRAMES_FIRST,
  KO_FRAMES,
  START_DISTANCE,
  VIEW_TURN_RATE,
} from './constants';
import { emit, facesRight, other, type TickContext } from './context';
import { angleTo, clamp, wrapAngle } from './math';
import { createStageState, separateFighters, tickDrop, updateBody } from './stagePhysics';
import { isNeutral, knockDown, setAction, tickFighter } from './stateMachine';
import type { FighterState, GameData, MatchConfig, MatchState, PlayerIndex, Vec3 } from './types';

const TICKS_PER_SECOND = 60;
/** Practice mode refills health once nobody has been hit for this long. */
const PRACTICE_REFILL_DELAY = 45;

function createFighter(data: GameData, index: PlayerIndex, charId: string): FighterState {
  if (!data.characters[charId]) throw new Error(`Unknown character "${charId}"`);
  const x = ((index === 0 ? -1 : 1) * START_DISTANCE) / 2;
  return {
    index,
    charId,
    hp: data.system.baseHp,
    pos: { x, y: 0, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    facing: index === 0 ? Math.PI / 2 : -Math.PI / 2,
    action: 'IDLE',
    frame: 1,
    duration: Infinity,
    actionSerial: 0,
    moveId: null,
    contact: false,
    guard: 'none',
    crouching: false,
    backTurned: false,
    moveForward: 0,
    moveLateral: 0,
    stunCount: 0,
    juggleCount: 0,
    wallHitUsed: false,
    downHitUsed: false,
    flight: null,
    pendingWallBonus: 0,
    extraDownFrames: 0,
    lastHitLevel: 'HIGH',
    comboHits: 0,
    comboDamage: 0,
    input: createInputBuffer(),
  };
}

function freshRound(data: GameData, config: MatchConfig) {
  return {
    phase: 'INTRO' as const,
    phaseFrame: 0,
    timer: config.roundSeconds * TICKS_PER_SECOND,
    roundWinner: null,
    koReason: null,
    fighters: [createFighter(data, 0, config.characters[0]), createFighter(data, 1, config.characters[1])] as [
      FighterState,
      FighterState,
    ],
    stage: createStageState(data.stage, 'TIER_UPPER'),
    viewRight: { x: 1, z: 0 },
    hitstop: 0,
    grapple: null,
    drop: null,
  };
}

export function createMatch(data: GameData, config: MatchConfig): MatchState {
  return { frame: 0, config, round: 1, wins: [0, 0], events: [], ...freshRound(data, config) };
}

const cloneVec = (v: Vec3): Vec3 => ({ ...v });

function cloneFighter(fighter: FighterState): FighterState {
  // InputBufferState is immutable, so sharing the reference is safe.
  return { ...fighter, pos: cloneVec(fighter.pos), vel: cloneVec(fighter.vel) };
}

function cloneState(state: MatchState): MatchState {
  return {
    ...state,
    wins: [...state.wins],
    fighters: [cloneFighter(state.fighters[0]), cloneFighter(state.fighters[1])],
    stage: { ...state.stage, lanterns: state.stage.lanterns.map((l) => ({ ...l })) },
    viewRight: { ...state.viewRight },
    grapple: state.grapple && { ...state.grapple },
    drop: state.drop && { ...state.drop },
    events: [],
  };
}

function setPhase(state: MatchState, phase: MatchState['phase']): void {
  state.phase = phase;
  state.phaseFrame = 0;
}

/** Turn the camera axis toward the line between the fighters without ever flipping it. */
function updateView(state: MatchState): void {
  const [a, b] = state.fighters;
  const dx = b.pos.x - a.pos.x;
  const dz = b.pos.z - a.pos.z;
  if (state.grapple || state.drop || Math.hypot(dx, dz) < 0.25) return;
  const current = Math.atan2(state.viewRight.z, state.viewRight.x);
  let delta = wrapAngle(Math.atan2(dz, dx) - current);
  if (Math.abs(delta) > Math.PI / 2) delta = wrapAngle(delta + Math.PI);
  const angle = current + clamp(delta, -VIEW_TURN_RATE, VIEW_TURN_RATE);
  state.viewRight = { x: Math.cos(angle), z: Math.sin(angle) };
}

function readInputs(state: MatchState, inputs: readonly [RawInput, RawInput]): void {
  const frozen = state.hitstop > 0 || state.grapple !== null || state.drop !== null;
  for (const fighter of state.fighters) {
    const raw = inputs[fighter.index];
    fighter.input = pushInput(fighter.input, raw, facesRight(state, fighter.index), frozen);
  }
}

/** Run one tick of fighting. Grapples and stage drops take over both bodies. */
function simulate(ctx: TickContext): void {
  const { state } = ctx;
  if (state.drop) return tickDrop(ctx);
  if (state.grapple) return tickGrapple(ctx);
  // Alternate the order so neither player owns a systematic priority.
  const order: PlayerIndex[] = state.frame % 2 === 0 ? [0, 1] : [1, 0];
  for (const index of order) {
    if (state.fighters[index].action !== 'KO') tickFighter(ctx, state.fighters[index]);
  }
  for (const index of order) {
    updateBody(ctx, state.fighters[index]);
    if (state.drop) return;
  }
  separateFighters(ctx);
  if (state.phase === 'FIGHT') resolveCombat(ctx);
}

function decideWinner(state: MatchState): PlayerIndex | 'DRAW' {
  const [a, b] = state.fighters;
  if (a.hp === b.hp) return 'DRAW';
  return a.hp > b.hp ? 0 : 1;
}

function endRound(ctx: TickContext, reason: 'KO' | 'TIME_UP'): void {
  const { state } = ctx;
  const winner = decideWinner(state);
  state.roundWinner = winner;
  state.koReason = reason;
  setPhase(state, 'KO');
  // Drop held buttons so nobody keeps walking or attacking after the round is over.
  for (const fighter of state.fighters) fighter.input = createInputBuffer();
  if (reason === 'TIME_UP') emit(ctx, { type: 'timeUp' });
  else emit(ctx, { type: 'ko', loser: winner === 'DRAW' ? 'DRAW' : other(winner) });
}

function refillPractice(ctx: TickContext): void {
  const { state, data } = ctx;
  for (const fighter of state.fighters) {
    const rested = isNeutral(fighter) && fighter.comboHits === 0 && fighter.frame > PRACTICE_REFILL_DELAY;
    if (fighter.hp < 1 || rested) fighter.hp = fighter.hp < 1 ? 1 : data.system.baseHp;
  }
}

function tickFight(ctx: TickContext): void {
  const { state } = ctx;
  if (state.hitstop > 0) {
    state.hitstop -= 1;
    return;
  }
  simulate(ctx);
  if (state.config.practice) return refillPractice(ctx);
  // Let throws and falls play out before calling the round.
  if (state.grapple || state.drop) return;
  if (state.fighters.some((f) => f.hp <= 0)) return endRound(ctx, 'KO');
  state.timer -= 1;
  if (state.timer <= 0) endRound(ctx, 'TIME_UP');
}

function settleKoBodies(ctx: TickContext): void {
  const { state } = ctx;
  for (const fighter of state.fighters) {
    const standing = fighter.hp <= 0 && !['LAUNCHED', 'KNOCKBACK', 'KNOCKDOWN', 'WALL_SPLAT', 'STAGE_DROP'].includes(fighter.action);
    if (standing) knockDown(fighter);
  }
  const winner = state.roundWinner;
  if (winner === 0 || winner === 1) {
    const fighter = state.fighters[winner];
    if (state.phaseFrame > 70 && isNeutral(fighter)) {
      setAction(fighter, 'WIN');
      fighter.facing = angleTo(fighter.pos, cameraSide(state, fighter));
    }
  }
}

/** A point beside the fighter, toward the camera, for the win pose to look at. */
function cameraSide(state: MatchState, fighter: FighterState): Vec3 {
  return { x: fighter.pos.x - state.viewRight.z, y: 0, z: fighter.pos.z + state.viewRight.x };
}

function finishRound(ctx: TickContext): void {
  const { state, data } = ctx;
  const winner = state.roundWinner ?? 'DRAW';
  emit(ctx, { type: 'roundEnd', winner });
  if (winner !== 'DRAW') {
    state.wins[winner] += 1;
    if (state.wins[winner] >= state.config.roundsToWin) {
      setPhase(state, 'MATCH_END');
      emit(ctx, { type: 'matchEnd', winner });
      return;
    }
  }
  // A drawn round is replayed under the same number.
  Object.assign(state, freshRound(data, state.config), { round: winner === 'DRAW' ? state.round : state.round + 1 });
}

function tickKo(ctx: TickContext): void {
  const { state } = ctx;
  if (state.hitstop > 0) {
    state.hitstop -= 1;
    return;
  }
  state.phaseFrame += 1;
  simulate(ctx);
  if (state.drop) {
    state.phaseFrame -= 1;
    return;
  }
  settleKoBodies(ctx);
  if (state.phaseFrame >= KO_FRAMES) finishRound(ctx);
}

function tickIntro(ctx: TickContext): void {
  const { state } = ctx;
  state.phaseFrame += 1;
  for (const fighter of state.fighters) fighter.frame += 1;
  if (state.phaseFrame === 1) emit(ctx, { type: 'roundIntro', round: state.round });
  const length = state.round === 1 ? INTRO_FRAMES_FIRST : INTRO_FRAMES;
  if (state.phaseFrame === length - FIGHT_CALL_FRAME_OFFSET) emit(ctx, { type: 'fight' });
  if (state.phaseFrame >= length) setPhase(state, 'FIGHT');
}

/** Advance the match by exactly one 60 Hz tick. The previous state is never modified. */
export function stepMatch(data: GameData, previous: MatchState, inputs: readonly [RawInput, RawInput]): MatchState {
  const state = cloneState(previous);
  const ctx: TickContext = { data, state };
  state.frame += 1;
  if (state.phase === 'FIGHT') readInputs(state, inputs);
  switch (state.phase) {
    case 'INTRO':
      tickIntro(ctx);
      break;
    case 'FIGHT':
      tickFight(ctx);
      break;
    case 'KO':
      tickKo(ctx);
      break;
    case 'MATCH_END':
      state.phaseFrame += 1;
      for (const fighter of state.fighters) fighter.frame += 1;
      break;
  }
  updateView(state);
  return state;
}
