import { DUO_KEYS_P1, DUO_KEYS_P2, type GameAction, type KeyBindings, keyLabel, PAD_LABELS, SOLO_KEYS } from '../../input/bindings';
import { useAppStore } from '../../state/appStore';

const ACTION_ROWS: readonly { action: GameAction; name: string }[] = [
  { action: 'p', name: 'P　拳' },
  { action: 'k', name: 'K　踢' },
  { action: 'h', name: 'H　防禦・反擊' },
  { action: 't', name: 'T　投技' },
  { action: 'pk', name: 'P+K　重擊' },
  { action: 'step', name: '橫移' },
];

const keysFor = (bindings: KeyBindings, action: GameAction): string => bindings[action].map(keyLabel).join('　');
const moveKeys = (bindings: KeyBindings): string =>
  (['up', 'left', 'down', 'right'] as const).map((a) => keyLabel(bindings[a][0]!)).join(' ');

function Row({ name, cells }: { name: string; cells: readonly string[] }) {
  return (
    <tr className="border-t border-line">
      <th scope="row" className="py-1.5 pr-6 text-left font-normal whitespace-nowrap text-mist">{name}</th>
      {cells.map((cell, i) => (
        <td key={i} className="py-1.5 pr-6 whitespace-nowrap">{cell}</td>
      ))}
    </tr>
  );
}

/** Key table for the current mode. Adds the pad column when a pad was used last. */
export function ControlsTable() {
  const isVersus = useAppStore((s) => s.setup.mode === 'versus');
  const isPad = useAppStore((s) => s.device === 'gamepad');
  const keyboards = isVersus ? [DUO_KEYS_P1, DUO_KEYS_P2] : [SOLO_KEYS];
  const heads = [...(isVersus ? ['1P 鍵盤', '2P 鍵盤'] : ['鍵盤']), ...(isPad ? ['手把'] : [])];
  const cells = (action: GameAction): string[] => [...keyboards.map((k) => keysFor(k, action)), ...(isPad ? [PAD_LABELS[action]] : [])];
  return (
    <table className="self-start text-sm">
      <thead>
        <tr>
          <td />
          {heads.map((head) => (
            <th key={head} scope="col" className="pr-6 pb-1.5 text-left font-normal text-moon">{head}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        <Row name="移動" cells={[...keyboards.map(moveKeys), ...(isPad ? ['左類比／十字鍵'] : [])]} />
        {ACTION_ROWS.map(({ action, name }) => (
          <Row key={action} name={name} cells={cells(action)} />
        ))}
      </tbody>
    </table>
  );
}

const TIPS: readonly (readonly [string, string])[] = [
  ['打擊 ＞ 投技', '對手伸手抓你時，出拳會打斷，並造成 1.25 倍傷害。'],
  ['投技 ＞ 反擊・防禦', '對手按住 H 不放時，靠近按 T。抓到反擊動作是 1.5 倍。'],
  ['反擊 ＞ 打擊', '方向＋H 要對上打點：後上接上段，後或前接中段，後下接下段。'],
  ['暈眩時', '不能防禦，但可以用反擊技脫身。'],
  ['場地', '把對手打向可破壞的欄杆，會撞破並墜落到下層庭院。'],
];

export function TriangleGuide() {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-sm">
      {TIPS.map(([term, text]) => (
        <div key={term} className="contents">
          <dt className="whitespace-nowrap text-moon">{term}</dt>
          <dd className="text-mist">{text}</dd>
        </div>
      ))}
    </dl>
  );
}
