/** Renderer, lights, fog, environment map and post-processing. */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ResolutionGovernor } from '../core/ResolutionGovernor';
import type { StageJson } from '../engine/types';
import { MOONLIGHT_DIRECTION } from './stage/backdrop';

export type Quality = 'low' | 'high';

const SHADOW_RANGE = 6.5;
/** Upper bound on shaded pixels, so large high-DPI windows still reach 60 FPS. */
const PIXEL_BUDGET: Readonly<Record<Quality, number>> = { high: 2_100_000, low: 1_000_000 };

/** Subtle vignette, plus the red/white pulse used for big hits. */
const FINISH_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    flash: { value: new THREE.Color(0, 0, 0) },
    split: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform vec3 flash; uniform float split; varying vec2 vUv;
    void main() {
      vec2 d = vUv - 0.5;
      vec3 c = vec3(texture2D(tDiffuse, vUv + d * split).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - d * split).b);
      c *= 1.0 - smoothstep(0.35, 0.95, length(d)) * 0.6;
      gl_FragColor = vec4(c + flash, 1.0);
    }`,
};

export class SceneManager {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 420);
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly finish: ShaderPass;
  private readonly key: THREE.DirectionalLight;
  private readonly fill: THREE.DirectionalLight;
  private readonly keyOffset = MOONLIGHT_DIRECTION.clone().multiplyScalar(18);
  private quality: Quality = 'high';
  private readonly governor = new ResolutionGovernor();
  /** Called with the drawing-buffer height whenever it changes. */
  onResize: (pixelHeight: number) => void = () => {};
  private pulse = 0;
  private readonly pulseColor = new THREE.Color();

  constructor(private readonly container: HTMLElement, stage: StageJson) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    container.appendChild(this.renderer.domElement);

    const { lighting } = stage;
    this.scene.fog = new THREE.FogExp2(lighting.fogColor, 0.0125);
    this.scene.background = new THREE.Color(lighting.fogColor);
    this.key = new THREE.DirectionalLight(lighting.keyLightColor, lighting.keyLightIntensity * 1.9);
    this.key.castShadow = true;
    const shadow = this.key.shadow;
    shadow.mapSize.set(2048, 2048);
    shadow.bias = -0.0004;
    shadow.normalBias = 0.02;
    shadow.radius = 3;
    Object.assign(shadow.camera, { left: -SHADOW_RANGE, right: SHADOW_RANGE, top: SHADOW_RANGE, bottom: -SHADOW_RANGE, near: 1, far: 42 });
    // Camera-side fill keeps faces readable against the moonlight.
    this.fill = new THREE.DirectionalLight('#ffd9c2', 1.05);
    const sky = new THREE.HemisphereLight('#5f86bd', '#3a1d18', 0.95);
    this.scene.add(this.key, this.key.target, this.fill, this.fill.target, sky);
    this.scene.environment = this.buildEnvironment(lighting.keyLightColor, lighting.lanternAccentColor);
    this.scene.environmentIntensity = 0.55;

    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType }));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.55, 0.88);
    this.finish = new ShaderPass(FINISH_SHADER);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(this.finish);
    this.resize();
  }

  /** Tiny night scene baked into an environment map for wet wood, brass and leather. */
  private buildEnvironment(moon: string, lantern: string): THREE.Texture {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0d1626');
    const panel = (color: string, intensity: number, w: number, h: number, position: THREE.Vector3): void => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }),
      );
      m.position.copy(position);
      m.lookAt(0, 0, 0);
      scene.add(m);
    };
    panel(moon, 9, 5, 5, new THREE.Vector3(-6, 8, -9));
    panel('#5c7ba8', 1.2, 14, 7, new THREE.Vector3(0, 9, 6));
    panel(lantern, 5, 2, 3, new THREE.Vector3(-9, 1, 3));
    panel(lantern, 4, 2, 3, new THREE.Vector3(9, 1, -2));
    const generator = new THREE.PMREMGenerator(this.renderer);
    const { texture } = generator.fromScene(scene, 0.03);
    generator.dispose();
    return texture;
  }

  setQuality(quality: Quality): void {
    this.quality = quality;
    this.governor.reset();
    this.bloom.enabled = quality === 'high';
    this.renderer.shadowMap.enabled = quality === 'high';
    this.key.castShadow = quality === 'high';
    this.resize();
  }

  resize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const budget = Math.sqrt(PIXEL_BUDGET[this.quality] / (width * height));
    const ratio = Math.min(window.devicePixelRatio, this.quality === 'high' ? 1.5 : 1, budget) * this.governor.scale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.onResize(this.renderer.domElement.height);
  }

  /** Full-screen colour pulse with a touch of chromatic split. */
  flash(color: THREE.ColorRepresentation, amount: number): void {
    this.pulse = Math.max(this.pulse, amount);
    this.pulseColor.set(color);
  }

  render(focus: THREE.Vector3, delta: number): void {
    this.key.target.position.copy(focus);
    this.key.position.copy(focus).add(this.keyOffset);
    this.fill.target.position.copy(focus);
    this.fill.position.copy(this.camera.position).y += 1.6;
    this.pulse = Math.max(0, this.pulse - delta * 3.2);
    const uniforms = this.finish.uniforms as typeof FINISH_SHADER.uniforms;
    uniforms.flash.value.copy(this.pulseColor).multiplyScalar(this.pulse * 0.32);
    uniforms.split.value = this.pulse * 0.02;
    if (this.governor.sample(delta)) this.resize();
    this.composer.render(delta);
  }

  dispose(): void {
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
