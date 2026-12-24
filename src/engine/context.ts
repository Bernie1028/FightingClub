import type { CharacterDef, FighterState, GameData, GameEvent, MatchState, Move, PlayerIndex, StrikeMove } from './types';

/**
 * Working context of a single tick. `state` is a private clone made by stepMatch, so the
 * engine modules may update it in place while callers only ever see immutable snapshots.
 */
export interface TickContext {
  readonly data: GameData;
  readonly state: MatchState;
}

export const other = (index: PlayerIndex): PlayerIndex => (index === 0 ? 1 : 0);

export const emit = (ctx: TickContext, event: GameEvent): void => {
  ctx.state.events.push(event);
};

export function defOf(ctx: TickContext, fighter: FighterState): CharacterDef {
  const def = ctx.data.characters[fighter.charId];
  if (!def) throw new Error(`Unknown character "${fighter.charId}"`);
  return def;
}

export function currentMove(ctx: TickContext, fighter: FighterState): Move | null {
  return fighter.moveId ? (defOf(ctx, fighter).moves[fighter.moveId] ?? null) : null;
}

export function currentStrike(ctx: TickContext, fighter: FighterState): StrikeMove | null {
  if (fighter.action !== 'STRIKE') return null;
  const move = currentMove(ctx, fighter);
  return move?.kind === 'strike' ? move : null;
}

/** Whether moving right on screen means moving toward the opponent. */
export function facesRight(state: MatchState, index: PlayerIndex): boolean {
  const self = state.fighters[index].pos;
  const foe = state.fighters[other(index)].pos;
  return (foe.x - self.x) * state.viewRight.x + (foe.z - self.z) * state.viewRight.z >= 0;
}
