/**
 * Poses are described with IK targets in character space (+z forward, +y up, +x = the
 * character's left) for a 1.66 m body, which makes them easy to author and to blend.
 */
export type V3 = readonly [number, number, number];

export interface Pose {
  /** Offset / rotation (pitch, yaw, roll) of the whole body around its centre of mass. */
  root: V3;
  rootRot: V3;
  hips: V3;
  hipsRot: V3;
  chestRot: V3;
  headRot: V3;
  handL: V3;
  handR: V3;
  elbowL: V3;
  elbowR: V3;
  footL: V3;
  footR: V3;
  kneeL: V3;
  kneeR: V3;
  footLRot: V3;
  footRRot: V3;
}

const KEYS = [
  'root',
  'rootRot',
  'hips',
  'hipsRot',
  'chestRot',
  'headRot',
  'handL',
  'handR',
  'elbowL',
  'elbowR',
  'footL',
  'footR',
  'kneeL',
  'kneeR',
  'footLRot',
  'footRRot',
] as const satisfies readonly (keyof Pose)[];

export const extend = (base: Pose, change: Partial<Pose>): Pose => ({ ...base, ...change });

export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const out = {} as Record<keyof Pose, V3>;
  for (const key of KEYS) {
    const p = a[key];
    const q = b[key];
    out[key] = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  }
  return out;
}

export const add = (v: V3, x: number, y: number, z: number): V3 => [v[0] + x, v[1] + y, v[2] + z];

export const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
export const smooth = (t: number): number => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
export const easeOut = (t: number): number => 1 - (1 - clamp01(t)) ** 3;
export const easeIn = (t: number): number => clamp01(t) ** 2.4;

export interface Key {
  /** Normalised time 0..1. */
  at: number;
  pose: Pose;
}

export function sampleKeys(keys: readonly Key[], t: number): Pose {
  const next = keys.findIndex((k) => k.at > t);
  if (next < 0) return keys[keys.length - 1]!.pose;
  if (next === 0) return keys[0]!.pose;
  const a = keys[next - 1]!;
  const b = keys[next]!;
  return lerpPose(a.pose, b.pose, smooth((t - a.at) / (b.at - a.at)));
}
