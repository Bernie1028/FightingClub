import type * as THREE from 'three';
import type { ActionId } from '../../engine/types';
import type { Pose } from '../anim/pose';
import type { BoneName } from './skeleton';

/** Everything a model needs to draw one rendered frame. */
export interface ModelFrame {
  /** IK pose, used by the procedural model. */
  pose: Pose;
  /** Current engine action and the clip-relevant ids, used by .glb models. */
  action: ActionId;
  actionSerial: number;
  moveId: string | null;
  /** Animation named in moveTuning.ts; a thrown fighter gets '<anim>_victim'. */
  animId: string | null;
  /** Seconds since the action began. */
  actionTime: number;
  deltaSeconds: number;
  /** World height of the floor, for cloth and hair collisions. */
  floorY: number;
}

/**
 * Swap point for character art: ProceduralFighter implements it with generated meshes and
 * GltfFighter with an external .glb. FighterView does not care which one it drives.
 */
export interface FighterModel {
  /** Placed at the fighter's feet, +Z forward. */
  readonly object: THREE.Object3D;
  /** Simulated parts that live in world space (hair, sash). */
  readonly worldObject: THREE.Object3D;
  update(frame: ModelFrame): void;
  getBoneWorldPosition(bone: BoneName, target: THREE.Vector3): THREE.Vector3;
  /** Brief white/colour flash, 0..1. */
  setFlash(color: THREE.ColorRepresentation, amount: number): void;
  /** Clearcoat and sheen on or off, following the quality setting. */
  setLayeredMaterials?(enabled: boolean): void;
  /** Teleport: forget simulated motion. */
  resetDynamics(): void;
  dispose(): void;
}
