/** Which sounds a combat event makes. Pure, so the mapping can be tested without audio. */
import type { GameData, GameEvent, MatchState } from '../engine/types';
import type { SfxId } from './sfx';

export interface Cue {
  id: SfxId;
  delay?: number;
  gain?: number;
}

const HEAVY_STARTUP = 14;

export function cuesFor(event: GameEvent, state: MatchState, data: GameData): Cue[] {
  switch (event.type) {
    case 'roundIntro':
      return [{ id: 'taiko' }, { id: 'taiko', delay: 0.18, gain: 0.7 }];
    case 'fight':
      return [{ id: 'gong', gain: 0.8 }, { id: 'taiko' }];
    case 'strikeStart': {
      const move = data.characters[state.fighters[event.fighter].charId]?.moves[event.moveId];
      const startup = move?.kind === 'strike' ? move.frames.startup : 10;
      // The swing peaks just before the active frames.
      return [{ id: startup >= HEAVY_STARTUP ? 'swingHeavy' : 'swingLight', delay: Math.max(0, startup / 60 - 0.09) }];
    }
    case 'hit':
      if (event.counter === 'HI_COUNTER') return [{ id: 'hitHiCounter' }];
      if (event.counter === 'COUNTER') return [{ id: 'hitCounter' }];
      return [{ id: event.heavy ? 'hitHeavy' : 'hitLight' }];
    case 'block':
      return [{ id: 'block' }];
    case 'guardBreak':
      return [{ id: 'guardBreak' }];
    case 'armor':
      return [{ id: 'armor' }];
    case 'holdSuccess':
      return [{ id: 'hold' }, { id: 'grab', delay: 0.05 }];
    case 'throwStart':
      return event.counter === 'NORMAL' ? [{ id: 'grab' }] : [{ id: 'grab' }, { id: 'hitCounter', gain: 0.6 }];
    case 'throwImpact': {
      const outcome = state.grapple?.outcome;
      return [{ id: outcome === 'STAGGER' || outcome === 'PULL_CLOSE' ? 'hitHeavy' : 'slam' }];
    }
    case 'throwClash':
      return [{ id: 'clash' }];
    case 'wallHit':
      return [{ id: 'wall' }];
    case 'lanternBreak':
      return [{ id: 'stone' }];
    case 'railBreak':
      return [{ id: 'railBreak' }];
    case 'dropLand':
      return [{ id: 'fallLand' }];
    case 'land':
      return [{ id: 'land', gain: event.heavy ? 1 : 0.6 }];
    case 'sidestep':
      return [{ id: 'step' }];
    case 'ko':
      return [{ id: 'hitHiCounter' }, { id: 'gong', delay: 0.25 }];
    case 'timeUp':
      return [{ id: 'gong' }];
    case 'matchEnd':
      return [{ id: 'taiko', delay: 0.3 }, { id: 'taiko', delay: 0.55 }, { id: 'gong', delay: 0.8, gain: 0.7 }];
    case 'launch':
    case 'roundEnd':
      return [];
  }
}
