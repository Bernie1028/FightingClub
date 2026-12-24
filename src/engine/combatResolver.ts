/** Hit detection, the STRIKE > THROW > HOLD > STRIKE triangle, damage and frame advantage. */
import {
  AIRBORNE_THICKNESS,
  CROUCHING_HEIGHT,
  EXTRA_DOWN_FRAMES,
  FLING_LIFT,
  FLING_SPEED,
  GRAPPLE_DISTANCE,
  GUARD_ARC,
  HEAVY_DAMAGE,
  HITSTOP,
  HIT_HALF_WIDTH,
  HOLD_STAGGER_FRAMES,
  HURT_RADIUS,
  JUGGLE_LIMIT,
  JUGGLE_POP,
  JUGGLE_POP_DECAY,
  KNOCKBACK_LIFT,
  KNOCKBACK_SPEED,
  KNOCKDOWN_FALL_FRAMES,
  LAUNCH_DRIFT,
  LAUNCH_SPEED,
  LEVEL_SPAN,
  MAX_STUNS,
  STANDING_HEIGHT,
  STUN_ADVANTAGE,
  STUN_MAX_FRAMES,
  STUN_MIN_FRAMES,
  THROW_CLASH_FRAMES,
} from './constants';
import { currentMove, currentStrike, defOf, emit, other, type TickContext } from './context';
import { angleTo, clamp, forwardOf, planarDistance, wrapAngle } from './math';
import { applyDamage, dangerDirection } from './stagePhysics';
import { enterNeutral, isAirborne, isNeutral, knockDown, setAction } from './stateMachine';
import type {
  CounterType,
  FighterState,
  HitReaction,
  HoldMove,
  PlayerIndex,
  StrikeMove,
  ThrowMove,
  Vec3,
} from './types';

const UNTOUCHABLE = new Set(['GRAPPLING', 'GRAPPLED', 'GETUP', 'STAGE_DROP', 'KO', 'WIN']);

export type StrikeOutcome = 'whiff' | 'held' | 'block' | 'armor' | 'hit';

const inWindow = (frame: number, window: readonly [number, number]): boolean => frame >= window[0] && frame <= window[1];

function isActive(move: StrikeMove | ThrowMove, frame: number): boolean {
  return frame >= move.frames.startup && frame < move.frames.startup + move.frames.active;
}

/** Vertical extent of the hurtbox, relative to the floor. */
export function hurtSpan(ctx: TickContext, fighter: FighterState): [number, number] {
  const y = fighter.pos.y;
  if (isAirborne(fighter)) return [y, y + AIRBORNE_THICKNESS];
  if (fighter.action === 'KNOCKDOWN') return [0, 0.35];
  const strike = currentStrike(ctx, fighter);
  if (strike) {
    const evasive = fighter.frame >= 4 && fighter.frame < strike.frames.startup + strike.frames.active;
    if (strike.lowCrush && evasive) return [0, CROUCHING_HEIGHT];
    if (strike.airborne && evasive) return [0.55, STANDING_HEIGHT + 0.4];
  }
  return [0, fighter.crouching || fighter.guard === 'crouch' ? CROUCHING_HEIGHT : STANDING_HEIGHT];
}

export function strikeOverlaps(ctx: TickContext, attacker: FighterState, defender: FighterState, move: StrikeMove): boolean {
  const f = forwardOf(attacker.facing);
  const dx = defender.pos.x - attacker.pos.x;
  const dz = defender.pos.z - attacker.pos.z;
  const along = dx * f.x + dz * f.z;
  const lateral = Math.abs(dx * f.z - dz * f.x);
  if (along < -0.1 || along > move.reach + HURT_RADIUS || lateral > HIT_HALF_WIDTH + HURT_RADIUS) return false;
  const [low, high] = LEVEL_SPAN[move.level];
  const [bottom, top] = hurtSpan(ctx, defender);
  return low < top && high > bottom;
}

export function holdMatches(hold: HoldMove, move: StrikeMove): boolean {
  switch (hold.type) {
    case 'HOLD_HIGH':
      return move.level === 'HIGH';
    case 'HOLD_LOW':
      return move.level === 'LOW';
    case 'HOLD_MID':
      return move.level === 'MID';
    case 'HOLD_MID_P':
      return move.level === 'MID' && move.limb === 'P';
    case 'HOLD_MID_K':
      return move.level === 'MID' && move.limb === 'K';
  }
}

function guardStops(defender: FighterState, attacker: FighterState, move: StrikeMove): boolean {
  const canGuard = isNeutral(defender) || defender.action === 'BLOCKSTUN';
  if (!canGuard || defender.guard === 'none' || defender.backTurned) return false;
  const angle = Math.abs(wrapAngle(angleTo(defender.pos, attacker.pos) - defender.facing));
  if (angle > GUARD_ARC) return false;
  // Highs that reach a croucher never get here: they whiff on the hurtbox height.
  return defender.guard === 'crouch' ? move.level === 'LOW' : move.level !== 'LOW';
}

export function classifyStrike(
  ctx: TickContext,
  attacker: FighterState,
  defender: FighterState,
  move: StrikeMove,
): StrikeOutcome {
  if (UNTOUCHABLE.has(defender.action) || !strikeOverlaps(ctx, attacker, defender, move)) return 'whiff';
  if (isAirborne(defender) && defender.juggleCount >= JUGGLE_LIMIT) return 'whiff';
  if (defender.action === 'KNOCKDOWN') {
    const hittable = move.level === 'LOW' && !defender.downHitUsed && defender.frame > KNOCKDOWN_FALL_FRAMES;
    return hittable ? 'hit' : 'whiff';
  }
  if (defender.action === 'SIDESTEP' && inWindow(defender.frame, defOf(ctx, defender).stats.sideStepEvadeFrames)) {
    return 'whiff';
  }
  const defenderMove = currentMove(ctx, defender);
  if (defender.action === 'HOLD' && defenderMove?.kind === 'hold') {
    if (inWindow(defender.frame, defenderMove.window) && holdMatches(defenderMove, move)) return 'held';
  }
  if (guardStops(defender, attacker, move)) return 'block';
  if (defenderMove?.kind === 'strike' && defenderMove.armor && inWindow(defender.frame, defenderMove.armor)) {
    return 'armor';
  }
  return 'hit';
}

/** Hi-Counter: strike beats a throw attempt. Counter: interrupts a strike or a failed hold. */
export function strikeCounterType(ctx: TickContext, defender: FighterState): CounterType {
  if (defender.action === 'THROW') return 'HI_COUNTER';
  if (defender.action === 'HOLD') return 'COUNTER';
  const strike = currentStrike(ctx, defender);
  if (strike && defender.frame < strike.frames.startup + strike.frames.active) return 'COUNTER';
  return 'NORMAL';
}

function multiplier(ctx: TickContext, counter: CounterType): number {
  if (counter === 'COUNTER') return ctx.data.system.counterHitMultiplier;
  return counter === 'HI_COUNTER' ? ctx.data.system.hiCounterMultiplier : 1;
}

/**
 * Stun length that yields exactly `advantage` when the first active frame connects.
 * Later active frames leave the attacker with less recovery, hence better advantage.
 */
export function stunFrames(move: StrikeMove, advantage: number): number {
  return Math.max(1, move.frames.active - 1 + move.frames.recovery + advantage);
}

function contactPoint(ctx: TickContext, attacker: FighterState, defender: FighterState, move: StrikeMove): Vec3 {
  const [low, high] = LEVEL_SPAN[move.level];
  const f = forwardOf(attacker.facing);
  const height = isAirborne(defender) ? defender.pos.y + 0.4 : (low + high) / 2;
  return {
    x: defender.pos.x - f.x * HURT_RADIUS,
    y: ctx.state.stage.floorY + height,
    z: defender.pos.z - f.z * HURT_RADIUS,
  };
}

function push(defender: FighterState, yaw: number, speed: number): void {
  const f = forwardOf(yaw);
  defender.vel = { x: f.x * speed, y: 0, z: f.z * speed };
}

export function startKnockback(
  defender: FighterState,
  yaw: number,
  flight: NonNullable<FighterState['flight']>,
  speed = KNOCKBACK_SPEED,
  lift = KNOCKBACK_LIFT,
): void {
  const f = forwardOf(yaw);
  setAction(defender, 'KNOCKBACK', Infinity, 0);
  defender.flight = flight;
  defender.vel = { x: f.x * speed, y: lift, z: f.z * speed };
  // Fly backwards while looking at the source of the blow.
  defender.facing = wrapAngle(yaw + Math.PI);
}

function launch(ctx: TickContext, defender: FighterState, yaw: number, speed: number): void {
  const f = forwardOf(yaw);
  setAction(defender, 'LAUNCHED', Infinity, 0);
  defender.facing = wrapAngle(yaw + Math.PI);
  defender.vel = { x: f.x * LAUNCH_DRIFT, y: speed, z: f.z * LAUNCH_DRIFT };
  emit(ctx, { type: 'launch', defender: defender.index });
}

function applyAirReaction(defender: FighterState, move: StrikeMove, yaw: number): void {
  defender.juggleCount += 1;
  if (move.reaction === 'KNOCKBACK' || move.reaction === 'WALL_BOUNCE' || move.reaction === 'WALL_SPLAT') {
    return startKnockback(defender, yaw, move.reaction);
  }
  const f = forwardOf(yaw);
  const lift = Math.max(1, JUGGLE_POP - defender.juggleCount * JUGGLE_POP_DECAY);
  setAction(defender, 'LAUNCHED', Infinity, 0);
  defender.vel = { x: f.x * LAUNCH_DRIFT, y: lift, z: f.z * LAUNCH_DRIFT };
}

function applyCriticalStun(defender: FighterState, move: StrikeMove, yaw: number): void {
  const frames = clamp(stunFrames(move, STUN_ADVANTAGE), STUN_MIN_FRAMES, STUN_MAX_FRAMES);
  setAction(defender, 'CRITICAL_STUN', frames, 0);
  defender.stunCount += 1;
  push(defender, yaw, 1.2);
}

/** After MAX_STUNS the next hit must end the sequence with a knockdown or launch. */
function groundReaction(defender: FighterState, move: StrikeMove): HitReaction | null {
  const wasStunned = defender.action === 'CRITICAL_STUN' || defender.action === 'WALL_SPLAT' || defender.stunCount > 0;
  const endsCombo = defender.hp <= 0 || (wasStunned && defender.stunCount >= MAX_STUNS);
  if (endsCombo && (move.reaction === null || move.reaction === 'CRITICAL_STUN')) {
    return defender.hp <= 0 ? 'KNOCKBACK' : 'KNOCKDOWN';
  }
  // Plain hits on a stunned target keep it stunned and count toward the limit.
  if (wasStunned && move.reaction === null) return 'CRITICAL_STUN';
  return move.reaction;
}

function applyGroundReaction(ctx: TickContext, defender: FighterState, move: StrikeMove, yaw: number): void {
  const reaction = groundReaction(defender, move);
  switch (reaction) {
    case 'HIGH_LAUNCH':
    case 'LOW_LAUNCH':
      return launch(ctx, defender, yaw, LAUNCH_SPEED[reaction] * move.launchScale);
    case 'KNOCKBACK':
    case 'WALL_SPLAT':
    case 'WALL_BOUNCE':
      return startKnockback(defender, yaw, reaction);
    case 'CRITICAL_STUN':
      return applyCriticalStun(defender, move, yaw);
    case 'KNOCKDOWN':
      defender.facing = wrapAngle(yaw + Math.PI);
      knockDown(defender, 0);
      return push(defender, yaw, 2.5);
    case null:
      setAction(defender, 'HITSTUN', stunFrames(move, move.onHit), 0);
      push(defender, yaw, 1.6);
  }
}

function applyHit(ctx: TickContext, attacker: FighterState, defender: FighterState, move: StrikeMove, counter: CounterType): void {
  const pos = contactPoint(ctx, attacker, defender, move);
  const damage = applyDamage(defender, move.damage * multiplier(ctx, counter));
  const wasDown = defender.action === 'KNOCKDOWN';
  defender.comboHits += 1;
  defender.lastHitLevel = move.level;
  defender.backTurned = false;
  if (wasDown) {
    defender.downHitUsed = true;
  } else if (isAirborne(defender)) {
    applyAirReaction(defender, move, attacker.facing);
  } else {
    applyGroundReaction(ctx, defender, move, attacker.facing);
  }
  const heavy = damage >= HEAVY_DAMAGE;
  const freeze = counter === 'NORMAL' ? (heavy ? HITSTOP.heavy : HITSTOP.light) : HITSTOP[counter];
  ctx.state.hitstop = Math.max(ctx.state.hitstop, freeze);
  emit(ctx, {
    type: 'hit',
    attacker: attacker.index,
    defender: defender.index,
    moveId: move.id,
    damage,
    counter,
    level: move.level,
    heavy,
    stun: defender.action === 'CRITICAL_STUN',
    combo: defender.comboHits,
    pos,
  });
}

function applyBlock(ctx: TickContext, attacker: FighterState, defender: FighterState, move: StrikeMove): void {
  const pos = contactPoint(ctx, attacker, defender, move);
  const guard = defender.guard;
  setAction(defender, move.guardBreak ? 'GUARD_BROKEN' : 'BLOCKSTUN', stunFrames(move, move.onBlock), 0);
  push(defender, attacker.facing, move.guardBreak ? 2.4 : 1.4);
  if (!move.guardBreak) {
    defender.guard = guard;
    defender.crouching = guard === 'crouch';
  }
  const info = { attacker: attacker.index, defender: defender.index, pos };
  emit(ctx, move.guardBreak ? { type: 'guardBreak', ...info } : { type: 'block', ...info });
  ctx.state.hitstop = Math.max(ctx.state.hitstop, move.guardBreak ? HITSTOP.guardBreak : HITSTOP.block);
}

function applyArmor(ctx: TickContext, attacker: FighterState, defender: FighterState, move: StrikeMove): void {
  const damage = applyDamage(defender, move.damage);
  emit(ctx, { type: 'armor', defender: defender.index, damage, pos: contactPoint(ctx, attacker, defender, move) });
  ctx.state.hitstop = Math.max(ctx.state.hitstop, HITSTOP.light);
}

function startGrapple(
  ctx: TickContext,
  attacker: FighterState,
  victim: FighterState,
  move: ThrowMove | HoldMove,
  counter: CounterType,
): void {
  const boosted = Math.round(move.damage * multiplier(ctx, counter));
  const damage = move.kind === 'throw' && counter === 'HI_COUNTER' ? (move.hiCounterDamage ?? boosted) : boosted;
  const yaw = angleTo(attacker.pos, victim.pos);
  const f = forwardOf(yaw);
  setAction(attacker, 'GRAPPLING', Infinity, 0);
  setAction(victim, 'GRAPPLED', Infinity, 0);
  attacker.moveId = move.id;
  attacker.facing = yaw;
  victim.facing = wrapAngle(yaw + Math.PI);
  victim.backTurned = false;
  victim.pos = { x: attacker.pos.x + f.x * GRAPPLE_DISTANCE, y: 0, z: attacker.pos.z + f.z * GRAPPLE_DISTANCE };
  attacker.vel = { x: 0, y: 0, z: 0 };
  victim.vel = { x: 0, y: 0, z: 0 };
  ctx.state.grapple = {
    attacker: attacker.index,
    victim: victim.index,
    moveId: move.id,
    frame: 0,
    duration: move.duration,
    impactFrame: move.impactFrame,
    damage,
    counter,
    outcome: move.outcome,
    wallBonusDamage: move.kind === 'throw' ? move.wallBonusDamage : 0,
  };
}

function gripPoint(ctx: TickContext, a: FighterState, b: FighterState, height: number): Vec3 {
  return { x: (a.pos.x + b.pos.x) / 2, y: ctx.state.stage.floorY + height, z: (a.pos.z + b.pos.z) / 2 };
}

function applyHeld(ctx: TickContext, holder: FighterState, victim: FighterState): void {
  const hold = currentMove(ctx, holder);
  if (hold?.kind !== 'hold') return;
  emit(ctx, { type: 'holdSuccess', fighter: holder.index, moveId: hold.id, pos: gripPoint(ctx, holder, victim, 1.1) });
  holder.stunCount = 0;
  startGrapple(ctx, holder, victim, hold, 'NORMAL');
  ctx.state.hitstop = HITSTOP.hold;
}

interface StrikeContact {
  attacker: FighterState;
  defender: FighterState;
  move: StrikeMove;
  outcome: StrikeOutcome;
  counter: CounterType;
}

function findStrikeContact(ctx: TickContext, index: PlayerIndex): StrikeContact | null {
  const attacker = ctx.state.fighters[index];
  const defender = ctx.state.fighters[other(index)];
  const move = currentStrike(ctx, attacker);
  if (!move || attacker.contact || !isActive(move, attacker.frame)) return null;
  const outcome = classifyStrike(ctx, attacker, defender, move);
  if (outcome === 'whiff') return null;
  return { attacker, defender, move, outcome, counter: strikeCounterType(ctx, defender) };
}

function throwConnects(ctx: TickContext, attacker: FighterState, defender: FighterState, move: ThrowMove): boolean {
  if (!isActive(move, attacker.frame) || planarDistance(attacker.pos, defender.pos) > move.reach) return false;
  if (Math.abs(wrapAngle(angleTo(attacker.pos, defender.pos) - attacker.facing)) > 0.8) return false;
  const strike = currentStrike(ctx, defender);
  // A strike that is still coming out always beats the throw.
  if (strike && defender.frame < strike.frames.startup + strike.frames.active) return false;
  const throwable =
    isNeutral(defender) || ['STRIKE', 'THROW', 'HOLD', 'SIDESTEP', 'BACKDASH'].includes(defender.action);
  if (!throwable) return false;
  const crouching = defender.crouching || defender.guard === 'crouch';
  return move.type === 'LOW_THROW' ? crouching : !crouching;
}

function resolveThrows(ctx: TickContext): void {
  const { fighters } = ctx.state;
  const connects = fighters.map((attacker) => {
    const move = attacker.action === 'THROW' ? currentMove(ctx, attacker) : null;
    if (move?.kind !== 'throw') return null;
    return throwConnects(ctx, attacker, fighters[other(attacker.index)], move) ? move : null;
  });
  const [first, second] = connects;
  if (first && second) {
    for (const fighter of fighters) {
      setAction(fighter, 'HITSTUN', THROW_CLASH_FRAMES, 0);
      push(fighter, wrapAngle(fighter.facing + Math.PI), 4);
    }
    emit(ctx, { type: 'throwClash', pos: gripPoint(ctx, fighters[0], fighters[1], 1.2) });
    ctx.state.hitstop = HITSTOP.heavy;
    return;
  }
  const index: PlayerIndex | null = first ? 0 : second ? 1 : null;
  const move = first ?? second;
  if (index === null || !move) return;
  const attacker = fighters[index];
  const victim = fighters[other(index)];
  const counter: CounterType =
    victim.action === 'HOLD' ? 'HI_COUNTER' : victim.action === 'THROW' || victim.action === 'STRIKE' ? 'COUNTER' : 'NORMAL';
  emit(ctx, { type: 'throwStart', attacker: index, moveId: move.id, counter, pos: gripPoint(ctx, attacker, victim, 1.2) });
  startGrapple(ctx, attacker, victim, move, counter);
  ctx.state.hitstop = counter === 'NORMAL' ? HITSTOP.light : HITSTOP[counter];
}

/** Resolve everything that touches this frame. Strikes go first, so they beat throws. */
export function resolveCombat(ctx: TickContext): void {
  // Both contacts are found before either is applied: simultaneous strikes trade.
  const contacts = [findStrikeContact(ctx, 0), findStrikeContact(ctx, 1)];
  for (const contact of contacts) {
    if (!contact) continue;
    const { attacker, defender, move, outcome, counter } = contact;
    attacker.contact = true;
    if (outcome === 'held') applyHeld(ctx, defender, attacker);
    else if (outcome === 'block') applyBlock(ctx, attacker, defender, move);
    else if (outcome === 'armor') applyArmor(ctx, attacker, defender, move);
    else applyHit(ctx, attacker, defender, move, counter);
  }
  if (!ctx.state.grapple) resolveThrows(ctx);
}

function releaseGrapple(ctx: TickContext, attacker: FighterState, victim: FighterState): void {
  const grapple = ctx.state.grapple!;
  const away = attacker.facing;
  victim.stunCount = 0;
  enterNeutral(ctx, attacker);
  switch (grapple.outcome) {
    case 'KNOCKDOWN_LONG':
      victim.extraDownFrames = EXTRA_DOWN_FRAMES;
      return knockDown(victim, KNOCKDOWN_FALL_FRAMES);
    case 'FLING_AWAY':
    case 'FLING_DANGER': {
      const yaw = grapple.outcome === 'FLING_DANGER' ? dangerDirection(ctx.state.stage, victim.pos, away) : away;
      victim.pendingWallBonus = grapple.wallBonusDamage;
      return startKnockback(victim, yaw, 'KNOCKBACK', FLING_SPEED, FLING_LIFT);
    }
    case 'SWAP_SIDES': {
      const f = forwardOf(away);
      attacker.pos = { x: victim.pos.x + f.x * 1.1, y: 0, z: victim.pos.z + f.z * 1.1 };
      attacker.facing = away;
      attacker.backTurned = true;
      return setAction(victim, 'HITSTUN', HOLD_STAGGER_FRAMES, 0);
    }
    case 'STAGGER':
      setAction(victim, 'HITSTUN', HOLD_STAGGER_FRAMES, 0);
      return push(victim, away, 3);
    case 'PULL_CLOSE':
      return setAction(victim, 'HITSTUN', THROW_CLASH_FRAMES - 6, 0);
    case 'KNOCKDOWN':
      return knockDown(victim, KNOCKDOWN_FALL_FRAMES);
  }
}

export function tickGrapple(ctx: TickContext): void {
  const grapple = ctx.state.grapple;
  if (!grapple) return;
  grapple.frame += 1;
  const attacker = ctx.state.fighters[grapple.attacker];
  const victim = ctx.state.fighters[grapple.victim];
  attacker.frame += 1;
  victim.frame += 1;
  if (grapple.frame === grapple.impactFrame) {
    const damage = applyDamage(victim, grapple.damage);
    victim.comboHits += 1;
    ctx.state.hitstop = HITSTOP.heavy;
    emit(ctx, {
      type: 'throwImpact',
      attacker: attacker.index,
      defender: victim.index,
      damage,
      counter: grapple.counter,
      pos: { x: victim.pos.x, y: ctx.state.stage.floorY + 0.3, z: victim.pos.z },
    });
  }
  if (grapple.frame >= grapple.duration) {
    releaseGrapple(ctx, attacker, victim);
    ctx.state.grapple = null;
  }
}
