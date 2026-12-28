import type { Ring, WeightFn } from './loft';
import { BODY, boneIndex, type BoneName } from './skeleton';

export const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

export const TORSO: readonly Ring[] = [
  { y: 0.79, rx: 0.07, front: 0.055, back: 0.07 },
  { y: 0.83, rx: 0.135, front: 0.088, back: 0.108 },
  { y: 0.89, rx: 0.164, front: 0.1, back: 0.124 },
  { y: 0.95, rx: 0.159, front: 0.098, back: 0.114 },
  { y: 1.02, rx: 0.133, front: 0.088, back: 0.088 },
  { y: 1.08, rx: 0.118, front: 0.082, back: 0.078 },
  { y: 1.14, rx: 0.121, front: 0.086, back: 0.08 },
  { y: 1.2, rx: 0.134, front: 0.106, back: 0.086 },
  { y: 1.255, rx: 0.145, front: 0.121, back: 0.09 },
  { y: 1.31, rx: 0.152, front: 0.106, back: 0.092 },
  { y: 1.36, rx: 0.15, front: 0.082, back: 0.086 },
  { y: 1.395, rx: 0.118, front: 0.064, back: 0.076 },
  { y: 1.425, rx: 0.07, front: 0.051, back: 0.063 },
  { y: 1.46, rx: 0.049, front: 0.045, back: 0.052 },
  { y: 1.54, rx: 0.045, front: 0.042, back: 0.05 },
];

const h = boneIndex('hips');
const s = boneIndex('spine');
const c = boneIndex('chest');
const n = boneIndex('neck');

export const torsoWeights: WeightFn = (y) => {
  if (y < BODY.spineY + 0.03) return [h, s, smoothstep(0.93, 1.07, y)];
  if (y < BODY.chestY + 0.06) return [s, c, smoothstep(1.07, 1.24, y)];
  return [c, n, smoothstep(1.39, 1.47, y)];
};

/** Rings are listed by distance from the joint; limbs hang along -Y in the bind pose. */
export type LimbRing = readonly [distance: number, radius: number, depthRatio: number, shiftZ: number];

export const ARM: readonly LimbRing[] = [
  [-0.045, 0.012, 1, 0],
  [-0.035, 0.036, 1, 0],
  [0, 0.054, 1.02, 0],
  [0.05, 0.053, 1.04, 0],
  [0.12, 0.044, 1.08, 0.002],
  [0.2, 0.038, 1.02, 0],
  [0.27, 0.0345, 1, 0],
  [0.32, 0.038, 0.95, 0.002],
  [0.38, 0.034, 0.92, 0.001],
  [0.46, 0.026, 0.86, 0],
  [0.52, 0.0235, 0.84, 0],
];

export const LEG: readonly LimbRing[] = [
  [-0.075, 0.02, 1, 0],
  [-0.055, 0.056, 1.05, 0],
  [0, 0.083, 1.12, -0.004],
  [0.08, 0.086, 1.08, 0.002],
  [0.18, 0.077, 1.06, 0.006],
  [0.3, 0.061, 1.04, 0.006],
  [0.4, 0.049, 1.06, 0.006],
  [0.44, 0.048, 1.06, 0.004],
  [0.52, 0.052, 1.08, -0.012],
  [0.6, 0.048, 1.06, -0.013],
  [0.7, 0.036, 1.02, -0.007],
  [0.8, 0.031, 1.05, -0.003],
  [0.84, 0.031, 1.05, 0],
];

function limb(rings: readonly LimbRing[], originY: number, scale: number): Ring[] {
  return rings
    .map(([d, r, ratio, shift]) => ({ y: originY - d, rx: r * scale, front: r * ratio * scale, back: r * ratio * scale, cz: shift }))
    .reverse();
}

export const armRings = (bulk: number): Ring[] => limb(ARM, BODY.shoulderY, bulk);
export const legRings = (bulk: number): Ring[] => limb(LEG, BODY.hipJointY, 0.5 + bulk * 0.5);

export function jointWeights(upper: BoneName, lower: BoneName, jointY: number, blend = 0.045): WeightFn {
  const a = boneIndex(upper);
  const b = boneIndex(lower);
  return (y) => [a, b, 1 - smoothstep(jointY - blend, jointY + blend, y)];
}
