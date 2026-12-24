/** Drives an external .glb character. Clip names follow engine actions, see README. */
import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { FighterModel, ModelFrame } from './FighterModel';
import type { BoneName } from './skeleton';

const LOOPING = new Set(['IDLE', 'WALK', 'RUN', 'CROUCH', 'CRITICAL_STUN', 'WIN']);
const CROSSFADE_SECONDS = 0.08;

/** Candidate bone names per joint: our own plus the common Mixamo rig. */
const BONE_ALIASES: Readonly<Partial<Record<BoneName, string[]>>> = {
  head: ['head', 'mixamorigHead', 'Head'],
  handL: ['handL', 'mixamorigLeftHand', 'LeftHand'],
  handR: ['handR', 'mixamorigRightHand', 'RightHand'],
  footL: ['footL', 'mixamorigLeftFoot', 'LeftFoot'],
  footR: ['footR', 'mixamorigRightFoot', 'RightFoot'],
};

/** Most specific clip first: move id, then animation id, then the engine action. */
export function pickClip(names: readonly string[], candidates: readonly (string | null)[]): string | null {
  const byLower = new Map(names.map((name) => [name.toLowerCase(), name]));
  for (const candidate of [...candidates, 'IDLE']) {
    const match = candidate ? byLower.get(candidate.toLowerCase()) : undefined;
    if (match) return match;
  }
  return names[0] ?? null;
}

export class GltfFighter implements FighterModel {
  readonly object = new THREE.Group();
  readonly worldObject = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly clips: Map<string, THREE.AnimationClip>;
  private readonly bones = new Map<BoneName, THREE.Object3D>();
  private readonly materials: { material: THREE.MeshStandardMaterial; emissive: THREE.Color; intensity: number }[] = [];
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private playing: { key: string; action: THREE.AnimationAction } | null = null;

  constructor(gltf: GLTF, heightMeters: number) {
    const model = gltf.scene;
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    if (size.y > 0) model.scale.multiplyScalar(heightMeters / size.y);
    model.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      node.castShadow = node.receiveShadow = true;
      node.frustumCulled = false;
      this.geometries.add(node.geometry);
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        if (material instanceof THREE.MeshStandardMaterial) this.materials.push({ material, emissive: material.emissive.clone(), intensity: material.emissiveIntensity });
      }
    });
    for (const [bone, aliases] of Object.entries(BONE_ALIASES) as [BoneName, string[]][]) {
      const node = aliases.map((name) => model.getObjectByName(name)).find(Boolean);
      if (node) this.bones.set(bone, node);
    }
    this.object.add(model);
    this.mixer = new THREE.AnimationMixer(model);
    this.clips = new Map(gltf.animations.map((clip) => [clip.name, clip]));
  }

  update({ action, actionSerial, moveId, animId, actionTime, deltaSeconds }: ModelFrame): void {
    const name = pickClip([...this.clips.keys()], [moveId, animId, action]);
    const clip = name ? this.clips.get(name) : undefined;
    if (!clip) return;
    const key = LOOPING.has(action) ? clip.name : `${clip.name}:${actionSerial}`;
    if (this.playing?.key !== key) {
      const next = this.mixer.clipAction(clip);
      next.reset().setLoop(LOOPING.has(action) ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      next.clampWhenFinished = true;
      // The clip position is set by hand below; the mixer only advances crossfades.
      next.timeScale = 0;
      if (this.playing && this.playing.action !== next) next.crossFadeFrom(this.playing.action, CROSSFADE_SECONDS, false);
      next.play();
      this.playing = { key, action: next };
    }
    // Driven by engine time so clips freeze during hitstop and stay frame-accurate.
    const time = LOOPING.has(action) ? actionTime % clip.duration : Math.min(actionTime, clip.duration);
    this.playing.action.time = time;
    this.mixer.update(deltaSeconds);
    this.object.updateMatrixWorld(true);
  }

  getBoneWorldPosition(bone: BoneName, target: THREE.Vector3): THREE.Vector3 {
    const node = this.bones.get(bone);
    return node ? node.getWorldPosition(target) : this.object.getWorldPosition(target).add(new THREE.Vector3(0, 1.1, 0));
  }

  setFlash(color: THREE.ColorRepresentation, amount: number): void {
    for (const { material, emissive, intensity } of this.materials) {
      if (amount > 0) material.emissive.set(color);
      else material.emissive.copy(emissive);
      material.emissiveIntensity = amount > 0 ? amount : intensity;
    }
  }

  resetDynamics(): void {}

  dispose(): void {
    this.mixer.stopAllAction();
    for (const geometry of this.geometries) geometry.dispose();
    for (const { material } of this.materials) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
      material.dispose();
    }
  }
}
