/** Character shading on top of three's PBR materials: skin scattering, hair highlights, rim light. */
import * as THREE from 'three';
import type { SurfaceMaps } from '../surfaceMaps';

export const SKIN_ROUGHNESS = 0.5;

export type ShadingKind = 'skin' | 'hair' | 'plain' | 'dyed';

export interface ShadingUniforms {
  rimColor: { value: THREE.Color };
  rimStrength: { value: number };
  flashColor: { value: THREE.Color };
  flashAmount: { value: number };
  /** Turns the hue of painted clothes for second-player colours, in radians. */
  hueShift: { value: number };
}

export function createShadingUniforms(rim: string): ShadingUniforms {
  return {
    rimColor: { value: new THREE.Color(rim) },
    rimStrength: { value: 0.55 },
    flashColor: { value: new THREE.Color('#ffffff') },
    flashAmount: { value: 0 },
    hueShift: { value: 0 },
  };
}

/** Light bleeding through the skin where the moonlight falls off. */
const SKIN = `
  #if NUM_DIR_LIGHTS > 0
    float bleed = dot(normal, directionalLights[0].direction);
    bleed = smoothstep(-0.4, 0.05, bleed) * (1.0 - smoothstep(0.05, 0.6, bleed));
    outgoingLight += diffuseColor.rgb * directionalLights[0].color * vec3(0.2, 0.045, 0.02) * bleed * RECIPROCAL_PI;
  #endif`;

/** Two shifted highlights across the strands, as on real hair. */
const HAIR = `
  #if NUM_DIR_LIGHTS > 0
    vec3 strand = dFdy(vViewPosition) * dFdx(vMapUv.x) - dFdx(vViewPosition) * dFdy(vMapUv.x);
    // Facet derivatives are flat per triangle; the smooth normal evens them out.
    strand -= normal * dot(strand, normal);
    float strandLength = length(strand);
    if (strandLength > 1e-9) {
      strand /= strandLength;
      float jitter = (dot(diffuseColor.rgb, vec3(0.33)) - 0.15) * 0.5;
      vec3 toEye = normalize(vViewPosition);
      for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
        vec3 light = directionalLights[i].direction;
        vec3 halfway = normalize(light + toEye);
        float facing = smoothstep(-0.25, 0.45, dot(normal, light));
        float first = dot(normalize(strand + normal * (0.08 + jitter)), halfway);
        float second = dot(normalize(strand - normal * (0.14 - jitter)), halfway);
        float shine = pow(max(0.0, 1.0 - first * first), 60.0);
        float glow = pow(max(0.0, 1.0 - second * second), 14.0);
        outgoingLight += directionalLights[i].color * facing * (shine * 0.03 + glow * diffuseColor.rgb * 0.34);
      }
    }
  #endif`;

/** Every lock has two edges, so a full rim would outline each one. */
const HAIR_RIM = 0.3;

const RIM = `
  float rim = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 3.4);
  // Stronger on upward and outward edges, where sky light would catch.
  rim *= 0.45 + 0.75 * smoothstep(-0.3, 0.8, normal.y + abs(normal.x) * 0.4);
  outgoingLight += rimColor * rim * rimStrength * RIM_SHARE;
  outgoingLight = mix(outgoingLight, flashColor, flashAmount);`;

/** Rotation about the grey axis: whites and blacks stay as they are. */
const DYE = `
  vec3 grey = vec3(0.57735);
  diffuseColor.rgb = max(vec3(0.0), diffuseColor.rgb * cos(hueShift) + cross(grey, diffuseColor.rgb) * sin(hueShift) + grey * dot(grey, diffuseColor.rgb) * (1.0 - cos(hueShift)));`;

function addShading<T extends THREE.MeshStandardMaterial>(material: T, uniforms: ShadingUniforms, kind: ShadingKind): T {
  const extra = kind === 'skin' ? SKIN : kind === 'hair' ? HAIR : '';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 rimColor; uniform float rimStrength; uniform vec3 flashColor; uniform float flashAmount; uniform float hueShift;')
      .replace('#include <map_fragment>', `#include <map_fragment>${kind === 'dyed' ? DYE : ''}`)
      .replace('#include <opaque_fragment>', `${extra}${RIM.replace('RIM_SHARE', kind === 'hair' ? HAIR_RIM.toFixed(2) : '1.0')}\n#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `character-${kind}`;
  return material;
}

/** Creates, tracks and frees the GPU resources of one character. */
export class MaterialKit {
  readonly uniforms: ShadingUniforms;
  private readonly owned = new Set<{ dispose(): void }>();
  private readonly layered: { material: THREE.MeshPhysicalMaterial; clearcoat: number; sheen: number }[] = [];
  private readonly details = new Map<string, SurfaceMaps>();

  constructor(rim: string) {
    this.uniforms = createShadingUniforms(rim);
  }

  own<T extends { dispose(): void }>(item: T): T {
    this.owned.add(item);
    return item;
  }

  create(params: THREE.MeshPhysicalMaterialParameters, kind: ShadingKind = 'plain'): THREE.MeshPhysicalMaterial {
    const material = this.own(addShading(new THREE.MeshPhysicalMaterial(params), this.uniforms, kind));
    if (material.map) this.own(material.map);
    this.trackLayers(material);
    return material;
  }

  /** Takes over a material from a loaded file, with its textures. */
  adopt(material: THREE.MeshStandardMaterial, kind: ShadingKind): void {
    this.own(addShading(material, this.uniforms, kind));
    for (const value of Object.values(material)) if (value instanceof THREE.Texture) this.own(value);
    if (material instanceof THREE.MeshPhysicalMaterial) this.trackLayers(material);
  }

  private trackLayers(material: THREE.MeshPhysicalMaterial): void {
    if (material.clearcoat > 0 || material.sheen > 0) this.layered.push({ material, clearcoat: material.clearcoat, sheen: material.sheen });
  }

  /** Fabric or leather relief, shared by every part that asks for the same key. */
  detail(key: string, create: () => SurfaceMaps, strength = 0.6): Pick<THREE.MeshStandardMaterialParameters, 'normalMap' | 'roughnessMap' | 'normalScale'> {
    let maps = this.details.get(key);
    if (!maps) {
      maps = create();
      this.details.set(key, maps);
      for (const texture of Object.values(maps) as THREE.Texture[]) this.own(texture);
    }
    return { normalMap: maps.normalMap, roughnessMap: maps.roughnessMap, normalScale: new THREE.Vector2(strength, strength) };
  }

  /** Clearcoat and sheen are the expensive lobes, so low quality drops them. */
  setLayered(enabled: boolean): void {
    for (const { material, clearcoat, sheen } of this.layered) {
      material.clearcoat = enabled ? clearcoat : 0;
      material.sheen = enabled ? sheen : 0;
      material.needsUpdate = true;
    }
  }

  setFlash(color: THREE.ColorRepresentation, amount: number): void {
    this.uniforms.flashColor.value.set(color);
    this.uniforms.flashAmount.value = amount;
  }

  dispose(): void {
    for (const item of this.owned) item.dispose();
    this.owned.clear();
  }
}
