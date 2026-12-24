import { type CSSProperties, useRef } from 'react';
import { GAME_DATA } from '../../data/gameData';
import type { PlayerIndex } from '../../engine/types';
import { useAppStore } from '../../state/appStore';
import { Choice, MenuButton } from '../components/controls';
import { useController } from '../controllerContext';
import { CHARACTER_ART, DIFFICULTIES, DUMMIES, MODES } from '../labels';
import { useMenuNavigation } from '../useMenuNavigation';

function CharacterCard({ player, charId }: { player: PlayerIndex; charId: string }) {
  const controller = useController();
  const characters = useAppStore((s) => s.setup.characters);
  const { name, nameEn, profile } = GAME_DATA.characters[charId]!;
  const art = CHARACTER_ART[charId]!;
  const isPicked = characters[player] === charId;
  const pick = (): void => {
    controller.audio.play('uiConfirm');
    controller.updateSetup({ characters: player === 0 ? [charId, characters[1]] : [characters[0], charId] });
  };
  return (
    <button
      type="button"
      className="fighter-card"
      aria-pressed={isPicked}
      data-autofocus={(player === 0 && isPicked) || undefined}
      onClick={pick}
      style={{ '--accent': art.accent } as CSSProperties}
    >
      <span
        aria-hidden
        className={`fighter-art ${player === 1 ? '-scale-x-100' : ''}`}
        style={{ backgroundImage: `url(${art.src})`, backgroundSize: art.stance.size, backgroundPosition: art.stance.position }}
      />
      <span className="fighter-caption">
        <span className="block font-serif text-xl text-paper">{name}</span>
        <span className="block text-xs text-moon">{nameEn}</span>
        <span className="mt-1.5 block text-xs text-mist">{profile.style}</span>
        <span className="block text-xs text-mist">{art.tagline}</span>
      </span>
    </button>
  );
}

function PlayerColumn({ player, title }: { player: PlayerIndex; title: string }) {
  return (
    <section className="flex min-w-0 flex-1 flex-col gap-2">
      <h2 className={`font-serif text-lg ${player === 0 ? 'text-moon' : 'text-right text-lantern'}`}>{title}</h2>
      <div className="grid flex-1 grid-cols-2 gap-3">
        {GAME_DATA.characterOrder.map((id) => (
          <CharacterCard key={id} player={player} charId={id} />
        ))}
      </div>
    </section>
  );
}

export function SelectScreen() {
  const root = useRef<HTMLElement>(null);
  const controller = useController();
  const setup = useAppStore((s) => s.setup);
  const setScreen = useAppStore((s) => s.setScreen);
  const back = (): void => setScreen('title');
  useMenuNavigation(root, back);
  const opponent = { cpu: '對手（電腦）', versus: '2P', practice: '木樁' }[setup.mode];
  const start = (): void => {
    controller.audio.play('gong');
    void controller.startFight();
  };
  return (
    <main ref={root} className="absolute inset-0 flex flex-col gap-5 overflow-y-auto bg-ink/70 px-[5vw] py-6">
      <h1 className="font-serif text-3xl">{MODES.find((m) => m.id === setup.mode)?.name}</h1>
      <div className="flex min-h-72 flex-1 gap-[4vw]">
        <PlayerColumn player={0} title={setup.mode === 'versus' ? '1P' : '你'} />
        <PlayerColumn player={1} title={opponent} />
      </div>
      <footer className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          {setup.mode === 'cpu' && (
            <Choice label="難度" options={DIFFICULTIES} value={setup.difficulty} onChange={(difficulty) => controller.updateSetup({ difficulty })} />
          )}
          {setup.mode === 'practice' && (
            <Choice label="木樁行為" options={DUMMIES} value={setup.dummy} onChange={(dummy) => controller.updateSetup({ dummy })} />
          )}
        </div>
        <div className="flex gap-3">
          <div className="w-32">
            <MenuButton onSelect={back}>返回</MenuButton>
          </div>
          <button type="button" className="start-button" onClick={start}>開戰</button>
        </div>
      </footer>
    </main>
  );
}
