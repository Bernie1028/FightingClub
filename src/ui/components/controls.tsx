import type { ReactNode } from 'react';
import { useController } from '../controllerContext';

interface MenuButtonProps {
  children: ReactNode;
  onSelect: () => void;
  hint?: string;
  autoFocus?: boolean;
}

export function MenuButton({ children, onSelect, hint, autoFocus }: MenuButtonProps) {
  const { audio } = useController();
  const select = (): void => {
    audio.play('uiConfirm');
    onSelect();
  };
  return (
    <button type="button" className="menu-button" data-autofocus={autoFocus || undefined} onClick={select}>
      <span className="text-xl tracking-[0.18em]">{children}</span>
      {hint && <span className="menu-hint">{hint}</span>}
    </button>
  );
}

interface ChoiceProps<T extends string> {
  label: string;
  options: readonly { id: T; name: string }[];
  value: T;
  onChange: (value: T) => void;
}

export function Choice<T extends string>({ label, options, value, onChange }: ChoiceProps<T>) {
  const { audio } = useController();
  const choose = (id: T): void => {
    audio.play('uiMove');
    onChange(id);
  };
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2" role="group" aria-label={label}>
      <span className="w-20 shrink-0 text-sm text-mist">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => (
          <button key={option.id} type="button" className="chip" aria-pressed={option.id === value} onClick={() => choose(option.id)}>
            {option.name}
          </button>
        ))}
      </div>
    </div>
  );
}

interface VolumeProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
}

const VOLUME_STEP = 0.1;

export function Volume({ label, value, onChange }: VolumeProps) {
  const { audio } = useController();
  const change = (delta: number): void => {
    onChange(Math.round(Math.min(1, Math.max(0, value + delta)) * 100) / 100);
    audio.play('hitLight');
  };
  return (
    <div className="flex items-center gap-4" role="group" aria-label={label}>
      <span className="w-20 shrink-0 text-sm text-mist">{label}</span>
      <button type="button" className="chip" aria-label={`降低${label}`} onClick={() => change(-VOLUME_STEP)}>
        −
      </button>
      <span className="w-12 text-center tabular-nums">{Math.round(value * 100)}%</span>
      <button type="button" className="chip" aria-label={`提高${label}`} onClick={() => change(VOLUME_STEP)}>
        ＋
      </button>
    </div>
  );
}
