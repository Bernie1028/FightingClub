import { GAME_DATA } from '../../data/gameData';
import type { PlayerIndex } from '../../engine/types';
import { useAppStore } from '../../state/appStore';
import { useHudStore } from '../../state/hudStore';
import { CHARACTER_ART } from '../labels';
import { FightPanels } from './FightPanels';

const PLAYERS = [0, 1] as const;
const ROUNDS_TO_WIN = 2;
const LOW_HEALTH = 0.25;
const TIMER_WARNING = 10;

function RoundPips({ wins, isRight }: { wins: number; isRight: boolean }) {
  return (
    <span className={`flex gap-2 ${isRight ? 'flex-row-reverse' : ''}`} role="img" aria-label={`拿下 ${wins} 局`}>
      {Array.from({ length: ROUNDS_TO_WIN }, (_, i) => (
        <i key={i} className={`round-pip ${i < wins ? 'round-pip-won' : ''}`} />
      ))}
    </span>
  );
}

function HealthBar({ player }: { player: PlayerIndex }) {
  const hp = useHudStore((s) => s.hp[player]);
  const wins = useHudStore((s) => s.wins[player]);
  const charId = useAppStore((s) => s.setup.characters[player]);
  const { baseHp } = GAME_DATA.system;
  const art = CHARACTER_ART[charId]!;
  const isRight = player === 1;
  // Both bars drain toward the timer in the middle.
  const scale = { transform: `scaleX(${hp / baseHp})`, transformOrigin: isRight ? 'left' : 'right' };
  return (
    <div className={`flex min-w-0 flex-1 items-start gap-3 ${isRight ? 'flex-row-reverse' : ''}`}>
      <div
        aria-hidden
        className={`hud-face ${isRight ? '-scale-x-100' : ''}`}
        style={{ backgroundImage: `url(${art.src})`, backgroundSize: art.face.size, backgroundPosition: art.face.position, borderColor: art.accent }}
      />
      <div className="min-w-0 flex-1">
        <div
          className={`health ${isRight ? 'health-right' : ''}`}
          role="meter"
          aria-label={`${player + 1}P 體力`}
          aria-valuemin={0}
          aria-valuemax={baseHp}
          aria-valuenow={hp}
        >
          <div className="health-trail" style={scale} />
          <div className={`health-fill ${hp <= baseHp * LOW_HEALTH ? 'health-low' : ''}`} style={scale} />
          {/* Remounts on every change of health, which restarts its flash. */}
          {hp < baseHp && <div key={hp} className="health-hit" />}
        </div>
        <div className={`mt-1.5 flex items-center gap-3 ${isRight ? 'flex-row-reverse' : ''}`}>
          <span className="hud-text truncate font-serif text-lg">{GAME_DATA.characters[charId]!.name}</span>
          <RoundPips wins={wins} isRight={isRight} />
        </div>
      </div>
    </div>
  );
}

function Timer() {
  const timer = useHudStore((s) => s.timer);
  const isLate = timer !== null && timer <= TIMER_WARNING;
  return (
    <div className={`hud-timer hud-text font-serif text-5xl leading-none tabular-nums ${isLate ? 'text-lantern' : ''}`}>{timer ?? '∞'}</div>
  );
}

function SideFeed({ player }: { player: PlayerIndex }) {
  const combo = useHudStore((s) => s.combos[player]);
  const callouts = useHudStore((s) => s.callouts);
  const isRight = player === 1;
  return (
    <div className={`absolute top-36 flex flex-col gap-1 ${isRight ? 'right-[4vw] items-end' : 'left-[4vw] items-start'}`}>
      {callouts
        .filter((c) => c.player === player)
        .map((c) => (
          <div key={c.id} className={`callout callout-${c.tone} ${isRight ? 'callout-right' : ''}`}>
            <span>{c.text}</span>
          </div>
        ))}
      {combo && combo.hits > 1 && (
        <div className={`hud-text leading-none ${isRight ? 'text-right' : ''}`}>
          <span key={combo.hits} className="combo-count">{combo.hits}</span>
          <span className="ml-2 font-serif text-xl">HITS</span>
          <p className="mt-1 text-sm text-moon tabular-nums">傷害 {combo.damage}</p>
        </div>
      )}
    </div>
  );
}

function Announcer() {
  const message = useHudStore((s) => s.announcement);
  if (!message) return null;
  return (
    <div key={message.id} role="status" className={`announce announce-${message.tone}`}>
      {message.text}
      {message.sub && <span className="mt-3 block text-3xl tracking-[0.4em] text-moon">{message.sub}</span>}
    </div>
  );
}

const PAD_HINTS = [['Select', '招式表'], ['L3', '幀數'], ['R3', '判定框'], ['Start', '暫停']] as const;
const KEY_HINTS = [['1', '招式表'], ['2', '幀數'], ['3', '判定框'], ['4', '按鍵'], ['Esc', '暫停']] as const;

function KeyHints() {
  const isPad = useAppStore((s) => s.device === 'gamepad');
  return (
    <ul className="hud-text absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-4 text-xs whitespace-nowrap">
      {(isPad ? PAD_HINTS : KEY_HINTS).map(([key, name]) => (
        <li key={key}>
          <kbd className="key">{key}</kbd> {name}
        </li>
      ))}
    </ul>
  );
}

export function FightHud() {
  const isPaused = useAppStore((s) => s.paused);
  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${isPaused ? 'invisible' : ''}`}>
      <div className="flex items-start gap-4 px-[3vw] pt-5">
        <HealthBar player={0} />
        <Timer />
        <HealthBar player={1} />
      </div>
      {PLAYERS.map((player) => (
        <SideFeed key={player} player={player} />
      ))}
      <Announcer />
      <FightPanels />
      <KeyHints />
    </div>
  );
}
