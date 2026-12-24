/** Tunables the design documents leave open. Distances in metres, speeds in m/s, time in frames. */
export const DT = 1 / 60;

export const BODY_RADIUS = 0.3;
export const HURT_RADIUS = 0.28;
export const HIT_HALF_WIDTH = 0.38;
export const STANDING_HEIGHT = 1.7;
export const CROUCHING_HEIGHT = 1.05;
export const AIRBORNE_THICKNESS = 0.75;

/** Vertical span covered by each hit level, relative to the attacker's feet. */
export const LEVEL_SPAN = {
  HIGH: [1.1, 1.8],
  MID: [0.4, 1.5],
  LOW: [0, 0.45],
} as const;

export const WALK_SPEED_RATIO = 0.5;
export const BACK_WALK_RATIO = 0.42;
export const LATERAL_WALK_RATIO = 0.4;
export const TURN_RATE = 0.22;
/** Strikes home in on the target only during their first frames, so sidesteps can evade. */
export const STRIKE_TRACK_FRAMES = 3;
export const BACK_TURN_ANGLE = Math.PI * 0.6;
export const GUARD_ARC = Math.PI * 0.45;

export const SIDESTEP_FRAMES = 26;
export const SIDESTEP_MOVE_FRAMES = 18;
export const SIDESTEP_DISTANCE = 1.5;
/** Attacks can cancel the sidestep's tail once its evasion is over. */
export const SIDESTEP_CANCEL_GRACE = 2;
export const BACKDASH_FRAMES = 22;
export const BACKDASH_DISTANCE = 1.5;

export const GRAVITY = 16;
export const LAUNCH_SPEED = { HIGH_LAUNCH: 7.0, LOW_LAUNCH: 5.0 } as const;
export const LAUNCH_DRIFT = 0.8;
export const JUGGLE_POP = 3.4;
export const JUGGLE_POP_DECAY = 0.55;
export const JUGGLE_LIMIT = 5;
export const KNOCKBACK_SPEED = 8.5;
export const KNOCKBACK_LIFT = 3.0;
export const FLING_SPEED = 10.5;
export const FLING_LIFT = 3.4;
export const WALL_BOUNCE_SPEED = 2.4;
export const WALL_BOUNCE_LIFT = 5.2;
export const GROUND_FRICTION = 0.86;

export const STUN_MIN_FRAMES = 25;
export const STUN_MAX_FRAMES = 35;
export const STUN_ADVANTAGE = 11;
/** After this many stuns the next hit always knocks down or launches. */
export const MAX_STUNS = 2;
export const STUN_HOLD_LOCKOUT = 4;

export const WALL_SPLAT_FRAMES = 38;
export const LANTERN_EXTRA_STUN = 15;
export const KNOCKDOWN_FRAMES = 46;
export const KNOCKDOWN_FALL_FRAMES = 14;
export const QUICK_RISE_FRAME = 24;
export const EXTRA_DOWN_FRAMES = 12;
export const GETUP_FRAMES = 24;
export const GRAPPLE_DISTANCE = 0.72;
export const HOLD_STAGGER_FRAMES = 24;
export const THROW_CLASH_FRAMES = 22;

export const HITSTOP = { block: 5, light: 6, heavy: 10, COUNTER: 13, HI_COUNTER: 20, hold: 14, guardBreak: 12, wall: 10 } as const;
export const HEAVY_DAMAGE = 20;

export const WALL_MARGIN = 0.38;
export const LANTERN_RADIUS = 0.42;
export const DANGER_SEEK_RANGE = 6.5;

export const DROP_FALL_FRAMES = 58;
export const DROP_ATTACKER_JUMP = 40;
export const DROP_ATTACKER_LAND = 82;
export const DROP_TOTAL_FRAMES = 104;
/** Gap between the upper deck's edge and the courtyard. */
export const COURTYARD_GAP = 1;

export const INTRO_FRAMES_FIRST = 170;
export const INTRO_FRAMES = 110;
export const FIGHT_CALL_FRAME_OFFSET = 40;
export const KO_FRAMES = 190;
export const START_DISTANCE = 2.6;
/** Radians per frame the camera axis may turn to follow the fighters. */
export const VIEW_TURN_RATE = 0.075;
