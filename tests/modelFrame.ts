import type { Pose } from '../src/rendering/anim/pose';
import type { ModelFrame } from '../src/rendering/models/FighterModel';

/** .glb models ignore the IK pose, so an empty one is enough here. */
export const NEUTRAL_FRAME: ModelFrame = {
  pose: {} as Pose,
  action: 'IDLE',
  actionSerial: 0,
  moveId: null,
  animId: null,
  actionTime: 0,
  deltaSeconds: 1 / 60,
  floorY: 0,
};
