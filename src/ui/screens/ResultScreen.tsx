import { useRef } from 'react';
import { GAME_DATA } from '../../data/gameData';
import { useAppStore } from '../../state/appStore';
import { useHudStore } from '../../state/hudStore';
import { MenuButton } from '../components/controls';
import { useController } from '../controllerContext';
import { useMenuNavigation } from '../useMenuNavigation';

export function ResultScreen() {
  const root = useRef<HTMLElement>(null);
  const controller = useController();
  const { characters, mode } = useAppStore((s) => s.setup);
  const winner = useHudStore((s) => s.winner) ?? 0;
  const wins = useHudStore((s) => s.wins);
  useMenuNavigation(root);
  const isDefeat = mode === 'cpu' && winner === 1;
  const headline = mode === 'versus' ? `${winner + 1}P 勝利` : isDefeat ? '敗北' : '勝利';
  return (
    <main ref={root} className="title-shade absolute inset-0 flex flex-col justify-center gap-6 px-[7vw]">
      <div>
        <h1 className={`font-serif text-8xl leading-none ${isDefeat ? 'text-lantern' : 'text-paper'}`}>{headline}</h1>
        <p className="mt-4 font-serif text-2xl text-moon">勝者　{GAME_DATA.characters[characters[winner]]!.name}</p>
        <p className="mt-1 text-mist tabular-nums">
          局數 {wins[0]} : {wins[1]}
        </p>
      </div>
      <nav className="flex w-72 flex-col gap-1">
        <MenuButton autoFocus onSelect={() => void controller.startFight()}>再戰</MenuButton>
        <MenuButton onSelect={() => void controller.toSelect()}>重選角色</MenuButton>
        <MenuButton onSelect={() => void controller.toTitle()}>回到標題</MenuButton>
      </nav>
    </main>
  );
}
