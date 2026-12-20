import { useRetro } from '../app/store';
import { Goal } from './Goal';
import { Nudges } from './Nudges';
import { PhaseStrip } from './PhaseStrip';
import { rejectionText } from './rejections';
import { Timer } from './Timer';

function Rejected() {
  const rejection = useRetro((s) => s.rejection);
  return (
    <p className="rejected" aria-live="polite" data-rejection>
      {rejection && rejectionText(rejection)}
    </p>
  );
}

/** Phase, timer and goal. Floats over the world; sits atop the board while it is open. */
export function Hud({ boardOpen, onBoard }: { boardOpen: boolean; onBoard: () => void }) {
  return (
    <div className="hud" data-hud>
      <div className="hud-row">
        <button type="button" className="chip board-chip" aria-pressed={boardOpen} onClick={onBoard}>
          <kbd>Tab</kbd>
          Board
        </button>
        <PhaseStrip />
        <Timer />
      </div>
      <Goal />
      {/* Overlaid below the bar, so a toast or nudge never pushes the board down. */}
      <div className="hud-toasts">
        <Rejected />
        <Nudges />
      </div>
    </div>
  );
}
