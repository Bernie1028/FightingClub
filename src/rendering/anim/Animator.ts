/** Maps engine state to a pose: picks the clip for the action and cross-fades between actions. */
import { GETUP_FRAMES, KNOCKDOWN_FALL_FRAMES, SIDESTEP_FRAMES } from '../../engine/constants';
import type { FighterState, GrappleState, Move } from '../../engine/types';
import * as base from './basePoses';
import { grapplePose } from './grappleAnims';
import { clamp01, easeOut, extend, lerpPose, smooth, type Pose, type V3 } from './pose';
import { DEFAULT_ANIM, STRIKE_LOOKUP } from './strikeLookup';
import { strikePose } from './strikeAnims';

const BLEND_FRAMES: Readonly<Partial<Record<FighterState['action'], number>>> = {
  STRIKE: 3,
  THROW: 3,
  HOLD: 2,
  HITSTUN: 2,
  BLOCKSTUN: 2,
  GRAPPLED: 3,
  GRAPPLING: 3,
  LAUNCHED: 4,
  KNOCKBACK: 4,
};
const DEFAULT_BLEND = 7;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export class Animator {
  private current: Pose;
  private from: Pose;
  private serial = -1;
  private blendFrame = 0;
  private walkPhase = 0;

  constructor(private readonly stance: Pose, private readonly isBoxer: boolean) {
    this.current = stance;
    this.from = stance;
  }

  /** `frames` is the simulated time since the last call; `clock` keeps idle motion alive in seconds. */
  update(f: FighterState, move: Move | null, grapple: GrappleState | null, grappleAnim: string | null, frames: number, frame: number, clock: number): Pose {
    if (f.actionSerial !== this.serial) {
      this.serial = f.actionSerial;
      this.blendFrame = 0;
      // Body offsets and full turns belong to the old clip's space; carry only the residue.
      const { root, rootRot } = this.current;
      this.from = extend(this.current, { root: [0, root[1], 0], rootRot: [wrap(rootRot[0]), wrap(rootRot[1]), wrap(rootRot[2])] });
    }
    this.blendFrame += frames;
    this.walkPhase += frames * (f.action === 'RUN' ? 0.3 : 0.2);
    const target = this.target(f, move, grapple, grappleAnim, frame, clock);
    const blend = BLEND_FRAMES[f.action] ?? DEFAULT_BLEND;
    this.current = lerpPose(this.from, target, smooth(this.blendFrame / blend));
    return this.current;
  }

  private target(f: FighterState, move: Move | null, grapple: GrappleState | null, grappleAnim: string | null, frame: number, clock: number): Pose {
    const s = this.stance;
    switch (f.action) {
      case 'IDLE':
        return this.idle(f.guard !== 'none' && f.input.held.h ? base.guardStand(s) : s, clock);
      case 'WALK':
        return this.walk(f.guard !== 'none' && f.input.held.h ? base.guardStand(s) : s, f);
      case 'RUN':
        return this.run();
      case 'CROUCH':
        return this.idle(f.guard === 'crouch' ? base.guardCrouch(s) : base.crouch(s), clock);
      case 'SIDESTEP': {
        const t = clamp01(frame / SIDESTEP_FRAMES);
        const lift = Math.sin(Math.PI * t);
        const x = f.moveLateral;
        return extend(s, {
          hips: [0, s.hips[1] - 0.06 * lift, 0],
          hipsRot: [s.hipsRot[0], s.hipsRot[1], x * -0.22 * lift],
          footL: [s.footL[0] + x * 0.16 * Math.sin(t * Math.PI * 2), s.footL[1] + 0.07 * lift, s.footL[2] * (1 - 0.4 * lift)],
          footR: [s.footR[0] - x * 0.12 * Math.sin(t * Math.PI * 2), s.footR[1] + 0.05 * lift, s.footR[2] * (1 - 0.4 * lift)],
        });
      }
      case 'BACKDASH': {
        const lift = Math.sin(Math.PI * clamp01(frame / 14));
        return extend(s, { root: [0, 0.07 * lift, 0], hipsRot: [-0.1 * lift + s.hipsRot[0], s.hipsRot[1], 0], footL: [s.footL[0], 0.07 + 0.12 * lift, s.footL[2]] });
      }
      case 'STRIKE':
        if (move?.kind !== 'strike') return s;
        return strikePose(STRIKE_LOOKUP[move.anim] ?? DEFAULT_ANIM, s, frame, move.frames);
      case 'THROW':
        return this.throwReach(frame);
      case 'HOLD':
        return this.holdReady(move, frame);
      case 'GRAPPLING':
      case 'GRAPPLED':
        if (!grapple || !grappleAnim) return s;
        return grapplePose(grappleAnim, f.action === 'GRAPPLING' ? 'attacker' : 'victim', s, frame, grapple.impactFrame, grapple.duration);
      case 'BLOCKSTUN': {
        const guard = f.crouching ? base.guardCrouch(s) : base.guardStand(s);
        const shake = Math.max(0, 1 - frame / 8);
        return extend(guard, { hips: [guard.hips[0], guard.hips[1], guard.hips[2] - 0.08 * shake] });
      }
      case 'GUARD_BROKEN':
        return lerpPose(base.guardBroken(s), s, smooth((frame - 12) / 20));
      case 'HITSTUN': {
        const hit = f.lastHitLevel === 'HIGH' ? base.hitHigh(s) : f.lastHitLevel === 'MID' ? base.hitMid(s) : base.hitLow(s);
        return lerpPose(hit, s, smooth((frame - 5) / 16));
      }
      case 'CRITICAL_STUN': {
        const sway = Math.sin(frame * 0.22) * 0.05;
        const pose = base.stagger(s);
        return lerpPose(base.hitMid(s), extend(pose, { hips: [sway, pose.hips[1], pose.hips[2]], chestRot: [pose.chestRot[0], sway * 3, pose.chestRot[2]] }), smooth(frame / 8));
      }
      case 'LAUNCHED':
        return this.tumble(f, base.airborne(s));
      case 'KNOCKBACK':
        return lerpPose(base.flyBack(s), base.lying(s), smooth((-f.vel.y - 1) / 4));
      case 'STAGE_DROP':
        return this.drop(f, frame);
      case 'WALL_SPLAT':
        return lerpPose(base.splat(s), base.stagger(s), smooth((frame - 24) / 14));
      case 'KNOCKDOWN':
      case 'KO': {
        const settle = Math.max(0, 1 - (frame - KNOCKDOWN_FALL_FRAMES) / 6);
        const lying = base.lying(s);
        const bounce = frame > KNOCKDOWN_FALL_FRAMES && settle > 0 ? Math.sin(settle * Math.PI) * 0.05 : 0;
        const landed = extend(lying, { root: [0, lying.root[1] + bounce, 0] });
        // Reached from standing (sweeps, forced knockdowns): fall over the first frames.
        return frame < KNOCKDOWN_FALL_FRAMES ? lerpPose(base.hitLow(s), landed, easeOut(frame / KNOCKDOWN_FALL_FRAMES)) : landed;
      }
      case 'GETUP': {
        const t = frame / GETUP_FRAMES;
        return t < 0.5 ? lerpPose(base.lying(s), base.kneeling(s), smooth(t * 2)) : lerpPose(base.kneeling(s), s, smooth(t * 2 - 1));
      }
      case 'WIN':
        return this.idle(this.isBoxer ? base.winBoxer(s) : base.winNinja(s), clock);
    }
  }

  private idle(pose: Pose, clock: number): Pose {
    const speed = this.isBoxer ? 5.2 : 3.1;
    const amount = this.isBoxer ? 0.013 : 0.009;
    const b = Math.sin(clock * speed);
    const c = Math.sin(clock * speed - 0.9);
    const lift = (v: V3, k: number): V3 => [v[0], v[1] + c * k, v[2] + b * k * 0.5];
    return extend(pose, {
      hips: [pose.hips[0], pose.hips[1] + b * amount, pose.hips[2]],
      chestRot: [pose.chestRot[0] + c * 0.018, pose.chestRot[1], pose.chestRot[2]],
      handL: lift(pose.handL, 0.012),
      handR: lift(pose.handR, 0.012),
    });
  }

  private walk(s: Pose, f: FighterState): Pose {
    const phase = this.walkPhase * (f.moveForward < 0 ? -1 : 1);
    const stride = 0.13;
    const l = Math.sin(phase);
    const r = -l;
    const dz = Math.abs(f.moveForward) * stride;
    const dx = f.moveLateral * stride;
    return extend(s, {
      hips: [0, s.hips[1] + Math.abs(Math.cos(phase)) * 0.018, 0],
      footL: [s.footL[0] + l * dx, s.footL[1] + Math.max(0, Math.cos(phase)) * 0.055, s.footL[2] + l * dz],
      footR: [s.footR[0] + r * dx, s.footR[1] + Math.max(0, -Math.cos(phase)) * 0.055, s.footR[2] + r * dz],
      chestRot: [s.chestRot[0], s.chestRot[1] + l * 0.05, s.chestRot[2]],
    });
  }

  private run(): Pose {
    const s = this.stance;
    const phase = this.walkPhase;
    const l = Math.sin(phase);
    const c = Math.cos(phase);
    return extend(s, {
      hips: [0, -0.08 + Math.abs(c) * 0.04, 0.04],
      hipsRot: [0.28, l * 0.2, 0],
      chestRot: [0.18, -l * 0.35, 0],
      headRot: [-0.32, l * 0.15, 0],
      footL: [0.08, 0.09 + Math.max(0, c) * 0.24, l * 0.4 - 0.05],
      footR: [-0.08, 0.09 + Math.max(0, -c) * 0.24, -l * 0.4 - 0.05],
      footLRot: [0, 0, 0],
      footRRot: [0, 0, 0],
      kneeL: [0.1, 0.2, 1],
      kneeR: [-0.1, 0.2, 1],
      handL: [0.2, 1.1, 0.2 - l * 0.3],
      handR: [-0.2, 1.1, 0.2 + l * 0.3],
    });
  }

  private throwReach(frame: number): Pose {
    const s = this.stance;
    const reach = extend(s, { hips: [0, -0.16, 0.2], hipsRot: [0.28, 0, 0], chestRot: [0.18, 0, 0], headRot: [-0.35, 0, 0], handL: [0.2, 1.32, 0.68], handR: [-0.2, 1.3, 0.68], footL: [0.13, 0.07, 0.42], elbowL: [1, -0.5, 0], elbowR: [-1, -0.5, 0] });
    if (frame < 6) return lerpPose(s, reach, easeOut(frame / 6));
    return lerpPose(reach, s, smooth((frame - 12) / 20));
  }

  private holdReady(move: Move | null, frame: number): Pose {
    const s = this.stance;
    const type = move?.kind === 'hold' ? move.type : 'HOLD_MID';
    const ready: Partial<Pose> =
      type === 'HOLD_HIGH'
        ? { handL: [0.12, 1.6, 0.46], handR: [-0.08, 1.35, 0.4], elbowL: [0.8, -0.8, 0.2], chestRot: [-0.05, 0.1, 0] }
        : type === 'HOLD_LOW'
          ? { hips: [0, -0.34, 0], hipsRot: [0.45, -0.4, 0], chestRot: [0.3, 0, 0], headRot: [-0.5, 0.4, 0], handL: [0.12, 0.55, 0.55], handR: [-0.1, 0.6, 0.48] }
          : { hips: [0, -0.18, 0.02], handL: [0.14, 1.12, 0.56], handR: [-0.1, 1.2, 0.46], elbowL: [0.9, -0.5, 0.2], elbowR: [-0.9, -0.4, 0.2] };
    const pose = extend(s, ready);
    if (frame < 4) return lerpPose(s, pose, easeOut(frame / 4));
    return lerpPose(pose, s, smooth((frame - 18) / 16));
  }

  private tumble(f: FighterState, pose: Pose): Pose {
    // Head drops as the body falls, legs follow.
    const fall = clamp01((-f.vel.y + 3) / 8);
    return extend(pose, { rootRot: [pose.rootRot[0] - fall * 0.35, 0, 0], root: [0, pose.root[1] - fall * 0.3, 0] });
  }

  private drop(f: FighterState, frame: number): Pose {
    const isVictim = f.comboHits > 0 || f.hp <= 0;
    if (!isVictim) {
      const jumping = f.pos.y > 0.05 && frame > 40;
      return jumping ? extend(base.crouch(this.stance), { root: [0, 0.2, 0], footL: [0.13, 0.35, 0.2], footR: [-0.14, 0.2, -0.15], handL: [0.4, 1.3, 0.1], handR: [-0.4, 1.3, 0] }) : this.stance;
    }
    if (f.pos.y <= 0.01) return base.lying(this.stance);
    const t = clamp01(frame / 58);
    const pose = base.airborne(this.stance);
    return extend(pose, { rootRot: [-0.6 - smooth(t) * (Math.PI * 2 + 0.95), 0, Math.sin(t * Math.PI) * 0.5] });
  }
}
