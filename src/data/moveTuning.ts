/**
 * Presentation / spacing values the design JSON does not define (reach, step-in distance,
 * animation ids, grapple choreography). Frame data and damage always come from the JSON.
 * Anything missing here falls back to DEFAULT_*, so a new character works from JSON alone.
 */
import type { Command, GrappleSpec, HitLevel, HoldType, ThrowType } from '../engine/types';

export interface StrikeTuning {
  reach?: number;
  advance?: number;
  anim?: string;
  launchScale?: number;
  /** Extra cancels described only in the JSON `notes`. */
  extraFollowUps?: { command: Command; moveId: string }[];
}

export interface GrappleTuning extends Partial<GrappleSpec> {
  reach?: number;
}

/** Keyed by hit id: the JSON id for a string's last hit, `<id>#<n>` for synthesised earlier hits. */
export const STRIKE_TUNING: Readonly<Record<string, StrikeTuning>> = {
  AO_P: { reach: 1.2, anim: 'chopL' },
  AO_PP: {
    reach: 1.2,
    anim: 'palmR',
    extraFollowUps: [{ command: { button: 'K', dir: 2, motion: null }, moveId: 'AO_2K' }],
  },
  AO_PPP: { reach: 1.25, advance: 0.45, anim: 'spearHandL' },
  AO_6P: { reach: 1.3, advance: 0.7, anim: 'palmR' },
  AO_PPK: { reach: 1.45, advance: 0.35, anim: 'spinHeelR' },
  'AO_KKK#1': { reach: 1.4, anim: 'highKickR' },
  'AO_KKK#2': { reach: 1.4, advance: 0.4, anim: 'midKickL' },
  AO_KKK: { reach: 1.35, advance: 0.3, anim: 'sweepR' },
  AO_2K: { reach: 1.35, anim: 'sweepR' },
  AO_6K: { reach: 1.1, anim: 'kneeR' },
  AO_9K: { reach: 1.4, advance: 1.7, anim: 'flyingKickR' },
  AO_4PK: { reach: 1.45, advance: 0.35, anim: 'retreatPalm' },
  AO_3K: { reach: 1.3, advance: 0.2, anim: 'risingKickR' },
  AO_BT_P: { reach: 1.2, advance: 0.2, anim: 'backElbow' },
  SC_P: { reach: 1.25, anim: 'jabL' },
  SC_PP: { reach: 1.3, advance: 0.35, anim: 'straightR' },
  SC_PP6P: { reach: 1.3, advance: 0.6, anim: 'hookL' },
  SC_P2K: { reach: 1.4, advance: 0.3, anim: 'sweepR' },
  SC_6P: { reach: 1.35, advance: 0.6, anim: 'bodyBlowR' },
  SC_3P: { reach: 1.2, advance: 0.35, anim: 'uppercutR', launchScale: 1.1 },
  SC_K: { reach: 1.6, anim: 'highKickR' },
  SC_66K: { reach: 1.15, anim: 'flyingKneeR' },
  SC_2K: { reach: 1.25, anim: 'stompR' },
  SC_PK: { reach: 1.1, advance: 1.0, anim: 'shoulderTackle' },
  SC_4K: { reach: 1.55, advance: 0.2, anim: 'backKickR' },
  SC_9P: { reach: 1.25, advance: 1.0, anim: 'jumpElbowR' },
};

export const DEFAULT_REACH: Readonly<Record<'P' | 'K', number>> = { P: 1.25, K: 1.4 };
export const DEFAULT_ADVANCE = 0.22;
/** On-hit advantage for early hits of a string whose JSON lists only the final reaction. */
export const DEFAULT_ON_HIT = 2;

export const DEFAULT_STRIKE_ANIM: Readonly<Record<'P' | 'K', Record<HitLevel, string>>> = {
  P: { HIGH: 'jabL', MID: 'bodyBlowR', LOW: 'bodyBlowR' },
  K: { HIGH: 'highKickR', MID: 'midKickL', LOW: 'sweepR' },
};

export const GRAPPLE_TUNING: Readonly<Record<string, GrappleTuning>> = {
  AO_T: { anim: 'shadowTrip', duration: 66, impactFrame: 44 },
  AO_6T: { anim: 'shoulderThrow', duration: 58, impactFrame: 46, outcome: 'FLING_AWAY' },
  AO_2T: { anim: 'neckDrop', duration: 72, impactFrame: 50 },
  AO_7H: { anim: 'mirrorTurn', duration: 46, impactFrame: 26, outcome: 'SWAP_SIDES' },
  AO_4H: { anim: 'counterThrow', duration: 58, impactFrame: 38, outcome: 'KNOCKDOWN_LONG' },
  AO_6H: { anim: 'counterFling', duration: 44, impactFrame: 30, outcome: 'FLING_DANGER' },
  AO_1H: { anim: 'legLock', duration: 58, impactFrame: 38 },
  SC_T: { anim: 'shoulderThrow', duration: 68, impactFrame: 46 },
  SC_63214T: { anim: 'hurricaneSwing', duration: 84, impactFrame: 70, outcome: 'FLING_AWAY' },
  SC_41236T: { anim: 'powerBomb', duration: 92, impactFrame: 64 },
  SC_2T: { anim: 'waistSuplex', duration: 76, impactFrame: 50 },
  SC_7H: { anim: 'armBlock', duration: 40, impactFrame: 24, outcome: 'STAGGER' },
  SC_4H_6H: { anim: 'crossElbow', duration: 42, impactFrame: 26, outcome: 'PULL_CLOSE' },
  SC_1H: { anim: 'legLock', duration: 58, impactFrame: 38 },
};

export const DEFAULT_GRAPPLE: Readonly<Record<ThrowType | HoldType, GrappleSpec>> = {
  HIGH_THROW: { anim: 'shoulderThrow', duration: 66, impactFrame: 44, outcome: 'KNOCKDOWN' },
  LOW_THROW: { anim: 'neckDrop', duration: 72, impactFrame: 50, outcome: 'KNOCKDOWN' },
  COMMAND_THROW: { anim: 'powerBomb', duration: 88, impactFrame: 62, outcome: 'KNOCKDOWN' },
  HOLD_HIGH: { anim: 'armBlock', duration: 42, impactFrame: 26, outcome: 'STAGGER' },
  HOLD_MID: { anim: 'crossElbow', duration: 42, impactFrame: 26, outcome: 'STAGGER' },
  HOLD_MID_P: { anim: 'counterThrow', duration: 56, impactFrame: 38, outcome: 'KNOCKDOWN' },
  HOLD_MID_K: { anim: 'counterFling', duration: 46, impactFrame: 30, outcome: 'FLING_AWAY' },
  HOLD_LOW: { anim: 'legLock', duration: 56, impactFrame: 38, outcome: 'KNOCKDOWN' },
};

export const THROW_REACH: Readonly<Record<ThrowType, number>> = {
  HIGH_THROW: 1.15,
  LOW_THROW: 1.15,
  COMMAND_THROW: 1.3,
};
