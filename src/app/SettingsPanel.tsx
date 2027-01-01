import { useClientStore } from './clientStore';
import { useSystemReducedMotion } from './motion';
import { QualitySelect } from './QualitySelect';
import { FOV_RANGE, ORBIT_FOV_RANGE, SENSITIVITY_RANGE } from './settings';

export function SettingsPanel() {
  const settings = useClientStore((s) => s.settings);
  const systemReduced = useSystemReducedMotion();
  const setSettings = useClientStore((s) => s.setSettings);
  const edgesWait = useClientStore((s) => s.recipe !== null && s.canvasMsaa !== null && s.recipe.msaa !== s.canvasMsaa);

  return (
    <section className="board-settings" aria-label="Settings" data-settings>
      <h3>Settings</h3>
      <QualitySelect />
      {edgesWait && (
        <p className="quality-note" role="status" data-quality-reload>
          Edges change after a reload.
        </p>
      )}
      <label>
        <span>
          First-person field of view <output data-setting-value="fov">{settings.fov}</output>°
        </span>
        <input
          type="range"
          min={FOV_RANGE.min}
          max={FOV_RANGE.max}
          step={1}
          value={settings.fov}
          data-setting="fov"
          onChange={(e) => setSettings({ ...settings, fov: Number(e.target.value) })}
        />
      </label>
      <label>
        <span>
          Mouse sensitivity <output data-setting-value="sensitivity">{settings.sensitivity.toFixed(1)}</output>
        </span>
        <input
          type="range"
          min={SENSITIVITY_RANGE.min}
          max={SENSITIVITY_RANGE.max}
          step={0.1}
          value={settings.sensitivity}
          data-setting="sensitivity"
          onChange={(e) => setSettings({ ...settings, sensitivity: Number(e.target.value) })}
        />
      </label>
      <label>
        <span>
          Third-person field of view <output data-setting-value="orbitFov">{settings.orbitFov}</output>°
        </span>
        <input
          type="range"
          min={ORBIT_FOV_RANGE.min}
          max={ORBIT_FOV_RANGE.max}
          step={1}
          value={settings.orbitFov}
          data-setting="orbitFov"
          onChange={(e) => setSettings({ ...settings, orbitFov: Number(e.target.value) })}
        />
      </label>
      <label className="setting-check">
        Sound
        <input
          type="checkbox"
          checked={settings.sound}
          data-setting="sound"
          onChange={(e) => setSettings({ ...settings, sound: e.target.checked })}
        />
      </label>
      <label className="setting-check">
        Reduce motion
        <input
          type="checkbox"
          checked={systemReduced || settings.reduceMotion}
          disabled={systemReduced}
          data-setting="reduceMotion"
          onChange={(e) => setSettings({ ...settings, reduceMotion: e.target.checked })}
        />
      </label>
      {systemReduced && <p className="quality-note">Your system asks for reduced motion.</p>}
    </section>
  );
}
