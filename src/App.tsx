import { useEffect, useRef, useState } from 'react';
import { GameController } from './game/GameController';
import { useAppStore } from './state/appStore';
import { ControllerContext } from './ui/controllerContext';
import { FightHud } from './ui/screens/FightHud';
import { PauseMenu } from './ui/screens/PauseMenu';
import { ResultScreen } from './ui/screens/ResultScreen';
import { SelectScreen } from './ui/screens/SelectScreen';
import { TitleScreen } from './ui/screens/TitleScreen';

const START_FAILED = '無法啟動 3D 畫面。請確認瀏覽器支援 WebGL 2，並已開啟硬體加速。';

function Screens() {
  const screen = useAppStore((s) => s.screen);
  const isPaused = useAppStore((s) => s.paused);
  if (screen === 'title') return <TitleScreen />;
  if (screen === 'select') return <SelectScreen />;
  if (screen === 'result') return <ResultScreen />;
  return (
    <>
      <FightHud />
      {isPaused && <PauseMenu />}
    </>
  );
}

export function App() {
  const container = useRef<HTMLDivElement>(null);
  const [controller, setController] = useState<GameController | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isLoading = useAppStore((s) => s.loading);

  useEffect(() => {
    if (!container.current) return;
    let created: GameController | null = null;
    const fail = (reason: unknown): void => {
      console.error(reason);
      setError(START_FAILED);
    };
    try {
      created = new GameController(container.current);
      setController(created);
      if (import.meta.env.DEV) Object.assign(window, { __game: created });
      created.start().catch(fail);
    } catch (reason) {
      fail(reason);
    }
    return () => created?.dispose();
  }, []);

  return (
    <div className="fixed inset-0 overflow-hidden bg-ink text-paper select-none">
      <div ref={container} className="absolute inset-0" />
      {controller && !error && !isLoading && (
        <ControllerContext value={controller}>
          <Screens />
        </ControllerContext>
      )}
      {isLoading && !error && (
        <div role="status" className="absolute inset-0 grid place-items-center bg-ink font-serif text-2xl tracking-[0.3em] text-moon">
          準備中
        </div>
      )}
      {error && (
        <p role="alert" className="absolute inset-0 grid place-items-center bg-ink px-8 text-center text-lg">
          {error}
        </p>
      )}
    </div>
  );
}
