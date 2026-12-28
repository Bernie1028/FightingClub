/** Capsules round the body that hair and cloth slide over. */
import * as THREE from 'three';
import type { Capsule } from './dynamics';
import type { BoneName } from './skeleton';

const SKULL_TOP = new THREE.Vector3(0, 0.09, -0.01);

const LIMBS: readonly { from: BoneName; to: BoneName; radius: number }[] = [
  { from: 'thighL', to: 'shinL', radius: 0.115 },
  { from: 'thighR', to: 'shinR', radius: 0.115 },
  { from: 'shinL', to: 'footL', radius: 0.085 },
  { from: 'shinR', to: 'footR', radius: 0.085 },
  { from: 'chest', to: 'neck', radius: 0.125 },
];

export class BodyColliders {
  readonly capsules: readonly Capsule[] = [...LIMBS.map(({ radius }) => radius), 0.095].map((radius) => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), radius }));

  update(matrixOf: (bone: BoneName) => THREE.Matrix4): void {
    LIMBS.forEach(({ from, to }, i) => {
      this.capsules[i]!.a.setFromMatrixPosition(matrixOf(from));
      this.capsules[i]!.b.setFromMatrixPosition(matrixOf(to));
    });
    const skull = this.capsules[LIMBS.length]!;
    skull.a.setFromMatrixPosition(matrixOf('neck'));
    skull.b.copy(SKULL_TOP).applyMatrix4(matrixOf('head'));
  }
}
