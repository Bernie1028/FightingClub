import { useMemo } from 'react';
import { GAME_DATA } from '../../data/gameData';
import { moveGroups, type MoveRow } from '../labels';

function DetailCells({ row }: { row: MoveRow }) {
  return (
    <>
      <td className="py-1 pl-3 text-right tabular-nums">{row.frames}</td>
      <td className="py-1 pl-3 text-right tabular-nums">{row.onBlock}</td>
      <td className="py-1 pl-3 whitespace-nowrap">{row.onHit}</td>
      <td className="py-1 pl-3 whitespace-nowrap text-mist">{row.tag}</td>
    </>
  );
}

function HeadRow({ isDetailed }: { isDetailed: boolean }) {
  return (
    <tr>
      <th scope="col" className="pb-1 text-left font-normal">招式</th>
      <th scope="col" className="pb-1 text-left font-normal">指令</th>
      <th scope="col" className="pb-1 text-center font-normal">段</th>
      <th scope="col" className="pb-1 text-right font-normal">傷害</th>
      {isDetailed && (
        <>
          <th scope="col" className="pb-1 pl-3 text-right font-normal whitespace-nowrap">發生/持續/收招</th>
          <th scope="col" className="pb-1 pl-3 text-right font-normal">防禦差</th>
          <th scope="col" className="pb-1 pl-3 text-left font-normal">命中</th>
          <th scope="col" className="pb-1 pl-3 text-left font-normal">特性</th>
        </>
      )}
    </tr>
  );
}

/** Compact list for in-fight use, or the full frame-data table. */
export function MoveTable({ charId, isDetailed }: { charId: string; isDetailed: boolean }) {
  const character = GAME_DATA.characters[charId]!;
  const groups = useMemo(() => moveGroups(character), [character]);
  return (
    <table className="w-full text-[13px] leading-snug">
      <caption className="pb-2 text-left text-xs text-mist">方向：6 前、4 後、8 上、2 下，1 3 7 9 是斜向</caption>
      <thead className="text-mist">
        <HeadRow isDetailed={isDetailed} />
      </thead>
      {groups.map((group) => (
        <tbody key={group.title}>
          <tr>
            <th scope="colgroup" colSpan={isDetailed ? 8 : 4} className="pt-2.5 pb-1 text-left font-serif text-sm text-lantern">
              {group.title}
            </th>
          </tr>
          {group.rows.map((row) => (
            <tr key={row.id} className="border-t border-line">
              <td className="py-1 pr-2">{row.name}</td>
              <td className="py-1 pr-2 whitespace-nowrap text-moon">{row.notation}</td>
              <td className="py-1 text-center">{row.level}</td>
              <td className="py-1 text-right tabular-nums">{row.damage}</td>
              {isDetailed && <DetailCells row={row} />}
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  );
}
