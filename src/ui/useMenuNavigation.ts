import { type RefObject, useEffect, useRef } from 'react';
import { useController } from './controllerContext';

const DIRECTIONS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const;
const SIDEWAYS_PENALTY = 2.5;

function centre(element: Element): { x: number; y: number } {
  const box = element.getBoundingClientRect();
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

/** The nearest button in a direction, or null at the edge. */
function neighbour(items: readonly HTMLElement[], from: HTMLElement, [dx, dy]: readonly [number, number]): HTMLElement | null {
  const origin = centre(from);
  const ranked = items
    .filter((item) => item !== from)
    .map((item) => {
      const c = centre(item);
      const along = (c.x - origin.x) * dx + (c.y - origin.y) * dy;
      const across = Math.abs((c.x - origin.x) * dy) + Math.abs((c.y - origin.y) * dx);
      return { item, along, cost: along + across * SIDEWAYS_PENALTY };
    })
    .filter(({ along }) => along > 4)
    .sort((a, b) => a.cost - b.cost);
  return ranked[0]?.item ?? null;
}

/** Arrow keys, WASD and gamepad move focus between the buttons of a screen. */
export function useMenuNavigation(root: RefObject<HTMLElement | null>, onBack?: () => void): void {
  const { input, audio } = useController();
  const back = useRef(onBack);
  useEffect(() => {
    back.current = onBack;
  });

  useEffect(() => {
    const items = (): HTMLElement[] => [...(root.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])];
    const first = (): HTMLElement | undefined => root.current?.querySelector<HTMLElement>('[data-autofocus]') ?? items()[0];
    first()?.focus();
    return input.onMenu((event) => {
      const all = items();
      const active = all.find((item) => item === document.activeElement);
      if (event === 'back') {
        if (!back.current) return;
        audio.play('uiBack');
        back.current();
      } else if (event === 'confirm') {
        (active ?? first())?.click();
      } else if (event === 'up' || event === 'down' || event === 'left' || event === 'right') {
        const next = active ? neighbour(all, active, DIRECTIONS[event]) : first();
        if (!next) return;
        next.focus();
        audio.play('uiMove');
      }
    });
  }, [input, audio, root]);
}
