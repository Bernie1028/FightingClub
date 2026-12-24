/**
 * Strict types for the source JSON (moves_data.json / stage_data.json) and for the
 * runtime state of the pure combat engine. Nothing here may import Three.js or the DOM.
 */
import type { InputBufferState } from '../core/InputBuffer';

// ---------------------------------------------------------------------------
// Source JSON
// ---------------------------------------------------------------------------

export type HitLevel = 'HIGH' | 'MID' | 'LOW';

export type HitReaction =
  | 'CRITICAL_STUN'
  | 'LOW_LAUNCH'
  | 'HIGH_LAUNCH'
  | 'WALL_SPLAT'
  | 'WALL_BOUNCE'
  | 'KNOCKBACK'
  | 'KNOCKDOWN';

export type StrikeProperty = 'LOW_CRUSH' | 'AIRBORNE_LOW_CRUSH' | 'GUARD_BREAK' | 'SUPER_ARMOR_6_14F';
export type ThrowType = 'HIGH_THROW' | 'LOW_THROW' | 'COMMAND_THROW';
export type HoldType = 'HOLD_HIGH' | 'HOLD_MID' | 'HOLD_MID_P' | 'HOLD_MID_K' | 'HOLD_LOW';

export interface FrameData {
  startup: number;
  active: number;
  recovery: number;
}

export interface StrikeJson {
  id: string;
  name: string;
  input: string;
  hitLevels: HitLevel[];
  frames: FrameData;
  damage: number[];
  onBlock: number;
  onHit?: number | undefined;
  hitReaction?: HitReaction | undefined;
  properties?: StrikeProperty[] | undefined;
  advanceMeters?: number | undefined;
  notes: string;
}

export interface ThrowJson {
  id: string;
  name: string;
  input: string;
  type: ThrowType;
  frames: FrameData;
  damage: number;
  wallBonusDamage?: number | undefined;
  hiCounterDamage?: number | undefined;
  notes: string;
}

export interface HoldJson {
  id: string;
  name: string;
  input: string;
  type: HoldType;
  activeWindow: [number, number];
  damage: number;
  notes: string;
}

export interface CharacterJson {
  id: string;
  name: string;
  nameEn: string;
  image: string;
  profile: {
    nationality: string;
    age: number;
    heightCm: number;
    weightKg: number;
    bloodType: string;
    birthday: string;
    style: string;
    archetype: string;
  };
  stats: {
    moveSpeedMps: number;
    sideStepEvadeFrames: [number, number];
    throwDamageTier: string;
    holdDamageTier: string;
  };
  strikes: StrikeJson[];
  throwsAndHolds: (ThrowJson | HoldJson)[];
}

export interface SystemJson {
  fps: number;
  baseHp: number;
  trianglePriority: string;
  counterHitMultiplier: number;
  hiCounterMultiplier: number;
  holdWindowFrames: [number, number];
  holdWhiffRecoveryFrames: number;
  tagIn: { input: string; startup: number; onBlock: number };
}

export interface MovesJson {
  system: SystemJson;
  characters: CharacterJson[];
  tagCombos: {
    id: string;
    name: string;
    trigger: string;
    totalDamage: number;
    unblockable: boolean;
    stageInteraction: boolean;
  }[];
}

export type TierId = 'TIER_UPPER' | 'TIER_LOWER';

export interface TierJson {
  id: TierId;
  name: string;
  dimensionsMeters: { width: number; depth: number };
  surfaceMaterial: string;
  elevationMeters: number;
  ambientEffects: string[];
}

export type DangerZoneType = 'BREAKABLE_RAILING' | 'DESTRUCTIBLE_PROP' | 'SOLID_WALL';

export interface DangerZoneJson {
  id: string;
  tierId: TierId | 'BOTH';
  type: DangerZoneType;
  bonusDamage: number;
  triggersStageDrop?: boolean | undefined;
  dropFallBonusDamage?: number | undefined;
  targetTierId?: TierId | undefined;
  hitReaction?: string | undefined;
}

export interface StageJson {
  stageId: string;
  name: string;
  nameEn: string;
  conceptArtFilename: string;
  tiers: TierJson[];
  dangerZones: DangerZoneJson[];
  lighting: {
    keyLightColor: string;
    keyLightIntensity: number;
    lanternAccentColor: string;
    fogColor: string;
    timeOfDay: string;
  };
}

// ---------------------------------------------------------------------------
// Normalised moves (built by data/loader.ts)
// ---------------------------------------------------------------------------

/** Numpad notation relative to the fighter: 6 = toward the opponent. */
export type Direction = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type CommandButton = 'P' | 'K' | 'PK' | 'T' | 'H';
export type Motion = '66' | '63214' | '41236';

export interface Command {
  button: CommandButton;
  dir: Direction | null;
  motion: Motion | null;
}

export interface FollowUp {
  command: Command;
  moveId: string;
}

export interface StrikeMove {
  kind: 'strike';
  id: string;
  /** Id of the JSON entry this hit came from (several hits share one string). */
  sourceId: string;
  name: string;
  notation: string;
  /** Commands that start this move from neutral. Empty for mid-string hits. */
  commands: Command[];
  requiresBackTurned: boolean;
  level: HitLevel;
  limb: 'P' | 'K';
  frames: FrameData;
  damage: number;
  onBlock: number;
  onHit: number;
  reaction: HitReaction | null;
  guardBreak: boolean;
  lowCrush: boolean;
  airborne: boolean;
  armor: readonly [number, number] | null;
  advance: number;
  reach: number;
  launchScale: number;
  anim: string;
  followUps: FollowUp[];
}

export type GrappleOutcome =
  | 'KNOCKDOWN'
  | 'KNOCKDOWN_LONG'
  | 'FLING_AWAY'
  | 'FLING_DANGER'
  | 'SWAP_SIDES'
  | 'STAGGER'
  | 'PULL_CLOSE';

export interface GrappleSpec {
  anim: string;
  duration: number;
  impactFrame: number;
  outcome: GrappleOutcome;
}

export interface ThrowMove extends GrappleSpec {
  kind: 'throw';
  id: string;
  name: string;
  notation: string;
  commands: Command[];
  type: ThrowType;
  frames: FrameData;
  damage: number;
  hiCounterDamage: number | null;
  wallBonusDamage: number;
  reach: number;
}

export interface HoldMove extends GrappleSpec {
  kind: 'hold';
  id: string;
  name: string;
  notation: string;
  commands: Command[];
  type: HoldType;
  window: readonly [number, number];
  damage: number;
}

export type Move = StrikeMove | ThrowMove | HoldMove;

export interface CharacterDef {
  id: string;
  name: string;
  nameEn: string;
  profile: CharacterJson['profile'];
  stats: CharacterJson['stats'];
  moves: Readonly<Record<string, Move>>;
  /** Move ids that can start from neutral, most specific command first. */
  rootMoveIds: readonly string[];
}

export interface GameData {
  system: SystemJson;
  characters: Readonly<Record<string, CharacterDef>>;
  characterOrder: readonly string[];
  tagCombos: MovesJson['tagCombos'];
  stage: StageJson;
}

// ---------------------------------------------------------------------------
// Runtime state
// ---------------------------------------------------------------------------

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type ActionId =
  | 'IDLE'
  | 'WALK'
  | 'RUN'
  | 'CROUCH'
  | 'SIDESTEP'
  | 'BACKDASH'
  | 'STRIKE'
  | 'THROW'
  | 'HOLD'
  | 'GRAPPLING'
  | 'GRAPPLED'
  | 'BLOCKSTUN'
  | 'GUARD_BROKEN'
  | 'HITSTUN'
  | 'CRITICAL_STUN'
  | 'LAUNCHED'
  | 'KNOCKBACK'
  | 'WALL_SPLAT'
  | 'KNOCKDOWN'
  | 'GETUP'
  | 'STAGE_DROP'
  | 'KO'
  | 'WIN';

export type GuardStance = 'none' | 'stand' | 'crouch';
export type CounterType = 'NORMAL' | 'COUNTER' | 'HI_COUNTER';
export type PlayerIndex = 0 | 1;

export interface FighterState {
  index: PlayerIndex;
  charId: string;
  hp: number;
  pos: Vec3;
  vel: Vec3;
  /** Yaw in radians; forward = (sin, cos) on the XZ plane. */
  facing: number;
  action: ActionId;
  /** 1-based frame inside the current action (0 = entered after this tick's update). */
  frame: number;
  /** Total frames of the action; Infinity for open-ended ones. */
  duration: number;
  /** Increments on every action change so views/AI can detect new instances. */
  actionSerial: number;
  moveId: string | null;
  /** The current strike already touched the opponent. */
  contact: boolean;
  guard: GuardStance;
  crouching: boolean;
  backTurned: boolean;
  /** Local movement for animation: forward / lateral, -1..1. */
  moveForward: number;
  moveLateral: number;
  stunCount: number;
  juggleCount: number;
  wallHitUsed: boolean;
  downHitUsed: boolean;
  /** Reaction carried by the current knockback flight. */
  flight: 'KNOCKBACK' | 'WALL_SPLAT' | 'WALL_BOUNCE' | null;
  pendingWallBonus: number;
  extraDownFrames: number;
  lastHitLevel: HitLevel;
  comboHits: number;
  comboDamage: number;
  input: InputBufferState;
}

export interface GrappleState {
  attacker: PlayerIndex;
  victim: PlayerIndex;
  moveId: string;
  frame: number;
  duration: number;
  impactFrame: number;
  damage: number;
  counter: CounterType;
  outcome: GrappleOutcome;
  wallBonusDamage: number;
}

export type SideId = 'left' | 'right' | 'front' | 'back';

export interface LanternState {
  id: string;
  x: number;
  z: number;
  broken: boolean;
}

export interface StageState {
  tierId: TierId;
  centerX: number;
  centerZ: number;
  halfWidth: number;
  halfDepth: number;
  floorY: number;
  lanterns: LanternState[];
  brokenSide: SideId | null;
}

export interface DropState {
  victim: PlayerIndex;
  side: SideId;
  frame: number;
  victimFrom: Vec3;
  victimTo: Vec3;
  attackerFrom: Vec3;
  attackerTo: Vec3;
}

export type MatchPhase = 'INTRO' | 'FIGHT' | 'KO' | 'MATCH_END';

export interface MatchConfig {
  characters: [string, string];
  roundsToWin: number;
  roundSeconds: number;
  /** Practice: no timer, no KO, HP refills. */
  practice: boolean;
}

export interface MatchState {
  frame: number;
  config: MatchConfig;
  phase: MatchPhase;
  phaseFrame: number;
  round: number;
  wins: [number, number];
  /** Remaining round time in frames. */
  timer: number;
  roundWinner: PlayerIndex | 'DRAW' | null;
  koReason: 'KO' | 'TIME_UP' | null;
  fighters: [FighterState, FighterState];
  stage: StageState;
  /** Unit vector pointing to screen-right; the camera sits on its perpendicular. */
  viewRight: { x: number; z: number };
  hitstop: number;
  grapple: GrappleState | null;
  drop: DropState | null;
  /** Events emitted by the latest tick only. */
  events: GameEvent[];
}

export type GameEvent =
  | { type: 'roundIntro'; round: number }
  | { type: 'fight' }
  | { type: 'strikeStart'; fighter: PlayerIndex; moveId: string }
  | {
      type: 'hit';
      attacker: PlayerIndex;
      defender: PlayerIndex;
      moveId: string;
      damage: number;
      counter: CounterType;
      level: HitLevel;
      heavy: boolean;
      stun: boolean;
      combo: number;
      pos: Vec3;
    }
  | { type: 'block'; attacker: PlayerIndex; defender: PlayerIndex; pos: Vec3 }
  | { type: 'guardBreak'; attacker: PlayerIndex; defender: PlayerIndex; pos: Vec3 }
  | { type: 'armor'; defender: PlayerIndex; damage: number; pos: Vec3 }
  | { type: 'holdSuccess'; fighter: PlayerIndex; moveId: string; pos: Vec3 }
  | { type: 'throwStart'; attacker: PlayerIndex; moveId: string; counter: CounterType; pos: Vec3 }
  | { type: 'throwImpact'; attacker: PlayerIndex; defender: PlayerIndex; damage: number; counter: CounterType; pos: Vec3 }
  | { type: 'throwClash'; pos: Vec3 }
  | { type: 'launch'; defender: PlayerIndex }
  | { type: 'wallHit'; defender: PlayerIndex; damage: number; pos: Vec3; side: SideId }
  | { type: 'lanternBreak'; defender: PlayerIndex; damage: number; lanternId: string; pos: Vec3 }
  | { type: 'railBreak'; defender: PlayerIndex; damage: number; side: SideId; pos: Vec3 }
  | { type: 'dropLand'; defender: PlayerIndex; damage: number; pos: Vec3 }
  | { type: 'land'; fighter: PlayerIndex; pos: Vec3; heavy: boolean }
  | { type: 'sidestep'; fighter: PlayerIndex }
  | { type: 'ko'; loser: PlayerIndex | 'DRAW' }
  | { type: 'timeUp' }
  | { type: 'roundEnd'; winner: PlayerIndex | 'DRAW' }
  | { type: 'matchEnd'; winner: PlayerIndex };
