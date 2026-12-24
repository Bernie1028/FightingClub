import * as THREE from 'three';
import * as tex from '../textures';

export function createStageMaterials(lanternColor: string) {
  const planks = tex.woodPlanks([2, 2]);
  const tiles = tex.stoneTiles([14, 14]);
  const grain = tex.woodGrain();
  const stone = tex.roughStone();
  return {
    deck: new THREE.MeshStandardMaterial({ map: planks.map, bumpMap: planks.bumpMap, bumpScale: 1.1, roughness: 0.62, metalness: 0 }),
    wood: new THREE.MeshStandardMaterial({ map: grain, roughness: 0.6 }),
    darkWood: new THREE.MeshStandardMaterial({ map: grain, color: '#8a746a', roughness: 0.75 }),
    brass: new THREE.MeshStandardMaterial({ color: '#b08a3e', roughness: 0.32, metalness: 0.9 }),
    stone: new THREE.MeshStandardMaterial({ map: stone, bumpMap: stone, bumpScale: 1.5, roughness: 0.9 }),
    courtyard: new THREE.MeshStandardMaterial({ map: tiles.map, bumpMap: tiles.bumpMap, bumpScale: 1.6, roughness: 0.62 }),
    roof: new THREE.MeshStandardMaterial({ map: tex.roofTiles([1, 1]), roughness: 0.55, side: THREE.DoubleSide }),
    plaster: new THREE.MeshStandardMaterial({ color: '#a39a8b', roughness: 0.9 }),
    lattice: new THREE.MeshStandardMaterial({ map: tex.latticeWall([1, 1], false), roughness: 0.8 }),
    litLattice: new THREE.MeshStandardMaterial({
      map: tex.latticeWall([1, 1], true),
      emissiveMap: tex.latticeWall([1, 1], true),
      emissive: '#ff9a50',
      emissiveIntensity: 0.55,
      roughness: 0.8,
    }),
    paper: new THREE.MeshStandardMaterial({
      map: tex.lanternPaper(),
      emissiveMap: tex.lanternPaper(),
      emissive: new THREE.Color(lanternColor).lerp(new THREE.Color('#ffffff'), 0.25),
      emissiveIntensity: 1.9,
      roughness: 0.8,
    }),
    lanternFlame: new THREE.MeshStandardMaterial({ color: '#ffcf8a', emissive: '#ffb45e', emissiveIntensity: 2.6 }),
    blackTrim: new THREE.MeshStandardMaterial({ color: '#16110f', roughness: 0.6 }),
    tassel: new THREE.MeshStandardMaterial({ color: '#a3150c', roughness: 0.8 }),
    bark: new THREE.MeshStandardMaterial({ color: '#33241f', roughness: 0.95 }),
    blossom: new THREE.MeshStandardMaterial({ map: tex.blossomCluster(), alphaTest: 0.45, side: THREE.DoubleSide, color: '#d9a2b8', emissive: '#3a1a2c', emissiveIntensity: 0.5, roughness: 1 }),
    pine: new THREE.MeshStandardMaterial({ color: '#16262a', roughness: 1 }),
  };
}

export type StageMaterials = ReturnType<typeof createStageMaterials>;
