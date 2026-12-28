/** Checks the shipped character files against the game's solver, using their real skeletons. */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { STANCE_BOXER, STANCE_NINJA } from '../src/rendering/anim/basePoses';
import { collectChains } from '../src/rendering/models/boneChains';
import { MODEL_FILES } from '../src/rendering/models/modelRegistry';
import { appearanceFor } from '../src/rendering/models/outfits';
import { RiggedFighter } from '../src/rendering/models/RiggedFighter';
import { RigBinding } from '../src/rendering/models/rigBinding';
import { BODY, createJointSet, solvePose } from '../src/rendering/models/skeleton';
import { NEUTRAL_FRAME } from './modelFrame';

interface GltfNode {
  name: string;
  children?: number[];
  translation?: [number, number, number];
  rotation?: [number, number, number, number];
  mesh?: number;
}
interface GltfJson {
  nodes: GltfNode[];
  skins: { joints: number[] }[];
  materials: { name: string; extras?: { kind?: string } }[];
  scenes: { nodes: number[] }[];
}

const GLB_JSON_START = 20;

function readGltf(charId: string): GltfJson {
  const file = readFileSync(new URL(`../public/${MODEL_FILES[charId]}`, import.meta.url));
  return JSON.parse(file.toString('utf8', GLB_JSON_START, GLB_JSON_START + file.readUInt32LE(12))) as GltfJson;
}

function skeletonOf(charId: string): THREE.Object3D {
  const { nodes, skins, scenes } = readGltf(charId);
  const joints = new Set(skins.flatMap((skin) => skin.joints));
  const build = (index: number): THREE.Object3D => {
    const node = nodes[index]!;
    const object = joints.has(index) ? new THREE.Bone() : new THREE.Object3D();
    object.name = node.name;
    object.position.fromArray(node.translation ?? [0, 0, 0]);
    object.quaternion.fromArray(node.rotation ?? [0, 0, 0, 1]);
    object.add(...(node.children ?? []).map(build));
    return object;
  };
  return new THREE.Group().add(...scenes[0]!.nodes.map(build));
}

const CASES = [
  ['ao_kannazuki', 1.62, STANCE_NINJA],
  ['scarlett_walker', 1.73, STANCE_BOXER],
] as const;

describe.each(CASES)('model file of %s', (charId, height, stance) => {
  const scale = BODY.referenceHeight / height;

  it('tags every material so the game knows how to shade it', () => {
    for (const { name, extras } of readGltf(charId).materials) expect(['skin', 'hair', 'cloth', 'gear', 'face'], name).toContain(extras?.kind);
  });

  it('faces +Z with the left side on +X', () => {
    const rig = new RigBinding(skeletonOf(charId), scale);
    expect(rig.bindOf('LeftArm').position.x).toBeGreaterThan(0.08);
    expect(rig.bindOf('RightArm').position.x).toBeLessThan(-0.08);
    expect(rig.bindOf('LeftToeBase').position.z).toBeGreaterThan(rig.bindOf('LeftFoot').position.z);
  });

  it('puts every joint where the solver wants it', () => {
    const rig = new RigBinding(skeletonOf(charId), scale);
    rig.flatten();
    const joints = createJointSet();
    solvePose(stance, rig.metrics, joints);
    rig.apply(joints);
    for (const [name, bone] of Object.entries(rig.bones)) {
      const goal = joints[name as keyof typeof joints].position.clone().divideScalar(scale);
      expect(bone.position.distanceTo(goal), name).toBeLessThan(1e-4);
      expect(bone.quaternion.length(), name).toBeCloseTo(1, 4);
    }
  });

  it('keeps bone lengths when the pose changes', () => {
    const rig = new RigBinding(skeletonOf(charId), scale);
    const forearm = rig.bindOf('LeftForeArm').position.distanceTo(rig.bindOf('LeftHand').position);
    rig.flatten();
    const joints = createJointSet();
    solvePose(stance, rig.metrics, joints);
    rig.apply(joints);
    expect(rig.bones.foreArmL.position.distanceTo(rig.bones.handL.position)).toBeCloseTo(forearm, 3);
  });

  it('closes the hand further for a stronger grip', () => {
    const reach = (grip: number): number => {
      const model = skeletonOf(charId);
      new RigBinding(model, scale).curlFingers(grip);
      model.updateMatrixWorld(true);
      const at = (name: string): THREE.Vector3 => model.getObjectByName(name)!.getWorldPosition(new THREE.Vector3());
      return at('LeftHand').distanceTo(at('LeftHandMiddle3'));
    };
    expect(reach(1)).toBeLessThan(reach(0));
  });

  it('finds the ponytail and lets it swing without breaking', () => {
    const model = skeletonOf(charId);
    const chains = collectChains(model, new RigBinding(model, scale));
    expect(chains.map((chain) => chain.name)).toContain('HairTail');

    const fighter = new RiggedFighter(skeletonOf(charId), appearanceFor(charId));
    const tip = fighter.object.getObjectByName('HairTail_03')!;
    const step = (): void => fighter.update({ ...NEUTRAL_FRAME, pose: stance });
    for (let i = 0; i < 60; i++) step();
    const calm = tip.getWorldPosition(new THREE.Vector3());
    fighter.object.position.x += 0.5;
    step();
    // The root has moved by half a metre; the hair has to lag behind it.
    expect(tip.getWorldPosition(new THREE.Vector3()).x - calm.x).toBeLessThan(0.45);
    for (let i = 0; i < 240; i++) step();
    expect(tip.getWorldPosition(new THREE.Vector3()).x - calm.x).toBeCloseTo(0.5, 1);
    fighter.dispose();
  });
});

describe('second-player colours', () => {
  it.each(CASES)('%s turns the dyed clothes to another hue', (charId) => {
    expect(appearanceFor(charId).hueShift ?? 0).toBe(0);
    expect(Math.abs(appearanceFor(charId, true).hueShift ?? 0)).toBeGreaterThan(60);
  });
});

describe('RigBinding', () => {
  it('names the bone that a model lacks', () => {
    expect(() => new RigBinding(new THREE.Group(), 1)).toThrow(/no bone named Hips/);
  });
});
