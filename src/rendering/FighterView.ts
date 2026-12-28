/** Connects one engine fighter to its 3D model: interpolation, animation, trails and flashes. */
import * as THREE from 'three';
import type { FighterState, GameData, MatchState, Move, PlayerIndex } from '../engine/types';
import { Animator } from './anim/Animator';
import { STANCE_BOXER, STANCE_NINJA } from './anim/basePoses';
import { DEFAULT_ANIM, STRIKE_LOOKUP } from './anim/strikeLookup';
import type { FighterModel } from './models/FighterModel';
import { appearanceFor, type Appearance } from './models/outfits';
import type { BoneName } from './models/skeleton';
import { StrikeTrail } from './StrikeTrail';

const FLASH_DECAY = 7;

const lerpAngle = (a: number, b: number, t: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

export class FighterView {
  readonly look: Appearance;
  private readonly animator: Animator;
  private readonly trail: StrikeTrail;
  private flash = 0;
  private flashColor: THREE.ColorRepresentation = '#ffffff';
  private clock: number;
  private shake = 0;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly data: GameData,
    readonly index: PlayerIndex,
    readonly charId: string,
    readonly model: FighterModel,
    isAlternate = false,
  ) {
    this.look = appearanceFor(charId, isAlternate);
    this.animator = new Animator(this.look.stance === 'boxer' ? STANCE_BOXER : STANCE_NINJA, this.look.stance === 'boxer');
    this.trail = new StrikeTrail(this.look.trail);
    this.clock = index * 1.7;
    scene.add(model.object, model.worldObject, this.trail.mesh);
  }

  private moveOf(fighter: FighterState, id: string | null): Move | null {
    return id ? (this.data.characters[fighter.charId]?.moves[id] ?? null) : null;
  }

  hitFlash(color: THREE.ColorRepresentation, amount: number): void {
    this.flash = amount;
    this.flashColor = color;
  }

  update(previous: MatchState, state: MatchState, alpha: number, delta: number): void {
    const a = previous.fighters[this.index];
    const b = state.fighters[this.index];
    this.clock += delta;
    // Between two ticks of the same action, frames advance smoothly; hitstop freezes them.
    const frozen = previous.frame !== state.frame && a.actionSerial === b.actionSerial && a.frame === b.frame;
    const frame = Math.max(0, frozen ? b.frame : b.frame - 1 + alpha);
    const sameTier = previous.stage.tierId === state.stage.tierId;
    const from = sameTier ? a : b;
    const { object } = this.model;
    object.position.set(
      THREE.MathUtils.lerp(from.pos.x, b.pos.x, alpha),
      state.stage.floorY + THREE.MathUtils.lerp(from.pos.y, b.pos.y, alpha),
      THREE.MathUtils.lerp(from.pos.z, b.pos.z, alpha),
    );
    object.rotation.y = lerpAngle(from.facing, b.facing, alpha);
    this.applyHitstopShake(state, b);

    const { grapple } = state;
    const grappleMove = grapple ? this.moveOf(state.fighters[grapple.attacker], grapple.moveId) : null;
    const grappleAnim = grappleMove && grappleMove.kind !== 'strike' ? grappleMove.anim : null;
    const move = this.moveOf(b, b.moveId);
    const pose = this.animator.update(b, move, grapple, grappleAnim, frozen ? 0 : delta * 60, frame, this.clock);
    this.model.update({
      pose,
      action: b.action,
      actionSerial: b.actionSerial,
      moveId: b.moveId,
      animId: b.action === 'GRAPPLED' && grappleAnim ? grappleAnim + '_victim' : (move?.anim ?? null),
      actionTime: frame / 60,
      deltaSeconds: delta,
      floorY: state.stage.floorY,
    });

    this.flash = Math.max(0, this.flash - delta * FLASH_DECAY);
    this.model.setFlash(this.flashColor, Math.min(0.85, this.flash));
    this.updateTrail(b, move, frame, delta);
  }

  private applyHitstopShake(state: MatchState, fighter: FighterState): void {
    const struck = ['HITSTUN', 'CRITICAL_STUN', 'LAUNCHED', 'KNOCKBACK', 'BLOCKSTUN', 'GUARD_BROKEN'].includes(fighter.action);
    if (state.hitstop <= 0 || !struck || fighter.frame > 1) return;
    this.shake += 1;
    const amount = Math.min(0.035, state.hitstop * 0.003) * (this.shake % 2 ? 1 : -1);
    this.model.object.position.x += amount * state.viewRight.x;
    this.model.object.position.z += amount * state.viewRight.z;
  }

  private readonly tip = new THREE.Vector3();
  private readonly base = new THREE.Vector3();

  private updateTrail(fighter: FighterState, move: Move | null, frame: number, delta: number): void {
    const strike = fighter.action === 'STRIKE' && move?.kind === 'strike' ? move : null;
    const live = strike !== null && frame > strike.frames.startup * 0.55 && frame < strike.frames.startup + strike.frames.active + 2;
    if (strike && live) {
      const limb = (STRIKE_LOOKUP[strike.anim] ?? DEFAULT_ANIM).limb;
      const inner = limb.replace('hand', 'foreArm').replace('foot', 'shin') as BoneName;
      this.model.getBoneWorldPosition(limb, this.tip);
      this.model.getBoneWorldPosition(inner, this.base);
      this.base.lerp(this.tip, 0.45);
    }
    this.trail.update(live ? { tip: this.tip, base: this.base } : null, delta);
  }

  resetDynamics(): void {
    this.model.resetDynamics();
    this.trail.clear();
  }

  dispose(): void {
    this.scene.remove(this.model.object, this.model.worldObject, this.trail.mesh);
    this.model.dispose();
    this.trail.dispose();
  }
}
