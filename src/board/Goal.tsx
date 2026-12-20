import { useRetro } from '../app/store';
import { PHASE_INFO } from './phases';

export function Goal() {
  const phase = useRetro((s) => s.view.phase);
  return (
    <p className="goal" data-goal>
      {PHASE_INFO[phase].goal}
    </p>
  );
}
