/** Skeleton layout and the IK solver that turns a Pose into bone transforms. */
import * as THREE from 'three';
import type { Pose, V3 } from '../anim/pose';

export const BONES = [
  'hips',
  'spine',
  'chest',
  'neck',
  'head',
  'upperArmL',
  'foreArmL',
  'handL',
  'upperArmR',
  'foreArmR',
  'handR',
  'thighL',
  'shinL',
  'footL',
  'thighR',
  'shinR',
  'footR',
] as const;
export type BoneName = (typeof BONES)[number];
export const boneIndex = (name: BoneName): number => BONES.indexOf(name);

/** Metres for a 1.66 m body; the whole model is scaled for other heights. */
export const BODY = {
  referenceHeight: 1.66,
  hipsY: 0.93,
  spineY: 1.03,
  chestY: 1.18,
  neckY: 1.42,
  headY: 1.485,
  shoulderY: 1.365,
  upperArm: 0.27,
  foreArm: 0.24,
  hipJointX: 0.082,
  hipJointY: 0.9,
  thigh: 0.42,
  shin: 0.41,
  ankleY: 0.07,
} as const;

export interface Proportions {
  shoulderX: number;
}

/** Joint layout the IK works with, so bodies of any build plant their feet. Paired offsets are the left side's. */
export interface BodyMetrics {
  hipsY: number;
  ankleY: number;
  upperArm: number;
  foreArm: number;
  thigh: number;
  shin: number;
  /** From the parent joint, in its frame. */
  offsets: Readonly<Record<'spine' | 'chest' | 'neck' | 'head' | 'shoulder' | 'hipJoint', V3>>;
}

/** Metrics of the generated body. */
export function metricsFor({ shoulderX }: Proportions): BodyMetrics {
  const { hipsY, spineY, chestY, neckY, headY, shoulderY, hipJointX, hipJointY, ankleY, upperArm, foreArm, thigh, shin } = BODY;
  return {
    hipsY,
    ankleY,
    upperArm,
    foreArm,
    thigh,
    shin,
    offsets: {
      spine: [0, spineY - hipsY, 0],
      chest: [0, chestY - spineY, 0],
      neck: [0, neckY - chestY, 0],
      head: [0, headY - neckY, 0],
      shoulder: [shoulderX, shoulderY - chestY, 0],
      hipJoint: [hipJointX, hipJointY - hipsY, 0],
    },
  };
}

const UP = new THREE.Vector3(0, 1, 0);

export interface JointPose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

export type JointSet = Record<BoneName, JointPose>;

export function createJointSet(): JointSet {
  return Object.fromEntries(
    BONES.map((name) => [name, { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }]),
  ) as JointSet;
}

export function bindJoints(p: Proportions): JointSet {
  const joints = createJointSet();
  const set = (name: BoneName, x: number, y: number): void => {
    joints[name].position.set(x, y, 0);
  };
  set('hips', 0, BODY.hipsY);
  set('spine', 0, BODY.spineY);
  set('chest', 0, BODY.chestY);
  set('neck', 0, BODY.neckY);
  set('head', 0, BODY.headY);
  for (const [side, sign] of [['L', 1], ['R', -1]] as const) {
    set(`upperArm${side}`, sign * p.shoulderX, BODY.shoulderY);
    set(`foreArm${side}`, sign * p.shoulderX, BODY.shoulderY - BODY.upperArm);
    set(`hand${side}`, sign * p.shoulderX, BODY.shoulderY - BODY.upperArm - BODY.foreArm);
    set(`thigh${side}`, sign * BODY.hipJointX, BODY.hipJointY);
    set(`shin${side}`, sign * BODY.hipJointX, BODY.hipJointY - BODY.thigh);
    set(`foot${side}`, sign * BODY.hipJointX, BODY.ankleY);
  }
  return joints;
}

const euler = new THREE.Euler();
const tmpQ = new THREE.Quaternion();
const eulerQ = (v: V3, out: THREE.Quaternion): THREE.Quaternion => out.setFromEuler(euler.set(v[0], v[1], v[2], 'YXZ'));

const xAxis = new THREE.Vector3();
const yAxis = new THREE.Vector3();
const zAxis = new THREE.Vector3();
const basis = new THREE.Matrix4();

/** Orientation whose -Y runs along `direction` and whose +Z leans toward `front`. */
export function limbQuaternion(direction: THREE.Vector3, front: THREE.Vector3, out: THREE.Quaternion): void {
  yAxis.copy(direction).multiplyScalar(-1);
  zAxis.copy(front).addScaledVector(yAxis, -front.dot(yAxis));
  if (zAxis.lengthSq() < 1e-6) zAxis.set(0, 0, 1).addScaledVector(yAxis, -yAxis.z);
  zAxis.normalize();
  xAxis.crossVectors(yAxis, zAxis);
  out.setFromRotationMatrix(basis.makeBasis(xAxis, yAxis, zAxis));
}

const toTarget = new THREE.Vector3();
const poleDir = new THREE.Vector3();
const middle = new THREE.Vector3();
const segment = new THREE.Vector3();
const front = new THREE.Vector3();

/**
 * Two-bone IK. `pole` is the side the middle joint bends toward. `bendSign` says whether the
 * limb's front (+Z) faces the bend (knee) or away from it (elbow).
 */
function solveLimb(
  upper: JointPose,
  lower: JointPose,
  end: JointPose,
  target: THREE.Vector3,
  pole: V3,
  lengths: readonly [number, number],
  bendSign: 1 | -1,
): void {
  const [l1, l2] = lengths;
  toTarget.subVectors(target, upper.position);
  const distance = THREE.MathUtils.clamp(toTarget.length(), Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.004);
  toTarget.normalize();
  poleDir.set(pole[0], pole[1], pole[2]);
  poleDir.addScaledVector(toTarget, -poleDir.dot(toTarget));
  if (poleDir.lengthSq() < 1e-6) poleDir.set(0, 0, 1).addScaledVector(toTarget, -toTarget.z);
  poleDir.normalize();
  const cos = (l1 * l1 + distance * distance - l2 * l2) / (2 * l1 * distance);
  const along = l1 * cos;
  const off = l1 * Math.sqrt(Math.max(0, 1 - cos * cos));
  middle.copy(upper.position).addScaledVector(toTarget, along).addScaledVector(poleDir, off);
  front.copy(poleDir).multiplyScalar(bendSign);
  limbQuaternion(segment.subVectors(middle, upper.position).normalize(), front, upper.quaternion);
  lower.position.copy(middle);
  end.position.copy(upper.position).addScaledVector(toTarget, distance);
  limbQuaternion(segment.subVectors(end.position, middle).normalize(), front, lower.quaternion);
}

const target = new THREE.Vector3();
const offset = new THREE.Vector3();

/** Fill `joints` (character space, feet at y = 0) from a pose. */
export function solvePose(pose: Pose, metrics: BodyMetrics, joints: JointSet): void {
  const { offsets } = metrics;
  const { hips, spine, chest, neck, head } = joints;
  hips.position.set(pose.hips[0], metrics.hipsY + pose.hips[1], pose.hips[2]);
  eulerQ(pose.hipsRot, hips.quaternion);
  chest.quaternion.copy(hips.quaternion).multiply(eulerQ(pose.chestRot, tmpQ));
  spine.quaternion.copy(hips.quaternion).slerp(chest.quaternion, 0.45);
  const place = (joint: JointPose, parent: JointPose, [x, y, z]: V3, sign = 1): void => {
    joint.position.copy(offset.set(sign * x, y, z).applyQuaternion(parent.quaternion)).add(parent.position);
  };
  place(spine, hips, offsets.spine);
  place(chest, spine, offsets.chest);
  place(neck, chest, offsets.neck);
  head.quaternion.copy(chest.quaternion).multiply(eulerQ(pose.headRot, tmpQ));
  neck.quaternion.copy(chest.quaternion).slerp(head.quaternion, 0.5);
  place(head, neck, offsets.head);

  for (const [side, sign] of [['L', 1], ['R', -1]] as const) {
    const shoulder = joints[`upperArm${side}`];
    const hand = joints[`hand${side}`];
    place(shoulder, chest, offsets.shoulder, sign);
    target.fromArray(pose[`hand${side}`]);
    solveLimb(shoulder, joints[`foreArm${side}`], hand, target, pose[`elbow${side}`], [metrics.upperArm, metrics.foreArm], -1);
    hand.quaternion.copy(joints[`foreArm${side}`].quaternion);

    const thigh = joints[`thigh${side}`];
    const foot = joints[`foot${side}`];
    place(thigh, hips, offsets.hipJoint, sign);
    target.fromArray(pose[`foot${side}`]);
    const isPlanted = target.y < 0.2;
    target.y += metrics.ankleY - BODY.ankleY;
    solveLimb(thigh, joints[`shin${side}`], foot, target, pose[`knee${side}`], [metrics.thigh, metrics.shin], 1);
    const rot = pose[`foot${side}Rot`];
    if (isPlanted) {
      // Planted: keep the sole flat, turned by the pose.
      eulerQ(rot, foot.quaternion);
    } else {
      foot.quaternion.copy(joints[`shin${side}`].quaternion).multiply(eulerQ([rot[0] + 0.5, 0, 0], tmpQ));
    }
  }
}

/** Pivot used by whole-body rotations (falls, flips): roughly the centre of mass. */
export const BODY_PIVOT = UP.clone().multiplyScalar(BODY.hipsY);
