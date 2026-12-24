/** Translates engine state and events into HUD store updates. */
import { TICK_RATE } from '../core/GameLoop';
import type { FighterState, GameData, GameEvent, MatchState, PlayerIndex } from '../engine/types';
import { type Announcement, type CalloutTone, EMPTY_HUD, type FrameReadout, useHudStore } from '../state/hudStore';
import { FrameMeter } from './FrameMeter';

const CALLOUT_MS = 1100;
const COMBO_LINGER_MS = 900;
const READOUT_EVERY_TICKS = 4;

const foe = (index: PlayerIndex): PlayerIndex => (index === 0 ? 1 : 0);

export class HudPresenter {
  private nextId = 1;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private readonly comboTimers: [ReturnType<typeof setTimeout> | null, ReturnType<typeof setTimeout> | null] = [null, null];
  private meter: FrameMeter;
  showReadouts = false;

  constructor(private readonly data: GameData) {
    this.meter = new FrameMeter(data);
  }

  reset(state: MatchState): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.meter = new FrameMeter(this.data);
    useHudStore.setState({ ...EMPTY_HUD, hp: [state.fighters[0].hp, state.fighters[1].hp], timer: this.seconds(state) });
  }

  private seconds(state: MatchState): number | null {
    return state.config.practice ? null : Math.ceil(state.timer / TICK_RATE);
  }

  private later(ms: number, run: () => void): ReturnType<typeof setTimeout> {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, ms);
    this.timers.add(timer);
    return timer;
  }

  private callout(player: PlayerIndex, text: string, tone: CalloutTone): void {
    const id = this.nextId++;
    const { callouts } = useHudStore.getState();
    useHudStore.setState({ callouts: [...callouts.filter((c) => c.player !== player).slice(-3), { id, player, text, tone }] });
    this.later(CALLOUT_MS, () => {
      useHudStore.setState((s) => ({ callouts: s.callouts.filter((c) => c.id !== id) }));
    });
  }

  private announce(message: Omit<Announcement, 'id'>, ms: number): void {
    const id = this.nextId++;
    useHudStore.setState({ announcement: { id, ...message } });
    this.later(ms, () => {
      if (useHudStore.getState().announcement?.id === id) useHudStore.setState({ announcement: null });
    });
  }

  private updateCombo(state: MatchState, defender: PlayerIndex): void {
    const attacker = foe(defender);
    const { comboHits, comboDamage } = state.fighters[defender];
    if (comboHits < 1) return;
    const combos = [...useHudStore.getState().combos] as ReturnType<typeof useHudStore.getState>['combos'];
    combos[attacker] = { hits: comboHits, damage: comboDamage };
    useHudStore.setState({ combos });
    const running = this.comboTimers[attacker];
    if (running) clearTimeout(running);
    this.comboTimers[attacker] = this.later(COMBO_LINGER_MS + 700, () => {
      const next = [...useHudStore.getState().combos] as typeof combos;
      next[attacker] = null;
      useHudStore.setState({ combos: next });
    });
  }

  handleEvent(event: GameEvent, state: MatchState): void {
    switch (event.type) {
      case 'roundIntro':
        useHudStore.setState({ round: event.round, wins: [...state.wins], combos: [null, null], callouts: [] });
        return this.announce({ text: `ROUND ${event.round}`, tone: 'round' }, state.round === 1 ? 2000 : 1100);
      case 'fight':
        return this.announce({ text: 'FIGHT!', tone: 'fight' }, 800);
      case 'hit':
        if (event.counter === 'HI_COUNTER') this.callout(event.attacker, 'HI COUNTER', 'hiCounter');
        else if (event.counter === 'COUNTER') this.callout(event.attacker, 'COUNTER HIT', 'counter');
        else if (event.stun) this.callout(event.attacker, 'CRITICAL STUN', 'stun');
        return this.updateCombo(state, event.defender);
      case 'guardBreak':
        return this.callout(event.attacker, 'GUARD BREAK', 'break');
      case 'holdSuccess':
        return this.callout(event.fighter, 'HOLD!', 'hold');
      case 'throwStart':
        if (event.counter === 'HI_COUNTER') this.callout(event.attacker, 'HI COUNTER THROW', 'hiCounter');
        else if (event.counter === 'COUNTER') this.callout(event.attacker, 'COUNTER THROW', 'counter');
        return;
      case 'throwImpact':
        return this.updateCombo(state, event.defender);
      case 'wallHit':
        this.callout(foe(event.defender), `WALL +${event.damage}`, 'danger');
        return this.updateCombo(state, event.defender);
      case 'lanternBreak':
        this.callout(foe(event.defender), `LANTERN CRASH +${event.damage}`, 'danger');
        return this.updateCombo(state, event.defender);
      case 'railBreak':
        this.callout(foe(event.defender), `DANGER ZONE +${event.damage}`, 'danger');
        return this.updateCombo(state, event.defender);
      case 'dropLand':
        this.callout(foe(event.defender), `FALL +${event.damage}`, 'danger');
        return this.updateCombo(state, event.defender);
      case 'ko':
        return this.announceKo(event.loser, state);
      case 'timeUp':
        return this.announce({ text: 'TIME UP', tone: 'ko' }, 2000);
      case 'roundEnd':
        useHudStore.setState({ wins: [...state.wins] });
        return;
      case 'matchEnd':
        useHudStore.setState({ winner: event.winner, wins: [...state.wins] });
        return;
      default:
    }
  }

  private announceKo(loser: PlayerIndex | 'DRAW', state: MatchState): void {
    if (loser === 'DRAW') return this.announce({ text: 'DOUBLE K.O.', tone: 'ko' }, 2200);
    const isPerfect = state.fighters[foe(loser)].hp === this.data.system.baseHp;
    this.announce({ text: 'K.O.', ...(isPerfect ? { sub: 'PERFECT' } : {}), tone: 'ko' }, 2200);
  }

  private readout(fighter: FighterState): FrameReadout {
    const move = fighter.moveId ? this.data.characters[fighter.charId]?.moves[fighter.moveId] : undefined;
    return {
      action: fighter.action,
      frame: Math.max(0, fighter.frame),
      total: Number.isFinite(fighter.duration) ? fighter.duration : null,
      move: move ? `${move.notation} ${move.name}` : null,
    };
  }

  /** Called once per tick, after events. */
  sync(state: MatchState): void {
    const current = useHudStore.getState();
    const [a, b] = state.fighters;
    if (current.hp[0] !== a.hp || current.hp[1] !== b.hp) useHudStore.setState({ hp: [a.hp, b.hp] });
    const timer = this.seconds(state);
    if (current.timer !== timer) useHudStore.setState({ timer });
    const exchange = this.meter.tick(state);
    if (exchange) useHudStore.setState({ exchange });
    if (this.showReadouts && state.frame % READOUT_EVERY_TICKS === 0) {
      useHudStore.setState({ readouts: [this.readout(a), this.readout(b)] });
    }
  }

  dispose(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
  }
}
