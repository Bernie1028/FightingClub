/** HDR post-processing: bloom, tone mapping, colour grade, impact distortion and FXAA. */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { QualityProfile } from './quality';

const PULSE_DECAY = 3.2;
const SHOCK_SECONDS = 0.42;
/** Largest displacement of the picture, as a fraction of its height. */
const SHOCK_BEND = 0.028;
const BASE_EXPOSURE = 1.18;

/** Tone mapping, sRGB output and colour grade in one pass; the grade works on display colours. */
const GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    flash: { value: new THREE.Color(0, 0, 0) },
    split: { value: 0 },
    aspect: { value: 1 },
    shockCenter: { value: new THREE.Vector2(0.5, 0.5) },
    shockRadius: { value: 0 },
    shockPower: { value: 0 },
    toneMappingExposure: { value: BASE_EXPOSURE },
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    #include <tonemapping_pars_fragment>
    uniform sampler2D tDiffuse; uniform vec3 flash; uniform float split, aspect, shockRadius, shockPower;
    uniform vec2 shockCenter; varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 uv = vUv;
      if (shockPower > 0.0) {
        vec2 away = (uv - shockCenter) * vec2(aspect, 1.0);
        float r = length(away);
        float band = (r - shockRadius) / 0.07;
        uv -= away / max(r, 1e-3) * band * exp(-band * band) * shockPower / vec2(aspect, 1.0);
      }
      vec2 d = vUv - 0.5;
      vec3 c = split > 0.0
        ? vec3(texture2D(tDiffuse, uv + d * split).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - d * split).b)
        : texture2D(tDiffuse, uv).rgb;
      c = sRGBTransferOETF(vec4(ACESFilmicToneMapping(c), 1.0)).rgb;
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // Cool shadows against warm highlights.
      c *= mix(vec3(0.90, 0.99, 1.14), vec3(1.05, 1.0, 0.93), smoothstep(0.08, 0.72, luma));
      c = mix(vec3(luma), c, 1.1);
      vec3 curve = c * c * (3.0 - 2.0 * c);
      c = mix(c, curve, 0.34);
      c *= 1.0 - smoothstep(0.38, 0.98, length(d * vec2(1.0, 0.92))) * 0.58;
      c += flash + (hash(vUv * 917.0) - 0.5) / 255.0;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export class PostFx {
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly grade: ShaderPass;
  private readonly fxaa = new FXAAPass();
  private pulse = 0;
  private split = 0;
  private readonly pulseColor = new THREE.Color();
  private readonly shock = { age: SHOCK_SECONDS, power: 0, at: new THREE.Vector3() };
  private readonly projected = new THREE.Vector3();
  private exposure = BASE_EXPOSURE;

  constructor(private readonly renderer: THREE.WebGLRenderer, scene: THREE.Scene, private readonly camera: THREE.PerspectiveCamera) {
    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
    // Works on linear HDR light: only sources brighter than white (lanterns, moon, sparks) glow.
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.36, 0.62, 1.05);
    this.grade = new ShaderPass(GRADE_SHADER);
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.grade);
    this.composer.addPass(this.fxaa);
  }

  /** Only the scene itself needs multisampling; every extra resolve costs over a millisecond. */
  private get sceneTarget(): THREE.WebGLRenderTarget {
    return this.composer.renderTarget2;
  }

  private get uniforms(): typeof GRADE_SHADER.uniforms {
    return this.grade.uniforms as typeof GRADE_SHADER.uniforms;
  }

  setQuality(profile: QualityProfile): void {
    this.bloom.enabled = profile.bloom;
    const { sceneTarget } = this;
    if (sceneTarget.samples === profile.samples) return;
    sceneTarget.samples = profile.samples;
    sceneTarget.dispose();
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.uniforms.aspect.value = width / height;
  }

  /** Full-screen colour pulse; `aberration` splits the colour channels toward the edges. */
  flash(color: THREE.ColorRepresentation, amount: number, aberration = 0): void {
    this.pulse = Math.max(this.pulse, amount);
    this.pulseColor.set(color);
    this.split = Math.max(this.split, aberration);
  }

  /** Air pressure ring bending the picture around a world position. */
  shockwave(at: THREE.Vector3, power: number): void {
    this.shock.at.copy(at);
    this.shock.power = power;
    this.shock.age = 0;
  }

  /** `exposure` is relative to the normal level; the picture eases toward it. */
  render(delta: number, exposure: number): void {
    const { uniforms } = this;
    this.pulse = Math.max(0, this.pulse - delta * PULSE_DECAY);
    this.split = Math.max(0, this.split - delta * PULSE_DECAY);
    uniforms.flash.value.copy(this.pulseColor).multiplyScalar(this.pulse * 0.26);
    uniforms.split.value = this.split * 0.008;
    this.updateShock(delta);
    this.exposure += (BASE_EXPOSURE * exposure - this.exposure) * Math.min(1, delta * 3);
    this.renderer.toneMappingExposure = this.exposure;
    uniforms.toneMappingExposure.value = this.exposure;
    // The passes swap buffers an odd number of times, so pin the scene to its MSAA target.
    this.composer.readBuffer = this.sceneTarget;
    this.composer.writeBuffer = this.composer.renderTarget1;
    this.composer.render(delta);
  }

  private updateShock(delta: number): void {
    const { shock, uniforms } = this;
    shock.age = Math.min(SHOCK_SECONDS, shock.age + delta);
    const t = shock.age / SHOCK_SECONDS;
    const position = this.projected.copy(shock.at).project(this.camera);
    const isVisible = t < 1 && position.z < 1;
    uniforms.shockPower.value = isVisible ? shock.power * SHOCK_BEND * (1 - t) ** 1.5 : 0;
    uniforms.shockRadius.value = 0.04 + (1 - (1 - t) ** 2) * 0.5;
    uniforms.shockCenter.value.set(position.x * 0.5 + 0.5, position.y * 0.5 + 0.5);
  }

  dispose(): void {
    this.bloom.dispose();
    this.grade.dispose();
    this.fxaa.dispose();
    this.composer.dispose();
  }
}
