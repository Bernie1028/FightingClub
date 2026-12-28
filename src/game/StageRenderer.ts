/** Owns every Three.js object of a running game and draws engine snapshots. */
import * as THREE from 'three';
import { SIDE_DIRECTIONS } from '../engine/stagePhysics';
import type { GameData, GameEvent, MatchState } from '../engine/types';
import { CameraRig } from '../rendering/CameraRig';
import { DebugBoxes } from '../rendering/DebugBoxes';
import { FighterView } from '../rendering/FighterView';
import { loadFighterModel } from '../rendering/models/modelRegistry';
import { SceneManager, type Quality } from '../rendering/SceneManager';
import { StageBuilder } from '../rendering/StageBuilder';
import { VfxManager } from '../rendering/VfxManager';

const SHAKE = { hit: 0.16, heavy: 0.38, counter: 0.5, hiCounter: 0.85, block: 0.09, break: 0.6, slam: 0.8, rail: 1.1 } as const;

export class StageRenderer {
  readonly sceneManager: SceneManager;
  private readonly stage: StageBuilder;
  private readonly vfx: VfxManager;
  private readonly rig: CameraRig;
  private readonly boxes: DebugBoxes;
  private views: FighterView[] = [];
  private time = 0;
  private loadToken = 0;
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
    const models = await Promise.all(charIds.map((id, i) => loadFighterModel(id, i === 1 && charIds[0] === charIds[1])));
    if (token !== this.loadToken) {
      for (const model of models) model.dispose();
      return;
    }
    for (const view of this.views) view.dispose();
    this.views = models.map((model, i) => new FighterView(this.sceneManager.scene, this.data, i === 0 ? 0 : 1, charIds[i]!, model));
    this.resetRound();
  }

  resetRound(): void {
    this.stage.repairAll();
    for (const view of this.views) view.resetDynamics();
    this.rig.cut();
  }

  setQuality(quality: Quality): void {
    this.sceneManager.setQuality(quality);
    this.stage.setReflections(quality === 'high');
  }

  setDebugBoxes(visible: boolean): void {
    this.boxes.group.visible = visible;
  }

  resize(): void {
    this.sceneManager.resize();
  }

  handleEvent(event: GameEvent, state: MatchState): void {
    this.vfx.handle(event, state);
    const { sceneManager, rig } = this;
    switch (event.type) {
      case 'roundIntro':
        return this.resetRound();
      case 'hit': {
        this.views[event.defender]?.hitFlash(event.counter === 'HI_COUNTER' ? '#ff5470' : '#ffffff', event.counter === 'NORMAL' ? 0.45 : 0.9);
        const power = event.counter === 'HI_COUNTER' ? SHAKE.hiCounter : event.counter === 'COUNTER' ? SHAKE.counter : event.heavy ? SHAKE.heavy : SHAKE.hit;
        rig.addShake(power);
        if (event.counter === 'HI_COUNTER') sceneManager.flash('#ff3355', 0.9);
        else if (event.counter === 'COUNTER') sceneManager.flash('#ffd84a', 0.5);
        return;
      }
      case 'block':
        this.views[event.defender]?.hitFlash('#7fb8ff', 0.3);
        return rig.addShake(SHAKE.block);
      case 'guardBreak':
        sceneManager.flash('#ff5a3c', 0.7);
        return rig.addShake(SHAKE.break);
      case 'holdSuccess':
        this.views[event.fighter]?.hitFlash('#6ff0ff', 0.7);
        sceneManager.flash('#4fd6ff', 0.6);
        return rig.addShake(SHAKE.counter);
      case 'throwImpact':
      case 'dropLand':
        return rig.addShake(SHAKE.slam);
      case 'wallHit':
      case 'lanternBreak':
        return rig.addShake(SHAKE.break);
      case 'railBreak': {
        const { x, z } = SIDE_DIRECTIONS[event.side];
        const centres = this.stage.breakRailing(event.side, new THREE.Vector3(event.pos.x, event.pos.y, event.pos.z));
        this.vfx.railBreak(centres, new THREE.Vector3(x, 0.3, z));
        sceneManager.flash('#ffffff', 0.5);
        return rig.addShake(SHAKE.rail);
      }
      case 'ko':
        sceneManager.flash('#ffffff', 1);
        return rig.addShake(SHAKE.rail);
      default:
    }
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
    this.sceneManager.render(this.rig.focus, realDelta);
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
