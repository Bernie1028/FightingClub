import aoArt from '../../images/ao_kannazuki_final.png';
import scarlettArt from '../../images/scarlett_walker_final.png';
import type { Difficulty, DummyBehavior } from '../engine/aiController';
import type { ActionId, CharacterDef, HitReaction, Move } from '../engine/types';
import type { GameMode } from '../state/appStore';

export const MODES: readonly { id: GameMode; name: string; hint: string }[] = [
  { id: 'cpu', name: '單人對戰', hint: '對戰電腦，三戰兩勝' },
  { id: 'versus', name: '本機雙人', hint: '同一台電腦，鍵盤或手把對打' },
  { id: 'practice', name: '練習模式', hint: '不限時，可指定木樁行為' },
];

export const DIFFICULTIES: readonly { id: Difficulty; name: string }[] = [
  { id: 'easy', name: '簡易' },
  { id: 'normal', name: '普通' },
  { id: 'hard', name: '困難' },
];

export const DUMMIES: readonly { id: DummyBehavior; name: string }[] = [
  { id: 'stand', name: '站立' },
  { id: 'crouch', name: '蹲下' },
  { id: 'guard', name: '持續防禦' },
  { id: 'randomHold', name: '隨機反擊' },
  { id: 'cpu', name: '電腦對打' },
];

interface Crop {
  size: string;
  position: string;
}

interface CharacterArt {
  src: string;
  tagline: string;
  accent: string;
  /** Crops of the 3:4 reference sheet, as background-size and background-position. */
  face: Crop;
  stance: Crop;
}

export const CHARACTER_ART: Readonly<Record<string, CharacterArt>> = {
  ao_kannazuki: {
    src: aoArt,
    tagline: '快、輕、擅長反擊',
    accent: '#8fc7ea',
    face: { size: '640%', position: '15.5% 23%' },
    stance: { size: '250%', position: '95% 28%' },
  },
  scarlett_walker: {
    src: scarlettArt,
    tagline: '重拳與摔技',
    accent: '#ff6a4a',
    face: { size: '640%', position: '18% 16.5%' },
    stance: { size: '250%', position: '95% 20%' },
  },
};

const REACTIONS: Readonly<Record<HitReaction, string>> = {
  CRITICAL_STUN: '暈眩',
  LOW_LAUNCH: '浮空',
  HIGH_LAUNCH: '大浮空',
  WALL_SPLAT: '擊飛・撞牆',
  WALL_BOUNCE: '擊飛・牆彈',
  KNOCKBACK: '擊飛',
  KNOCKDOWN: '倒地',
};

export const ACTIONS: Readonly<Record<ActionId, string>> = {
  IDLE: '站立',
  WALK: '移動',
  RUN: '衝刺',
  CROUCH: '蹲下',
  SIDESTEP: '橫移',
  BACKDASH: '後撤',
  STRIKE: '打擊',
  THROW: '投技',
  HOLD: '反擊',
  GRAPPLING: '摔技中',
  GRAPPLED: '被抓住',
  BLOCKSTUN: '格擋硬直',
  GUARD_BROKEN: '破防',
  HITSTUN: '受擊',
  CRITICAL_STUN: '暈眩',
  LAUNCHED: '浮空',
  KNOCKBACK: '擊飛',
  WALL_SPLAT: '貼牆',
  KNOCKDOWN: '倒地',
  GETUP: '起身',
  STAGE_DROP: '墜落',
  KO: 'K.O.',
  WIN: '勝利',
};

const LEVELS = { HIGH: '上', MID: '中', LOW: '下' } as const;
const HOLD_TARGETS = { HOLD_HIGH: '接上段', HOLD_MID: '接中段', HOLD_MID_P: '接中段拳', HOLD_MID_K: '接中段踢', HOLD_LOW: '接下段' } as const;

const signed = (n: number): string => (n > 0 ? `+${n}` : String(n));
const joinTags = (tags: readonly (string | false | null)[]): string => tags.filter(Boolean).join('・');

export interface MoveRow {
  id: string;
  name: string;
  notation: string;
  damage: number;
  frames: string;
  level: string;
  onBlock: string;
  onHit: string;
  tag: string;
}

/** Data uses 'PK' for the chord and omits the back-turned condition; players need both spelled out. */
function displayNotation(move: Move): string {
  const text = move.notation.replace(/PK/g, 'P+K');
  return move.kind === 'strike' && move.requiresBackTurned ? '背向 ' + text : text;
}

function rowFor(move: Move): MoveRow {
  const base = { id: move.id, name: move.name, notation: displayNotation(move), damage: move.damage };
  if (move.kind === 'hold') {
    return { ...base, frames: `${move.window[0]}–${move.window[1]}`, level: '反', onBlock: '—', onHit: '反擊', tag: HOLD_TARGETS[move.type] };
  }
  const frames = `${move.frames.startup}/${move.frames.active}/${move.frames.recovery}`;
  if (move.kind === 'throw') {
    const tag = joinTags([
      move.type === 'COMMAND_THROW' && '指令投',
      move.type === 'LOW_THROW' && '抓蹲姿',
      move.wallBonusDamage > 0 && `撞牆 +${move.wallBonusDamage}`,
    ]);
    return { ...base, frames, level: '投', onBlock: '—', onHit: '摔', tag };
  }
  const tag = joinTags([
    move.guardBreak && '破防',
    move.armor && `霸體 ${move.armor[0]}–${move.armor[1]}F`,
    move.airborne ? '避下段' : move.lowCrush && '避上段',
  ]);
  return { ...base, frames, level: LEVELS[move.level], onBlock: signed(move.onBlock), onHit: move.reaction ? REACTIONS[move.reaction] : signed(move.onHit), tag };
}

export function moveGroups(character: CharacterDef): { title: string; rows: MoveRow[] }[] {
  const all = Object.values(character.moves);
  const rows = (kind: Move['kind']): MoveRow[] => all.filter((m) => m.kind === kind).map(rowFor);
  return [
    { title: '打擊', rows: rows('strike') },
    { title: '投技', rows: rows('throw') },
    { title: '反擊技', rows: rows('hold') },
  ];
}
