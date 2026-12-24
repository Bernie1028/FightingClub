/** Per-fighter action state machine: transitions, movement and frame bookkeeping. */
import { CHORD_FRAMES, type BufferedCommand } from '../core/InputBuffer';
import { resolveFollowUp, resolveRootMove } from './commands';
import {
  BACKDASH_DISTANCE,
  BACKDASH_FRAMES,
  BACK_TURN_ANGLE,
  BACK_WALK_RATIO,
  DT,
  GETUP_FRAMES,
  KNOCKDOWN_FRAMES,
  LATERAL_WALK_RATIO,
  QUICK_RISE_FRAME,
  SIDESTEP_CANCEL_GRACE,
  SIDESTEP_DISTANCE,
  SIDESTEP_FRAMES,
  SIDESTEP_MOVE_FRAMES,
  STRIKE_TRACK_FRAMES,
  STUN_HOLD_LOCKOUT,
  TURN_RATE,
  WALK_SPEED_RATIO,
} from './constants';
import { currentMove, defOf, emit, other, type TickContext } from './context';
import { angleTo, forwardOf, planarDistance, turnToward, wrapAngle } from './math';
import type { ActionId, FighterState, Move, StrikeMove } from './types';

const NEUTRAL_ACTIONS: ReadonlySet<ActionId> = new Set(['IDLE', 'WALK', 'RUN', 'CROUCH']);

export const isNeutral = (fighter: FighterState): boolean => NEUTRAL_ACTIONS.has(fighter.action);
export const isAirborne = (fighter: FighterState): boolean =>
  fighter.action === 'LAUNCHED' || (fighter.action === 'KNOCKBACK' && fighter.pos.y > 0.01);

export function setAction(fighter: FighterState, action: ActionId, duration = Infinity, frame = 1): void {
  fighter.action = action;
  fighter.duration = duration;
  fighter.frame = frame;
  fighter.actionSerial += 1;
  fighter.moveId = null;
  fighter.contact = false;
  fighter.guard = 'none';
  fighter.moveForward = 0;
  fighter.moveLateral = 0;
  if (action !== 'CROUCH') fighter.crouching = false;
}

/** Back to a free state; the defender's combo counters end here. */
export function enterNeutral(ctx: TickContext, fighter: FighterState): void {
  setAction(fighter, 'IDLE');
  fighter.vel = { x: 0, y: 0, z: 0 };
  fighter.stunCount = 0;
  fighter.juggleCount = 0;
  fighter.wallHitUsed = false;
  fighter.downHitUsed = false;
  fighter.flight = null;
  fighter.pendingWallBonus = 0;
  fighter.extraDownFrames = 0;
  fighter.comboHits = 0;
  fighter.comboDamage = 0;
  const foe = ctx.state.fighters[other(fighter.index)];
  const offset = Math.abs(wrapAngle(angleTo(fighter.pos, foe.pos) - fighter.facing));
  fighter.backTurned = offset > BACK_TURN_ANGLE;
}

export function totalFrames(move: Move): number {
  if (move.kind === 'hold') return move.window[1];
  return move.frames.startup + move.frames.active - 1 + move.frames.recovery;
}

export function startMove(ctx: TickContext, fighter: FighterState, move: Move): void {
  const recovery = move.kind === 'hold' ? ctx.data.system.holdWhiffRecoveryFrames : 0;
  const action: ActionId = move.kind === 'strike' ? 'STRIKE' : move.kind === 'throw' ? 'THROW' : 'HOLD';
  setAction(fighter, action, totalFrames(move) + recovery);
  fighter.moveId = move.id;
  fighter.backTurned = false;
  fighter.input = { ...fighter.input, command: null, dash: null, sidestep: null };
  emit(ctx, { type: 'strikeStart', fighter: fighter.index, moveId: move.id });
}

function tryCommand(ctx: TickContext, fighter: FighterState, only?: 'hold'): boolean {
  const command = fighter.input.command;
  if (!command) return false;
  const move = resolveRootMove(defOf(ctx, fighter), command, {
    running: fighter.action === 'RUN',
    backTurned: fighter.backTurned,
  });
  if (!move || (only === 'hold' && move.kind !== 'hold')) return false;
  startMove(ctx, fighter, move);
  return true;
}

/** Guard: hold H, or hold back. Down selects the crouching guard. */
export function updateGuard(fighter: FighterState): void {
  const { held, dir } = fighter.input;
  const isBack = dir === 4 || dir === 1 || dir === 7;
  if (!held.h && !isBack) fighter.guard = 'none';
  else fighter.guard = held.down ? 'crouch' : 'stand';
}

function faceOpponent(ctx: TickContext, fighter: FighterState, rate: number): void {
  const foe = ctx.state.fighters[other(fighter.index)];
  fighter.facing = turnToward(fighter.facing, angleTo(fighter.pos, foe.pos), rate);
}

function translate(fighter: FighterState, forward: number, lateral: number): void {
  const f = forwardOf(fighter.facing);
  fighter.pos.x += (f.x * forward + f.z * lateral) * DT;
  fighter.pos.z += (f.z * forward - f.x * lateral) * DT;
}

/** +1/-1: which local lateral direction points toward the camera (screen "down"). */
export function lateralTowardCamera(ctx: TickContext, fighter: FighterState): 1 | -1 {
  const f = forwardOf(fighter.facing);
  const right = ctx.state.viewRight;
  // Camera direction is (-right.z, right.x); local lateral (+) is (f.z, -f.x).
  return f.z * -right.z + -f.x * right.x >= 0 ? 1 : -1;
}

function startSidestep(ctx: TickContext, fighter: FighterState, dir: -1 | 1): void {
  setAction(fighter, 'SIDESTEP', SIDESTEP_FRAMES);
  fighter.moveLateral = dir * lateralTowardCamera(ctx, fighter);
  fighter.input = { ...fighter.input, sidestep: null };
  emit(ctx, { type: 'sidestep', fighter: fighter.index });
}

function setLocomotion(fighter: FighterState, action: 'IDLE' | 'WALK' | 'RUN' | 'CROUCH'): void {
  if (fighter.action === action) return;
  setAction(fighter, action);
}

function tickNeutral(ctx: TickContext, fighter: FighterState): void {
  faceOpponent(ctx, fighter, TURN_RATE);
  if (fighter.backTurned) {
    const foe = ctx.state.fighters[other(fighter.index)];
    // The turn-around leaves a short window in which only back-turned moves exist.
    if (Math.abs(wrapAngle(angleTo(fighter.pos, foe.pos) - fighter.facing)) < 0.3) fighter.backTurned = false;
  }
  if (tryCommand(ctx, fighter)) return;
  const { sidestep, dash, held, dir } = fighter.input;
  if (sidestep) return startSidestep(ctx, fighter, sidestep.dir);
  if (dash?.kind === 'back') {
    setAction(fighter, 'BACKDASH', BACKDASH_FRAMES);
    fighter.input = { ...fighter.input, dash: null };
    return;
  }

  const speed = defOf(ctx, fighter).stats.moveSpeedMps;
  let forward = 0;
  let lateral = 0;
  if (held.down) {
    setLocomotion(fighter, 'CROUCH');
    fighter.crouching = true;
  } else if (dir === 6 && (fighter.action === 'RUN' || dash?.kind === 'forward')) {
    setLocomotion(fighter, 'RUN');
    fighter.input = { ...fighter.input, dash: null };
    forward = speed;
  } else if (dir !== 5) {
    setLocomotion(fighter, 'WALK');
    if (dir === 6 || dir === 9) forward = speed * WALK_SPEED_RATIO;
    if (dir === 4 || dir === 7) forward = -speed * BACK_WALK_RATIO;
    if (dir === 8) lateral = -lateralTowardCamera(ctx, fighter) * speed * LATERAL_WALK_RATIO;
  } else {
    setLocomotion(fighter, 'IDLE');
  }
  fighter.moveForward = Math.sign(forward);
  fighter.moveLateral = Math.sign(lateral);
  translate(fighter, forward, lateral);
  updateGuard(fighter);
}

function advanceStep(ctx: TickContext, fighter: FighterState, move: StrikeMove): void {
  const travelEnd = move.frames.startup + (move.airborne ? move.frames.active : 0);
  if (fighter.frame > travelEnd || fighter.contact) return;
  const foe = ctx.state.fighters[other(fighter.index)];
  const gap = planarDistance(fighter.pos, foe.pos);
  if (gap > 0.75) translate(fighter, move.advance / travelEnd / DT, 0);
}

function tryChord(ctx: TickContext, fighter: FighterState, command: BufferedCommand | null): boolean {
  if (!command || command.age > 0 || fighter.frame > CHORD_FRAMES + 1) return false;
  const { p, k } = fighter.input.held;
  if (!p || !k || (command.button !== 'P' && command.button !== 'K')) return false;
  const chord = resolveRootMove(defOf(ctx, fighter), { ...command, button: 'PK' }, { running: false, backTurned: false });
  if (!chord) return false;
  startMove(ctx, fighter, chord);
  return true;
}

function tickStrike(ctx: TickContext, fighter: FighterState): void {
  const move = currentMove(ctx, fighter);
  if (move?.kind !== 'strike') throw new Error(`STRIKE without a strike move (${fighter.moveId})`);
  const command = fighter.input.command;
  if (move.commands.length > 0 && tryChord(ctx, fighter, command)) return;
  if (fighter.frame <= STRIKE_TRACK_FRAMES) faceOpponent(ctx, fighter, move.requiresBackTurned ? Math.PI : 0.5);
  advanceStep(ctx, fighter, move);
  if (command && fighter.frame >= move.frames.startup + move.frames.active) {
    const nextId = resolveFollowUp(move, command);
    const next = nextId ? defOf(ctx, fighter).moves[nextId] : undefined;
    if (next) {
      faceOpponent(ctx, fighter, 0.3);
      startMove(ctx, fighter, next);
    }
  }
}

function tickSidestep(ctx: TickContext, fighter: FighterState): void {
  faceOpponent(ctx, fighter, TURN_RATE);
  const lateral = fighter.moveLateral;
  if (fighter.frame <= SIDESTEP_MOVE_FRAMES) translate(fighter, 0, (lateral * SIDESTEP_DISTANCE) / (SIDESTEP_MOVE_FRAMES * DT));
  const evadeEnd = defOf(ctx, fighter).stats.sideStepEvadeFrames[1];
  if (fighter.frame > evadeEnd + SIDESTEP_CANCEL_GRACE) tryCommand(ctx, fighter);
}

function tickBackdash(ctx: TickContext, fighter: FighterState): void {
  faceOpponent(ctx, fighter, TURN_RATE);
  const progress = fighter.frame / BACKDASH_FRAMES;
  // Ease-out whose integral over the dash equals BACKDASH_DISTANCE.
  translate(fighter, (-2 * (1 - progress) * BACKDASH_DISTANCE) / (BACKDASH_FRAMES * DT), 0);
}

function tickKnockdown(fighter: FighterState): void {
  const { p, k, h, t } = fighter.input.held;
  const wantsQuickRise = (p || k || h || t) && fighter.frame >= QUICK_RISE_FRAME && fighter.extraDownFrames === 0;
  if (fighter.hp > 0 && (wantsQuickRise || fighter.frame > fighter.duration)) setAction(fighter, 'GETUP', GETUP_FRAMES);
}

export function knockDown(fighter: FighterState, frame = 1): void {
  setAction(fighter, 'KNOCKDOWN', KNOCKDOWN_FRAMES + fighter.extraDownFrames, frame);
  fighter.pos.y = 0;
  fighter.vel.y = 0;
}

/** Advance one fighter by one frame (hitstop, grapples and stage drops are handled by the match). */
export function tickFighter(ctx: TickContext, fighter: FighterState): void {
  fighter.frame += 1;
  if (isNeutral(fighter)) return tickNeutral(ctx, fighter);
  if (fighter.action === 'KNOCKDOWN') return tickKnockdown(fighter);
  if (fighter.frame > fighter.duration) {
    if (fighter.action === 'WALL_SPLAT') return knockDown(fighter);
    enterNeutral(ctx, fighter);
    return tickNeutral(ctx, fighter);
  }
  switch (fighter.action) {
    case 'STRIKE':
      return tickStrike(ctx, fighter);
    case 'THROW':
    case 'HOLD':
      if (fighter.frame <= STRIKE_TRACK_FRAMES) faceOpponent(ctx, fighter, 0.5);
      return;
    case 'SIDESTEP':
      return tickSidestep(ctx, fighter);
    case 'BACKDASH':
      return tickBackdash(ctx, fighter);
    case 'BLOCKSTUN': {
      const previous = fighter.guard;
      updateGuard(fighter);
      // Letting go of guard mid-blockstun must not open a gap in a true blockstring.
      if (fighter.guard === 'none') fighter.guard = previous;
      fighter.crouching = fighter.guard === 'crouch';
      return;
    }
    case 'CRITICAL_STUN':
      if (fighter.frame > STUN_HOLD_LOCKOUT) tryCommand(ctx, fighter, 'hold');
      return;
    default:
  }
}
