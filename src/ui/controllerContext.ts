import { createContext, useContext } from 'react';
import type { GameController } from '../game/GameController';

export const ControllerContext = createContext<GameController | null>(null);

export function useController(): GameController {
  const controller = useContext(ControllerContext);
  if (!controller) throw new Error('useController must be used inside ControllerContext');
  return controller;
}
