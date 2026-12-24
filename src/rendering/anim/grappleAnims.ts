/**
 * Two-person choreography for throws and holds. Each clip gives the attacker's and the
 * victim's pose over normalised time; IMPACT marks when the engine applies the damage.
 * The victim stands 0.72 m in front of the attacker, facing them; its `root` offsets are in
 * its own space, so -z moves it away from the attacker and +z toward/over the attacker.
 */
import { airborne, hitHigh, hitMid, kneeling, lying, stagger } from './basePoses';
import { extend, type Key, type Pose, sampleKeys, type V3 } from './pose';

export const IMPACT = 0.7;

export interface GrappleClip {
  attacker: (stance: Pose) => Key[];
  victim: (stance: Pose) => Key[];
}

const reach = (s: Pose, y = 1.35): Pose =>
  extend(s, { hips: [0, -0.14, 0.1], hipsRot: [0.15, 0, 0], chestRot: [0.15, 0, 0], headRot: [-0.2, 0, 0], handL: [0.16, y, 0.6], handR: [-0.16, y, 0.6] });

const slammed = (s: Pose): Pose => extend(lying(s), { chestRot: [0.3, 0, 0], footL: [0.2, 0.3, 0.45], footR: [-0.2, 0.35, 0.4] });

const tumbling = (s: Pose, root: V3, pitch: number): Pose =>
  extend(airborne(s), { root, rootRot: [pitch, 0, 0], chestRot: [0.2, 0, 0], footL: [0.15, 0.2, 0.2], footR: [-0.15, 0.25, 0.1] });

const bowThrow = (s: Pose): Pose =>
  extend(s, { hips: [0, -0.28, 0.02], hipsRot: [0.9, 0.5, 0], chestRot: [0.5, 0.2, 0], headRot: [-0.2, -0.2, 0], handL: [0.12, 0.55, 0.6], handR: [-0.08, 0.6, 0.62], footL: [0.2, 0.07, 0.1], footR: [-0.2, 0.07, -0.05] });

const liftHigh = (s: Pose): Pose =>
  extend(s, { hips: [0, -0.02, 0], hipsRot: [-0.12, 0, 0], chestRot: [-0.15, 0, 0], headRot: [-0.4, 0, 0], handL: [0.2, 1.78, 0.25], handR: [-0.2, 1.78, 0.25], elbowL: [1, -0.4, 0.2], elbowR: [-1, -0.4, 0.2], footL: [0.2, 0.07, 0.12], footR: [-0.2, 0.07, -0.12] });

export const GRAPPLE_CLIPS: Readonly<Record<string, GrappleClip>> = {
  /** Over-the-shoulder throw: the victim travels over the attacker's back. */
  shoulderThrow: {
    attacker: (s) => [
      { at: 0, pose: reach(s) },
      { at: 0.25, pose: extend(reach(s, 1.2), { hips: [0, -0.3, 0.2], hipsRot: [0.4, 0.8, 0] }) },
      { at: 0.5, pose: extend(liftHigh(s), { hips: [0, -0.15, 0.05], hipsRot: [0.3, 0.5, 0], handL: [0.1, 1.6, 0.35] }) },
      { at: IMPACT, pose: bowThrow(s) },
      { at: 0.86, pose: bowThrow(s) },
      { at: 1, pose: s },
    ],
    victim: (s) => [
      { at: 0, pose: hitMid(s) },
      { at: 0.25, pose: tumbling(s, [0, 0.1, 0.1], 0.5) },
      { at: 0.48, pose: tumbling(s, [0, 0.78, 0.1], -1.6) },
      { at: IMPACT, pose: slammed(s) },
      { at: 0.8, pose: extend(slammed(s), { root: [0, -0.7, 0] }) },
      { at: 1, pose: lying(s) },
    ],
  },
  /** Ao: shadow-bind trip — arm lock, leg reap, drop. */
  shadowTrip: {
    attacker: (s) => [
      { at: 0, pose: reach(s) },
      { at: 0.3, pose: extend(reach(s), { root: [0.25, 0, 0.25], hipsRot: [0.1, -0.7, 0], handL: [0, 1.4, 0.45], handR: [-0.2, 1.2, 0.4] }) },
      { at: 0.52, pose: extend(reach(s), { root: [0.25, 0, 0.2], hipsRot: [0.2, 0.5, 0], footR: [-0.1, 0.4, 0.55], kneeR: [-0.4, 0.6, 1], handL: [0, 1.25, 0.5] }) },
      { at: IMPACT, pose: extend(kneeling(s), { root: [0.12, 0, 0.12], handR: [-0.05, 0.35, 0.5], hipsRot: [0.6, 0, 0] }) },
      { at: 0.85, pose: kneeling(s) },
      { at: 1, pose: s },
    ],
    victim: (s) => [
      { at: 0, pose: hitHigh(s) },
      { at: 0.35, pose: extend(hitHigh(s), { handR: [-0.35, 1.5, 0.35], chestRot: [-0.4, 0.4, 0.2] }) },
      { at: 0.55, pose: tumbling(s, [0, 0.05, -0.05], -0.9) },
      { at: IMPACT, pose: slammed(s) },
      { at: 1, pose: lying(s) },
    ],
  },
  /** Low throw on a croucher: neck clinch into a head-first drop. */
  neckDrop: {
    attacker: (s) => [
      { at: 0, pose: extend(reach(s, 0.95), { hips: [0, -0.3, 0.1] }) },
      { at: 0.35, pose: extend(liftHigh(s), { handL: [0.1, 1.3, 0.45], handR: [-0.1, 1.3, 0.45] }) },
      { at: 0.55, pose: liftHigh(s) },
      { at: IMPACT, pose: extend(kneeling(s), { handL: [0.12, 0.4, 0.55], handR: [-0.12, 0.4, 0.55], hipsRot: [0.6, 0, 0] }) },
      { at: 0.86, pose: kneeling(s) },
      { at: 1, pose: s },
    ],
    victim: (s) => [
      { at: 0, pose: extend(hitMid(s), { hips: [0, -0.4, -0.05] }) },
      { at: 0.35, pose: extend(airborne(s), { root: [0, 0.1, 0.1], rootRot: [0.3, 0, 0] }) },
      { at: 0.55, pose: tumbling(s, [0, 0.6, 0.12], -2.4) },
      { at: IMPACT, pose: tumbling(s, [0, -0.35, -0.02], -2.75) },
      { at: 0.82, pose: slammed(s) },
      { at: 1, pose: lying(s) },
    ],
  },
  /** Scarlett: spins the victim around by the neck and hurls them away. */
  hurricaneSwing: {
    attacker: (s) => {
      const hold = extend(reach(s, 1.3), { hipsRot: [-0.15, 0, 0], chestRot: [-0.1, 0, 0] });
      const turn = (yaw: number): Pose => extend(hold, { rootRot: [0, yaw, 0] });
      return [
        { at: 0, pose: reach(s) },
        { at: 0.18, pose: turn(0) },
        { at: 0.35, pose: turn(Math.PI) },
        { at: 0.52, pose: turn(Math.PI * 2) },
        { at: 0.68, pose: turn(Math.PI * 4) },
        { at: 0.8, pose: extend(bowThrow(s), { rootRot: [0, Math.PI * 4, 0], hipsRot: [0.4, 0, 0], handL: [0.3, 1.2, 0.65], handR: [-0.3, 1.2, 0.65] }) },
        { at: 1, pose: extend(s, { rootRot: [0, Math.PI * 4, 0] }) },
      ];
    },
    victim: (s) => {
      // Orbit the attacker (0.72 m ahead along the victim's +z) with the legs flung outward.
      const orbit = (yaw: number, lift: number): Pose => {
        const r = 0.8;
        return extend(airborne(s), {
          root: [-Math.sin(yaw) * r, lift, 0.72 - Math.cos(yaw) * r],
          rootRot: [0.75, yaw, 0],
          footL: [0.12, 0.1, -0.1],
          footR: [-0.12, 0.05, -0.12],
          chestRot: [0, 0, 0],
        });
      };
      return [
        { at: 0, pose: hitHigh(s) },
        { at: 0.18, pose: orbit(0, 0) },
        { at: 0.35, pose: orbit(Math.PI, 0.12) },
        { at: 0.52, pose: orbit(Math.PI * 2, 0.2) },
        { at: 0.68, pose: orbit(Math.PI * 4, 0.28) },
        { at: 1, pose: extend(orbit(Math.PI * 4, 0.2), { root: [0, 0.2, -0.3], rootRot: [-0.6, Math.PI * 4, 0] }) },
      ];
    },
  },
  /** Scarlett: gut-wrench lift into a power bomb. */
  powerBomb: {
    attacker: (s) => [
      { at: 0, pose: reach(s, 1.0) },
      { at: 0.2, pose: extend(reach(s, 0.9), { hips: [0, -0.34, 0.1], hipsRot: [0.4, 0, 0] }) },
      { at: 0.42, pose: liftHigh(s) },
      { at: 0.55, pose: extend(liftHigh(s), { hips: [0, 0, -0.04], hipsRot: [-0.2, 0, 0] }) },
      { at: IMPACT, pose: extend(kneeling(s), { handL: [0.2, 0.3, 0.6], handR: [-0.2, 0.3, 0.6], hipsRot: [0.75, 0, 0] }) },
      { at: 0.86, pose: kneeling(s) },
      { at: 1, pose: s },
    ],
    victim: (s) => [
      { at: 0, pose: hitMid(s) },
      { at: 0.2, pose: extend(hitMid(s), { hipsRot: [0.9, 0, 0], chestRot: [0.5, 0, 0] }) },
      { at: 0.42, pose: tumbling(s, [0, 1.05, 0.35], -0.5) },
      { at: 0.55, pose: tumbling(s, [0, 1.15, 0.3], -0.8) },
      { at: IMPACT, pose: slammed(s) },
      { at: 0.78, pose: extend(slammed(s), { root: [0, -0.66, 0] }) },
      { at: 1, pose: lying(s) },
    ],
  },
  /** Scarlett: low throw — waist lock into a side slam. */
  waistSuplex: {
    attacker: (s) => [
      { at: 0, pose: extend(reach(s, 0.85), { hips: [0, -0.32, 0.12] }) },
      { at: 0.38, pose: extend(liftHigh(s), { handL: [0.2, 1.3, 0.4], handR: [-0.2, 1.3, 0.4], hipsRot: [-0.3, 0.3, 0] }) },
      { at: 0.55, pose: extend(liftHigh(s), { hipsRot: [-0.3, -0.4, 0] }) },
      { at: IMPACT, pose: extend(bowThrow(s), { hipsRot: [0.9, 0, 0], hips: [0, -0.4, 0.05] }) },
      { at: 0.85, pose: kneeling(s) },
      { at: 1, pose: s },
    ],
    victim: (s) => [
      { at: 0, pose: extend(hitMid(s), { hips: [0, -0.42, 0] }) },
      { at: 0.38, pose: extend(airborne(s), { root: [0, 0.4, 0.25], rootRot: [-0.2, 0, 0.9] }) },
      { at: 0.55, pose: extend(airborne(s), { root: [0, 0.75, 0.2], rootRot: [-0.9, 0, 1.2] }) },
      { at: IMPACT, pose: slammed(s) },
      { at: 1, pose: lying(s) },
    ],
  },
  /** Ao high hold: parry, then slip behind (the engine swaps sides on release). */
  mirrorTurn: {
    attacker: (s) => [
      { at: 0, pose: extend(s, { handL: [0.05, 1.5, 0.5], hipsRot: [0, -0.9, 0], headRot: [0, 0.9, 0] }) },
      { at: 0.35, pose: extend(s, { root: [0.45, 0, 0.4], rootRot: [0, -0.9, 0], handL: [-0.05, 1.4, 0.45], handR: [-0.1, 1.2, 0.4] }) },
      { at: 0.57, pose: extend(s, { root: [0.4, 0, 0.95], rootRot: [0, -2.4, 0], handR: [-0.05, 1.3, 0.72], chestRot: [0.1, 0.5, 0] }) },
      { at: 1, pose: extend(s, { root: [0, 0, 1.75], rootRot: [0, -Math.PI * 2, 0] }) },
    ],
    victim: (s) => [
      { at: 0, pose: extend(s, { handL: [0, 1.42, 0.65], hips: [0, -0.1, 0.1] }) },
      { at: 0.35, pose: extend(hitMid(s), { hips: [0, -0.12, 0.12] }) },
      { at: 0.57, pose: hitHigh(s) },
      { at: 1, pose: stagger(s) },
    ],
  },
  /** Ao mid-punch hold: redirect the arm into a hip throw. */
  counterThrow: {
    attacker: (s) => [
      { at: 0, pose: extend(s, { handL: [0.05, 1.15, 0.5], handR: [-0.1, 1.2, 0.45], hipsRot: [0.1, -0.9, 0], headRot: [0, 0.9, 0] }) },
      { at: 0.35, pose: extend(reach(s, 1.15), { root: [0.2, 0, 0.15], hipsRot: [0.3, 0.9, 0], hips: [0, -0.28, 0.1] }) },
      { at: IMPACT, pose: bowThrow(s) },
      { at: 0.85, pose: bowThrow(s) },
      { at: 1, pose: s },
    ],
    victim: (s) => [
      { at: 0, pose: extend(s, { handR: [0, 1.15, 0.65], hips: [0, -0.12, 0.12] }) },
      { at: 0.35, pose: tumbling(s, [0, 0.25, 0.15], 0.8) },
      { at: 0.55, pose: tumbling(s, [0, 0.4, 0.1], 3.2) },
      { at: IMPACT, pose: extend(slammed(s), { rootRot: [Math.PI * 1.5, 0, 0] }) },
      { at: 1, pose: extend(lying(s), { rootRot: [Math.PI * 1.5, 0, 0] }) },
    ],
  },
  /** Ao mid-kick hold: catch the leg, whirl and fling. */
  counterFling: {
    attacker: (s) => [
      { at: 0, pose: extend(reach(s, 1.0), { hipsRot: [0.1, -0.6, 0], headRot: [0, 0.5, 0] }) },
      { at: 0.4, pose: extend(reach(s, 1.05), { rootRot: [0, -2.6, 0], hips: [0, -0.2, 0] }) },
      { at: IMPACT, pose: extend(reach(s, 1.2), { rootRot: [0, -Math.PI * 2, 0], hipsRot: [0.3, 0.4, 0], handL: [0.3, 1.2, 0.65], handR: [-0.2, 1.3, 0.7] }) },
      { at: 1, pose: extend(s, { rootRot: [0, -Math.PI * 2, 0] }) },
    ],
    victim: (s) => [
      { at: 0, pose: extend(s, { footR: [-0.02, 1.0, 0.75], kneeR: [-0.6, 0.5, 0.4], hipsRot: [-0.3, 0.7, 0.4] }) },
      { at: 0.4, pose: extend(airborne(s), { root: [0.35, 0.05, 0.5], rootRot: [-0.6, -1.6, 0] }) },
      { at: IMPACT, pose: extend(airborne(s), { root: [0, 0.15, 0], rootRot: [-0.9, 0, 0] }) },
      { at: 1, pose: extend(airborne(s), { root: [0, 0.15, -0.2] }) },
    ],
  },
  /** Low holds: trap the leg and drop the attacker. */
  legLock: {
    attacker: (s) => [
      { at: 0, pose: extend(kneeling(s), { handL: [0.08, 0.42, 0.55], handR: [-0.08, 0.38, 0.55] }) },
      { at: 0.4, pose: extend(liftHigh(s), { handL: [0.1, 1.05, 0.5], handR: [-0.1, 1.0, 0.5], hipsRot: [0, 0.5, 0] }) },
      { at: IMPACT, pose: extend(kneeling(s), { handL: [0.1, 0.5, 0.55], handR: [-0.1, 0.45, 0.55] }) },
      { at: 0.86, pose: kneeling(s) },
      { at: 1, pose: s },
    ],
    victim: (s) => [
      { at: 0, pose: extend(s, { footR: [-0.02, 0.35, 0.65], hips: [0, -0.2, 0] }) },
      { at: 0.4, pose: extend(airborne(s), { root: [0, 0.05, 0], rootRot: [-0.9, 0, 0], footR: [-0.05, 0.3, 0.5] }) },
      { at: IMPACT, pose: slammed(s) },
      { at: 1, pose: lying(s) },
    ],
  },
  /** Scarlett high hold: hard forearm block and a short straight. */
  armBlock: {
    attacker: (s) => [
      { at: 0, pose: extend(s, { handL: [0.12, 1.58, 0.42], elbowL: [0.8, -0.8, 0.3], hipsRot: [0.05, -0.8, 0], headRot: [0, 0.8, 0] }) },
      { at: 0.38, pose: extend(s, { handL: [0.3, 1.5, 0.3], handR: [-0.28, 1.25, -0.05], hipsRot: [0.05, -0.9, 0], headRot: [0, 0.9, 0] }) },
      { at: 0.6, pose: extend(s, { handR: [-0.02, 1.3, 0.72], hips: [0, -0.18, 0.18], hipsRot: [0.25, 0.4, 0], chestRot: [0.15, 0.45, 0], headRot: [-0.3, -0.7, 0] }) },
      { at: 1, pose: s },
    ],
    victim: (s) => [
      { at: 0, pose: extend(s, { handL: [0, 1.42, 0.62], hips: [0, -0.1, 0.08] }) },
      { at: 0.38, pose: guardOpened(s) },
      { at: 0.6, pose: hitMid(s) },
      { at: 1, pose: stagger(s) },
    ],
  },
  /** Scarlett mid hold: crossed-elbow trap, elbow strike, pull in. */
  crossElbow: {
    attacker: (s) => [
      { at: 0, pose: extend(s, { handL: [-0.06, 1.2, 0.36], handR: [0.06, 1.15, 0.36], elbowL: [0.7, -0.5, 0.6], elbowR: [-0.7, -0.5, 0.6], hips: [0, -0.2, 0.05] }) },
      { at: 0.4, pose: extend(s, { handR: [-0.3, 1.5, 0.1], elbowR: [-1, 0.3, 0.2], hipsRot: [0.05, -0.9, 0], headRot: [0, 0.9, 0] }) },
      { at: 0.62, pose: extend(s, { handR: [0.08, 1.4, 0.3], elbowR: [-0.2, 0, 1], hips: [0, -0.16, 0.26], hipsRot: [0.2, 0.5, 0], chestRot: [0.15, 0.4, 0], headRot: [-0.2, -0.8, 0] }) },
      { at: 1, pose: reach(s, 1.3) },
    ],
    victim: (s) => [
      { at: 0, pose: extend(s, { handR: [0, 1.15, 0.62], hips: [0, -0.14, 0.1] }) },
      { at: 0.4, pose: hitMid(s) },
      { at: 0.62, pose: hitHigh(s) },
      { at: 1, pose: stagger(s) },
    ],
  },
};

function guardOpened(s: Pose): Pose {
  return extend(s, { handL: [0.5, 1.4, 0.2], chestRot: [-0.2, 0.3, 0], hips: [0, -0.1, -0.02] });
}

export function grapplePose(
  anim: string,
  role: 'attacker' | 'victim',
  stance: Pose,
  frame: number,
  impactFrame: number,
  duration: number,
): Pose {
  const clip = GRAPPLE_CLIPS[anim] ?? GRAPPLE_CLIPS.shoulderThrow!;
  // Warp time so the slam in the clip always coincides with the engine's impact frame.
  const t = frame <= impactFrame ? (frame / impactFrame) * IMPACT : IMPACT + ((frame - impactFrame) / (duration - impactFrame)) * (1 - IMPACT);
  return sampleKeys(clip[role](stance), t);
}
