/** Collects gloves, boots, jewellery and head parts, then bakes them into one skinned mesh per material. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BONES, type BoneName, boneIndex, type JointSet } from './skeleton';

interface SkinnedPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

const ATTRIBUTES = ['position', 'normal', 'uv', 'skinIndex', 'skinWeight'];

/** Move a rigid part into bind space and tie it to a single bone. */
function bake(source: THREE.BufferGeometry, matrix: THREE.Matrix4, bone: number): THREE.BufferGeometry {
  const geometry = source.clone().applyMatrix4(matrix);
  const count = geometry.getAttribute('position').count;
  if (!geometry.getIndex()) geometry.setIndex(Array.from({ length: count }, (_, i) => i));
  const skinIndex = new Uint16Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    skinIndex[i * 4] = bone;
    skinWeight[i * 4] = 1;
  }
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
  return geometry;
}

export class PartAssembler {
  private readonly holders: Record<BoneName, THREE.Group>;
  private readonly skinned: SkinnedPart[] = [];

  constructor(bind: JointSet) {
    this.holders = Object.fromEntries(
      BONES.map((name) => {
        const holder = new THREE.Group();
        holder.position.copy(bind[name].position);
        return [name, holder];
      }),
    ) as Record<BoneName, THREE.Group>;
  }

  /** A part that follows one bone; place the returned mesh in bone space. */
  rigid(bone: BoneName, geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    this.holders[bone].add(mesh);
    return mesh;
  }

  holder(bone: BoneName): THREE.Group {
    return this.holders[bone];
  }

  /** A part that already carries skin weights in bind space. */
  deforming(geometry: THREE.BufferGeometry, material: THREE.Material): void {
    this.skinned.push({ geometry, material });
  }

  build(): { geometry: THREE.BufferGeometry; material: THREE.Material }[] {
    const parts = [...this.skinned];
    for (const name of BONES) {
      const holder = this.holders[name];
      holder.updateMatrixWorld(true);
      holder.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        parts.push({ geometry: bake(node.geometry, node.matrixWorld, boneIndex(name)), material: node.material as THREE.Material });
        node.geometry.dispose();
      });
    }
    return [...new Set(parts.map((part) => part.material))].map((material) => {
      const geometries = parts.filter((part) => part.material === material).map((part) => part.geometry);
      for (const geometry of geometries) {
        for (const name of Object.keys(geometry.attributes)) if (!ATTRIBUTES.includes(name)) geometry.deleteAttribute(name);
      }
      const merged = mergeGeometries(geometries);
      if (!merged) throw new Error('Could not merge character parts');
      for (const geometry of geometries) geometry.dispose();
      return { geometry: merged, material };
    });
  }
}
