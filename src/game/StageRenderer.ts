/** Owns every Three.js object of a running game and draws engine snapshots. */
import * as THREE from 'three';
import { SIDE_DIRECTIONS } from '../engine/stagePhysics';
import type { GameData, GameEvent, MatchState } from '../engine/types';
import { CameraRig } from '../rendering/CameraRig';
import { DebugBoxes } from '../rendering/DebugBoxes';
import { FighterView } from '../rendering/FighterView';
import { loadFighterModel } from '../rendering/models/modelRegistry';
import { type Quality, QUALITY_PROFILES } from '../rendering/quality';
import { SceneManager } from '../rendering/SceneManager';
import { StageBuilder } from '../rendering/StageBuilder';
import { VfxManager } from '../rendering/VfxManager';

const SHAKE = { hit: 0.16, heavy: 0.38, counter: 0.5, hiCounter: 0.85, block: 0.09, break: 0.6, slam: 0.8, rail: 1.1 } as const;

const COURTYARD_EXPOSURE = 1.14;

export class StageRenderer {
  readonly sceneManager: SceneManager;
  private readonly stage: StageBuilder;
  private readonly vfx: VfxManager;
  private readonly rig: CameraRig;
  private readonly boxes: DebugBoxes;
  private views: FighterView[] = [];
  private time = 0;
  private loadToken = 0;
  private quality: Quality = 'high';
  private readonly petalAnchor = new THREE.Vector3();

  constructor(container: HTMLElement, private readonly data: GameData) {
    this.sceneManager = new SceneManager(container, data.stage);
    this.stage = new StageBuilder(data.stage);
    this.sceneManager.scene.add(this.stage.group);
    this.vfx = new VfxManager(this.sceneManager.scene);
    this.rig = new CameraRig(this.sceneManager.camera);
    this.boxes = new DebugBoxes(data);
    this.sceneManager.scene.add(this.boxes.group);
    this.sceneManager.onResize = (pixels) => this.vfx.setViewportHeight(pixels);
    this.resize();
  }

  /** Load both characters. A newer call wins if two overlap. */
  async setFighters(charIds: readonly [string, string]): Promise<void> {
    if (this.views.length === 2 && this.views.every((view, i) => view.charId === charIds[i])) return this.resetRound();
    const token = ++this.loadToken;
    const isMirror = charIds[0] === charIds[1];
    const models = await Promise.all(charIds.map((id, i) => loadFighterModel(id, i === 1 && isMirror)));
    if (token !== this.loadToken) {
      for (const model of models) model.dispose();
      return;
    }
    for (const view of this.views) view.dispose();
    this.views = models.map((model, i) => new FighterView(this.sceneManager.scene, this.data, i === 0 ? 0 : 1, charIds[i]!, model, i === 1 && isMirror));
    this.applyModelQuality();
    this.resetRound();
  }

  resetRound(): void {
    this.stage.repairAll();
    for (const view of this.views) view.resetDynamics();
    this.rig.cut();
  }

  setQuality(quality: Quality): void {
    this.sceneManager.setQuality(quality);
    this.stage.setQuality(quality);
    this.vfx.setQuality(quality);
    this.quality = quality;
    this.applyModelQuality();
  }

  private applyModelQuality(): void {
    for (const view of this.views) view.model.setLayeredMaterials?.(QUALITY_PROFILES[this.quality].layeredMaterials);
  }

  setDebugBoxes(visible: boolean): void {
    this.boxes.group.visible = visible;
  }

  resize(): void {
    this.sceneManager.resize();
  }

  handleEvent(event: GameEvent, state: MatchState): void {
    this.vfx.handle(event, state);
    const { rig } = this;
    switch (event.type) {
      case 'roundIntro':
        return this.resetRound();
      case 'hit': {
        this.views[event.defender]?.hitFlash(event.counter === 'HI_COUNTER' ? '#ff5470' : '#ffffff', event.counter === 'NORMAL' ? 0.26 : 0.6);
        const power = event.counter === 'HI_COUNTER' ? SHAKE.hiCounter : event.counter === 'COUNTER' ? SHAKE.counter : event.heavy ? SHAKE.heavy : SHAKE.hit;
        rig.addShake(power);
        if (event.counter !== 'HI_COUNTER') return;
        this.bigImpact(event.pos, '#ff3355', 0.8);
        return rig.emphasize('hiCounter');
      }
      case 'block':
        this.views[event.defender]?.hitFlash('#7fb8ff', 0.3);
        return rig.addShake(SHAKE.block);
      case 'guardBreak':
        this.bigImpact(event.pos, '#ff5a3c', 1);
        rig.emphasize('guardBreak');
        return rig.addShake(SHAKE.break);
      case 'holdSuccess':
        this.views[event.fighter]?.hitFlash('#6ff0ff', 0.45);
        rig.emphasize('hold');
        return rig.addShake(SHAKE.counter);
      case 'throwImpact':
        rig.emphasize('throwImpact');
        return rig.addShake(SHAKE.slam);
      case 'dropLand':
        return rig.addShake(SHAKE.slam);
      case 'wallHit':
      case 'lanternBreak':
        return rig.addShake(SHAKE.break);
      case 'railBreak': {
        const { x, z } = SIDE_DIRECTIONS[event.side];
        const centres = this.stage.breakRailing(event.side, new THREE.Vector3(event.pos.x, event.pos.y, event.pos.z));
        this.vfx.railBreak(centres, new THREE.Vector3(x, 0.3, z));
        this.bigImpact(event.pos, '#ffffff', 1.2);
        return rig.addShake(SHAKE.rail);
      }
      case 'ko':
        rig.emphasize('ko');
        return rig.addShake(SHAKE.rail);
      default:
    }
  }

  /** Lens effects are kept for the three rarest hits, so they stay special. */
  private bigImpact(at: { x: number; y: number; z: number }, color: string, power: number): void {
    const { post } = this.sceneManager;
    post.flash(color, 0.75 * power, power);
    post.shockwave(new THREE.Vector3(at.x, at.y, at.z), power);
  }

  /** `delta` follows slow motion; `realDelta` does not. */
  render(previous: MatchState, state: MatchState, alpha: number, delta: number, realDelta: number, mode: 'fight' | 'title'): void {
    this.time += delta;
    this.stage.sync(state.stage);
    for (const view of this.views) view.update(previous, state, alpha, delta);
    this.boxes.update(state);
    this.rig.update(state, realDelta, mode);
    const camera = this.sceneManager.camera;
    this.stage.update(this.time, camera.position, state.stage);
    this.petalAnchor.set(state.stage.centerX, 0, state.stage.centerZ);
    this.vfx.update(delta, realDelta, this.petalAnchor, state.stage.floorY, camera, this.time);
    // The courtyard is lit by fewer lanterns, so the eye adapts a little.
    this.sceneManager.render(this.rig.focus, realDelta, state.stage.tierId === 'TIER_LOWER' ? COURTYARD_EXPOSURE : 1);
  }

  dispose(): void {
    this.loadToken += 1;
    for (const view of this.views) view.dispose();
    this.vfx.dispose();
    this.boxes.dispose();
    this.stage.dispose();
    this.sceneManager.dispose();
  }
}
