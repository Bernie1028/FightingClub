import { useRef, useState } from 'react';
import { type GameMode, useAppStore } from '../../state/appStore';
import { ControlsTable, TriangleGuide } from '../components/ControlsGuide';
import { MenuButton } from '../components/controls';
import { SettingsFields } from '../components/SettingsFields';
import { useController } from '../controllerContext';
import { MODES } from '../labels';
import { useMenuNavigation } from '../useMenuNavigation';

type SubViewId = 'guide' | 'settings';

function MainMenu({ onView }: { onView: (view: SubViewId) => void }) {
  const root = useRef<HTMLElement>(null);
  const controller = useController();
  useMenuNavigation(root);
  const choose = (mode: GameMode): void => {
    controller.updateSetup({ mode });
    void controller.toSelect();
  };
  return (
    <nav ref={root} className="flex w-80 flex-col gap-1">
      {MODES.map((mode, i) => (
        <MenuButton key={mode.id} hint={mode.hint} autoFocus={i === 0} onSelect={() => choose(mode.id)}>
          {mode.name}
        </MenuButton>
      ))}
      <MenuButton onSelect={() => onView('guide')}>操作說明</MenuButton>
      <MenuButton onSelect={() => onView('settings')}>設定</MenuButton>
    </nav>
  );
}

function SubView({ view, onBack }: { view: SubViewId; onBack: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  useMenuNavigation(root, onBack);
  return (
    <div ref={root} className="panel flex max-w-2xl flex-col gap-5 p-6">
      <h2 className="font-serif text-2xl">{view === 'guide' ? '操作說明' : '設定'}</h2>
      {view === 'guide' ? (
        <>
          <ControlsTable />
          <TriangleGuide />
        </>
      ) : (
        <SettingsFields />
      )}
      <div className="w-40">
        <MenuButton autoFocus onSelect={onBack}>返回</MenuButton>
      </div>
    </div>
  );
}

export function TitleScreen() {
  const [view, setView] = useState<SubViewId | null>(null);
  const isPad = useAppStore((s) => s.device === 'gamepad');
  return (
    <main className="title-shade absolute inset-0 overflow-y-auto">
      <div className="flex min-h-full flex-col justify-center gap-8 px-[7vw] py-8">
        <header>
          <h1 className="font-serif text-[clamp(3rem,8vw,6.5rem)] leading-none tracking-[0.08em] text-paper">月夜紅蓮閣</h1>
          <p className="mt-3 font-serif text-lg text-moon">Moonlit Crimson Fight</p>
        </header>
        {view ? <SubView view={view} onBack={() => setView(null)} /> : <MainMenu onView={setView} />}
        <p className="text-sm text-mist">{isPad ? '十字鍵選擇，A 確定，B 返回' : '方向鍵選擇，Enter 確定，Esc 返回'}</p>
      </div>
    </main>
  );
}
