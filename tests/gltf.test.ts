import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, test } from 'vitest';
import { NEUTRAL_FRAME } from './modelFrame';
import { GltfFighter, pickClip } from '../src/rendering/models/GltfFighter';

const turn = (name: string, to: number): THREE.AnimationClip =>
  new THREE.AnimationClip(name, 1, [new THREE.NumberKeyframeTrack('body.position[x]', [0, 1], [to, to])]);

function createFighter(): { fighter: GltfFighter; body: THREE.Mesh } {
  const body = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshStandardMaterial({ emissive: '#ff0000' }));
  body.name = 'body';
  const scene = new THREE.Group().add(body);
  const gltf = { scene, animations: [turn('Idle', 1), turn('Strike', 2), turn('AO_P', 3)] } as unknown as GLTF;
  return { fighter: new GltfFighter(gltf, 1.6), body };
}

describe('GltfFighter', () => {
  test('prefers the most specific clip and falls back to idle', () => {
    expect(pickClip(['Idle', 'Strike', 'AO_P'], ['AO_P', 'chopL', 'STRIKE'])).toBe('AO_P');
    expect(pickClip(['Idle', 'Strike'], ['AO_P', 'chopL', 'STRIKE'])).toBe('Strike');
    expect(pickClip(['Idle'], [null, null, 'KNOCKDOWN'])).toBe('Idle');
    expect(pickClip([], [null])).toBeNull();
  });

  test('scales to the character height and finishes crossfading into a new clip', () => {
    const { fighter, body } = createFighter();
    expect(new THREE.Box3().setFromObject(fighter.object).getSize(new THREE.Vector3()).y).toBeCloseTo(1.6);
    for (let i = 0; i < 10; i++) fighter.update({ ...NEUTRAL_FRAME, actionTime: i / 60 });
    expect(body.position.x).toBeCloseTo(1);
    for (let i = 0; i < 20; i++) fighter.update({ ...NEUTRAL_FRAME, action: 'STRIKE', moveId: 'AO_P', actionSerial: 1, actionTime: i / 60 });
    expect(body.position.x).toBeCloseTo(3);
  });

  test('a hit flash gives the original glow back', () => {
    const { fighter, body } = createFighter();
    const material = body.material as THREE.MeshStandardMaterial;
    fighter.setFlash('#ffffff', 0.5);
    expect(material.emissive.getHexString()).toBe('ffffff');
    fighter.setFlash('#ffffff', 0);
    expect(material.emissive.getHexString()).toBe('ff0000');
  });
});
