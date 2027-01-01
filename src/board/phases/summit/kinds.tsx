import type { OutcomeKind } from '../../../retro/types';
import { OUTCOME_KINDS } from '../../../retro/types';
import { KIND_ART } from './art';

export const KIND: Readonly<Record<OutcomeKind, { readonly label: string; readonly plant: string; readonly prompt: string; readonly hint: string }>> = {
  action: { label: 'Action', plant: 'Plant flag', prompt: 'What will be true when this is done?', hint: 'Something to do. Owner and due are optional.' },
  experiment: { label: 'Experiment', plant: 'Plant flag', prompt: 'What will you try?', hint: 'Something to try. Next retro checks how it went.' },
  insight: { label: 'Insight', plant: 'Light lantern', prompt: 'What did you learn?', hint: 'Something we learned. No owner, no date, nothing to do.' },
};

/** What the outcome is, as one row of choices. `field` is the data attribute that names each button. */
export function Kinds({ field, value, onChange }: { field: 'data-draft-kind' | 'data-flag-kind'; value: OutcomeKind; onChange: (kind: OutcomeKind) => void }) {
  return (
    <div className="flag-kinds" role="group" aria-label="Kind">
      {OUTCOME_KINDS.map((kind) => (
        <button key={kind} type="button" className="btn" aria-pressed={value === kind} {...{ [field]: kind }} onClick={() => onChange(kind)}>
          {KIND_ART[kind]}
          {KIND[kind].label}
        </button>
      ))}
    </div>
  );
}
