import { useClientStore } from './clientStore';
import { CHOICES, type Choice } from './quality';
import './quality.css';

const LABELS: Readonly<Record<Choice, string>> = {
  auto: 'Auto',
  high: 'High',
  low: 'Low, for a slower computer',
  board: 'Board only, no 3D island',
};

/** What this device runs (D17), offered before the island loads and in settings. */
export function QualitySelect() {
  const choice = useClientStore((s) => s.choice);
  const chooseQuality = useClientStore((s) => s.chooseQuality);
  return (
    <label className="quality-select">
      Graphics
      <select value={choice} data-setting="quality" onChange={(e) => chooseQuality(e.target.value as Choice)}>
        {CHOICES.map((c) => (
          <option key={c} value={c}>
            {LABELS[c]}
          </option>
        ))}
      </select>
    </label>
  );
}
