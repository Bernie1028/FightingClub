import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { FighterModel } from './FighterModel';
import { GltfFighter } from './GltfFighter';
import { appearanceFor } from './outfits';
import { ProceduralFighter } from './ProceduralFighter';
import { RiggedFighter } from './RiggedFighter';

/** Character files under public/. Remove an entry to go back to the generated character. */
export const MODEL_FILES: Readonly<Record<string, string>> = {
  ao_kannazuki: 'models/ao_kannazuki.glb',
  scarlett_walker: 'models/scarlett_walker.glb',
};

export async function loadFighterModel(charId: string, isAlternate = false): Promise<FighterModel> {
  const look = appearanceFor(charId, isAlternate);
  const file = MODEL_FILES[charId];
  if (!file) return new ProceduralFighter(look);
  try {
    const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}${file}`);
    // Files with their own clips play them; bare rigs are driven by the game's poses.
    return gltf.animations.length > 0 ? new GltfFighter(gltf, look.heightCm / 100) : new RiggedFighter(gltf.scene, look);
  } catch (error) {
    console.warn(`Could not load ${file}; using the procedural model instead.`, error);
    return new ProceduralFighter(look);
  }
}
