/** Turns a buffered command into a concrete move for a character. */
import type { BufferedCommand } from '../core/InputBuffer';
import type { CharacterDef, Command, CommandButton, Direction, Move, StrikeMove } from './types';

/**
 * Nearby directions accepted when a character has no exact match, so sloppy diagonals still
 * give the expected command (e.g. 8H → high hold, 3T → low throw).
 */
const DIRECTION_FALLBACK: Readonly<Partial<Record<CommandButton, Partial<Record<Direction, Direction[]>>>>> = {
  H: { 8: [7], 9: [7], 3: [1] },
  T: { 1: [2], 3: [2], 9: [6] },
  K: { 1: [2] },
  PK: { 1: [4], 7: [4] },
};

function matches(command: Command, buffered: BufferedCommand, dir: Direction, running: boolean): boolean {
  if (command.button !== buffered.button) return false;
  if (command.motion) {
    return buffered.motions.includes(command.motion) || (command.motion === '66' && running);
  }
  return command.dir === null || command.dir === dir;
}

export interface CommandContext {
  running: boolean;
  backTurned: boolean;
}

export function resolveRootMove(def: CharacterDef, buffered: BufferedCommand, context: CommandContext): Move | null {
  const candidates = def.rootMoveIds
    .map((id) => def.moves[id]!)
    .filter((move) => (move.kind === 'strike' ? move.requiresBackTurned === context.backTurned : !context.backTurned));
  const directions = [buffered.dir, ...(DIRECTION_FALLBACK[buffered.button]?.[buffered.dir] ?? [])];
  let plain: Move | null = null;
  for (const dir of directions) {
    for (const move of candidates) {
      const command = move.commands.find((c) => matches(c, buffered, dir, context.running));
      if (!command) continue;
      if (command.motion || command.dir !== null) return move;
      plain ??= move;
    }
  }
  return plain;
}

export function resolveFollowUp(move: StrikeMove, buffered: BufferedCommand): string | null {
  const specific = move.followUps.find(
    ({ command }) => command.dir !== null && matches(command, buffered, buffered.dir, false),
  );
  const plain = move.followUps.find(({ command }) => command.dir === null && command.button === buffered.button);
  return (specific ?? plain)?.moveId ?? null;
}
