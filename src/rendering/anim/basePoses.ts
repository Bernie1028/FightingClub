import { extend, type Pose } from './pose';

/** Ao: light, side-on ninjutsu stance with an open lead hand. */
export const STANCE_NINJA: Pose = {
  root: [0, 0, 0],
  rootRot: [0, 0, 0],
  hips: [0, -0.1, 0],
  hipsRot: [0.06, -0.6, 0],
  chestRot: [0.08, -0.12, 0],
  headRot: [-0.1, 0.68, 0],
  handL: [0.1, 1.3, 0.47],
  handR: [-0.04, 1.08, 0.27],
  elbowL: [0.5, -1, -0.3],
  elbowR: [-0.7, -0.8, -0.4],
  footL: [0.1, 0.07, 0.32],
  footR: [-0.14, 0.07, -0.3],
  kneeL: [0.25, 0, 1],
  kneeR: [-0.55, 0, 1],
  footLRot: [0, -0.1, 0],
  footRRot: [0, -0.95, 0],
};

/** Scarlett: square kickboxing guard, fists by the cheeks. */
export const STANCE_BOXER: Pose = {
  ...STANCE_NINJA,
  hips: [0, -0.085, 0],
  hipsRot: [0.08, -0.42, 0],
  chestRot: [0.14, -0.1, 0],
  headRot: [-0.14, 0.48, 0],
  handL: [0.13, 1.4, 0.36],
  handR: [-0.1, 1.38, 0.25],
  elbowL: [0.45, -1, 0],
  elbowR: [-0.6, -1, -0.1],
  footL: [0.13, 0.07, 0.27],
  footR: [-0.17, 0.07, -0.25],
  footRRot: [0, -0.75, 0],
};

export const crouch = (s: Pose): Pose =>
  extend(s, {
    hips: [0, -0.42, -0.06],
    hipsRot: [0.3, -0.5, 0],
    chestRot: [0.25, -0.1, 0],
    headRot: [-0.42, 0.58, 0],
    handL: [0.12, 0.92, 0.42],
    handR: [-0.06, 0.82, 0.32],
    footL: [0.15, 0.07, 0.24],
    footR: [-0.17, 0.09, -0.26],
    footRRot: [0.45, -0.5, 0],
  });

export const guardStand = (s: Pose): Pose =>
  extend(s, {
    hips: [0, -0.12, -0.05],
    hipsRot: [-0.02, -0.4, 0],
    chestRot: [0.12, -0.05, 0],
    headRot: [0.05, 0.4, 0],
    handL: [0.08, 1.48, 0.28],
    handR: [-0.08, 1.44, 0.26],
    elbowL: [0.35, -1, 0.35],
    elbowR: [-0.35, -1, 0.35],
  });

export const guardCrouch = (s: Pose): Pose =>
  extend(crouch(s), {
    handL: [0.09, 0.72, 0.42],
    handR: [-0.09, 0.95, 0.34],
    elbowL: [0.5, -0.4, 0.4],
    elbowR: [-0.4, -1, 0.3],
  });

export const hitHigh = (s: Pose): Pose =>
  extend(s, {
    hips: [0, -0.07, -0.1],
    hipsRot: [-0.2, -0.45, 0],
    chestRot: [-0.35, 0.25, 0.1],
    headRot: [-0.45, 0.55, 0.25],
    handL: [0.34, 1.12, 0.22],
    handR: [-0.36, 1.02, 0.1],
  });

export const hitMid = (s: Pose): Pose =>
  extend(s, {
    hips: [0, -0.14, -0.16],
    hipsRot: [0.4, -0.35, 0],
    chestRot: [0.45, 0, 0],
    headRot: [0.1, 0.3, 0],
    handL: [0.14, 0.96, 0.3],
    handR: [-0.1, 0.92, 0.26],
  });

export const hitLow = (s: Pose): Pose =>
  extend(s, {
    hips: [0.04, -0.2, -0.05],
    hipsRot: [0.25, -0.5, 0.15],
    chestRot: [0.3, 0, 0.1],
    handL: [0.3, 0.95, 0.3],
    handR: [-0.32, 1.0, 0.15],
    footL: [0.12, 0.12, 0.12],
  });

export const stagger = (s: Pose): Pose =>
  extend(s, {
    hips: [0, -0.16, -0.06],
    hipsRot: [0.32, -0.25, 0],
    chestRot: [0.42, 0.1, 0.12],
    headRot: [0.15, 0.1, -0.15],
    handL: [0.12, 1.0, 0.22],
    handR: [-0.24, 0.8, 0.22],
    footL: [0.18, 0.07, 0.16],
    footR: [-0.18, 0.07, -0.12],
  });

export const guardBroken = (s: Pose): Pose =>
  extend(s, {
    hips: [0, -0.1, -0.14],
    hipsRot: [-0.22, -0.2, 0],
    chestRot: [-0.35, 0, 0],
    headRot: [-0.2, 0.2, 0],
    handL: [0.55, 1.45, 0.08],
    handR: [-0.55, 1.4, 0.02],
    elbowL: [0.4, -1, -0.6],
    elbowR: [-0.4, -1, -0.6],
  });

/** Body thrown into the air, arched backwards. */
export const airborne = (s: Pose): Pose =>
  extend(s, {
    root: [0, -0.35, 0],
    rootRot: [-1.25, 0, 0],
    hips: [0, 0, 0],
    hipsRot: [0, 0, 0],
    chestRot: [-0.4, 0, 0],
    headRot: [-0.4, 0, 0],
    handL: [0.55, 1.5, 0.3],
    handR: [-0.5, 1.62, 0.22],
    elbowL: [0.6, -0.4, -0.6],
    elbowR: [-0.6, -0.4, -0.6],
    footL: [0.14, 0.22, 0.34],
    footR: [-0.12, 0.12, 0.12],
    kneeL: [0.2, 0, 1],
    kneeR: [-0.2, 0, 1],
  });

export const flyBack = (s: Pose): Pose =>
  extend(airborne(s), {
    root: [0, -0.2, 0],
    rootRot: [-0.85, 0, 0],
    chestRot: [0.45, 0, 0],
    headRot: [0.35, 0, 0],
    handL: [0.3, 1.25, 0.6],
    handR: [-0.3, 1.2, 0.62],
    footL: [0.14, 0.3, 0.5],
    footR: [-0.14, 0.22, 0.46],
  });

/** Flat on the back, head away from the opponent. */
export const lying = (s: Pose): Pose =>
  extend(s, {
    root: [0, -0.81, 0],
    rootRot: [-Math.PI / 2, 0, 0],
    hips: [0, 0, 0],
    hipsRot: [0, 0, 0],
    chestRot: [0.05, 0, 0],
    headRot: [0.1, 0.25, 0],
    handL: [0.46, 1.12, 0.02],
    handR: [-0.5, 1.38, 0],
    elbowL: [1, 0, -0.1],
    elbowR: [-1, 0, -0.1],
    footL: [0.17, 0.1, 0.02],
    footR: [-0.13, 0.26, 0.24],
    kneeL: [0.25, 0, 1],
    kneeR: [-0.2, 0, 1],
  });

export const splat = (s: Pose): Pose =>
  extend(s, {
    hips: [0, -0.08, -0.12],
    hipsRot: [-0.08, 0, 0],
    chestRot: [-0.18, 0, 0],
    headRot: [0.45, 0.2, 0],
    handL: [0.52, 1.35, -0.12],
    handR: [-0.55, 1.2, -0.12],
    elbowL: [0.3, -1, 0.2],
    elbowR: [-0.3, -1, 0.2],
    footL: [0.2, 0.07, 0.1],
    footR: [-0.2, 0.07, 0.06],
    footRRot: [0, -0.3, 0],
  });

export const kneeling = (s: Pose): Pose =>
  extend(s, {
    hips: [0, -0.5, -0.05],
    hipsRot: [0.35, -0.2, 0],
    chestRot: [0.35, 0, 0],
    headRot: [-0.2, 0.2, 0],
    handL: [0.22, 0.62, 0.36],
    handR: [-0.26, 0.42, 0.28],
    footL: [0.14, 0.07, 0.26],
    footR: [-0.14, 0.1, -0.36],
    footRRot: [0.8, -0.1, 0],
  });

export const winNinja = (s: Pose): Pose =>
  extend(s, {
    hips: [0, -0.01, 0],
    hipsRot: [0, 0.25, 0.04],
    chestRot: [-0.04, -0.1, 0],
    headRot: [0.05, -0.15, 0],
    handL: [0.09, 1.28, 0.24],
    handR: [-0.22, 0.95, 0.12],
    elbowL: [0.8, -0.6, 0],
    elbowR: [-1, -0.1, -0.4],
    footL: [0.11, 0.07, 0.06],
    footR: [-0.1, 0.07, -0.04],
    footRRot: [0, -0.35, 0],
  });

export const winBoxer = (s: Pose): Pose =>
  extend(s, {
    hips: [-0.02, -0.02, 0],
    hipsRot: [0, 0.1, 0.05],
    chestRot: [-0.12, 0, -0.05],
    headRot: [-0.05, 0, 0.08],
    handR: [-0.3, 1.86, 0.08],
    handL: [0.26, 1.0, 0.06],
    elbowR: [-0.9, -0.2, 0.2],
    elbowL: [1, -0.1, -0.5],
    footL: [0.17, 0.07, 0.08],
    footR: [-0.15, 0.07, -0.02],
    footRRot: [0, -0.4, 0],
  });
