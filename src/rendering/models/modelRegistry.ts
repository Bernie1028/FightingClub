import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { FighterModel } from './FighterModel';
import { GltfFighter } from './GltfFighter';
import { appearanceFor } from './outfits';
import { ProceduralFighter } from './ProceduralFighter';

/**
 * Drop a file into public/models/ and list it here to replace the procedural character:
 *   ao_kannazuki: 'models/ao_kannazuki.glb'
 */
export const MODEL_FILES: Readonly<Record<string, string>> = {};

export async function loadFighterModel(charId: string, isAlternate = false): Promise<FighterModel> {
  const look = appearanceFor(charId, isAlternate);
  const file = MODEL_FILES[charId];
  if (!file) return new ProceduralFighter(look);
  try {
    const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}${file}`);
    return new GltfFighter(gltf, look.heightCm / 100);
  } catch (error) {
    console.warn(`Could not load ${file}; using the procedural model instead.`, error);
    return new ProceduralFighter(look);
  }
}
