/** A skinned .glb character moved by the same procedural poses as the generated one. */
import * as THREE from 'three';
import { BodyColliders } from './BodyColliders';
import { type BoneChain, type ChainSpace, collectChains } from './boneChains';
import { MaterialKit, type ShadingKind } from './characterMaterials';
import type { FighterModel, ModelFrame } from './FighterModel';
import type { Appearance } from './outfits';
import { RigBinding } from './rigBinding';
import { BODY, BODY_PIVOT, type BoneName, createJointSet, solvePose } from './skeleton';

/** `kind` is written by the Blender export. */
const SHADING: Readonly<Record<string, ShadingKind>> = { skin: 'skin', hair: 'hair', cloth: 'dyed', gear: 'dyed' };

export class RiggedFighter implements FighterModel {
  readonly object = new THREE.Group();
  /** Hair and cloth are part of the skeleton, so nothing lives in world space. */
  readonly worldObject = new THREE.Group();
  private readonly pivot = new THREE.Group();
  private readonly inner = new THREE.Group();
  private readonly joints = createJointSet();
  private readonly colliders = new BodyColliders();
  private readonly kit: MaterialKit;
  private readonly rig: RigBinding;
  private readonly chains: readonly BoneChain[];
  private readonly space: ChainSpace;
  /** Model metres to the solver's reference body. */
  private readonly fit: number;

  constructor(model: THREE.Object3D, look: Appearance) {
    this.kit = new MaterialKit(look.rim);
    this.kit.uniforms.hueShift.value = THREE.MathUtils.degToRad(look.hueShift ?? 0);
    const height = look.heightCm / 100;
    this.fit = BODY.referenceHeight / height;
    this.rig = new RigBinding(model, this.fit);
    this.rig.curlFingers(look.grip);
    this.chains = collectChains(model, this.rig);
    this.rig.flatten();
    this.dress(model, look);

    model.scale.setScalar(this.fit);
    this.space = { root: model, rootQuaternion: new THREE.Quaternion(), rootInverse: new THREE.Matrix4() };
    this.object.scale.setScalar(1 / this.fit);
    this.pivot.position.copy(BODY_PIVOT);
    this.inner.position.copy(BODY_PIVOT).negate();
    this.inner.add(model);
    this.pivot.add(this.inner);
    this.object.add(this.pivot);
  }

  private dress(model: THREE.Object3D, look: Appearance): void {
    model.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      node.receiveShadow = true;
      node.frustumCulled = false;
      this.kit.own(node.geometry);
      if (node instanceof THREE.SkinnedMesh) this.kit.own(node.skeleton);
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        if (!(material instanceof THREE.MeshStandardMaterial)) continue;
        const kind = String(material.userData.kind);
        node.castShadow = kind !== 'face';
        // Lashes, brows and corneas lie on top of each other.
        if (material.transparent) material.depthWrite = false;
        if (kind === 'hair' && look.hueShift) material.color.set(look.hair.base);
        this.kit.adopt(material, SHADING[kind] ?? 'plain');
      }
    });
  }

  private readonly euler = new THREE.Euler();
  private readonly shift = new THREE.Vector3();
  private readonly boneMatrix = (bone: BoneName): THREE.Matrix4 => this.rig.bones[bone].matrixWorld;

  update({ pose, deltaSeconds, floorY }: ModelFrame): void {
    this.pivot.position.copy(BODY_PIVOT).add(this.shift.fromArray(pose.root));
    this.pivot.quaternion.setFromEuler(this.euler.set(pose.rootRot[0], pose.rootRot[1], pose.rootRot[2], 'YXZ'));
    solvePose(pose, this.rig.metrics, this.joints);
    this.rig.apply(this.joints);
    this.object.updateMatrixWorld(true);
    this.colliders.update(this.boneMatrix);
    const { root, rootQuaternion, rootInverse } = this.space;
    root.getWorldQuaternion(rootQuaternion);
    rootInverse.copy(root.matrixWorld).invert();
    for (const chain of this.chains) chain.update(this.joints, this.fit, this.space, deltaSeconds, this.colliders.capsules, floorY);
  }

  getBoneWorldPosition(bone: BoneName, target: THREE.Vector3): THREE.Vector3 {
    return target.setFromMatrixPosition(this.boneMatrix(bone));
  }

  setFlash(color: THREE.ColorRepresentation, amount: number): void {
    this.kit.setFlash(color, amount);
  }

  setLayeredMaterials(enabled: boolean): void {
    this.kit.setLayered(enabled);
  }

  resetDynamics(): void {
    for (const chain of this.chains) chain.reset();
  }

  dispose(): void {
    this.kit.dispose();
  }
}
