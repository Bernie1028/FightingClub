import { useRef, useState } from 'react';
import { GAME_DATA } from '../../data/gameData';
import { useAppStore } from '../../state/appStore';
import { ControlsTable, TriangleGuide } from '../components/ControlsGuide';
import { Choice, MenuButton } from '../components/controls';
import { MoveTable } from '../components/MoveTable';
import { SettingsFields } from '../components/SettingsFields';
import { useController } from '../controllerContext';
import { DIFFICULTIES, DUMMIES } from '../labels';
import { useMenuNavigation } from '../useMenuNavigation';

type Tab = 'moves' | 'guide' | 'settings';
const TABS: readonly { id: Tab; name: string }[] = [
  { id: 'moves', name: '招式與幀數' },
  { id: 'guide', name: '操作說明' },
  { id: 'settings', name: '設定' },
];

function MovesTab() {
  const characters = useAppStore((s) => s.setup.characters);
  const [charId, setCharId] = useState(characters[0]);
  const options = GAME_DATA.characterOrder.map((id) => ({ id, name: GAME_DATA.characters[id]!.name }));
  return (
    <>
      <Choice label="角色" options={options} value={charId} onChange={setCharId} />
      <MoveTable charId={charId} isDetailed />
    </>
  );
}

function PracticeFields() {
  const controller = useController();
  const setup = useAppStore((s) => s.setup);
  if (setup.mode !== 'practice') return null;
  return (
    <div className="flex flex-col gap-2 border-b border-line pb-4">
      <Choice label="木樁行為" options={DUMMIES} value={setup.dummy} onChange={(dummy) => controller.updateSetup({ dummy })} />
      {setup.dummy === 'cpu' && (
        <Choice label="難度" options={DIFFICULTIES} value={setup.difficulty} onChange={(difficulty) => controller.updateSetup({ difficulty })} />
      )}
    </div>
  );
}

export function PauseMenu() {
  const root = useRef<HTMLDivElement>(null);
  const controller = useController();
  const [tab, setTab] = useState<Tab>('moves');
  useMenuNavigation(root, () => controller.resume());
  return (
    <div ref={root} role="dialog" aria-label="暫停" className="absolute inset-0 flex gap-[3vw] bg-ink/75 px-[5vw] py-8">
      <div className="flex w-56 shrink-0 flex-col gap-1">
        <h1 className="mb-4 font-serif text-4xl">暫停</h1>
        <MenuButton autoFocus onSelect={() => controller.resume()}>繼續</MenuButton>
        <MenuButton onSelect={() => void controller.startFight()}>重新開始</MenuButton>
        <MenuButton onSelect={() => void controller.toSelect()}>重選角色</MenuButton>
        <MenuButton onSelect={() => void controller.toTitle()}>回到標題</MenuButton>
      </div>
      <section className="panel flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
        <PracticeFields />
        <Choice label="顯示" options={TABS} value={tab} onChange={setTab} />
        {tab === 'moves' && <MovesTab />}
        {tab === 'guide' && (
          <>
            <ControlsTable />
            <TriangleGuide />
          </>
        )}
        {tab === 'settings' && <SettingsFields />}
      </section>
    </div>
  );
}
