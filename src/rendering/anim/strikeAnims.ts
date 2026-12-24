/** Strike animations: wind-up and impact poses layered on the character's stance. */
import type { BoneName } from '../models/skeleton';
import { clamp01, easeIn, easeOut, extend, lerpPose, smooth, type Pose } from './pose';

export interface StrikeAnim {
  windup: Partial<Pose>;
  impact: Partial<Pose>;
  /** Whole-body yaw turned during the move; multiples of 2π end facing forward again. */
  spin?: number;
  /** Peak height of a hop around the impact. */
  hop?: number;
  limb: BoneName;
}

const TAU = Math.PI * 2;
const PLANT_L: Partial<Pose> = { footL: [0.08, 0.07, 0.08], footLRot: [0, 0.9, 0] };

export const STRIKE_ANIMS: Readonly<Record<string, StrikeAnim>> = {
  jabL: {
    limb: 'handL',
    windup: { handL: [0.14, 1.36, 0.2], chestRot: [0.08, 0.1, 0] },
    impact: { handL: [0.02, 1.44, 0.72], hips: [0, -0.1, 0.1], hipsRot: [0.1, -0.85, 0], chestRot: [0.1, -0.35, 0], headRot: [-0.1, 1.1, 0], elbowL: [0.9, -0.4, 0] },
  },
  chopL: {
    limb: 'handL',
    windup: { handL: [-0.12, 1.5, 0.22], chestRot: [0.06, 0.1, 0], elbowL: [0.7, -0.4, 0.6] },
    impact: { handL: [0.08, 1.4, 0.72], hips: [0, -0.1, 0.1], hipsRot: [0.1, -0.85, 0], chestRot: [0.12, -0.3, 0], headRot: [-0.1, 1.05, 0], elbowL: [1, -0.3, 0] },
  },
  palmR: {
    limb: 'handR',
    windup: { handR: [-0.24, 1.18, -0.02], hipsRot: [0.05, -0.8, 0], chestRot: [0.05, -0.3, 0], headRot: [0, 1.0, 0] },
    impact: { handR: [-0.02, 1.3, 0.76], handL: [0.24, 1.05, 0.12], hips: [0, -0.15, 0.16], hipsRot: [0.18, 0.3, 0], chestRot: [0.12, 0.45, 0], headRot: [-0.2, -0.65, 0], elbowR: [-0.8, -0.6, 0], footL: [0.1, 0.07, 0.42] },
  },
  straightR: {
    limb: 'handR',
    windup: { handR: [-0.2, 1.38, 0.06], hipsRot: [0.05, -0.7, 0], chestRot: [0.08, -0.25, 0], headRot: [-0.05, 0.9, 0] },
    impact: { handR: [-0.02, 1.36, 0.78], handL: [0.16, 1.38, 0.18], hips: [0, -0.13, 0.16], hipsRot: [0.18, 0.35, 0], chestRot: [0.15, 0.5, 0], headRot: [-0.25, -0.75, 0], elbowR: [-0.9, -0.5, 0], footRRot: [0.4, -0.2, 0], footR: [-0.14, 0.1, -0.24] },
  },
  spearHandL: {
    limb: 'handL',
    windup: { handL: [0.24, 1.05, 0], handR: [-0.02, 1.2, 0.4], hipsRot: [0.12, 0.1, 0], chestRot: [0.1, 0.25, 0], headRot: [-0.1, -0.3, 0] },
    impact: { handL: [0.02, 1.2, 0.84], handR: [-0.28, 1.05, 0.02], hips: [0, -0.24, 0.24], hipsRot: [0.25, -0.85, 0], chestRot: [0.1, -0.4, 0], headRot: [-0.25, 1.15, 0], footL: [0.1, 0.07, 0.56], footR: [-0.14, 0.09, -0.34] },
  },
  hookL: {
    limb: 'handL',
    windup: { handL: [0.46, 1.28, 0.05], hipsRot: [0.08, 0.35, 0], chestRot: [0.1, 0.45, 0], headRot: [-0.1, -0.7, 0], elbowL: [1, 0.1, -0.3] },
    impact: { handL: [-0.1, 1.38, 0.62], handR: [-0.2, 1.36, 0.12], hips: [0, -0.16, 0.18], hipsRot: [0.12, -0.95, 0], chestRot: [0.1, -0.6, 0.1], headRot: [-0.1, 1.4, 0], elbowL: [1, 0.35, 0.2] },
  },
  bodyBlowR: {
    limb: 'handR',
    windup: { handR: [-0.32, 1.02, -0.08], hips: [0, -0.2, 0], hipsRot: [0.15, -0.8, 0], chestRot: [0.15, -0.3, 0], headRot: [-0.2, 1.0, 0] },
    impact: { handR: [-0.02, 1.16, 0.8], handL: [0.18, 1.35, 0.15], hips: [0, -0.2, 0.22], hipsRot: [0.28, 0.4, 0], chestRot: [0.15, 0.5, 0], headRot: [-0.35, -0.8, 0], footL: [0.13, 0.07, 0.46], footRRot: [0.4, -0.2, 0], elbowR: [-0.7, -0.7, 0] },
  },
  uppercutR: {
    limb: 'handR',
    windup: { handR: [-0.24, 0.78, 0.1], hips: [0, -0.34, 0.02], hipsRot: [0.35, -0.7, 0], chestRot: [0.3, -0.25, 0], headRot: [-0.4, 0.9, 0] },
    impact: { handR: [-0.04, 1.8, 0.42], handL: [0.24, 1.1, 0.1], hips: [0, 0.02, 0.2], hipsRot: [-0.12, 0.4, 0], chestRot: [-0.25, 0.35, 0], headRot: [-0.25, -0.6, 0], footR: [-0.12, 0.12, -0.12], footRRot: [0.7, 0, 0], elbowR: [-0.3, -0.7, 0.8] },
  },
  retreatPalm: {
    limb: 'handR',
    windup: { root: [0, 0, -0.3], handR: [-0.28, 1.2, -0.12], handL: [0.2, 1.2, 0.05], hips: [0, -0.22, -0.18], hipsRot: [0.05, -0.95, 0], chestRot: [0, -0.4, 0], headRot: [0, 1.25, 0] },
    impact: { handR: [-0.03, 1.24, 0.88], handL: [0.02, 1.12, 0.84], hips: [0, -0.22, 0.26], hipsRot: [0.3, 0, 0], chestRot: [0.2, 0, 0], headRot: [-0.4, 0, 0], footL: [0.1, 0.07, 0.56], footR: [-0.14, 0.09, -0.34], elbowR: [-1, -0.3, 0], elbowL: [1, -0.3, 0] },
  },
  shoulderTackle: {
    limb: 'upperArmR',
    windup: { hips: [0, -0.26, -0.12], hipsRot: [0.2, 0.2, 0], chestRot: [0.2, 0.2, 0], headRot: [-0.3, -0.3, 0], handR: [-0.1, 1.05, 0.25], handL: [0.1, 1.2, 0.25] },
    impact: { hips: [0, -0.22, 0.32], hipsRot: [0.4, 0.85, 0], chestRot: [0.2, 0.55, 0], headRot: [-0.2, -1.2, 0], handR: [0.12, 1.0, 0.42], handL: [0.2, 1.2, 0.3], footL: [0.05, 0.07, -0.18], footR: [-0.05, 0.07, 0.5], footRRot: [0, 0.2, 0], footLRot: [0.4, 0.8, 0], elbowR: [-0.6, -0.6, 0.6] },
  },
  jumpElbowR: {
    limb: 'foreArmR',
    hop: 0.42,
    windup: { hips: [0, -0.3, 0], hipsRot: [0.2, -0.6, 0], handR: [-0.32, 1.6, 0.05], chestRot: [-0.1, -0.2, 0], elbowR: [-0.8, 0.5, 0.3] },
    impact: { hips: [0, 0, 0.18], hipsRot: [0.35, 0.35, 0], chestRot: [0.45, 0.35, 0], headRot: [-0.4, -0.5, 0], handR: [-0.06, 1.38, 0.28], elbowR: [-0.1, 0, 1], handL: [0.4, 1.3, 0.1], footL: [0.12, 0.3, 0.1], footR: [-0.12, 0.38, -0.35] },
  },
  backElbow: {
    limb: 'foreArmR',
    windup: { hipsRot: [0.05, 0.9, 0], chestRot: [0.05, 0.4, 0], headRot: [0, -0.8, 0], handR: [0.12, 1.32, 0.26] },
    impact: { hipsRot: [0.05, 0.6, 0], chestRot: [0.05, 0.9, 0], headRot: [0, -1.0, 0], hips: [0, -0.14, 0.12], handR: [0.1, 1.36, 0.36], elbowR: [-0.4, 0.05, 1], handL: [0.2, 1.1, 0.1] },
  },
  highKickR: {
    limb: 'footR',
    windup: { ...PLANT_L, footR: [-0.24, 0.62, 0.1], kneeR: [-0.7, 0.5, 1], hips: [0.05, -0.02, 0.02], hipsRot: [0, 0.2, 0.2], headRot: [0, -0.1, -0.2] },
    impact: { ...PLANT_L, footR: [-0.02, 1.52, 0.72], kneeR: [-1, 0.6, 0.2], hips: [0.06, 0.02, 0.06], hipsRot: [-0.15, 0.95, 0.75], chestRot: [0.1, -0.3, 0.25], headRot: [0, -0.5, -0.6], handL: [0.34, 1.35, 0.14], handR: [-0.38, 0.95, -0.15] },
  },
  midKickL: {
    limb: 'footL',
    windup: { footL: [0.12, 0.7, 0.25], kneeL: [0.2, 0.5, 1], footR: [-0.08, 0.07, -0.06], footRRot: [0, -0.9, 0], hips: [0, -0.02, 0], hipsRot: [0, -0.5, 0] },
    impact: { footL: [0.02, 1.06, 0.86], kneeL: [0.4, 0.8, 0.4], footR: [-0.08, 0.07, -0.04], footRRot: [0, -1.4, 0], hips: [-0.03, 0, 0.1], hipsRot: [-0.35, -0.9, -0.2], chestRot: [0.1, 0.1, 0], headRot: [0.2, 0.8, 0], handL: [0.3, 1.2, 0.2], handR: [-0.2, 1.15, 0.05] },
  },
  sweepR: {
    limb: 'footR',
    windup: { hips: [0.02, -0.46, -0.02], hipsRot: [0.25, -0.5, 0], footL: [0.1, 0.09, 0.06], footR: [-0.4, 0.09, -0.3], handL: [0.24, 0.62, 0.3], chestRot: [0.3, 0, 0] },
    impact: { hips: [0.04, -0.5, -0.02], hipsRot: [0.15, 0.9, 0.1], footL: [0.06, 0.09, -0.02], footLRot: [0.4, 0.9, 0], footR: [-0.02, 0.13, 0.84], kneeR: [-0.5, 1, 0.2], chestRot: [0.3, 0.2, 0], headRot: [-0.3, -1.0, 0], handL: [0.36, 0.4, -0.12], handR: [-0.2, 0.75, 0.2] },
  },
  kneeR: {
    limb: 'shinR',
    windup: { hips: [0, -0.2, 0], hipsRot: [0.2, -0.5, 0], footR: [-0.12, 0.2, -0.32], handL: [0.12, 1.35, 0.5], handR: [-0.12, 1.32, 0.45] },
    impact: { hips: [0, 0.04, 0.26], hipsRot: [-0.35, 0.25, 0], chestRot: [0.3, 0, 0], headRot: [-0.1, -0.2, 0], footL: [0.08, 0.08, 0.06], footR: [-0.08, 0.72, 0.28], kneeR: [0, 0.8, 1], handL: [0.16, 1.05, 0.28], handR: [-0.2, 1.05, 0.2] },
  },
  flyingKneeR: {
    limb: 'shinR',
    hop: 0.32,
    windup: { hips: [0, -0.26, 0], hipsRot: [0.35, -0.3, 0], footR: [-0.12, 0.15, -0.38], handL: [0.14, 1.4, 0.45], handR: [-0.14, 1.35, 0.4] },
    impact: { hips: [0, 0.06, 0.28], hipsRot: [-0.4, 0.2, 0], chestRot: [0.4, 0, 0], headRot: [-0.1, -0.2, 0], footL: [0.1, 0.18, -0.3], footR: [-0.06, 0.78, 0.24], kneeR: [0, 0.8, 1], handL: [0.18, 1.1, 0.24], handR: [-0.24, 1.0, 0.1] },
  },
  flyingKickR: {
    limb: 'footR',
    hop: 0.55,
    windup: { hips: [0, -0.32, 0], hipsRot: [0.3, -0.4, 0], footR: [-0.12, 0.12, -0.3], handL: [0.3, 1.1, -0.1], handR: [-0.32, 1.1, -0.15] },
    impact: { hips: [0, 0.05, 0.12], hipsRot: [-0.5, 0.5, 0.2], chestRot: [0.3, -0.1, 0], headRot: [0.15, -0.35, 0], footR: [-0.03, 0.98, 0.9], kneeR: [-0.3, 1, 0.3], footL: [0.1, 0.5, 0.05], kneeL: [0.3, 0, 1], handL: [0.4, 1.25, 0], handR: [-0.42, 1.05, -0.2] },
  },
  risingKickR: {
    limb: 'footR',
    windup: { hips: [0, -0.3, 0], hipsRot: [0.3, -0.4, 0], footR: [-0.14, 0.12, -0.36], handL: [0.14, 0.95, 0.35], chestRot: [0.25, 0, 0] },
    impact: { ...PLANT_L, hips: [0.03, 0.04, 0.08], hipsRot: [-0.65, 0.3, 0.1], chestRot: [-0.2, 0, 0], headRot: [0.5, -0.3, 0], footR: [-0.03, 1.72, 0.46], kneeR: [-0.2, 0.4, 1], handL: [0.42, 1.0, -0.1], handR: [-0.42, 0.95, -0.15] },
  },
  spinHeelR: {
    limb: 'footR',
    spin: -TAU,
    windup: { ...PLANT_L, hips: [0, -0.08, 0], footR: [-0.16, 0.5, 0.05], kneeR: [-0.6, 0.4, 1], hipsRot: [0.05, -0.4, 0] },
    impact: { ...PLANT_L, footR: [-0.04, 1.42, 0.78], kneeR: [-1, 0.5, 0.3], hips: [0.05, 0.02, 0.04], hipsRot: [-0.2, 0.7, 0.7], chestRot: [0.05, -0.1, 0.2], headRot: [0, -0.5, -0.5], handL: [0.44, 1.25, 0], handR: [-0.42, 1.05, -0.1] },
  },
  backKickR: {
    limb: 'footR',
    spin: TAU,
    windup: { footL: [0.06, 0.07, 0.1], footR: [-0.1, 0.55, 0.1], kneeR: [0, 0.5, 1], hips: [0, -0.08, 0], chestRot: [0.3, 0, 0] },
    impact: { footL: [0.04, 0.07, 0.04], footLRot: [0, 1.5, 0], footR: [-0.02, 1.08, 0.92], kneeR: [-0.9, 0.4, 0.2], hips: [0, -0.02, 0.06], hipsRot: [-0.1, 1.4, 0.75], chestRot: [0, 0.1, 0.35], headRot: [0, -1.0, -0.6], handL: [0.2, 1.1, -0.3], handR: [-0.1, 1.1, 0.25] },
  },
  stompR: {
    limb: 'footR',
    windup: { ...PLANT_L, footR: [-0.08, 0.72, 0.32], kneeR: [0, 0.8, 1], hips: [0.02, 0, -0.04], hipsRot: [-0.1, 0, 0], chestRot: [-0.05, 0, 0], handL: [0.4, 1.3, 0.1], handR: [-0.42, 1.25, 0.05], headRot: [0.25, 0, 0] },
    impact: { ...PLANT_L, footR: [-0.04, 0.08, 0.66], kneeR: [0, 0.6, 1], hips: [0, -0.22, 0.14], hipsRot: [0.25, 0.1, 0], chestRot: [0.3, 0, 0], handL: [0.4, 1.0, 0.1], handR: [-0.4, 0.95, 0.05], headRot: [0.05, 0, 0] },
  },
};

export interface StrikeTiming {
  startup: number;
  active: number;
  recovery: number;
}

/** Pose at `frame` (1-based, fractional) of a strike. Impact lines up with the first active frame. */
export function strikePose(anim: StrikeAnim, stance: Pose, frame: number, timing: StrikeTiming): Pose {
  const { startup, active, recovery } = timing;
  const windup = extend(stance, anim.windup);
  const impact = extend(stance, anim.impact);
  const activeEnd = startup + active;
  const windupEnd = startup * 0.5;
  let pose: Pose;
  if (frame <= windupEnd) pose = lerpPose(stance, windup, easeOut(frame / windupEnd));
  else if (frame <= startup) pose = lerpPose(windup, impact, easeIn((frame - windupEnd) / (startup - windupEnd)));
  else if (frame <= activeEnd + recovery * 0.12) pose = impact;
  else pose = lerpPose(impact, stance, smooth((frame - activeEnd - recovery * 0.12) / (recovery * 0.8)));

  const spinT = smooth((frame - startup * 0.2) / (startup * 0.82));
  // Unwind only by finishing the full turn, so the end of the move faces forward.
  const yaw = anim.spin ? anim.spin * spinT : 0;
  const hop = anim.hop ? anim.hop * Math.sin(Math.PI * clamp01((frame - startup * 0.35) / (startup * 0.65 + active + recovery * 0.35))) : 0;
  if (!yaw && !hop) return pose;
  return extend(pose, {
    root: [pose.root[0], pose.root[1] + hop, pose.root[2]],
    rootRot: [pose.rootRot[0], pose.rootRot[1] + yaw, pose.rootRot[2]],
  });
}
