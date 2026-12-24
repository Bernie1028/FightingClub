import { useEffect, useRef } from 'react';
import { GAME_DATA } from './data/gameData';
import { GameSession } from './game/GameSession';
import { InputManager } from './input/InputManager';
import { useAppStore } from './state/appStore';

/** Phase 3 shell: drops straight into a CPU match. */
export function App() {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!container.current) return;
    const input = new InputManager();
    input.captureKeys = true;
    const { setup } = useAppStore.getState();
    const session = new GameSession(container.current, GAME_DATA, input, setup);
    session.start();
    void session.startMatch(setup);
    if (import.meta.env.DEV) Object.assign(window, { __session: session });
    return () => {
      session.dispose();
      input.dispose();
    };
  }, []);
  return <div ref={container} className="fixed inset-0 bg-black" />;
}
