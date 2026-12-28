/** Everything worn on the hands, forearms, shins and feet. */
import * as THREE from 'three';
import { leatherGrain } from '../surfaceMaps';
import { armRings, jointWeights, legRings } from './bodyProfiles';
import { type MaterialKit, SKIN_ROUGHNESS } from './characterMaterials';
import { loft, type Ring } from './loft';
import type { Appearance } from './outfits';
import type { PartAssembler } from './PartAssembler';
import { BODY } from './skeleton';

type Side = 'L' | 'R';

/** A sleeve around one limb, `range` metres away from its joint. */
function limbGeometry(look: Appearance, side: Side, kind: 'arm' | 'leg', range: [number, number], thickness: number): THREE.BufferGeometry {
  const sign = side === 'L' ? 1 : -1;
  const isArm = kind === 'arm';
  const rings = isArm ? armRings(look.bulk) : legRings(look.bulk);
  const topY = isArm ? BODY.shoulderY : BODY.hipJointY;
  const weights = isArm
    ? jointWeights(`upperArm${side}`, `foreArm${side}`, BODY.shoulderY - BODY.upperArm)
    : jointWeights(`thigh${side}`, `shin${side}`, BODY.hipJointY - BODY.thigh, 0.055);
  const geometry = loft(rings, {
    weights,
    thickness,
    segments: 28,
    rows: 16,
    range: [topY - range[1], topY - range[0]],
  });
  geometry.translate(sign * (isArm ? look.shoulderX : BODY.hipJointX), 0, 0);
  return geometry;
}

/** Gloves, cuffs, boots and laces. */
export function buildLimbGear(look: Appearance, kit: MaterialKit, parts: PartAssembler): void {
  const { gloves, boots, face, grip } = look;
  const leather = (color: string, params: THREE.MeshPhysicalMaterialParameters = {}): THREE.MeshPhysicalMaterial =>
    kit.create({ color, roughness: 1, clearcoat: 0.22, clearcoatRoughness: 0.42, ...kit.detail('leather', () => leatherGrain([3, 3]), 0.7), ...params });
  const cuff = leather(gloves.cuff, gloves.plated ? { metalness: 0.35 } : {});
  const trim = leather(gloves.cuffTrim, { clearcoat: 0 });
  const glove = leather(gloves.hand);
  const skin = kit.create({ color: face.skin, roughness: SKIN_ROUGHNESS }, 'skin');
  const shaft = leather(boots.shaft);
  const bootTrim = leather(boots.trim, { clearcoat: 0 });
  const sole = kit.create({ color: boots.sole, roughness: 0.88 });
  const silver = kit.create({ color: '#c3cddd', roughness: 0.2, metalness: 1 });
  const add = (side: Side, kind: 'arm' | 'leg', material: THREE.Material, range: [number, number], thickness: number): void =>
    parts.deforming(limbGeometry(look, side, kind, range, thickness), material);
  const [cuffFrom, cuffTo] = gloves.cuffRange;
  for (const side of ['L', 'R'] as const) {
    const sign = side === 'L' ? 1 : -1;
    add(side, 'arm', cuff, [cuffFrom, cuffTo], 0.008);
    add(side, 'arm', trim, [cuffTo - 0.025, cuffTo], 0.0125);
    if (gloves.plated) {
      add(side, 'arm', trim, [cuffFrom, cuffFrom + 0.02], 0.0125);
      const plate = parts.rigid(`foreArm${side}`, new THREE.CapsuleGeometry(0.02, 0.12, 6, 12), cuff);
      plate.position.set(sign * 0.028, -0.12, 0.004);
      plate.scale.set(0.7, 1, 1.35);
      const edge = parts.rigid(`foreArm${side}`, new THREE.TorusGeometry(0.03, 0.0035, 6, 20, Math.PI), silver);
      edge.position.set(sign * 0.03, -0.045, 0.004);
      edge.rotation.y = Math.PI / 2;
    }
    buildHand(parts, side, sign, glove, skin, grip);
    add(side, 'leg', shaft, [boots.shaftFrom, 0.84], 0.013);
    add(side, 'leg', bootTrim, [boots.shaftFrom - 0.004, boots.shaftFrom + 0.022], 0.018);
    buildFoot(parts, side, shaft, bootTrim, sole);
    if (boots.laces) buildLaces(parts, side, bootTrim);
  }
}

function buildHand(parts: PartAssembler, side: Side, sign: number, glove: THREE.Material, skin: THREE.Material, grip: number): void {
  const palm = parts.rigid(`hand${side}`, new THREE.CapsuleGeometry(0.026, 0.034, 6, 14), glove);
  palm.position.set(0, -0.04, 0);
  palm.scale.set(0.62, 1, 1.28);
  for (let i = 0; i < 4; i++) {
    const z = 0.027 - i * 0.0175;
    const length = [0.032, 0.036, 0.034, 0.026][i]!;
    const finger = new THREE.Group();
    finger.position.set(0, -0.072 + Math.abs(i - 1.3) * 0.003, z);
    // Fingers curl toward the palm side (body side of the hanging arm).
    finger.rotation.z = -sign * (0.12 + grip * 1.35);
    parts.holder(`hand${side}`).add(finger);
    const near = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, length, 4, 10), glove);
    near.position.y = -length / 2;
    const bend = new THREE.Group();
    bend.position.y = -length - 0.004;
    bend.rotation.z = -sign * (0.18 + grip * 1.5);
    const far = new THREE.Mesh(new THREE.CapsuleGeometry(0.0075, length * 0.85, 4, 10), skin);
    far.position.y = -length * 0.45;
    bend.add(far);
    finger.add(near, bend);
  }
  const thumb = parts.rigid(`hand${side}`, new THREE.CapsuleGeometry(0.0095, 0.036, 4, 10), skin);
  thumb.position.set(-sign * (0.008 + grip * 0.012), -0.045 - grip * 0.012, 0.036);
  thumb.rotation.set(-0.55 + grip * 0.5, 0, -sign * grip * 0.8);
}

function buildFoot(parts: PartAssembler, side: Side, upper: THREE.Material, trim: THREE.Material, soleMaterial: THREE.Material): void {
  // Lofted along Y, then laid down so the foot runs from heel (-z) to toe (+z).
  const rings: Ring[] = [
    { y: -0.075, rx: 0.012, front: 0.012, back: 0.02 },
    { y: -0.062, rx: 0.034, front: 0.05, back: 0.03 },
    { y: -0.02, rx: 0.041, front: 0.082, back: 0.034 },
    { y: 0.03, rx: 0.042, front: 0.074, back: 0.034 },
    { y: 0.09, rx: 0.046, front: 0.034, back: 0.034 },
    { y: 0.14, rx: 0.045, front: 0.016, back: 0.034 },
    { y: 0.175, rx: 0.03, front: 0.004, back: 0.033 },
    { y: 0.186, rx: 0.008, front: -0.006, back: 0.03 },
  ];
  const foot = loft(rings, { segments: 26, rows: 30 });
  foot.rotateX(Math.PI / 2);
  foot.scale(1, -1, 1);
  flipWinding(foot);
  foot.translate(0, -0.034, 0);
  parts.rigid(`foot${side}`, foot, upper);
  const sole = loft(
    rings.map((r) => ({ ...r, front: 0.004, back: 0.036, rx: r.rx + 0.003 })),
    { segments: 26, rows: 24 },
  );
  sole.rotateX(Math.PI / 2);
  sole.scale(1, -1, 1);
  flipWinding(sole);
  sole.translate(0, -0.034, 0.001);
  parts.rigid(`foot${side}`, sole, soleMaterial);
  const strap = parts.rigid(`foot${side}`, new THREE.TorusGeometry(0.043, 0.006, 8, 24), trim);
  strap.position.set(0, -0.006, 0.05);
  strap.rotation.x = 0.5;
  strap.scale.set(1, 0.9, 1);
}

function buildLaces(parts: PartAssembler, side: Side, material: THREE.Material): void {
  for (let i = 0; i < 6; i++) {
    const lace = parts.rigid(`shin${side}`, new THREE.CapsuleGeometry(0.0035, 0.034, 3, 6), material);
    lace.position.set(0, -0.18 - i * 0.036, 0.062 - i * 0.0035);
    lace.rotation.z = Math.PI / 2 + (i % 2 ? 0.3 : -0.3);
  }
}

/** Mirroring a geometry reverses its triangles; restore outward faces and normals. */
function flipWinding(geometry: THREE.BufferGeometry): void {
  const index = geometry.getIndex()!;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    index.setX(i, index.getX(i + 1));
    index.setX(i + 1, a);
  }
  geometry.computeVertexNormals();
}
