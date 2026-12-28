/** Puts the head together: face, ears, hair cap, bangs and jewellery. */
import * as THREE from 'three';
import { hairStrands } from '../surfaceMaps';
import { type MaterialKit, SKIN_ROUGHNESS } from './characterMaterials';
import { fringeGeometry, hairCapGeometry } from './hair';
import { EAR_POSITION, faceRoughness, faceTexture, headGeometry, TAIL_ANCHOR } from './headParts';
import type { Appearance } from './outfits';
import type { PartAssembler } from './PartAssembler';

const vec = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

export const hairMaterial = (look: Appearance, kit: MaterialKit): THREE.MeshPhysicalMaterial => {
  const { base, light, dark } = look.hair;
  const maps = hairStrands(base, light, dark);
  kit.own(maps.normalMap);
  kit.own(maps.roughnessMap);
  return kit.create({ ...maps, roughness: 0.95, normalScale: new THREE.Vector2(0.5, 0.5), side: THREE.DoubleSide }, 'hair');
};

/** Head, face, ears, static hair and jewellery. */
export function buildHead(look: Appearance, kit: MaterialKit, parts: PartAssembler, hairSurface: THREE.Material): void {
  const { face, hair, earrings, hairpins } = look;
  const faceMap = faceTexture(face);
  // A little self-illumination keeps the features readable in the night scene.
  const skin = kit.create(
    { map: faceMap, emissiveMap: faceMap, emissive: '#ffffff', emissiveIntensity: 0.16, roughness: SKIN_ROUGHNESS, roughnessMap: kit.own(faceRoughness()) },
    'skin',
  );
  parts.rigid('head', headGeometry(), skin);
  const ear = kit.create({ color: face.skin, roughness: SKIN_ROUGHNESS }, 'skin');
  parts.rigid('head', hairCapGeometry(), hairSurface);
  parts.rigid('head', fringeGeometry(hair.style), hairSurface);
  const gold = kit.create({ color: '#e8b64c', roughness: 0.22, metalness: 1 });
  const silver = kit.create({ color: '#cfd8e6', roughness: 0.22, metalness: 0.95 });
  for (const s of [-1, 1]) {
    const lobe = parts.rigid('head', new THREE.SphereGeometry(0.018, 14, 10), ear);
    lobe.position.copy(EAR_POSITION).setX(s * EAR_POSITION.x);
    lobe.scale.set(0.4, 1.15, 0.75);
    if (earrings) {
      const ring = parts.rigid('head', new THREE.TorusGeometry(0.014, 0.002, 8, 24), gold);
      ring.position.set(s * 0.077, 0.044, -0.002);
      ring.rotation.y = Math.PI / 2;
    }
    if (hairpins) {
      const pin = parts.rigid('head', new THREE.CylinderGeometry(0.0022, 0.0022, 0.17, 8), silver);
      pin.position.set(0, 0.215, -0.05);
      pin.rotation.z = s * 1.15;
      const tip = parts.rigid('head', new THREE.OctahedronGeometry(0.0095), silver);
      tip.position.set(s * 0.078, 0.25, -0.05);
      tip.scale.set(1.5, 0.8, 0.8);
    }
  }
  const bun = parts.rigid('head', new THREE.SphereGeometry(0.036, 20, 16), hairSurface);
  bun.position.copy(TAIL_ANCHOR).add(vec(0, -0.006, 0.004));
  bun.scale.setScalar(hairpins ? 0.9 : 0.72);
  const tie = parts.rigid('head', new THREE.TorusGeometry(0.02, 0.0065, 10, 24), kit.create({ color: look.ribbon ?? '#2a1a12', roughness: 0.6 }));
  tie.position.copy(TAIL_ANCHOR).add(vec(0, 0.002, -0.026));
  tie.rotation.x = 0.5;
}
