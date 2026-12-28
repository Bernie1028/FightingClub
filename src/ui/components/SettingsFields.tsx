import { useAppStore } from '../../state/appStore';
import { Choice, Volume } from './controls';

export function SettingsFields() {
  const settings = useAppStore((s) => s.settings);
  const update = useAppStore((s) => s.updateSettings);
  return (
    <div className="flex flex-col gap-3">
      <Choice
        label="配樂"
        options={[{ id: 'on', name: '開' }, { id: 'off', name: '關' }]}
        value={settings.musicOn ? 'on' : 'off'}
        onChange={(v) => update({ musicOn: v === 'on' })}
      />
      <Volume label="配樂音量" value={settings.musicVolume} onChange={(musicVolume) => update({ musicVolume })} />
      <Volume label="音效音量" value={settings.sfxVolume} onChange={(sfxVolume) => update({ sfxVolume })} />
      <Choice
        label="畫質"
        options={[{ id: 'high', name: '高' }, { id: 'medium', name: '中' }, { id: 'low', name: '低（流暢優先）' }]}
        value={settings.quality}
        onChange={(quality) => update({ quality })}
      />
    </div>
  );
}
