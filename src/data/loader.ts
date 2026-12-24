/**
 * Validates the design JSON and normalises it into lookup tables for the engine.
 *
 * The JSON describes a string ("P, P, K") as one entry whose `frames`, `onBlock` and reaction
 * belong to the LAST hit. The loader expands entries into a tree of single hits so each hit
 * is its own StrikeMove linked through `followUps`.
 */
import type {
  CharacterDef,
  CharacterJson,
  Command,
  GameData,
  HoldJson,
  HoldMove,
  Move,
  StrikeJson,
  StrikeMove,
  ThrowJson,
  ThrowMove,
} from '../engine/types';
import {
  DEFAULT_ADVANCE,
  DEFAULT_GRAPPLE,
  DEFAULT_ON_HIT,
  DEFAULT_REACH,
  DEFAULT_STRIKE_ANIM,
  GRAPPLE_TUNING,
  STRIKE_TUNING,
  THROW_REACH,
} from './moveTuning';
import { commandKey, parseInput } from './notation';
import { movesSchema, stageSchema } from './schemas';

const ARMOR_WINDOW: readonly [number, number] = [6, 14];

function strikeLimb(command: Command): 'P' | 'K' {
  return command.button === 'K' ? 'K' : 'P';
}

function buildStrike(json: StrikeJson, hitIndex: number, steps: Command[]): StrikeMove {
  const isLast = hitIndex === steps.length - 1;
  const id = isLast ? json.id : `${json.id}#${hitIndex + 1}`;
  const tuning = STRIKE_TUNING[id] ?? {};
  const level = json.hitLevels[hitIndex]!;
  const limb = strikeLimb(steps[hitIndex]!);
  const properties = isLast ? (json.properties ?? []) : [];
  return {
    kind: 'strike',
    id,
    sourceId: json.id,
    name: json.name,
    notation: steps.slice(0, hitIndex + 1).map(commandKey).join(', '),
    commands: [],
    requiresBackTurned: false,
    level,
    limb,
    frames: json.frames,
    damage: json.damage[hitIndex]!,
    onBlock: json.onBlock,
    onHit: (isLast ? json.onHit : undefined) ?? DEFAULT_ON_HIT,
    reaction: isLast ? (json.hitReaction ?? null) : null,
    guardBreak: properties.includes('GUARD_BREAK'),
    lowCrush: properties.includes('LOW_CRUSH'),
    airborne: properties.includes('AIRBORNE_LOW_CRUSH'),
    armor: properties.includes('SUPER_ARMOR_6_14F') ? ARMOR_WINDOW : null,
    advance: json.advanceMeters && isLast ? json.advanceMeters : (tuning.advance ?? DEFAULT_ADVANCE),
    reach: tuning.reach ?? DEFAULT_REACH[limb],
    launchScale: tuning.launchScale ?? 1,
    anim: tuning.anim ?? DEFAULT_STRIKE_ANIM[limb][level],
    followUps: [],
  };
}

function buildStrikeTree(strikes: readonly StrikeJson[]): Record<string, StrikeMove> {
  const moves: Record<string, StrikeMove> = {};
  /** Maps a string prefix such as "P,P" to the move id of its last hit. */
  const prefixes = new Map<string, string>();
  const parsed = strikes
    .map((json) => ({ json, input: parseInput(json.input) }))
    .sort((a, b) => a.input.alternatives[0]!.length - b.input.alternatives[0]!.length);

  for (const { json, input } of parsed) {
    const steps = input.alternatives[0]!;
    if (steps.length !== json.damage.length) {
      throw new Error(`${json.id}: "${json.input}" has ${steps.length} commands but ${json.damage.length} hits`);
    }
    let parentId: string | null = null;
    steps.forEach((command, index) => {
      const prefix =
        (input.requiresBackTurned ? 'BT:' : '') + steps.slice(0, index + 1).map(commandKey).join(',');
      const existing = prefixes.get(prefix);
      if (existing) {
        parentId = existing;
        return;
      }
      const move = buildStrike(json, index, steps);
      const commands = index === 0 ? input.alternatives.map((alt) => alt[0]!) : [];
      moves[move.id] = { ...move, commands, requiresBackTurned: input.requiresBackTurned };
      prefixes.set(prefix, move.id);
      if (parentId) {
        const parent: StrikeMove = moves[parentId]!;
        moves[parentId] = { ...parent, followUps: [...parent.followUps, { command, moveId: move.id }] };
      }
      parentId = move.id;
    });
  }
  return withExtraFollowUps(moves);
}

function withExtraFollowUps(moves: Record<string, StrikeMove>): Record<string, StrikeMove> {
  return Object.fromEntries(
    Object.entries(moves).map(([id, move]) => {
      const extra = STRIKE_TUNING[id]?.extraFollowUps ?? [];
      return [id, { ...move, followUps: [...move.followUps, ...extra] }];
    }),
  );
}

function isThrow(json: ThrowJson | HoldJson): json is ThrowJson {
  return 'frames' in json;
}

function buildGrapple(json: ThrowJson | HoldJson): ThrowMove | HoldMove {
  const tuning = GRAPPLE_TUNING[json.id] ?? {};
  const { reach, ...spec } = tuning;
  const base = {
    ...DEFAULT_GRAPPLE[json.type],
    ...spec,
    id: json.id,
    name: json.name,
    notation: json.input,
    commands: parseInput(json.input).alternatives.map((alt) => alt[0]!),
    damage: json.damage,
  };
  if (isThrow(json)) {
    return {
      ...base,
      kind: 'throw',
      type: json.type,
      frames: json.frames,
      hiCounterDamage: json.hiCounterDamage ?? null,
      wallBonusDamage: json.wallBonusDamage ?? 0,
      reach: reach ?? THROW_REACH[json.type],
    };
  }
  return { ...base, kind: 'hold', type: json.type, window: json.activeWindow };
}

/** Motions beat directions, directions beat plain buttons. */
function specificity(move: Move): number {
  return Math.max(...move.commands.map((c) => (c.motion ? c.motion.length + 1 : c.dir !== null ? 1 : 0)));
}

function buildCharacter(json: CharacterJson): CharacterDef {
  const moves: Record<string, Move> = {
    ...buildStrikeTree(json.strikes),
    ...Object.fromEntries(json.throwsAndHolds.map((entry) => [entry.id, buildGrapple(entry)])),
  };
  const rootMoveIds = Object.values(moves)
    .filter((move) => move.commands.length > 0)
    .sort((a, b) => specificity(b) - specificity(a))
    .map((move) => move.id);
  return {
    id: json.id,
    name: json.name,
    nameEn: json.nameEn,
    profile: json.profile,
    stats: json.stats,
    moves,
    rootMoveIds,
  };
}

export function loadGameData(rawMoves: unknown, rawStage: unknown): GameData {
  const moves = movesSchema.parse(rawMoves);
  const stage = stageSchema.parse(rawStage);
  return {
    system: moves.system,
    characters: Object.fromEntries(moves.characters.map((c) => [c.id, buildCharacter(c)])),
    characterOrder: moves.characters.map((c) => c.id),
    tagCombos: moves.tagCombos,
    stage,
  };
}
