/** Arena bounds, wall splat/bounce, breakable railing, lanterns and the drop to the lower tier. */
import {
  BODY_RADIUS,
  COURTYARD_GAP,
  DANGER_SEEK_RANGE,
  DROP_ATTACKER_JUMP,
  DROP_ATTACKER_LAND,
  DROP_FALL_FRAMES,
  DROP_TOTAL_FRAMES,
  DT,
  GRAVITY,
  GROUND_FRICTION,
  HITSTOP,
  KNOCKDOWN_FALL_FRAMES,
  LANTERN_EXTRA_STUN,
  LANTERN_RADIUS,
  WALL_BOUNCE_LIFT,
  WALL_BOUNCE_SPEED,
  WALL_MARGIN,
  WALL_SPLAT_FRAMES,
} from './constants';
import { emit, other, type TickContext } from './context';
import { angleTo, clamp, planarDistance } from './math';
import { enterNeutral, knockDown, setAction } from './stateMachine';
import type {
  DangerZoneJson,
  DangerZoneType,
  FighterState,
  LanternState,
  SideId,
  StageJson,
  StageState,
  TierId,
  TierJson,
  Vec3,
} from './types';

export type SideKind = 'WALL' | 'RAIL' | 'BREAKABLE';

export const SIDE_DIRECTIONS: Readonly<Record<SideId, { x: number; z: number }>> = {
  left: { x: -1, z: 0 },
  right: { x: 1, z: 0 },
  back: { x: 0, z: -1 },
  front: { x: 0, z: 1 },
};

/** Upper deck: corridor wall on the left, solid rail at the back, breakable rails right and front. */
export function sideKind(tierId: TierId, side: SideId): SideKind {
  if (tierId === 'TIER_LOWER' || side === 'left') return 'WALL';
  return side === 'back' ? 'RAIL' : 'BREAKABLE';
}

export function tierOf(stage: StageJson, id: TierId): TierJson {
  const tier = stage.tiers.find((t) => t.id === id);
  if (!tier) throw new Error(`Stage is missing tier ${id}`);
  return tier;
}

function zone(stage: StageJson, type: DangerZoneType, tierId: TierId): DangerZoneJson | undefined {
  return stage.dangerZones.find((z) => z.type === type && (z.tierId === 'BOTH' || z.tierId === tierId));
}

function lanternSpots(tierId: TierId, halfW: number, halfD: number): [number, number][] {
  const inset = 0.75;
  const back: [number, number][] = [
    [-halfW + inset, -halfD + inset],
    [halfW - inset, -halfD + inset],
  ];
  return tierId === 'TIER_UPPER' ? back : [...back, [-halfW + inset, halfD - inset], [halfW - inset, halfD - inset]];
}

export function createStageState(stage: StageJson, tierId: TierId, brokenSide: SideId | null = null): StageState {
  const tier = tierOf(stage, tierId);
  const upper = tierOf(stage, 'TIER_UPPER');
  const halfWidth = tier.dimensionsMeters.width / 2;
  const halfDepth = tier.dimensionsMeters.depth / 2;
  const isLower = tierId === 'TIER_LOWER';
  // The courtyard sits next to whichever railing was broken.
  const centerX = isLower && brokenSide !== 'front' ? upper.dimensionsMeters.width / 2 + COURTYARD_GAP + halfWidth : 0;
  const centerZ = isLower && brokenSide === 'front' ? upper.dimensionsMeters.depth / 2 + COURTYARD_GAP + halfDepth : 0;
  return {
    tierId,
    centerX,
    centerZ,
    halfWidth,
    halfDepth,
    floorY: tier.elevationMeters,
    brokenSide,
    lanterns: lanternSpots(tierId, halfWidth, halfDepth).map(([x, z], i) => ({
      id: `${tierId}_LANTERN_${i}`,
      x: centerX + x,
      z: centerZ + z,
      broken: false,
    })),
  };
}

/** The side a position is pressed against, if any. */
export function touchedSide(stage: StageState, pos: Vec3): SideId | null {
  const x = pos.x - stage.centerX;
  const z = pos.z - stage.centerZ;
  const overX = Math.abs(x) - (stage.halfWidth - WALL_MARGIN);
  const overZ = Math.abs(z) - (stage.halfDepth - WALL_MARGIN);
  if (overX < 0 && overZ < 0) return null;
  if (overX >= overZ) return x > 0 ? 'right' : 'left';
  return z > 0 ? 'front' : 'back';
}

function clampInside(stage: StageState, pos: Vec3): void {
  const limitX = stage.halfWidth - WALL_MARGIN;
  const limitZ = stage.halfDepth - WALL_MARGIN;
  pos.x = clamp(pos.x, stage.centerX - limitX, stage.centerX + limitX);
  pos.z = clamp(pos.z, stage.centerZ - limitZ, stage.centerZ + limitZ);
}

/** Direction (yaw) of the nearest hazard, or `fallback` if none is in range. */
export function dangerDirection(stage: StageState, pos: Vec3, fallback: number): number {
  const targets: { yaw: number; distance: number }[] = [];
  for (const side of ['left', 'right', 'front', 'back'] as const) {
    if (sideKind(stage.tierId, side) === 'RAIL') continue;
    const n = SIDE_DIRECTIONS[side];
    const half = n.x !== 0 ? stage.halfWidth : stage.halfDepth;
    const along = n.x !== 0 ? (pos.x - stage.centerX) * n.x : (pos.z - stage.centerZ) * n.z;
    // Breakable rails are the prize, so they win over a slightly closer wall.
    const bias = sideKind(stage.tierId, side) === 'BREAKABLE' ? 2 : 0;
    targets.push({ yaw: Math.atan2(n.x, n.z), distance: half - along - bias });
  }
  for (const lantern of stage.lanterns) {
    if (lantern.broken) continue;
    const spot = { x: lantern.x, y: 0, z: lantern.z };
    targets.push({ yaw: angleTo(pos, spot), distance: planarDistance(pos, spot) });
  }
  const best = targets.reduce<{ yaw: number; distance: number } | null>(
    (a, b) => (a && a.distance <= b.distance ? a : b),
    null,
  );
  return best && best.distance <= DANGER_SEEK_RANGE ? best.yaw : fallback;
}

export function applyDamage(fighter: FighterState, amount: number): number {
  const damage = Math.round(amount);
  fighter.hp = Math.max(0, fighter.hp - damage);
  fighter.comboDamage += damage;
  return damage;
}

const worldPos = (stage: StageState, pos: Vec3, height: number): Vec3 => ({
  x: pos.x,
  y: stage.floorY + pos.y + height,
  z: pos.z,
});

function startDrop(ctx: TickContext, victim: FighterState, side: SideId): void {
  const { state, data } = ctx;
  const n = SIDE_DIRECTIONS[side];
  const upper = state.stage;
  const lower = createStageState(data.stage, 'TIER_LOWER', side);
  const height = upper.floorY - lower.floorY;
  const attacker = state.fighters[other(victim.index)];
  const landing = (distance: number): Vec3 => {
    const spot = {
      x: n.x !== 0 ? n.x * (upper.halfWidth + distance) : victim.pos.x,
      y: 0,
      z: n.z !== 0 ? n.z * (upper.halfDepth + distance) : victim.pos.z,
    };
    clampInside(lower, spot);
    return spot;
  };
  // From here on heights are relative to the lower floor.
  state.stage = lower;
  state.drop = {
    victim: victim.index,
    side,
    frame: 0,
    victimFrom: { ...victim.pos, y: victim.pos.y + height },
    victimTo: landing(5),
    attackerFrom: { ...attacker.pos, y: height },
    attackerTo: landing(2.6),
  };
  setAction(victim, 'STAGE_DROP');
  setAction(attacker, 'STAGE_DROP');
  victim.pos = { ...state.drop.victimFrom };
  attacker.pos = { ...state.drop.attackerFrom };
}

function hitBreakableRail(ctx: TickContext, fighter: FighterState, side: SideId): void {
  const { state, data } = ctx;
  const rail = zone(data.stage, 'BREAKABLE_RAILING', state.stage.tierId);
  const damage = applyDamage(fighter, (rail?.bonusDamage ?? 0) + fighter.pendingWallBonus);
  fighter.pendingWallBonus = 0;
  emit(ctx, { type: 'railBreak', defender: fighter.index, damage, side, pos: worldPos(state.stage, fighter.pos, 0.6) });
  state.hitstop = HITSTOP.wall;
  if (rail?.triggersStageDrop) startDrop(ctx, fighter, side);
}

function bounceOffWall(ctx: TickContext, fighter: FighterState, side: SideId, extraStun: number): void {
  const n = SIDE_DIRECTIONS[side];
  const splat = fighter.flight === 'WALL_SPLAT' || extraStun > 0;
  fighter.wallHitUsed = true;
  fighter.stunCount = 1;
  if (splat) {
    setAction(fighter, 'WALL_SPLAT', WALL_SPLAT_FRAMES + extraStun);
    fighter.vel = { x: 0, y: 0, z: 0 };
    fighter.pos.y = 0;
  } else {
    setAction(fighter, 'LAUNCHED');
    fighter.vel = { x: -n.x * WALL_BOUNCE_SPEED, y: WALL_BOUNCE_LIFT, z: -n.z * WALL_BOUNCE_SPEED };
  }
  fighter.flight = null;
  ctx.state.hitstop = HITSTOP.wall;
}

function hitWall(ctx: TickContext, fighter: FighterState, side: SideId): void {
  const { state, data } = ctx;
  const kind = sideKind(state.stage.tierId, side);
  if (kind === 'BREAKABLE') return hitBreakableRail(ctx, fighter, side);
  if (fighter.wallHitUsed) {
    // One wall hit per combo: afterwards the flight simply dies at the wall.
    fighter.vel.x = 0;
    fighter.vel.z = 0;
    return;
  }
  const base = kind === 'WALL' ? (zone(data.stage, 'SOLID_WALL', state.stage.tierId)?.bonusDamage ?? 0) : 0;
  const damage = applyDamage(fighter, base + fighter.pendingWallBonus);
  fighter.pendingWallBonus = 0;
  emit(ctx, { type: 'wallHit', defender: fighter.index, damage, side, pos: worldPos(state.stage, fighter.pos, 1) });
  bounceOffWall(ctx, fighter, side, 0);
}

function hitLantern(ctx: TickContext, fighter: FighterState, lantern: LanternState): void {
  const { state, data } = ctx;
  const prop = zone(data.stage, 'DESTRUCTIBLE_PROP', state.stage.tierId);
  const damage = applyDamage(fighter, (prop?.bonusDamage ?? 0) + fighter.pendingWallBonus);
  fighter.pendingWallBonus = 0;
  lantern.broken = true;
  const pos = worldPos(state.stage, { x: lantern.x, y: 0, z: lantern.z }, 1);
  emit(ctx, { type: 'lanternBreak', defender: fighter.index, damage, lanternId: lantern.id, pos });
  const side: SideId = fighter.pos.x - state.stage.centerX > 0 ? 'right' : 'left';
  bounceOffWall(ctx, fighter, side, LANTERN_EXTRA_STUN);
}

function collideLanterns(ctx: TickContext, fighter: FighterState): void {
  for (const lantern of ctx.state.stage.lanterns) {
    if (lantern.broken) continue;
    const dx = fighter.pos.x - lantern.x;
    const dz = fighter.pos.z - lantern.z;
    const distance = Math.hypot(dx, dz);
    const minimum = LANTERN_RADIUS + BODY_RADIUS;
    if (distance >= minimum) continue;
    if (fighter.action === 'KNOCKBACK' && !fighter.wallHitUsed) return hitLantern(ctx, fighter, lantern);
    const push = distance > 1e-4 ? (minimum - distance) / distance : 0;
    fighter.pos.x += dx * push;
    fighter.pos.z += dz * push;
  }
}

function integrateAir(ctx: TickContext, fighter: FighterState): void {
  fighter.pos.x += fighter.vel.x * DT;
  fighter.pos.y += fighter.vel.y * DT;
  fighter.pos.z += fighter.vel.z * DT;
  fighter.vel.y -= GRAVITY * DT;
  if (fighter.pos.y > 0 || fighter.vel.y > 0) return;
  const heavy = fighter.vel.y < -4;
  knockDown(fighter, KNOCKDOWN_FALL_FRAMES);
  emit(ctx, { type: 'land', fighter: fighter.index, heavy, pos: worldPos(ctx.state.stage, fighter.pos, 0) });
}

/** Velocity integration, wall/lantern reactions and clamping for one fighter. */
export function updateBody(ctx: TickContext, fighter: FighterState): void {
  if (fighter.action === 'LAUNCHED' || fighter.action === 'KNOCKBACK') {
    integrateAir(ctx, fighter);
  } else {
    fighter.pos.x += fighter.vel.x * DT;
    fighter.pos.z += fighter.vel.z * DT;
    fighter.vel.x *= GROUND_FRICTION;
    fighter.vel.z *= GROUND_FRICTION;
  }
  if (fighter.action === 'KNOCKBACK') {
    const side = touchedSide(ctx.state.stage, fighter.pos);
    const n = side ? SIDE_DIRECTIONS[side] : null;
    if (side && n && fighter.vel.x * n.x + fighter.vel.z * n.z > 0.5) hitWall(ctx, fighter, side);
    if (ctx.state.drop) return;
  }
  collideLanterns(ctx, fighter);
  clampInside(ctx.state.stage, fighter.pos);
}

/** Keep the two bodies from overlapping (skipped while someone is down or airborne). */
export function separateFighters(ctx: TickContext): void {
  const [a, b] = ctx.state.fighters;
  const passable = (f: FighterState): boolean =>
    f.pos.y > 0.3 || f.action === 'KNOCKDOWN' || f.action === 'KNOCKBACK' || f.action === 'KO';
  if (passable(a) || passable(b)) return;
  const dx = b.pos.x - a.pos.x;
  const dz = b.pos.z - a.pos.z;
  const distance = Math.hypot(dx, dz);
  const overlap = BODY_RADIUS * 2 - distance;
  if (overlap <= 0) return;
  const nx = distance > 1e-4 ? dx / distance : 1;
  const nz = distance > 1e-4 ? dz / distance : 0;
  a.pos.x -= (nx * overlap) / 2;
  a.pos.z -= (nz * overlap) / 2;
  b.pos.x += (nx * overlap) / 2;
  b.pos.z += (nz * overlap) / 2;
  clampInside(ctx.state.stage, a.pos);
  clampInside(ctx.state.stage, b.pos);
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function arc(from: Vec3, to: Vec3, t: number, hop: number): Vec3 {
  const fall = hop * 4 * t * (1 - t);
  return { x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t * t) + fall, z: lerp(from.z, to.z, t) };
}

/** Scripted fall to the courtyard: victim first, then the attacker leaps after them. */
export function tickDrop(ctx: TickContext): void {
  const { state, data } = ctx;
  const drop = state.drop;
  if (!drop) return;
  drop.frame += 1;
  const victim = state.fighters[drop.victim];
  const attacker = state.fighters[other(drop.victim)];
  victim.frame += 1;
  attacker.frame += 1;
  if (drop.frame < DROP_FALL_FRAMES) {
    victim.pos = arc(drop.victimFrom, drop.victimTo, drop.frame / DROP_FALL_FRAMES, 0.4);
  } else if (drop.frame === DROP_FALL_FRAMES) {
    victim.pos = { ...drop.victimTo };
    const rail = data.stage.dangerZones.find((z) => z.type === 'BREAKABLE_RAILING');
    const damage = applyDamage(victim, rail?.dropFallBonusDamage ?? 0);
    emit(ctx, { type: 'dropLand', defender: victim.index, damage, pos: worldPos(state.stage, victim.pos, 0) });
  }
  if (drop.frame >= DROP_ATTACKER_JUMP && drop.frame <= DROP_ATTACKER_LAND) {
    const t = (drop.frame - DROP_ATTACKER_JUMP) / (DROP_ATTACKER_LAND - DROP_ATTACKER_JUMP);
    attacker.pos = arc(drop.attackerFrom, drop.attackerTo, t, 0.9);
    attacker.facing = angleTo(attacker.pos, drop.victimTo);
    if (t === 1) emit(ctx, { type: 'land', fighter: attacker.index, heavy: false, pos: worldPos(state.stage, attacker.pos, 0) });
  }
  if (drop.frame < DROP_TOTAL_FRAMES) return;
  state.drop = null;
  victim.vel = { x: 0, y: 0, z: 0 };
  victim.flight = null;
  victim.facing = angleTo(victim.pos, attacker.pos);
  victim.downHitUsed = true;
  knockDown(victim, KNOCKDOWN_FALL_FRAMES);
  enterNeutral(ctx, attacker);
}
