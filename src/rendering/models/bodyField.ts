/** One continuous athletic body as a signed distance field, in an A-pose. */
import { ARM, LEG, type LimbRing, TORSO } from './bodyProfiles';
import { sampleRing } from './loft';
import { BODY } from './skeleton';
import type { Field } from './surfaceNets';

/** Limbs point outwards while modelling, so they never fuse with the torso or each other. */
export const ARM_ANGLE = 0.85;
export const LEG_ANGLE = 0.2;

export interface BodyShape {
  shoulderX: number;
  armScale: number;
  legScale: number;
  /** 0..1.5, how strongly muscles show. */
  definition: number;
}

/** Gaussian swelling (or groove, when negative). */
type Bump = readonly [x: number, y: number, z: number, rx: number, ry: number, rz: number, amount: number];

/** Body space, left half; mirrored through x = 0. */
const TORSO_BUMPS: readonly Bump[] = [
  [0.058, 1.262, 0.1, 0.045, 0.042, 0.05, 0.011],
  [0, 1.265, 0.12, 0.014, 0.05, 0.04, -0.006],
  [0, 1.1, 0.085, 0.007, 0.075, 0.03, -0.004],
  [0.047, 1.095, 0.075, 0.011, 0.065, 0.035, -0.0035],
  [0.022, 1.135, 0.085, 0.022, 0.006, 0.03, -0.002],
  [0.022, 1.085, 0.085, 0.022, 0.006, 0.03, -0.002],
  [0, 1.045, 0.09, 0.006, 0.008, 0.03, -0.006],
  [0.068, 1.178, 0.07, 0.035, 0.012, 0.035, 0.004],
  [0.1, 0.995, 0.055, 0.03, 0.018, 0.04, 0.004],
  [0, 1.2, -0.09, 0.021, 0.16, 0.035, -0.0065],
  [0.028, 1.08, -0.08, 0.015, 0.09, 0.03, 0.004],
  [0.068, 1.32, -0.085, 0.036, 0.045, 0.03, 0.006],
  [0.07, 0.885, -0.1, 0.05, 0.05, 0.05, 0.01],
  [0.075, 1.41, 0.05, 0.05, 0.007, 0.022, 0.004],
  [0, 1.42, 0.055, 0.012, 0.012, 0.02, -0.006],
];
/** Limb space: x away from the body, y distance from the joint, z forward. */
const ARM_BUMPS: readonly Bump[] = [
  [0.03, 0.055, 0, 0.03, 0.045, 0.045, 0.007],
  [0, 0.15, 0.036, 0.022, 0.05, 0.022, 0.0055],
  [0.004, 0.13, -0.036, 0.022, 0.055, 0.022, 0.005],
  [0.018, 0.315, 0.01, 0.018, 0.045, 0.022, 0.005],
  [0, 0.272, -0.032, 0.013, 0.016, 0.014, 0.004],
];
const LEG_BUMPS: readonly Bump[] = [
  [0.03, 0.2, 0.05, 0.028, 0.1, 0.03, 0.006],
  [-0.026, 0.33, 0.042, 0.018, 0.038, 0.022, 0.006],
  [0.026, 0.345, 0.04, 0.016, 0.034, 0.022, 0.0035],
  [0, 0.422, 0.046, 0.019, 0.022, 0.018, 0.007],
  [0, 0.415, -0.048, 0.018, 0.03, 0.018, -0.004],
  [0.02, 0.53, -0.05, 0.016, 0.055, 0.024, 0.005],
  [-0.02, 0.545, -0.05, 0.016, 0.055, 0.024, 0.006],
  [0, 0.22, -0.06, 0.03, 0.09, 0.03, 0.004],
];

function swelling(bumps: readonly Bump[], x: number, y: number, z: number): number {
  let sum = 0;
  for (const [bx, by, bz, rx, ry, rz, amount] of bumps) {
    const q = ((x - bx) / rx) ** 2 + ((y - by) / ry) ** 2 + ((z - bz) / rz) ** 2;
    if (q < 9) sum += amount * Math.exp(-q);
  }
  return sum;
}

function smoothMin(a: number, b: number, k: number): number {
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** Cross-sections resampled to an even table, so a lookup costs two reads. */
interface Section {
  rx: number;
  front: number;
  back: number;
  cz: number;
}

function createTable(from: number, to: number, sample: (at: number) => Section): (at: number) => Section {
  const steps = 240;
  const rows = Array.from({ length: steps + 1 }, (_, i) => sample(from + ((to - from) * i) / steps));
  const out: Section = { rx: 0, front: 0, back: 0, cz: 0 };
  return (at) => {
    const t = Math.min(steps, Math.max(0, ((at - from) / (to - from)) * steps));
    const i = Math.min(steps - 1, Math.floor(t));
    const f = t - i;
    const [a, b] = [rows[i]!, rows[i + 1]!];
    out.rx = a.rx + (b.rx - a.rx) * f;
    out.front = a.front + (b.front - a.front) * f;
    out.back = a.back + (b.back - a.back) * f;
    out.cz = a.cz + (b.cz - a.cz) * f;
    return out;
  };
}

function sectionDistance(s: Section, x: number, z: number): number {
  const dz = z - s.cz;
  const depth = dz > 0 ? s.front : s.back;
  const q = Math.hypot(x / s.rx, dz / depth);
  return (q - 1) * Math.min(s.rx, depth);
}

export interface LimbPoint {
  /** Limb space: x away from the body, s distance from the joint, z forward. */
  x: number;
  s: number;
  z: number;
}

/** Undo the A-pose for a point on the left half. */
export function toLimb(px: number, py: number, pz: number, jointX: number, jointY: number, angle: number): LimbPoint {
  const [dx, dy] = [px - jointX, py - jointY];
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  return { x: dx * cos + dy * sin, s: dx * sin - dy * cos, z: pz };
}

function createLimb(rings: readonly LimbRing[], scale: number, bumps: readonly Bump[], definition: number): (p: LimbPoint) => number {
  const sorted = rings.map(([d, r, ratio, shift]) => ({ y: d, rx: r * scale, front: r * ratio * scale, back: r * ratio * scale, cz: shift }));
  const [first, last] = [sorted[0]!.y, sorted[sorted.length - 1]!.y];
  const table = createTable(first, last, (at) => sampleRing(sorted, at));
  return ({ x, s, z }) => {
    const around = sectionDistance(table(s), x, z);
    const beyond = Math.max(first - s, s - last);
    return Math.max(around, beyond) - swelling(bumps, x, s, z) * definition;
  };
}

function segmentDistance(x: number, y: number, z: number, a: readonly number[], b: readonly number[], radius: number): number {
  const ab = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!] as const;
  const ap = [x - a[0]!, y - a[1]!, z - a[2]!] as const;
  const t = Math.min(1, Math.max(0, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2)));
  return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t) - radius;
}

export interface BodyField {
  field: Field;
  torso: Field;
  arm(p: LimbPoint): number;
  leg(p: LimbPoint): number;
  armPoint(x: number, y: number, z: number): LimbPoint;
  legPoint(x: number, y: number, z: number): LimbPoint;
  /** Angle around the torso: 0.5 = front, growing toward the character's left. */
  torsoU(x: number, y: number, z: number): number;
}

const NECK_TOP = 1.54;

export function createBodyField(shape: BodyShape): BodyField {
  const low = TORSO[0]!.y;
  const table = createTable(low, NECK_TOP, (y) => sampleRing(TORSO, y));
  const arm = createLimb(ARM, shape.armScale, ARM_BUMPS, shape.definition);
  const leg = createLimb(LEG, shape.legScale, LEG_BUMPS, shape.definition);
  const armPoint = (x: number, y: number, z: number): LimbPoint => toLimb(Math.abs(x), y, z, shape.shoulderX, BODY.shoulderY, ARM_ANGLE);
  const legPoint = (x: number, y: number, z: number): LimbPoint => toLimb(Math.abs(x), y, z, BODY.hipJointX, BODY.hipJointY, LEG_ANGLE);
  const torso: Field = (x, y, z) => {
    const ax = Math.abs(x);
    const around = sectionDistance(table(y), ax, z);
    return Math.max(around, low - y, y - NECK_TOP) - swelling(TORSO_BUMPS, ax, y, z) * shape.definition;
  };
  const acromion = [shape.shoulderX - 0.012, 1.385, -0.008];
  const field: Field = (x, y, z) => {
    const ax = Math.abs(x);
    let d = torso(x, y, z);
    if (y > 1.25 && y < 1.55) d = smoothMin(d, segmentDistance(ax, y, z, [0.03, 1.452, -0.016], acromion, 0.026), 0.055);
    if (y > 0.8) d = smoothMin(d, arm(armPoint(x, y, z)), 0.045);
    if (y < 1.1) d = smoothMin(d, leg(legPoint(x, y, z)), 0.045);
    return d;
  };
  return {
    field,
    torso,
    arm,
    leg,
    armPoint,
    legPoint,
    torsoU(x, y, z) {
      const s = table(y);
      const dz = z - s.cz;
      return Math.atan2(x / s.rx, dz / (dz > 0 ? s.front : s.back)) / (Math.PI * 2) + 0.5;
    },
  };
}
