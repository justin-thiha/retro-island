import { useRetro } from '../app/store';
import { PHASES } from '../retro/types';
import { PHASE_INFO } from './phases';

export function PhaseStrip() {
  const phase = useRetro((s) => s.view.phase);
  const at = PHASES.indexOf(phase);
  return (
    <ol className="chip phases" aria-label="Phases">
      {PHASES.map((p, i) => (
        <li
          key={p}
          data-phase={p}
          className={i < at ? 'done' : i === at ? 'now' : undefined}
          aria-current={i === at ? 'step' : undefined}
        >
          <span aria-hidden="true">{i + 1}</span>
          <span className={i === at ? undefined : 'sr-only'}>
            {PHASE_INFO[p].label}
            {i < at ? ', done' : ''}
          </span>
        </li>
      ))}
    </ol>
  );
}
