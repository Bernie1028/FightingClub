/** Connects a humanoid .glb skeleton to the joints that solvePose() computes. */
import * as THREE from 'three';
import type { V3 } from '../anim/pose';
import { type BodyMetrics, type BoneName, BONES, type JointSet, limbQuaternion } from './skeleton';

const JOINT_BONES: Readonly<Record<BoneName, string>> = {
  hips: 'Hips',
  spine: 'Spine',
  chest: 'Spine2',
  neck: 'Neck',
  head: 'Head',
  upperArmL: 'LeftArm',
  foreArmL: 'LeftForeArm',
  handL: 'LeftHand',
  upperArmR: 'RightArm',
  foreArmR: 'RightForeArm',
  handR: 'RightHand',
  thighL: 'LeftUpLeg',
  shinL: 'LeftLeg',
  footL: 'LeftFoot',
  thighR: 'RightUpLeg',
  shinR: 'RightLeg',
  footR: 'RightFoot',
};

/** Bones between two joints move rigidly with one of them. */
const FOLLOWERS: readonly [bone: string, joint: BoneName][] = [
  ['Spine1', 'spine'],
  ['LeftShoulder', 'chest'],
  ['RightShoulder', 'chest'],
  ['LeftArmTwist', 'upperArmL'],
  ['RightArmTwist', 'upperArmR'],
  ['LeftUpLegTwist', 'thighL'],
  ['RightUpLegTwist', 'thighR'],
];

/** Limb bone -> the joint its roll is measured against. */
const ROLL_PARENTS: Readonly<Partial<Record<BoneName, BoneName>>> = { upperArmL: 'chest', upperArmR: 'chest', thighL: 'hips', thighR: 'hips' };
const LIMB_ENDS: Readonly<Partial<Record<BoneName, BoneName>>> = {
  upperArmL: 'foreArmL',
  foreArmL: 'handL',
  upperArmR: 'foreArmR',
  foreArmR: 'handR',
  thighL: 'shinL',
  shinL: 'footL',
  thighR: 'shinR',
  shinR: 'footR',
};

const FRONT = new THREE.Vector3(0, 0, 1);
const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'] as const;
/** Bend per finger joint in radians, for an open hand and a fist. */
const OPEN_HAND: V3 = [0.28, 0.32, 0.22];
const FIST: V3 = [1.25, 1.5, 0.95];

export interface BindPose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

interface DrivenBone {
  bone: THREE.Object3D;
  joint: BoneName;
  offset: THREE.Vector3;
  rest: THREE.Quaternion;
  /** Set when a twist bone takes over this limb's roll. */
  roll: { parent: BoneName; axis: THREE.Vector3; bind: THREE.Quaternion; rest: THREE.Quaternion } | null;
}

export class RigBinding {
  readonly metrics: BodyMetrics;
  readonly bones: Readonly<Record<BoneName, THREE.Object3D>>;
  private readonly driven: DrivenBone[] = [];
  private readonly binds = new Map<string, BindPose>();
  private readonly jointBinds: Record<BoneName, THREE.Quaternion>;

  /** `root` must hold the model in its bind pose; `scale` turns its metres into the solver's. */
  constructor(
    private readonly root: THREE.Object3D,
    private readonly scale: number,
  ) {
    this.readBinds();
    this.bones = Object.fromEntries(BONES.map((name) => [name, this.find(JOINT_BONES[name])])) as unknown as Record<BoneName, THREE.Object3D>;
    this.metrics = this.measure();
    this.jointBinds = this.orientJoints();
    for (const joint of BONES) this.drive(JOINT_BONES[joint], joint, root.getObjectByName(`${JOINT_BONES[joint]}Twist`) !== undefined);
    for (const [name, joint] of FOLLOWERS) if (root.getObjectByName(name)) this.drive(name, joint, false);
  }

  bindOf(name: string): BindPose {
    const bind = this.binds.get(name);
    if (!bind) throw new Error(`The model has no bone named ${name}`);
    return bind;
  }

  private find(name: string): THREE.Object3D {
    const bone = this.root.getObjectByName(name);
    if (!bone) throw new Error(`The model has no bone named ${name}`);
    return bone;
  }

  private readBinds(): void {
    this.root.updateWorldMatrix(true, true);
    const toRoot = this.root.matrixWorld.clone().invert();
    const matrix = new THREE.Matrix4();
    this.root.traverse((node) => {
      if (!(node instanceof THREE.Bone)) return;
      const bind = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
      matrix.multiplyMatrices(toRoot, node.matrixWorld).decompose(bind.position, bind.quaternion, new THREE.Vector3());
      this.binds.set(node.name, bind);
    });
  }

  private positionOf(joint: BoneName): THREE.Vector3 {
    return this.bindOf(JOINT_BONES[joint]).position;
  }

  private measure(): BodyMetrics {
    const between = (from: BoneName, to: BoneName): V3 => {
      const [x, y, z] = this.positionOf(to).clone().sub(this.positionOf(from)).multiplyScalar(this.scale).toArray();
      return [x, y, z];
    };
    const length = (from: BoneName, to: BoneName): number => this.positionOf(from).distanceTo(this.positionOf(to)) * this.scale;
    return {
      hipsY: this.positionOf('hips').y * this.scale,
      ankleY: this.positionOf('footL').y * this.scale,
      upperArm: length('upperArmL', 'foreArmL'),
      foreArm: length('foreArmL', 'handL'),
      thigh: length('thighL', 'shinL'),
      shin: length('shinL', 'footL'),
      offsets: {
        spine: between('hips', 'spine'),
        chest: between('spine', 'chest'),
        neck: between('chest', 'neck'),
        head: between('neck', 'head'),
        shoulder: between('chest', 'upperArmL'),
        hipJoint: between('hips', 'thighL'),
      },
    };
  }

  /** What the solver would call each joint's orientation while the model stands in its bind pose. */
  private orientJoints(): Record<BoneName, THREE.Quaternion> {
    const result = Object.fromEntries(BONES.map((name) => [name, new THREE.Quaternion()])) as Record<BoneName, THREE.Quaternion>;
    for (const [joint, end] of Object.entries(LIMB_ENDS) as [BoneName, BoneName][]) {
      limbQuaternion(this.positionOf(end).clone().sub(this.positionOf(joint)).normalize(), FRONT, result[joint]);
    }
    result.handL.copy(result.foreArmL);
    result.handR.copy(result.foreArmR);
    return result;
  }

  private drive(name: string, joint: BoneName, hasTwist: boolean): void {
    const bind = this.bindOf(name);
    const inverse = this.jointBinds[joint].clone().invert();
    const parent = ROLL_PARENTS[joint];
    const end = LIMB_ENDS[joint];
    this.driven.push({
      bone: this.find(name),
      joint,
      offset: bind.position.clone().sub(this.positionOf(joint)).applyQuaternion(inverse),
      rest: inverse.clone().multiply(bind.quaternion),
      roll: hasTwist && parent && end ? { parent, axis: this.positionOf(end).clone().sub(this.positionOf(joint)).normalize(), bind: inverse, rest: bind.quaternion.clone() } : null,
    });
  }

  /** Moves every driven bone directly under the root, where apply() can place it. */
  flatten(): void {
    for (const { bone } of this.driven) this.root.attach(bone);
  }

  private readonly delta = new THREE.Quaternion();
  private readonly twist = new THREE.Quaternion();

  apply(joints: JointSet): void {
    for (const { bone, joint, offset, rest, roll } of this.driven) {
      const { position, quaternion } = joints[joint];
      bone.position.copy(offset).applyQuaternion(quaternion).addScaledVector(position, 1 / this.scale);
      if (!roll) {
        bone.quaternion.copy(quaternion).multiply(rest);
        continue;
      }
      // Swing only: remove the rotation about the limb's own axis.
      const parent = joints[roll.parent].quaternion;
      const delta = this.delta.copy(parent).invert().multiply(quaternion).multiply(roll.bind);
      const along = delta.x * roll.axis.x + delta.y * roll.axis.y + delta.z * roll.axis.z;
      this.twist.set(roll.axis.x * along, roll.axis.y * along, roll.axis.z * along, delta.w);
      if (this.twist.lengthSq() < 1e-8) this.twist.identity();
      bone.quaternion.copy(parent).multiply(delta.multiply(this.twist.normalize().invert())).multiply(roll.rest);
    }
  }

  /** Closes the hands for good: 0 open, 1 fist. */
  curlFingers(grip: number): void {
    for (const side of ['Left', 'Right'] as const) {
      const hand = this.bindOf(`${side}Hand`);
      const at = (bone: string): THREE.Vector3 | undefined => this.binds.get(`${side}Hand${bone}`)?.position;
      const [index, pinky] = [at('Index1'), at('Pinky1')];
      if (!index || !pinky) continue;
      const across = index.clone().sub(pinky);
      const palm = across.clone().cross(index.clone().add(pinky).multiplyScalar(0.5).sub(hand.position)).normalize();
      // In the bind pose the palms face the thighs.
      if (palm.x * hand.position.x > 0) palm.negate();
      for (const finger of FINGERS) this.curl(`${side}Hand${finger}`, hand, palm, grip, 1);
      this.curl(`${side}HandThumb`, hand, across.normalize().lerp(palm, 0.5).negate(), grip, 0.4);
    }
  }

  private curl(prefix: string, hand: BindPose, toward: THREE.Vector3, grip: number, amount: number): void {
    const [first, second] = [this.binds.get(`${prefix}1`), this.binds.get(`${prefix}2`)];
    if (!first || !second) return;
    const axis = second.position.clone().sub(first.position).normalize().cross(toward).normalize();
    let previous = hand.quaternion.clone();
    let angle = 0;
    for (const joint of [1, 2, 3]) {
      const bone = this.root.getObjectByName(`${prefix}${joint}`);
      if (!bone) return;
      angle += THREE.MathUtils.lerp(OPEN_HAND[joint - 1]!, FIST[joint - 1]!, grip) * amount;
      const world = new THREE.Quaternion().setFromAxisAngle(axis, angle).multiply(this.bindOf(bone.name).quaternion);
      bone.quaternion.copy(previous.invert().multiply(world));
      previous = world.clone();
    }
  }
}
