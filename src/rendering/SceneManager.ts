/** Renderer, camera, lights and resolution. Post-processing lives in PostFx. */
import * as THREE from 'three';
import { ResolutionGovernor } from '../core/ResolutionGovernor';
import type { StageJson } from '../engine/types';
import { createEnvironment } from './environment';
import { MOON_COLOR, UNREFLECTED_LAYER } from './lightPalette';
import { PostFx } from './PostFx';
import { pixelRatioFor, type Quality, QUALITY_PROFILES } from './quality';
import { MOONLIGHT_DIRECTION } from './stage/backdrop';

/** Half-width of the area covered by the shadow map; tight, so contact shadows stay crisp. */
const SHADOW_RANGE = 5.4;
const KEY_DISTANCE = 18;

export class SceneManager {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 420);
  readonly post: PostFx;
  private readonly environment: THREE.WebGLRenderTarget;
  private readonly key: THREE.DirectionalLight;
  private readonly fill: THREE.DirectionalLight;
  private readonly back: THREE.DirectionalLight;
  private readonly keyRight = new THREE.Vector3();
  private readonly keyUp = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  private quality: Quality = 'high';
  private readonly governor = new ResolutionGovernor();
  /** Called with the drawing-buffer height whenever it changes. */
  onResize: (pixelHeight: number) => void = () => {};

  constructor(private readonly container: HTMLElement, stage: StageJson) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    // PCFShadowMap is the soft, filtered variant since three r182.
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);
    this.camera.layers.enable(UNREFLECTED_LAYER);

    const { lighting } = stage;
    this.scene.fog = new THREE.FogExp2(lighting.fogColor, 0.0145);
    this.scene.background = new THREE.Color(lighting.fogColor);
    this.key = this.createKeyLight(MOON_COLOR, lighting.keyLightIntensity);
    // Camera-side fill keeps faces readable; the back light separates fighters from the night.
    this.fill = new THREE.DirectionalLight('#ffd2b8', 0.72);
    this.back = new THREE.DirectionalLight('#7fb0ff', 1.5);
    const sky = new THREE.HemisphereLight('#5b83c0', '#2e1512', 0.62);
    this.scene.add(this.key, this.key.target, this.fill, this.fill.target, this.back, this.back.target, sky);
    this.environment = createEnvironment(this.renderer);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.75;
    this.post = new PostFx(this.renderer, this.scene, this.camera);
    this.setQuality(this.quality);
  }

  private createKeyLight(color: string, intensity: number): THREE.DirectionalLight {
    const key = new THREE.DirectionalLight(color, intensity * 2.1);
    key.castShadow = true;
    const { shadow } = key;
    shadow.bias = -0.0003;
    shadow.normalBias = 0.018;
    shadow.radius = 2.4;
    Object.assign(shadow.camera, { left: -SHADOW_RANGE, right: SHADOW_RANGE, top: SHADOW_RANGE, bottom: -SHADOW_RANGE, near: 1, far: 34 });
    this.keyRight.set(0, 1, 0).cross(MOONLIGHT_DIRECTION).normalize();
    this.keyUp.crossVectors(MOONLIGHT_DIRECTION, this.keyRight);
    return key;
  }

  setQuality(quality: Quality): void {
    this.quality = quality;
    this.governor.reset();
    const profile = QUALITY_PROFILES[quality];
    this.post.setQuality(profile);
    const { shadow } = this.key;
    if (shadow.mapSize.x !== profile.shadowMapSize) {
      shadow.mapSize.setScalar(profile.shadowMapSize);
      shadow.map?.dispose();
      shadow.map = null;
    }
    this.resize();
  }

  resize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const ratio = pixelRatioFor(QUALITY_PROFILES[this.quality], width, height, window.devicePixelRatio) * this.governor.scale;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height);
    this.post.setSize(width, height, ratio);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.onResize(this.renderer.domElement.height);
  }

  /** Move the shadow map in whole texels, otherwise shadow edges crawl with the camera. */
  private aimKeyLight(focus: THREE.Vector3): void {
    const texel = (SHADOW_RANGE * 2) / this.key.shadow.mapSize.x;
    const { target } = this.key;
    target.position.copy(focus);
    for (const axis of [this.keyRight, this.keyUp]) {
      const along = focus.dot(axis);
      target.position.addScaledVector(axis, Math.round(along / texel) * texel - along);
    }
    this.key.position.copy(target.position).addScaledVector(MOONLIGHT_DIRECTION, KEY_DISTANCE);
  }

  render(focus: THREE.Vector3, delta: number, exposure = 1): void {
    this.aimKeyLight(focus);
    const { position } = this.camera;
    this.fill.target.position.copy(focus);
    this.fill.position.copy(position).y += 1.6;
    this.back.target.position.copy(focus);
    this.offset.subVectors(focus, position).setY(0).normalize();
    this.back.position.copy(focus).addScaledVector(this.offset, 6).y += 3.4;
    if (this.governor.sample(delta)) this.resize();
    this.post.render(delta, exposure);
  }

  dispose(): void {
    this.post.dispose();
    this.environment.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
