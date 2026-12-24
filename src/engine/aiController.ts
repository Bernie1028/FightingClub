/**
 * CPU opponent and training dummy. It plays through the same RawInput path as a human and
 * only sees the foe `reaction` frames late, so difficulty comes from perception and choices.
 */
import { EMPTY_INPUT, type RawInput } from '../core/InputBuffer';
import type { Rng } from '../core/rng';
import { facesRight, other } from './context';
import { planarDistance } from './math';
import { isNeutral } from './stateMachine';
import type {
  ActionId,
  CharacterDef,
  Command,
  CommandButton,
  Direction,
  FighterState,
  GameData,
  HoldMove,
  MatchState,
  PlayerIndex,
  StrikeMove,
  ThrowMove,
} from './types';

export type Difficulty = 'easy' | 'normal' | 'hard';
export type DummyBehavior = 'stand' | 'crouch' | 'guard' | 'randomHold' | 'cpu';

interface SkillProfile {
  /** Perception delay in frames. */
  reaction: number;
  guard: number;
  /** Chance of picking the right guard height / hold type. */
  read: number;
  hold: number;
  sidestep: number;
  stunHold: number;
  punish: number;
  /** Chance to continue a string or a combo. */
  combo: number;
  /** Idle frames between decisions (min, max). */
  pause: readonly [number, number];
}

export const SKILLS: Readonly<Record<Difficulty, SkillProfile>> = {
  easy: { reaction: 26, guard: 0.3, read: 0.5, hold: 0.03, sidestep: 0.05, stunHold: 0.1, punish: 0.12, combo: 0.35, pause: [26, 62] },
  normal: { reaction: 15, guard: 0.55, read: 0.72, hold: 0.1, sidestep: 0.09, stunHold: 0.3, punish: 0.45, combo: 0.68, pause: [12, 34] },
  hard: { reaction: 9, guard: 0.7, read: 0.9, hold: 0.18, sidestep: 0.12, stunHold: 0.5, punish: 0.85, combo: 0.94, pause: [4, 16] },
};

interface PlanStep {
  dir: Direction;
  button: CommandButton | null;
  frames: number;
}

interface Snapshot {
  action: ActionId;
  serial: number;
  moveId: string | null;
}

const PRESS_FRAMES = 2;
const CLOSE_RANGE = 1.3;
const MID_RANGE = 2.3;

/** Convert a facing-relative direction into screen inputs. */
export function toRawInput(dir: Direction, button: CommandButton | null, facingRight: boolean): RawInput {
  const x = ((dir - 1) % 3) - 1;
  const y = Math.floor((dir - 1) / 3) - 1;
  const screenX = facingRight ? x : -x;
  return {
    ...EMPTY_INPUT,
    left: screenX < 0,
    right: screenX > 0,
    up: y > 0,
    down: y < 0,
    p: button === 'P' || button === 'PK',
    k: button === 'K' || button === 'PK',
    h: button === 'H',
    t: button === 'T',
  };
}

/** Input steps that perform a command from neutral. */
export function planCommand(command: Command): PlanStep[] {
  const release: PlanStep = { dir: 5, button: null, frames: 1 };
  if (command.motion === '66') {
    return [
      { dir: 6, button: null, frames: 2 },
      { dir: 5, button: null, frames: 2 },
      { dir: 6, button: null, frames: 1 },
      { dir: 6, button: command.button, frames: PRESS_FRAMES },
      release,
    ];
  }
  if (command.motion) {
    const dirs = [...command.motion].map((c) => Number(c) as Direction);
    const last = dirs[dirs.length - 1]!;
    return [
      ...dirs.map((dir): PlanStep => ({ dir, button: null, frames: 2 })),
      { dir: last, button: command.button, frames: PRESS_FRAMES },
      release,
    ];
  }
  return [{ dir: command.dir ?? 5, button: command.button, frames: PRESS_FRAMES }, release];
}

interface Repertoire {
  /** Command sequences for every complete string, keyed by its final hit. */
  strings: { finisher: StrikeMove; commands: Command[] }[];
  launchers: StrikeMove[];
  stuns: StrikeMove[];
  lows: StrikeMove[];
  rushes: StrikeMove[];
  throws: ThrowMove[];
  lowThrows: ThrowMove[];
  holds: HoldMove[];
}

function buildRepertoire(def: CharacterDef): Repertoire {
  const all = Object.values(def.moves);
  const strikes = all.filter((m): m is StrikeMove => m.kind === 'strike');
  const roots = strikes.filter((m) => m.commands.length > 0 && !m.requiresBackTurned);
  const throws = all.filter((m): m is ThrowMove => m.kind === 'throw');
  const strings: Repertoire['strings'] = [];
  const walk = (move: StrikeMove, commands: Command[]): void => {
    if (commands.length > 1) strings.push({ finisher: move, commands });
    for (const next of move.followUps) {
      const child = def.moves[next.moveId];
      if (child?.kind === 'strike') walk(child, [...commands, next.command]);
    }
  };
  for (const root of roots) walk(root, [root.commands[0]!]);
  return {
    strings,
    launchers: roots.filter((m) => m.reaction === 'HIGH_LAUNCH'),
    stuns: roots.filter((m) => m.reaction === 'CRITICAL_STUN' && m.level === 'MID'),
    lows: roots.filter((m) => m.level === 'LOW'),
    rushes: roots.filter((m) => m.advance >= 1),
    throws: throws.filter((m) => m.type !== 'LOW_THROW'),
    lowThrows: throws.filter((m) => m.type === 'LOW_THROW'),
    holds: all.filter((m): m is HoldMove => m.kind === 'hold'),
  };
}

type Choice = 'string' | 'throw' | 'stun' | 'launcher' | 'low' | 'rush' | 'guard' | 'sidestep' | 'retreat' | 'approach';

export class AiController {
  private readonly history: Snapshot[] = [];
  private readonly repertoires = new Map<string, Repertoire>();
  private plan: PlanStep[] = [];
  private stringQueue: Command[] = [];
  private guardFrames = 0;
  private guardLow = false;
  private pause = 20;
  private judgedStrike = -1;
  private judgedStun = -1;
  private judgedOpening = -1;
  private pressedFor = -1;

  constructor(
    private readonly data: GameData,
    private readonly rng: Rng,
    private readonly difficulty: Difficulty,
    private readonly behavior: DummyBehavior = 'cpu',
  ) {}

  next(state: MatchState, index: PlayerIndex): RawInput {
    const self = state.fighters[index];
    const foe = state.fighters[other(index)];
    this.history.push({ action: foe.action, serial: foe.actionSerial, moveId: foe.moveId });
    if (this.history.length > 40) this.history.shift();
    if (state.phase !== 'FIGHT' || state.hitstop > 0) return EMPTY_INPUT;
    const right = facesRight(state, index);
    if (this.behavior !== 'cpu') return this.dummy(self, foe, right);
    return this.think(state, self, foe, right);
  }

  private repertoire(charId: string): Repertoire {
    const cached = this.repertoires.get(charId);
    if (cached) return cached;
    const built = buildRepertoire(this.data.characters[charId]!);
    this.repertoires.set(charId, built);
    return built;
  }

  private pick<T>(items: readonly T[]): T | undefined {
    return items[Math.floor(this.rng.next() * items.length)];
  }

  private strikeOf(fighter: FighterState): StrikeMove | null {
    const move = fighter.moveId ? this.data.characters[fighter.charId]?.moves[fighter.moveId] : undefined;
    return fighter.action === 'STRIKE' && move?.kind === 'strike' ? move : null;
  }

  // --- training dummy ------------------------------------------------------

  private dummy(self: FighterState, foe: FighterState, right: boolean): RawInput {
    if (this.behavior === 'crouch') return toRawInput(2, null, right);
    if (this.behavior === 'stand') return EMPTY_INPUT;
    if (this.plan.length > 0) return this.runPlan(right);
    const strike = this.strikeOf(foe);
    if (this.behavior === 'randomHold') {
      if (strike && foe.actionSerial !== this.judgedStrike) {
        this.judgedStrike = foe.actionSerial;
        if (this.rng.chance(0.7)) this.planHold(self, strike, 0.6);
      }
      return this.plan.length > 0 ? this.runPlan(right) : EMPTY_INPUT;
    }
    return toRawInput(strike?.level === 'LOW' ? 2 : 5, 'H', right);
  }

  // --- CPU -----------------------------------------------------------------

  private think(state: MatchState, self: FighterState, foe: FighterState, right: boolean): RawInput {
    const skill = SKILLS[this.difficulty];
    if (self.action === 'STRIKE') return this.continueString(self, right);
    if (self.action === 'CRITICAL_STUN') this.considerStunHold(self, foe, skill);
    if (this.plan.length > 0) return this.runPlan(right);
    if (self.action === 'KNOCKDOWN') return toRawInput(5, state.frame % 8 < 2 && skill.combo > 0.5 ? 'H' : null, right);
    if (self.action === 'BLOCKSTUN') return toRawInput(this.guardLow ? 2 : 5, 'H', right);
    if (!isNeutral(self)) {
      this.stringQueue = [];
      return EMPTY_INPUT;
    }

    const distance = planarDistance(self.pos, foe.pos);
    const seen = this.history[Math.max(0, this.history.length - 1 - skill.reaction)];
    this.reactToStrike(self, foe, seen, distance, skill);
    if (this.plan.length > 0) return this.runPlan(right);
    if (this.guardFrames > 0) {
      this.guardFrames -= 1;
      return toRawInput(this.guardLow ? 2 : 5, 'H', right);
    }
    if (this.exploitOpening(self, foe, seen, distance, skill)) return this.runPlan(right);

    this.pause -= 1;
    if (this.pause > 0) return this.drift(distance, state.frame, right);
    this.pause = Math.round(this.rng.range(...skill.pause));
    this.act(self, this.choose(distance), distance);
    return this.plan.length > 0 ? this.runPlan(right) : EMPTY_INPUT;
  }

  private runPlan(right: boolean): RawInput {
    const [step, ...rest] = this.plan;
    if (!step) return EMPTY_INPUT;
    this.plan = step.frames > 1 ? [{ ...step, frames: step.frames - 1 }, ...rest] : rest;
    return toRawInput(step.dir, step.button, right);
  }

  private startString(commands: readonly Command[]): void {
    const [first, ...rest] = commands;
    if (!first) return;
    this.plan = planCommand(first);
    this.stringQueue = rest;
  }

  /** Feed the next hit of a string while the current one is active. */
  private continueString(self: FighterState, right: boolean): RawInput {
    if (this.plan.length > 0) return this.runPlan(right);
    const move = this.strikeOf(self);
    const next = this.stringQueue[0];
    if (!move || !next || self.frame < move.frames.startup || this.pressedFor === self.actionSerial) return EMPTY_INPUT;
    this.pressedFor = self.actionSerial;
    this.stringQueue = this.stringQueue.slice(1);
    const commit = self.contact || this.rng.chance(0.3);
    if (!commit || !this.rng.chance(SKILLS[this.difficulty].combo)) {
      this.stringQueue = [];
      return EMPTY_INPUT;
    }
    this.plan = planCommand(next);
    return this.runPlan(right);
  }

  private planHold(self: FighterState, strike: StrikeMove | null, accuracy: number, delay = 0): void {
    const { holds } = this.repertoire(self.charId);
    const correct = holds.filter((h) => {
      if (!strike) return false;
      if (strike.level === 'HIGH') return h.type === 'HOLD_HIGH';
      if (strike.level === 'LOW') return h.type === 'HOLD_LOW';
      return h.type === 'HOLD_MID' || h.type === (strike.limb === 'P' ? 'HOLD_MID_P' : 'HOLD_MID_K');
    });
    const hold = this.rng.chance(accuracy) ? (correct[0] ?? this.pick(holds)) : this.pick(holds);
    if (!hold) return;
    const wait: PlanStep[] = delay > 0 ? [{ dir: 5, button: null, frames: delay }] : [];
    this.plan = [...wait, ...planCommand(hold.commands[0]!)];
  }

  private considerStunHold(self: FighterState, foe: FighterState, skill: SkillProfile): void {
    if (this.judgedStun === self.actionSerial) return;
    this.judgedStun = self.actionSerial;
    this.plan = [];
    if (this.rng.chance(skill.stunHold)) {
      this.planHold(self, this.strikeOf(foe), skill.read * 0.5, Math.round(this.rng.range(5, 14)));
    }
  }

  private reactToStrike(
    self: FighterState,
    foe: FighterState,
    seen: Snapshot | undefined,
    distance: number,
    skill: SkillProfile,
  ): void {
    const strike = this.strikeOf(foe);
    const noticed = seen?.action === 'STRIKE' && seen.serial === foe.actionSerial;
    // A string is read as a whole: having seen its previous hit is enough to brace for the next.
    const inString = seen?.action === 'STRIKE' && foe.action === 'STRIKE';
    if (!strike || (!noticed && !inString) || distance > 2.4 || this.judgedStrike === foe.actionSerial) return;
    this.judgedStrike = foe.actionSerial;
    const option = this.rng.weighted<'guard' | 'hold' | 'step' | 'none'>([
      ['guard', skill.guard],
      ['hold', skill.hold],
      ['step', skill.sidestep],
      ['none', Math.max(0.02, 1 - skill.guard - skill.hold - skill.sidestep)],
    ]);
    if (option === 'guard') {
      const isLow = strike.level === 'LOW';
      this.guardLow = this.rng.chance(skill.read) ? isLow : !isLow;
      this.guardFrames = strike.frames.startup + 8;
    } else if (option === 'hold') {
      this.planHold(self, strike, skill.read);
    } else if (option === 'step') {
      this.planSidestep();
    }
  }

  private planSidestep(): void {
    const dir: Direction = this.rng.chance(0.5) ? 8 : 2;
    this.plan = [
      { dir, button: null, frames: 2 },
      { dir: 5, button: null, frames: 2 },
      { dir, button: null, frames: 1 },
      { dir: 5, button: null, frames: 1 },
    ];
  }

  /** Punish recoveries, throw holds and extend combos. Returns true when a plan was made. */
  private exploitOpening(
    self: FighterState,
    foe: FighterState,
    seen: Snapshot | undefined,
    distance: number,
    skill: SkillProfile,
  ): boolean {
    if (this.judgedOpening === foe.actionSerial || distance > MID_RANGE) return false;
    const rep = this.repertoire(self.charId);
    if (foe.action === 'CRITICAL_STUN' || foe.action === 'WALL_SPLAT') {
      this.judgedOpening = foe.actionSerial;
      if (!this.rng.chance(skill.combo)) return false;
      const starter = this.pick(foe.stunCount >= 2 || this.rng.chance(0.55) ? rep.launchers : rep.stuns);
      if (starter) this.startString([starter.commands[0]!]);
      return this.plan.length > 0;
    }
    if (foe.action === 'LAUNCHED' && foe.vel.y < 2.5 && distance < 1.9) {
      this.judgedOpening = foe.actionSerial;
      if (!this.rng.chance(skill.combo)) return false;
      const best = [...rep.strings].sort((a, b) => b.finisher.damage - a.finisher.damage)[0];
      if (best) this.startString(best.commands);
      return this.plan.length > 0;
    }
    const strike = this.strikeOf(foe);
    const recovering = strike !== null && foe.frame >= strike.frames.startup + strike.frames.active;
    const noticed = seen?.serial === foe.actionSerial;
    const whiffedHold = foe.action === 'HOLD' && noticed;
    if ((!recovering && !whiffedHold) || distance > CLOSE_RANGE) return false;
    this.judgedOpening = foe.actionSerial;
    if (!this.rng.chance(skill.punish)) return false;
    const grab = this.pick(rep.throws.filter((t) => t.frames.startup < 8));
    if (grab) this.plan = planCommand(grab.commands[0]!);
    return grab !== undefined;
  }

  private drift(distance: number, frame: number, right: boolean): RawInput {
    if (distance > MID_RANGE) return toRawInput(6, null, right);
    // Shuffle in and out instead of standing still.
    const phase = Math.floor(frame / 24) % 4;
    return toRawInput(phase === 1 ? 6 : phase === 3 ? 4 : 5, null, right);
  }

  private choose(distance: number): Choice {
    if (distance > 3.4) return this.rng.weighted<Choice>([['approach', 7], ['rush', 2], ['sidestep', 1]]);
    if (distance > CLOSE_RANGE + 0.35) {
      return this.rng.weighted<Choice>([['rush', 4], ['approach', 4], ['stun', 3], ['sidestep', 1.5], ['guard', 1.5]]);
    }
    return this.rng.weighted<Choice>([
      ['string', 6],
      ['throw', 3],
      ['stun', 3],
      ['low', 1.6],
      ['launcher', 1.2],
      ['guard', 1.6],
      ['sidestep', 0.9],
      ['retreat', 0.8],
    ]);
  }

  private act(self: FighterState, choice: Choice, distance: number): void {
    const rep = this.repertoire(self.charId);
    const perform = (move: StrikeMove | ThrowMove | undefined): void => {
      if (move) this.startString([move.commands[move.commands.length - 1]!]);
    };
    switch (choice) {
      case 'string':
        return this.startString(this.pick(rep.strings)?.commands ?? []);
      case 'throw':
        return perform(this.rng.chance(0.8) ? this.pick(rep.throws) : this.pick(rep.lowThrows));
      case 'stun':
        return perform(this.pick(rep.stuns));
      case 'low':
        return perform(this.pick(rep.lows));
      case 'launcher':
        return perform(this.pick(rep.launchers));
      case 'rush':
        return perform(this.pick(rep.rushes));
      case 'sidestep':
        return this.planSidestep();
      case 'guard':
        this.guardLow = this.rng.chance(0.25);
        this.guardFrames = Math.round(this.rng.range(14, 34));
        return;
      case 'retreat':
        this.plan = [{ dir: 4, button: null, frames: 14 }];
        return;
      case 'approach':
        this.plan = [
          { dir: 6, button: null, frames: 2 },
          { dir: 5, button: null, frames: 2 },
          { dir: 6, button: null, frames: Math.max(6, Math.round((distance - 1.1) * 13)) },
        ];
    }
  }
}
