/** HUD data. The game loop writes here only when a displayed value changes. */
import { create } from 'zustand';
import type { ActionId, PlayerIndex } from '../engine/types';

export type CalloutTone = 'counter' | 'hiCounter' | 'hold' | 'break' | 'stun' | 'danger' | 'drop' | 'throw';

export interface Callout {
  id: number;
  player: PlayerIndex;
  text: string;
  tone: CalloutTone;
}

export interface Combo {
  hits: number;
  damage: number;
}

export interface Announcement {
  id: number;
  text: string;
  sub?: string;
  tone: 'round' | 'fight' | 'ko';
}

export interface FrameReadout {
  action: ActionId;
  frame: number;
  total: number | null;
  move: string | null;
}

export interface LastExchange {
  name: string;
  notation: string;
  startup: number;
  active: number;
  recovery: number;
  damage: number;
  result: 'hit' | 'block';
  advantage: number | null;
}

interface HudState {
  hp: [number, number];
  timer: number | null;
  wins: [number, number];
  round: number;
  /** Combo landed BY each player. */
  combos: [Combo | null, Combo | null];
  callouts: Callout[];
  announcement: Announcement | null;
  winner: PlayerIndex | null;
  readouts: [FrameReadout, FrameReadout] | null;
  exchange: LastExchange | null;
}

export const EMPTY_HUD: HudState = {
  hp: [240, 240],
  timer: 60,
  wins: [0, 0],
  round: 1,
  combos: [null, null],
  callouts: [],
  announcement: null,
  winner: null,
  readouts: null,
  exchange: null,
};

export const useHudStore = create<HudState>()(() => EMPTY_HUD);
