import * as THREE from 'three';
import { LANTERN_COLOR } from '../lightPalette';
import * as maps from '../surfaceMaps';
import * as tex from '../textures';

export function createStageMaterials() {
  const planks = maps.deckPlanks([2, 2]);
  const tiles = maps.stoneTiles([14, 14]);
  const grain = maps.woodGrain();
  const puddles = maps.puddleMap();
  const relief = (x: number): THREE.Vector2 => new THREE.Vector2(x, x);
  return {
    // Rain-soaked hinoki: water film as clearcoat, thickest in the puddles.
    deck: new THREE.MeshPhysicalMaterial({
      map: planks.map,
      normalMap: planks.normalMap,
      normalScale: relief(0.9),
      roughnessMap: puddles,
      roughness: 1,
      clearcoat: 0.85,
      clearcoatMap: puddles,
      clearcoatRoughness: 0.55,
      clearcoatRoughnessMap: puddles,
    }),
    wood: new THREE.MeshStandardMaterial({ ...grain, normalScale: relief(0.7), roughness: 0.95 }),
    darkWood: new THREE.MeshStandardMaterial({ ...grain, normalScale: relief(0.7), color: '#8a746a' }),
    brass: new THREE.MeshStandardMaterial({ color: '#c0954a', roughness: 0.27, metalness: 1 }),
    stone: new THREE.MeshStandardMaterial({ ...maps.roughStone(), normalScale: relief(0.9) }),
    courtyard: new THREE.MeshStandardMaterial({ ...tiles, normalScale: relief(0.9) }),
    roof: new THREE.MeshStandardMaterial({ ...maps.roofTiles(), normalScale: relief(0.9), side: THREE.DoubleSide }),
    plaster: new THREE.MeshStandardMaterial({ color: '#8d857a', roughness: 0.9 }),
    lattice: new THREE.MeshStandardMaterial({ map: tex.latticeWall([1, 1], false), roughness: 0.8 }),
    litLattice: new THREE.MeshStandardMaterial({
      map: tex.latticeWall([1, 1], true),
      emissiveMap: tex.latticeWall([1, 1], true),
      emissive: '#ff8a48',
      emissiveIntensity: 0.5,
      roughness: 0.7,
    }),
    paper: new THREE.MeshStandardMaterial({
      map: tex.lanternPaper(),
      emissiveMap: tex.lanternPaper(),
      emissive: new THREE.Color(LANTERN_COLOR).lerp(new THREE.Color('#ffffff'), 0.25),
      emissiveIntensity: 2.3,
      roughness: 0.8,
    }),
    lanternFlame: new THREE.MeshStandardMaterial({ color: '#ffcf8a', emissive: '#ffac52', emissiveIntensity: 3 }),
    blackTrim: new THREE.MeshStandardMaterial({ color: '#16110f', roughness: 0.45 }),
    tassel: new THREE.MeshStandardMaterial({ color: '#a3150c', roughness: 0.8 }),
    bark: new THREE.MeshStandardMaterial({ map: grain.map, normalMap: grain.normalMap, normalScale: relief(1.6), color: '#7a6a66', roughness: 0.95 }),
    blossom: new THREE.MeshStandardMaterial({ map: tex.blossomCluster(), alphaTest: 0.45, side: THREE.DoubleSide, color: '#d9a2b8', emissive: '#3a1a2c', emissiveIntensity: 0.45, roughness: 1 }),
    pine: new THREE.MeshStandardMaterial({ color: '#16262a', roughness: 1 }),
  };
}

export type StageMaterials = ReturnType<typeof createStageMaterials>;

/** Every texture used by a material, whatever slot it sits in. */
export function texturesOf(material: THREE.Material): THREE.Texture[] {
  return Object.values(material).filter((value): value is THREE.Texture => value instanceof THREE.Texture);
}
