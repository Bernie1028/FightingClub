/** Swinging bones of a .glb: ponytail, ribbons and cloth panels named like HairTail_01, HairTail_02. */
import * as THREE from 'three';
import { type Capsule, Chain, type ChainOptions } from './dynamics';
import type { RigBinding } from './rigBinding';
import type { BoneName, JointSet } from './skeleton';

const CHAIN_BONE = /^(.+)_(\d\d)$/;

type Feel = Pick<ChainOptions, 'stiffness' | 'gravity' | 'damping'>;
/** First match wins. */
const FEELS: readonly [pattern: RegExp, feel: Feel][] = [
  [/^HairTail/, { stiffness: 0.16, gravity: 12, damping: 0.95 }],
  [/^Panel/, { stiffness: 0.22, gravity: 9, damping: 0.92 }],
  [/^KnotTail/, { stiffness: 0.14, gravity: 9, damping: 0.93 }],
  [/./, { stiffness: 0.06, gravity: 7, damping: 0.95 }],
];

export interface ChainSpace {
  /** Object whose children the bones are. */
  root: THREE.Object3D;
  rootQuaternion: THREE.Quaternion;
  rootInverse: THREE.Matrix4;
}

export class BoneChain {
  private readonly chain: Chain;
  private readonly rests: THREE.Vector3[];
  private readonly worldRests: THREE.Vector3[];
  private readonly offset: THREE.Vector3;
  private readonly bindQuaternions: THREE.Quaternion[];

  constructor(
    readonly name: string,
    private readonly bones: readonly THREE.Object3D[],
    private readonly anchor: BoneName,
    rig: RigBinding,
    anchorBind: THREE.Vector3,
  ) {
    const binds = bones.map((bone) => rig.bindOf(bone.name));
    this.bindQuaternions = binds.map((bind) => bind.quaternion);
    this.offset = binds[0]!.position.clone().sub(anchorBind);
    // glTF bones have no tail, but Blender points their +Y along the bone.
    this.rests = binds.map((bind, i) => (binds[i + 1] ? binds[i + 1]!.position.clone().sub(bind.position).normalize() : new THREE.Vector3(0, 1, 0).applyQuaternion(bind.quaternion)));
    this.worldRests = this.rests.map((rest) => rest.clone());
    const spans = binds.slice(1).map((bind, i) => bind.position.distanceTo(binds[i]!.position));
    const link = spans.length > 0 ? spans.reduce((sum, span) => sum + span, 0) / spans.length : 0.1;
    this.chain = new Chain({ segments: bones.length, length: link * bones.length, ...FEELS.find(([pattern]) => pattern.test(name))![1] });
  }

  reset(): void {
    this.chain.reset();
  }

  private readonly anchorPoint = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly start = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();

  update(joints: JointSet, scale: number, space: ChainSpace, dt: number, colliders: readonly Capsule[], floorY: number): void {
    const { position, quaternion } = joints[this.anchor];
    this.anchorPoint.copy(this.offset).applyQuaternion(quaternion).addScaledVector(position, 1 / scale).applyMatrix4(space.root.matrixWorld);
    this.rests.forEach((rest, i) => this.worldRests[i]!.copy(rest).applyQuaternion(quaternion).applyQuaternion(space.rootQuaternion));
    this.chain.update(this.anchorPoint, this.worldRests, dt, colliders, floorY);
    this.bones.forEach((bone, i) => {
      this.start.copy(this.chain.points[i]!).applyMatrix4(space.rootInverse);
      this.to.copy(this.chain.points[i + 1]!).applyMatrix4(space.rootInverse).sub(this.start).normalize();
      this.from.copy(this.rests[i]!).applyQuaternion(quaternion);
      bone.position.copy(this.start);
      bone.quaternion.copy(this.turn.setFromUnitVectors(this.from, this.to)).multiply(quaternion).multiply(this.bindQuaternions[i]!);
    });
  }
}

/** Finds the chains and moves their bones under `root`. */
export function collectChains(root: THREE.Object3D, rig: RigBinding): BoneChain[] {
  const groups = new Map<string, THREE.Object3D[]>();
  root.traverse((node) => {
    const match = node instanceof THREE.Bone ? CHAIN_BONE.exec(node.name) : null;
    if (match) groups.set(match[1]!, [...(groups.get(match[1]!) ?? []), node]);
  });
  const chains = [...groups].map(([name, bones]) => {
    const sorted = [...bones].sort((a, b) => a.name.localeCompare(b.name));
    const anchor: BoneName = sorted[0]!.parent?.name === 'Head' ? 'head' : 'hips';
    return { sorted, chain: new BoneChain(name, sorted, anchor, rig, rig.bindOf(anchor === 'head' ? 'Head' : 'Hips').position) };
  });
  for (const { sorted } of chains) for (const bone of sorted) root.attach(bone);
  return chains.map(({ chain }) => chain);
}
