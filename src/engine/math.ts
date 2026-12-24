import type { Vec3 } from './types';

export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** Wrap an angle into (-PI, PI]. */
export function wrapAngle(angle: number): number {
  const wrapped = ((angle % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2);
  return wrapped - Math.PI;
}

export const angleTo = (from: Vec3, to: Vec3): number => Math.atan2(to.x - from.x, to.z - from.z);

export const planarDistance = (a: Vec3, b: Vec3): number => Math.hypot(b.x - a.x, b.z - a.z);

export const forwardOf = (facing: number): { x: number; z: number } => ({ x: Math.sin(facing), z: Math.cos(facing) });

export function turnToward(current: number, target: number, maxStep: number): number {
  return wrapAngle(current + clamp(wrapAngle(target - current), -maxStep, maxStep));
}
