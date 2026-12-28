import { isNeutral } from '../engine/stateMachine';
import type { GameData, MatchState, PlayerIndex } from '../engine/types';
import type { LastExchange } from '../state/hudStore';

/** Measures real frame advantage after each hit or block, hitstop excluded. */
export class FrameMeter {
  private exchange: LastExchange | null = null;
  private attacker: PlayerIndex = 0;
  private ticks = 0;
  private free: [number | null, number | null] = [null, null];
  private measuring = false;

  constructor(private readonly data: GameData) {}

  /** Returns the latest exchange when it changed this tick, otherwise null. */
  tick(state: MatchState): LastExchange | null {
    const exchange = this.measure(state);
    // Fighters are replaced between rounds, so an advantage across them means nothing.
    if (state.events.some((e) => e.type === 'ko' || e.type === 'timeUp' || e.type === 'roundIntro')) this.measuring = false;
    return exchange;
  }

  private measure(state: MatchState): LastExchange | null {
    for (const event of state.events) {
      if (event.type === 'hit' || event.type === 'block' || event.type === 'guardBreak') {
        return this.begin(state, event.attacker, event.type === 'hit' ? 'hit' : 'block');
      }
      if (event.type === 'holdSuccess' || event.type === 'throwStart') this.measuring = false;
    }
    if (!this.measuring || !this.exchange || state.hitstop > 0) return null;
    this.ticks += 1;
    for (const index of [0, 1] as const) {
      if (this.free[index] === null && isNeutral(state.fighters[index])) this.free[index] = this.ticks;
    }
    const mine = this.free[this.attacker];
    const theirs = this.free[this.attacker === 0 ? 1 : 0];
    if (mine === null || theirs === null) return null;
    this.measuring = false;
    this.exchange = { ...this.exchange, advantage: theirs - mine };
    return this.exchange;
  }

  private begin(state: MatchState, attacker: PlayerIndex, result: 'hit' | 'block'): LastExchange | null {
    const fighter = state.fighters[attacker];
    const move = fighter.moveId ? this.data.characters[fighter.charId]?.moves[fighter.moveId] : undefined;
    if (move?.kind !== 'strike') return null;
    this.attacker = attacker;
    this.ticks = 0;
    this.free = [null, null];
    this.measuring = true;
    this.exchange = { name: move.name, notation: move.notation, ...move.frames, damage: move.damage, result, advantage: null };
    return this.exchange;
  }
}
