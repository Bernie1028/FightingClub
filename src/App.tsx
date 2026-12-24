import { useEffect, useRef } from 'react';
import { GAME_DATA } from './data/gameData';
import { createMatch } from './engine/match';
import { StageRenderer } from './game/StageRenderer';

/** Phase 2 viewer: both fighters idle on the upper deck. */
export function App() {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!container.current) return;
    const renderer = new StageRenderer(container.current, GAME_DATA);
    const [p1, p2] = GAME_DATA.characterOrder;
    const state = { ...createMatch(GAME_DATA, { characters: [p1!, p2!], roundsToWin: 2, roundSeconds: 60, practice: true }), phase: 'FIGHT' as const };
    void renderer.setFighters([p1!, p2!]);
    let handle = 0;
    let last = performance.now();
    const frame = (now: number): void => {
      handle = requestAnimationFrame(frame);
      const delta = Math.min(0.1, (now - last) / 1000);
      last = now;
      renderer.render(state, state, 1, delta, delta, 'fight');
    };
    handle = requestAnimationFrame(frame);
    const onResize = (): void => renderer.resize();
    window.addEventListener('resize', onResize);
    if (import.meta.env.DEV) Object.assign(window, { __viewer: { renderer, state } });
    return () => {
      cancelAnimationFrame(handle);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
    };
  }, []);
  return <div ref={container} className="fixed inset-0 bg-black" />;
}
