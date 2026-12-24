import type { PlayerIndex } from '../../engine/types';
import { DEBUG_COLORS } from '../../rendering/debugColors';
import { useAppStore } from '../../state/appStore';
import { type LastExchange, useHudStore } from '../../state/hudStore';
import { ControlsTable } from '../components/ControlsGuide';
import { MoveTable } from '../components/MoveTable';
import { ACTIONS } from '../labels';

function MovePanel({ player }: { player: PlayerIndex }) {
  const charId = useAppStore((s) => s.setup.characters[player]);
  return (
    <aside className={`panel pointer-events-auto absolute top-32 bottom-12 w-80 overflow-y-auto p-3 ${player === 0 ? 'left-3' : 'right-3'}`}>
      <MoveTable charId={charId} isDetailed={false} />
    </aside>
  );
}

function FighterReadout({ player }: { player: PlayerIndex }) {
  const readout = useHudStore((s) => s.readouts?.[player]);
  if (!readout) return null;
  return (
    <div className={`min-w-0 flex-1 ${player === 1 ? 'text-right' : ''}`}>
      <p className="text-mist">
        {player + 1}P　{ACTIONS[readout.action]}
      </p>
      <p className="tabular-nums">{readout.total ? `${Math.min(readout.frame, readout.total)} / ${readout.total}F` : '—'}</p>
      <p className="truncate text-moon">{readout.move ?? '　'}</p>
    </div>
  );
}

function ExchangeLine({ exchange }: { exchange: LastExchange }) {
  const { advantage } = exchange;
  const text = advantage === null ? '…' : `${advantage > 0 ? '+' : ''}${advantage}F`;
  return (
    <p className="flex flex-wrap gap-x-4 tabular-nums">
      <span>
        {exchange.name} <span className="text-moon">{exchange.notation}</span>
      </span>
      <span>
        發生 {exchange.startup}　持續 {exchange.active}　收招 {exchange.recovery}
      </span>
      <span>{exchange.result === 'hit' ? '命中' : '被防'}</span>
      <span className={advantage !== null && advantage < 0 ? 'text-lantern' : 'text-moon'}>差 {text}</span>
    </p>
  );
}

function FramePanel() {
  const exchange = useHudStore((s) => s.exchange);
  return (
    <aside className="panel absolute bottom-12 left-1/2 w-[36rem] max-w-[90vw] -translate-x-1/2 p-3 text-sm">
      <div className="flex gap-4">
        <FighterReadout player={0} />
        <FighterReadout player={1} />
      </div>
      <div className="mt-2 border-t border-line pt-2">
        {exchange ? <ExchangeLine exchange={exchange} /> : <p className="text-mist">命中或被防後，這裡會顯示實測幀差。</p>}
      </div>
    </aside>
  );
}

const BOX_NAMES: Readonly<Record<keyof typeof DEBUG_COLORS, string>> = {
  hurt: '受擊框',
  invulnerable: '無敵',
  startup: '發生中',
  hit: '攻擊判定',
  throw: '投技範圍',
  hold: '反擊窗格',
};

function BoxLegend() {
  return (
    <ul className="panel absolute top-28 left-1/2 flex -translate-x-1/2 gap-3 px-3 py-1.5 text-xs whitespace-nowrap">
      {(Object.keys(BOX_NAMES) as (keyof typeof BOX_NAMES)[]).map((id) => (
        <li key={id} className="flex items-center gap-1.5">
          <i className="size-2.5" style={{ background: DEBUG_COLORS[id] }} />
          {BOX_NAMES[id]}
        </li>
      ))}
    </ul>
  );
}

export function FightPanels() {
  const panels = useAppStore((s) => s.panels);
  const isVersus = useAppStore((s) => s.setup.mode === 'versus');
  return (
    <>
      {panels.moves && <MovePanel player={0} />}
      {panels.moves && isVersus && <MovePanel player={1} />}
      {panels.help && (
        <aside className="panel absolute right-3 bottom-12 p-4">
          <ControlsTable />
        </aside>
      )}
      {panels.frames && <FramePanel />}
      {panels.boxes && <BoxLegend />}
    </>
  );
}
