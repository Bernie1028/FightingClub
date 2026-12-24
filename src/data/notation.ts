/** Parser for the command notation used in moves_data.json ("P, P, 6P", "9K / 66K", "BT P"…). */
import type { Command, CommandButton, Direction, Motion } from '../engine/types';

export interface ParsedInput {
  requiresBackTurned: boolean;
  /** Each alternative is the list of commands that make up the string. */
  alternatives: Command[][];
}

const STEP_PATTERN = /^(\d*)(P\+K|P|K|H|T)$/;
const MOTIONS: readonly Motion[] = ['66', '63214', '41236'];

function parseStep(step: string): Command {
  const match = STEP_PATTERN.exec(step);
  if (!match) throw new Error(`Unsupported command notation: "${step}"`);
  const digits = match[1] ?? '';
  const button: CommandButton = match[2] === 'P+K' ? 'PK' : (match[2] as CommandButton);
  if (digits.length === 0) return { button, dir: null, motion: null };
  if (digits.length === 1) return { button, dir: Number(digits) as Direction, motion: null };
  const motion = MOTIONS.find((m) => m === digits);
  if (!motion) throw new Error(`Unsupported motion "${digits}" in "${step}"`);
  return { button, dir: null, motion };
}

export function parseInput(input: string): ParsedInput {
  const requiresBackTurned = input.startsWith('BT ');
  const body = requiresBackTurned ? input.slice(3) : input;
  const alternatives = body.split('/').map((alt) => alt.split(',').map((step) => parseStep(step.trim())));
  return { requiresBackTurned, alternatives };
}

export function commandKey(command: Command): string {
  return `${command.motion ?? command.dir ?? ''}${command.button}`;
}
